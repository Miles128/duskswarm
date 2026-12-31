#!/usr/bin/env python3
"""把 render_portraits.py 的原始渲染组装为 6 张职业胸像（192×192）与火把立牌（128×192）WebP。"""

from __future__ import annotations

import argparse
import pathlib
import sys
from PIL import Image, ImageOps

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "tools" / "art"))
from assemble_env import affine_from_3pts  # noqa: E402
from sprite_post import add_outline  # noqa: E402

SRC = REPO_ROOT / "assets_src"
OUT = REPO_ROOT / "src/assets/sprites/v2"

CLASS_IDS = ["warrior", "paladin", "mage", "priest", "hunter", "rogue", "shaman", "demon-hunter", "monk"]
SQUARE_CLASS_IDS = {"shaman", "demon-hunter", "monk"}


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", type=str, default="")
    args = parser.parse_args(argv)
    only = {s for s in args.only.split(",") if s}
    OUT.mkdir(parents=True, exist_ok=True)
    for cid in CLASS_IDS:
        if only and cid not in only:
            continue
        raw = ImageOps.mirror(
            Image.open(SRC / f"_preview/_portrait_hero-{cid}_raw.png").convert("RGBA")
        )
        if cid in SQUARE_CLASS_IDS:
            w, h = raw.size
            px = raw.load()
            fade_start = int(h * 0.80)
            for y in range(fade_start, h):
                k = max(0.0, 1.0 - (y - fade_start) / max(1, h - fade_start))
                for x in range(w):
                    r, g, b, a = px[x, y]
                    if a:
                        px[x, y] = (r, g, b, int(a * k))
            crop = raw.resize((192, 192), Image.Resampling.LANCZOS)
            out_im = add_outline(crop, radius=2, color=(22, 19, 28), strength=0.85)
            out = OUT / f"portrait-{cid}.webp"
            out_im.save(out, "WEBP", quality=90, method=6)
            print(f"{out.name}: {out_im.size} {out.stat().st_size/1024:.1f} KB")
            continue
        raw = add_outline(raw, radius=2, color=(22, 19, 28), strength=0.85)
        w, h = raw.size
        px = raw.load()
        fade_start = int(h * 0.78)
        for y in range(fade_start, h):
            k = max(0.0, 1.0 - (y - fade_start) / (h - fade_start))
            for x in range(w):
                r, g, b, a = px[x, y]
                if a:
                    px[x, y] = (r, g, b, int(a * k))
        # 整体下移 14px 让宽帽檐顶部留白更充分（底部透明区域自动裁剪补齐）
        shifted = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        shifted.paste(raw, (0, 14))
        raw = shifted
        out = OUT / f"portrait-{cid}.webp"
        raw.save(out, "WEBP", quality=90, method=6)
        print(f"{out.name}: {out.stat().st_size/1024:.1f} KB")
    if only:
        return

    parts = (SRC / "_env_raw/torch_meta.txt").read_text(encoding="utf-8").strip().split("|")
    src = [tuple(float(v) for v in p.split(",")) for p in parts]
    raw = Image.open(SRC / "_env_raw/prop_torch_raw.png").convert("RGBA")
    mir = ImageOps.mirror(raw)
    src_m = [(raw.size[0] - x, y) for (x, y) in src]
    dst = [(64.0, 184.0), (144.0, 224.0), (-16.0, 224.0)]
    coeffs = affine_from_3pts(src_m, dst)
    torch_im = mir.transform((128, 192), Image.AFFINE, coeffs, Image.Resampling.BICUBIC)
    out = OUT / "prop-torch.webp"
    torch_im.save(out, "WEBP", quality=90, method=6)
    bb = torch_im.getchannel("A").point(lambda a: 255 if a > 12 else 0).getbbox()
    print(f"{out.name}: {out.stat().st_size/1024:.1f} KB alpha_bbox={bb}")


if __name__ == "__main__":
    main()
