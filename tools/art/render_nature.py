"""离线渲染 Kenney Nature Kit 2.1（CC0）的树木、岩壁与立石立牌。

与 render_env.py 同一 2:1 等距投影与镜像仿射规则，供 assemble_nature.py 对齐。
"""

from __future__ import annotations

import json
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

NATURE_GLB_DIR = REPO_ROOT / "assets_src/kenney_nature/Models/GLTF format"
RAW_DIR = REPO_ROOT / "assets_src/_env_raw"

# key -> [(模型文件名, x偏移, y偏移, rotZ弧度, 单模型水平跨度m)]
# 4m = 游戏 1 格；多模型拼成不规则岩石簇
PROPS = [
    ("prop-tree-a", [("tree_oak_dark.glb", 0.0, 0.0, 0.0, 4.6, 1.0)]),
    ("prop-tree-b", [("tree_pineDefaultA.glb", 0.0, 0.0, 0.0, 4.2, 1.0)]),
    ("prop-tree-c", [("tree_detailed.glb", 0.0, 0.0, 0.0, 4.6, 1.0)]),
    (
        "prop-cliff",
        [
            ("rock_largeB.glb", -0.8, 0.2, 0.35, 3.6, 2.1),
            ("rock_largeD.glb", 0.95, -0.4, 1.9, 3.2, 2.4),
        ],
    ),
    ("prop-rock", [("rock_largeC.glb", 0.0, 0.0, 0.4, 3.0, 3.0)]),
]


def render_prop(key: str, parts: list[tuple[str, float, float, float, float, float]]) -> dict:
    scene = reset_scene(512, 512)
    pieces = []
    for model_name, ox, oy, rot_z, footprint, z_mult in parts:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(NATURE_GLB_DIR / model_name))
        new_objs = [o for o in bpy.data.objects if o not in before]
        meshes = [o for o in new_objs if o.type == "MESH" and o.data.materials]
        roots = [o for o in new_objs if o.parent is None or o.parent not in new_objs]
        root_empty = bpy.data.objects.new(f"nature_{model_name}", None)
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
        span_x = max(hi.x - lo.x, 0.1)
        span_y = max(hi.y - lo.y, 0.1)
        sc = footprint / max(span_x, span_y)
        cx = (lo.x + hi.x) * 0.5
        cy = (lo.y + hi.y) * 0.5
        z0 = lo.z
        root_empty.scale = (sc, sc, sc * z_mult)
        root_empty.rotation_euler = (0.0, 0.0, rot_z)
        # 先绕自身中心水平旋转偏移，再平移到目标位置
        import math
        rx = cx * sc
        ry = cy * sc
        cos_r = math.cos(rot_z)
        sin_r = math.sin(rot_z)
        rot_cx = rx * cos_r - ry * sin_r
        rot_cy = rx * sin_r + ry * cos_r
        root_empty.location = (ox - rot_cx, oy - rot_cy, -z0 * sc * z_mult)
        pieces.append(root_empty)
    bpy.context.view_layer.update()

    meshes_all = [o for o in scene.objects if o.type == "MESH"]
    height_m = 0.0
    for ob in meshes_all:
        for corner in ob.bound_box:
            wz = (ob.matrix_world @ Vector(corner)).z
            if wz > height_m:
                height_m = wz
    cam, _ = make_ortho_camera(
        scene, 512, 512, 36.0, (256.0, 380.0), Vector((0.0, 0.0, 0.0))
    )
    add_lighting(scene, Vector((0.0, 0.0, max(height_m * 0.45, 0.8))), 4.0)

    p00 = project_px(scene, Vector((0.0, 0.0, 0.0)))
    px4 = project_px(scene, Vector((4.0, 0.0, 0.0)))
    py4 = project_px(scene, Vector((0.0, 4.0, 0.0)))
    raw_name = f"nature_{key}_raw.png"
    path = RAW_DIR / raw_name
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return {
        "kind": "nature",
        "key": key,
        "models": [part[0] for part in parts],
        "raw": raw_name,
        "p00": list(p00),
        "px4": list(px4),
        "py4": list(py4),
        "out_size": [192, 256],
        "dst_p00": [96.0, 214.0],
        "dst_px4": [176.0, 254.0],
        "dst_py4": [16.0, 254.0],
        "height_m": round(height_m, 3),
    }


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    meta: list[dict] = []
    for key, parts in PROPS:
        item = render_prop(key, parts)
        meta.append(item)
        print(f"rendered {key} height={item['height_m']}m", flush=True)
    (RAW_DIR / "nature_meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
