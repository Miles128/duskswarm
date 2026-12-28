#!/usr/bin/env python3
"""生成 VFX 贴图：Kenney 粒子/刀光/焦痕/法阵 WebP，以及 Explosion00 彩色与可染色两种序列帧表。"""

from __future__ import annotations

import pathlib
from PIL import Image, ImageOps

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
KP = REPO_ROOT / "assets_src/kenney_particle/addons/kenney_particle_pack"
FB_SRC = REPO_ROOT / "assets_src/flipbooks/Explosion00_5x5.png"
OUT = REPO_ROOT / "src/assets/vfx"


def save_webp(im: Image.Image, name: str, size: tuple[int, int] | None = None, quality: int = 88) -> None:
    if size:
        im = im.resize(size, Image.Resampling.LANCZOS)
    path = OUT / name
    im.save(path, "WEBP", quality=quality, method=6)
    print(f"{name}: {path.stat().st_size/1024:.1f} KB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    single = {
        "fx-vfx-glow.webp": ("light_01.png", (128, 128)),
        "fx-vfx-flame.webp": ("flame_01.png", (128, 128)),
        "fx-vfx-spark.webp": ("spark_04.png", (128, 128)),
        "fx-vfx-shard.webp": ("spark_01.png", (128, 128)),
        "fx-vfx-smoke.webp": ("smoke_05.png", (128, 128)),
        "fx-vfx-star.webp": ("magic_03.png", (128, 128)),
        "fx-vfx-slash.webp": ("slash_01.png", (256, 256)),
        "fx-vfx-twirl.webp": ("twirl_01.png", (256, 256)),
        "fx-vfx-scorch.webp": ("scorch_01.png", (128, 128)),
    }
    for out_name, (src_name, size) in single.items():
        im = Image.open(KP / src_name).convert("RGBA")
        save_webp(im, out_name, size)

    # Unity Explosion00_5x5：1024×1024，5×5 网格，重排为 4×3 共 12 帧（192×192）
    sheet = Image.open(FB_SRC).convert("RGBA")
    sw, sh = sheet.size
    cols, rows = 5, 5
    pick = [0, 2, 4, 6, 8, 10, 12, 14, 16, 19, 22, 24]
    cw, ch = 192, 192
    color_sheet = Image.new("RGBA", (cols_out := 4 * cw, 3 * ch), (0, 0, 0, 0))
    white_sheet = Image.new("RGBA", (4 * cw, 3 * ch), (0, 0, 0, 0))
    for out_i, src_i in enumerate(pick):
        r, c = divmod(src_i, cols)
        x0 = int(round(c * sw / cols))
        x1 = int(round((c + 1) * sw / cols))
        y0 = int(round(r * sh / rows))
        y1 = int(round((r + 1) * sh / rows))
        frame = sheet.crop((x0, y0, x1, y1)).resize((cw, ch), Image.Resampling.LANCZOS)
        ox, oy = (out_i % 4) * cw, (out_i // 4) * ch
        color_sheet.paste(frame, (ox, oy))
        # 可染色白剪影：保留原始 alpha，把亮度信息融入 alpha 并用纯白填充 -> 配合 setTint 与 ADD 任意染色
        lum = ImageOps.grayscale(frame)
        a = frame.getchannel("A")
        # alpha' = alpha * (0.35 + 0.65 * lum) 保留火焰体积亮暗层次
        lum_lut = [int(255 * (0.25 + 0.75 * (i / 255.0))) for i in range(256)]
        lum_scaled = lum.point(lum_lut)
        from PIL import ImageChops

        alpha2 = ImageChops.multiply(a, lum_scaled)
        white = Image.new("RGBA", (cw, ch), (255, 255, 255, 0))
        white.putalpha(alpha2)
        white_sheet.paste(white, (ox, oy))

    color_path = OUT / "explosion-sheet.webp"
    white_path = OUT / "burst-sheet.webp"
    color_sheet.save(color_path, "WEBP", quality=86, method=6)
    white_sheet.save(white_path, "WEBP", quality=86, method=6)
    print(f"explosion-sheet.webp: {color_path.stat().st_size/1024:.1f} KB")
    print(f"burst-sheet.webp: {white_path.stat().st_size/1024:.1f} KB")


if __name__ == "__main__":
    main()
