#!/usr/bin/env python3
"""立牌组装公共后期：在最终 128×144（或胸像原尺寸）单元上叠加细深色外描边，提升与地面分离度。"""

from __future__ import annotations

from PIL import Image, ImageFilter, ImageOps


def add_outline(
    im: Image.Image,
    radius: int = 1,
    color: tuple[int, int, int] = (22, 19, 28),
    strength: float = 0.88,
) -> Image.Image:
    rgba = im.convert("RGBA")
    pad = radius + 2
    padded = ImageOps.expand(rgba, border=pad, fill=(0, 0, 0, 0))
    a = padded.getchannel("A")
    dil = a.filter(ImageFilter.MaxFilter(radius * 2 + 1)).filter(ImageFilter.GaussianBlur(0.55))
    lay = Image.new("RGBA", padded.size, (color[0], color[1], color[2], 0))
    lay.putalpha(dil.point(lambda v: int(v * strength)))
    out = Image.alpha_composite(lay, padded)
    return out.crop((pad, pad, pad + rgba.width, pad + rgba.height))
