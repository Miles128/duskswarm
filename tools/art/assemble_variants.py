#!/usr/bin/env python3
"""把背面帧拼成 1024×288 WebP，把死亡帧拼成 1024×144（8 帧单行）WebP，并严格对齐正面缩放与锚点。"""

from __future__ import annotations

import pathlib
from PIL import Image, ImageOps
import sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from sprite_post import add_outline  # noqa: E402

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = REPO_ROOT / "assets_src"
OUT = REPO_ROOT / "src/assets/sprites/v2"

KEYS = [
    "hero-warrior",
    "hero-paladin",
    "hero-mage",
    "hero-priest",
    "hero-hunter",
    "hero-rogue",
    "enemy-slime",
    "enemy-runner",
    "enemy-brute",
    "enemy-spitter",
    "enemy-charger",
    "enemy-bulwark",
    "enemy-bomber",
    "enemy-weaver",
    "enemy-frostcaster",
    "enemy-medic",
    "enemy-necro",
    "enemy-nightwing",
    "enemy-gargoyle",
    "enemy-hurler",
    "enemy-butcher",
    "enemy-archer",
    "hero-shaman",
    "hero-demon-hunter",
    "hero-monk",
    "boss-warden",
    "boss-magma-lord",
    "boss-frost-lich",
]

ANCHOR_X, ANCHOR_Y = 64.0, 124.0


def alpha_box(im: Image.Image):
    return im.getchannel("A").point(lambda a: 255 if a > 12 else 0).getbbox()


def union_box(cells: list[Image.Image]) -> tuple[int, int, int, int]:
    ux0, uy0, ux1, uy1 = 999, 999, -1, -1
    for c in cells:
        b = alpha_box(c)
        if b:
            ux0, uy0 = min(ux0, b[0]), min(uy0, b[1])
            ux1, uy1 = max(ux1, b[2]), max(uy1, b[3])
    return ux0, uy0, ux1, uy1


def fit_factor(cells: list[Image.Image]) -> float:
    ux0, uy0, ux1, uy1 = union_box(cells)
    if ux0 >= 999:
        return 1.0
    ax, ay = ANCHOR_X, ANCHOR_Y
    return min(
        1.0,
        (ax - 6.0) / max(1.0, ax - ux0),
        (122.0 - ax) / max(1.0, ux1 - ax),
        (ay - 4.0) / max(1.0, ay - uy0),
        (140.0 - ay) / max(1.0, uy1 - ay),
    )


def scale_around_anchor(im: Image.Image, k: float) -> Image.Image:
    if k >= 0.999:
        return im
    inv = 1.0 / k
    coeffs = (inv, 0.0, ANCHOR_X - ANCHOR_X * inv, 0.0, inv, ANCHOR_Y - ANCHOR_Y * inv)
    return im.transform((128, 144), Image.AFFINE, coeffs, Image.Resampling.BICUBIC, fillcolor=(0, 0, 0, 0))


def front_fit_keys() -> dict[str, float]:
    result: dict[str, float] = {}
    for key in KEYS:
        cells = []
        for i in range(16):
            src = ImageOps.mirror(Image.open(SRC / f"_frames/{key}/f{i:02d}.png").convert("RGBA"))
            cells.append(src.resize((128, 144), Image.Resampling.LANCZOS))
        result[key] = fit_factor(cells)
    return result


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    front_k = front_fit_keys()
    total = 0

    # 1) 背面立牌 1024×288
    for key in KEYS:
        cells = []
        for i in range(16):
            src = ImageOps.mirror(Image.open(SRC / f"_frames_back/{key}/f{i:02d}.png").convert("RGBA"))
            cells.append(src.resize((128, 144), Image.Resampling.LANCZOS))
        # 背面整套保持自身一致的收边系数，同时与正面 fit_k 接近，避免前后切换尺寸跳变
        k = min(front_k[key], fit_factor(cells))
        canvas = Image.new("RGBA", (1024, 288), (0, 0, 0, 0))
        touches = 0
        for i, c in enumerate(cells):
            c = add_outline(scale_around_anchor(c, k), 1)
            b = alpha_box(c)
            if b and (b[0] <= 0 or b[1] <= 0 or b[2] >= 128 or b[3] >= 143):
                touches += 1
            canvas.paste(c, ((i % 8) * 128, (i // 8) * 144))
        path = OUT / f"{key}-back.webp"
        canvas.save(path, "WEBP", quality=88, method=6)
        total += path.stat().st_size
        print(f"{key}-back.webp: {path.stat().st_size/1024:.1f} KB k={k:.3f} (front {front_k[key]:.3f}) touch={touches}")

    # 2) 死亡序列 1024×144（8 帧横向）
    for key in KEYS:
        canvas = Image.new("RGBA", (1024, 144), (0, 0, 0, 0))
        touches = 0
        if key in ("enemy-runner", "enemy-nightwing"):
            base_src = ImageOps.mirror(Image.open(SRC / f"_frames/{key}/f00.png").convert("RGBA"))
            base_cell = base_src.resize((128, 144), Image.Resampling.LANCZOS)
            base_cell = scale_around_anchor(base_cell, front_k[key] * 0.76)
            angles = [0, -14, -30, -46, -60, -70, -74, -74]
            cells = [
                base_cell.rotate(a, resample=Image.Resampling.BICUBIC, expand=False, center=(int(ANCHOR_X), int(ANCHOR_Y)))
                for a in angles
            ]
        else:
            k = min(front_k[key], fit_factor(cells))
            cells = []
            for i in range(8):
                src = ImageOps.mirror(Image.open(SRC / f"_frames_death/{key}/f{i:02d}.png").convert("RGBA"))
                c = scale_around_anchor(src.resize((128, 144), Image.Resampling.LANCZOS), k)
                cells.append(c)
            # 倒地尸体在宽度上若超出安全边距，再对所有帧统一追加同一个缩放，不改变锚点
            extra = fit_factor(cells)
            if extra < 0.999:
                cells = [scale_around_anchor(c, extra) for c in cells]
        extra_runner = fit_factor(cells)
        if key in ("enemy-runner", "enemy-nightwing") and extra_runner < 0.999:
            cells = [scale_around_anchor(c, extra_runner) for c in cells]
        for i, c in enumerate(cells):
            c = add_outline(c, 1)
            b = alpha_box(c)
            if b and (b[0] <= 0 or b[1] <= 0 or b[2] >= 128 or b[3] >= 143):
                touches += 1
            canvas.paste(c, (i * 128, 0))
        path = OUT / f"{key}-death.webp"
        canvas.save(path, "WEBP", quality=88, method=6)
        total += path.stat().st_size
        print(f"{key}-death.webp: {path.stat().st_size/1024:.1f} KB touch={touches}")

    print(f"variants total: {total/1024:.1f} KB")


if __name__ == "__main__":
    main()
