"""Build a small, local Chinese variable font for the actual interface text.

The source is Google's SIL OFL Noto Serif SC variable font:
https://github.com/google/fonts/tree/main/ofl/notoserifsc
Download NotoSerifSC[wght].ttf to tmp/fonts/noto-serif-sc.ttf before running.
Requires fonttools[woff].
"""
from pathlib import Path
import json

from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
text = "".join(p.read_text(encoding="utf-8") for p in (root / "src").rglob("*") if p.suffix in (".tsx", ".ts", ".css"))
text += json.dumps(json.loads((root / "public/book/manifest.json").read_text(encoding="utf-8")), ensure_ascii=False)
text += "".join(chr(i) for i in range(32, 127))
text += "，。；：？！「」『』（）《》〈〉、·—–…"
font = TTFont(root / "tmp/fonts/noto-serif-sc.ttf")
options = subset.Options()
options.layout_features = ["*"]
options.flavor = "woff2"
subsetter = subset.Subsetter(options=options)
subsetter.populate(text=text)
subsetter.subset(font)
font.flavor = "woff2"
out = root / "public/fonts"
out.mkdir(parents=True, exist_ok=True)
font.save(out / "noto-serif-sc-subset.woff2")
print(f"Subset: {len(set(text))} characters, {(out / 'noto-serif-sc-subset.woff2').stat().st_size:,} bytes")
