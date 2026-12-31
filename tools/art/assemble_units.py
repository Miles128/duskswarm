#!/usr/bin/env python3
"""把 Blender 渲染的 256×288 序列帧拼成 1024×288（8×2）WebP，并做边缘溢出检测。"""

from __future__ import annotations

import pathlib
from PIL import Image, ImageDraw, ImageOps
import sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from sprite_post import add_outline  # noqa: E402

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
FRAMES_ROOT = REPO_ROOT / "assets_src/_frames"
SPRITE_OUT = REPO_ROOT / "src/assets/sprites/v2"
PREVIEW_OUT = REPO_ROOT / "assets_src/_preview"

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


def cell_alpha_box(im: Image.Image) -> tuple[int, int, int, int] | None:
    alpha = im.getchannel("A")
    return alpha.point(lambda a: 255 if a > 12 else 0).getbbox()


def main() -> None:
    SPRITE_OUT.mkdir(parents=True, exist_ok=True)
    PREVIEW_OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    sheet_rows = (len(KEYS) + 5) // 6
    sheet = Image.new("RGBA", (6 * 220, sheet_rows * 180), (20, 22, 32, 255))
    draw = ImageDraw.Draw(sheet)

    for idx, key in enumerate(KEYS):
        folder = FRAMES_ROOT / key
        canvas = Image.new("RGBA", (1024, 288), (0, 0, 0, 0))
        cells: list[Image.Image] = []
        for i in range(16):
            src = ImageOps.mirror(Image.open(folder / f"f{i:02d}.png").convert("RGBA"))
            cells.append(src.resize((128, 144), Image.Resampling.LANCZOS))

        # 汇总 16 帧相对脚底锚点 (64, 124) 的联合包围盒，统一等比缩到安全边距内
        ux0, uy0, ux1, uy1 = 999, 999, -1, -1
        for c in cells:
            b = cell_alpha_box(c)
            if b:
                ux0, uy0 = min(ux0, b[0]), min(uy0, b[1])
                ux1, uy1 = max(ux1, b[2]), max(uy1, b[3])
        ax, ay = 64.0, 124.0
        k = 1.0
        if ux0 < 999:
            k = min(
                1.0,
                (ax - 6.0) / max(1.0, ax - ux0),
                (122.0 - ax) / max(1.0, ux1 - ax),
                (ay - 4.0) / max(1.0, ay - uy0),
                (140.0 - ay) / max(1.0, uy1 - ay),
            )
        inv = 1.0 / k
        coeffs = (inv, 0.0, ax - ax * inv, 0.0, inv, ay - ay * inv)
        max_w = max_h = 0
        overflow_warn = 0
        for i, cell in enumerate(cells):
            if k < 0.999:
                cell = cell.transform((128, 144), Image.AFFINE, coeffs, Image.Resampling.BICUBIC, fillcolor=(0, 0, 0, 0))
            box = cell_alpha_box(cell)
            if box:
                w, h = box[2] - box[0], box[3] - box[1]
                max_w = max(max_w, w)
                max_h = max(max_h, h)
                if box[0] <= 0 or box[1] <= 0 or box[2] >= 128 or box[3] >= 143:
                    overflow_warn += 1
            cell = add_outline(cell, 1)
            col, row = i % 8, i // 8
            canvas.paste(cell, (col * 128, row * 144))
        print(f"  {key} fit_k={k:.3f}", end="")

        out_path = SPRITE_OUT / f"{key}.webp"
        canvas.save(out_path, "WEBP", quality=88, method=6)
        size_kb = out_path.stat().st_size / 1024
        total += out_path.stat().st_size
        print(f"{key}.webp: {size_kb:.1f} KB max_cell={max_w}x{max_h} border_touch={overflow_warn}")

        # 对照小样：每个单位取帧 0（idle）与帧 8（run），按游戏内 2 倍放大画在菱形砖上
        for k, fr in enumerate((0, 8)):
            col_i, row_i = fr % 8, fr // 8
            cell = canvas.crop((col_i * 128, row_i * 144, col_i * 128 + 128, row_i * 144 + 144))
            disp = 1.1  # 相对于游戏显示尺寸（scale 0.52 -> 64px框）放大 2 倍预览
            big = cell.resize((int(128 * disp), int(144 * disp)), Image.Resampling.LANCZOS)
            col = idx % 6
            row = idx // 6
            cx = col * 220 + 55 + k * 110
            cy = row * 180 + 126
            draw.polygon([(cx - 48, cy), (cx, cy - 24), (cx + 48, cy), (cx, cy + 24)], fill=(44, 48, 66), outline=(72, 80, 110))
            draw.ellipse([cx - 13, cy - 5, cx + 13, cy + 5], fill=(10, 11, 16))
            foot_y = 124 * disp
            paste_x = int(round(cx - big.width / 2))
            paste_y = int(round(cy - foot_y))
            sheet.alpha_composite(big, (paste_x, paste_y))
            draw.text((cx - 40, cy + 26), f"{key.replace('hero-', '').replace('enemy-', '')} {'run' if k else 'idle'}", fill=(230, 218, 180))

    sheet.save(PREVIEW_OUT / "units_full_preview.png")
    print(f"units total webp: {total/1024:.1f} KB")


if __name__ == "__main__":
    main()
