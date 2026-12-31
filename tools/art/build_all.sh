#!/usr/bin/env bash
# 一键复现全部离线美术产物（不新增 npm 依赖；需要本机 blender、python3+PIL/fontTools+brotli、curl）
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PYTHON_BIN="${PYTHON_BIN:-python3}"
BLENDER_BIN="${BLENDER_BIN:-blender}"

"$PYTHON_BIN" tools/art/fetch_assets.py

"$BLENDER_BIN" -b --factory-startup -P tools/art/render_units.py
"$PYTHON_BIN" tools/art/assemble_units.py
"$PYTHON_BIN" tools/art/assemble_legacy_units.py

"$BLENDER_BIN" -b --factory-startup -P tools/art/render_variants.py
"$PYTHON_BIN" tools/art/assemble_variants.py

"$BLENDER_BIN" -b --factory-startup -P tools/art/render_portraits.py
"$PYTHON_BIN" tools/art/assemble_portraits_torch.py

"$BLENDER_BIN" -b --factory-startup -P tools/art/render_env.py
"$PYTHON_BIN" tools/art/assemble_env.py

"$BLENDER_BIN" -b --factory-startup -P tools/art/render_attack.py
"$BLENDER_BIN" -b --factory-startup -P tools/art/render_arch_walls.py
"$PYTHON_BIN" tools/art/assemble_attack.py
"$BLENDER_BIN" -b --factory-startup -P tools/art/render_nature.py
"$PYTHON_BIN" tools/art/assemble_nature.py

"$BLENDER_BIN" -b --factory-startup -P tools/art/render_ground_props.py
"$PYTHON_BIN" tools/art/build_ground_materials.py
"$PYTHON_BIN" tools/art/build_theme_nature.py

"$PYTHON_BIN" tools/art/build_terrain.py
"$PYTHON_BIN" tools/art/build_theme_tiles.py
"$PYTHON_BIN" tools/art/build_wilds_terrain.py
"$PYTHON_BIN" tools/art/build_ground_autotiles.py
"$PYTHON_BIN" tools/art/build_vfx.py
"$PYTHON_BIN" tools/art/build_bullets.py
"$PYTHON_BIN" tools/art/build_font.py

echo "全部离线美术产物已生成到 src/assets/sprites/v2/、src/assets/vfx/ 与 src/assets/fonts/cinzel-700.woff2"
