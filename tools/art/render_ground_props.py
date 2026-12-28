"""离线渲染地面低矮装饰件（KayKit Dungeon / Kenney Nature，均 CC0）。

渲染原始透明帧到 assets_src/_env_raw/，由 build_ground_materials.py 仿射成 2:1 贴图。
"""

from __future__ import annotations

import json
import math
import pathlib
import sys

import bpy
from mathutils import Vector

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "tools" / "art"))

from blender_common import (  # noqa: E402
    add_lighting,
    make_ortho_camera,
    project_px,
    reset_scene,
)

DUNGEON_GLB = (
    REPO_ROOT
    / "assets_src/kaykit_dungeon/addons/kaykit_dungeon_remastered/Assets/gltf"
)
NATURE_GLB = REPO_ROOT / "assets_src/kenney_nature/Models/GLTF format"
RAW_DIR = REPO_ROOT / "assets_src/_env_raw"

# key -> (来源目录, [(模型, ox, oy, rot_z, 目标水平跨度m, z倍率)], 目标4m屏幕半宽px, 输出宽, 输出高)
ITEMS: list[tuple[str, pathlib.Path, list[tuple[str, float, float, float, float, float]], float, int, int]] = [
    (
        "gd-rubble-a",
        DUNGEON_GLB,
        [("rubble_half.gltf.glb", 0.0, 0.0, 0.3, 3.2, 0.85)],
        38.0,
        112,
        88,
    ),
    (
        "gd-rubble-b",
        DUNGEON_GLB,
        [
            ("rubble_large.gltf.glb", 0.0, 0.0, 0.8, 3.4, 0.75),
            ("rubble_half.gltf.glb", 1.2, 0.8, 2.1, 2.0, 0.8),
        ],
        42.0,
        128,
        96,
    ),
    (
        "gd-candle-a",
        DUNGEON_GLB,
        [("candle_melted.gltf.glb", 0.0, 0.0, 0.0, 1.3, 1.1)],
        22.0,
        64,
        80,
    ),
    (
        "gd-candle-b",
        DUNGEON_GLB,
        [
            ("candle_triple.gltf.glb", 0.0, 0.0, 0.4, 2.2, 1.0),
        ],
        28.0,
        80,
        96,
    ),
    (
        "gd-tuft-a",
        NATURE_GLB,
        [("grass_leafs.glb", 0.0, 0.0, 0.0, 3.4, 0.95)],
        34.0,
        104,
        80,
    ),
    (
        "gd-tuft-b",
        NATURE_GLB,
        [
            ("grass_large.glb", -0.4, 0.0, 0.4, 3.0, 0.9),
            ("grass.glb", 1.1, 0.6, 1.7, 2.0, 0.95),
        ],
        36.0,
        112,
        88,
    ),
    (
        "gd-flower-a",
        NATURE_GLB,
        [
            ("flower_yellowB.glb", -0.6, 0.2, 0.0, 1.3, 0.85),
            ("flower_purpleA.glb", 0.8, -0.4, 1.1, 1.2, 0.85),
            ("grass_leafs.glb", 0.1, 0.5, 2.0, 2.0, 0.8),
        ],
        32.0,
        104,
        84,
    ),
    (
        "gd-fern",
        NATURE_GLB,
        [("plant_flatShort.glb", 0.0, 0.0, 0.6, 3.4, 0.9)],
        34.0,
        104,
        76,
    ),
    (
        "gd-lily",
        NATURE_GLB,
        [
            ("lily_large.glb", -0.6, 0.1, 0.3, 1.8, 1.0),
            ("lily_small.glb", 0.9, 0.6, 1.9, 1.3, 1.0),
        ],
        30.0,
        96,
        60,
    ),
]


def import_part(scene: bpy.types.Scene, path: pathlib.Path, part: tuple[str, float, float, float, float, float]) -> None:
    model_name, ox, oy, rot_z, footprint, z_mult = part
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path / model_name))
    new_objs = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new_objs if o.type == "MESH" and o.data.materials]
    roots = [o for o in new_objs if o.parent is None or o.parent not in new_objs]
    root_empty = bpy.data.objects.new(f"gd_{model_name}", None)
    scene.collection.objects.link(root_empty)
    for r in roots:
        mw = r.matrix_world.copy()
        r.parent = root_empty
        r.matrix_world = mw
    for m in meshes:
        if m.parent is None or m.parent not in new_objs:
            mw = m.matrix_world.copy()
            m.parent = root_empty
            m.matrix_world = mw
    root_empty.location = (0.0, 0.0, 0.0)
    root_empty.scale = (1.0, 1.0, 1.0)
    root_empty.rotation_mode = "XYZ"
    root_empty.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    deps = bpy.context.evaluated_depsgraph_get()
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in meshes:
        ev = ob.evaluated_get(deps)
        for corner in ev.bound_box:
            p = ev.matrix_world @ Vector(corner)
            for i in range(3):
                lo[i] = min(lo[i], p[i])
                hi[i] = max(hi[i], p[i])
    span = max(hi.x - lo.x, hi.y - lo.y, 0.1)
    sc = footprint / span
    cx = (lo.x + hi.x) * 0.5
    cy = (lo.y + hi.y) * 0.5
    z0 = lo.z
    root_empty.scale = (sc, sc, sc * z_mult)
    root_empty.rotation_euler = (0.0, 0.0, rot_z)
    rx = cx * sc
    ry = cy * sc
    cos_r = math.cos(rot_z)
    sin_r = math.sin(rot_z)
    rot_cx = rx * cos_r - ry * sin_r
    rot_cy = rx * sin_r + ry * cos_r
    root_empty.location = (ox - rot_cx, oy - rot_cy, -z0 * sc * z_mult)


def render_item(item: tuple[str, pathlib.Path, list[tuple[str, float, float, float, float, float]], float, int, int]) -> dict:
    key, base_dir, parts, scale_px, out_w, out_h = item
    scene = reset_scene(512, 512)
    for part in parts:
        import_part(scene, base_dir, part)
    bpy.context.view_layer.update()

    meshes = [o for o in scene.objects if o.type == "MESH"]
    height_m = 0.2
    for ob in meshes:
        for corner in ob.bound_box:
            wz = (ob.matrix_world @ Vector(corner)).z
            if wz > height_m:
                height_m = wz

    cam, _ = make_ortho_camera(
        scene, 512, 512, 36.0, (256.0, 380.0), Vector((0.0, 0.0, 0.0))
    )
    add_lighting(scene, Vector((0.0, 0.0, max(height_m * 0.4, 0.4))), 2.0)

    p00 = project_px(scene, Vector((0.0, 0.0, 0.0)))
    px4 = project_px(scene, Vector((4.0, 0.0, 0.0)))
    py4 = project_px(scene, Vector((0.0, 4.0, 0.0)))
    raw_name = f"{key}_raw.png"
    scene.render.filepath = str(RAW_DIR / raw_name)
    bpy.ops.render.render(write_still=True)
    return {
        "key": key,
        "raw": raw_name,
        "p00": list(p00),
        "px4": list(px4),
        "py4": list(py4),
        "scale_px": scale_px,
        "out_size": [out_w, out_h],
    }


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    meta = []
    for item in ITEMS:
        entry = render_item(item)
        meta.append(entry)
        print(f"rendered {entry['key']}", flush=True)
    (RAW_DIR / "ground_props_meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
