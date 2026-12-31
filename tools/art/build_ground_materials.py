#!/usr/bin/env python3
"""生成 v2 优雅简约地面材质（640×320 等距无缝周期）与地面低矮装饰贴花。

- Drummyfish 4 hand-painted ground textures（CC0）：等距仿射重采样为 2:1 屏幕无缝材质。
- 熔岩龟裂 / 冰晶棱线 / 毒沼泡环 / 水波 / 符文法阵：纯数学周期几何生成（无外部版权）。
- gd-* 地面装饰件：读取 render_ground_props.py 的原始帧精确仿射到 2:1 锚点。

屏幕周期 640×320 对应世界位移 (8,-8) 与 (8,8)，源图按每 S=4 格重复一次，采样相位为整数保证无缝。
"""

from __future__ import annotations

import json
import math
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "tools" / "art"))

from assemble_env import affine_from_3pts, tint_and_darken  # noqa: E402

SRC_DIR = REPO_ROOT / "assets_src/drummyfish_ground"
RAW_DIR = REPO_ROOT / "assets_src/_env_raw"
OUT_DIR = REPO_ROOT / "src/assets/sprites/v2"

MAT_W, MAT_H = 640, 320
SOURCE_TILE_SPAN = 4.0  # 源图在世界中覆盖 4×4 格


def world_xy_grid(w: int = MAT_W, h: int = MAT_H) -> tuple[np.ndarray, np.ndarray]:
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float64)
    sx = xs + 0.5
    sy = ys + 0.5
    wx = sx / 80.0 + sy / 40.0
    wy = sy / 40.0 - sx / 80.0
    return wx, wy


def sample_source(src: np.ndarray, u: np.ndarray, v: np.ndarray) -> np.ndarray:
    """u/v 为 0..1 周期坐标，双线性周期采样 RGB float 数组 (H,W,3)。"""
    sh, sw = src.shape[:2]
    fx = (u % 1.0) * sw - 0.5
    fy = (v % 1.0) * sh - 0.5
    x0 = np.floor(fx).astype(np.int64)
    y0 = np.floor(fy).astype(np.int64)
    tx = (fx - x0)[..., None]
    ty = (fy - y0)[..., None]
    x0 %= sw
    y0 %= sh
    x1 = (x0 + 1) % sw
    y1 = (y0 + 1) % sh
    c00 = src[y0, x0]
    c10 = src[y0, x1]
    c01 = src[y1, x0]
    c11 = src[y1, x1]
    return (c00 * (1 - tx) + c10 * tx) * (1 - ty) + (c01 * (1 - tx) + c11 * tx) * ty


def load_src(name: str) -> np.ndarray:
    return np.asarray(Image.open(SRC_DIR / name).convert("RGB"), dtype=np.float64)


def grade_towards(
    rgb: np.ndarray,
    target_rgb: tuple[float, float, float],
    contrast: float,
    sat: float = 0.3,
) -> np.ndarray:
    """把源纹理映射到目标明度基调：contrast 控制明暗跨度，sat 保留原色色度比例。"""
    luma = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
    mean_luma = luma.mean()
    centered = (luma - mean_luma) * contrast
    t_rgb = np.array(target_rgb, dtype=np.float64)
    chroma = rgb - luma[..., None]
    return np.clip(t_rgb[None, None, :] + centered[..., None] + chroma * sat, 0, 255)


def wrap_noise(wx: np.ndarray, wy: np.ndarray, freq: float, seed: int) -> np.ndarray:
    """周期化平滑值噪声：周期与材质世界重复周期对齐（世界 8 格整周期）。"""
    rng = np.random.default_rng(seed)
    n = max(2, int(round(8.0 * freq)))
    grid = rng.random((n, n))
    fx = (wx / 8.0) * n
    fy = (wy / 8.0) * n
    x0 = np.floor(fx).astype(np.int64) % n
    y0 = np.floor(fy).astype(np.int64) % n
    tx = fx - np.floor(fx)
    ty = fy - np.floor(fy)
    tx = tx * tx * (3 - 2 * tx)
    ty = ty * ty * (3 - 2 * ty)
    x1 = (x0 + 1) % n
    y1 = (y0 + 1) % n
    a = grid[y0, x0]
    b = grid[y0, x1]
    c = grid[y1, x0]
    d = grid[y1, x1]
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty


def mix(c1: tuple[float, ...], c2: tuple[float, ...], t: np.ndarray) -> np.ndarray:
    a = np.array(c1, dtype=np.float64)
    b = np.array(c2, dtype=np.float64)
    return a + (b - a) * np.clip(t, 0.0, 1.0)[..., None]


def stone_brick_material(
    wx: np.ndarray,
    wy: np.ndarray,
    grain: np.ndarray,
    base_rgb: tuple[float, float, float],
    seam_rgb: tuple[float, float, float],
    brick_w: float = 1.0,
    brick_h: float = 0.5,
    stagger: float = 0.5,
    seam_w: float = 0.032,
    seed: int = 1,
    wear: float = 1.0,
) -> np.ndarray:
    """世界坐标错缝矩形石板 → 2:1 等距石砖。

    在错缝骨架上叠加：逐砖色差/崩角/裂纹、砖缝内阴影、统一的左上受光切边高光、
    以及低频潮湿磨损斑（与运行时宏遮罩叠加形成双尺度质感）。
    """
    row_f = wy / brick_h
    row = np.floor(row_f)
    offset = ((row % 2.0) * stagger) % brick_w
    col_f = (wx + offset) / brick_w
    col = np.floor(col_f)
    col_frac = col_f - col
    row_frac = row_f - row
    du = np.minimum(col_frac, 1.0 - col_frac) * brick_w
    dv = np.minimum(row_frac, 1.0 - row_frac) * brick_h
    dist_edge = np.minimum(du, dv)
    seam = np.clip(1.0 - (dist_edge - seam_w * 0.45) / (seam_w * 0.85), 0.0, 1.0)
    # 每块砖确定性明度微差 + 间或偏暖/偏冷的色差砖
    hsh = np.sin(col * 127.1 + row * 311.7 + seed * 17.3) * 43758.5453
    h01 = hsh - np.floor(hsh)
    brick_var = (h01 - 0.5) * 14.0
    hsh2 = np.sin(col * 269.5 + row * 183.3 + seed * 7.7) * 24634.6345
    hue_t = (hsh2 - np.floor(hsh2) - 0.5) * 0.05
    # 左上受光切边：低 wx（col_frac 小）或低 wy（row_frac 小）一侧亮，背光侧暗
    edge_d = dist_edge
    band = np.exp(-((edge_d - seam_w * 1.35) / 0.032) ** 2)
    lit_side = np.where(col_frac < 0.5, 1.0, 0.0) + np.where(row_frac < 0.5, 1.0, 0.0)
    lit_side = np.clip(lit_side - 0.65, -0.65, 1.0)
    bevel = band * lit_side * 15.0
    # 砖缝内阴影：紧贴砖缝的一圈偏暗，增强砖块厚度
    inner_shadow = np.clip(1.0 - (edge_d - seam_w) / 0.075, 0.0, 1.0) * (1.0 - seam) * -9.0
    # 逐砖崩角/短裂纹：每块砖用自身哈希决定是否出现
    crack_sel = (
        (np.sin(col * 41.3 + row * 97.1 + seed * 3.1) * 15731.743) % 1.0
    )
    crack_line = np.abs(
        (col_frac - 0.5) * 1.2 + (row_frac - 0.5) * 0.5
        + (wrap_noise(wx, wy, 5.0, seed * 13 + 5) - 0.5) * 0.35
    )
    crack = np.clip(1.0 - crack_line / 0.035, 0.0, 1.0) * (crack_sel > 0.82)
    # 低频磨损/潮湿斑（比宏遮罩更细一层，打破砖面均匀感）
    wear_n = wrap_noise(wx, wy, 1.25, seed * 31 + 11) * 0.6 + wrap_noise(
        wx, wy, 3.0, seed * 17 + 23
    ) * 0.4
    wear_mul = 1.0 + (wear_n - 0.5) * 0.16 * wear
    g = (grain - 0.5) * 24.0
    body = np.array(base_rgb, dtype=np.float64)[None, None, :] * wear_mul[..., None]
    body = body * (1.0 + hue_t[..., None] * np.array([1.0, 0.55, -0.7])[None, None, :])
    body = body + (brick_var + bevel + inner_shadow + g)[..., None]
    seam_c = np.array(seam_rgb, dtype=np.float64)[None, None, :]
    merged = body * (1 - seam[..., None]) + seam_c * seam[..., None]
    merged = merged * (1.0 - crack[..., None] * 0.55) + np.array([48.0, 44.0, 52.0]) * (
        crack[..., None] * 0.55
    )
    return np.clip(merged, 0, 255)


