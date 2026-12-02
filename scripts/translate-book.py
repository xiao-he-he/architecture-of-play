"""Translate the supplied book without changing its stable reading anchors.

Uses OPENAI_API_KEY and the Responses API configured in ~/.codex/config.toml,
or BOOK_TRANSLATION_API_BASE / BOOK_TRANSLATION_MODEL environment overrides.
Credentials are never written to disk or printed. Resumable batch files and
request metadata live in ignored tmp/translations; only final content is public.

python scripts/translate-book.py run --workers 5
python scripts/translate-book.py status
python scripts/translate-book.py finalize
"""
from __future__ import annotations

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import html
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import random
import re
import shutil
import sys
import threading
import time
import tomllib

import requests

ROOT = Path(__file__).resolve().parent.parent
BOOK = ROOT / "public/book"
SOURCE = BOOK / "en"
CACHE = ROOT / "tmp/translations"
GLOSSARY = json.loads((ROOT / "scripts/translation-glossary.json").read_text(encoding="utf-8"))
PROMPT_VERSION = "editorial-zh-2"
LOCK = threading.Lock()
PROMPT = """You are translating Christopher W. Totten's An Architectural Approach to Level Design, Second Edition (2019) into publication-quality Simplified Chinese.
Translate EVERY supplied item in full. Never summarize, omit arguments or examples, add facts, modernize claims, or write commentary. Use natural, precise Chinese for sustained reading; retain the author's voice, uncertainty, and distinctions.

Consistent terminology:
level design=关卡设计; level designer=关卡设计师; architecture=建筑/建筑学 as appropriate; gamespace/game space=游戏空间; gameplay=玩法; game mechanics=游戏机制; game feel=游戏手感; agency=能动性; affordance=可供性; emergent gameplay=涌现式玩法; environmental storytelling=环境叙事; wayfinding=寻路导向; sight line=视线; figure–ground=图底关系; grayboxing/greyboxing=灰盒搭建; blockout=粗模搭建; parti=构思图式; parti diagram=构思图; prospect and refuge=瞭望与庇护; genius loci=场所精神; rhythm=节奏; pacing=节奏安排; playtesting=试玩测试; iterative design=迭代设计; flow (psychology)=心流; circulation (architecture)=流线; player character=玩家角色; avatar=玩家化身; vernacular architecture=乡土建筑; procedurally generated=程序化生成; NPC=非玩家角色（NPC）.
Translate architectural, historical, and game names using established Chinese names where known; keep the English in parentheses at first mention in each paragraph when useful for identification. If a translation is uncertain, retain the exact proper name, never invent one. Preserve names of credited people in Latin characters. Keep URLs, code, keyboard keys, units, numbers, publication dates, ISBNs and bibliographic identification exact. Translate prose within endnotes; retain cited titles in the original language (a Chinese gloss may follow). Translate index terms and cross-references, preserving all page references and the original alphabetical order.

Input is JSON with chapter context and items. Each item has id, type, html, and possibly label, headers, rows.
Return ONLY a JSON object {"items":[{"id":"...","html":"...","headers":[...],"rows":[[...]]},...]}.
Return exactly one item per input id in the same order. Include headers/rows ONLY when present in input, with identical array dimensions.
Preserve ALL inline <em>, <strong>, and <sup data-note="N">N</sup> tags and their order exactly; do not add HTML tags or attributes. Keep note numbers, ordered-list prefixes such as '1. ', figure/table numbers, and index page ranges. Translate FIGURE x.y to 图 x.y and TABLE x.y to 表 x.y; keep these labels at the beginning of figure captions. Do not duplicate captions. Table abbreviations/dimension values must remain identifiable. Use Chinese punctuation for prose. Summary=本章小结; Exercises=练习; Endnotes=注释与参考资料.
"""


def dump(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".part")
    temporary.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temporary.replace(path)


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def prepare():
    SOURCE.mkdir(parents=True, exist_ok=True)
    manifest = load(BOOK / "manifest.json")
    for name in ["manifest", "search-index", *(c["id"] for c in manifest["chapters"])]:
        target = SOURCE / f"{name}.json"
        if not target.exists():
            shutil.copy2(BOOK / f"{name}.json", target)
    return load(SOURCE / "manifest.json")


def api_config():
    path = Path.home() / ".codex/config.toml"
    config = tomllib.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    provider = config.get("model_providers", {}).get(config.get("model_provider"), {})
    endpoint = os.environ.get("BOOK_TRANSLATION_API_BASE") or provider.get("base_url")
    model = os.environ.get("BOOK_TRANSLATION_MODEL") or config.get("model")
    key = os.environ.get("OPENAI_API_KEY")
    if not endpoint or not model or not key:
        raise RuntimeError("Set OPENAI_API_KEY, BOOK_TRANSLATION_API_BASE and BOOK_TRANSLATION_MODEL, or use the existing Codex provider configuration.")
    return endpoint.rstrip("/") + "/responses", model, key


