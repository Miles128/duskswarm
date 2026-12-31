"""渲染 6 个职业的 3D 半身胸像（192×192 WebP 源 PNG）与墙面燃烧火把立牌（prop-torch）。

用法：blender -b --factory-startup -P tools/art/render_portraits.py
"""

from __future__ import annotations

import argparse
import pathlib
import sys

import bpy
from mathutils import Vector

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "tools" / "art"))

from blender_common import (  # noqa: E402
    add_lighting,
    add_unit_lighting,
    add_hero_lighting,
    alpha_bbox,
    apply_action,
    make_ortho_camera,
    posed_bounds,
    reset_scene,
    visible_character_meshes,
)
from render_env import DUNGEON_DIR, import_glb_at  # noqa: E402
from render_units import UNITS, compute_reference_offsets, prepare_unit  # noqa: E402

SRC = REPO_ROOT / "assets_src"


def render_portrait(spec: dict, ref_offsets: dict) -> None:
    scene, arm, act_idle, _ = prepare_unit(spec, ref_offsets)
    start = float(act_idle.frame_range[0]) + 3.0
    scene.frame_set(int(start))
    bpy.context.view_layer.update()
    lo, hi = posed_bounds(visible_character_meshes(arm))
    full_h = max(hi.z - lo.z, 0.5)
    head_bone_z = float((arm.matrix_world @ arm.pose.bones["head"].matrix.translation).z) if "head" in arm.pose.bones else hi.z - full_h * 0.22
    if spec.get("portrait_square"):
        scene.render.resolution_x = 256
        scene.render.resolution_y = 256
        scene.render.resolution_percentage = 100
        head_mesh_name = {"hero-shaman": "Barbarian_Head", "hero-demon-hunter": "Knight_Head", "hero-monk": "Rogue_Head"}[spec["key"]]
        head_ob = next(o for o in scene.objects if o.name.split(".")[0] == head_mesh_name and o.type == "MESH")
        crown_z = max((head_ob.matrix_world @ v.co).z for v in head_ob.data.vertices)
        chest_z = float((arm.matrix_world @ arm.pose.bones["chest"].matrix.translation).z)
        bot_z = chest_z - 0.22
        dz = max(crown_z - bot_z, 0.5)
        mid_z = (crown_z + bot_z) * 0.5
        hb_w = arm.matrix_world @ arm.pose.bones["head"].matrix.translation
        anchor_world = Vector((hb_w.x, hb_w.y, mid_z))
        c = (256.0 * 0.76) / dz
        make_ortho_camera(scene, 256, 256, c, (128.0, 128.0), anchor_world)
    else:
        # 胸像构图：锚点取脖颈/下巴附近，头顶略低于画面顶部、胸口占下半部并靠下方渐隐
        anchor_world = Vector((0.0, 0.0, head_bone_z - full_h * 0.06))
        c = 130.0  # Z 每米像素数：头肩与法师宽帽檐完整入画
        make_ortho_camera(scene, 384, 384, c, (192.0, 198.0), anchor_world)
    add_hero_lighting(scene, anchor_world)
    tmp = SRC / "_preview" / f"_portrait_{spec['key']}_raw.png"
    scene.render.filepath = str(tmp)
    bpy.ops.render.render(write_still=True)
    bb = alpha_bbox(str(tmp))
    print(f"portrait raw {spec['key']}: bbox={bb} full_h_m={full_h:.3f}", flush=True)


def render_torch() -> None:
    scene = reset_scene(256, 384)
    meshes, root_empty = import_glb_at("torch_lit.gltf.glb", (0.0, 0.0, 0.0))
    bpy.context.view_layer.update()
    from render_env import world_bbox

    lo, hi = world_bbox(meshes)
    h0 = max(hi.z - lo.z, 0.2)
    # 统一高度缩放到约 3.0m，并把火把底部对齐地面 z=0
    s_t = 3.3 / h0
    root_empty.scale = (s_t, s_t, s_t)
    bpy.context.view_layer.update()
    lo2, hi2 = world_bbox(meshes)
    root_empty.location.z = -lo2.z
    bpy.context.view_layer.update()
    lo3, hi3 = world_bbox(meshes)

    # 火把底座锚点：世界 (0,0,0) 投影到贴图 (64, 184)（镜像后目标位置）
    cam, _ = make_ortho_camera(scene, 256, 384, 42.0, (64.0, 368.0), Vector((0.0, 0.0, 0.0)))
    add_lighting(scene, Vector((0.0, 0.0, 1.5)), 3.0)
    p00 = bpy.data.objects["iso_cam"]
    _ = p00
    # 记录投影三点给 PIL 仿射，确保底点精确落在 (64,184)
    from blender_common import project_px

    p_a = project_px(scene, Vector((0.0, 0.0, 0.0)))
    p_x = project_px(scene, Vector((4.0, 0.0, 0.0)))
    p_y = project_px(scene, Vector((0.0, 4.0, 0.0)))
    path = SRC / "_env_raw" / "prop_torch_raw.png"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    print(f"torch raw rendered bbox_world=({tuple(round(v,3) for v in lo3)}, {tuple(round(v,3) for v in hi3)}) p0={p_a}", flush=True)
    (SRC / "_env_raw" / "torch_meta.txt").write_text(
        f"{p_a[0]},{p_a[1]}|{p_x[0]},{p_x[1]}|{p_y[0]},{p_y[1]}\n",
        encoding="utf-8",
    )


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", type=str, default="")
    args = parser.parse_args(argv)
    only = {s for s in args.only.split(",") if s}
    (SRC / "_preview").mkdir(parents=True, exist_ok=True)
    (SRC / "_env_raw").mkdir(parents=True, exist_ok=True)
    ref_offsets = compute_reference_offsets()
    for spec in UNITS:
        if not spec["key"].startswith("hero-"):
            continue
        if only and spec["key"] not in only and spec["key"].removeprefix("hero-") not in only:
            continue
        render_portrait(spec, ref_offsets)
    if not only:
        render_torch()


if __name__ == "__main__":
    main()