def build_materials() -> dict[str, Image.Image]:
    wx, wy = world_xy_grid()
    # 源图每 2×2 格重复一次（8 的约数保证 640×320 周期整数无缝），草团尺度更大更自然
    u2 = wx / 2.0
    v2 = wy / 2.0
    grass_tex = sample_source(load_src("grass_34.png"), u2, v2)
    dirt_tex = sample_source(load_src("dirt_9.png"), u2, v2)

    mats: dict[str, Image.Image] = {}

    stone_grain = wrap_noise(wx, wy, 4.0, 61) * 0.55 + wrap_noise(wx, wy, 12.0, 67) * 0.45

    # 地牢主地面：错缝石砖，温润中性灰石，缝色柔和偏深
    floor_d = stone_brick_material(
        wx, wy, stone_grain, (124, 121, 128), (82, 79, 92), 1.0, 0.5, 0.5, 0.028, 3
    )
    mats["mat-floor-dungeon"] = Image.fromarray(np.uint8(floor_d))

    # 熔岩工坊：玄武岩大方板，暖褐深灰
    floor_f = stone_brick_material(
        wx, wy, stone_grain, (92, 74, 66), (56, 43, 38), 1.0, 1.0, 0.0, 0.034, 9
    )
    mats["mat-floor-forge"] = Image.fromarray(np.uint8(floor_f))

    # 冰霜墓穴：霜灰蓝石砖，比 dungeon 略冷略亮，托住冰面
    floor_fr = stone_brick_material(
        wx, wy, stone_grain, (122, 138, 158), (80, 96, 120), 1.0, 0.5, 0.5, 0.028, 15
    )
    mats["mat-floor-frost"] = Image.fromarray(np.uint8(floor_fr))

    # 荒野普通草甸：草叶笔触调柔和暖橄榄绿；叠加大中小三层明暗/暖冷斑块，打散均匀噪点
    meadow_g = grade_towards(grass_tex, (124, 124, 74), 0.9, sat=0.3)
    meadow_mod = (
        (wrap_noise(wx, wy, 0.5, 71) - 0.5) * 15.0
        + (wrap_noise(wx, wy, 1.5, 73) - 0.5) * 9.0
        + (wrap_noise(wx, wy, 4.0, 79) - 0.5) * 6.0
    )
    meadow_tint = (wrap_noise(wx, wy, 0.75, 89) - 0.5) * 12.0
    meadow = np.clip(
        meadow_g
        + meadow_mod[..., None]
        + meadow_tint[..., None] * np.array([0.9, 0.35, -0.5])[None, None, :],
        0,
        255,
    )
    mats["mat-meadow-wilds"] = Image.fromarray(np.uint8(meadow))

    # 荒野高草丛：浓郁草绿笔触，草丛团块清晰但去荧光；加细碎亮草尖与深色丛心
    gr = grade_towards(grass_tex, (58, 102, 44), 1.25, sat=0.32)
    blade_hi = wrap_noise(wx, wy, 9.0, 103)
    blade_lo = wrap_noise(wx, wy, 3.5, 107)
    gr = np.clip(
        gr
        + ((blade_hi - 0.62) * 55.0).clip(0, 26)[..., None] * np.array([0.55, 0.95, 0.3])[None, None, :]
        - ((blade_lo - 0.55) * 40.0).clip(0, 18)[..., None] * np.array([0.8, 0.5, 0.4])[None, None, :],
        0,
        255,
    )
    mats["mat-grass-wilds"] = Image.fromarray(np.uint8(gr))

    # 荒野土路：温润赭土棕 + 极低对比泥土肌理，不龟裂
    path_base = grade_towards(dirt_tex, (150, 118, 82), 0.32, sat=0.25)
    pn = wrap_noise(wx, wy, 1.5, 81) * 0.6 + wrap_noise(wx, wy, 5.0, 83) * 0.4
    path = np.clip(path_base + ((pn - 0.5) * 18.0)[..., None], 0, 255)
    path_im = Image.fromarray(np.uint8(path)).convert("RGBA")
    pov = Image.new("RGBA", (MAT_W, MAT_H), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pov)
    rng_p = np.random.default_rng(505)
    for _ in range(46):
        px0, py0 = rng_p.uniform(0, MAT_W), rng_p.uniform(0, MAT_H)
        pr = rng_p.uniform(1.5, 3.4)
        for ox in (-MAT_W, 0, MAT_W):
            for oy in (-MAT_H, 0, MAT_H):
                x, y = px0 + ox, py0 + oy
                if -8 <= x <= MAT_W + 8 and -8 <= y <= MAT_H + 8:
                    pd.ellipse([x - pr, y - pr * 0.5, x + pr, y + pr * 0.5], fill=(168, 140, 106, 170))
    path_im = Image.alpha_composite(path_im, pov).convert("RGB")
    mats["mat-path-wilds"] = path_im

    # 湿泥岸：深褐湿泥（紧邻深水外圈窄带）
    mud_base = grade_towards(dirt_tex, (98, 78, 58), 0.4, sat=0.22)
    mud = np.clip(mud_base + ((wrap_noise(wx, wy, 2.0, 87) - 0.5) * 16.0)[..., None], 0, 255)
    mats["mat-mud-wilds"] = Image.fromarray(np.uint8(mud))

    # 地牢墙区 / 外围暗岩：比石台暗约 40% 的暗色岩面（有柔和石纹起伏，不是纯黑洞）
    an1 = wrap_noise(wx, wy, 0.5, 141)
    an2 = wrap_noise(wx, wy, 2.0, 149)
    an3 = wrap_noise(wx, wy, 7.0, 151)
    abyss = mix((44, 49, 62), (68, 74, 90), an1 * 0.5 + an2 * 0.35 + an3 * 0.15)
    strata = np.sin(wx * 2.4 + wy * 1.2 + wrap_noise(wx, wy, 0.75, 157) * 4.0) * 0.5 + 0.5
    abyss = abyss * (0.92 + strata[..., None] * 0.14)
    mats["mat-abyss"] = Image.fromarray(np.uint8(np.clip(abyss, 0, 255)))

    # 熔岩：域扭曲 Voronoi 细弯裂纹网 + 局部熔岩亮池（金芯/橙流/红热边/暗红棕壳四层过渡）
    tx_w = wx + (wrap_noise(wx, wy, 0.75, 501) - 0.5) * 2.2 + (wrap_noise(wx, wy, 1.8, 503) - 0.5) * 0.8
    ty_w = wy + (wrap_noise(wx, wy, 0.75, 509) - 0.5) * 2.2 + (wrap_noise(wx, wy, 1.8, 511) - 0.5) * 0.8
    rng = np.random.default_rng(20261227)
    pts = rng.uniform(0, 8, size=(26, 2))
    best_d1 = np.full(wx.shape, 1e9, dtype=np.float64)
    best_d2 = np.full(wx.shape, 1e9, dtype=np.float64)
    for sx0, sy0 in pts:
        dx = (tx_w - sx0 + 4.0) % 8.0 - 4.0
        dy = (ty_w - sy0 + 4.0) % 8.0 - 4.0
        d2 = dx * dx + dy * dy
        closer = d2 < best_d1
        best_d2 = np.where(closer, best_d1, np.minimum(best_d2, d2))
        best_d1 = np.minimum(best_d1, d2)
    edge = np.sqrt(best_d2) - np.sqrt(best_d1)

    n1 = wrap_noise(wx, wy, 1.5, 11)
    n2 = wrap_noise(wx, wy, 5.0, 23)
    pool = wrap_noise(wx, wy, 0.6, 541)
    shell = mix((48, 23, 21), (88, 36, 24), n1 * 0.6 + n2 * 0.4)
    # 局部熔岩亮池：壳面被烧热透出橙红
    pool_t = np.clip((pool - 0.58) / 0.25, 0, 1) * 0.75
    shell = shell * (1 - pool_t[..., None]) + np.array([216.0, 78.0, 22.0]) * pool_t[..., None]

    # 壳缘热过渡（0.03~0.11）
    rim_t = np.clip(1.0 - (edge - 0.03) / 0.08, 0, 1)
    shell = shell * (1 - rim_t[..., None] * 0.85) + np.array([236.0, 92.0, 24.0]) * (rim_t[..., None] * 0.85)
    # 金橙亮缝（edge < 0.042）与炽白细芯（edge < 0.015）
    core_t = np.clip(1.0 - edge / 0.042, 0, 1)
    core_t = core_t * core_t * (3 - 2 * core_t)
    lava = shell * (1 - core_t[..., None]) + np.array([255.0, 194.0, 70.0]) * core_t[..., None]
    hot_t = np.clip(1.0 - edge / 0.015, 0, 1)
    lava = lava * (1 - hot_t[..., None] * 0.85) + np.array([255.0, 234.0, 166.0]) * (hot_t[..., None] * 0.85)
    # 冷却壳板块压暗 + 零星未熄火星，让岩浆面有“壳-缝-芯”三层纵深
    plate = wrap_noise(wx, wy, 2.6, 557)
    lava = lava * (1.0 - np.clip(plate - 0.55, 0.0, 1.0)[..., None] * 0.55)
    ember_mask = (wrap_noise(wx, wy, 11.0, 563) > 0.86) & (core_t < 0.15)
    lava = np.where(ember_mask[..., None], np.array([255.0, 150.0, 52.0]), lava)
    mats["mat-lava"] = Image.fromarray(np.uint8(np.clip(lava, 0, 255)))

    # 冰面：清透冰川蓝 + 长条冰晶棱线 + 白霜薄雾
    rng_i = np.random.default_rng(7788)
    ipts = rng_i.uniform(0, 8, size=(20, 2))
    id1 = np.full(wx.shape, 1e9, dtype=np.float64)
    id2 = np.full(wx.shape, 1e9, dtype=np.float64)
    for sx0, sy0 in ipts:
        dx = (wx * 0.75 - sx0 * 0.75 + 4.0) % 8.0 - 4.0
        dy = (wy * 1.2 - sy0 * 1.2 + 4.0) % 8.0 - 4.0
        d2 = dx * dx + dy * dy
        closer = d2 < id1
        id2 = np.where(closer, id1, np.minimum(id2, d2))
        id1 = np.minimum(id1, d2)
    iedge = np.sqrt(id2) - np.sqrt(id1)
    in1 = wrap_noise(wx, wy, 1.0, 41)
    in2 = wrap_noise(wx, wy, 3.0, 53)
    base_ice = mix((108, 172, 208), (154, 210, 236), in1 * 0.7 + in2 * 0.3)
    facet_shade = ((np.floor(id1 * 0) ) + (id1 % 3.0) * 0.06)[..., None]
    base_ice = np.clip(base_ice * (0.95 + facet_shade), 0, 255)
    edge_hi = np.clip(1.0 - iedge / 0.045, 0, 1)
    edge_lo = np.clip(1.0 - iedge / 0.12, 0, 1) * (1 - edge_hi)
    ice = base_ice * (1 - edge_lo[..., None] * 0.55) + np.array([196.0, 232.0, 248.0]) * (edge_lo[..., None] * 0.55)
    ice = ice * (1 - edge_hi[..., None]) + np.array([236.0, 250.0, 255.0]) * edge_hi[..., None]
    # 深层冰脉（低频暗蓝网）与霜粒亮点，避免冰面只剩白线显得发空
    deep_n = wrap_noise(wx, wy, 1.6, 811) * 0.65 + wrap_noise(wx, wy, 4.0, 823) * 0.35
    ice = ice * (0.9 + deep_n[..., None] * 0.18)
    frost = wrap_noise(wx, wy, 12.0, 829)
    ice = np.where((frost > 0.78)[..., None], ice * 0.72 + np.array([236.0, 248.0, 255.0]) * 0.28, ice)
    ice_im = Image.fromarray(np.uint8(np.clip(ice, 0, 255))).convert("RGBA")
    iov = Image.new("RGBA", (MAT_W, MAT_H), (0, 0, 0, 0))
    idr = ImageDraw.Draw(iov)
    facets = [[(70, 50), (120, 62), (95, 88)], [(260, 120), (310, 105), (295, 145)], [(430, 60), (485, 75), (450, 102)], [(540, 220), (590, 205), (575, 248)], [(150, 250), (200, 236), (185, 278)]]
    for poly in facets:
        for ox in (-MAT_W, 0, MAT_W):
            for oy in (-MAT_H, 0, MAT_H):
                pts = [(px + ox, py + oy) for px, py in poly]
                idr.polygon(pts, fill=(240, 252, 255, 55))
    ice_im = Image.alpha_composite(ice_im, iov).convert("RGB")
    mats["mat-ice"] = ice_im

    # 深水：深青蓝沉静水色（低频深度渐变）+ 焦散亮纹 + 周期椭圆涟漪短线
    wn = wrap_noise(wx, wy, 1.0, 91) * 0.6 + wrap_noise(wx, wy, 2.5, 97) * 0.4
    depth = wrap_noise(wx, wy, 0.75, 109)
    water = mix((20, 64, 94), (42, 108, 142), np.clip(wn * 0.65 + depth * 0.55, 0, 1))
    caustic_a = np.sin(wx * 5.2 + wrap_noise(wx, wy, 1.5, 113) * 5.5)
    caustic_b = np.sin(wy * 6.4 + wrap_noise(wx, wy, 1.25, 127) * 5.0)
    caustic = np.clip(1.0 - np.abs(caustic_a + caustic_b) * 1.2, 0, 1) ** 3
    water = np.clip(
        water + caustic[..., None] * 22.0 * np.array([0.55, 0.9, 1.0])[None, None, :],
        0,
        255,
    )
    water_im = Image.fromarray(np.uint8(water)).convert("RGBA")
    overlay = Image.new("RGBA", (MAT_W, MAT_H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    wave_spots = [(70, 60), (230, 40), (410, 70), (560, 45), (140, 170), (330, 190), (510, 175), (60, 265), (260, 280), (450, 268), (600, 285), (350, 110), (500, 250), (150, 85)]
    for cx, cy in wave_spots:
        for ox in (-MAT_W, 0, MAT_W):
            for oy in (-MAT_H, 0, MAT_H):
                x = cx + ox
                y = cy + oy
                if -60 <= x <= MAT_W + 60 and -40 <= y <= MAT_H + 40:
                    od.arc([x - 26, y - 10, x + 26, y + 10], start=200, end=335, fill=(148, 214, 234, 140), width=2)
                    od.arc([x - 14, y - 5, x + 14, y + 5], start=20, end=150, fill=(130, 200, 224, 100), width=2)
                    od.arc([x - 36, y - 14, x + 36, y + 14], start=210, end=300, fill=(110, 186, 214, 70), width=1)
    water_im = Image.alpha_composite(water_im, overlay.filter(ImageFilter.GaussianBlur(0.5))).convert("RGB")
    mats["mat-water"] = water_im

    # 毒沼：暗青绿沼泥 + 清晰酸绿泡环波纹（与鲜绿草丛区分，与小地图色一致）
    sn = wrap_noise(wx, wy, 1.0, 131) * 0.6 + wrap_noise(wx, wy, 3.0, 137) * 0.4
    swamp = mix((30, 50, 42), (52, 78, 56), sn)
    swamp_im = Image.fromarray(np.uint8(swamp)).convert("RGBA")
    sov = Image.new("RGBA", (MAT_W, MAT_H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sov)
    bubbles = [
        (52, 48, 12), (180, 88, 9), (312, 44, 14), (464, 72, 10), (576, 30, 8),
        (104, 208, 13), (264, 228, 9), (416, 194, 15), (546, 232, 11), (28, 284, 8),
        (362, 286, 9), (610, 154, 10), (226, 142, 8),
    ]
    for bx, by, br in bubbles:
        for ox in (-MAT_W, 0, MAT_W):
            for oy in (-MAT_H, 0, MAT_H):
                x, y = bx + ox, by + oy
                if -40 <= x <= MAT_W + 40 and -40 <= y <= MAT_H + 40:
                    ry = max(4, int(br * 0.5))
                    sd.ellipse([x - br, y - ry, x + br, y + ry], outline=(156, 212, 96, 175), width=2)
                    irx, iry = max(2, br - 4), max(2, ry - 2)
                    sd.ellipse([x - irx, y - iry, x + irx, y + iry], fill=(20, 34, 28, 120))
    # 亮酸绿毒液池洼（软边椭圆斑块），与墨绿泥底形成高对比，杜绝误读成普通树荫
    acid = Image.new("RGBA", (MAT_W, MAT_H), (0, 0, 0, 0))
    ad = ImageDraw.Draw(acid)
    pools = [(95, 118, 26, 13), (286, 66, 24, 12), (492, 156, 30, 14), (206, 262, 25, 12), (512, 276, 22, 11), (370, 126, 20, 10)]
    for px, py, rx, ry in pools:
        for ox in (-MAT_W, 0, MAT_W):
            for oy in (-MAT_H, 0, MAT_H):
                x, y = px + ox, py + oy
                if -40 <= x <= MAT_W + 40 and -40 <= y <= MAT_H + 40:
                    ad.ellipse([x - rx - 4, y - ry - 3, x + rx + 4, y + ry + 3], fill=(120, 176, 60, 85))
                    ad.ellipse([x - rx, y - ry, x + rx, y + ry], fill=(190, 246, 92, 236))
                    ad.ellipse([x - rx * 0.4, y - ry * 0.6, x + rx * 0.85, y + ry * 0.7], fill=(196, 250, 104, 232))
    acid = acid.filter(ImageFilter.GaussianBlur(1.4))
    swamp_im = Image.alpha_composite(swamp_im, acid)
    swamp_im = Image.alpha_composite(swamp_im, sov).convert("RGB")
    mats["mat-swamp"] = swamp_im

    return mats


def build_rune_mandala() -> Image.Image:
    """符文法阵贴图（RGBA，画在符文台中心）：2:1 椭圆环 + 几何刻印 + 柔光。"""
    W, H = 320, 160
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    d = ImageDraw.Draw(im)
    cx, cy = W / 2, H / 2
    gold = (232, 204, 128, 235)
    soft_gold = (222, 194, 120, 175)
    teal = (156, 220, 210, 205)

    def ellipse_ring(rx: float, ry: float, color: tuple[int, int, int, int], width: int) -> None:
        d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], outline=color, width=width)
        gd.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], outline=(color[0], color[1], color[2], 150), width=width + 4)

    ellipse_ring(136, 68, gold, 3)
    ellipse_ring(122, 61, soft_gold, 2)
    ellipse_ring(84, 42, teal, 2)
    ellipse_ring(40, 20, gold, 2)
    # 内接菱形与八角几何线
    for scale, col in [(1.0, teal), (0.58, soft_gold)]:
        pts = [
            (cx, cy - 38 * scale),
            (cx + 74 * scale, cy),
            (cx, cy + 38 * scale),
            (cx - 74 * scale, cy),
            (cx, cy - 38 * scale),
        ]
        d.line(pts, fill=col, width=2)
    # 外圈刻度星点
    for k in range(16):
        ang = (k / 16.0) * math.tau
        x = cx + math.cos(ang) * 105
        y = cy + math.sin(ang) * 52.5
        r = 3 if k % 2 == 0 else 2
        d.ellipse([x - r, y - r, x + r, y + r], fill=gold)
    im = Image.alpha_composite(glow.filter(ImageFilter.GaussianBlur(6)), im)
    return im


