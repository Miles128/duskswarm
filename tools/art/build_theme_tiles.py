#!/usr/bin/env python3
"""用 PIL 从已渲染的 KayKit 地砖 / 墙 / 柱贴图派生熔岩工坊与冰霜墓穴两套主题皮肤（纯调色与程序化细节）。"""

from __future__ import annotations

import pathlib
from PIL import Image

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = REPO_ROOT / "src/assets/sprites/v2"


def load(name: str) -> Image.Image:
    return Image.open(SRC / name).convert("RGBA")


def save(im: Image.Image, name: str) -> None:
    p = SRC / name
    im.save(p, "WEBP", quality=90, method=6)
    print(f"{name}: {p.stat().st_size/1024:.2f} KB")


def grade(im: Image.Image, fr: float, fg: float, fb: float) -> Image.Image:
    r, g, b, a = im.split()
    r = r.point(lambda v: min(255, int(v * fr)))
    g = g.point(lambda v: min(255, int(v * fg)))
    b = b.point(lambda v: min(255, int(v * fb)))
    return Image.merge("RGBA", (r, g, b, a))


def hash01(x: int, y: int, seed: int) -> float:
    h = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def forge_floor(im: Image.Image, seed: int) -> Image.Image:
    # 玄武岩暗砖 + 砖缝余烬亮点
    out = grade(im, 1.12, 0.86, 0.68).copy()
    px = out.load()
    w, h = out.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            n = hash01(x // 2, y // 2, seed)
            # 暗缝处点缀极少量炽热余烬像素（4 个逻辑像素 2x2 小簇）
            if n > 0.992:
                px[x, y] = (255, 128, 38, a)
    return out


def frost_floor(im: Image.Image, seed: int) -> Image.Image:
    out = grade(im, 1.0, 1.12, 1.3).copy()
    px = out.load()
    w, h = out.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            # 积雪薄斑（成片的亮蓝白色，非随机噪点）
            n = hash01(x // 5, y // 3, seed) * 0.7 + hash01(x // 2, y // 2, seed + 9) * 0.3
            if n > 0.82:
                k = min(0.72, (n - 0.82) * 4.0)
                px[x, y] = (
                    int(r + (216 - r) * k),
                    int(g + (234 - g) * k),
                    int(b + (252 - b) * k),
                    a,
                )
    return out


def rune_tint(im: Image.Image, kind: str) -> Image.Image:
    r, g, b, a = im.split()
    out_r, out_g, out_b = Image.new("L", im.size), Image.new("L", im.size), Image.new("L", im.size)
    op_r, op_g, op_b = out_r.load(), out_g.load(), out_b.load()
    pr, pg, pb = r.load(), g.load(), b.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            rv, gv, bv = pr[x, y], pg[x, y], pb[x, y]
            # 金色符文亮度来自 R 通道，G 通道次之；重映射到目标色相
            lum = max(rv, gv)
            if kind == "forge":
                op_r[x, y] = min(255, int(lum * 1.05))
                op_g[x, y] = int(lum * 0.52)
                op_b[x, y] = int(lum * 0.16)
            else:
                op_r[x, y] = int(lum * 0.42)
                op_g[x, y] = min(255, int(lum * 0.92))
                op_b[x, y] = min(255, int(lum * 1.08))
    return Image.merge("RGBA", (out_r, out_g, out_b, a))


def main() -> None:
    for i in range(4):
        base_floor = load("tile-floor.webp" if i == 0 else f"tile-floor-v{i}.webp")
        save(forge_floor(base_floor, 100 + i), "tile-forge-floor.webp" if i == 0 else f"tile-forge-floor-v{i}.webp")
        save(frost_floor(base_floor, 200 + i), "tile-frost-floor.webp" if i == 0 else f"tile-frost-floor-v{i}.webp")
    for i in range(2):
        lavasuf = "tile-lava.webp" if i == 0 else "tile-lava-v1.webp"
        save(grade(load(lavasuf), 1.12, 0.92, 0.76), "tile-forge-lava.webp" if i == 0 else "tile-forge-lava-v1.webp")
        icesuf = "tile-ice.webp" if i == 0 else "tile-ice-v1.webp"
        save(grade(load(icesuf), 0.92, 1.1, 1.28), "tile-frost-ice.webp" if i == 0 else "tile-frost-ice-v1.webp")

    rune = load("tile-rune.webp")
    save(rune_tint(rune, "forge"), "tile-forge-rune.webp")
    save(rune_tint(rune, "frost"), "tile-frost-rune.webp")

    wall, wall1 = load("prop-wall.webp"), load("prop-wall-1.webp")
    save(grade(wall, 1.16, 0.84, 0.66), "prop-wall-forge.webp")
    save(grade(wall1, 1.16, 0.84, 0.66), "prop-wall-forge-1.webp")
    save(grade(wall, 0.84, 1.04, 1.32), "prop-wall-frost.webp")
    save(grade(wall1, 0.84, 1.04, 1.32), "prop-wall-frost-1.webp")

    pil = load("prop-pillar.webp")
    save(grade(pil, 1.18, 0.88, 0.7), "prop-pillar-forge.webp")
    save(grade(pil, 0.86, 1.06, 1.34), "prop-pillar-frost.webp")

    # prop-wall-2 顶面偏暖（米色），随机铺墙会在地牢墙顶形成突兀色块；统一到蓝灰石材色温
    save(grade(load("prop-wall-2.webp"), 0.94, 0.99, 1.13), "prop-wall-2.webp")


if __name__ == "__main__":
    main()
