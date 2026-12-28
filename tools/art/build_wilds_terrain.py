#!/usr/bin/env python3
"""程序化生成暮影荒野地表贴图（非 AI：确定性数学噪声，80×40 菱形对齐）。

输出：3 个苔藓土地底砖变体 tile-turf*，以及羽化边缘的覆盖层 patch-grass / patch-mud / patch-water。
"""

from __future__ import annotations

import math
import pathlib
import random

from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = REPO_ROOT / "src/assets/sprites/v2"

SW, SH = 160, 80
HW, HH = SW / 2.0, SH / 2.0


def hash2(ix: int, iy: int, seed: int) -> float:
    h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h ^= h >> 16
    return (h & 0xFFFF) / 65535.0


def smooth(t: float) -> float:
    return t * t * (3.0 - 2.0 * t)


def vnoise(x: float, y: float, seed: int) -> float:
    ix, iy = math.floor(x), math.floor(y)
    fx, fy = smooth(x - ix), smooth(y - iy)
    a = hash2(ix, iy, seed)
    b = hash2(ix + 1, iy, seed)
    c = hash2(ix, iy + 1, seed)
    d = hash2(ix + 1, iy + 1, seed)
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy


def diamond_factor(px: float, py: float) -> float:
    return abs(px - HW) / HW + abs(py - HH) / HH


def make_turf(seed: int) -> Image.Image:
    im = Image.new("RGBA", (SW, SH))
    px = im.load()
    for y in range(SH):
        for x in range(SW):
            if diamond_factor(x + 0.5, y + 0.5) > 1.0:
                continue
            n = vnoise(x / 18.0, y / 9.0, seed) * 0.65 + vnoise(x / 6.0, y / 3.0, seed + 7) * 0.35
            speck = (hash2(x, y, seed + 99) - 0.5) * 6.0
            v = (n - 0.5) * 22.0 + speck
            r = int(62 + v * 0.85)
            g = int(78 + v)
            b = int(48 + v * 0.6)
            px[x, y] = (r, g, b, 255)
    return im.resize((80, 40), Image.Resampling.LANCZOS)


def make_patch(seed: int, kind: str) -> Image.Image:
    im = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    px = im.load()
    for y in range(SH):
        for x in range(SW):
            df = diamond_factor(x + 0.5, y + 0.5)
            edge_noise = vnoise(x / 11.0, y / 5.5, seed + 31) * 0.22 - 0.11
            edge = df + edge_noise
            if edge > 1.0:
                continue
            # 内部保持较高覆盖，外缘约 18% 宽度羽化
            feather = max(0.0, min(1.0, (1.0 - edge) / 0.18))
            n = vnoise(x / 14.0, y / 7.0, seed)
            if kind == "water":
                col = (int(42 + n * 20), int(96 + n * 26), int(112 + n * 28))
                alpha = int(222 * (0.2 + 0.8 * feather))
            elif kind == "mud":
                col = (int(50 + n * 16), int(58 + n * 16), int(34 + n * 12))
                alpha = int(226 * (0.15 + 0.85 * feather))
            else:
                col = (int(76 + n * 24), int(110 + n * 26), int(52 + n * 16))
                alpha = int(150 * (0.25 + 0.75 * feather))
            px[x, y] = (*col, alpha)
    if kind != "water":
        rng = random.Random(seed * 97 + (3 if kind == "mud" else 1))
        draw = ImageDraw.Draw(im)
        count = 18 if kind == "mud" else 46
        for _ in range(count):
            x = rng.uniform(22, SW - 22)
            y = rng.uniform(10, SH - 10)
            if diamond_factor(x, y) > 0.82:
                continue
            if kind == "mud":
                r = rng.uniform(1.2, 3.0)
                draw.ellipse((x - r * 1.6, y - r * 0.7, x + r * 1.6, y + r * 0.7), fill=(38, 44, 26, 130))
            else:
                for k in range(3):
                    ox = rng.uniform(-3, 3)
                    oy = rng.uniform(-1.5, 1.5)
                    h = rng.uniform(3.5, 7.5)
                    draw.line([(x + ox, y + oy), (x + ox + rng.uniform(-1.8, 1.8), y + oy - h)], fill=(108, 146, 66, 185), width=2)
        im = im.filter(ImageFilter.GaussianBlur(0.45))
    else:
        rng = random.Random(seed * 53 + 11)
        draw = ImageDraw.Draw(im)
        for _ in range(5):
            x = rng.uniform(28, SW - 34)
            y = rng.uniform(16, SH - 16)
            if diamond_factor(x, y) > 0.72:
                continue
            w = rng.uniform(7, 15)
            draw.arc((x - w, y - w * 0.35, x + w, y + w * 0.35), start=10, end=170, fill=(150, 212, 222, 150), width=2)
    return im.resize((80, 40), Image.Resampling.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    items = [
        ("tile-turf", make_turf(101)),
        ("tile-turf-v1", make_turf(202)),
        ("tile-turf-v2", make_turf(303)),
        ("patch-grass", make_patch(404, "grass")),
        ("patch-grass-v1", make_patch(505, "grass")),
        ("patch-mud", make_patch(606, "mud")),
        ("patch-mud-v1", make_patch(707, "mud")),
        ("patch-water", make_patch(808, "water")),
        ("patch-water-v1", make_patch(909, "water")),
    ]
    for name, im in items:
        path = OUT / f"{name}.webp"
        im.save(path, "WEBP", quality=88, method=6)
        print(f"{name}.webp: {path.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
