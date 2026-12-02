"""Extract the user-supplied book into reflowable text and faithfully cropped figures.

Requires PyMuPDF and Pillow. The original PDF never leaves this workspace
except as the explicitly included original-book asset.
"""
from __future__ import annotations

import html
import json
import re
import shutil
from collections import Counter
from pathlib import Path

import fitz
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "book"
FIGURES = OUT / "figures"

TABLE_DATA = {
    180: {
        "label": "TABLE 3.1", "text": "Door schedule",
        "headers": ["Quantity", "Door Type", "Door Material", "Frame Type", "Frame Material", "Door Opening Size", "HDW Set"],
        "rows": [["1", "1", "Wood", "A", "HM", "3′0″ × 7′0″", "05"], ["2", "10", "WD and TG", "A", "HM", "3′0″ × 7′0″", "14"], ["3", "1", "Wood", "A", "HM", "3′0″ × 7′0″", "03"]],
    },
    181: {
        "label": "TABLE 3.2", "text": "Level 1-3 asset schedule",
        "headers": ["Quantity", "Model Type", "Model Name", "Location"],
        "rows": [["15", "Half-pipe side", "Skatepark01_2x2.blend", "Skate park 2"], ["8", "Half-pipe ground", "CityFloor_Concrete_2x2.blend", "Skate park 2"], ["4", "Electric fences", "CityTrap_ElectricFence02_2tile.blend", "Skate park 2"]],
    },
}

CHAPTERS = [
    ("foreword", "序言", "Foreword", 19, "卷首", "关于建筑、游戏与跨学科设计的开篇。"),
    ("acknowledgments", "致谢", "Acknowledgments", 25, "卷首", "那些参与、支持并启发了这本书的人。"),
    ("author", "关于作者", "About the Author", 27, "卷首", "Christopher W. Totten 的设计、教学与研究经历。"),
    ("introduction", "引言", "Introduction", 29, "卷首", "从建筑的视角重新认识游戏空间，以及本书的阅读方式。"),
    ("chapter-01", "建筑与关卡设计简史", "A Brief History of Architecture and Level Design", 47, "基础与方法", "沿着建筑与游戏空间的历史，理解视线、象征和空间体验如何影响设计。"),
    ("chapter-02", "关卡设计师的绘图方法", "Drawing for Level Designers", 97, "基础与方法", "从线条、平剖面到概念图，把空间想法变成可讨论、可实现的设计。"),
    ("chapter-03", "关卡设计工作流", "Level Design Workflows", 155, "基础与方法", "从核心机制出发，经过原型、灰盒与试玩，让关卡逐步成形。"),
    ("chapter-04", "游戏空间的基本构成", "Basic Gamespaces", 191, "空间与体验", "理解图底关系、迷宫、空间尺度与节点，建立游戏空间的基本词汇。"),
    ("chapter-05", "通过环境美术传达信息", "Communicating through Environment Art", 259, "空间与体验", "借助视觉符号、构图与环境，引导玩家阅读空间、学习规则。"),
    ("chapter-06", "以危险的建筑营造刺激", "Building Exciting Levels with Dangerous Architecture", 303, "空间与体验", "从生存本能、脆弱感与不确定性出发，设计紧张而有节奏的体验。"),
    ("chapter-07", "游戏空间中的奖励", "Rewards in Gamespaces", 345, "空间与体验", "用探索、发现与奖励组织玩家的行动，并赋予空间意义。"),
    ("chapter-08", "1–1：教学关卡", "Level 1–1: The Tutorial Level", 371, "叙事与系统", "让环境成为老师，在实际行动中教会玩家游戏的语言。"),
    ("chapter-09", "游戏空间中的叙事", "Storytelling in Gamespaces", 433, "叙事与系统", "让场景、路径和玩家的发现共同承担叙事。"),
    ("chapter-10", "可能性空间与世界构建", "Possibility Spaces and Worldbuilding", 475, "叙事与系统", "把规则、环境和想象连接起来，构建可以被探索的世界。"),
    ("chapter-11", "程序生成关卡", "Working with Procedurally Generated Levels", 521, "叙事与系统", "在规则与变化之间，理解程序生成空间的结构与设计方法。"),
    ("chapter-12", "用关卡设计影响社交互动", "Influencing Social Interaction with Level Design", 549, "叙事与系统", "研究空间怎样促成相遇、合作、竞争与社群。"),
    ("chapter-13", "关卡中的声音、音乐与节奏", "Sound, Music, and Rhythm in Level Design", 575, "叙事与系统", "从听觉与节奏出发，组织玩家对空间和时间的感知。"),
    ("conclusion", "结语", "Conclusion", 601, "卷末", "回到跨学科的设计实践，继续思考建筑与关卡设计的联系。"),
    ("index", "原书索引", "Index", 603, "卷末", "查阅原书中的术语、作品、人物和印刷页码。"),
]

