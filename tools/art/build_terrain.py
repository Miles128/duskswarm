#!/usr/bin/env python3
"""程序化生成 5 种特殊地形的高清贴图（非 AI：确定性数学噪声与矢量线条绘制，80×40 菱形对齐）。"""

from __future__ import annotations

import math
import pathlib
import random
from PIL import Image, ImageDraw

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = REPO_ROOT / "src/assets/sprites/v2"

SW, SH = 320, 160  # 4 倍超采样后降到 80×40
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
    return abs(px - HW) / HW + abs(py - HH) / HH  # <= 1 在菱形内


def make_lava(seed: int) -> Image.Image:
    im = Image.new("RGBA", (SW, SH))
    px = im.load()
    for y in range(SH):
        for x in range(SW):
            if diamond_factor(x + 0.5, y + 0.5) > 1.0:
                px[x, y] = (0, 0, 0, 0)
                continue
            n = vnoise(x / 34.0, y / 17.0, seed)
            n2 = vnoise(x / 15.0, y / 7.5, seed + 3)
            field = n * 0.65 + n2 * 0.35
            crack = abs(field - 0.5)
            if crack < 0.028:
                t = 1.0 - crack / 0.028
                col = (255, int(170 + 65 * t), int(60 + 120 * t * t))
            elif crack < 0.075:
                g = 1.0 - (crack - 0.028) / 0.047
                col = (int(85 + 130 * g), int(26 + 45 * g), 22)
            else:
                v = 22 + int(18 * n2)
                col = (v + 8, v, v + 6)
            px[x, y] = (*col, 255)
    return im


def make_ice(seed: int) -> Image.Image:
    im = Image.new("RGBA", (SW, SH))
    px = im.load()
    for y in range(SH):
        for x in range(SW):
            if diamond_factor(x + 0.5, y + 0.5) > 1.0:
                px[x, y] = (0, 0, 0, 0)
                continue
            n = vnoise(x / 48.0, y / 24.0, seed)
            ridge = abs(vnoise(x / 26.0, y / 13.0, seed + 11) - 0.5)
            crack = max(0.0, 1.0 - ridge / 0.025)
            sheen = max(0.0, 1.0 - abs(n - 0.62) / 0.06)
            r = int(58 + 32 * n + 85 * crack + 45 * sheen)
            g = int(112 + 40 * n + 70 * crack + 45 * sheen)
            b = int(152 + 42 * n + 50 * crack + 30 * sheen)
            px[x, y] = (min(255, r), min(255, g), min(255, b), 255)
    return im


def make_swamp(seed: int) -> Image.Image:
    im = Image.new("RGBA", (SW, SH))
    px = im.load()
    for y in range(SH):
        for x in range(SW):
            if diamond_factor(x + 0.5, y + 0.5) > 1.0:
                px[x, y] = (0, 0, 0, 0)
                continue
            n = vnoise(x / 38.0, y / 19.0, seed)
            n2 = vnoise(x / 14.0, y / 7.0, seed + 7)
            pool = n * 0.7 + n2 * 0.3
            if pool > 0.56:
                rim = min(1.0, (pool - 0.56) / 0.06)
                col = (int(46 + 26 * rim), int(88 + 32 * rim), int(46 + 14 * rim))
            else:
                col = (30 + int(14 * n2), 48 + int(18 * n2), 34 + int(10 * n2))
            px[x, y] = (*col, 255)
    return im


def make_grass(seed: int) -> Image.Image:
    rng = random.Random(seed)
    im = Image.new("RGBA", (SW, SH))
    px = im.load()
    for y in range(SH):
        for x in range(SW):
            d = diamond_factor(x + 0.5, y + 0.5)
            if d > 1.0:
                continue
            n = vnoise(x / 40.0, y / 20.0, seed)
            base = (38 + int(16 * n), 64 + int(24 * n), 40 + int(12 * n))
            # 菱形边缘做噪声扰动羽化，融入石砖地面
            jag = (vnoise(x / 9.0, y / 4.5, seed + 5) - 0.5) * 0.12
            edge_alpha = max(0.0, min(1.0, (1.0 - (d + jag)) * 5.0))
            a = int(255 * edge_alpha)
            px[x, y] = (*base, a)
    dr = ImageDraw.Draw(im)
    for _ in range(95):
        x = rng.randint(40, SW - 40)
        y = rng.randint(20, SH - 20)
        if diamond_factor(x, y) > 0.86:
            continue
        g = rng.randint(95, 145)
        col = (int(g * 0.62), g, int(g * 0.42), 230)
        dr.line([(x, y), (x + rng.randint(-4, 4), y - rng.randint(8, 18))], fill=col, width=3)
    return im


def make_rune() -> Image.Image:
    im = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    # 菱形底砖 + 椭圆符文环（压扁 y 成 2:1 透视）
    base = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    bpx = base.load()
    for y in range(SH):
        for x in range(SW):
            if diamond_factor(x + 0.5, y + 0.5) <= 1.0:
                n = vnoise(x / 30.0, y / 15.0, 99)
                bpx[x, y] = (44 + int(12 * n), 42 + int(10 * n), 54 + int(12 * n), 255)
    im = base
    # 在椭圆法阵层绘制发光符文线
    ring = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    dr = ImageDraw.Draw(ring)
    bbox = (HW - 92, HH - 46, HW + 92, HH + 46)
    dr.ellipse(bbox, outline=(246, 204, 92, 235), width=5)
    bbox2 = (HW - 72, HH - 36, HW + 72, HH + 36)
    dr.ellipse(bbox2, outline=(255, 224, 130, 170), width=3)
    for i in range(8):
        a = i * math.pi / 4.0 + 0.2
        x1 = HW + math.cos(a) * 76
        y1 = HH + math.sin(a) * 38
        x2 = HW + math.cos(a + 0.14) * 60
        y2 = HH + math.sin(a + 0.14) * 30
        x3 = HW + math.cos(a - 0.14) * 60
        y3 = HH + math.sin(a - 0.14) * 30
        dr.line([(x1, y1), (x2, y2), (x3, y3)], fill=(255, 228, 140, 240), width=4)
    dr.polygon([(HW, HH - 24), (HW + 34, HH), (HW, HH + 24), (HW - 34, HH)], outline=(255, 232, 150, 245), width=4)
    im = Image.alpha_composite(im, ring)
    # 菱形外透明
    mask = Image.new("L", (SW, SH), 0)
    mpx = mask.load()
    for y in range(SH):
        for x in range(SW):
            if diamond_factor(x + 0.5, y + 0.5) <= 1.0:
                mpx[x, y] = 255
    im.putalpha(mask)
    return im


def save80(im: Image.Image, name: str) -> None:
    out = im.resize((80, 40), Image.Resampling.LANCZOS)
    path = OUT / name
    out.save(path, "WEBP", quality=90, method=6)
    print(f"{name}: {path.stat().st_size/1024:.1f} KB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    save80(make_lava(101), "tile-lava.webp")
    save80(make_lava(202), "tile-lava-v1.webp")
    save80(make_ice(303), "tile-ice.webp")
    save80(make_ice(404), "tile-ice-v1.webp")
    save80(make_swamp(505), "tile-swamp.webp")
    save80(make_swamp(606), "tile-swamp-v1.webp")
    save80(make_grass(707), "tile-grass.webp")
    save80(make_grass(808), "tile-grass-v1.webp")
    save80(make_rune(), "tile-rune.webp")


if __name__ == "__main__":
    main()
