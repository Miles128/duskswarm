"""渲染 3 种新建筑墙构件变体：扶壁柱墙、铁栅窗墙、残破墙垛（同样实心防碰撞视觉）。"""

from __future__ import annotations

import json
import pathlib
import sys

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "tools" / "art"))

import render_env  # noqa: E402

SRC = REPO_ROOT / "assets_src"


def main() -> None:
    render_env.RAW_DIR = SRC / "_env_arch"
    render_env.RAW_DIR.mkdir(parents=True, exist_ok=True)
    meta = [
        render_env.render_wall("buttress", "wall_pillar.gltf.glb", None, wall_h=2.4),
        render_env.render_wall(
            "gate", "wall_archedwindow_gated.gltf.glb", None, wall_h=2.4
        ),
        render_env.render_wall("broken", "wall_broken.gltf.glb", None, wall_h=2.4),
    ]
    (render_env.RAW_DIR / "arch_meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"rendered {len(meta)} arch wall variants", flush=True)


if __name__ == "__main__":
    main()