def items_for(chapter):
    for block in chapter["blocks"]:
        if not block["text"].strip() and block["type"] != "table":
            continue
        item = {
            "id": block["id"],
            "type": block["type"],
            "html": re.sub(r"\s+", " ", block.get("html") or html.escape(block["text"])).strip(),
        }
        if block.get("label"):
            item["label"] = block["label"]
        for field in ("headers", "rows"):
            if field in block:
                item[field] = block[field]
        yield item


def batches(manifest):
    result = []
    for meta in manifest["chapters"]:
        chapter = load(SOURCE / f"{meta['id']}.json")
        chunks, chunk, length = [], [], 0
        for item in items_for(chapter):
            size = len(json.dumps(item, ensure_ascii=False))
            if chunk and (length + size > 10000 or len(chunk) >= 55):
                chunks.append(chunk)
                chunk, length = [], 0
            chunk.append(item)
            length += size
        if chunk:
            chunks.append(chunk)
        for index, items in enumerate(chunks):
            content = {"chapter": meta["english"], "chapter_chinese": meta["title"], "items": items}
            digest = hashlib.sha256((PROMPT_VERSION + json.dumps(content, ensure_ascii=False)).encode()).hexdigest()[:16]
            result.append({
                "chapter": meta["id"], "index": index, "content": content,
                "path": CACHE / "batches" / f"{meta['id']}-{index:03}-{digest}.json",
            })
    return result


class InlineParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tags, self.stack, self.bad = [], [], False

    def handle_starttag(self, tag, attrs):
        if tag not in ("em", "strong", "sup"):
            self.bad = True
        self.tags.append((tag, tuple(attrs)))
        self.stack.append(tag)

    def handle_endtag(self, tag):
        self.tags.append(("/" + tag, ()))
        if not self.stack or self.stack.pop() != tag:
            self.bad = True


def tags(value):
    parser = InlineParser()
    parser.feed(value)
    if parser.bad or parser.stack:
        raise ValueError("Unbalanced or unexpected inline markup")
    return parser.tags


def meaningful_tags(value):
    # Some PDF runs italicize only a full stop. That extraction artefact has no
    # emphasis to preserve; Chinese word order may also move emphasized phrases.
    cleaned = re.sub(r"<(em|strong)>([\s.,;:!?…—–，。；：！？、]*)</\1>", r"\2", value)
    return Counter(tags(cleaned))


def joined_inline_tags(value):
    # A single italic word is sometimes split into several PDF font runs
    # (e.g. <em>exposi</em><em>tion</em>); translation may combine those runs.
    for tag in ("em", "strong"):
        value = re.sub(rf"</{tag}>(\s*)<{tag}>", r"\1", value)
    return meaningful_tags(value)


def plain(value):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", "", value))).strip()


def validate(content, result):
    translated = result.get("items", [])
    original = content["items"]
    if [i["id"] for i in translated] != [i["id"] for i in original]:
        raise ValueError("Missing, reordered or duplicate block IDs")
    for source, target in zip(original, translated):
        if not isinstance(target.get("html"), str) or not target["html"].strip():
            raise ValueError(f"Empty translation: {source['id']}")
        if (meaningful_tags(source["html"]) != meaningful_tags(target["html"])
                and joined_inline_tags(source["html"]) != joined_inline_tags(target["html"])):
            raise ValueError(f"Inline markup changed: {source['id']}")
        source_notes = re.findall(r'<sup data-note="(\d+)">(\d+)</sup>', source["html"])
        if sorted(source_notes) != sorted(re.findall(r'<sup data-note="(\d+)">(\d+)</sup>', target["html"])):
            raise ValueError(f"Note references changed: {source['id']}")
        for field in ("headers", "rows"):
            if field not in source:
                continue
            if len(target.get(field, [])) != len(source[field]):
                raise ValueError(f"Table dimensions changed: {source['id']}")
            if field == "rows" and [len(r) for r in target[field]] != [len(r) for r in source[field]]:
                raise ValueError(f"Table columns changed: {source['id']}")
        text = plain(target["html"])
        if "\ufffd" in text:
            raise ValueError(f"Invalid Unicode: {source['id']}")
        # Names and bibliography can be untranslated; long expository passages cannot.
        if source["type"] in ("p", "li", "quote") and len(plain(source["html"]).split()) > 25:
            if len(re.findall(r"[\u3400-\u9fff]", text)) < 8:
                raise ValueError(f"Untranslated prose: {source['id']}")
    return translated