def build_ground_decals() -> None:
    meta = json.loads((RAW_DIR / "ground_props_meta.json").read_text(encoding="utf-8"))
    origins: dict[str, float] = {}
    for m in meta:
        key = m["key"]
        out_w, out_h = m["out_size"]
        im = Image.open(RAW_DIR / m["raw"]).convert("RGBA")
        mir = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        mw = mir.size[0]
        src = [
            (mw - m["p00"][0], m["p00"][1]),
            (mw - m["px4"][0], m["px4"][1]),
            (mw - m["py4"][0], m["py4"][1]),
        ]
        anchor_y = out_h - 6.0
        sp = float(m["scale_px"])
        dst = [
            (out_w / 2.0, anchor_y),
            (out_w / 2.0 + sp, anchor_y + sp * 0.5),
            (out_w / 2.0 - sp, anchor_y + sp * 0.5),
        ]
        coeffs = affine_from_3pts(src, dst)
        warped = mir.transform((out_w, out_h), Image.AFFINE, coeffs, Image.Resampling.BICUBIC)
        if key in ("gd-tuft-a", "gd-tuft-b", "gd-flower-a", "gd-fern", "gd-lily"):
            # Kenney 草木原色偏青（H≈150–180°），HSV 色相左旋回自然草绿区间并压一点饱和度
            import numpy as np
            from PIL import ImageEnhance
            hsv = np.asarray(warped.convert("HSV"), dtype=np.int32)
            h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
            cyan_mask = (h >= 95) & (h <= 138)
            h = np.where(cyan_mask, (h - 40) % 256, h)
            hsv[..., 0] = h
            hsv[..., 1] = np.uint8(np.clip(s * 0.85, 0, 255))
            hsv_img = Image.merge("HSV", (Image.fromarray(np.uint8(hsv[..., 0])), Image.fromarray(np.uint8(hsv[..., 1])), Image.fromarray(np.uint8(hsv[..., 2])))).convert("RGB")
            r, g, b, a = warped.split()
            warped = Image.merge("RGBA", (*hsv_img.split(), a))
            warped = ImageEnhance.Brightness(warped).enhance(0.94)
        warped.save(OUT_DIR / f"{key}.webp", "WEBP", quality=88, method=6)
        if key in ("gd-candle-a", "gd-candle-b"):
            from PIL import ImageFilter
            glow = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
            gd = ImageDraw.Draw(glow)
            flames = [(out_w / 2.0, anchor_y - out_h * 0.44)] if key == "gd-candle-a" else [
                (out_w / 2.0 - out_w * 0.14, anchor_y - out_h * 0.4),
                (out_w / 2.0 + out_w * 0.14, anchor_y - out_h * 0.42),
                (out_w / 2.0, anchor_y - out_h * 0.5),
            ]
            for fx, fy in flames:
                gd.ellipse([fx - 3, fy - 5, fx + 3, fy + 5], fill=(255, 210, 96, 255))
            halo = glow.filter(ImageFilter.GaussianBlur(5))
            warped = Image.alpha_composite(warped, halo)
            warped = Image.alpha_composite(warped, glow)
        origins[key] = round(anchor_y / out_h, 4)

    (RAW_DIR / "ground_decal_origins.json").write_text(
        json.dumps(origins, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )



def build_bridge_plank() -> Image.Image:
    """80×40 菱形无缝木板贴图（2:1 世界周期对齐，暖棕木板 + 细板缝，无外框）。"""
    w, h = 80, 40
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float64)
    sx = xs + 0.5
    sy = ys + 0.5
    wx = sx / 80.0 + sy / 40.0
    wy = sy / 40.0 - sx / 80.0
    # 沿世界 x 方向延伸的桥板，每 0.25 格一道板缝（平移 1 格相位整倍数无缝）
    plank_u = wy / 0.25
    frac = plank_u - np.floor(plank_u)
    seam = (frac < 0.13).astype(np.float64)
    # 每块板轻微色差（按板号 hash）
    pid = np.floor(plank_u)
    hsh = np.sin(pid * 91.7) * 43758.5
    var = (hsh - np.floor(hsh) - 0.5) * 12.0
    grain = np.sin((wx * 18.0 + pid * 3.0)) * 3.0
    base = np.array([124.0, 88.0, 56.0])[None, None, :] + (var + grain)[..., None]
    col = base * (1 - seam[..., None] * 0.65) + np.array([76.0, 52.0, 32.0]) * (seam[..., None] * 0.65)
    # 菱形裁剪（中心 (40,20)，|dx|/40 + |dy|/20 <= 1）
    lx = (xs + 0.5 - 40.0) / 40.0
    ly = (ys + 0.5 - 20.0) / 20.0
    inside = (np.abs(lx) + np.abs(ly)) <= 1.0
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[..., :3] = np.uint8(np.clip(col, 0, 255))
    rgba[..., 3] = np.where(inside, 255, 0).astype(np.uint8)
    return Image.fromarray(rgba)


