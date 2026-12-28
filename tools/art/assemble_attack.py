#!/usr/bin/env python3
"""把攻击原帧拼成 1024×144 单行 8 帧 WebP，并拼装扶壁柱墙/铁栅窗/残破墙构件贴图。"""

from __future__ import annotations

import json
import pathlib
import sys
from PIL import Image, ImageOps

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "tools" / "art"))

from assemble_variants import fit_factor, front_fit_keys, scale_around_anchor, alpha_box  # noqa: E402
from assemble_env import affine_from_3pts, tint_and_darken  # noqa: E402
from sprite_post import add_outline  # noqa: E402

SRC = REPO_ROOT / "assets_src"
OUT = REPO_ROOT / "src/assets/sprites/v2"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    front_k = front_fit_keys()
    total = 0
    for key in [
        "hero-warrior",
        "hero-paladin",
        "hero-mage",
        "hero-priest",
        "hero-hunter",
        "hero-rogue",
    ]:
        cells = []
        for i in range(8):
            src = ImageOps.mirror(
                Image.open(SRC / f"_frames_attack/{key}/f{i:02d}.png").convert("RGBA")
            )
            cells.append(src.resize((128, 144), Image.Resampling.LANCZOS))
        # 挥剑动作幅度大时比站立再略收一点保证不裁边；与正面 fit_k 取较小值
        k = min(front_k[key], fit_factor(cells))
        canvas = Image.new("RGBA", (1024, 144), (0, 0, 0, 0))
        touches = 0
        for i, c in enumerate(cells):
            c = add_outline(scale_around_anchor(c, k), 1)
            b = alpha_box(c)
            if b and (b[0] <= 0 or b[1] <= 0 or b[2] >= 128 or b[3] >= 143):
                touches += 1
            canvas.paste(c, (i * 128, 0))
        path = OUT / f"{key}-attack.webp"
        canvas.save(path, "WEBP", quality=88, method=6)
        total += path.stat().st_size
        print(f"{path.name}: {path.stat().st_size/1024:.1f} KB k={k:.3f} touch={touches}")

    # 新墙构件贴图：与 prop-wall 完全一致的 3 点地面仿射与显示尺寸 (160×144)
    meta = json.loads(
        (SRC / "_env_arch/arch_meta.json").read_text(encoding="utf-8")
    )
    for m in meta:
        im = Image.open(SRC / "_env_arch" / m["raw"]).convert("RGBA")
        mir = ImageOps.mirror(im)
        mw = mir.size[0]
        src = [
            (mw - m["p00"][0], m["p00"][1]),
            (mw - m["px4"][0], m["px4"][1]),
            (mw - m["py4"][0], m["py4"][1]),
        ]
        dst = [tuple(m["dst_p00"]), tuple(m["dst_px4"]), tuple(m["dst_py4"])]
        coeffs = affine_from_3pts(src, dst)
        warped = mir.transform(
            tuple(m["out_size"]), Image.AFFINE, coeffs, Image.Resampling.BICUBIC
        )
        warped = tint_and_darken(warped, (0.88, 0.91, 1.0))
        out = OUT / f"{m['key']}.webp"
        warped.save(out, "WEBP", quality=88, method=6)
        total += out.stat().st_size
        print(f"{out.name}: {out.stat().st_size/1024:.1f} KB")
    print(f"attack+arch total added: {total/1024:.1f} KB")


if __name__ == "__main__":
    main()
