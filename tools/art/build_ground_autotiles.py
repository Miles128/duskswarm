#!/usr/bin/env python3
"""程序化生成 v2 无缝地面底纹、16 帧自动拼接地形图集（4 个奇偶变体）与荒野地面贴片。

关键做法（非 AI，确定性噪声绘制）：
- 地表细节使用周期为 2 格的世界坐标噪声，按 (tx&1, ty&1) 分成 4 个变体，相邻格无缝连续，不再是每格复制同一枚图章。
- 图集单帧 112×56，中央为 80×40 菱形格，四周留 16×8 像素余量；暴露边缘用噪声在菱形外自然溢出，打破菱形锯齿。
- 底纹 1280×640 与 16×16 格分块 1:1 对齐，低对比细颗粒，不再出现大块模糊光斑。

输出到 src/assets/sprites/v2/：
- ground-<theme>-base.webp（1280×640 无缝底纹）
- ground-<theme>-<kind>.webp / ...-v1.webp / -v2.webp / -v3.webp
  （每张 1792×56 横向 16 帧，每帧 112×56，帧号 = 四邻同地形掩码 N=1/E=2/S=4/W=8，变体 = (tx&1)|((ty&1)<<1)）
- fx-decal-*.webp（80×40 荒野地面小贴片）
"""

from __future__ import annotations

import math
import pathlib
import random

from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = REPO_ROOT / "src/assets/sprites/v2"

TILE_W, TILE_H = 80, 40
MARGIN_X, MARGIN_Y = 16, 8
FRAME_W, FRAME_H = TILE_W + 2 * MARGIN_X, TILE_H + 2 * MARGIN_Y  # 112×56
HW, HH = FRAME_W / 2.0, FRAME_H / 2.0  # 56, 28
DIAM_HW, DIAM_HH = TILE_W / 2.0, TILE_H / 2.0  # 40, 20
VARIANTS = 4

BASE_W, BASE_H = 1280, 640


def hash2(ix: int, iy: int, seed: int) -> float:
    h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h ^= h >> 16
    return (h & 0xFFFF) / 65535.0


def smooth(t: float) -> float:
    return t * t * (3.0 - 2.0 * t)


def pnoise(x: float, y: float, px: int, py: int, seed: int) -> float:
    ix, iy = math.floor(x), math.floor(y)
    fx, fy = smooth(x - ix), smooth(y - iy)
    a = hash2(ix % px, iy % py, seed)
    b = hash2((ix + 1) % px, iy % py, seed)
    c = hash2(ix % px, (iy + 1) % py, seed)
    d = hash2((ix + 1) % px, (iy + 1) % py, seed)
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy


def vnoise(x: float, y: float, seed: int) -> float:
    ix, iy = math.floor(x), math.floor(y)
    fx, fy = smooth(x - ix), smooth(y - iy)
    a = hash2(ix, iy, seed)
    b = hash2(ix + 1, iy, seed)
    c = hash2(ix, iy + 1, seed)
    d = hash2(ix + 1, iy + 1, seed)
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy


def tile_noise(wx: float, wy: float, cells: int, seed: int) -> float:
    """周期为 2 格的世界坐标值噪声（cells 为每格晶格数）。"""
    p = 2 * cells
    return pnoise(wx * cells, wy * cells, p, p, seed)


def tile_hash(wx: float, wy: float, cells: int, seed: int) -> float:
    p = 2 * cells
    ix = math.floor(wx * cells) % p
    iy = math.floor(wy * cells) % p
    return hash2(ix, iy, seed)


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if v < lo else hi if v > hi else v