TRANSLATIONS = {
    "Breaking the Rules of Level Design": "打破关卡设计的规则",
    "An Experiential History of Architecture": "建筑的体验史",
    "Elements of Architecture and Level Design": "建筑与关卡设计的要素",
    "Functional Requirements": "功能需求",
    "Usability": "可用性",
    "Delight": "愉悦",
    "The History of Gamespaces": "游戏空间的历史",
    "Ways of Seeing for Level Design": "观察关卡设计的方法",
    "Summary": "本章小结",
    "Exercises": "练习",
    "Endnotes": "注释与参考资料",
    "Industry Perspectives": "业界视角",
    "Level Design Goals": "关卡设计的目标",
    "Non-Digital Level Design Techniques": "非数字关卡设计方法",
    "Digital Level Design Tools": "数字关卡设计工具",
    "Form Follows Function": "形式追随功能",
    "Level Design Workflows": "关卡设计工作流",
    "Level Design Scheduling": "关卡设计的进度安排",
    "Architectural Spatial Arrangements": "建筑空间的组织",
    "Historic Gamespace Structures": "历史上的游戏空间结构",
    "Spatial Size Types": "空间尺度类型",
    "Molecule Level Spaces": "分子式关卡空间",
    "Hub Spaces": "枢纽空间",
    "Sandbox Gamespaces": "沙盒游戏空间",
    "Working with Camera Views": "运用镜头视角",
    "Enemies as Alternative Architecture": "敌人作为另一种建筑",
    "Figure–Ground": "图与底",
    "Form–Void": "形式与空隙",
    "Arrivals": "抵达",
    "Genius Loci": "场所精神",
    "Labyrinth": "单径迷宫",
    "Maze": "多径迷宫",
    "Rhizome": "根茎结构",
    "Narrow Space": "狭窄空间",
    "Intimate Space": "亲密空间",
    "Prospect Space": "开阔空间",
    "Teaching Theories for Game Levels": "游戏关卡的教学理论",
    "Symbols and Visual Design in Games": "游戏中的符号与视觉设计",
    "Architectural Forms and Types": "建筑的形式与类型",
    "Controlling Information in Memory Palaces": "记忆宫殿中的信息控制",
    "Survival Instincts and Game Complexity": "生存本能与游戏复杂度",
    "Rewards in Gamespaces": "游戏空间中的奖励",
    "Storytelling in Gamespaces": "游戏空间中的叙事",
}
TRANSLATIONS = {k.casefold(): v for k, v in TRANSLATIONS.items()}


def clean(text: str) -> str:
    text = text.replace("\u00ad", "").replace("\ufeff", "").replace("\u200b", "")
    for a, b in {"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl"}.items():
        text = text.replace(a, b)
    return re.sub(r"\s+", " ", text).strip()


def plain_heading(text: str) -> str:
    text = clean(text)
    if text.isupper():
        text = text.title()
        for a, b in [(" Of ", " of "), (" The ", " the "), (" And ", " and "), (" In ", " in "), (" For ", " for "), (" To ", " to "), (" With ", " with ")]:
            text = text.replace(a, b)
    return text


def render_region(page, region, name, scale=2.4):
    """Reuse already-verified crops when iterating on semantic text extraction."""
    target = FIGURES / name
    if target.exists():
        with Image.open(target) as im:
            return im.width, im.height
    pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), clip=region, alpha=False)
    Image.frombytes("RGB", (pix.width, pix.height), pix.samples).save(target, "WEBP", quality=87, method=6)
    return pix.width, pix.height


