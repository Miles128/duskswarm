#!/usr/bin/env python3
"""把 render_env.py 的原始渲染图精确仿射成游戏 2:1 菱形贴图，输出 WebP。"""

from __future__ import annotations

import json
import pathlib
from PIL import Image, ImageOps

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
RAW_DIR = REPO_ROOT / "assets_src/_env_raw"
SPRITE_OUT = REPO_ROOT / "src/assets/sprites/v2"


def affine_from_3pts(src: list[tuple[float, float]], dst: list[tuple[float, float]]) -> tuple[float, ...]:
    """求 PIL transform 需要的逆映射系数（把输出坐标映射回输入图像坐标）。"""
    (x1, y1), (x2, y2), (x3, y3) = dst  # 目标三点
    (u1, v1), (u2, v2), (u3, v3) = src  # 对应源三点
    det = x1 * (y2 - y3) - y1 * (x2 - x3) + (x2 * y3 - x3 * y2)
    # 目标 -> 源的二维仿射矩阵 T = [[a,b,c],[d,e,f]]
    def solve_row(r1: float, r2: float, r3: float) -> tuple[float, float, float]:
        # 解 a*x + b*y + c = r 的三元方程（Cramer）
        da = r1 * (y2 - y3) - y1 * (r2 - r3) + (r2 * y3 - r3 * y2)
        db = x1 * (r2 - r3) - r1 * (x2 - x3) + (x2 * r3 - x3 * r2)
        dc = x1 * (y2 * r3 - y3 * r2) - y1 * (x2 * r3 - x3 * r2) + r1 * (x2 * y3 - x3 * y2)
        return da / det, db / det, dc / det

    a, b, c = solve_row(u1, u2, u3)
    d, e, f = solve_row(v1, v2, v3)
    return (a, b, c, d, e, f)


def floor_diamond(im: Image.Image) -> Image.Image:
    # 源正方形四角（顶视正交相机：左上是世界 (-2,+2)，右上是 (+2,+2)，左下是 (-2,-2)）
    w, h = im.size
    src = [(0.0, 0.0), (w, 0.0), (0.0, h)]
    # 游戏精确 80×40 菱形顶点（左、下、上）
    dst = [(0.0, 20.0), (40.0, 40.0), (40.0, 0.0)]
    coeffs = affine_from_3pts(src, dst)
    return im.transform((80, 40), Image.AFFINE, coeffs, Image.Resampling.BICUBIC)


def tint_and_darken(im: Image.Image, factors: tuple[float, float, float], alpha: bool = True) -> Image.Image:
    mode = "RGBA" if alpha else "RGB"
    im = im.convert(mode)
    r, g, b = factors
    ch = im.split()
    lut_r = [min(255, int(i * r)) for i in range(256)]
    lut_g = [min(255, int(i * g)) for i in range(256)]
    lut_b = [min(255, int(i * b)) for i in range(256)]
    bands = (ch[0].point(lut_r), ch[1].point(lut_g), ch[2].point(lut_b))
    out = Image.merge(mode, bands + ((ch[3],) if alpha else ()))
    return out


def main() -> None:
    SPRITE_OUT.mkdir(parents=True, exist_ok=True)
    meta = json.loads((RAW_DIR / "meta.json").read_text(encoding="utf-8"))
    total = 0
    for m in meta:
        im = Image.open(RAW_DIR / m["raw"]).convert("RGBA")
        if m["kind"] == "tile":
            tile = floor_diamond(im)
            # 冷灰蓝石板基调，贴合暗黑地牢并托亮角色
            tile = tint_and_darken(tile, (0.74, 0.78, 0.92))
            out_path = SPRITE_OUT / ("tile-floor.webp" if m["raw"].endswith("_0_raw.png") else f"tile-floor-v{m['raw'].split('_')[-2]}.webp")
            tile.save(out_path, "WEBP", quality=88, method=6)
        else:
            mir = ImageOps.mirror(im)
            mw = mir.size[0]
            src = [(mw - m["p00"][0], m["p00"][1]), (mw - m["px4"][0], m["px4"][1]), (mw - m["py4"][0], m["py4"][1])]
            dst = [tuple(m["dst_p00"]), tuple(m["dst_px4"]), tuple(m["dst_py4"])]
            coeffs = affine_from_3pts(src, dst)
            warped = mir.transform(tuple(m["out_size"]), Image.AFFINE, coeffs, Image.Resampling.BICUBIC)
            # 场景材质偏暖，略压亮度避免抢走角色与技能光效的风头
            factors = (0.95, 0.92, 0.88) if m["key"] == "prop-wall-2" else (0.88, 0.91, 1.0)
            warped = tint_and_darken(warped, factors)
            key = m["key"]
            out_path = SPRITE_OUT / f"{key}.webp"
            warped.save(out_path, "WEBP", quality=88, method=6)
        kb = out_path.stat().st_size / 1024
        total += out_path.stat().st_size
        print(f"{out_path.name}: {kb:.1f} KB")
    print(f"env total: {total/1024:.1f} KB")


if __name__ == "__main__":
    main()