def mix(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = clamp(t)
    return (
        int(a[0] + (b[0] - a[0]) * t),
        int(a[1] + (b[1] - a[1]) * t),
        int(a[2] + (b[2] - a[2]) * t),
    )


def save_webp(im: Image.Image, name: str, quality: int = 88) -> None:
    path = OUT / name
    im.save(path, "WEBP", quality=quality, method=6)
    print(f"{name}: {path.stat().st_size / 1024:.1f} KB")


# ---------------------------------------------------------------------------
# 无缝底纹（1280×640，与分块 1:1）
# ---------------------------------------------------------------------------


def make_base(theme: str) -> Image.Image:
    im = Image.new("RGBA", (BASE_W, BASE_H))
    px = im.load()
    seed = {"wilds": 101, "dungeon": 202, "forge": 303, "frost": 404}[theme]
    for y in range(BASE_H):
        for x in range(BASE_W):
            lo = pnoise(x / 128.0, y / 64.0, 10, 10, seed)
            mid = pnoise(x / 32.0, y / 16.0, 40, 40, seed + 7)
            fine = pnoise(x / 8.0, y / 4.0, 160, 160, seed + 13)
            grain = hash2(x // 2, y // 2, seed + 31) - 0.5
            if theme == "wilds":
                v = (lo - 0.5) * 8 + (mid - 0.5) * 9 + (fine - 0.5) * 7 + grain * 4
                r = int(64 + v * 0.86)
                g = int(106 + v)
                b = int(54 + v * 0.58)
                if lo > 0.62:
                    k = clamp((lo - 0.62) / 0.2) * 0.22
                    r, g, b = mix((r, g, b), (108, 146, 72), k)
            elif theme == "dungeon":
                v = (lo - 0.5) * 8 + (mid - 0.5) * 7 + (fine - 0.5) * 5 + grain * 3
                r = int(70 + v * 0.84)
                g = int(76 + v * 0.9)
                b = int(96 + v)
                if lo > 0.66:
                    k = clamp((lo - 0.66) / 0.2) * 0.16
                    r, g, b = mix((r, g, b), (82, 98, 92), k)
            elif theme == "forge":
                v = (lo - 0.5) * 8 + (mid - 0.5) * 7 + (fine - 0.5) * 5 + grain * 3
                r = int(80 + v * 0.98)
                g = int(54 + v * 0.78)
                b = int(46 + v * 0.7)
                if lo > 0.68:
                    k = clamp((lo - 0.68) / 0.2) * 0.2
                    r, g, b = mix((r, g, b), (112, 68, 50), k)
            else:  # frost
                v = (lo - 0.5) * 8 + (mid - 0.5) * 7 + (fine - 0.5) * 5 + grain * 3
                r = int(82 + v * 0.82)
                g = int(108 + v * 0.92)
                b = int(136 + v * 1.04)
                if lo > 0.64:
                    k = clamp((lo - 0.64) / 0.2) * 0.22
                    r, g, b = mix((r, g, b), (140, 168, 190), k)
            px[x, y] = (
                max(0, min(255, r)),
                max(0, min(255, g)),
                max(0, min(255, b)),
                255,
            )
    # 细节笔触：避开边缘 8px 防止平铺接缝
    rng = random.Random(seed * 17 + 5)
    dr = ImageDraw.Draw(im, "RGBA")
    if theme == "wilds":
        for _ in range(260):
            x = rng.uniform(12, BASE_W - 12)
            y = rng.uniform(10, BASE_H - 10)
            g = rng.randint(104, 142)
            col = (int(g * 0.58), g, int(g * 0.38), rng.randint(45, 80))
            h = rng.uniform(2.5, 5.0)
            dr.line([(x, y), (x + rng.uniform(-1.5, 1.5), y - h)], fill=col, width=1)
        for _ in range(50):
            x = rng.uniform(12, BASE_W - 12)
            y = rng.uniform(10, BASE_H - 10)
            r = rng.uniform(1.0, 2.0)
            dr.ellipse((x - r, y - r * 0.6, x + r, y + r * 0.6), fill=(48, 82, 44, 70))
    elif theme == "dungeon":
        for _ in range(60):
            x = rng.uniform(12, BASE_W - 12)
            y = rng.uniform(12, BASE_H - 12)
            pts = [(x, y)]
            for _ in range(rng.randint(2, 4)):
                pts.append((pts[-1][0] + rng.uniform(-14, 14), pts[-1][1] + rng.uniform(-7, 7)))
            dr.line(pts, fill=(52, 56, 76, 70), width=1)
        for _ in range(70):
            x = rng.uniform(12, BASE_W - 12)
            y = rng.uniform(12, BASE_H - 12)
            r = rng.uniform(1.0, 2.2)
            dr.ellipse((x - r, y - r * 0.6, x + r, y + r * 0.6), fill=(100, 108, 132, 60))
    elif theme == "forge":
        for _ in range(55):
            x = rng.uniform(12, BASE_W - 12)
            y = rng.uniform(12, BASE_H - 12)
            pts = [(x, y)]
            for _ in range(rng.randint(2, 4)):
                pts.append((pts[-1][0] + rng.uniform(-14, 14), pts[-1][1] + rng.uniform(-7, 7)))
            dr.line(pts, fill=(48, 30, 26, 80), width=1)
        for _ in range(45):
            x = rng.uniform(12, BASE_W - 12)
            y = rng.uniform(12, BASE_H - 12)
            r = rng.uniform(0.7, 1.4)
            dr.ellipse((x - r, y - r * 0.6, x + r, y + r * 0.6), fill=(220, 124, 58, 75))
    else:  # frost
        for _ in range(70):
            x = rng.uniform(12, BASE_W - 12)
            y = rng.uniform(12, BASE_H - 12)
            pts = [(x, y)]
            for _ in range(rng.randint(2, 4)):
                pts.append((pts[-1][0] + rng.uniform(-12, 12), pts[-1][1] + rng.uniform(-6, 6)))
            dr.line(pts, fill=(54, 78, 106, 65), width=1)
        for _ in range(80):
            x = rng.uniform(12, BASE_W - 12)
            y = rng.uniform(12, BASE_H - 12)
            r = rng.uniform(0.8, 2.0)
            dr.ellipse((x - r, y - r * 0.6, x + r, y + r * 0.6), fill=(176, 200, 218, 70))
    return im


# ---------------------------------------------------------------------------
# 自动拼接地形图集（4 变体、边缘自然溢出）
# ---------------------------------------------------------------------------


def sample_color(
    kind: str, theme: str, sx: float, sy: float, seed: int
) -> tuple[int, int, int]:
    """世界坐标 (sx, sy) 处的地形底色：低对比连续噪声，不烘焙强特征斑块（强细节交给随机贴片）。"""
    n1 = tile_noise(sx, sy, 2, seed)
    n2 = tile_noise(sx, sy, 5, seed + 3)
    grain = (tile_hash(sx, sy, 28, seed + 11) - 0.5) * 2.0
    v = (n1 - 0.5) * 8 + (n2 - 0.5) * 10 + grain * 3.0

    if kind == "grass":
        if theme == "dungeon":
            return (int(72 + v * 0.7), int(108 + v * 0.85), int(56 + v * 0.5))
        return (int(86 + v * 0.8), int(134 + v * 0.9), int(58 + v * 0.5))
    if kind == "mud":
        return (int(56 + v * 0.68), int(80 + v * 0.86), int(48 + v * 0.52))
    if kind == "water":
        wave = math.sin((sx * 2.0 + sy * 1.0) * math.pi)
        r = int(42 + v * 0.4 + wave * 3)
        g = int(104 + v * 0.6 + wave * 5)
        b = int(134 + v * 0.8 + wave * 6)
        return (r, g, b)
    if kind == "path":
        return (int(150 + v * 0.9), int(118 + v * 0.84), int(74 + v * 0.62))
    if kind == "bridge":
        # 木板沿世界 x 方向排缝：周期 0.25 格，跨格自然对齐
        board = sx * 4.0
        frac = board - math.floor(board)
        parity = int(math.floor(board)) & 1
        grain_w = tile_noise(sx, sy, 3, seed + 19)
        r = int(122 + (grain_w - 0.5) * 18 + (4 if parity else -4))
        g = int(88 + (grain_w - 0.5) * 14 + (3 if parity else -3))
        b = int(52 + (grain_w - 0.5) * 10 + (2 if parity else -2))
        if frac < 0.11:
            r, g, b = 66, 44, 26
        elif frac < 0.18:
            r, g, b = mix((r, g, b), (166, 124, 78), 0.32)
        return (r, g, b)
    if kind == "lava":
        r = int(196 + v * 1.0)
        g = int(88 + v * 0.9)
        b = int(38 + v * 0.5)
        col = (min(255, r), min(255, g), min(255, b))
        if theme == "forge":
            col = (min(255, int(col[0] * 1.04)), min(255, int(col[1] * 0.92)), int(col[2] * 0.8))
        return col
    if kind == "ice":
        sheen = math.sin((sx * 2.0 - sy * 1.0) * math.pi)
        r = int(116 + v * 0.76 + sheen * 4)
        g = int(166 + v * 0.86 + sheen * 5)
        b = int(194 + v * 0.9 + sheen * 5)
        col = (min(255, r), min(255, g), min(255, b))
        if theme == "frost":
            col = (int(col[0] * 0.92), min(255, int(col[1] * 1.02)), min(255, int(col[2] * 1.08)))
        return col
    if kind == "swamp":
        return (int(48 + v * 0.62), int(70 + v * 0.82), int(48 + v * 0.52))
    if kind == "rune":
        vv = 56 + int(v * 0.5)
        return (vv + 6, vv + 2, vv + 24)
    return (80, 80, 80)


def make_rune_detail(theme: str) -> Image.Image:
    layer = Image.new("RGBA", (FRAME_W, FRAME_H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(layer, "RGBA")
    accent = (255, 214, 92)
    if theme == "forge":
        accent = (255, 168, 74)
    elif theme == "frost":
        accent = (150, 226, 255)
    cx, cy = HW, HH
    bbox = (cx - 28, cy - 14, cx + 28, cy + 14)
    dr.ellipse(bbox, outline=(*accent, 225), width=2)
    bbox2 = (cx - 20, cy - 10, cx + 20, cy + 10)
    dr.ellipse(bbox2, outline=(*accent, 150), width=1)
    for i in range(8):
        a = i * math.pi / 4.0 + 0.2
        x1 = cx + math.cos(a) * 23
        y1 = cy + math.sin(a) * 11.5
        x2 = cx + math.cos(a + 0.18) * 17
        y2 = cy + math.sin(a + 0.18) * 8.5
        x3 = cx + math.cos(a - 0.18) * 17
        y3 = cy + math.sin(a - 0.18) * 8.5
        dr.line([(x1, y1), (x2, y2), (x3, y3)], fill=(*accent, 225), width=1)
    dr.polygon(
        [(cx, cy - 7), (cx + 11, cy), (cx, cy + 7), (cx - 11, cy)],
        outline=(*accent, 230),
        width=1,
    )
    return layer


def render_autotile_sheet(kind: str, theme: str, variant: int, seed: int) -> Image.Image:
    px_par = variant & 1
    py_par = (variant >> 1) & 1
    n_pix = FRAME_W * FRAME_H

    base_r = [0] * n_pix
    base_g = [0] * n_pix
    base_b = [0] * n_pix
    detail = make_rune_detail(theme) if kind == "rune" else None
    dpx = detail.load() if detail else None

    eN = [0.0] * n_pix
    eE = [0.0] * n_pix
    eS = [0.0] * n_pix
    eW = [0.0] * n_pix
    d_arr = [0.0] * n_pix
    n_arr = [0.0] * n_pix

    for y in range(FRAME_H):
        for x in range(FRAME_W):
            i = y * FRAME_W + x
            dx = x + 0.5 - HW
            dy = y + 0.5 - HH
            u = dx / DIAM_HW
            v = dy / DIAM_HH
            d_arr[i] = abs(u) + abs(v)
            eN[i] = 1.0 - (u - v)
            eE[i] = 1.0 - (u + v)
            eS[i] = 1.0 - (-u + v)
            eW[i] = 1.0 - (-u - v)
            wx = (u + v) * 0.5
            wy = (v - u) * 0.5
            sx = px_par + 0.5 + wx
            sy = py_par + 0.5 + wy
            n_arr[i] = (tile_noise(sx, sy, 3, seed + 51) - 0.5) * 0.34 + (
                tile_noise(sx, sy, 9, seed + 61) - 0.5
            ) * 0.12
            r, g, b = sample_color(kind, theme, sx, sy, seed)
            if dpx is not None:
                dr, dg, db, da = dpx[x, y]
                if da > 0:
                    t = da / 255.0
                    r = int(r + (dr - r) * t)
                    g = int(g + (dg - g) * t)
                    b = int(b + (db - b) * t)
            base_r[i], base_g[i], base_b[i] = r, g, b

    interior_alpha = 1.0
    feather = 0.38

    sheet = Image.new("RGBA", (FRAME_W * 16, FRAME_H), (0, 0, 0, 0))
    for mask in range(16):
        frame = Image.new("RGBA", (FRAME_W, FRAME_H), (0, 0, 0, 0))
        fpx = frame.load()
        for y in range(FRAME_H):
            for x in range(FRAME_W):
                i = y * FRAME_W + x
                if d_arr[i] > 1.34:
                    continue
                n = n_arr[i]
                alpha = 1.0
                min_exposed = 9.0
                exposed_any = False
                for bit, e in (
                    (1, eN[i]),
                    (2, eE[i]),
                    (4, eS[i]),
                    (8, eW[i]),
                ):
                    if mask & bit:
                        # 同地形相邻：向外多铺一点重叠，隐藏格间缝隙
                        a = clamp((e + 0.10) / 0.06)
                    else:
                        exposed_any = True
                        a = clamp((e + n) / feather)
                        a = a * a * (3.0 - 2.0 * a)
                        if e < min_exposed:
                            min_exposed = e
                    if a < alpha:
                        alpha = a
                if alpha <= 0.004:
                    continue
                r = base_r[i]
                g = base_g[i]
                b = base_b[i]
                if exposed_any and min_exposed < 0.14:
                    k = clamp(1.0 - min_exposed / 0.14)
                    if kind == "water":
                        r, g, b = mix((r, g, b), (22, 64, 86), k * 0.55)
                        if 0.02 < min_exposed < 0.07:
                            foam = 1.0 - abs(min_exposed - 0.045) / 0.025
                            r, g, b = mix((r, g, b), (206, 238, 242), clamp(foam) * 0.55)
                    elif kind == "bridge":
                        r, g, b = mix((r, g, b), (70, 44, 24), k * 0.72)
                        if 0.03 < min_exposed < 0.07:
                            r, g, b = mix((r, g, b), (190, 144, 88), 0.42)
                    elif kind in ("lava", "ice", "rune"):
                        r, g, b = mix((r, g, b), (34, 30, 44), k * 0.34)
                    else:
                        r, g, b = mix((r, g, b), (40, 64, 38), k * 0.26)
                a = alpha * interior_alpha
                if a <= 0.004:
                    continue
                fpx[x, y] = (r, g, b, int(clamp(a) * 255))
        sheet.paste(frame, (mask * FRAME_W, 0))
    return sheet


# ---------------------------------------------------------------------------
# 荒野地面小贴片
# ---------------------------------------------------------------------------


def make_decal(kind: str, seed: int) -> Image.Image:
    if kind in ("pool-a", "pool-b"):
        w, h = 104, 52
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        px = im.load()
        cx, cy = w / 2.0, h / 2.0
        for y in range(h):
            for x in range(w):
                dx = (x + 0.5 - cx) / (w * 0.44)
                dy = (y + 0.5 - cy) / (h * 0.40)
                d = math.sqrt(dx * dx + dy * dy)
                n = vnoise(x / 12.0, y / 6.0, seed) * 0.35 + vnoise(x / 5.0, y / 2.5, seed + 3) * 0.15
                edge = d + n - 0.42
                if edge > 1.0:
                    continue
                a = clamp((1.0 - edge) / 0.22)
                a = a * a * (3.0 - 2.0 * a)
                if kind == "pool-a":
                    # 酸性亮绿毒池 + 紫黑沼边
                    r, g, b = int(70 + 18 * n), int(132 + 30 * n), int(86 + 18 * n)
                    if edge < 0.16:
                        r, g, b = mix((r, g, b), (54, 40, 78), 0.55)
                    elif 0.35 < d < 0.5 and n > 0.4:
                        r, g, b = mix((r, g, b), (172, 226, 148), 0.4)
                else:
                    # 紫黑毒潭 + 亮绿泡沫边
                    r, g, b = int(58 + 10 * n), int(46 + 8 * n), int(90 + 14 * n)
                    if edge < 0.16:
                        r, g, b = mix((r, g, b), (110, 178, 108), 0.45)
                    elif 0.35 < d < 0.5 and n > 0.4:
                        r, g, b = mix((r, g, b), (158, 214, 140), 0.35)
                px[x, y] = (r, g, b, int(a * 205))
        return im

    if kind in ("ice-crack-a", "ice-crack-b"):
        w, h = 104, 52
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        dr = ImageDraw.Draw(im, "RGBA")
        rng = random.Random(seed)
        cx, cy = w / 2, h / 2
        pts = [(cx - 26, cy + rng.uniform(-6, 6))]
        for k in range(4):
            ox = cx - 26 + (k + 1) * 13
            oy = cy + rng.uniform(-12, 12)
            pts.append((ox, oy))
        dr.line(pts, fill=(218, 242, 250, 150), width=1)
        branch_at = pts[2]
        dr.line([branch_at, (branch_at[0] + rng.uniform(-10, 10), branch_at[1] + rng.uniform(6, 13))], fill=(218, 242, 250, 110), width=1)
        return im.filter(ImageFilter.GaussianBlur(0.25))

    if kind in ("lava-crack-a", "lava-crack-b"):
        w, h = 104, 52
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        dr = ImageDraw.Draw(im, "RGBA")
        rng = random.Random(seed)
        cx, cy = w / 2, h / 2
        pts = [(cx - 28, cy + rng.uniform(-8, 8))]
        for k in range(4):
            ox = cx - 28 + (k + 1) * 14
            oy = cy + rng.uniform(-9, 9)
            pts.append((ox, oy))
        dr.line(pts, fill=(255, 156, 60, 120), width=4)
        dr.line(pts, fill=(255, 224, 138, 220), width=1)
        branch = pts[1]
        dr.line([branch, (branch[0] + rng.uniform(-8, 8), branch[1] - rng.uniform(5, 10))], fill=(255, 214, 120, 170), width=1)
        return im.filter(ImageFilter.GaussianBlur(0.3))

    if kind in ("floor-crack-a", "floor-crack-b"):
        w, h = 96, 48
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        dr = ImageDraw.Draw(im, "RGBA")
        rng = random.Random(seed)
        cx, cy = w / 2, h / 2
        for k in range(2 if kind == "floor-crack-a" else 3):
            x = cx + rng.uniform(-22, 4)
            y = cy + rng.uniform(-10, 10)
            pts = [(x, y)]
            for _ in range(4):
                pts.append((pts[-1][0] + rng.uniform(5, 12), pts[-1][1] + rng.uniform(-5, 5)))
            dr.line(pts, fill=(36, 38, 52, 105), width=1)
            dr.line([(px + 1, py + 1) for px, py in pts], fill=(98, 104, 128, 55), width=1)
        return im.filter(ImageFilter.GaussianBlur(0.4))

    if kind in ("floor-moss-a", "floor-moss-b"):
        w, h = 96, 48
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        px = im.load()
        cx, cy = w / 2.0, h / 2.0
        for y in range(h):
            for x in range(w):
                dx = (x + 0.5 - cx) / (w * 0.42)
                dy = (y + 0.5 - cy) / (h * 0.38)
                d = math.sqrt(dx * dx + dy * dy)
                n = vnoise(x / 12.5, y / 6.0, seed) * 0.42 + vnoise(x / 4.5, y / 2.2, seed + 5) * 0.14
                edge = d + n - 0.38
                if edge > 1.0:
                    continue
                a = clamp((1.0 - edge) / 0.35)
                a = a * a * (3.0 - 2.0 * a)
                rr, gg, bb = int(62 + 14 * n), int(92 + 18 * n), int(54 + 10 * n)
                px[x, y] = (rr, gg, bb, int(a * 115))
        return im.filter(ImageFilter.GaussianBlur(0.35))

    if kind == "floor-puddle":
        w, h = 96, 48
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        px = im.load()
        cx, cy = w / 2.0, h / 2.0
        for y in range(h):
            for x in range(w):
                dx = (x + 0.5 - cx) / (w * 0.40)
                dy = (y + 0.5 - cy) / (h * 0.32)
                d = math.sqrt(dx * dx + dy * dy)
                n = vnoise(x / 13.0, y / 6.5, seed) * 0.42 + vnoise(x / 5.0, y / 2.5, seed + 3) * 0.14
                if d + n > 1.0:
                    continue
                a = clamp((1.0 - (d + n)) / 0.32)
                a = a * a * (3.0 - 2.0 * a)
                rr, gg, bb = int(44 + 10 * n), int(60 + 12 * n), int(82 + 14 * n)
                if d < 0.4 and y < cy and n > 0.15:
                    rr, gg, bb = mix((rr, gg, bb), (122, 146, 172), 0.32)
                px[x, y] = (rr, gg, bb, int(a * 105))
        return im.filter(ImageFilter.GaussianBlur(0.4))

    if kind == "floor-rubble":
        w, h = 96, 48
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        dr = ImageDraw.Draw(im, "RGBA")
        rng = random.Random(seed)
        cx, cy = w / 2, h / 2
        for k in range(5):
            ox = rng.uniform(-18, 18)
            oy = rng.uniform(-9, 9)
            r = rng.uniform(2.0, 4.0)
            x, y = cx + ox, cy + oy
            dr.ellipse((x - r * 1.4, y - r * 0.7, x + r * 1.4, y + r * 0.7), fill=(62, 64, 78, 135))
            dr.ellipse((x - r * 0.9, y - r * 0.55, x + r * 0.5, y + r * 0.1), fill=(108, 112, 130, 110))
        return im.filter(ImageFilter.GaussianBlur(0.35))

    if kind == "floor-stain":
        w, h = 96, 48
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        px = im.load()
        cx, cy = w / 2.0, h / 2.0
        for y in range(h):
            for x in range(w):
                dx = (x + 0.5 - cx) / (w * 0.42)
                dy = (y + 0.5 - cy) / (h * 0.38)
                d = math.sqrt(dx * dx + dy * dy)
                n = vnoise(x / 12.0, y / 6.0, seed) * 0.4 + vnoise(x / 5.0, y / 2.5, seed + 3) * 0.12
                edge = d + n - 0.4
                if edge > 1.0:
                    continue
                a = clamp((1.0 - edge) / 0.4)
                a = a * a * (3.0 - 2.0 * a)
                px[x, y] = (46, 40, 58, int(a * 72))
        return im.filter(ImageFilter.GaussianBlur(0.45))

    im = Image.new("RGBA", (TILE_W, TILE_H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im, "RGBA")
    rng = random.Random(seed)
    cx, cy = TILE_W / 2, TILE_H / 2
    if kind in ("tuft-a", "tuft-b", "tuft-c"):
        n = 4 if kind == "tuft-a" else 5 if kind == "tuft-b" else 3
        for k in range(n):
            ox = (k - (n - 1) / 2) * 3.2 + rng.uniform(-1.2, 1.2)
            h = rng.uniform(5.5, 9.5)
            x, y = cx + ox, cy + 5
            g = rng.randint(98, 136)
            col = (int(g * 0.58), g, int(g * 0.36), 190)
            dr.line([(x, y), (x + rng.uniform(-2.2, 2.2), y - h)], fill=col, width=1)
            if kind == "tuft-b" and k == 0:
                dr.ellipse((x - 1.0, y - h - 1.0, x + 1.0, y - h + 1.6), fill=(136, 154, 84, 180))
    elif kind == "flower-a":
        for ox, oy, col in [(-8, 2, (236, 230, 206)), (4, -3, (240, 210, 118)), (10, 5, (226, 164, 182))]:
            x, y = cx + ox, cy + oy
            dr.line([(x, y + 2), (x, y + 8)], fill=(68, 100, 52, 205), width=1)
            for dx, dy in [(-2, 0), (2, 0), (0, -2), (0, 2)]:
                dr.ellipse((x + dx - 1.4, y + dy - 1.0, x + dx + 1.4, y + dy + 1.0), fill=(*col, 220))
            dr.ellipse((x - 1, y - 0.8, x + 1, y + 0.8), fill=(238, 196, 84, 235))
    elif kind == "flower-b":
        for ox, oy, col in [(-6, -2, (146, 182, 226)), (7, 3, (186, 158, 228)), (0, 7, (146, 182, 226))]:
            x, y = cx + ox, cy + oy
            dr.line([(x, y + 2), (x, y + 7)], fill=(68, 100, 52, 205), width=1)
            for dx, dy in [(-2, 0), (2, 0), (0, -2), (0, 2)]:
                dr.ellipse((x + dx - 1.3, y + dy - 0.9, x + dx + 1.3, y + dy + 0.9), fill=(*col, 215))
            dr.ellipse((x - 0.9, y - 0.7, x + 0.9, y + 0.7), fill=(238, 220, 144, 235))
    elif kind in ("pebble-a", "pebble-b"):
        stones = [(-9, 2, 3.0), (2, -3, 2.4), (8, 4, 3.4), (-2, 6, 2.0)]
        if kind == "pebble-b":
            stones = [(7, 1, 3.6), (-5, -3, 2.2), (-9, 5, 2.0), (2, 6, 1.8), (12, -3, 1.6)]
        for ox, oy, r in stones:
            x, y = cx + ox, cy + oy
            dr.ellipse((x - r * 1.5, y - r * 0.8, x + r * 1.5, y + r * 0.8), fill=(74, 76, 68, 170))
            dr.ellipse((x - r * 1.1, y - r * 0.7, x + r * 0.6, y + r * 0.1), fill=(130, 128, 112, 150))
    elif kind == "leaves":
        for ox, oy, col in [(-8, 1, (172, 112, 54)), (3, -4, (190, 144, 68)), (9, 4, (146, 92, 48)), (-2, 7, (180, 126, 62)), (12, -3, (160, 100, 52))]:
            x, y = cx + ox, cy + oy
            dr.ellipse((x - 3.0, y - 1.4, x + 3.0, y + 1.4), fill=(*col, 195))
            dr.line([(x - 2.4, y), (x + 2.4, y)], fill=(92, 58, 30, 130), width=1)
    elif kind == "reeds":
        for ox, h, col in [(-4, 13, (96, 128, 70)), (0, 16, (106, 138, 76)), (4, 12, (90, 120, 64)), (8, 10, (98, 130, 70))]:
            x, y = cx + ox, cy + 8
            dr.line([(x, y), (x + rng.uniform(-1.5, 1.5), y - h)], fill=(*col, 205), width=1)
            if ox == 0:
                dr.ellipse((x - 1.4, y - h - 1, x + 1.4, y - h + 3), fill=(102, 74, 44, 215))
    elif kind in ("ripple-a", "ripple-b"):
        w, h = 96, 48
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        dr = ImageDraw.Draw(im, "RGBA")
        cx, cy = w / 2, h / 2
        arcs = [(-10, 0, 14), (12, 4, 9)] if kind == "ripple-a" else [(4, -5, 16), (-14, 7, 8)]
        for ox, oy, rw in arcs:
            x, y = cx + ox, cy + oy
            dr.arc((x - rw, y - rw * 0.30, x + rw, y + rw * 0.30), start=14, end=166, fill=(198, 232, 238, 95), width=2)
            dr.arc((x - rw * 0.6, y + 1 - rw * 0.18, x + rw * 0.6, y + 1 + rw * 0.18), start=20, end=160, fill=(198, 232, 238, 60), width=1)
        return im.filter(ImageFilter.GaussianBlur(0.35))
    elif kind == "bubble":
        for ox, oy, r in [(-4, 1, 2.2), (5, -2, 1.6), (2, 5, 1.2)]:
            x, y = cx + ox, cy + oy
            dr.ellipse((x - r * 1.4, y - r * 0.7, x + r * 1.4, y + r * 0.7), fill=(92, 150, 104, 135))
            dr.ellipse((x - r * 0.6, y - r * 0.4, x + r * 0.2, y), fill=(190, 242, 158, 150))
    if kind not in ("ripple-a", "ripple-b", "bubble"):
        im = im.filter(ImageFilter.GaussianBlur(0.2))
    return im


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for theme in ("wilds", "dungeon", "forge", "frost"):
        save_webp(make_base(theme), f"ground-{theme}-base.webp", quality=86)

    sheets: list[tuple[str, str, int]] = [
        ("grass", "wilds", 1101),
        ("mud", "wilds", 1102),
        ("water", "wilds", 1103),
        ("path", "wilds", 1104),
        ("bridge", "wilds", 1105),
        ("rune", "wilds", 1106),
        ("lava", "dungeon", 1201),
        ("ice", "dungeon", 1202),
        ("swamp", "dungeon", 1203),
        ("grass", "dungeon", 1204),
        ("rune", "dungeon", 1205),
        ("lava", "forge", 1301),
        ("rune", "forge", 1302),
        ("ice", "frost", 1401),
        ("rune", "frost", 1402),
    ]
    for kind, theme, seed in sheets:
        for variant in range(VARIANTS):
            sheet = render_autotile_sheet(kind, theme, variant, seed + variant * 17)
            suffix = "" if variant == 0 else f"-v{variant}"
            save_webp(sheet, f"ground-{theme}-{kind}{suffix}.webp", quality=88)

    decals = [
        ("tuft-a", 2101),
        ("tuft-b", 2102),
        ("tuft-c", 2103),
        ("flower-a", 2111),
        ("flower-b", 2112),
        ("pebble-a", 2121),
        ("pebble-b", 2122),
        ("leaves", 2131),
        ("reeds", 2141),
        ("ripple-a", 2151),
        ("ripple-b", 2152),
        ("bubble", 2161),
        ("pool-a", 2171),
        ("pool-b", 2172),
        ("ice-crack-a", 2181),
        ("ice-crack-b", 2182),
        ("lava-crack-a", 2191),
        ("lava-crack-b", 2192),
        ("floor-crack-a", 2201),
        ("floor-crack-b", 2202),
        ("floor-moss-a", 2203),
        ("floor-moss-b", 2204),
        ("floor-puddle", 2205),
        ("floor-rubble", 2206),
        ("floor-stain", 2207),
    ]
    for name, seed in decals:
        save_webp(make_decal(name, seed), f"fx-decal-{name}.webp", quality=90)


if __name__ == "__main__":
    main()
