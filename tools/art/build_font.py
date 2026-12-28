#!/usr/bin/env python3
"""把 Cinzel 可变字体实例化为 Bold(700) 子集 woff2，并复制 OFL 许可到字体许可目录。"""

from __future__ import annotations

import pathlib
import shutil
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC_TTF = REPO_ROOT / "assets_src/fonts/Cinzel-Variable.ttf"
SRC_OFL = REPO_ROOT / "assets_src/fonts/Cinzel-OFL.txt"
DST_FONT = REPO_ROOT / "src/assets/fonts/cinzel-700.woff2"
DST_OFL_DIR = REPO_ROOT / "src/assets/fonts/licenses/cinzel"


def main() -> None:
    font = TTFont(str(SRC_TTF))
    if "fvar" in font:
        font = instancer.instantiateVariableFont(font, {"wght": 700}, inplace=False)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.desubroutinize = True
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    opts.notdef_outline = True
    sub = subset.Subsetter(options=opts)
    chars = (
        "".join(chr(c) for c in range(32, 127))
        + "·×—–…「」『』【】《》、。，！？：；（）【】0123456789"
    )
    sub.populate(text=chars)
    sub.subset(font)
    font.flavor = "woff2"
    DST_FONT.parent.mkdir(parents=True, exist_ok=True)
    font.save(str(DST_FONT))
    DST_OFL_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(SRC_OFL, DST_OFL_DIR / "OFL.txt")
    print(f"cinzel-700.woff2: {DST_FONT.stat().st_size/1024:.1f} KB")


if __name__ == "__main__":
    main()
