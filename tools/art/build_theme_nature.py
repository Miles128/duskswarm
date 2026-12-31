#!/usr/bin/env python3
"""主题植被换肤贴图（纯代码程序化衍生，无新增第三方素材）。

以已渲染的 v2 树木立牌 `prop-tree-{a,b,c}.webp` 为底，按主题做 HSV 调色与
程序化积雪/焦炭/苔尘覆盖，输出 `prop-tree-<theme>-{a,b,c}.webp`：
- dungeon：冷灰橄榄枯萎调（压饱和、轻微去绿）
- forge：焦炭暗褐 + 少量余烬暖斑
- frost：冷蓝灰针叶 + 顶部积雪覆盖与霜边

输出尺寸/透明通道/锚点与底图完全一致，运行时直接按 key 替换。
"""

from __future__ import annotations

import pathlib

import numpy as np
from PIL import Image, ImageFilter

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "src/assets/sprites/v2"
LETTERS = ("a", "b", "c")

EMBERS = ((196, 84, 34), (236, 126, 48))


def load_tree(letter: str) -> np.ndarray:
    return np.asarray(
        Image.open(OUT_DIR / f"prop-tree-{letter}.webp").convert("RGBA"),
        dtype=np.float64,
    )


def to_hsv(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    r, g, b = rgb[..., 0] / 255.0, rgb[..., 1] / 255.0, rgb[..., 2] / 255.0
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    diff = mx - mn
    h = np.zeros_like(mx)
    mask = diff > 1e-6
    rm = mask & (mx == r)
    gm = mask & (mx == g)
    bm = mask & (mx == b)
    h[rm] = ((g[rm] - b[rm]) / diff[rm]) % 6.0
    h[gm] = (b[gm] - r[gm]) / diff[gm] + 2.0
    h[bm] = (r[bm] - g[bm]) / diff[bm] + 4.0
    h = h / 6.0
    s = np.where(mx > 1e-6, diff / np.maximum(mx, 1e-6), 0.0)
    return h, s, mx


def from_hsv(h: np.ndarray, s: np.ndarray, v: np.ndarray) -> np.ndarray:
    h6 = (h % 1.0) * 6.0
    i = np.floor(h6).astype(np.int64) % 6
    f = h6 - np.floor(h6)
    p = v * (1.0 - s)
    q = v * (1.0 - f * s)
    t = v * (1.0 - (1.0 - f) * s)
    out = np.zeros(h.shape + (3,), dtype=np.float64)
    conds = [
        (i == 0, (v, t, p)),
        (i == 1, (q, v, p)),
        (i == 2, (p, v, t)),
        (i == 3, (p, q, v)),
        (i == 4, (t, p, v)),
        (i == 5, (v, p, q)),
    ]
    for cond, (rr, gg, bb) in conds:
        out[cond] = np.stack([rr[cond], gg[cond], bb[cond]], axis=-1)
    return np.clip(out * 255.0, 0, 255)


def smoothstep(a: float, b: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def make_variant(letter: str, theme: str) -> Image.Image:
    arr = load_tree(letter)
    h, s, v = to_hsv(arr[..., :3])
    hgt, wid = arr.shape[:2]
    ys = np.linspace(0.0, 1.0, hgt)[:, None] * np.ones((1, wid))
    xs = np.linspace(0.0, 1.0, wid)[None, :] * np.ones((hgt, 1))
    alpha = arr[..., 3] / 255.0
    # 程序化周期噪声（用于积雪/焦斑边缘抖动）
    n1 = np.sin(xs * 41.0 + ys * 23.0) * 0.5 + 0.5
    n2 = np.sin(xs * 13.0 - ys * 31.0 + 1.7) * 0.5 + 0.5
    noise = n1 * 0.55 + n2 * 0.45

    if theme == "dungeon":
        s = s * 0.58
        h = h + (0.2 - h) * 0.18  # 略偏干枯黄绿
        v = v * 0.86
        rgb = from_hsv(h, s, v)
        rgb = rgb * np.array([0.94, 0.97, 0.9])[None, None, :]
    elif theme == "forge":
        s = s * 0.42
        h = h + (0.055 - h) * 0.4
        v = v * 0.68
        rgb = from_hsv(h, s, v)
        rgb = rgb * np.array([1.02, 0.86, 0.76])[None, None, :]
        speck = (n1 * n2) > 0.62
        ember = (noise > 0.84) & speck & (ys > 0.5) & (alpha > 0.5)
        glow = smoothstep(0.84, 0.97, noise) * speck * (alpha > 0.5)
        for ch in range(3):
            rgb[..., ch] = np.where(
                ember, rgb[..., ch] * 0.72 + EMBERS[1][ch] * 0.28, rgb[..., ch]
            )
            rgb[..., ch] = np.clip(
                rgb[..., ch] + glow * np.array([22.0, 8.0, 2.0])[ch], 0, 255
            )
    else:  # frost
        s = s * 0.5
        h = h + (0.55 - h) * 0.35
        v = v * 0.92
        rgb = from_hsv(h, s, v)
        rgb = rgb * np.array([0.88, 0.97, 1.04])[None, None, :]
        # 顶部积雪：树冠上半部 + 噪声斑块，边缘柔和过渡到冷霜
        snow_line = 0.52 + (noise - 0.5) * 0.2
        snow = (1.0 - smoothstep(snow_line - 0.08, snow_line + 0.1, ys)) * (
            0.55 + 0.45 * noise
        )
        snow = np.clip(snow * (0.55 + 0.45 * alpha), 0, 1) * (alpha > 0.25)
        snow_rgb = np.array([232.0, 244.0, 254.0])
        for ch in range(3):
            rgb[..., ch] = rgb[..., ch] * (1 - snow * 0.72) + snow_rgb[ch] * snow * 0.72
        # 霜边：alpha 轮廓附近提亮（用模糊后的 alpha 做边缘检测）
        a_blur = np.asarray(
            Image.fromarray(np.uint8(arr[..., 3])).filter(ImageFilter.GaussianBlur(2)),
            dtype=np.float64,
        ) / 255.0
        rim = np.clip((alpha - a_blur) * 3.2, 0.0, 1.0) * alpha
        for ch in range(3):
            rgb[..., ch] = np.clip(rgb[..., ch] + rim * 34.0, 0, 255)

    out = np.zeros_like(arr)
    out[..., :3] = np.clip(rgb, 0, 255)
    out[..., 3] = arr[..., 3]
    return Image.fromarray(np.uint8(out))


def main() -> None:
    total = 0
    for theme in ("dungeon", "forge", "frost"):
        for letter in LETTERS:
            im = make_variant(letter, theme)
            path = OUT_DIR / f"prop-tree-{theme}-{letter}.webp"
            im.save(path, "WEBP", quality=88, method=6)
            size = path.stat().st_size
            total += size
            print(f"{path.name}: {size / 1024:.1f} KB")
    print(f"theme trees total: {total / 1024:.1f} KB")


if __name__ == "__main__":
    main()