def translate(batch, config):
    if batch["path"].exists():
        result = load(batch["path"])
        validate(batch["content"], result)
        return "cached", batch, result.get("usage", {})
    endpoint, model, key = config
    payload = {
        "model": model,
        "input": [{"role": "developer", "content": PROMPT},
                  {"role": "user", "content": json.dumps(batch["content"], ensure_ascii=False)}],
        "reasoning": {"effort": "low"},
        "max_output_tokens": 16000,
        "text": {"format": {"type": "json_object"}},
    }
    candidate_path = CACHE / "candidates" / batch["path"].name
    accepted = {}
    if candidate_path.exists():
        for item in load(candidate_path).get("items", []):
            source = next((s for s in batch["content"]["items"] if s["id"] == item.get("id")), None)
            if not source:
                continue
            try:
                validate({"items": [source]}, {"items": [item]})
                accepted[item["id"]] = item
            except ValueError:
                pass
    last_error = ""
    total_usage = {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}
    for attempt in range(5):
        try:
            remaining = [i for i in batch["content"]["items"] if i["id"] not in accepted]
            request_content = {**batch["content"], "items": remaining}
            payload["input"][1]["content"] = json.dumps(request_content, ensure_ascii=False)
            response = requests.post(endpoint, headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}, json=payload, timeout=(20, 240))
            if not response.ok:
                # Do not include request headers, credentials, or provider error bodies.
                raise RuntimeError(f"Translation endpoint returned HTTP {response.status_code}")
            data = response.json()
            text = "".join(part.get("text", "") for item in data.get("output", []) for part in item.get("content", []) if part.get("type") == "output_text")
            text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip())
            result = json.loads(text)
            for field in total_usage:
                total_usage[field] += data.get("usage", {}).get(field, 0)
            if [i.get("id") for i in result.get("items", [])] != [i["id"] for i in remaining]:
                raise ValueError("Missing, reordered or duplicate block IDs")
            invalid = []
            for source, target in zip(remaining, result["items"]):
                try:
                    validate({"items": [source]}, {"items": [target]})
                    accepted[target["id"]] = target
                except ValueError as error:
                    invalid.append(str(error))
            dump(candidate_path, {"items": list(accepted.values())})
            if invalid:
                raise ValueError(f"{len(invalid)} item(s) require repair: {invalid[0]}")
            result["items"] = [accepted[i["id"]] for i in batch["content"]["items"]]
            validate(batch["content"], result)
            result["model"] = model
            result["prompt"] = PROMPT_VERSION
            result["usage"] = total_usage
            dump(batch["path"], result)
            return "translated", batch, result["usage"]
        except Exception as error:
            # These errors are local validation messages or exception class names.
            last_error = str(error) if isinstance(error, (ValueError, RuntimeError)) else type(error).__name__
            with LOCK:
                print(f"RETRY {batch['chapter']} #{batch['index']:03} attempt={attempt + 1}: {last_error[:160]}", flush=True)
            if attempt < 4:
                time.sleep(min(25, 3 * 2**attempt) + random.random())
    raise RuntimeError(f"{batch['chapter']} #{batch['index']:03}: {last_error}")


def status(all_batches):
    complete = [b for b in all_batches if b["path"].exists()]
    characters = sum(len(i["html"]) for b in complete for i in load(b["path"])["items"])
    usage = {}
    for batch in complete:
        for key, value in load(batch["path"]).get("usage", {}).items():
            usage[key] = usage.get(key, 0) + value
    print(json.dumps({"complete": len(complete), "total": len(all_batches), "translated_characters": characters, "usage": usage}, ensure_ascii=False))
    for chapter in dict.fromkeys(b["chapter"] for b in all_batches):
        chapter_batches = [b for b in all_batches if b["chapter"] == chapter]
        print(chapter, sum(b["path"].exists() for b in chapter_batches), "/", len(chapter_batches))


