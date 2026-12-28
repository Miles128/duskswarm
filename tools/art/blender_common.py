"""Blender 公共工具：场景清理、2:1 等距正交相机标定、三点布光、材质染色与骨骼挂接。"""

from __future__ import annotations

import math
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from bpy_extras.object_utils import world_to_camera_view


def reset_scene(res_w: int, res_h: int) -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res_w
    scene.render.resolution_y = res_h
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.fps = 24
    scene.render.use_file_extension = True
    try:
        scene.eevee.taa_render_samples = 32
    except Exception:
        pass
    try:
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.2
    except Exception:
        pass

    world = bpy.data.worlds.new("ds_world")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.20, 0.24, 0.34, 1.0)
        bg.inputs[1].default_value = 0.45
    scene.world = world
    return scene


def make_ortho_camera(
    scene: bpy.types.Scene,
    width: int,
    height: int,
    c: float,
    anchor_px: tuple[float, float],
    anchor_world: Vector,
) -> tuple[bpy.types.Object, float]:
    """地面正上方 30° 仰角正交相机（游戏 2:1 斜率），anchor_world 在镜像后精确落在 anchor_px。

    注意：游戏 project() 的屏幕映射为镜像手性，最终图像由 assemble_*.py 做水平镜像，
    因此此处相机把 anchor_world 放在镜像前的目标 x = width - ax。
    """
    el = math.radians(30.0)
    az = math.radians(45.0)
    back_np = np.array(
        [math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)],
        dtype=np.float64,
    )
    r_np = np.cross(np.array([0.0, 0.0, 1.0]), back_np)
    r_np = r_np / np.linalg.norm(r_np)
    u_np = np.cross(back_np, r_np)
    assert back_np[2] > 0.4, "相机必须在地面之上"
    assert np.allclose(np.cross(r_np, u_np), back_np, atol=1e-6)

    right = Vector((float(r_np[0]), float(r_np[1]), float(r_np[2]))).normalized()
    up = Vector((float(u_np[0]), float(u_np[1]), float(u_np[2]))).normalized()
    back = Vector((float(back_np[0]), float(back_np[1]), float(back_np[2]))).normalized()

    cam_data = bpy.data.cameras.new("iso_cam")
    cam_data.type = "ORTHO"
    cam_data.sensor_fit = "HORIZONTAL"
    cam = bpy.data.objects.new("iso_cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.rotation_mode = "XYZ"
    cam.rotation_euler = Matrix((right, up, back)).transposed().to_euler()

    # Z(1m) 的屏幕垂直高度 = up.z * s_px = c
    s_px = c / float(u_np[2])
    cam_data.ortho_scale = width / s_px
    cam_data.clip_start = 0.1
    cam_data.clip_end = 1000.0
    ax, ay = anchor_px
    pre_x = width - ax
    cam.location = (
        anchor_world
        - right * ((pre_x - width / 2.0) / s_px)
        - up * (-(ay - height / 2.0) / s_px)
        + back * 80.0
    )
    bpy.context.view_layer.update()
    px_per_m = width / cam_data.ortho_scale
    return cam, px_per_m


def add_lighting(
    scene: bpy.types.Scene,
    center: Vector,
    scale_m: float,
    warm_key: bool = True,
) -> None:
    """方向性太阳光（不受模型内部尺度影响）：暖主光 + 冷补光 + 冷青轮廓光。"""
    cam = scene.camera
    cam_rot = cam.matrix_world.to_3x3()
    right = (cam_rot @ Vector((1, 0, 0))).normalized()
    up = (cam_rot @ Vector((0, 1, 0))).normalized()
    back = (cam_rot @ Vector((0, 0, 1))).normalized()

    def sun_light(
        name: str,
        dir_from: Vector,
        color: tuple[float, float, float],
        energy: float,
        angle_deg: float,
    ) -> None:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.color = color
        ld.energy = energy
        ld.angle = math.radians(angle_deg)
        ob = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(ob)
        offset = dir_from.normalized() * 10.0
        pos = center + offset
        ob.location = pos
        direction = center - pos
        ob.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    key_col = (1.0, 0.88, 0.74) if warm_key else (0.86, 0.92, 1.0)
    sun_light("key", back * 7.0 - right * 4.5 + up * 6.5, key_col, 2.7, 22.0)
    sun_light("fill", back * 5.0 + right * 5.5 + up * 1.5, (0.55, 0.70, 1.0), 0.85, 38.0)
    sun_light("rim", -back * 6.5 + up * 5.5 + right * 1.5, (0.62, 0.85, 1.0), 3.1, 24.0)


def alpha_bbox(path: str) -> tuple[int, int, int, int, float] | None:
    """读取渲染后 PNG 的 alpha 包围盒（屏幕坐标 y 向下）与底部 18 像素行的平均 X。"""
    img = bpy.data.images.load(path)
    try:
        w, h = img.size
        arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
        mask = arr[:, :, 3] > 0.04
        ys, xs = np.where(mask)
        if len(xs) == 0:
            return None
        top = int(h - 1 - ys.max())
        bot = int(h - 1 - ys.min())
        left = int(xs.min())
        right = int(xs.max())
        # 底部脚部的水平中心（避免单侧武器拉偏水平锚点）
        band_top_bl = max(0, int(ys.min()))
        band_bot_bl = min(h, int(ys.min()) + 18)
        fys, fxs = np.where(mask[band_top_bl:band_bot_bl, :])
        foot_cx = float(fxs.mean()) if len(fxs) else float((left + right) / 2.0)
        return (left, top, right, bot, foot_cx)
    finally:
        bpy.data.images.remove(img)


def project_px(scene: bpy.types.Scene, point: Vector) -> tuple[float, float]:
    co = world_to_camera_view(scene, scene.camera, point)
    w = scene.render.resolution_x
    h = scene.render.resolution_y
    return (co.x * w, (1.0 - co.y) * h)


def visible_character_meshes(arm: bpy.types.Object) -> list[bpy.types.Object]:
    result = []
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH" or not ob.data.materials:
            continue
        if ob.name == "Icosphere":
            continue
        if ob.hide_render:
            continue
        result.append(ob)
    return result


def posed_bounds(meshes: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    deps = bpy.context.evaluated_depsgraph_get()
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in meshes:
        ev = ob.evaluated_get(deps)
        mesh = ev.to_mesh()
        mat = ev.matrix_world
        for v in mesh.vertices:
            p = mat @ v.co
            for i in range(3):
                lo[i] = min(lo[i], p[i])
                hi[i] = max(hi[i], p[i])
        ev.to_mesh_clear()
    return lo, hi


def projected_bbox_px(
    scene: bpy.types.Scene,
    meshes: list[bpy.types.Object],
) -> tuple[float, float, float, float]:
    deps = bpy.context.evaluated_depsgraph_get()
    xs: list[float] = []
    ys: list[float] = []
    for ob in meshes:
        ev = ob.evaluated_get(deps)
        mesh = ev.to_mesh()
        mat = ev.matrix_world
        for v in mesh.vertices:
            px, py = project_px(scene, mat @ v.co)
            xs.append(px)
            ys.append(py)
        ev.to_mesh_clear()
    return (min(xs), min(ys), max(xs), max(ys))


def base_node_name(obj_name: str) -> str:
    parts = obj_name.rsplit(".", 1)
    if len(parts) == 2 and parts[1].isdigit():
        return parts[0]
    return obj_name


def set_keep_meshes(keep_names: set[str]) -> None:
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH":
            continue
        keep = base_node_name(ob.name) in keep_names and bool(ob.data.materials)
        ob.hide_render = not keep
        ob.hide_viewport = not keep


def find_armature() -> bpy.types.Object:
    for ob in bpy.context.scene.objects:
        if ob.type == "ARMATURE":
            return ob
    raise RuntimeError("场景中没有骨架对象")


def apply_action(arm: bpy.types.Object, action_name: str) -> bpy.types.Action:
    act = bpy.data.actions.get(action_name)
    if act is None:
        raise RuntimeError(f"找不到动画 {action_name}，可用: {[a.name for a in bpy.data.actions]}")
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = act
    if hasattr(arm.animation_data, "action_slot") and len(act.slots):
        arm.animation_data.action_slot = act.slots[0]
    return act


def sample_frame(action: bpy.types.Action, i: int, count: int, span_ratio: float = 1.0) -> float:
    start, end = float(action.frame_range[0]), float(action.frame_range[1])
    span = (end - start) * span_ratio
    if count <= 1:
        return start
    return start + span * (i / count)


def ensure_tint_nodes(mat: bpy.types.Material, hue_shift: float = 0.0, sat_mul: float = 1.0, val_mul: float = 1.0) -> None:
    if not mat or not mat.use_nodes or not mat.node_tree:
        return
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return
    base_input = bsdf.inputs.get("Base Color")
    if base_input is None:
        return
    if bsdf.inputs.get("Specular IOR Level"):
        bsdf.inputs["Specular IOR Level"].default_value = 0.28

    src_socket = None
    if base_input.links:
        src_socket = base_input.links[0].from_socket
    else:
        val = tuple(base_input.default_value)
        rgb = nodes.new("ShaderNodeRGB")
        rgb.outputs[0].default_value = val
        src_socket = rgb.outputs[0]

    current = src_socket
    if abs(hue_shift) > 1e-6 or abs(sat_mul - 1.0) > 1e-6 or abs(val_mul - 1.0) > 1e-6:
        hsv = nodes.new("ShaderNodeHueSaturation")
        hsv.inputs["Hue"].default_value = 0.5 + hue_shift
        hsv.inputs["Saturation"].default_value = sat_mul
        hsv.inputs["Value"].default_value = val_mul
        links.new(current, hsv.inputs["Color"])
        current = hsv.outputs["Color"]

    mix = nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs["Fac"].default_value = 1.0
    obj_info = nodes.new("ShaderNodeObjectInfo")
    links.new(current, mix.inputs["Color1"])
    links.new(obj_info.outputs["Color"], mix.inputs["Color2"])
    links.new(mix.outputs["Color"], base_input)


def apply_material_tints(hue_shift: float = 0.0, sat_mul: float = 1.0, val_mul: float = 1.0) -> None:
    seen: set[str] = set()
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH":
            continue
        for mat in ob.data.materials:
            if mat and mat.name not in seen:
                seen.add(mat.name)
                ensure_tint_nodes(mat, hue_shift, sat_mul, val_mul)


def tint_object(ob: bpy.types.Object, rgb: tuple[float, float, float]) -> None:
    ob.color = (rgb[0], rgb[1], rgb[2], 1.0)


def compute_weapon_bone_offset(ref_obj: bpy.types.Object, arm: bpy.types.Object) -> Matrix:
    """参考骨骼挂接武器在骨骼局部坐标系下的相对矩阵。"""
    pb = arm.pose.bones[ref_obj.parent_bone]
    bone_world = arm.matrix_world @ pb.matrix
    return bone_world.inverted() @ ref_obj.matrix_world


def attach_external_weapon(
    path: str,
    arm: bpy.types.Object,
    bone_name: str,
    bone_offset: Matrix,
    keep_single: bool = True,
) -> list[bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new_objs = [o for o in bpy.data.objects if o not in before]
    # 骨形辅助 Icosphere 无材质，排除
    meshes = [o for o in new_objs if o.type == "MESH" and o.data.materials and o.name != "Icosphere"]
    pb = arm.pose.bones[bone_name]
    desired_world = (arm.matrix_world @ pb.matrix) @ bone_offset
    out = []
    for i, ob in enumerate(meshes):
        ob.animation_data_clear()
        ob.parent = arm
        ob.parent_type = "BONE"
        ob.parent_bone = bone_name
        ob.matrix_parent_inverse = Matrix.Identity(4)
        ob.hide_render = False
        ob.hide_viewport = False
        bpy.context.view_layer.update()
        ob.matrix_world = desired_world @ Matrix.Translation((i * 0.0, 0, 0))
        out.append(ob)
    return out


def add_unit_lighting(scene: bpy.types.Scene, center: Vector, scale_m: float) -> None:
    """角色/怪物立牌专用三点布光：强暖主光 + 弱冷补光 + 中性柔轮廓光，拉大明暗块面差、避免青色玩具边。"""
    cam = scene.camera
    cam_rot = cam.matrix_world.to_3x3()
    right = (cam_rot @ Vector((1, 0, 0))).normalized()
    up = (cam_rot @ Vector((0, 1, 0))).normalized()
    back = (cam_rot @ Vector((0, 0, 1))).normalized()

    def sun(name: str, dir_from: Vector, color: tuple[float, float, float], energy: float, angle_deg: float) -> None:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.color = color
        ld.energy = energy
        ld.angle = math.radians(angle_deg)
        ob = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(ob)
        ob.location = center + dir_from.normalized() * 10.0
        ob.rotation_euler = (center - ob.location).to_track_quat("-Z", "Y").to_euler()

    sun("unit_key", back * 7.0 - right * 4.5 + up * 6.8, (1.0, 0.89, 0.76), 3.25, 16.0)
    sun("unit_fill", back * 5.0 + right * 5.5 + up * 1.2, (0.58, 0.70, 0.95), 0.55, 34.0)
    sun("unit_rim", -back * 6.5 + up * 5.0 + right * 2.0, (0.96, 0.92, 0.86), 1.75, 22.0)
    if scene.world and scene.world.node_tree:
        bg = scene.world.node_tree.nodes.get("Background")
        if bg and bg.inputs.get("Strength"):
            bg.inputs["Strength"].default_value = 0.34


def make_solid_material(
    name: str,
    rgb: tuple[float, float, float],
    roughness: float = 0.55,
    metallic: float = 0.0,
    emit: tuple[float, float, float] | None = None,
    emit_strength: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    if bsdf.inputs.get("Metallic"):
        bsdf.inputs["Metallic"].default_value = metallic
    if bsdf.inputs.get("Specular IOR Level"):
        bsdf.inputs["Specular IOR Level"].default_value = 0.3
    if emit is not None and bsdf.inputs.get("Emission Color"):
        bsdf.inputs["Emission Color"].default_value = (emit[0], emit[1], emit[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
        mat["keep_emissive"] = True
    return mat


def build_restyle_material(
    src_mat: bpy.types.Material,
    name: str,
    hue_shift: float = 0.0,
    sat_mul: float = 1.0,
    val_mul: float = 1.0,
    mul_rgb: tuple[float, float, float] = (1.0, 1.0, 1.0),
    roughness: float | None = None,
    flat_rgb: tuple[float, float, float] | None = None,
) -> bpy.types.Material:
    mat = src_mat.copy()
    mat.name = name
    if mat.node_tree is None:
        return mat
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return mat
    base_input = bsdf.inputs["Base Color"]
    if flat_rgb is not None:
        rgb_node = nt.nodes.new("ShaderNodeRGB")
        rgb_node.outputs[0].default_value = (flat_rgb[0], flat_rgb[1], flat_rgb[2], 1.0)
        nt.links.new(rgb_node.outputs[0], base_input)
        if roughness is not None:
            bsdf.inputs["Roughness"].default_value = roughness
        if bsdf.inputs.get("Specular IOR Level"):
            bsdf.inputs["Specular IOR Level"].default_value = 0.22
        return mat
    tex_node = next((n for n in nt.nodes if n.type == "TEX_IMAGE"), None)
    if tex_node is not None:
        src_socket = tex_node.outputs["Color"]
    elif base_input.links:
        src_socket = base_input.links[0].from_socket
    else:
        rgb_node = nt.nodes.new("ShaderNodeRGB")
        rgb_node.outputs[0].default_value = tuple(base_input.default_value)
        src_socket = rgb_node.outputs[0]

    hsv = nt.nodes.new("ShaderNodeHueSaturation")
    hsv.inputs["Hue"].default_value = 0.5 + hue_shift
    hsv.inputs["Saturation"].default_value = sat_mul
    hsv.inputs["Value"].default_value = val_mul
    nt.links.new(src_socket, hsv.inputs["Color"])

    mix = nt.nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs["Fac"].default_value = 1.0
    nt.links.new(hsv.outputs["Color"], mix.inputs["Color1"])
    mix.inputs["Color2"].default_value = (mul_rgb[0], mul_rgb[1], mul_rgb[2], 1.0)
    nt.links.new(mix.outputs["Color"], base_input)

    if roughness is not None:
        bsdf.inputs["Roughness"].default_value = roughness
    if bsdf.inputs.get("Specular IOR Level"):
        bsdf.inputs["Specular IOR Level"].default_value = 0.28
    return mat


def restyle_object(
    ob: bpy.types.Object,
    hue_shift: float = 0.0,
    sat_mul: float = 1.0,
    val_mul: float = 1.0,
    mul_rgb: tuple[float, float, float] = (1.0, 1.0, 1.0),
    roughness: float | None = None,
    flat_rgb: tuple[float, float, float] | None = None,
) -> None:
    """克隆材质并用 HSV 色相旋转 + 固定 RGB 乘色重染，避免乘法染色在饱和底色上失效或叠加平方。"""
    if ob.type != "MESH" or not ob.data.materials or ob.hide_render:
        return
    src_mat = ob.data.materials[0]
    mat = build_restyle_material(src_mat, f"{src_mat.name}_{ob.name}_restyle", hue_shift, sat_mul, val_mul, mul_rgb, roughness, flat_rgb)
    ob.data.materials[0] = mat
    ob.color = (1.0, 1.0, 1.0, 1.0)


def restyle_polygons(
    ob: bpy.types.Object,
    keep_orig,
    hue_shift: float = 0.0,
    sat_mul: float = 1.0,
    val_mul: float = 1.0,
    mul_rgb: tuple[float, float, float] = (1.0, 1.0, 1.0),
    flat_rgb: tuple[float, float, float] | None = None,
) -> None:
    """按多边形 UV 中心采样原贴图 RGB，满足 keep_orig(r,g,b) 的面保留原材质，其余面用染色材质。"""
    if ob.type != "MESH" or not ob.data.materials:
        return
    src_mat = ob.data.materials[0]
    tex_node = next((n for n in src_mat.node_tree.nodes if n.type == "TEX_IMAGE"), None)
    if tex_node is None or tex_node.image is None:
        restyle_object(ob, hue_shift, sat_mul, val_mul, mul_rgb)
        return
    img = tex_node.image
    w, h = img.size
    arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
    mat_dye = build_restyle_material(
        src_mat, f"{src_mat.name}_{ob.name}_dye", hue_shift, sat_mul, val_mul, mul_rgb, None, flat_rgb
    )
    me = ob.data
    me.materials.clear()
    me.materials.append(mat_dye)
    me.materials.append(src_mat)
    uv = me.uv_layers.active.data
    for poly in me.polygons:
        n = max(1, len(poly.loop_indices))
        u = sum(uv[li].uv.x for li in poly.loop_indices) / n
        v = sum(uv[li].uv.y for li in poly.loop_indices) / n
        x = min(w - 1, max(0, int((u % 1.0) * w)))
        y = min(h - 1, max(0, int((v % 1.0) * h)))
        r, g, b = (float(c) for c in arr[y, x, :3])
        poly.material_index = 1 if keep_orig(r, g, b) else 0
    ob.color = (1.0, 1.0, 1.0, 1.0)


def recolor_uv_palette(
    ob: bpy.types.Object,
    palette: list[dict],
    roughness: float = 0.72,
) -> None:
    """按多边形 UV 中心颜色匹配调色板 src（取最近 RGB 且距离小于容差），整体替换为干净的卡通 flat 色。"""
    if ob.type != "MESH" or not ob.data.materials or ob.hide_render:
        return
    src_mat = ob.data.materials[0]
    tex_node = next((n for n in src_mat.node_tree.nodes if n.type == "TEX_IMAGE"), None)
    if tex_node is None or tex_node.image is None:
        return
    img = tex_node.image
    w, h = img.size
    arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
    mats: list[bpy.types.Material] = []
    for i, item in enumerate(palette):
        mats.append(
            build_restyle_material(
                src_mat,
                f"{src_mat.name}_{ob.name}_pal{i}",
                roughness=roughness,
                flat_rgb=tuple(item["rgb"]),
            )
        )
    me = ob.data
    uv = me.uv_layers.active.data
    srcs = [np.array(item["src"], dtype=np.float32) for item in palette]
    fallback = len(mats) - 1
    me.materials.clear()
    for m in mats:
        me.materials.append(m)
    for poly in me.polygons:
        n = max(1, len(poly.loop_indices))
        u = sum(uv[li].uv.x for li in poly.loop_indices) / n
        v = sum(uv[li].uv.y for li in poly.loop_indices) / n
        x = min(w - 1, max(0, int((u % 1.0) * w)))
        y = min(h - 1, max(0, int((v % 1.0) * h)))
        rgb = arr[y, x, :3]
        dists = [float(np.linalg.norm(rgb - s)) for s in srcs]
        best = int(np.argmin(dists))
        tol = float(palette[best].get("tol", 0.22))
        poly.material_index = best if dists[best] <= tol else fallback
    ob.color = (1.0, 1.0, 1.0, 1.0)


def bm_cone_between(
    bm: bmesh.types.BMesh,
    p0: Vector | tuple[float, float, float],
    p1: Vector | tuple[float, float, float],
    r0: float,
    r1: float,
    mat_index: int,
    segs: int = 8,
) -> None:
    a, b = Vector(p0), Vector(p1)
    d = b - a
    length = max(d.length, 1e-4)
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix()
    m = Matrix.Translation((a + b) * 0.5) @ rot.to_4x4()
    old_faces = set(bm.faces)
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=m
    )
    for f in bm.faces:
        if f not in old_faces:
            f.material_index = mat_index


def bm_box(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    mat_index: int,
    rot3: Matrix | None = None,
) -> None:
    m = Matrix.Translation(center) @ (rot3.to_4x4() if rot3 is not None else Matrix.Identity(4)) @ Matrix.Diagonal(
        (size[0], size[1], size[2], 1.0)
    )
    old_faces = set(bm.faces)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    for f in bm.faces:
        if f not in old_faces:
            f.material_index = mat_index


def bm_ellipsoid(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    radii: tuple[float, float, float],
    mat_index: int,
    subdiv: int = 2,
    rot3: Matrix | None = None,
) -> None:
    m = Matrix.Translation(center) @ (rot3.to_4x4() if rot3 is not None else Matrix.Identity(4)) @ Matrix.Diagonal(
        (radii[0], radii[1], radii[2], 1.0)
    )
    old_faces = set(bm.faces)
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0, matrix=m)
    for f in bm.faces:
        if f not in old_faces:
            f.material_index = mat_index


def bm_torus(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    major_r: float,
    minor_r: float,
    mat_index: int,
    major_seg: int = 32,
    minor_seg: int = 8,
) -> None:
    cx, cy, cz = center
    rings: list[list] = []
    for i in range(major_seg):
        t = 2.0 * math.pi * i / major_seg
        ct, st = math.cos(t), math.sin(t)
        ring = []
        for j in range(minor_seg):
            p = 2.0 * math.pi * j / minor_seg
            rr = major_r + minor_r * math.cos(p)
            ring.append(bm.verts.new((cx + rr * ct, cy + rr * st, cz + minor_r * math.sin(p))))
        rings.append(ring)
    for i in range(major_seg):
        ni = (i + 1) % major_seg
        for j in range(minor_seg):
            nj = (j + 1) % minor_seg
            f = bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
            f.material_index = mat_index


def attach_object_world(
    ob: bpy.types.Object,
    arm: bpy.types.Object,
    bone_name: str,
    world_matrix: Matrix,
) -> bpy.types.Object:
    ob.animation_data_clear()
    ob.parent = arm
    ob.parent_type = "BONE"
    ob.parent_bone = bone_name
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.hide_render = False
    ob.hide_viewport = False
    bpy.context.view_layer.update()
    ob.matrix_world = world_matrix
    bpy.context.view_layer.update()
    return ob


def model_basis_world(root: bpy.types.Object) -> tuple[Matrix, Vector, Vector, Vector]:
    """返回模型局部 (left, up, front) 对应的世界正交基矩阵 C（列向量）及三个轴向量。"""
    r3 = root.matrix_world.to_3x3()
    left_w = (r3 @ Vector((1, 0, 0))).normalized()
    up_w = (r3 @ Vector((0, 0, 1))).normalized()
    front_w = (r3 @ Vector((0, -1, 0))).normalized()
    c_mat = Matrix((left_w, up_w, front_w)).transposed()
    return c_mat, left_w, up_w, front_w


def place_bmesh_on_bone(
    bm: bmesh.types.BMesh,
    mats: list,
    name: str,
    arm: bpy.types.Object,
    root: bpy.types.Object,
    bone_name: str,
    offset_local: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot_local: Matrix | None = None,
    bone_origin_local_offset: bool = True,
) -> bpy.types.Object:
    """把以 (x_left, y_up, z_front) 建模的 bmesh 挂到骨骼上，锚点为骨骼头（或模型原点相对偏移）。"""
    c_mat, _, _, _ = model_basis_world(root)
    pb = arm.pose.bones[bone_name]
    bone_head_world = (arm.matrix_world @ pb.matrix).translation
    r_local = rot_local if rot_local is not None else Matrix.Identity(3)
    for v in bm.verts:
        v.co = Vector(offset_local) + r_local @ v.co
    anchor = bone_head_world if bone_origin_local_offset else (root.matrix_world @ Vector((0, 0, 0)))
    world_m = Matrix.Translation(anchor) @ c_mat.to_4x4()
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        resolved = bpy.data.materials.get(m) if isinstance(m, str) else m
        if resolved is not None:
            mesh.materials.append(resolved)
    for poly in mesh.polygons:
        poly.use_smooth = False
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    return attach_object_world(ob, arm, bone_name, world_m)


def append_gltf_into_bmesh(
    bm: bmesh.types.BMesh,
    mats: list,
    gltf_path: str,
) -> list:
    """导入 glTF 静态网格，按世界坐标原样烘焙顶点进 bmesh（保留原材质），返回新增顶点供调用方变换。"""
    before_objs = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=gltf_path)
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    added_verts = []
    for ob in new_objs:
        if ob.type != "MESH" or not ob.data.materials:
            continue
        ev = ob.evaluated_get(deps)
        me = ev.to_mesh()
        mw = ob.matrix_world
        slot_map = []
        for sm in ob.data.materials:
            if sm is None:
                slot_map.append(0)
                continue
            real = bpy.data.materials.get(sm.name) or sm
            if real.name not in [m.name for m in mats]:
                mats.append(real.name)
            slot_map.append([m if isinstance(m, str) else m.name for m in mats].index(real.name))
        verts = []
        for v in me.vertices:
            nv = bm.verts.new(mw @ v.co)
            verts.append(nv)
            added_verts.append(nv)
        for poly in me.polygons:
            try:
                f = bm.faces.new([verts[i] for i in poly.vertices])
                f.material_index = slot_map[poly.material_index] if slot_map else 0
            except ValueError:
                pass
        ev.to_mesh_clear()
    for ob in new_objs:
        bpy.data.objects.remove(ob, do_unlink=True)
    bpy.context.view_layer.update()
    return added_verts


def add_hero_lighting(scene: bpy.types.Scene, center: Vector) -> None:
    """主角专属高明度卡通三点布光：低反差亮补光 + 高环境光，让高饱和主题色鲜亮干净、阴影不发灰。"""
    cam = scene.camera
    cam_rot = cam.matrix_world.to_3x3()
    right = (cam_rot @ Vector((1, 0, 0))).normalized()
    up = (cam_rot @ Vector((0, 1, 0))).normalized()
    back = (cam_rot @ Vector((0, 0, 1))).normalized()

    def sun(name: str, dir_from: Vector, color: tuple[float, float, float], energy: float, angle_deg: float) -> None:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.color = color
        ld.energy = energy
        ld.angle = math.radians(angle_deg)
        ob = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(ob)
        ob.location = center + dir_from.normalized() * 10.0
        ob.rotation_euler = (center - ob.location).to_track_quat("-Z", "Y").to_euler()

    sun("hero_key", back * 7.0 - right * 4.0 + up * 6.8, (1.0, 0.94, 0.86), 3.0, 20.0)
    sun("hero_fill", back * 6.0 + right * 5.5 + up * 2.5, (0.82, 0.90, 1.0), 1.45, 38.0)
    sun("hero_rim", -back * 6.5 + up * 5.5 + right * 1.5, (1.0, 0.95, 0.82), 2.1, 24.0)
    if scene.world and scene.world.node_tree:
        bg = scene.world.node_tree.nodes.get("Background")
        if bg and bg.inputs.get("Strength"):
            bg.inputs["Strength"].default_value = 0.65
    try:
        scene.view_settings.exposure = 0.32
    except Exception:
        pass


def convert_material_to_cel(mat: bpy.types.Material) -> None:
    """EEVEE 赛璐璐色阶化：保留 Base Color 上游固有色，叠三阶 CONSTANT 明暗乘色后经 Emission 直出，发光材质跳过。"""
    if not mat or not mat.use_nodes or not mat.node_tree or mat.get("cel_done") or mat.get("keep_emissive"):
        return
    if mat.name.startswith("Glow") or mat.name.startswith("gem_mat") or mat.name.startswith("acc_halo_mat"):
        return
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    out = next((n for n in nodes if n.type == "OUTPUT_MATERIAL"), None)
    if bsdf is None or out is None:
        return
    base_input = bsdf.inputs["Base Color"]
    if base_input.links:
        albedo_socket = base_input.links[0].from_socket
    else:
        rgb_node = nodes.new("ShaderNodeRGB")
        rgb_node.outputs[0].default_value = tuple(base_input.default_value)
        albedo_socket = rgb_node.outputs[0]

    diff = nodes.new("ShaderNodeBsdfDiffuse")
    diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    if diff.inputs.get("Roughness"):
        diff.inputs["Roughness"].default_value = 0.0
    s2r = nodes.new("ShaderNodeShaderToRGB")
    links.new(diff.outputs["BSDF"], s2r.inputs["Shader"])
    bw = nodes.new("ShaderNodeRGBToBW")
    links.new(s2r.outputs["Color"], bw.inputs["Color"])

    ramp = nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.interpolation = "CONSTANT"
    e0 = cr.elements[0]
    e0.position = 0.0
    e0.color = (0.52, 0.55, 0.72, 1.0)
    e1 = cr.elements[1]
    e1.position = 0.42
    e1.color = (0.80, 0.80, 0.80, 1.0)
    e2 = cr.elements.new(0.95)
    e2.color = (1.02, 1.0, 0.96, 1.0)
    links.new(bw.outputs["Val"], ramp.inputs["Fac"])

    mix = nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs["Fac"].default_value = 1.0
    links.new(albedo_socket, mix.inputs["Color1"])
    links.new(ramp.outputs["Color"], mix.inputs["Color2"])

    em = nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    links.new(mix.outputs["Color"], em.inputs["Color"])
    links.new(em.outputs["Emission"], out.inputs["Surface"])
    mat["cel_done"] = True
