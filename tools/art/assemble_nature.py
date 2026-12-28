#!/usr/bin/env python3
"""把 render_nature.py 的原始渲染图精确仿射成游戏 2:1 菱形立牌并输出 WebP。"""

from __future__ import annotations

import json
import pathlib
import sys

from PIL import Image, ImageEnhance, ImageOps

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "tools" / "art"))

from assemble_env import affine_from_3pts, tint_and_darken  # noqa: E402

RAW_DIR = REPO_ROOT / "assets_src/_env_raw"
SPRITE_OUT = REPO_ROOT / "src/assets/sprites/v2"


def shift_cyan_to_green(im: Image.Image, hue_shift: int, sat_scale: float) -> Image.Image:
    """把 Kenney Nature 偏荧光青的草木/苔顶色相向自然草绿偏移。"""
    import numpy as np
    hsv = np.asarray(im.convert("HSV"), dtype=np.int32)
    h, s = hsv[..., 0], hsv[..., 1]
    mask = (h >= 92) & (h <= 138)
    hsv[..., 0] = np.where(mask, (h + hue_shift) % 256, h)
    hsv[..., 1] = np.clip(s * sat_scale, 0, 255).astype(np.uint8)
    merged = Image.merge(
        "HSV",
        (
            Image.fromarray(hsv[..., 0].astype(np.uint8)),
            Image.fromarray(hsv[..., 1].astype(np.uint8)),
            Image.fromarray(hsv[..., 2].astype(np.uint8)),
        ),
    ).convert("RGB")
    r, g, b, a = im.split()
    return Image.merge("RGBA", (*merged.split(), a))


def main() -> None:
    SPRITE_OUT.mkdir(parents=True, exist_ok=True)
    meta = json.loads((RAW_DIR / "nature_meta.json").read_text(encoding="utf-8"))
    for m in meta:
        im = Image.open(RAW_DIR / m["raw"]).convert("RGBA")
        mir = ImageOps.mirror(im)
        mw = mir.size[0]
        src = [
            (mw - m["p00"][0], m["p00"][1]),
            (mw - m["px4"][0], m["px4"][1]),
            (mw - m["py4"][0], m["py4"][1]),
        ]
        dst = [tuple(m["dst_p00"]), tuple(m["dst_px4"]), tuple(m["dst_py4"])]
        coeffs = affine_from_3pts(src, dst)
        warped = mir.transform(tuple(m["out_size"]), Image.AFFINE, coeffs, Image.Resampling.BICUBIC)
        if m["key"].startswith("prop-tree"):
            warped = shift_cyan_to_green(warped, hue_shift=-32, sat_scale=0.72)
            warped = tint_and_darken(warped, (0.9, 0.98, 0.86))
        else:
            warped = shift_cyan_to_green(warped, hue_shift=-34, sat_scale=0.7)
            warped = ImageEnhance.Color(warped).enhance(0.55)
            warped = tint_and_darken(warped, (0.92, 0.94, 0.9))
        out_path = SPRITE_OUT / f"{m['key']}.webp"
        warped.save(out_path, "WEBP", quality=88, method=6)
        print(f"{out_path.name}: {out_path.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