def finalize(manifest, all_batches, preview_chapter=None):
    if preview_chapter:
        manifest = json.loads(json.dumps(manifest))
        manifest["chapters"] = [m for m in manifest["chapters"] if m["id"] == preview_chapter]
        if not manifest["chapters"]:
            raise RuntimeError(f"Unknown chapter: {preview_chapter}")
        all_batches = [b for b in all_batches if b["chapter"] == preview_chapter]
    translated = {}
    for batch in all_batches:
        if not batch["path"].exists():
            raise RuntimeError(f"Translation incomplete: {batch['chapter']} #{batch['index']}")
        items = validate(batch["content"], load(batch["path"]))
        translated.setdefault(batch["chapter"], {}).update({i["id"]: i for i in items})
    search = []
    characters = 0
    total_blocks = 0
    for meta in manifest["chapters"]:
        source = load(SOURCE / f"{meta['id']}.json")
        source_blocks = source["blocks"]
        for index, block in enumerate(source_blocks):
            if block["type"] != "p" or not re.search(r"[a-zA-Z,;\-]$", block["text"]):
                continue
            following = index + 1
            while following < len(source_blocks) and source_blocks[following]["type"] == "figure":
                following += 1
            if following > index + 1 and following < len(source_blocks):
                continuation = source_blocks[following]
                if continuation["type"] == "p" and re.match(r"^[a-z]", continuation["text"]):
                    continuation["continuationOf"] = block["id"]
        chapter = json.loads(json.dumps(source))
        headings = {}
        for source_block, block in zip(source["blocks"], chapter["blocks"]):
            target = translated[meta["id"]].get(block["id"])
            if target:
                block["html"] = target["html"]
                for before, after in GLOSSARY["replacements"].items():
                    block["html"] = block["html"].replace(before, after)
                if block["type"] == "heading" and source_block["text"] in GLOSSARY["headings"]:
                    block["html"] = html.escape(GLOSSARY["headings"][source_block["text"]])
                block["text"] = plain(block["html"])
                for field in ("headers", "rows"):
                    if field in target:
                        block[field] = target[field]
                if block.get("label"):
                    block["label"] = block["label"].replace("FIGURE", "图").replace("TABLE", "表")
                    if block["type"] == "table":
                        block["html"] = re.sub(r"^(?:TABLE|表)\s*\d+\.\d+\s*[.:：]?\s*", "", block["html"])
                        block["text"] = plain(block["html"])
                    if block["type"] == "figure" and not block["text"].startswith(block["label"]):
                        block["html"] = re.sub(r"^(?:FIGURE|图)\s*\d+\.\d+\s*[.:：]?\s*", "", block["html"])
                        block["html"] = block["label"] + " " + block["html"]
                        block["text"] = plain(block["html"])
                characters += len(re.findall(r"[\u3400-\u9fff]", block["text"]))
                total_blocks += 1
            if block["type"] == "heading":
                block["originalText"] = source_block["text"]
                block["zh"] = block["text"]
                headings[block["id"]] = block["text"]
            if block["text"]:
                entry = {"chapter": meta["id"], "id": block["id"], "text": block["text"], "type": block["type"], "page": block["page"], "original": source_block["text"]}
                if block["type"] == "table":
                    entry["text"] += " " + " ".join(block["headers"]) + " " + " ".join(" ".join(row) for row in block["rows"])
                search.append(entry)
        for heading in meta["headings"]:
            heading["zh"] = headings[heading["id"]]
        chapter["meta"] = meta
        chapter["language"] = "zh-CN"
        dump(BOOK / f"{meta['id']}.json", chapter)
        # The original remains independently readable with the same Chinese outline.
        source["meta"] = meta
        source["language"] = "en"
        dump(SOURCE / f"{meta['id']}.json", source)
    if preview_chapter:
        print(f"LOCAL PREVIEW {preview_chapter}: {characters} Chinese characters")
        return
    manifest["translation"] = {"language": "zh-CN", "method": "AI-assisted translation", "date": "2026-12-02", "characters": characters, "blocks": total_blocks, "sourceLanguage": "en"}
    dump(BOOK / "manifest.json", manifest)
    dump(BOOK / "search-index.json", search)
    report = {"chapters": len(manifest["chapters"]), "translated_blocks": total_blocks, "chinese_characters": characters, "batches": len(all_batches)}
    dump(CACHE / "report.json", report)
    print("FINALIZED", json.dumps(report, ensure_ascii=False))


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("run", "status", "preview", "finalize"))
    parser.add_argument("--workers", type=int, default=5)
    parser.add_argument("--limit", type=int)
    parser.add_argument("--chapter", default="chapter-01")
    args = parser.parse_args()
    manifest = prepare()
    all_batches = batches(manifest)
    if args.action == "status":
        return status(all_batches)
    if args.action == "finalize":
        return finalize(manifest, all_batches)
    if args.action == "preview":
        return finalize(manifest, all_batches, args.chapter)
    pending = [b for b in all_batches if not b["path"].exists()]
    if args.limit:
        pending = pending[:args.limit]
    print(f"TRANSLATING {len(pending)} remaining batches; {len(all_batches)} total", flush=True)
    config = api_config()
    failures = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        jobs = [pool.submit(translate, batch, config) for batch in pending]
        for done, future in enumerate(as_completed(jobs), 1):
            try:
                state, batch, usage = future.result()
                print(f"OK {done}/{len(pending)} {batch['chapter']} #{batch['index']:03} {state} output={usage.get('output_tokens', 0)}", flush=True)
            except Exception as error:
                failures.append(str(error))
                print(f"FAILED {str(error)[:180]}", flush=True)
    status(all_batches)
    if failures:
        raise SystemExit(f"{len(failures)} batches need another run.")


if __name__ == "__main__":
    main()
