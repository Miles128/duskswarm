#!/usr/bin/env python3
"""生成 v2 高清弹体贴图（128×128 WebP，4 倍超采样绘制；火球为预混色，其余为白灰亮度供 setTint 染色）。"""

from __future__ import annotations

import math
import pathlib
from PIL import Image, ImageChops, ImageDraw

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = REPO_ROOT / "src/assets/vfx"
S = 512
C = S / 2.0


def save(im: Image.Image, name: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    small = im.resize((128, 128), Image.Resampling.LANCZOS)
    p = OUT / name
    small.save(p, "WEBP", quality=92, method=6)
    print(f"{name}: {p.stat().st_size/1024:.1f} KB")


def radial_layer(cx: float, cy: float, radius: float, rgb: tuple[int, int, int], power: float = 1.8) -> Image.Image:
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    px = im.load()
    for y in range(max(0, int(cy - radius)), min(S, int(cy + radius) + 1)):
        for x in range(max(0, int(cx - radius)), min(S, int(cx + radius) + 1)):
            d = math.hypot(x - cx, y - cy) / radius
            if d >= 1.0:
                continue
            a = (1.0 - d) ** power
            px[x, y] = (rgb[0], rgb[1], rgb[2], int(255 * a))
    return im


def make_orb() -> Image.Image:
    # 白剪影能量球：alpha 通道直接叠加「紧凑亮核 + 宽柔光晕」，RGB 纯白供 setTint
    alpha = Image.new("L", (S, S), 0)
    ap = alpha.load()
    for y in range(S):
        for x in range(S):
            d = math.hypot(x - C, y - C)
            if d >= 250:
                continue
            core_a = max(0.0, 1.0 - d / 96.0) ** 0.7
            halo_a = 0.38 * max(0.0, 1.0 - d / 246.0) ** 1.8
            v = min(1.0, core_a + halo_a)
            ap[x, y] = int(255 * v)
    im = Image.new("RGBA", (S, S), (255, 255, 255, 0))
    im.putalpha(alpha)
    return im


def make_fireball() -> Image.Image:
    # 预混色火焰弹：白热核心 → 金黄 → 橙红翻涌外焰（预乘感柔边，ADD 混合发光）
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    px = im.load()
    for y in range(S):
        for x in range(S):
            dx, dy = x - C, y - C
            r = math.hypot(dx, dy)
            th = math.atan2(dy, dx)
            lick = (
                9.0 * math.sin(5 * th + 0.7)
                + 6.0 * math.sin(9 * th + 2.1)
                + 4.0 * math.sin(15 * th + r * 0.03)
            )
            edge = 196.0 + lick
            if r > edge:
                continue
            if r < 56:
                # 白热内芯
                t = r / 56.0
                col = (255, int(248 - 18 * t), int(220 - 80 * t))
                a = 255
            elif r < 130:
                t = (r - 56.0) / 74.0
                col = (255, int(210 - 95 * t), int(95 - 70 * t))
                a = int(255 - 30 * t)
            else:
                t = (r - 130.0) / max(20.0, edge - 130.0)
                col = (int(245 - 30 * t), int(105 - 70 * t), 22)
                a = int(max(0.0, (1.0 - t) ** 1.5) * 225)
            px[x, y] = (*col, a)
    # 叠一层外圈柔光
    halo = radial_layer(C, C, 250, (255, 110, 28), power=2.4)
    return Image.alpha_composite(halo, im)


def make_arrow() -> Image.Image:
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    # 箭杆（朝右 +x）
    dr.rounded_rectangle((76, C - 9, 390, C + 9), radius=6, fill=(196, 196, 200, 255))
    # 倒钩金属箭头（有倒角明暗面）
    tip = (456, C)
    top = (338, C - 52)
    bot = (338, C + 52)
    notch_top = (362, C - 12)
    notch_bot = (362, C + 12)
    dr.polygon([top, tip, notch_top], fill=(245, 245, 248, 255))
    dr.polygon([tip, bot, notch_bot], fill=(176, 178, 186, 255))
    dr.polygon([(330, C - 44), tip, (338, C)], fill=(255, 255, 255, 255))
    # 尾羽（三片羽翎，深色中骨）
    dr.polygon([(146, C - 7), (86, C - 38), (72, C - 24), (112, C - 2)], fill=(222, 224, 230, 255))
    dr.polygon([(146, C + 7), (86, C + 38), (72, C + 24), (112, C + 2)], fill=(168, 170, 180, 255))
    dr.rectangle((64, C - 5, 390, C + 5), fill=(210, 210, 214, 255))
    return im


def make_knife() -> Image.Image:
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    # 投掷短刃：上刃锋利微弧、下刃斜收，带高光倒角
    spine = [(166, C - 22), (268, C - 34), (378, C - 22), (456, C - 4)]
    edge = [(166, C + 20), (260, C + 30), (368, C + 16), (456, C - 4)]
    dr.polygon(spine + edge[::-1], fill=(214, 216, 224, 255))
    # 上半刃高光面
    dr.polygon(spine + [(456, C - 4), (300, C - 4), (166, C - 2)], fill=(250, 250, 255, 255))
    # 下半刃暗面
    dr.polygon([(166, C - 2), (300, C - 4), (456, C - 4), (368, C + 16), (166, C + 20)], fill=(166, 170, 182, 255))
    # 刀柄与护手
    dr.rectangle((152, C - 34, 168, C + 34), fill=(205, 198, 180, 255))
    dr.rounded_rectangle((64, C - 17, 152, C + 17), radius=8, fill=(118, 112, 108, 255))
    for x in range(78, 144, 16):
        dr.line([(x, C - 15), (x + 8, C + 15)], fill=(86, 80, 78, 255), width=5)
    dr.ellipse((48, C - 20, 76, C + 20), fill=(192, 184, 164, 255))
    return im


def _bezier(p0, p1, p2, p3, n=48):
    pts = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
        y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def _stroke_taper(dr: ImageDraw.ImageDraw, pts, w0: float, w1: float, fill) -> None:
    n = len(pts)
    for i, (x, y) in enumerate(pts):
        t = i / max(1, n - 1)
        r = (w0 + (w1 - w0) * t) * 0.5
        dr.ellipse((x - r, y - r, x + r, y + r), fill=fill)


def make_hook() -> Image.Image:
    """钩魂屠夫的铁链钩索（朝右 +x，预混金属色；旋转对齐飞行方向）。"""
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    dark = (42, 43, 52, 255)
    mid = (104, 108, 122, 255)
    lite = (196, 201, 214, 255)
    # 拖尾铁链：4 个交错环
    for i in range(4):
        cx = 74 + i * 42
        cy = C + (10 if i % 2 else -10)
        dr.ellipse((cx - 28, cy - 20, cx + 28, cy + 20), outline=dark, width=14)
        dr.ellipse((cx - 24, cy - 16, cx + 24, cy + 16), outline=mid, width=8)
        dr.arc((cx - 22, cy - 15, cx + 22, cy + 15), 210, 320, fill=lite, width=4)
    # 链尾缠绕的暗红布条
    dr.rounded_rectangle((212, C - 26, 246, C + 26), radius=10, fill=(128, 30, 34, 255))
    dr.line([(222, C - 18), (240, C + 18)], fill=(210, 78, 70, 255), width=5)
    # 主钩杆
    dr.rounded_rectangle((238, C - 13, 392, C + 13), radius=8, fill=mid)
    dr.rectangle((238, C - 12, 392, C - 4), fill=lite)
    dr.rectangle((238, C + 5, 392, C + 12), fill=dark)
    # 主钩弯（向下内收的大弧钩）
    main_curve = _bezier((376, C), (452, C - 12), (492, C + 54), (438, C + 112))
    _stroke_taper(dr, main_curve, 36, 8, dark)
    _stroke_taper(dr, [(x - 3, y - 3) for x, y in main_curve[:-6]], 24, 6, mid)
    _stroke_taper(dr, [(x - 6, y - 6) for x, y in main_curve[:26]], 10, 4, lite)
    # 上倒刺
    upper = _bezier((366, C - 8), (408, C - 50), (446, C - 66), (470, C - 62), 24)
    _stroke_taper(dr, upper, 24, 6, dark)
    _stroke_taper(dr, [(x - 2, y - 2) for x, y in upper[:-5]], 14, 4, mid)
    # 钩根套箍
    dr.rounded_rectangle((360, C - 24, 398, C + 24), radius=8, fill=dark)
    dr.rounded_rectangle((366, C - 18, 392, C + 4), radius=5, fill=mid)
    dr.ellipse((374, C - 10, 384, C), fill=(255, 150, 88, 255))
    return im


def make_holy() -> Image.Image:
    # 白色圣光十字星芒：alpha 通道直接组合径向光晕与锐利芒刺，避免叠成实心圆盘
    alpha = Image.new("L", (S, S), 0)
    ap = alpha.load()
    for y in range(S):
        for x in range(S):
            dx, dy = abs(x - C), abs(y - C)
            d = math.hypot(dx, dy)
            if d >= 252:
                continue
            core_a = max(0.0, 1.0 - d / 95.0) ** 0.65
            halo_a = 0.32 * max(0.0, 1.0 - d / 248.0) ** 1.8
            # 主轴长芒与对角短芒
            ray_x = max(0.0, 1.0 - dx / 240.0) * max(0.0, 1.0 - dy / 18.0)
            ray_y = max(0.0, 1.0 - dy / 240.0) * max(0.0, 1.0 - dx / 18.0)
            diag = max(0.0, 1.0 - abs(dx - dy) / 14.0) * max(0.0, 1.0 - max(dx, dy) / 135.0) * 0.72
            a = min(1.0, core_a + halo_a + max(ray_x, ray_y) * 0.95 + diag)
            ap[x, y] = int(255 * a)
    im = Image.new("RGBA", (S, S), (255, 255, 255, 0))
    im.putalpha(alpha)
    return im



def make_cast_shadow() -> Image.Image:
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    px = im.load()
    for y in range(S):
        for x in range(S):
            dx = (x - C) / 236.0
            dy = (y - C) / 170.0
            d = math.hypot(dx, dy)
            if d >= 1.0:
                continue
            a = (1.0 - d) ** 1.5
            px[x, y] = (0, 0, 0, int(255 * a))
    return im

def main() -> None:
    save(make_orb(), "fx-v2-orb.webp")
    save(make_fireball(), "fx-v2-fireball.webp")
    save(make_arrow(), "fx-v2-arrow.webp")
    save(make_knife(), "fx-v2-knife.webp")
    save(make_hook(), "fx-v2-hook.webp")
    save(make_holy(), "fx-v2-holy.webp")
    save(make_cast_shadow(), "fx-cast-shadow.webp")


if __name__ == "__main__":
    main()

def make_cast_shadow() -> Image.Image:
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    px = im.load()
    for y in range(S):
        for x in range(S):
            dx = (x - C) / 240.0
            dy = (y - C) / 180.0
            d = math.hypot(dx, dy)
            if d >= 1.0:
                continue
            a = (1.0 - d) ** 1.5
            px[x, y] = (0, 0, 0, int(255 * a))
    return im


_orig_main = main
