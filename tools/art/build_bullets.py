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


def _enemy_glow(
    core_rgb: tuple[int, int, int],
    rim_rgb: tuple[int, int, int],
    *,
    spikes: int = 0,
    iron: bool = False,
    molten: bool = False,
    crystal: bool = False,
    wisp: bool = False,
) -> Image.Image:
    """敌方弹体：深色内核 + 高饱和警示描边，保证与玩家亮色弹体/掉落区分。"""
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    glow = radial_layer(C, C, 232, rim_rgb, power=2.1)
    im = Image.alpha_composite(im, glow)
    dr = ImageDraw.Draw(im)
    if iron:
        # 铁链球：六边形砝码 + 高光棱边 + 暗铁链拖尾
        pts = []
        for i in range(6):
            a = math.pi / 6 + i * math.pi / 3
            pts.append((C + math.cos(a) * 108, C + math.sin(a) * 108))
        dr.polygon(pts, fill=(28, 30, 40, 255), outline=(214, 222, 238, 255))
        dr.line(pts + [pts[0]], fill=(196, 204, 220, 255), width=12)
        dr.polygon(
            [(C - 38, C - 44), (C + 22, C - 56), (C + 46, C - 4), (C - 8, C + 22)],
            fill=(72, 78, 96, 255),
        )
        dr.ellipse((C - 26, C - 28, C + 6, C + 4), fill=rim_rgb + (255,))
        dr.ellipse((C - 16, C - 20, C - 2, C - 6), fill=(255, 255, 255, 220))
    elif molten:
        # 熔岩弹：深色玄武岩外壳 + 橙红裂隙 + 白热核
        dr.ellipse((C - 104, C - 104, C + 104, C + 104), fill=(34, 20, 16, 255))
        dr.line([(C - 70, C - 62), (C - 22, C - 14), (C - 50, C + 46), (C - 4, C + 86)],
                fill=(255, 120, 34, 255), width=14)
        dr.line([(C - 22, C - 14), (C + 46, C - 40), (C + 82, C + 8)],
                fill=(255, 168, 60, 255), width=12)
        dr.line([(C - 22, C - 14), (C + 20, C + 34), (C + 76, C + 44)],
                fill=(255, 96, 30, 255), width=10)
        dr.ellipse((C - 34, C - 34, C + 34, C + 34), fill=(255, 224, 150, 255))
        dr.ellipse((C - 16, C - 16, C + 16, C + 16), fill=(255, 255, 236, 255))
        for a in range(8):
            ang = a * math.pi / 4 + 0.2
            dr.ellipse(
                (C + math.cos(ang) * 104 - 7, C + math.sin(ang) * 104 - 7,
                 C + math.cos(ang) * 104 + 7, C + math.sin(ang) * 104 + 7),
                fill=(255, 138, 48, 230),
            )
    elif crystal:
        # 霜晶：六角冰棱 + 亮白边线 + 深蓝内核
        for i in range(6):
            a = i * math.pi / 3 + 0.26
            x = C + math.cos(a) * 128
            y = C + math.sin(a) * 128
            dr.polygon(
                [(C + math.cos(a - 0.2) * 44, C + math.sin(a - 0.2) * 44),
                 (x, y),
                 (C + math.cos(a + 0.2) * 44, C + math.sin(a + 0.2) * 44)],
                fill=rim_rgb + (235,),
                outline=(235, 252, 255, 255),
            )
        dr.ellipse((C - 60, C - 60, C + 60, C + 60), fill=(18, 54, 84, 255), outline=(190, 244, 255, 255), width=12)
        dr.ellipse((C - 28, C - 28, C + 28, C + 28), fill=core_rgb + (255,))
        dr.ellipse((C - 12, C - 12, C + 12, C + 12), fill=(255, 255, 255, 240))
    elif wisp:
        # 暗影弹：暗紫黑核 + 洋红亮环 + 三股烟尾
        for i in range(3):
            ang = math.pi * 0.25 + i * math.pi * 0.75
            x = C + math.cos(ang) * 116
            y = C + math.sin(ang) * 116
            dr.polygon(
                [(C + math.cos(ang - 0.32) * 62, C + math.sin(ang - 0.32) * 62),
                 (x, y),
                 (C + math.cos(ang + 0.32) * 62, C + math.sin(ang + 0.32) * 62)],
                fill=rim_rgb + (185,),
            )
        dr.ellipse((C - 86, C - 86, C + 86, C + 86), fill=(22, 10, 36, 255))
        dr.line((C - 86, C - 86, C + 86, C + 86), fill=rim_rgb + (255,), width=18)
        dr.arc((C - 86, C - 86, C + 86, C + 86), 200, 340, fill=(255, 170, 240, 255), width=14)
        dr.ellipse((C - 38, C - 32, C + 38, C + 38), fill=(72, 16, 92, 255))
        dr.ellipse((C - 20, C - 18, C + 18, C + 22), fill=(255, 104, 214, 255))
        dr.ellipse((C - 8, C - 10, C + 6, C + 4), fill=(255, 255, 255, 235))
    else:
        dr.ellipse((C - 92, C - 92, C + 92, C + 92), fill=(20, 16, 30, 255))
        dr.ellipse((C - 92, C - 92, C + 92, C + 92), outline=(235, 244, 255, 255), width=18)
        dr.ellipse((C - 32, C - 32, C + 32, C + 32), fill=core_rgb + (255,))
    if spikes:
        dr = ImageDraw.Draw(im)
    return im


def make_enemy_shadow() -> Image.Image:
    return _enemy_glow((180, 90, 255), (190, 72, 230), wisp=True)


def make_enemy_frost() -> Image.Image:
    return _enemy_glow((120, 226, 255), (92, 180, 240), crystal=True)


def make_enemy_warden() -> Image.Image:
    return _enemy_glow((255, 150, 72), (255, 96, 62), iron=True)


def make_enemy_magma() -> Image.Image:
    return _enemy_glow((255, 236, 170), (255, 110, 34), molten=True)


def make_enemy_frost_lich() -> Image.Image:
    return _enemy_glow((210, 248, 255), (110, 200, 255), crystal=True)

def main() -> None:
    save(make_orb(), "fx-v2-orb.webp")
    save(make_fireball(), "fx-v2-fireball.webp")
    save(make_arrow(), "fx-v2-arrow.webp")
    save(make_knife(), "fx-v2-knife.webp")
    save(make_hook(), "fx-v2-hook.webp")
    save(make_holy(), "fx-v2-holy.webp")
    save(make_cast_shadow(), "fx-cast-shadow.webp")
    save(make_enemy_shadow(), "fx-enemy-shadow.webp")
    save(make_enemy_frost(), "fx-enemy-frost.webp")
    save(make_enemy_warden(), "fx-enemy-warden.webp")
    save(make_enemy_magma(), "fx-enemy-magma.webp")
    save(make_enemy_frost_lich(), "fx-enemy-frost-lich.webp")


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
