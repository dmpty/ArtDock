"""Build the bundled web fonts from the source font files.

Usage (needs fontTools + brotli):
    python packages/web/scripts/subset-fonts.py [FONT_SOURCE_DIR]

FONT_SOURCE_DIR defaults to E:/fonts and must contain:
  - Ubuntu_Mono
  - 09_SourceHanSansSC/OTF/SimplifiedChinese (preferred UI CJK+Latin font, has full CFF hinting)
  - GlowSansSC-Normal-v0.93 (optional fallback)

Important: keep hinting=True so Windows DirectWrite / ClearType renders crisp
strokes on 100%/125% DPI 2K screens in dark mode.
"""

import re
import sys
from pathlib import Path

from fontTools import subset

REPO = Path(__file__).resolve().parents[3]
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else "E:/fonts")
OUT = REPO / "packages" / "web" / "src" / "assets" / "fonts"

UBUNTU = [
    ("UbuntuMono-Regular.ttf", "ubuntu-mono-400.woff2"),
    ("UbuntuMono-Bold.ttf", "ubuntu-mono-700.woff2"),
]

SOURCE_HAN = [
    ("SourceHanSansSC-Regular.otf", "source-han-sans-sc-400.woff2"),
    ("SourceHanSansSC-Medium.otf", "source-han-sans-sc-500.woff2"),
    ("SourceHanSansSC-Bold.otf", "source-han-sans-sc-700.woff2"),
]


def cjk_charset() -> set[int]:
    chars: set[int] = set(range(0x20, 0x7F)) | set(range(0xA0, 0x100))
    for lo, hi in [
        (0x2000, 0x206F),
        (0x2190, 0x21FF),
        (0x2460, 0x24FF),
        (0x25A0, 0x25FF),
        (0x2700, 0x27BF),
        (0x3000, 0x303F),
        (0xFF00, 0xFFEF),
    ]:
        chars |= set(range(lo, hi + 1))
    for hi_byte in range(0xA1, 0xF8):
        for lo_byte in range(0xA1, 0xFF):
            try:
                chars.add(ord(bytes([hi_byte, lo_byte]).decode("gb2312")))
            except UnicodeDecodeError:
                pass
    pattern = re.compile(r"[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]")
    for folder in ["packages/web/src", "packages/shared/src", "packages/server/src", "integrations"]:
        for path in (REPO / folder).rglob("*"):
            if path.suffix in {".ts", ".tsx", ".md", ".css", ".html"}:
                chars |= {ord(c) for c in pattern.findall(path.read_text(encoding="utf-8"))}
    return chars


def build(src: Path, dst: Path, unicodes, hinting: bool) -> None:
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.hinting = hinting
    options.desubroutinize = False
    font = subset.load_font(str(src), options)
    subsetter = subset.Subsetter(options)
    if unicodes is None:
        subsetter.populate(unicodes=font.getBestCmap().keys())
    else:
        subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)
    subset.save_font(font, str(dst), options)
    print(f"{dst.name}: {dst.stat().st_size / 1024:.0f} KiB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, out in UBUNTU:
        build(SRC / "Ubuntu_Mono" / name, OUT / out, None, True)

    charset = cjk_charset()
    print(f"CJK + UI charset: {len(charset)} code points")
    sh_dir = SRC / "09_SourceHanSansSC" / "OTF" / "SimplifiedChinese"
    for name, out in SOURCE_HAN:
        build(sh_dir / name, OUT / out, charset, True)


if __name__ == "__main__":
    main()
