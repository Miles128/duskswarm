#!/usr/bin/env python3
"""从 v2 正面立牌降采样生成 legacy 64×72 序列帧（512×72，4 待机 + 4 奔跑）。

仅用于第二批 4 种扩充怪（夜翼蝠/石像鬼/腐尸投手/钩魂屠夫）、追加的荒野弩手与新增三职业（萨满/恶魔猎手/武僧）；其余 legacy 立牌
保持既有 0x72 / KayKit 预处理版本不变。v2 立牌同为项目 CC0 衍生资产。
"""

from __future__ import annotations

import pathlib
from PIL import Image

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
V2_DIR = REPO_ROOT / "src/assets/sprites/v2"
OUT_DIR = REPO_ROOT / "src/assets/sprites"

KEYS = [
    "enemy-nightwing",
    "enemy-gargoyle",
    "enemy-hurler",
    "enemy-butcher",
    "enemy-archer",
    "hero-shaman",
    "hero-demon-hunter",
    "hero-monk",
]

# v2 前 8 帧为待机（行 0），后 8 帧为奔跑（行 1）；legacy 每行 4 帧，等距抽样
IDLE_COLS = (0, 2, 4, 6)
RUN_COLS = (0, 2, 4, 6)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for key in KEYS:
        src = V2_DIR / f"{key}.webp"
        sheet = Image.open(src).convert("RGBA")
        out = Image.new("RGBA", (8 * 64, 72), (0, 0, 0, 0))
        for i, col in enumerate(IDLE_COLS):
            cell = sheet.crop((col * 128, 0, col * 128 + 128, 144))
            cell = cell.resize((64, 72), Image.Resampling.LANCZOS)
            out.paste(cell, (i * 64, 0))
        for i, col in enumerate(RUN_COLS):
            cell = sheet.crop((col * 128, 144, col * 128 + 128, 288))
            cell = cell.resize((64, 72), Image.Resampling.LANCZOS)
            out.paste(cell, ((4 + i) * 64, 0))
        dst = OUT_DIR / f"{key}.png"
        out.save(dst, "PNG", optimize=True)
        print(f"{dst.relative_to(REPO_ROOT)} {dst.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