def build_macro_overlay() -> Image.Image:
    """1280×640 世界低频宏变化贴图（soft-light 中性灰叠加）：打破 640×320 底材的短周期重复。

    周期 = 2×2 分块（世界 8×8 格），RGB 以 128 为中性：亮/暗云斑 + 轻微暖冷色偏 + 污渍暗斑。
    """
    w, h = 1280, 640
    rng = np.random.default_rng(20261231)

    def periodic_noise(gx: int, gy: int) -> np.ndarray:
        grid = rng.random((gy + 1, gx + 1))
        grid[-1, :] = grid[0, :]
        grid[:, -1] = grid[:, 0]
        xs = np.linspace(0, gx, w, endpoint=False)
        ys = np.linspace(0, gy, h, endpoint=False)
        x0 = np.floor(xs).astype(np.int64)
        y0 = np.floor(ys).astype(np.int64)
        tx = xs - x0
        ty = ys - y0
        tx = tx * tx * (3 - 2 * tx)
        ty = ty * ty * (3 - 2 * ty)
        x1 = (x0 + 1) % gx
        y1 = (y0 + 1) % gy
        a = grid[np.ix_(y0, x0)]
        b = grid[np.ix_(y0, x1)]
        c = grid[np.ix_(y1, x0)]
        d = grid[np.ix_(y1, x1)]
        return (a * (1 - tx[None, :]) + b * tx[None, :]) * (1 - ty[:, None]) + (
            c * (1 - tx[None, :]) + d * tx[None, :]
        ) * ty[:, None]

    cloud = periodic_noise(6, 3) * 0.55 + periodic_noise(13, 7) * 0.3 + periodic_noise(29, 15) * 0.15
    stain = periodic_noise(9, 5)
    warm = periodic_noise(5, 3)
    lum = 128.0 + (cloud - 0.5) * 52.0 - np.clip(stain - 0.62, 0.0, 1.0) * 46.0
    rgb = np.stack(
        [
            lum + (warm - 0.5) * 14.0,
            lum + (warm - 0.5) * 2.0,
            lum - (warm - 0.5) * 12.0,
        ],
        axis=-1,
    )
    return Image.fromarray(np.uint8(np.clip(rgb, 0, 255)))