def main() -> None:
    source = next(ROOT.glob("*.pdf"))
    doc = fitz.open(source)
    FIGURES.mkdir(parents=True, exist_ok=True)
    all_meta = []
    search = []
    counters = Counter()

    for ci, (cid, zh, en, start, group, description) in enumerate(CHAPTERS):
        end = CHAPTERS[ci + 1][3] - 1 if ci + 1 < len(CHAPTERS) else len(doc)
        blocks: list[dict] = []
        pending: dict | None = None
        section = ""
        notes_mode = False
        drop_cap = ""
        previous_line = None

        def flush():
            nonlocal pending
            if pending and clean(pending["text"]):
                pending["text"] = clean(pending["text"])
                pending["html"] = pending["html"].strip()
                blocks.append(pending)
            pending = None

        def add_line(text, rich, page, kind="p", force=False):
            nonlocal pending
            if force or (pending and pending["type"] != kind):
                flush()
            if pending is None:
                pending = {"type": kind, "text": text, "html": rich, "page": page}
            else:
                # A trailing hyphen at a physical line break is usually discretionary.
                # Preserve true compounds when the next fragment begins with a capital.
                if pending["text"].endswith("-") and text[:1].islower():
                    pending["text"] = pending["text"][:-1] + text
                    pending["html"] = re.sub(r"-(</(?:em|strong)>)?$", lambda m: m[1] or "", pending["html"]) + rich
                else:
                    pending["text"] += " " + text
                    pending["html"] += " " + rich

        for page_no in range(start, end + 1):
            page = doc[page_no - 1]
            data = page.get_text("dict")
            lines = []
            image_rects = [fitz.Rect(b["bbox"]) for b in data["blocks"] if b["type"] == 1]
            for b in data["blocks"]:
                if b["type"] != 0:
                    continue
                for line in b["lines"]:
                    spans = [s for s in line["spans"] if s["text"].strip()]
                    if not spans:
                        continue
                    text = clean("".join(s["text"] for s in spans))
                    rect = fitz.Rect(line["bbox"])
                    if not text or rect.y0 < 52:
                        continue
                    if page_no == start and rect.y0 > 585 and len(text) < 9:
                        continue
                    if re.match(r"^C\s*h\s*a\s*p\s*t\s*e\s*r", text, re.I):
                        continue
                    lines.append({"text": text, "spans": spans, "rect": rect, "block": b})
            # Index pages have two columns; retain each column's order.
            lines.sort(key=lambda l: ((0 if l["rect"].x0 < 210 else 1) if cid == "index" else 0, round(l["rect"].y0 / 2) * 2, l["rect"].x0))
            # Extract captions as whole runs; caption typography is smaller than prose.
            captions = []
            used = set()
            for li, line in enumerate(lines):
                if not re.match(r"^(FIGURE|TABLE)\s+\d", line["text"]) or max(s["size"] for s in line["spans"]) > 10.2 or not any("Optima" in s["font"] and re.match(r"^(FIGURE|TABLE)", s["text"]) for s in line["spans"]):
                    continue
                caption_lines = [line]
                used.add(li)
                for lj in range(li + 1, len(lines)):
                    nl = lines[lj]
                    size = max(s["size"] for s in nl["spans"])
                    if nl["rect"].y0 > caption_lines[-1]["rect"].y1 + 7 or size > 10.2 or re.match(r"^(FIGURE|TABLE)\s+", nl["text"]):
                        break
                    caption_lines.append(nl)
                    used.add(lj)
                cap_text = ""
                for cl in caption_lines:
                    if cap_text.endswith("-") and cl["text"][:1].islower():
                        cap_text = cap_text[:-1] + cl["text"]
                    else:
                        cap_text += (" " if cap_text else "") + cl["text"]
                captions.append({"lines": caption_lines, "text": cap_text, "top": line["rect"].y0})

            figure_items = []
            assigned_images = set()
            last_caption_bottom = 52
            for fi, caption in enumerate(captions):
                if caption["text"].startswith("TABLE") and page_no in TABLE_DATA:
                    table_end = next((l["rect"].y0 for l in lines if l["rect"].y0 > caption["top"] and max(s["size"] for s in l["spans"]) > 10.5), 615)
                    for li, line in enumerate(lines):
                        if caption["top"] <= line["rect"].y0 < table_end:
                            used.add(li)
                    table = TABLE_DATA[page_no]
                    figure_items.append({"type": "table", **table, "page": page_no, "_top": caption["top"]})
                    counters["tables"] += 1
                    last_caption_bottom = table_end
                    continue
                relevant = [(ii, r) for ii, r in enumerate(image_rects) if ii not in assigned_images and r.y1 <= caption["top"] + 2 and r.y0 >= last_caption_bottom - 3]
                # Include all raster pieces of a multi-panel illustration.
                # Labels are retained by rendering the actual source page region.
                if relevant:
                    region = fitz.Rect(relevant[0][1])
                    for ii, r in relevant:
                        region |= r
                        assigned_images.add(ii)
                    region.y1 = min(caption["top"] - 4, max(region.y1, region.y0 + 1))
                    # Nearby vector / text annotations may sit just outside the image.
                    for line in lines:
                        r = line["rect"]
                        if region.y0 - 5 <= r.y0 < caption["top"] - 6 and r.intersects(fitz.Rect(region.x0 - 15, region.y0 - 5, region.x1 + 15, region.y1 + 5)):
                            if all("MinionPro" not in s["font"] for s in line["spans"]):
                                region |= r
                    region = fitz.Rect(max(45, region.x0 - 4), max(52, region.y0 - 4), min(page.rect.width - 45, region.x1 + 4), min(caption["top"] - 3, region.y1 + 4))
                    name = f"p{page_no:03d}-{fi + 1}.webp"
                    width, height = render_region(page, region, name)
                    label = re.match(r"^((?:FIGURE|TABLE)\s+[\d.]+)", caption["text"])
                    figure_items.append({
                        "type": "figure", "src": f"figures/{name}", "text": caption["text"],
                        "label": label[1] if label else "", "page": page_no,
                        "width": width, "height": height, "_top": region.y0,
                        "_rect": region,
                    })
                    counters["figures"] += 1
                else:
                    # Vector-only diagrams: use the blank region directly above caption.
                    prev_bottom = last_caption_bottom
                    for line in lines:
                        if line["rect"].y1 < caption["top"] - 22 and any("MinionPro" in s["font"] and s["size"] >= 10.5 for s in line["spans"]):
                            prev_bottom = max(prev_bottom, line["rect"].y1)
                    drawings = [dr["rect"] for dr in page.get_drawings() if dr["rect"].y0 >= prev_bottom + 3 and dr["rect"].y1 < caption["top"]]
                    if drawings:
                        region = fitz.Rect(55, prev_bottom + 5, 386, caption["top"] - 5)
                        name = f"p{page_no:03d}-{fi + 1}.webp"
                        width, height = render_region(page, region, name)
                        figure_items.append({"type": "figure", "src": f"figures/{name}", "text": caption["text"], "label": "", "page": page_no, "width": width, "height": height, "_top": region.y0, "_rect": region})
                        counters["figures"] += 1
                    else:
                        counters["unmatched_captions"] += 1
                        figure_items.append({"type": "caption", "text": caption["text"], "html": html.escape(caption["text"]), "page": page_no, "_top": caption["top"]})
                last_caption_bottom = max(l["rect"].y1 for l in caption["lines"])

            # Also preserve illustrations such as author portraits without numbered captions.
            for ii, rect in enumerate(image_rects):
                if ii in assigned_images or rect.width < 35 or rect.height < 30:
                    continue
                if any(rect.intersects(f.get("_rect", fitz.Rect())) for f in figure_items):
                    continue
                name = f"p{page_no:03d}-image-{ii + 1}.webp"
                region = fitz.Rect(rect.x0 - 2, rect.y0 - 2, rect.x1 + 2, rect.y1 + 2)
                width, height = render_region(page, region, name, 2.2)
                figure_items.append({"type": "figure", "src": f"figures/{name}", "text": "", "label": "", "page": page_no, "width": width, "height": height, "_top": region.y0, "_rect": region})
                counters["figures"] += 1

            events = []
            for li, line in enumerate(lines):
                if li in used:
                    continue
                if any(f.get("_rect", fitz.Rect()).contains(line["rect"].tl) for f in figure_items):
                    continue
                events.append((line["rect"].y0, "line", line))
            events.extend((f["_top"], "figure", f) for f in figure_items)
            if cid == "index":
                # Lines already sorted by column; don't interleave again by y coordinate.
                events = [(i, "line", l) for i, l in enumerate(lines) if i not in used]
                events.extend((len(lines) + i, "figure", figure) for i, figure in enumerate(figure_items))
            else:
                events.sort(key=lambda e: e[0])
            previous_line = None
            for _, event_type, item in events:
                if event_type == "figure":
                    flush()
                    blocks.append({k: v for k, v in item.items() if not k.startswith("_")})
                    previous_line = None
                    continue
                text, spans, rect = item["text"], item["spans"], item["rect"]
                biggest = max(spans, key=lambda s: s["size"])
                size, font = biggest["size"], biggest["font"]
                if size > 31 and len(text) <= 3:
                    drop_cap = text
                    continue
                if drop_cap:
                    prefix = drop_cap.rstrip() + (" " if drop_cap == "A" and text.startswith("lot ") else "")
                    text = prefix + text
                    spans = [{"text": prefix, "font": "MinionPro-Regular", "size": 11, "flags": 0}] + spans
                    drop_cap = ""
                # The book's existing chapter title is represented by the site masthead.
                if "OceanSans" in font and page_no == start:
                    continue
                level = 0
                if "OceanSans" in font:
                    level = 2
                elif "Optima" in font and size >= 13:
                    level = 3
                elif "Optima" in font and size >= 11.8:
                    level = 2
                elif "Optima" in font and 10.8 <= size <= 11.3:
                    level = 3
                elif "Optima" in font and "Italic" in font and 10.3 <= size <= 10.7:
                    level = 4
                elif "Optima" in font and "Bold" in font and size >= 9.9 and text.isupper():
                    level = 3
                if level:
                    flush()
                    title = plain_heading(text)
                    # Multi-line display headings are merged.
                    if blocks and blocks[-1]["type"] == "heading" and blocks[-1]["page"] == page_no and previous_line and rect.y0 - previous_line["rect"].y1 < 15:
                        blocks[-1]["text"] += " " + title
                        blocks[-1]["zh"] = TRANSLATIONS.get(blocks[-1]["text"].casefold(), "")
                    else:
                        blocks.append({"type": "heading", "level": level, "text": title, "zh": TRANSLATIONS.get(title.casefold(), ""), "page": page_no})
                    section = title
                    notes_mode = title.casefold() == "endnotes"
                    previous_line = item
                    continue
                if not any("Minion" in s["font"] or "Optima" in s["font"] or "STIX" in s["font"] for s in spans):
                    continue
                rich = ""
                for span in spans:
                    t = html.escape(clean(span["text"]))
                    if not t:
                        continue
                    if span["size"] < 8 and re.fullmatch(r"\d{1,3}", t):
                        t = f'<sup data-note="{t}">{t}</sup>'
                    elif "-It" in span["font"] or "Italic" in span["font"]:
                        t = f"<em>{t}</em>"
                    elif "Bold" in span["font"]:
                        t = f"<strong>{t}</strong>"
                    # Preserve spaces between font spans; no spaces before punctuation/superscripts.
                    if rich and not t.startswith("<sup") and not re.match(r"^[,.;:!?)}\]’]", t):
                        if span["text"].startswith(" ") or rich.endswith(" "):
                            rich += " "
                    rich += t
                    if span["text"].endswith(" "):
                        rich += " "
                if not rich:
                    rich = html.escape(text)
                list_match = re.match(r"^(\d+)[.)]\s+", text)
                is_bullet = text.startswith(("•", "◾", "▪"))
                kind = "note" if notes_mode else ("li" if list_match or is_bullet else "p")
                if pending and pending["type"] in ("li", "note") and not list_match and rect.x0 > 77:
                    kind = pending["type"]
                new_para = bool(list_match or is_bullet)
                if previous_line:
                    gap = rect.y0 - previous_line["rect"].y1
                    new_para |= gap > 6
                    # A 12pt indent marks a new paragraph in the source.
                    new_para |= (69 <= rect.x0 <= 73 and size > 10.5)
                    new_para |= (81 <= rect.x0 <= 85 and "Optima" in font and 9.2 <= size <= 9.8)
                    if pending and pending["type"] == "note" and not list_match:
                        new_para = False
                elif pending:
                    # Continue text over a source-page boundary unless indented.
                    new_para |= 69 <= rect.x0 <= 73 and not pending["text"].endswith("-")
                if cid == "index":
                    new_para = rect.x0 < 63 or 224 <= rect.x0 <= 231
                    kind = "index"
                # A chapter-opening epigraph is a separate quotation.
                if page_no == start and cid == "chapter-04" and "thoughtful making" in text:
                    kind, new_para = "quote", True
                if page_no == start and cid == "chapter-04" and "KAHN" in text:
                    kind, new_para = "attribution", True
                add_line(text, rich, page_no, kind, new_para)
                previous_line = item
        flush()

        # Epigraphs are indented line-by-line in print. Reconstruct them as
        # complete quotations rather than treating each line as a paragraph.
        if number_if_chapter := re.match(r"chapter-(\d+)", cid):
            number = int(number_if_chapter[1])
            if number == 8 and blocks and blocks[0]["text"] == "The Tutorial Level":
                blocks.pop(0)
            if number in (5, 6, 7, 8, 10, 11, 12, 13):
                attributions = [i for i, b in enumerate(blocks) if b["page"] == start and b["text"].startswith("—")]
                if attributions:
                    prefix = []
                    quote_parts = []
                    for b in blocks[:attributions[-1] + 1]:
                        if b["text"].startswith("—"):
                            if quote_parts:
                                joined_text = ""
                                joined_html = ""
                                for q in quote_parts:
                                    if joined_text.endswith("-") and q["text"][:1].islower():
                                        joined_text = joined_text[:-1] + q["text"]
                                        joined_html = re.sub(r"-(</(?:em|strong)>)?$", lambda m: m[1] or "", joined_html) + q.get("html", html.escape(q["text"]))
                                    else:
                                        joined_text += (" " if joined_text else "") + q["text"]
                                        joined_html += (" " if joined_html else "") + q.get("html", html.escape(q["text"]))
                                prefix.append({"type": "quote", "text": joined_text, "html": joined_html, "page": start})
                                quote_parts = []
                            prefix.append({**b, "type": "attribution"})
                        else:
                            quote_parts.append(b)
                    blocks = prefix + blocks[attributions[-1] + 1:]
        # Repair continuations that happen to share the print paragraph indent.
        rebuilt = []
        learning_list = False
        for b in blocks:
            if b["type"] == "heading":
                learning_list = False
            if b["type"] == "p" and b["text"] == "What you will learn in this chapter:":
                learning_list = True
                rebuilt.append(b)
                continue
            if learning_list and b["type"] == "p" and len(b["text"]) < 110:
                b = {**b, "type": "li"}
            if rebuilt and b["type"] == "p" and rebuilt[-1]["type"] == "p" and b["text"][:1].islower() and not re.search(r"[.!?:;”]$", rebuilt[-1]["text"]):
                prev = rebuilt[-1]
                if prev["text"].endswith("-"):
                    prev["text"] = prev["text"][:-1] + b["text"]
                    prev["html"] = prev["html"].removesuffix("-") + b["html"]
                else:
                    prev["text"] += " " + b["text"]
                    prev["html"] += " " + b["html"]
            else:
                rebuilt.append(b)
        blocks = rebuilt

        # Assign stable IDs used by navigation, search and saved reading positions.
        heading_meta = []
        for bi, block in enumerate(blocks):
            block["id"] = f"b{bi:04d}"
            if block["type"] == "heading":
                heading_meta.append({k: block[k] for k in ["id", "text", "zh", "level", "page"]})
            if block["type"] in ("p", "li", "heading", "note", "index", "caption", "figure", "table", "quote", "attribution"):
                search_text = block["text"]
                if block["type"] == "table":
                    search_text += " " + " ".join(block["headers"]) + " " + " ".join(" ".join(row) for row in block["rows"])
                search.append({"chapter": cid, "id": block["id"], "text": search_text, "type": block["type"], "page": block["page"]})
        words = sum(len(b.get("text", "").split()) for b in blocks)
        number = int(cid.split("-")[-1]) if cid.startswith("chapter-") else None
        meta = {"id": cid, "number": number, "title": zh, "english": en, "startPage": start, "endPage": end,
                "printedStart": start - 46 if start >= 47 else None, "group": group, "description": description,
                "words": words, "minutes": max(1, round(words / 220)), "headings": heading_meta,
                "figures": sum(b["type"] == "figure" for b in blocks)}
        (OUT / f"{cid}.json").write_text(json.dumps({"meta": meta, "blocks": blocks}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        all_meta.append(meta)
        counters["words"] += words
        counters["blocks"] += len(blocks)
        print(f"{cid}: {words:,} words, {len(blocks)} blocks, {meta['figures']} illustrations", flush=True)

    book = {"title": "建筑视角下的关卡设计", "english": "An Architectural Approach to Level Design",
            "author": "Christopher W. Totten", "edition": "第二版 · 2019", "publisher": "CRC Press",
            "pages": len(doc), "chapters": all_meta, "stats": dict(counters)}
    (OUT / "manifest.json").write_text(json.dumps(book, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (OUT / "search-index.json").write_text(json.dumps(search, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # Keep the supplied edition available for source-page verification.
    if not (OUT / "original.pdf").exists():
        shutil.copyfile(source, OUT / "original.pdf")
    print(json.dumps(dict(counters), ensure_ascii=False))


if __name__ == "__main__":
    main()
