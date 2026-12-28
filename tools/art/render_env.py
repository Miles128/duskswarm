"""渲染地砖（4 变体）、墙块（3 变体）与石柱贴图的原始帧和投影元数据。

由 assemble_env.py 读取 _env_raw/*.json 把正交投影图像精确仿射到游戏 2:1 菱形像素网格。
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

DUNGEON_DIR = (
    REPO_ROOT
    / "assets_src/kaykit_dungeon/addons/kaykit_dungeon_remastered/Assets/gltf"
)
RAW_DIR = REPO_ROOT / "assets_src/_env_raw"

FLOOR_MODELS = [
    ["floor_tile_large.gltf.glb"],
    ["floor_tile_small.gltf.glb"],
    ["floor_tile_small_broken_A.gltf.glb"],
    ["floor_tile_small_broken_B.gltf.glb"],
]


def import_glb_at(name: str, loc: tuple[float, float, float], rot_z: float = 0.0, scale: tuple[float, float, float] = (1.0, 1.0, 1.0)) -> tuple[list[bpy.types.Object], bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(DUNGEON_DIR / name))
    new_objs = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new_objs if o.type == "MESH" and o.data.materials and o.name != "Icosphere"]
    roots = [o for o in new_objs if o.parent is None or o.parent not in new_objs]
    root_empty = bpy.data.objects.new("env_piece", None)
    bpy.context.scene.collection.objects.link(root_empty)
    for r in roots:
        # 保留相对变换地挂到组 Empty
        mw = r.matrix_world.copy()
        r.parent = root_empty
        r.matrix_world = mw
    for m in meshes:
        if m.parent is None or m.parent not in new_objs:
            mw = m.matrix_world.copy()
            m.parent = root_empty
            m.matrix_world = mw
    root_empty.location = loc
    root_empty.rotation_mode = "XYZ"
    root_empty.rotation_euler = (0.0, 0.0, rot_z)
    root_empty.scale = scale
    bpy.context.view_layer.update()
    return meshes, root_empty


def world_bbox(objs: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    deps = bpy.context.evaluated_depsgraph_get()
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in objs:
        ev = ob.evaluated_get(deps)
        for corner in ev.bound_box:
            p = ev.matrix_world @ Vector(corner)
            for i in range(3):
                lo[i] = min(lo[i], p[i])
                hi[i] = max(hi[i], p[i])
    return lo, hi


def render_floor(variant_idx: int, models: list[str]) -> dict:
    scene = reset_scene(512, 512)
    # 4m×4m 区域：若模型是 2×2m 小砖则拼 4 块
    is_small = "small" in models[0]
    offsets = [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] if is_small else [(0.0, 0.0)]
    for name in models:
        for ox, oy in offsets:
            import_glb_at(name, (ox, oy, 0.0))

    cam_data = bpy.data.cameras.new("top_cam")
    cam_data.type = "ORTHO"
    cam_data.sensor_fit = "HORIZONTAL"
    cam_data.ortho_scale = 4.0
    cam = bpy.data.objects.new("top_cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.location = (0.0, 0.0, 10.0)
    cam.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    add_lighting(scene, Vector((0, 0, 0)), 4.0)
    path = RAW_DIR / f"tile_floor_{variant_idx}_raw.png"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return {"kind": "tile", "raw": path.name, "size": [512, 512]}


def render_wall(variant: str, wall_model: str, banner_model: str | None, wall_h: float = 2.4) -> dict:
    scene = reset_scene(512, 512)
    # 两面朝向镜头的墙段：x = +1.5（沿 Y 铺）与 y = +1.5（沿 X 铺），厚度 1m 精确落在 [1,2]
    z_scale = wall_h / 4.0
    import_glb_at(wall_model, (1.5, 0.0, 0.0), rot_z=1.57079632679, scale=(1.0, 1.0, z_scale))
    import_glb_at(wall_model, (0.0, 1.5, 0.0), rot_z=0.0, scale=(1.0, 1.0, z_scale))
    # 顶盖石板（4×4m），顶面落在 z = wall_h
    import_glb_at("floor_tile_large.gltf.glb", (0.0, 0.0, wall_h - 0.05), scale=(1.0, 1.0, 1.0))

    banner_root = None
    if banner_model:
        meshes, banner_root = import_glb_at(banner_model, (0.0, 0.0, 0.0))
        bpy.context.view_layer.update()
        lo, hi = world_bbox(meshes)
        bh = max(hi.z - lo.z, 0.1)
        s_b = (wall_h * 0.72) / bh
        banner_root.scale = (s_b * 0.95, s_b, s_b)
        bpy.context.view_layer.update()
        lo, hi = world_bbox(meshes)
        cx = (lo.x + hi.x) * 0.5
        depth = hi.y - lo.y
        target_cy = 2.0 + depth * 0.5 - 0.06
        target_bottom_z = wall_h * 0.12
        banner_root.location = (
            banner_root.location.x - cx,
            banner_root.location.y + (target_cy - (lo.y)),
            banner_root.location.z + (target_bottom_z - lo.z),
        )
        bpy.context.view_layer.update()

    cam, _ = make_ortho_camera(scene, 512, 512, 40.0, (256.0, 400.0), Vector((0.0, 0.0, 0.0)))
    add_lighting(scene, Vector((0, 0, wall_h * 0.5)), wall_h)

    # 计算图像平面内地面基向量像素位移（用于后续精确仿射）
    p00 = project_px(scene, Vector((0.0, 0.0, 0.0)))
    px4 = project_px(scene, Vector((4.0, 0.0, 0.0)))
    py4 = project_px(scene, Vector((0.0, 4.0, 0.0)))
    path = RAW_DIR / f"prop_wall_{variant}_raw.png"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return {
        "kind": "wall",
        "key": "prop-wall" if variant == "0" else f"prop-wall-{variant}",
        "raw": path.name,
        "p00": list(p00),
        "px4": list(px4),
        "py4": list(py4),
        "out_size": [160, 144],
        "dst_p00": [80.0, 104.0],
        "dst_px4": [160.0, 144.0],
        "dst_py4": [0.0, 144.0],
    }


def render_pillar(height_scale: float = 1.8, xy_scale: float = 1.35) -> dict:
    scene = reset_scene(512, 512)
    import_glb_at("pillar.gltf.glb", (0.0, 0.0, 0.0), scale=(xy_scale, xy_scale, height_scale))
    cam, _ = make_ortho_camera(scene, 512, 512, 40.0, (256.0, 360.0), Vector((0.0, 0.0, 0.0)))
    add_lighting(scene, Vector((0, 0, 2.0)), 3.0)
    p00 = project_px(scene, Vector((0.0, 0.0, 0.0)))
    px4 = project_px(scene, Vector((4.0, 0.0, 0.0)))
    py4 = project_px(scene, Vector((0.0, 4.0, 0.0)))
    path = RAW_DIR / "prop_pillar_raw.png"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return {
        "kind": "pillar",
        "key": "prop-pillar",
        "raw": path.name,
        "p00": list(p00),
        "px4": list(px4),
        "py4": list(py4),
        "out_size": [128, 240],
        "dst_p00": [64.0, 208.0],
        "dst_px4": [144.0, 248.0],
        "dst_py4": [-16.0, 248.0],
    }


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    meta: list[dict] = []
    for idx, models in enumerate(FLOOR_MODELS):
        meta.append(render_floor(idx, models))
        print(f"rendered floor variant {idx}", flush=True)
    meta.append(render_wall("0", "wall.gltf.glb", None, wall_h=2.4))
    meta.append(render_wall("1", "wall_cracked.gltf.glb", None, wall_h=2.4))
    meta.append(render_wall("2", "wall.gltf.glb", None, wall_h=2.4))
    meta.append(render_pillar())
    (RAW_DIR / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(meta)} env items", flush=True)


if __name__ == "__main__":
    main()