def build_terrain_fx_textures() -> dict[str, Image.Image]:
    """P1 动态地形叠加层的共享小贴图（白/灰形状 + alpha，运行时按主题 tint）。"""
    out: dict[str, Image.Image] = {}
    # 径向柔光（岩浆脉动/符文呼吸/水光）
    n = 128
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float64)
    cx = cy = (n - 1) / 2.0
    r = np.sqrt((xs - cx) ** 2 + (ys - cy) ** 2) / (n * 0.5)
    glow_a = np.clip(1.0 - r, 0.0, 1.0) ** 2.1
    glow = np.zeros((n, n, 4), dtype=np.uint8)
    glow[..., :3] = 255
    glow[..., 3] = np.uint8(glow_a * 255)
    out["fx-ground-glow"] = Image.fromarray(glow)

    # 水面涟漪：2:1 椭圆双弧 + 柔边
    W, H = 128, 64
    rw, rh = W * 2, H * 2
    im = Image.new("RGBA", (rw, rh), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    ccx, ccy = rw / 2, rh / 2
    for scale, alpha, width in [(0.86, 150, 4), (0.56, 105, 3), (0.3, 60, 2)]:
        rx, ry = rw * 0.4 * scale, rh * 0.36 * scale
        d.arc([ccx - rx, ccy - ry, ccx + rx, ccy + ry], start=188, end=352, fill=(255, 255, 255, alpha), width=width)
        d.arc([ccx - rx, ccy - ry, ccx + rx, ccy + ry], start=8, end=172, fill=(255, 255, 255, alpha // 2), width=max(2, width - 2))
    out["fx-ground-ripple"] = im.resize((W, H), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(0.6))

    # 毒沼气泡：2:1 泡环 + 内部高光点
    bw, bh = 64, 32
    rw, rh = bw * 2, bh * 2
    bub = Image.new("RGBA", (rw, rh), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bub)
    bd.ellipse([rw * 0.14, rh * 0.14, rw * 0.86, rh * 0.86], outline=(255, 255, 255, 190), width=5)
    bd.ellipse([rw * 0.24, rh * 0.24, rw * 0.76, rh * 0.76], outline=(255, 255, 255, 70), width=3)
    bd.ellipse([rw * 0.32, rh * 0.28, rw * 0.46, rh * 0.4], fill=(255, 255, 255, 160))
    out["fx-ground-bubble"] = bub.resize((bw, bh), Image.Resampling.LANCZOS)

    # 冰面闪光：四角星
    sw = 96
    ss = 2
    rw = sw * ss
    sp = Image.new("RGBA", (rw, rw), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sp)
    c = rw / 2
    for mul, alpha in [(1.0, 150), (0.55, 210), (0.24, 255)]:
        arm = rw * 0.44 * mul
        waist = max(2, rw * 0.055 * mul)
        pts = [(c, c - arm), (c + waist, c - waist), (c + arm, c), (c + waist, c + waist),
               (c, c + arm), (c - waist, c + waist), (c - arm, c), (c - waist, c - waist)]
        sd.polygon(pts, fill=(255, 255, 255, alpha))
    out["fx-ground-sparkle"] = sp.resize((sw, sw), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(0.5))
    return out


def build_procedural_decals() -> None:
    """纯代码程序化原创主题地面贴花（96×96，锚点 y=88 → originY≈0.9167，无第三方素材）。"""
    S = 96
    SS = 2
    W = S * SS
    anchor_y = 88 * SS

    def new_canvas() -> tuple[Image.Image, ImageDraw.ImageDraw]:
        im = Image.new("RGBA", (W, W), (0, 0, 0, 0))
        return im, ImageDraw.Draw(im)

    def soft_shadow(im: Image.Image, cx: float, cy: float, rx: float, ry: float, alpha: int = 80) -> None:
        sh = Image.new("RGBA", (W, W), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(10, 12, 16, alpha))
        sh = sh.filter(ImageFilter.GaussianBlur(W * 0.035))
        im.alpha_composite(sh)

    decals: dict[str, Image.Image] = {}

    def save(key: str, im: Image.Image) -> None:
        decals[key] = im.resize((S, S), Image.Resampling.LANCZOS)

    # 1) 骨堆 A：长骨 + 短骨
    im, d = new_canvas()
    soft_shadow(im, W * 0.5, W * 0.82, W * 0.3, W * 0.08)
    d = ImageDraw.Draw(im)
    for x0, y0, x1, y1, wdt in [(W * 0.24, W * 0.76, W * 0.66, W * 0.66, W * 0.055),
                                (W * 0.44, W * 0.84, W * 0.76, W * 0.78, W * 0.045)]:
        d.line([x0, y0, x1, y1], fill=(228, 219, 196, 245), width=int(wdt))
        for px, py in [(x0, y0), (x1, y1)]:
            r = wdt * 0.85
            for ox, oy in [(-r * 0.5, -r * 0.4), (r * 0.5, -r * 0.4), (-r * 0.4, r * 0.5), (r * 0.4, r * 0.5)]:
                d.ellipse([px + ox - r * 0.56, py + oy - r * 0.56, px + ox + r * 0.56, py + oy + r * 0.56], fill=(228, 219, 196, 245))
    d.line([W * 0.24, W * 0.77, W * 0.66, W * 0.67], fill=(150, 140, 120, 150), width=int(W * 0.014))
    save("gd-bone-a", im)

    # 2) 骨堆 B：碎骨与半埋头骨
    im, d = new_canvas()
    soft_shadow(im, W * 0.5, W * 0.82, W * 0.3, W * 0.09)
    d = ImageDraw.Draw(im)
    d.ellipse([W * 0.36, W * 0.56, W * 0.62, W * 0.82], fill=(222, 212, 188, 245))
    d.ellipse([W * 0.42, W * 0.64, W * 0.48, W * 0.71], fill=(38, 34, 32, 235))
    d.ellipse([W * 0.52, W * 0.65, W * 0.58, W * 0.72], fill=(38, 34, 32, 235))
    d.rectangle([W * 0.46, W * 0.78, W * 0.56, W * 0.84], fill=(210, 200, 176, 240))
    d.line([W * 0.68, W * 0.82, W * 0.82, W * 0.74], fill=(224, 214, 190, 230), width=int(W * 0.04))
    save("gd-bone-b", im)

    # 3) 苔藓斑块
    im, d = new_canvas()
    rng = np.random.default_rng(301)
    for _ in range(16):
        cx = W * rng.uniform(0.3, 0.7)
        cy = W * rng.uniform(0.62, 0.84)
        rx = W * rng.uniform(0.05, 0.12)
        ry = rx * rng.uniform(0.45, 0.65)
        col = (74, 112, 58, int(rng.uniform(110, 170)))
        d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=col)
    for _ in range(22):
        cx = W * rng.uniform(0.26, 0.74)
        cy = W * rng.uniform(0.58, 0.86)
        r = W * rng.uniform(0.012, 0.028)
        d.ellipse([cx - r, cy - r * 0.6, cx + r, cy + r * 0.6], fill=(122, 160, 76, 180))
    save("gd-moss-patch", im.filter(ImageFilter.GaussianBlur(0.6)))

    # 4) 地面裂纹
    im, d = new_canvas()
    rng = np.random.default_rng(311)
    def branch(x: float, y: float, ang: float, length: float, depth: int) -> None:
        if depth <= 0 or length < W * 0.03:
            return
        x2 = x + math.cos(ang) * length
        y2 = y + math.sin(ang) * length * 0.55
        d.line([x, y, x2, y2], fill=(26, 24, 30, 190), width=max(2, int(W * 0.014 * (0.5 + depth * 0.25))))
        if depth > 1 and rng.random() < 0.85:
            branch(x2, y2, ang + rng.uniform(-0.7, 0.7), length * rng.uniform(0.5, 0.75), depth - 1)
        if rng.random() < 0.5:
            branch(x + (x2 - x) * 0.55, y + (y2 - y) * 0.55, ang + rng.choice([-1, 1]) * rng.uniform(0.5, 1.0), length * 0.45, depth - 1)
    branch(W * 0.5, W * 0.78, -1.2, W * 0.22, 4)
    branch(W * 0.5, W * 0.78, -1.9, W * 0.18, 3)
    save("gd-crack-a", im)

    # 5) 小水洼
    im, d = new_canvas()
    d.ellipse([W * 0.20, W * 0.60, W * 0.80, W * 0.86], fill=(32, 58, 76, 175))
    d.ellipse([W * 0.27, W * 0.63, W * 0.73, W * 0.82], fill=(46, 82, 104, 150))
    d.arc([W * 0.30, W * 0.66, W * 0.52, W * 0.78], start=200, end=310, fill=(168, 220, 238, 150), width=int(W * 0.014))
    d.arc([W * 0.52, W * 0.70, W * 0.68, W * 0.80], start=20, end=130, fill=(140, 196, 220, 110), width=int(W * 0.012))
    save("gd-puddle-a", im.filter(ImageFilter.GaussianBlur(0.8)))

    # 6) 积雪堆
    im, d = new_canvas()
    soft_shadow(im, W * 0.52, W * 0.82, W * 0.3, W * 0.08, 70)
    d = ImageDraw.Draw(im)
    d.ellipse([W * 0.2, W * 0.64, W * 0.8, W * 0.86], fill=(226, 238, 248, 235))
    d.ellipse([W * 0.3, W * 0.6, W * 0.68, W * 0.78], fill=(240, 248, 255, 240))
    d.ellipse([W * 0.38, W * 0.62, W * 0.58, W * 0.72], fill=(255, 255, 255, 225))
    d.arc([W * 0.24, W * 0.68, W * 0.76, W * 0.88], start=10, end=170, fill=(150, 178, 206, 160), width=int(W * 0.018))
    save("gd-snow-pile", im)

    # 7) 冰棱碎晶
    im, d = new_canvas()
    soft_shadow(im, W * 0.5, W * 0.84, W * 0.26, W * 0.06, 70)
    d = ImageDraw.Draw(im)
    for bx, bw, bh in [(0.36, 0.12, 0.3), (0.5, 0.16, 0.44), (0.64, 0.1, 0.26)]:
        x = W * bx
        y = W * 0.84
        d.polygon([(x - W * bw * 0.5, y), (x, y - W * bh), (x + W * bw * 0.5, y)], fill=(176, 226, 248, 235))
        d.line([x, y - W * bh, x, y], fill=(236, 250, 255, 220), width=int(W * 0.02))
        d.line([x - W * bw * 0.5, y, x, y - W * bh], fill=(240, 252, 255, 170), width=int(W * 0.014))
    save("gd-ice-shard", im)

    # 8) 矿渣堆（暗块 + 余烬）
    im, d = new_canvas()
    soft_shadow(im, W * 0.5, W * 0.83, W * 0.28, W * 0.08, 90)
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(331)
    for _ in range(10):
        cx = W * rng.uniform(0.28, 0.72)
        cy = W * rng.uniform(0.66, 0.84)
        rx = W * rng.uniform(0.05, 0.11)
        ry = rx * rng.uniform(0.5, 0.75)
        d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(58, 48, 44, 235))
    for _ in range(5):
        cx = W * rng.uniform(0.3, 0.7)
        cy = W * rng.uniform(0.68, 0.84)
        r = W * rng.uniform(0.012, 0.024)
        d.ellipse([cx - r, cy - r * 0.7, cx + r, cy + r * 0.7], fill=(255, 152, 56, 230))
    save("gd-slag-pile", im)

    # 9) 煤堆
    im, d = new_canvas()
    soft_shadow(im, W * 0.5, W * 0.83, W * 0.26, W * 0.08, 80)
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(337)
    for _ in range(9):
        cx = W * rng.uniform(0.3, 0.7)
        cy = W * rng.uniform(0.68, 0.84)
        r = W * rng.uniform(0.045, 0.085)
        d.ellipse([cx - r, cy - r * 0.62, cx + r, cy + r * 0.62], fill=(34, 32, 36, 238))
        d.arc([cx - r * 0.8, cy - r * 0.5, cx + r * 0.4, cy + r * 0.2], start=190, end=290, fill=(108, 104, 112, 170), width=int(W * 0.012))
    save("gd-coal-a", im)

    # 10) 焦痕
    im, d = new_canvas()
    sh = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    rng = np.random.default_rng(347)
    for _ in range(14):
        cx = W * rng.uniform(0.3, 0.7)
        cy = W * rng.uniform(0.58, 0.84)
        rx = W * rng.uniform(0.1, 0.22)
        ry = rx * 0.5
        sd.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(20, 17, 16, 70))
    sh = sh.filter(ImageFilter.GaussianBlur(W * 0.04))
    save("gd-soot-patch", sh)

    # 11) 蘑菇丛
    im, d = new_canvas()
    soft_shadow(im, W * 0.5, W * 0.84, W * 0.2, W * 0.05, 60)
    d = ImageDraw.Draw(im)
    for cx, cy, r, col in [(0.44, 0.74, 0.085, (176, 66, 52)), (0.58, 0.79, 0.065, (196, 96, 64)), (0.34, 0.8, 0.055, (206, 172, 128))]:
        d.rectangle([W * (cx - r * 0.28), W * cy, W * (cx + r * 0.28), W * (cy + r * 1.15)], fill=(226, 208, 178, 240))
        d.ellipse([W * (cx - r), W * (cy - r * 0.65), W * (cx + r), W * (cy + r * 0.45)], fill=(*col, 245))
        d.ellipse([W * (cx - r * 0.5), W * (cy - r * 0.5), W * (cx - r * 0.15), W * (cy - r * 0.15)], fill=(246, 232, 206, 210))
    save("gd-mushroom-a", im)

    # 12) 落叶堆
    im, d = new_canvas()
    rng = np.random.default_rng(353)
    leaves = [(206, 132, 54), (168, 98, 44), (126, 128, 58), (190, 86, 50)]
    for _ in range(9):
        cx = W * rng.uniform(0.26, 0.74)
        cy = W * rng.uniform(0.64, 0.84)
        rx = W * rng.uniform(0.035, 0.065)
        ry = rx * rng.uniform(0.4, 0.6)
        col = leaves[int(rng.integers(0, len(leaves)))]
        d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(*col, int(rng.uniform(185, 235))))
        d.line([cx - rx * 0.7, cy, cx + rx * 0.7, cy], fill=(70, 48, 30, 130), width=int(W * 0.008))
    save("gd-leaves-a", im)

    # 13) 车辙
    im, d = new_canvas()
    for off in (-W * 0.075, W * 0.075):
        pts = []
        for k in range(17):
            t = k / 16.0
            x = W * (0.14 + t * 0.72)
            y = W * 0.74 + math.sin(t * math.pi * 2.0 + off * 0.02) * W * 0.035 + off
            pts.append((x, y))
        d.line(pts, fill=(92, 68, 48, 150), width=int(W * 0.028))
        d.line(pts, fill=(58, 42, 30, 110), width=int(W * 0.01))
    save("gd-wheel-rut-a", im.filter(ImageFilter.GaussianBlur(0.7)))

    # 14) 锁链
    im, d = new_canvas()
    for k in range(5):
        t = k / 4.0
        cx = W * (0.24 + t * 0.52)
        cy = W * 0.8 - math.sin(t * math.pi) * W * 0.08
        rx, ry = W * (0.065 if k % 2 == 0 else 0.045), W * (0.04 if k % 2 == 0 else 0.028)
        d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], outline=(86, 82, 86, 225), width=int(W * 0.022))
        d.arc([cx - rx, cy - ry, cx + rx, cy + ry], start=190, end=290, fill=(146, 140, 140, 190), width=int(W * 0.012))
    save("gd-chain-a", im)

    # 15) 碎石堆
    im, d = new_canvas()
    soft_shadow(im, W * 0.5, W * 0.83, W * 0.25, W * 0.07, 70)
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(359)
    for _ in range(7):
        cx = W * rng.uniform(0.28, 0.72)
        cy = W * rng.uniform(0.68, 0.84)
        rx = W * rng.uniform(0.04, 0.085)
        ry = rx * rng.uniform(0.45, 0.65)
        d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(116, 112, 112, 225))
        d.arc([cx - rx, cy - ry, cx + rx, cy + ry], start=195, end=300, fill=(168, 162, 158, 170), width=int(W * 0.012))
    save("gd-pebble-a", im)

    # 16) 紫白小花
    im, d = new_canvas()
    rng = np.random.default_rng(367)
    for _ in range(5):
        cx = W * rng.uniform(0.28, 0.72)
        cy = W * rng.uniform(0.66, 0.84)
        col = (196, 168, 224) if rng.random() < 0.5 else (238, 232, 208)
        for k in range(4):
            ang = k * math.pi / 2 + rng.uniform(-0.3, 0.3)
            px = cx + math.cos(ang) * W * 0.022
            py = cy + math.sin(ang) * W * 0.014
            d.ellipse([px - W * 0.022, py - W * 0.014, px + W * 0.022, py + W * 0.014], fill=(*col, 228))
        d.ellipse([cx - W * 0.012, cy - W * 0.008, cx + W * 0.012, cy + W * 0.008], fill=(236, 202, 96, 240))
    save("gd-flower-b", im)

    for key, im in decals.items():
        path = OUT_DIR / f"{key}.webp"
        im.save(path, "WEBP", quality=88, method=6)
        print(f"{path.name}: {path.stat().st_size / 1024:.1f} KB")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    mats = build_materials()
    for key, im in mats.items():
        path = OUT_DIR / f"{key}.webp"
        im.save(path, "WEBP", quality=84, method=6)
        print(f"{path.name}: {path.stat().st_size / 1024:.1f} KB")
    bp_path = OUT_DIR / "bridge-plank.webp"
    build_bridge_plank().save(bp_path, "WEBP", quality=90, method=6)
    rune = build_rune_mandala()
    rpath = OUT_DIR / "rune-mandala.webp"
    rune.save(rpath, "WEBP", quality=90, method=6)
    print(f"{rpath.name}: {rpath.stat().st_size / 1024:.1f} KB")
    macro_path = OUT_DIR / "mat-macro-overlay.webp"
    build_macro_overlay().save(macro_path, "WEBP", quality=72, method=6)
    print(f"{macro_path.name}: {macro_path.stat().st_size / 1024:.1f} KB")
    for key, im in build_terrain_fx_textures().items():
        path = OUT_DIR / f"{key}.webp"
        im.save(path, "WEBP", quality=88, method=6)
        print(f"{path.name}: {path.stat().st_size / 1024:.1f} KB")
    build_ground_decals()
    print("ground decals done")
    build_procedural_decals()
    print("procedural decals done")


if __name__ == "__main__":
    main()
