"""用 Blender 把 CC0 3D 模型离线渲染成 128×144 单帧、8×2（idle/run 各 8 帧）的立牌序列。

用法：
  blender -b --factory-startup -P tools/art/render_units.py -- [--preview-only] [--only hero-warrior,enemy-slime]

原始包由 tools/art/fetch_assets.py 拉取到 assets_src/（git 忽略）。
"""

from __future__ import annotations

import argparse
import json
import math
import pathlib
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "tools" / "art"))

from blender_common import (  # noqa: E402
    add_unit_lighting,
    add_hero_lighting,
    convert_material_to_cel,
    alpha_bbox,
    append_gltf_into_bmesh,
    apply_action,
    apply_material_tints,
    attach_external_weapon,
    bm_box,
    bm_cone_between,
    bm_ellipsoid,
    bm_torus,
    compute_weapon_bone_offset,
    find_armature,
    make_ortho_camera,
    make_solid_material,
    model_basis_world,
    place_bmesh_on_bone,
    recolor_uv_palette,
    reset_scene,
    restyle_object,
    restyle_polygons,
    set_keep_meshes,
    tint_object,
)

ASSETS_SRC = REPO_ROOT / "assets_src"
ADV_DIR = ASSETS_SRC / "kaykit_adventurers/addons/kaykit_character_pack_adventures/Characters/gltf"
SK_DIR = ASSETS_SRC / "kaykit_skeletons/addons/kaykit_character_pack_skeletons/Characters/gltf"
SK_ASSETS = ASSETS_SRC / "kaykit_skeletons/addons/kaykit_character_pack_skeletons/Assets/gltf"
ADV_ASSETS = ASSETS_SRC / "kaykit_adventurers/addons/kaykit_character_pack_adventures/Assets/gltf"
FOX_GLB = ASSETS_SRC / "fox/Fox.glb"

RENDER_W, RENDER_H = 256, 288
FRAME_W, FRAME_H = 128, 144
FEET_X_PX, FEET_Y_PX = 128.0, 248.0

KNIGHT_BODY = [
    "Knight_ArmLeft",
    "Knight_ArmRight",
    "Knight_Body",
    "Knight_Head",
    "Knight_LegLeft",
    "Knight_LegRight",
    "Knight_Helmet",
    "Knight_Cape",
]
MAGE_BODY = [
    "Mage_ArmLeft",
    "Mage_ArmRight",
    "Mage_Body",
    "Mage_Head",
    "Mage_LegLeft",
    "Mage_LegRight",
    "Mage_Cape",
]
BARB_BODY = [
    "Barbarian_ArmLeft",
    "Barbarian_ArmRight",
    "Barbarian_Body",
    "Barbarian_Head",
    "Barbarian_LegLeft",
    "Barbarian_LegRight",
]

ROGUE_HOODED_BODY = [
    "Rogue_ArmLeft",
    "Rogue_ArmRight",
    "Rogue_Body",
    "Rogue_Head_Hooded",
    "Rogue_LegLeft",
    "Rogue_LegRight",
]


def _is_skin(r: float, g: float, b: float) -> bool:
    return r > 0.72 and r > g * 1.16 and g >= b * 1.05


def _is_leather(r: float, g: float, b: float) -> bool:
    return r > b * 1.55 and g > b * 1.2 and 0.28 < r < 0.75 and g < r * 0.85


def _is_green_cloth(r: float, g: float, b: float) -> bool:
    return g > r * 1.4 and g > b * 1.2 and g > 0.25


DYE_KEEP_MODES = {
    "skin": _is_skin,
    "skin_leather": lambda r, g, b: _is_skin(r, g, b) or _is_leather(r, g, b),
    "non_skin": lambda r, g, b: not _is_skin(r, g, b),
    "non_green_cloth": lambda r, g, b: not _is_green_cloth(r, g, b),
}

UNITS: list[dict] = [
    {
        "key": "hero-warrior",
        "glb": ADV_DIR / "Knight.glb",
        "keep": KNIGHT_BODY + ["2H_Sword"],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 190,
        "rot_deg": 180.0,
        "restyle": [
            {"obj": "Knight_Cape", "flat": (0.68, 0.04, 0.06)},
            {"obj": "Knight_Body", "sat": 0.35, "val": 1.2, "rgb": (1.25, 1.30, 1.42)},
            {"obj": "Knight_Helmet", "sat": 0.35, "val": 1.2, "rgb": (1.25, 1.30, 1.42)},
        ],
        "acc": "warrior",
    },
    {
        "key": "hero-paladin",
        "glb": ADV_DIR / "Knight.glb",
        "keep": KNIGHT_BODY + ["1H_Sword", "Rectangle_Shield"],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 202,
        "rot_deg": 180.0,
        "restyle": [
            {"obj": "Knight_Cape", "flat": (0.78, 0.50, 0.08)},
            {"obj": "Knight_Body", "sat": 0.8, "val": 1.22, "rgb": (1.62, 1.24, 0.45)},
            {"obj": "Knight_Helmet", "sat": 0.8, "val": 1.22, "rgb": (1.62, 1.24, 0.45)},
        ],
        "weapon_scale": {"Rectangle_Shield": 1.12},
        "acc": "paladin",
    },
    {
        "key": "hero-mage",
        "glb": ADV_DIR / "Mage.glb",
        "keep": MAGE_BODY + ["Mage_Hat", "2H_Staff"],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 196,
        "rot_deg": 180.0,
        "dye_polygons": [
            {"obj": "Mage_Body", "keep": "skin_leather", "flat": (0.05, 0.22, 0.78)},
            {"obj": "Mage_Cape", "keep": "skin_leather", "flat": (0.05, 0.22, 0.78)},
            {"obj": "Mage_ArmLeft", "keep": "skin", "flat": (0.05, 0.22, 0.78)},
            {"obj": "Mage_ArmRight", "keep": "skin", "flat": (0.05, 0.22, 0.78)},
        ],
        "restyle": [
            {"obj": "Mage_Hat", "flat": (0.06, 0.26, 0.86)},
        ],
        "acc": "mage",
        "staff_gem": {"color": (0.10, 0.62, 1.0), "strength": 1.15, "mesh": "2H_Staff"},
    },
    {
        "key": "hero-priest",
        "glb": ADV_DIR / "Mage.glb",
        "keep": MAGE_BODY + ["Spellbook_open", "2H_Staff"],
        "borrow_hood": True,
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 198,
        "rot_deg": 180.0,
        "dye_polygons": [
            {"obj": "Priest_Hood", "keep": "non_green_cloth", "flat": (0.90, 0.86, 0.74)},
            {"obj": "Mage_Body", "keep": "skin_leather", "flat": (0.92, 0.88, 0.76)},
            {"obj": "Mage_LegLeft", "keep": "skin_leather", "flat": (0.92, 0.88, 0.76)},
            {"obj": "Mage_LegRight", "keep": "skin_leather", "flat": (0.92, 0.88, 0.76)},
            {"obj": "Mage_ArmLeft", "keep": "skin", "flat": (0.92, 0.88, 0.76)},
            {"obj": "Mage_ArmRight", "keep": "skin", "flat": (0.92, 0.88, 0.76)},
        ],
        "restyle": [
            {"obj": "Mage_Cape", "flat": (0.82, 0.54, 0.10)},
        ],
        "acc": "priest",
        "staff_gem": {"color": (1.0, 0.62, 0.12), "strength": 1.1, "mesh": "2H_Staff"},
    },
    {
        "key": "hero-hunter",
        "glb": ADV_DIR / "Rogue_Hooded.glb",
        "keep": ROGUE_HOODED_BODY + ["Rogue_Cape", "2H_Crossbow"],
        "cartoon": True,
        "idle": "2H_Ranged_Aiming",
        "run": "Running_A",
        "target_h": 184,
        "rot_deg": 180.0,
        "dye_polygons": [
            {"obj": "Rogue_Head_Hooded", "keep": "non_green_cloth", "flat": (0.04, 0.34, 0.12)},
        ],
        "restyle": [
            {"obj": "Rogue_Cape", "flat": (0.05, 0.30, 0.11)},
            {"obj": "Rogue_Body", "sat": 1.1, "val": 1.05, "rgb": (1.25, 0.90, 0.56)},
        ],
        "acc": "hunter",
    },
    {
        "key": "hero-rogue",
        "glb": ADV_DIR / "Rogue_Hooded.glb",
        "keep": ROGUE_HOODED_BODY + ["Knife", "Knife_Offhand"],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 186,
        "rot_deg": 180.0,
        "dye_polygons": [
            {"obj": "Rogue_Head_Hooded", "keep": "non_green_cloth", "flat": (0.34, 0.06, 0.62)},
            {"obj": "Rogue_Body", "keep": "skin", "flat": (0.11, 0.05, 0.18)},
            {"obj": "Rogue_ArmLeft", "keep": "skin", "flat": (0.13, 0.06, 0.21)},
            {"obj": "Rogue_ArmRight", "keep": "skin", "flat": (0.13, 0.06, 0.21)},
        ],
        "restyle": [
            {"obj": "Rogue_LegLeft", "sat": 0.6, "val": 0.7},
            {"obj": "Rogue_LegRight", "sat": 0.6, "val": 0.7},
        ],
        "weapon_scale": {"Knife": 1.14, "Knife_Offhand": 1.14},
    },
    {
        "key": "enemy-slime",
        "glb": SK_DIR / "Skeleton_Warrior.glb",
        "keep": [
            "Skeleton_Warrior_ArmLeft",
            "Skeleton_Warrior_ArmRight",
            "Skeleton_Warrior_Body",
            "Skeleton_Warrior_Cloak",
            "Skeleton_Warrior_Eyes",
            "Skeleton_Warrior_Head",
            "Skeleton_Warrior_Jaw",
            "Skeleton_Warrior_LegLeft",
            "Skeleton_Warrior_LegRight",
            "Skeleton_Warrior_Helmet",
        ],
        "weapons": [
            ("Skeleton_Blade.gltf", "handslot.r", "sword_r"),
            ("Skeleton_Shield_Small_A.gltf", "handslot.l", "shield_l"),
        ],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 178,
        "rot_deg": 180.0,
        "glow_color": (0.25, 0.85, 1.0),
        "restyle": [
            {"obj": "Skeleton_Warrior_Head", "sat": 0.35, "val": 1.24, "rgb": (1.10, 1.05, 0.96)},
            {"obj": "Skeleton_Warrior_Jaw", "sat": 0.35, "val": 1.24, "rgb": (1.10, 1.05, 0.96)},
            {"obj": "Skeleton_Warrior_Cloak", "flat": (0.15, 0.36, 0.88)},
            {"obj": "Skeleton_Warrior_Helmet", "sat": 0.5, "val": 1.08, "rgb": (0.74, 0.85, 1.14)},
            {"obj": "Skeleton_Warrior_Body", "sat": 0.65, "val": 1.16},
            {"obj": "Skeleton_Warrior_ArmLeft", "sat": 0.6, "val": 1.16},
            {"obj": "Skeleton_Warrior_ArmRight", "sat": 0.6, "val": 1.16},
        ],
    },
    {
        "key": "enemy-runner",
        "glb": FOX_GLB,
        "keep_all": True,
        "cartoon": True,
        "idle": "Survey",
        "idle_span": 0.3,
        "idle_pingpong": True,
        "run": "Run",
        "target_h": 124,
        "rot_deg": 180.0,
        "root_scale": (1.06, 1.06, 0.95),
        "recolor_uv": [
            {"src": (0.85, 0.55, 0.15), "rgb": (0.65, 0.045, 0.04)},
            {"src": (0.35, 0.20, 0.05), "rgb": (0.10, 0.012, 0.025)},
            {"src": (1.0, 1.0, 0.95), "rgb": (0.90, 0.72, 0.48)},
            {"src": (0.15, 0.15, 0.15), "rgb": (0.03, 0.02, 0.03)},
        ],
        "acc": "hound",
    },
    {
        "key": "enemy-brute",
        "glb": ADV_DIR / "Barbarian.glb",
        "keep": BARB_BODY + ["2H_Axe"],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 188,
        "rot_deg": 180.0,
        "root_scale": (1.14, 1.14, 0.98),
        "dye_polygons": [
            {"obj": "Barbarian_Head", "keep": "non_skin", "flat": (0.10, 0.42, 0.09)},
            {"obj": "Barbarian_Body", "keep": "non_skin", "flat": (0.11, 0.44, 0.10)},
            {"obj": "Barbarian_ArmLeft", "keep": "non_skin", "flat": (0.10, 0.42, 0.09)},
            {"obj": "Barbarian_ArmRight", "keep": "non_skin", "flat": (0.10, 0.42, 0.09)},
        ],
        "restyle": [
            {"obj": "Barbarian_LegLeft", "val": 1.12, "sat": 1.05},
            {"obj": "Barbarian_LegRight", "val": 1.12, "sat": 1.05},
        ],
        "acc": "brute",
    },
    {
        "key": "enemy-spitter",
        "glb": SK_DIR / "Skeleton_Mage.glb",
        "keep": [
            "Skeleton_Mage_Hat",
            "Skeleton_Mage_ArmLeft",
            "Skeleton_Mage_ArmRight",
            "Skeleton_Mage_Body",
            "Skeleton_Mage_Eyes",
            "Skeleton_Mage_Jaw",
            "Skeleton_Mage_LegLeft",
            "Skeleton_Mage_LegRight",
            "Skeleton_Mage_Skull",
        ],
        "weapons": [("Skeleton_Staff.gltf", "handslot.r", "staff_r")],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 184,
        "rot_deg": 180.0,
        "glow_color": (0.95, 0.32, 1.0),
        "restyle": [
            {"obj": "Skeleton_Mage_Skull", "sat": 0.35, "val": 1.24, "rgb": (1.10, 1.05, 0.98)},
            {"obj": "Skeleton_Mage_Jaw", "sat": 0.35, "val": 1.24, "rgb": (1.10, 1.05, 0.98)},
            {"obj": "Skeleton_Mage_Hat", "flat": (0.30, 0.06, 0.78)},
            {"obj": "Skeleton_Mage_Body", "hue": -0.20, "sat": 1.2, "val": 1.12},
            {"obj": "Skeleton_Mage_ArmLeft", "hue": -0.20, "sat": 1.15, "val": 1.1},
            {"obj": "Skeleton_Mage_ArmRight", "hue": -0.20, "sat": 1.15, "val": 1.1},
        ],
        "staff_gem_ext": {"mode": "far_tip", "color": (0.86, 0.25, 1.0), "strength": 1.4, "radius": 0.12},
    },
    {
        "key": "enemy-charger",
        "glb": ADV_DIR / "Barbarian.glb",
        "keep": BARB_BODY + ["Barbarian_Hat", "1H_Axe", "Barbarian_Round_Shield"],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 192,
        "rot_deg": 180.0,
        "root_scale": (1.10, 1.10, 1.0),
        "dye_polygons": [
            {"obj": "Barbarian_Head", "keep": "non_skin", "flat": (0.80, 0.20, 0.05)},
            {"obj": "Barbarian_Body", "keep": "non_skin", "flat": (0.80, 0.20, 0.05)},
            {"obj": "Barbarian_ArmLeft", "keep": "non_skin", "flat": (0.80, 0.20, 0.05)},
            {"obj": "Barbarian_ArmRight", "keep": "non_skin", "flat": (0.80, 0.20, 0.05)},
        ],
        "restyle": [
            {"obj": "Barbarian_Hat", "flat": (0.06, 0.065, 0.09)},
            {"obj": "Barbarian_LegLeft", "val": 1.12},
            {"obj": "Barbarian_LegRight", "val": 1.12},
        ],
        "weapon_scale": {"Barbarian_Round_Shield": 1.12},
        "acc": "charger",
    },
]

# 第一批扩充怪物（11 种总数中的新增 6 种）
UNITS.extend([{'key': 'enemy-bulwark',
  'glb': SK_DIR / "Skeleton_Warrior.glb",
  'keep': ['Skeleton_Warrior_ArmLeft',
           'Skeleton_Warrior_ArmRight',
           'Skeleton_Warrior_Body',
           'Skeleton_Warrior_Cloak',
           'Skeleton_Warrior_Eyes',
           'Skeleton_Warrior_Head',
           'Skeleton_Warrior_Jaw',
           'Skeleton_Warrior_LegLeft',
           'Skeleton_Warrior_LegRight',
           'Skeleton_Warrior_Helmet'],
  'weapons': [('Skeleton_Blade.gltf', 'handslot.r', 'sword_r'),
              ('Skeleton_Shield_Large_A.gltf', 'handslot.l', 'shield_l')],
  'cartoon': True,
  'idle': 'Idle',
  'run': 'Running_A',
  'target_h': 186,
  'rot_deg': 180.0,
  'glow_color': (0.35, 0.85, 1.0),
  'restyle': [{'obj': 'Skeleton_Warrior_Head', 'sat': 0.3, 'val': 1.22, 'rgb': (1.08, 1.04, 0.98)},
              {'obj': 'Skeleton_Warrior_Jaw', 'sat': 0.3, 'val': 1.22, 'rgb': (1.08, 1.04, 0.98)},
              {'obj': 'Skeleton_Warrior_Cloak', 'flat': (0.12, 0.24, 0.55)},
              {'obj': 'Skeleton_Warrior_Helmet', 'flat': (0.26, 0.34, 0.48)},
              {'obj': 'Skeleton_Warrior_Body', 'flat': (0.2, 0.26, 0.36)},
              {'obj': 'Skeleton_Warrior_ArmLeft', 'flat': (0.28, 0.34, 0.44)},
              {'obj': 'Skeleton_Warrior_ArmRight', 'flat': (0.28, 0.34, 0.44)}],
  'acc': 'bulwark'},
 {'key': 'enemy-bomber',
  'glb': SK_DIR / "Skeleton_Minion.glb",
  'keep': ['Skeleton_Minion_ArmLeft',
           'Skeleton_Minion_ArmRight',
           'Skeleton_Minion_Body',
           'Skeleton_Minion_Cloak',
           'Skeleton_Minion_Eyes',
           'Skeleton_Minion_Head',
           'Skeleton_Minion_Jaw',
           'Skeleton_Minion_LegLeft',
           'Skeleton_Minion_LegRight'],
  'cartoon': True,
  'idle': 'Idle',
  'run': 'Running_A',
  'target_h': 158,
  'rot_deg': 180.0,
  'glow_color': (1.0, 0.45, 0.12),
  'restyle': [{'obj': 'Skeleton_Minion_Head', 'sat': 0.5, 'val': 1.1, 'rgb': (1.05, 0.9, 0.72)},
              {'obj': 'Skeleton_Minion_Jaw', 'sat': 0.5, 'val': 1.1, 'rgb': (1.05, 0.9, 0.72)},
              {'obj': 'Skeleton_Minion_Cloak', 'flat': (0.72, 0.14, 0.03)},
              {'obj': 'Skeleton_Minion_Body', 'flat': (0.22, 0.12, 0.07)},
              {'obj': 'Skeleton_Minion_ArmLeft', 'flat': (0.55, 0.16, 0.05)},
              {'obj': 'Skeleton_Minion_ArmRight', 'flat': (0.55, 0.16, 0.05)}],
  'acc': 'bomber'},
 {'key': 'enemy-weaver',
  'glb': SK_DIR / "Skeleton_Rogue.glb",
  'keep': ['Skeleton_Rogue_Hood',
           'Skeleton_Rogue_Cape',
           'Skeleton_Rogue_ArmLeft',
           'Skeleton_Rogue_ArmRight',
           'Skeleton_Rogue_Body',
           'Skeleton_Rogue_Eyes',
           'Skeleton_Rogue_Head',
           'Skeleton_Rogue_Jaw',
           'Skeleton_Rogue_LegLeft',
           'Skeleton_Rogue_LegRight'],
  'weapons': [('Skeleton_Blade.gltf', 'handslot.r', 'sword_r')],
  'cartoon': True,
  'idle': 'Idle',
  'run': 'Running_A',
  'target_h': 174,
  'rot_deg': 180.0,
  'glow_color': (0.55, 1.0, 0.25),
  'restyle': [{'obj': 'Skeleton_Rogue_Head', 'sat': 0.4, 'val': 1.16},
              {'obj': 'Skeleton_Rogue_Jaw', 'sat': 0.4, 'val': 1.16},
              {'obj': 'Skeleton_Rogue_Hood', 'flat': (0.2, 0.48, 0.1)},
              {'obj': 'Skeleton_Rogue_Cape', 'flat': (0.26, 0.1, 0.34)},
              {'obj': 'Skeleton_Rogue_Body', 'flat': (0.16, 0.24, 0.12)}],
  'acc': 'weaver'},
 {'key': 'enemy-frostcaster',
  'glb': ADV_DIR / "Mage.glb",
  'keep': ['Mage_ArmLeft',
           'Mage_ArmRight',
           'Mage_Body',
           'Mage_Head',
           'Mage_LegLeft',
           'Mage_LegRight',
           'Mage_Cape',
           'Mage_Hat',
           '2H_Staff'],
  'cartoon': True,
  'idle': 'Idle',
  'run': 'Running_A',
  'target_h': 186,
  'rot_deg': 180.0,
  'restyle': [{'obj': 'Mage_Hat', 'flat': (0.22, 0.62, 0.95)},
              {'obj': 'Mage_Body', 'flat': (0.12, 0.34, 0.72)},
              {'obj': 'Mage_Cape', 'flat': (0.58, 0.82, 0.98)},
              {'obj': 'Mage_LegLeft', 'flat': (0.16, 0.28, 0.52)},
              {'obj': 'Mage_LegRight', 'flat': (0.16, 0.28, 0.52)}],
  'staff_gem': {'color': (0.35, 0.88, 1.0), 'strength': 1.3, 'mesh': '2H_Staff'},
  'acc': 'frostcaster'},
 {'key': 'enemy-medic',
  'glb': SK_DIR / "Skeleton_Mage.glb",
  'keep': ['Skeleton_Mage_ArmLeft',
           'Skeleton_Mage_ArmRight',
           'Skeleton_Mage_Body',
           'Skeleton_Mage_Eyes',
           'Skeleton_Mage_Jaw',
           'Skeleton_Mage_LegLeft',
           'Skeleton_Mage_LegRight',
           'Skeleton_Mage_Skull'],
  'weapons': [('Skeleton_Staff.gltf', 'handslot.r', 'staff_r')],
  'cartoon': True,
  'idle': 'Idle',
  'run': 'Running_A',
  'target_h': 182,
  'rot_deg': 180.0,
  'glow_color': (1.0, 0.18, 0.28),
  'restyle': [{'obj': 'Skeleton_Mage_Skull', 'sat': 0.3, 'val': 1.2, 'rgb': (1.04, 0.94, 0.94)},
              {'obj': 'Skeleton_Mage_Jaw', 'sat': 0.3, 'val': 1.2, 'rgb': (1.04, 0.94, 0.94)},
              {'obj': 'Skeleton_Mage_Body', 'flat': (0.52, 0.04, 0.09)},
              {'obj': 'Skeleton_Mage_ArmLeft', 'flat': (0.42, 0.05, 0.09)},
              {'obj': 'Skeleton_Mage_ArmRight', 'flat': (0.42, 0.05, 0.09)}],
  'staff_gem_ext': {'mode': 'far_tip', 'color': (1.0, 0.14, 0.25), 'strength': 1.5, 'radius': 0.13},
  'acc': 'medic'},
 {'key': 'enemy-necro',
  'glb': SK_DIR / "Skeleton_Mage.glb",
  'keep': ['Skeleton_Mage_ArmLeft',
           'Skeleton_Mage_ArmRight',
           'Skeleton_Mage_Body',
           'Skeleton_Mage_Eyes',
           'Skeleton_Mage_Jaw',
           'Skeleton_Mage_LegLeft',
           'Skeleton_Mage_LegRight',
           'Skeleton_Mage_Skull',
           'Skeleton_Mage_Hat'],
  'weapons': [('Skeleton_Staff.gltf', 'handslot.r', 'staff_r')],
  'cartoon': True,
  'idle': 'Idle',
  'run': 'Running_A',
  'target_h': 188,
  'rot_deg': 180.0,
  'glow_color': (0.2, 1.0, 0.75),
  'restyle': [{'obj': 'Skeleton_Mage_Skull', 'sat': 0.3, 'val': 1.2, 'rgb': (0.96, 1.04, 0.98)},
              {'obj': 'Skeleton_Mage_Jaw', 'sat': 0.3, 'val': 1.2, 'rgb': (0.96, 1.04, 0.98)},
              {'obj': 'Skeleton_Mage_Hat', 'flat': (0.06, 0.38, 0.3)},
              {'obj': 'Skeleton_Mage_Body', 'flat': (0.05, 0.28, 0.23)},
              {'obj': 'Skeleton_Mage_ArmLeft', 'flat': (0.08, 0.34, 0.28)},
              {'obj': 'Skeleton_Mage_ArmRight', 'flat': (0.08, 0.34, 0.28)}],
  'staff_gem_ext': {'mode': 'far_tip', 'color': (0.16, 0.95, 0.68), 'strength': 1.5, 'radius': 0.13},
  'acc': 'necro'}])

# 第二批扩充怪物（总数 15 种）：夜翼蝠 / 石像鬼 / 腐尸投手 / 钩魂屠夫
UNITS.extend([
    {
        "key": "enemy-nightwing",
        "glb": FOX_GLB,
        "keep_all": True,
        "cartoon": True,
        "idle": "Survey",
        "idle_span": 0.3,
        "idle_pingpong": True,
        "run": "Run",
        "target_h": 138,
        "rot_deg": 180.0,
        "root_scale": (1.0, 1.0, 0.94),
        "recolor_uv": [
            {"src": (0.85, 0.55, 0.15), "rgb": (0.075, 0.05, 0.36)},
            {"src": (0.35, 0.20, 0.05), "rgb": (0.025, 0.015, 0.07)},
            {"src": (1.0, 1.0, 0.95), "rgb": (0.45, 0.58, 0.90)},
            {"src": (0.15, 0.15, 0.15), "rgb": (0.02, 0.015, 0.05)},
        ],
        "acc": "nightwing",
    },
    {
        "key": "enemy-gargoyle",
        "glb": ADV_DIR / "Knight.glb",
        "keep": [
            "Knight_ArmLeft",
            "Knight_ArmRight",
            "Knight_Body",
            "Knight_Head",
            "Knight_LegLeft",
            "Knight_LegRight",
            "Knight_Helmet",
        ],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 186,
        "rot_deg": 180.0,
        "root_scale": (1.12, 1.12, 1.04),
        "dye_polygons": [
            {"obj": "Knight_Head", "keep": "non_skin", "flat": (0.075, 0.085, 0.115)},
        ],
        "restyle": [
            {"obj": "Knight_Helmet", "flat": (0.10, 0.115, 0.155)},
            {"obj": "Knight_Body", "flat": (0.060, 0.068, 0.092)},
            {"obj": "Knight_ArmLeft", "flat": (0.072, 0.082, 0.11)},
            {"obj": "Knight_ArmRight", "flat": (0.072, 0.082, 0.11)},
            {"obj": "Knight_LegLeft", "flat": (0.042, 0.047, 0.065)},
            {"obj": "Knight_LegRight", "flat": (0.042, 0.047, 0.065)},
        ],
        "acc": "gargoyle",
    },
    {
        "key": "enemy-hurler",
        "glb": ADV_DIR / "Barbarian.glb",
        "keep": BARB_BODY + ["Barbarian_Hat", "Barbarian_Cape"],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 200,
        "rot_deg": 180.0,
        "root_scale": (1.16, 1.18, 1.0),
        "dye_polygons": [
            {"obj": "Barbarian_Head", "keep": "non_skin", "flat": (0.46, 0.48, 0.14)},
            {"obj": "Barbarian_Body", "keep": "non_skin", "flat": (0.46, 0.48, 0.14)},
            {"obj": "Barbarian_ArmLeft", "keep": "non_skin", "flat": (0.44, 0.46, 0.13)},
            {"obj": "Barbarian_ArmRight", "keep": "non_skin", "flat": (0.44, 0.46, 0.13)},
        ],
        "restyle": [
            {"obj": "Barbarian_Hat", "flat": (0.15, 0.10, 0.06)},
            {"obj": "Barbarian_Cape", "flat": (0.18, 0.15, 0.08)},
            {"obj": "Barbarian_LegLeft", "val": 1.02, "sat": 0.95},
            {"obj": "Barbarian_LegRight", "val": 1.02, "sat": 0.95},
        ],
        "acc": "hurler",
    },
    {
        "key": "enemy-butcher",
        "glb": ADV_DIR / "Rogue_Hooded.glb",
        "keep": ROGUE_HOODED_BODY + ["Rogue_Cape"],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 168,
        "rot_deg": 180.0,
        "root_scale": (1.12, 1.12, 1.04),
        "restyle": [
            {"obj": "Rogue_Head_Hooded", "flat": (0.09, 0.085, 0.11)},
            {"obj": "Rogue_Body", "flat": (0.20, 0.14, 0.10)},
            {"obj": "Rogue_ArmLeft", "flat": (0.24, 0.17, 0.13)},
            {"obj": "Rogue_ArmRight", "flat": (0.24, 0.17, 0.13)},
            {"obj": "Rogue_LegLeft", "flat": (0.14, 0.11, 0.10)},
            {"obj": "Rogue_LegRight", "flat": (0.14, 0.11, 0.10)},
            {"obj": "Rogue_Cape", "flat": (0.30, 0.06, 0.05)},
        ],
        "acc": "butcher",
    },
])

SKIN_PARTS = {
    "Barbarian_Body",
    "Barbarian_Head",
    "Barbarian_ArmLeft",
    "Barbarian_ArmRight",
}


def compute_reference_offsets() -> dict:
    offsets: dict = {}
    scene = reset_scene(128, 128)
    bpy.ops.import_scene.gltf(filepath=str(ADV_DIR / "Knight.glb"))
    arm = find_armature()
    apply_action(arm, "Idle")
    scene.frame_set(1)
    bpy.context.view_layer.update()
    objs = {o.name.split(".")[0]: o for o in scene.objects if o.type == "MESH"}
    offsets["sword_r"] = compute_weapon_bone_offset(objs["1H_Sword"], arm)
    offsets["shield_l"] = compute_weapon_bone_offset(objs["Round_Shield"], arm)

    scene = reset_scene(128, 128)
    bpy.ops.import_scene.gltf(filepath=str(ADV_DIR / "Mage.glb"))
    arm = find_armature()
    apply_action(arm, "Idle")
    scene.frame_set(1)
    bpy.context.view_layer.update()
    objs = {o.name.split(".")[0]: o for o in scene.objects if o.type == "MESH"}
    offsets["staff_r"] = compute_weapon_bone_offset(objs["2H_Staff"], arm)
    return offsets


def obj_by_base(scene: bpy.types.Scene, name: str):
    return next((o for o in scene.objects if o.name.split(".")[0] == name and not o.hide_render), None)


def mesh_world_points(ob: bpy.types.Object) -> list[Vector]:
    deps = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(deps)
    me = ev.to_mesh()
    pts = [ev.matrix_world @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    return pts


def add_staff_gem(
    gem_spec: dict,
    arm: bpy.types.Object,
    root: bpy.types.Object,
    staff_ob: bpy.types.Object | None,
    key: str,
) -> None:
    if staff_ob is None or not staff_ob.data.materials:
        return
    col = gem_spec["color"]
    mode = gem_spec.get("mode", "uv_green")
    if mode == "far_tip":
        pts = mesh_world_points(staff_ob)
        hand_w = (arm.matrix_world @ arm.pose.bones["handslot.r"].matrix).translation
        tip_w = max(pts, key=lambda p: (p - hand_w).length)
        r = float(gem_spec.get("radius", 0.13))
        d = (tip_w - hand_w).normalized()
        gem_w = tip_w - d * (r * 0.45)
    else:
        me = staff_ob.data
        img = staff_ob.data.materials[0].node_tree.nodes["Image Texture"].image
        w, h = img.size
        import numpy as np

        arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
        uv = me.uv_layers.active.data
        gidx: set[int] = set()
        for poly in me.polygons:
            u = sum(uv[li].uv.x for li in poly.loop_indices) / len(poly.loop_indices)
            v = sum(uv[li].uv.y for li in poly.loop_indices) / len(poly.loop_indices)
            r, g, b = (float(x) for x in arr[int((v % 1) * h), int((u % 1) * w), :3])
            if g > r * 1.4 and g > b * 1.25 and g > 0.3:
                gidx.update(poly.vertices)
        gpts = [staff_ob.matrix_world @ me.vertices[i].co for i in gidx]
        gpts.sort(key=lambda p: p.z, reverse=True)
        cluster = [p for p in gpts if (p - gpts[0]).length < 0.8]
        gem_w = sum(cluster, Vector((0.0, 0.0, 0.0))) / len(cluster)
        dists = sorted((p - gem_w).length for p in cluster)
        r_med = dists[len(dists) // 2]
        r = min(max(dists) * 1.02, r_med * 1.30)

    mat = make_solid_material(
        f"gem_mat_{key}",
        (col[0] * 0.45, col[1] * 0.45, col[2] * 0.45),
        roughness=0.3,
        metallic=0.05,
        emit=col,
        emit_strength=float(gem_spec.get("strength", 1.0)),
    )
    bm = bmesh.new()
    bm_ellipsoid(bm, (0.0, 0.0, 0.0), (r, r, r), 0, subdiv=3)
    bone = "handslot.r"
    c_mat, _, _, _ = model_basis_world(root)
    bh = (arm.matrix_world @ arm.pose.bones[bone].matrix).translation
    local_off = c_mat.inverted() @ (gem_w - bh)
    place_bmesh_on_bone(bm, [mat], f"acc_gem_{key}", arm, root, bone, tuple(local_off))


def _bm_local_point(arm: bpy.types.Object, root: bpy.types.Object, bone_name: str) -> Vector:
    """骨骼头在模型局部 (left, up, front) 坐标系中的位置，用于把世界参照点换算成骨骼相对坐标。"""
    c_mat, _, _, _ = model_basis_world(root)
    return c_mat.inverted() @ (arm.matrix_world @ arm.pose.bones[bone_name].matrix).translation


def _bm_fan_wing(center: tuple[float, float, float], boundary: list[tuple[float, float, float]], mats_cycle: list[int]) -> bmesh.types.BMesh:
    """以中心点扇形三角化翼膜；boundary 按轮廓顺序给出，多材质交替形成低模切面色块。"""
    bm = bmesh.new()
    cv = bm.verts.new(center)
    pv = [bm.verts.new(p) for p in boundary]
    n = len(pv)
    for i in range(n):
        f = bm.faces.new((cv, pv[i], pv[(i + 1) % n]))
        f.material_index = mats_cycle[i % len(mats_cycle)]
    return bm


def build_accessories(spec: dict, scene: bpy.types.Scene, arm: bpy.types.Object, root: bpy.types.Object, external_staff: list) -> None:
    key = spec["key"]
    kind = spec.get("acc")
    steel_dark = make_solid_material(f"acc_steel_dark_{key}", (0.22, 0.24, 0.30), roughness=0.45, metallic=0.4)
    iron_dark = make_solid_material(f"acc_iron_dark_{key}", (0.24, 0.23, 0.26), roughness=0.48, metallic=0.4)
    gold = make_solid_material(f"acc_gold_{key}", (0.86, 0.66, 0.28), roughness=0.35, metallic=0.55)
    ivory_cloth = make_solid_material(f"acc_ivory_{key}", (0.89, 0.84, 0.70), roughness=0.85)
    bone_mat = make_solid_material(f"acc_bone_{key}", (0.86, 0.79, 0.63), roughness=0.62)
    wood_mat = make_solid_material(f"acc_wood_{key}", (0.36, 0.23, 0.13), roughness=0.8)
    steel_bright = make_solid_material(f"acc_steel_bright_{key}", (0.64, 0.68, 0.78), roughness=0.34, metallic=0.5)
    crimson_mat = make_solid_material(f"acc_crimson_{key}", (0.80, 0.06, 0.10), roughness=0.78)
    gold_trim_mat = make_solid_material(f"acc_gold_bright_{key}", (0.96, 0.70, 0.20), roughness=0.32, metallic=0.5)

    if kind == "warrior":
        bm = bmesh.new()
        for s in (-1.0, 1.0):
            bm_ellipsoid(bm, (s * 0.42, 0.31, -0.01), (0.23, 0.15, 0.29), 0, subdiv=2)
            bm_box(bm, (s * 0.42, 0.19, -0.01), (0.44, 0.055, 0.54), 1)
        place_bmesh_on_bone(bm, [steel_bright, gold_trim_mat], f"acc_pauldron_{key}", arm, root, "chest")
        helm_ob = obj_by_base(scene, "Knight_Helmet")
        c_mat, _, _, _ = model_basis_world(root)
        hbh = (arm.matrix_world @ arm.pose.bones["head"].matrix).translation
        hloc = [c_mat.inverted() @ (p - hbh) for p in mesh_world_points(helm_ob)] if helm_ob else []
        hy_top = max((p.y for p in hloc), default=1.1)
        hz_min = min((p.z for p in hloc), default=-0.4)
        hz_max = max((p.z for p in hloc), default=0.4)
        plume = bmesh.new()
        for i in range(6):
            t = i / 5.0
            zc = hz_min * 0.45 + (hz_max * 0.45 - hz_min * 0.45) * t
            yc = hy_top + 0.02 + 0.07 * math.sin(t * math.pi)
            bm_ellipsoid(plume, (0.0, yc + 0.04, zc), (0.075, 0.23, 0.115), 0, subdiv=2)
        place_bmesh_on_bone(plume, [crimson_mat], f"acc_plume_{key}", arm, root, "head")

    elif kind == "paladin":
        bm = bmesh.new()
        for s in (-1.0, 1.0):
            bm_ellipsoid(bm, (s * 0.43, 0.32, -0.01), (0.24, 0.16, 0.30), 0, subdiv=2)
            bm_box(bm, (s * 0.43, 0.19, -0.01), (0.46, 0.055, 0.56), 1)
            for j in range(3):
                rot_w = Matrix.Rotation(-s * 0.48, 3, "Z")
                bm_box(
                    bm,
                    (s * (0.60 + j * 0.05), 0.45 + j * 0.10, -0.12 + j * 0.12),
                    (0.05, 0.28, 0.11),
                    0,
                    rot_w,
                )
        place_bmesh_on_bone(bm, [gold_trim_mat, gold], f"acc_pauldron_{key}", arm, root, "chest")
        helm_ob = obj_by_base(scene, "Knight_Helmet")
        c_mat, _, _, _ = model_basis_world(root)
        hbh = (arm.matrix_world @ arm.pose.bones["head"].matrix).translation
        hloc = [c_mat.inverted() @ (p - hbh) for p in mesh_world_points(helm_ob)] if helm_ob else []
        hy_top = max((p.y for p in hloc), default=1.2)
        cross = bmesh.new()
        bm_box(cross, (0.0, hy_top + 0.06, 0.06), (0.13, 0.38, 0.12), 0)
        bm_box(cross, (0.0, hy_top + 0.13, 0.06), (0.36, 0.13, 0.12), 0)
        place_bmesh_on_bone(cross, [gold_trim_mat], f"acc_crest_{key}", arm, root, "head")

    elif kind == "mage":
        pass

    elif kind == "priest":
        hood_ob = obj_by_base(scene, "Priest_Hood")
        hpts = mesh_world_points(hood_ob) if hood_ob else []
        c_mat, _, _, _ = model_basis_world(root)
        bh = (arm.matrix_world @ arm.pose.bones["head"].matrix).translation
        hlocal = [c_mat.inverted() @ (p - bh) for p in hpts] if hpts else []
        hx_half = max((abs(p.x) for p in hlocal), default=0.5)
        hy_top = max((p.y for p in hlocal), default=1.05)
        hz_back = min((p.z for p in hlocal), default=-0.5)
        halo_mat = make_solid_material(
            f"acc_halo_mat_{key}", (0.95, 0.76, 0.34), roughness=0.3, metallic=0.4, emit=(1.0, 0.74, 0.30), emit_strength=2.4
        )
        halo = bmesh.new()
        major_r = max(0.32, hx_half * 0.82)
        bm_torus(halo, (0.0, 0.0, 0.0), major_r, 0.042, 0, major_seg=36, minor_seg=8)
        rot_flat = Matrix.Rotation(1.5707963, 3, "X")
        place_bmesh_on_bone(halo, [halo_mat], f"acc_halo_{key}", arm, root, "head", (0.0, hy_top + 0.16, -0.04), rot_flat)

        collar = bmesh.new()
        bm_torus(collar, (0.0, 0.0, 0.0), 0.34, 0.042, 0, major_seg=28, minor_seg=8)
        place_bmesh_on_bone(
            collar, [gold_trim_mat], f"acc_collar_{key}", arm, root, "head", (0.0, 0.06, 0.0), Matrix.Rotation(1.5707963, 3, "X")
        )

    elif kind == "hunter":
        bm = bmesh.new()
        mats: list = []
        qverts = append_gltf_into_bmesh(bm, mats, str(ADV_ASSETS / "quiver.gltf"))
        xs = [v.co.x for v in qverts]
        ys = [v.co.y for v in qverts]
        zs = [v.co.z for v in qverts]
        cx, cy = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5
        z0, z1 = min(zs), max(zs)
        r_q = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))
        q_base = Vector((0.02, -0.26, -0.46))
        m_map = Matrix.Rotation(-0.56, 3, "Z") @ r_q
        for v in qverts:
            v.co = q_base + m_map @ Vector((v.co.x - cx, v.co.y - cy, v.co.z - z0))
        wood_idx = len(mats)
        mats.append(wood_mat)
        feather_idx = len(mats)
        mats.append(ivory_cloth)
        feather_red_idx = len(mats)
        mats.append(crimson_mat)
        z_h = z1 - z0
        for i in range(4):
            dx = -0.06 + i * 0.042
            dy = 0.025 if i % 2 else -0.025
            a = q_base + m_map @ Vector((dx, dy, z_h - 0.20))
            b = q_base + m_map @ Vector((dx, dy, z_h + 0.38))
            bm_cone_between(bm, a, b, 0.020, 0.020, wood_idx, segs=6)
            f0 = q_base + m_map @ Vector((dx, dy, z_h + 0.22))
            f1 = q_base + m_map @ Vector((dx, dy, z_h + 0.38))
            bm_cone_between(bm, f0, f1, 0.058, 0.022, feather_red_idx if i % 2 == 0 else feather_idx, segs=4)
        place_bmesh_on_bone(bm, mats, f"acc_quiver_{key}", arm, root, "chest")

        hood_ob = obj_by_base(scene, "Rogue_Head_Hooded")
        c_mat, _, _, _ = model_basis_world(root)
        hbh = (arm.matrix_world @ arm.pose.bones["head"].matrix).translation
        hl = [c_mat.inverted() @ (p - hbh) for p in mesh_world_points(hood_ob)] if hood_ob else []
        hx_half = max((abs(p.x) for p in hl), default=0.5)
        hy_top = max((p.y for p in hl), default=1.0)
        f0w = Vector((-(hx_half * 0.60), hy_top - 0.34, 0.02))
        f1w = Vector((-(hx_half + 0.36), hy_top + 0.20, -0.12))
        shaft = bmesh.new()
        bm_cone_between(shaft, f0w, f1w, 0.022, 0.016, 0, segs=6)
        axis_dir = (f1w - f0w).normalized()
        rot_v = Vector((0, 1, 0)).rotation_difference(axis_dir).to_matrix()
        vane_center = f0w.lerp(f1w, 0.70)
        bm_ellipsoid(shaft, tuple(vane_center), (0.11, 0.28, 0.04), 1, subdiv=3, rot3=rot_v)
        place_bmesh_on_bone(shaft, [wood_mat, crimson_mat], f"acc_feather_{key}", arm, root, "head")

    elif kind == "hound":
        fox_ob = next(
            o for o in scene.objects if o.type == "MESH" and not o.hide_render and o.name != "Icosphere" and o.data.materials
        )
        pts = mesh_world_points(fox_ob)
        c_mat, left_w, up_w, _ = model_basis_world(root)
        back_dir = (root.matrix_world.to_3x3() @ Vector((0, 1, 0))).normalized()

        def surface_top(p_xy: Vector, rad_xy: float) -> float:
            zs = [
                p.z for p in pts
                if (p.x - p_xy.x) ** 2 + (p.y - p_xy.y) ** 2 <= rad_xy * rad_xy
            ]
            return max(zs) if zs else p_xy.z

        def local_pts(pts_w: list[Vector], bone: str) -> list[Vector]:
            bh = (arm.matrix_world @ arm.pose.bones[bone].matrix).translation
            inv = c_mat.inverted()
            return [inv @ (p - bh) for p in pts_w]

        hip_w = (arm.matrix_world @ arm.pose.bones["b_Hip_01"].matrix).translation
        neck_w = (arm.matrix_world @ arm.pose.bones["b_Neck_04"].matrix).translation
        bm = bmesh.new()
        for i, t in enumerate((0.12, 0.38, 0.64, 0.88)):
            center = hip_w.lerp(neck_w, t)
            ztop = surface_top(Vector((center.x, center.y, center.z)), 8.0)
            b0 = Vector((center.x, center.y, ztop - 3.0))
            b1 = b0 + up_w * (14.5 - i * 1.4) + back_dir * 7.5
            lp = local_pts([b0, b1], "b_Spine02_03")
            bm_cone_between(bm, lp[0], lp[1], 4.5, 0.0, 0, segs=6)
        place_bmesh_on_bone(bm, [bone_mat], f"acc_spikes_{key}", arm, root, "b_Spine02_03")

        horns = bmesh.new()
        bh = (arm.matrix_world @ arm.pose.bones["b_Head_05"].matrix).translation
        for s in (-1.0, 1.0):
            p_xy = bh + left_w * (s * 10.5) - back_dir * 2.0
            ztop = surface_top(p_xy, 7.5)
            b0 = Vector((p_xy.x, p_xy.y, ztop - 2.5))
            b1 = b0 + up_w * 10.5 + left_w * (s * 6.5) - back_dir * 2.5
            b2 = b1 + up_w * 7.5 + left_w * (s * 6.0) - back_dir * 3.0
            lp = local_pts([b0, b1, b2], "b_Head_05")
            bm_cone_between(horns, lp[0], lp[1], 3.8, 2.2, 0, segs=6)
            bm_cone_between(horns, lp[1], lp[2], 2.2, 0.0, 0, segs=6)
        place_bmesh_on_bone(horns, [bone_mat], f"acc_horns_{key}", arm, root, "b_Head_05")

    elif kind == "brute":
        shoulder = bmesh.new()
        bm_ellipsoid(shoulder, (0.62, 0.38, -0.02), (0.26, 0.16, 0.32), 0, subdiv=2)
        bm_box(shoulder, (0.60, 0.25, -0.02), (0.48, 0.055, 0.62), 0)
        for dx, dz in ((-0.14, -0.16), (0.06, 0.0), (0.24, 0.16)):
            bm_cone_between(shoulder, (0.60 + dz * 0.3, 0.50, dx), (0.84 + dz * 0.3, 0.92, dx + dz * 0.5), 0.08, 0.0, 1, segs=6)
        place_bmesh_on_bone(shoulder, [iron_dark, bone_mat], f"acc_pauldron_{key}", arm, root, "chest")
        spikes = bmesh.new()
        for y, z, ln in ((-0.04, -0.38, 0.28), (0.22, -0.40, 0.32), (0.48, -0.36, 0.28)):
            bm_cone_between(spikes, (0.0, y, z), (0.0, y + ln, z - 0.24), 0.08, 0.0, 0, segs=6)
        place_bmesh_on_bone(spikes, [bone_mat], f"acc_backspikes_{key}", arm, root, "chest")
        tusks = bmesh.new()
        for s in (-1.0, 1.0):
            bm_cone_between(tusks, (s * 0.27, 0.02, 0.38), (s * 0.34, 0.30, 0.52), 0.055, 0.012, 0, segs=6)
        place_bmesh_on_bone(tusks, [bone_mat], f"acc_tusks_{key}", arm, root, "head")

    elif kind == "charger":
        pads = bmesh.new()
        for s in (-1.0, 1.0):
            bm_ellipsoid(pads, (s * 0.35, 0.29, -0.01), (0.17, 0.10, 0.22), 0, subdiv=2)
        place_bmesh_on_bone(pads, [iron_dark], f"acc_pauldron_{key}", arm, root, "chest")

        horns = bmesh.new()
        bh = (arm.matrix_world @ arm.pose.bones["head"].matrix).translation
        c_mat, left_w, up_w, front_w = model_basis_world(root)
        for s in (-1.0, 1.0):
            b0 = bh + left_w * (s * 0.58) + up_w * 0.96 + front_w * 0.04
            b1 = b0 + left_w * (s * 0.26) + up_w * 0.18
            b2 = b1 + left_w * (s * 0.15) + up_w * 0.30 + front_w * 0.08
            inv = c_mat.inverted()
            lp = [inv @ (p - bh) for p in (b0, b1, b2)]
            bm_cone_between(horns, lp[0], lp[1], 0.085, 0.055, 0, segs=7)
            bm_cone_between(horns, lp[1], lp[2], 0.055, 0.0, 0, segs=7)
        place_bmesh_on_bone(horns, [bone_mat], f"acc_horns_{key}", arm, root, "head")

    elif kind == "bulwark":
        plates = bmesh.new()
        for sg in (-1.0, 1.0):
            bm_box(plates, (sg * 0.38, 0.28, 0.0), (0.36, 0.14, 0.44), 0)
            bm_cone_between(plates, (sg * 0.40, 0.32, 0.0), (sg * 0.58, 0.44, 0.0), 0.06, 0.01, 1, segs=6)
        bm_box(plates, (0.0, 0.06, 0.30), (0.10, 0.40, 0.05), 1)
        bm_box(plates, (0.0, 0.12, 0.30), (0.30, 0.09, 0.05), 1)
        place_bmesh_on_bone(plates, [iron_dark, steel_bright], f"acc_bulwark_{key}", arm, root, "chest")

    elif kind == "bomber":
        barrel_wood = make_solid_material(f"barrel_wood_{key}", (0.42, 0.18, 0.05), roughness=0.75)
        spark_mat = make_solid_material(f"spark_{key}", (1.0, 0.5, 0.1), emit=(1.0, 0.55, 0.12), emit_strength=4.0)
        bm_bar = bmesh.new()
        bm_cone_between(bm_bar, (0.0, -0.22, -0.30), (0.0, 0.24, -0.30), 0.22, 0.20, 0, segs=12)
        for y_hoop in (-0.12, 0.13):
            bm_cone_between(bm_bar, (0.0, y_hoop - 0.025, -0.30), (0.0, y_hoop + 0.025, -0.30), 0.232, 0.232, 1, segs=12)
        bm_cone_between(bm_bar, (0.0, 0.24, -0.30), (0.0, 0.36, -0.26), 0.025, 0.012, 1, segs=6)
        place_bmesh_on_bone(bm_bar, [barrel_wood, iron_dark], f"acc_keg_{key}", arm, root, "chest")
        spark = bmesh.new()
        bm_ellipsoid(spark, (0.0, 0.20, 0.45), (0.06, 0.06, 0.06), 0, subdiv=2)
        place_bmesh_on_bone(spark, [spark_mat], f"acc_spark_{key}", arm, root, "chest")

    elif kind == "weaver":
        net_wood = make_solid_material(f"net_wood_{key}", (0.30, 0.34, 0.12), roughness=0.8)
        web_mat = make_solid_material(f"web_mat_{key}", (0.78, 0.86, 0.68), roughness=0.6)
        ring_bm = bmesh.new()
        bm_torus(ring_bm, (0.0, 0.0, 0.0), 0.40, 0.034, 0, major_seg=28, minor_seg=6)
        place_bmesh_on_bone(ring_bm, [net_wood], f"acc_netring_{key}", arm, root, "chest", (0.40, 0.58, -0.10))
        web = bmesh.new()
        for ang in (0.0, math.pi / 3, (2 * math.pi) / 3):
            dx, dy = math.cos(ang) * 0.38, math.sin(ang) * 0.38
            bm_cone_between(web, (0.40 - dx, 0.58 - dy, -0.10), (0.40 + dx, 0.58 + dy, -0.10), 0.011, 0.011, 0, segs=5)
        place_bmesh_on_bone(web, [web_mat], f"acc_web_{key}", arm, root, "chest")

    elif kind == "frostcaster":
        ice_mat = make_solid_material(f"ice_mat_{key}", (0.35, 0.78, 1.0), roughness=0.25, emit=(0.25, 0.72, 1.0), emit_strength=0.65)
        ice = bmesh.new()
        for sg in (-1.0, 1.0):
            base_x = sg * 0.36
            for k, (oy, oz, h, lean) in enumerate(((0.28, 0.0, 0.34, 0.14), (0.22, 0.12, 0.25, 0.20), (0.22, -0.12, 0.27, 0.18))):
                bm_cone_between(ice, (base_x, oy, oz), (base_x + sg * lean, oy + h, oz * 1.4), 0.075 - k * 0.012, 0.0, 0, segs=6)
        place_bmesh_on_bone(ice, [ice_mat], f"acc_ice_{key}", arm, root, "chest")

    elif kind == "medic":
        blood_glow = make_solid_material(f"blood_glow_{key}", (0.9, 0.08, 0.16), roughness=0.3, emit=(1.0, 0.10, 0.22), emit_strength=2.2)
        halo = bmesh.new()
        bm_torus(halo, (0.0, 0.0, 0.0), 0.50, 0.038, 0, major_seg=32, minor_seg=8)
        place_bmesh_on_bone(
            halo, [blood_glow], f"acc_bloodhalo_{key}", arm, root, "head",
            (0.0, 0.78, 0.0), Matrix.Rotation(math.radians(90), 3, "X"),
        )
        drops = bmesh.new()
        for ox, oy in ((-0.38, 0.20), (0.38, 0.20), (0.0, 0.34)):
            bm_ellipsoid(drops, (ox, oy, -0.30), (0.08, 0.11, 0.08), 0, subdiv=2)
        place_bmesh_on_bone(drops, [blood_glow], f"acc_blooddrops_{key}", arm, root, "chest")

    elif kind == "necro":
        crown_bone = make_solid_material(f"crown_bone_{key}", (0.82, 0.80, 0.66), roughness=0.65)
        soul_mat = make_solid_material(f"soul_mat_{key}", (0.1, 0.9, 0.65), roughness=0.3, emit=(0.15, 1.0, 0.72), emit_strength=2.6)
        crown = bmesh.new()
        for sg in (-1.0, 1.0):
            bm_cone_between(crown, (sg * 0.24, 0.18, -0.02), (sg * 0.50, 0.52, -0.04), 0.065, 0.0, 0, segs=6)
        bm_cone_between(crown, (0.0, 0.22, -0.06), (0.0, 0.62, -0.10), 0.055, 0.0, 0, segs=6)
        place_bmesh_on_bone(crown, [crown_bone], f"acc_crown_{key}", arm, root, "head")
        souls = bmesh.new()
        for ox, oy, oz in ((-0.68, 0.58, 0.0), (0.68, 0.58, 0.0), (0.0, 0.98, -0.05)):
            bm_ellipsoid(souls, (ox, oy, oz), (0.09, 0.13, 0.09), 0, subdiv=2)
        place_bmesh_on_bone(souls, [soul_mat], f"acc_souls_{key}", arm, root, "chest")

    elif kind == "nightwing":
        wing_main = make_solid_material(f"wing_main_{key}", (0.16, 0.06, 0.56), roughness=0.72)
        wing_accent = make_solid_material(f"wing_accent_{key}", (0.05, 0.26, 0.74), roughness=0.64)
        wing_rib = make_solid_material(f"wing_rib_{key}", (0.58, 0.68, 0.95), roughness=0.5)
        eye_glow = make_solid_material(
            f"eye_glow_{key}", (0.9, 0.1, 0.55), roughness=0.3, emit=(1.0, 0.10, 0.72), emit_strength=4.0
        )
        for s in (-1.0, 1.0):
            boundary = [
                (s * 3.0, 8.0, -14.0),
                (s * 24.0, 30.0, -11.5),
                (s * 54.0, 27.0, -14.0),
                (s * 41.0, 15.0, -14.0),
                (s * 49.0, 4.0, -14.0),
                (s * 35.0, -4.0, -14.0),
                (s * 38.0, -16.0, -14.0),
                (s * 24.0, -13.0, -14.0),
                (s * 24.0, -27.0, -14.0),
                (s * 12.0, -19.0, -14.0),
                (s * 3.0, -11.0, -14.0),
            ]
            wing = _bm_fan_wing((s * 19.0, 4.0, -14.5), boundary, [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0])
            wrist = (s * 24.0, 30.0, -11.5)
            root_top = (s * 3.0, 8.0, -14.0)
            for tip in ((s * 54.0, 27.0, -13.0), (s * 49.0, 4.0, -13.0), (s * 38.0, -16.0, -13.0), (s * 24.0, -27.0, -13.0)):
                bm_cone_between(wing, wrist, tip, 1.35, 0.28, 2, segs=5)
            bm_cone_between(wing, root_top, wrist, 1.7, 1.25, 2, segs=5)
            bm_cone_between(wing, wrist, (s * 28.0, 34.5, -10.5), 0.95, 0.0, 2, segs=5)
            place_bmesh_on_bone(
                wing, [wing_main, wing_accent, wing_rib], f"acc_wing_{'l' if s > 0 else 'r'}_{key}", arm, root, "b_Spine02_03"
            )
        head_b = _bm_local_point(arm, root, "b_Head_05")
        eyes = bmesh.new()
        for s in (-1.0, 1.0):
            p = Vector((s * 3.4, 60.6, 44.0)) - head_b
            bm_ellipsoid(eyes, tuple(p), (2.1, 1.7, 1.6), 0, subdiv=2)
        place_bmesh_on_bone(eyes, [eye_glow], f"acc_eyes_{key}", arm, root, "b_Head_05")

    elif kind == "gargoyle":
        stone_dark = make_solid_material(f"gar_dark_{key}", (0.045, 0.052, 0.075), roughness=0.88)
        stone_panel = make_solid_material(f"gar_panel_{key}", (0.13, 0.15, 0.20), roughness=0.82)
        stone_rib = make_solid_material(f"gar_rib_{key}", (0.17, 0.19, 0.24), roughness=0.76)
        amber = make_solid_material(
            f"gar_amber_{key}", (0.92, 0.40, 0.05), roughness=0.32, emit=(1.0, 0.50, 0.10), emit_strength=4.2
        )
        for s in (-1.0, 1.0):
            # 30° 正交机位下近侧翼在画面左、远侧翼会被头盔挡住：
            # 近侧翼略收窄，远侧翼向前包裹并外扩，正/背面都能读出双翼展开的石像鬼轮廓
            far = s > 0
            kx = 1.24 if far else 0.72
            ky = 1.08 if far else 1.0
            zs = 0.36 if far else 0.0
            boundary = [
                (s * 0.20 * kx, 0.14 * ky, -0.30 + zs),
                (s * 0.78 * kx, 0.98 * ky, -0.40 + zs),
                (s * 1.18 * kx, 1.18 * ky, -0.44 + zs),
                (s * 1.00 * kx, 0.86 * ky, -0.44 + zs),
                (s * 1.22 * kx, 0.60 * ky, -0.44 + zs),
                (s * 0.94 * kx, 0.42 * ky, -0.42 + zs),
                (s * 1.00 * kx, 0.08 * ky, -0.42 + zs),
                (s * 0.72 * kx, 0.00 * ky, -0.40 + zs),
                (s * 0.72 * kx, -0.34 * ky, -0.38 + zs),
                (s * 0.46 * kx, -0.30 * ky, -0.36 + zs),
                (s * 0.18 * kx, -0.16 * ky, -0.30 + zs),
            ]
            wing = _bm_fan_wing(
                (s * 0.42 * kx, 0.32 * ky, -0.46 + zs), boundary, [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0]
            )
            wrist = (s * 0.78 * kx, 0.98 * ky, -0.40 + zs)
            for tip in (
                (s * 1.18 * kx, 1.18 * ky, -0.44 + zs),
                (s * 1.22 * kx, 0.60 * ky, -0.44 + zs),
                (s * 1.00 * kx, 0.08 * ky, -0.42 + zs),
                (s * 0.72 * kx, -0.34 * ky, -0.38 + zs),
            ):
                bm_cone_between(wing, wrist, tip, 0.075, 0.025, 2, segs=5)
            bm_cone_between(wing, (s * 0.20 * kx, 0.14 * ky, -0.30 + zs), wrist, 0.095, 0.065, 2, segs=6)
            bm_cone_between(wing, wrist, (s * 0.86 * kx, 1.08 * ky, -0.42 + zs), 0.055, 0.0, 3, segs=5)
            bm_cone_between(
                wing,
                (s * 0.50 * kx, 0.48 * ky, -0.47 + zs),
                (s * 0.86 * kx, 0.80 * ky, -0.47 + zs),
                0.03,
                0.012,
                3,
                segs=5,
            )
            place_bmesh_on_bone(
                wing, [stone_dark, stone_panel, stone_rib, amber], f"acc_wing_{'l' if s > 0 else 'r'}_{key}", arm, root, "chest"
            )
        shoulders = bmesh.new()
        for s in (-1.0, 1.0):
            bm_ellipsoid(shoulders, (s * 0.48, 0.22, -0.02), (0.20, 0.16, 0.25), 0, subdiv=2)
            bm_cone_between(shoulders, (s * 0.52, 0.32, 0.0), (s * 0.74, 0.60, -0.02), 0.075, 0.0, 1, segs=6)
        bm_ellipsoid(shoulders, (0.0, 0.08, 0.385), (0.105, 0.145, 0.055), 2, subdiv=2)
        bm_cone_between(shoulders, (-0.08, 0.02, 0.39), (-0.25, -0.11, 0.32), 0.035, 0.012, 2, segs=5)
        bm_cone_between(shoulders, (0.08, 0.02, 0.39), (0.24, -0.09, 0.32), 0.035, 0.012, 2, segs=5)
        place_bmesh_on_bone(
            shoulders, [stone_dark, stone_rib, amber], f"acc_shoulders_{key}", arm, root, "chest"
        )
        bh = (arm.matrix_world @ arm.pose.bones["head"].matrix).translation
        c_mat, left_w, up_w, front_w = model_basis_world(root)
        inv = c_mat.inverted()
        horns = bmesh.new()
        for s in (-1.0, 1.0):
            b0 = bh + left_w * (s * 0.36) + up_w * 1.02 + front_w * 0.10
            b1 = b0 + left_w * (s * 0.22) + up_w * 0.18 + front_w * 0.02
            b2 = b1 + left_w * (s * 0.10) + up_w * 0.28 - front_w * 0.08
            lp = [inv @ (p - bh) for p in (b0, b1, b2)]
            bm_cone_between(horns, lp[0], lp[1], 0.10, 0.075, 0, segs=7)
            bm_cone_between(horns, lp[1], lp[2], 0.075, 0.0, 1, segs=7)
        place_bmesh_on_bone(horns, [stone_rib, amber], f"acc_horns_{key}", arm, root, "head")
        eyes = bmesh.new()
        # 头盔可见眼缝位于骨骼局部 (-0.36, 0.67, 0.65)，在其前方嵌一枚琥珀发光眼
        bm_ellipsoid(eyes, (-0.35, 0.665, 0.69), (0.095, 0.052, 0.036), 0, subdiv=2)
        bm_ellipsoid(eyes, (0.02, 0.70, 0.60), (0.06, 0.035, 0.03), 0, subdiv=1)
        place_bmesh_on_bone(eyes, [amber], f"acc_eyes_{key}", arm, root, "head")

    elif kind == "hurler":
        belly_mat = make_solid_material(f"hurler_belly_{key}", (0.42, 0.40, 0.10), roughness=0.8)
        acid = make_solid_material(
            f"hurler_acid_{key}", (0.38, 0.78, 0.08), roughness=0.3, emit=(0.55, 1.0, 0.12), emit_strength=3.2
        )
        burlap = make_solid_material(f"hurler_burlap_{key}", (0.30, 0.24, 0.12), roughness=0.86)
        rope = make_solid_material(f"hurler_rope_{key}", (0.50, 0.38, 0.20), roughness=0.82)
        belly = bmesh.new()
        bm_ellipsoid(belly, (0.0, 0.16, 0.22), (0.42, 0.38, 0.30), 0, subdiv=3)
        for p, rr in (
            ((0.18, 0.28, 0.49), (0.065, 0.075, 0.045)),
            ((0.02, 0.06, 0.515), (0.075, 0.055, 0.045)),
            ((-0.13, 0.11, 0.495), (0.055, 0.055, 0.04)),
        ):
            bm_ellipsoid(belly, p, rr, 1, subdiv=2)
        place_bmesh_on_bone(belly, [belly_mat, acid], f"acc_belly_{key}", arm, root, "spine")
        sack = bmesh.new()
        bm_ellipsoid(sack, (-0.48, 0.18, -0.38), (0.36, 0.42, 0.30), 0, subdiv=3)
        bm_cone_between(sack, (-0.48, 0.50, -0.38), (-0.48, 0.72, -0.36), 0.13, 0.06, 0, segs=8)
        bm_torus(sack, (-0.48, 0.60, -0.37), 0.085, 0.03, 1, major_seg=18, minor_seg=6)
        bm_cone_between(sack, (-0.48, 0.58, -0.36), (-0.66, 0.98, -0.32), 0.045, 0.015, 2, segs=6)
        for p, rr in (
            ((-0.66, 0.20, -0.18), (0.10, 0.14, 0.10)),
            ((-0.58, 0.42, -0.18), (0.075, 0.085, 0.07)),
            ((-0.70, 0.02, -0.30), (0.06, 0.09, 0.06)),
        ):
            bm_ellipsoid(sack, p, rr, 1, subdiv=2)
        place_bmesh_on_bone(sack, [burlap, acid, rope], f"acc_sack_{key}", arm, root, "chest")
        mask = bmesh.new()
        bm_cone_between(mask, (-0.08, 0.20, 0.46), (-0.03, 0.15, 0.88), 0.13, 0.08, 0, segs=8)
        bm_cone_between(mask, (-0.03, 0.15, 0.86), (0.02, -0.02, 1.22), 0.082, 0.015, 0, segs=8)
        # 护目镜片贴在 3/4 侧脸上（射线实测可见眼面约 x=-0.25, y=0.35, z=0.51），暗铁镜框 + 酸绿发光镜片
        for ox, oy, oz, rr in ((-0.25, 0.36, 0.52, 0.09), (0.02, 0.34, 0.48, 0.085)):
            bm_ellipsoid(mask, (ox, oy, oz - 0.02), (rr + 0.03, rr + 0.03, 0.04), 1, subdiv=2)
            bm_ellipsoid(mask, (ox, oy, oz + 0.02), (rr, rr, 0.045), 2, subdiv=2)
        place_bmesh_on_bone(mask, [bone_mat, iron_dark, acid], f"acc_plaguemask_{key}", arm, root, "head")

    elif kind == "butcher":
        canvas = make_solid_material(f"butcher_canvas_{key}", (0.48, 0.38, 0.24), roughness=0.86)
        blood = make_solid_material(f"butcher_blood_{key}", (0.42, 0.04, 0.05), roughness=0.8)
        iron = make_solid_material(f"butcher_iron_{key}", (0.20, 0.22, 0.28), roughness=0.5, metallic=0.35)
        iron_edge = make_solid_material(f"butcher_edge_{key}", (0.48, 0.51, 0.60), roughness=0.36, metallic=0.45)
        ember = make_solid_material(
            f"butcher_ember_{key}", (0.9, 0.22, 0.06), roughness=0.3, emit=(1.0, 0.26, 0.08), emit_strength=4.0
        )
        apron = bmesh.new()
        bm_box(apron, (0.0, -0.26, 0.24), (0.56, 0.84, 0.055), 0)
        bm_box(apron, (0.16, 0.20, 0.20), (0.06, 0.34, 0.045), 2)
        bm_box(apron, (-0.16, 0.20, 0.20), (0.06, 0.34, 0.045), 2)
        bm_ellipsoid(apron, (0.05, -0.47, 0.275), (0.22, 0.25, 0.016), 1, subdiv=2)
        bm_ellipsoid(apron, (0.18, -0.16, 0.275), (0.075, 0.10, 0.014), 1, subdiv=2)
        place_bmesh_on_bone(apron, [canvas, blood, wood_mat], f"acc_apron_{key}", arm, root, "chest")
        mask = bmesh.new()
        bm_box(mask, (-0.04, 0.43, 0.57), (0.40, 0.44, 0.075), 0)
        bm_box(mask, (-0.04, 0.43, 0.612), (0.05, 0.44, 0.032), 1)
        for s, ox in ((-1.0, -0.15), (1.0, 0.07)):
            bm_box(mask, (ox, 0.50, 0.614), (0.105, 0.040, 0.026), 2)
            bm_ellipsoid(mask, (ox - 0.13, 0.31, 0.61), (0.028, 0.028, 0.02), 1, subdiv=2)
            bm_ellipsoid(mask, (ox + 0.13, 0.31, 0.61), (0.028, 0.028, 0.02), 1, subdiv=2)
        for ox in (-0.12, -0.04, 0.04):
            bm_box(mask, (ox, 0.30, 0.614), (0.028, 0.15, 0.024), 1)
        place_bmesh_on_bone(mask, [iron, iron_edge, ember], f"acc_mask_{key}", arm, root, "head")
        hook = bmesh.new()
        p0 = (-0.24, -0.50, -0.28)
        p1 = (0.76, 0.80, -0.30)
        bm_cone_between(hook, p0, p1, 0.06, 0.055, 0, segs=8)
        curve = [
            ((0.76, 0.80, -0.30), (0.82, 1.08, -0.30), 0.080, 0.072),
            ((0.82, 1.08, -0.30), (1.02, 1.28, -0.30), 0.072, 0.066),
            ((1.02, 1.28, -0.30), (1.28, 1.28, -0.30), 0.066, 0.058),
            ((1.28, 1.28, -0.30), (1.44, 1.08, -0.30), 0.058, 0.048),
            ((1.44, 1.08, -0.30), (1.40, 0.84, -0.30), 0.048, 0.034),
            ((1.40, 0.84, -0.30), (1.26, 0.74, -0.30), 0.034, 0.006),
        ]
        for a, b, r0, r1 in curve:
            bm_cone_between(hook, a, b, r0, r1, 2, segs=8)
            bm_ellipsoid(hook, a, (r0, r0, r0), 2, subdiv=1)
        bm_ellipsoid(hook, (0.78, 0.84, -0.30), (0.12, 0.11, 0.11), 1, subdiv=2)
        bm_ellipsoid(hook, (0.82, 0.97, -0.30), (0.072, 0.065, 0.075), 3, subdiv=2)
        for cx, cy, cz in ((-0.50, -0.24, -0.26), (-0.56, -0.42, -0.22), (-0.49, -0.59, -0.14)):
            bm_torus(hook, (cx, cy, cz), 0.066, 0.020, 1, major_seg=14, minor_seg=6)
        place_bmesh_on_bone(hook, [wood_mat, iron, iron_edge, ember], f"acc_hook_{key}", arm, root, "chest")

    if spec.get("staff_gem"):
        sg = spec["staff_gem"]
        staff_ob = obj_by_base(scene, sg["mesh"])
        add_staff_gem(sg, arm, root, staff_ob, key)
    if spec.get("staff_gem_ext"):
        sg = spec["staff_gem_ext"]
        staff_ob = external_staff[0] if external_staff else None
        add_staff_gem(sg, arm, root, staff_ob, key)


def apply_saved_front_camera(scene: bpy.types.Scene, cam: bpy.types.Camera, key: str) -> None:
    meta_path = ASSETS_SRC / "_frames" / key / "cam_meta.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    cam.data.ortho_scale = float(meta["ortho_scale"])
    cam.location = meta["location"]
    cam.rotation_euler = meta["rotation_euler"]
    bpy.context.view_layer.update()


def prepare_unit(spec: dict, ref_offsets: dict) -> tuple[bpy.types.Scene, bpy.types.Object, bpy.types.Action, bpy.types.Action]:
    scene = reset_scene(RENDER_W, RENDER_H)
    bpy.ops.import_scene.gltf(filepath=str(spec["glb"]))
    arm = find_armature()

    root = bpy.data.objects.new("model_root", None)
    scene.collection.objects.link(root)
    for ob in list(scene.objects):
        if ob != root and ob.parent is None and ob != arm:
            ob.parent = root
    if arm.parent is None:
        arm.parent = root
    root.rotation_mode = "XYZ"
    root.rotation_euler.z = math.radians(spec.get("rot_deg", 0.0))
    rs = spec.get("root_scale")
    if rs:
        root.scale = (rs[0], rs[1], rs[2])

    if spec.get("keep_all"):
        for ob in list(scene.objects):
            if ob.type == "MESH" and (not ob.data.materials or ob.name == "Icosphere"):
                ob.hide_render = True
                ob.hide_viewport = True
    else:
        set_keep_meshes(set(spec["keep"]))

    if spec.get("borrow_hood"):
        mage_head = obj_by_base(scene, "Mage_Head")
        local_mat = mage_head.matrix_local.copy() if mage_head is not None else Matrix.Identity(4)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(ADV_DIR / "Rogue_Hooded.glb"))
        new_objs = [o for o in bpy.data.objects if o not in before]
        hood = next(o for o in new_objs if o.name.split(".")[0] == "Rogue_Head_Hooded")
        hood.modifiers.clear()
        am = hood.modifiers.new("Armature", "ARMATURE")
        am.object = arm
        hood.parent = arm
        hood.parent_type = "OBJECT"
        hood.matrix_parent_inverse = Matrix.Identity(4)
        hood.matrix_basis = local_mat
        hood.name = "Priest_Hood"
        hood.hide_render = False
        hood.hide_viewport = False
        for o in new_objs:
            if o != hood:
                bpy.data.objects.remove(o, do_unlink=True)
        if mage_head is not None:
            mage_head.hide_render = True
            mage_head.hide_viewport = True
        bpy.context.view_layer.update()

    apply_material_tints(val_mul=spec.get("val_mul", 1.0), sat_mul=spec.get("sat_mul", 1.0))



    glow = spec.get("glow_color")
    if glow:
        for mat in bpy.data.materials:
            if mat and mat.name.startswith("Glow") and mat.node_tree:
                bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                if bsdf:
                    if bsdf.inputs.get("Emission Color"):
                        bsdf.inputs["Emission Color"].default_value = (*glow, 1.0)
                    if bsdf.inputs.get("Emission Strength"):
                        bsdf.inputs["Emission Strength"].default_value = 5.0

    if spec.get("skin_tint"):
        st = spec["skin_tint"]
        for ob in scene.objects:
            if ob.type == "MESH" and ob.name.split(".")[0] in SKIN_PARTS:
                tint_object(ob, st)

    if spec.get("whole_tint"):
        wt = spec["whole_tint"]
        for ob in scene.objects:
            if ob.type == "MESH" and not ob.hide_render:
                tint_object(ob, wt)

    for ob_name, rgb in spec.get("obj_tint", {}).items():
        for ob in scene.objects:
            if ob.type == "MESH" and ob.name.split(".")[0] == ob_name:
                tint_object(ob, rgb)

    if spec.get("recolor_uv"):
        for ob in scene.objects:
            if ob.type == "MESH" and not ob.hide_render and ob.data.materials:
                recolor_uv_palette(ob, spec["recolor_uv"])
    for r in spec.get("restyle", []):
        for ob in scene.objects:
            if ob.type == "MESH" and ob.name.split(".")[0] == r["obj"]:
                restyle_object(
                    ob,
                    hue_shift=r.get("hue", 0.0),
                    sat_mul=r.get("sat", 1.0),
                    val_mul=r.get("val", 1.0),
                    mul_rgb=r.get("rgb", (1.0, 1.0, 1.0)),
                    roughness=r.get("rough"),
                    flat_rgb=r.get("flat"),
                )
    if spec.get("restyle_all"):
        ra = spec["restyle_all"]
        for ob in list(scene.objects):
            if ob.type == "MESH" and not ob.hide_render and ob.name != "Icosphere" and ob.data.materials:
                restyle_object(
                    ob,
                    hue_shift=ra.get("hue", 0.0),
                    sat_mul=ra.get("sat", 1.0),
                    val_mul=ra.get("val", 1.0),
                    mul_rgb=ra.get("rgb", (1.0, 1.0, 1.0)),
                    roughness=ra.get("rough"),
                )

    for dr in spec.get("dye_polygons", []):
        for ob in scene.objects:
            if ob.type == "MESH" and ob.name.split(".")[0] == dr["obj"] and not ob.hide_render:
                restyle_polygons(
                    ob,
                    DYE_KEEP_MODES[dr["keep"]],
                    hue_shift=dr.get("hue", 0.0),
                    sat_mul=dr.get("sat", 1.0),
                    val_mul=dr.get("val", 1.0),
                    mul_rgb=dr.get("rgb", (1.0, 1.0, 1.0)),
                    flat_rgb=dr.get("flat"),
                )

    act_idle = apply_action(arm, spec["idle"])
    scene.frame_set(int(act_idle.frame_range[0]) + 2)
    bpy.context.view_layer.update()

    external_staff_objs: list = []
    for filename, bone_name, ref_key in spec.get("weapons", []):
        attached = attach_external_weapon(
            str(SK_ASSETS / filename),
            arm,
            bone_name,
            ref_offsets[ref_key],
        )
        if "Staff" in filename:
            external_staff_objs.extend(attached)
        bpy.context.view_layer.update()

    for wname, wscale in spec.get("weapon_scale", {}).items():
        if abs(wscale - 1.0) < 1e-6:
            continue
        for ob in scene.objects:
            if ob.type == "MESH" and ob.name.split(".")[0] == wname and not ob.hide_render:
                ob.data.transform(Matrix.Diagonal((wscale, wscale, wscale, 1.0)))
    bpy.context.view_layer.update()

    hs = spec.get("head_scale")
    if hs:
        head_names = set(
            spec.get(
                "head_meshes",
                ["Knight_Head", "Knight_Helmet", "Mage_Head", "Mage_Hat", "Rogue_Head_Hooded", "Priest_Hood"],
            )
        )
        piv_w = (arm.matrix_world @ arm.pose.bones["head"].matrix).translation
        mw_scale = Matrix.Translation(piv_w) @ Matrix.Diagonal((hs[0], hs[1], hs[2], 1.0)) @ Matrix.Translation(-piv_w)
        for ob in scene.objects:
            if ob.type == "MESH" and ob.name.split(".")[0] in head_names and not ob.hide_render and ob.data.materials:
                ob.data.transform(ob.matrix_world.inverted() @ mw_scale @ ob.matrix_world)
        bpy.context.view_layer.update()

    build_accessories(spec, scene, arm, root, external_staff_objs)
    bpy.context.view_layer.update()
    if spec.get("cartoon"):
        for ob in scene.objects:
            if ob.type == "MESH" and not ob.hide_render and ob.data.materials:
                for m in ob.data.materials:
                    convert_material_to_cel(m)

    act_run = bpy.data.actions.get(spec["run"])
    if act_run is None:
        raise RuntimeError(f"{spec['key']} 缺少动作 {spec['run']}")
    return scene, arm, act_idle, act_run


def build_camera_for_scale(
    scene: bpy.types.Scene,
    arm: bpy.types.Object,
    act: bpy.types.Action,
    frame_num: float,
    target_h: float,
    c_init: float,
    warm_key: bool = True,
    half_w_budget: float = 110.0,
    hero_light: bool = False,
) -> bpy.types.Camera:
    """闭环迭代 4 次：直接根据渲染出的 alpha 像素缩放正交相机并平移脚底锚点，收敛到目标尺寸。"""
    from blender_common import posed_bounds, visible_character_meshes
    scene.frame_set(int(round(frame_num)))
    bpy.context.view_layer.update()
    lo, hi = posed_bounds(visible_character_meshes(arm))
    mid = (lo + hi) * 0.5
    span = max((hi - lo).x, (hi - lo).y, (hi - lo).z, 0.5)
    initial_ortho = max(span * 3.0, 30.0)
    c_probe = 10.0
    cam, _ = make_ortho_camera(scene, RENDER_W, RENDER_H, c_probe, (RENDER_W / 2, RENDER_H / 2), mid)
    c_init = c_probe * (cam.data.ortho_scale / initial_ortho)
    cam, px_per_m = make_ortho_camera(
        scene, RENDER_W, RENDER_H, c_init, (RENDER_W / 2, RENDER_H / 2), mid
    )
    bpy.data.objects.remove(cam, do_unlink=True)
    cam, px_per_m = make_ortho_camera(
        scene, RENDER_W, RENDER_H, c_init, (RENDER_W / 2, RENDER_H / 2), mid
    )
    if hero_light:
        add_hero_lighting(scene, mid)
    else:
        add_unit_lighting(scene, mid, 2.4)

    tmp_path = str(ASSETS_SRC / "_frames" / "_calibrate.png")
    for _ in range(4):
        scene.frame_set(int(round(frame_num)))
        scene.frame_set(int(round(frame_num)), subframe=frame_num - int(frame_num))
        bpy.context.view_layer.update()
        scene.render.filepath = tmp_path
        bpy.ops.render.render(write_still=True)
        bb = alpha_bbox(tmp_path)
        if bb is None:
            raise RuntimeError("渲染结果为空白（alpha 全 0），检查模型或材质设置")
        left, top, right, bot, foot_cx = bb
        h_px = max(1.0, float(bot - top))
        k = min(
            target_h / h_px,
            half_w_budget / max(1.0, foot_cx - float(left)),
            half_w_budget / max(1.0, float(right) - foot_cx),
        )
        # 缩放相机正交视野（ortho_scale 与目标尺寸成反比）
        cam.data.ortho_scale = cam.data.ortho_scale / k
        px_per_m = RENDER_W / cam.data.ortho_scale
        # 缩放后原脚底像素位置的理论新位置（围绕画面中心缩放）
        pred_x = RENDER_W / 2.0 + (foot_cx - RENDER_W / 2.0) * k
        pred_y = RENDER_H / 2.0 + (bot - RENDER_H / 2.0) * k
        target_pre_x = RENDER_W - FEET_X_PX
        dx_need = target_pre_x - pred_x
        dy_need = FEET_Y_PX - pred_y
        cam_rot = cam.matrix_world.to_3x3()
        right = (cam_rot @ Vector((1, 0, 0))).normalized()
        up = (cam_rot @ Vector((0, 1, 0))).normalized()
        cam.location = cam.location - right * (dx_need / px_per_m) + up * (dy_need / px_per_m)
        bpy.context.view_layer.update()

    scene.render.filepath = tmp_path
    scene.frame_set(int(round(frame_num)))
    bpy.context.view_layer.update()
    bpy.ops.render.render(write_still=True)
    bb = alpha_bbox(tmp_path)
    print(f"  calibrated target_h={target_h} final_bbox={bb}", flush=True)
    return cam


def render_frames_sequence(
    scene: bpy.types.Scene,
    arm: bpy.types.Object,
    frame_entries: list[tuple[bpy.types.Action, float]],
    out_dir: pathlib.Path,
) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    cur_action = None
    for idx, (act_obj, fnum) in enumerate(frame_entries):
        if act_obj != cur_action:
            apply_action(arm, act_obj.name)
            cur_action = act_obj
        scene.frame_set(int(fnum))
        sub = fnum - int(fnum)
        if abs(sub) > 1e-3:
            scene.frame_set(int(fnum), subframe=sub)
        bpy.context.view_layer.update()
        scene.render.filepath = str(out_dir / f"f{idx:02d}.png")
        bpy.ops.render.render(write_still=True)


def render_frames_with_safety_fit(
    scene: bpy.types.Scene,
    cam: bpy.types.Camera,
    arm: bpy.types.Object,
    frame_entries: list[tuple[bpy.types.Action, float]],
    out_dir: pathlib.Path,
    bounds: tuple[float, float, float, float] = (18.0, 10.0, 238.0, 278.0),
) -> None:
    """先渲染再实测原图 alpha 联合包围盒，超出安全框则围绕待机脚底锚点 (128,248) 缩放相机并重渲，保证 PIL fit_k=1。"""
    ax, ay = 128.0, 248.0
    for _ in range(4):
        render_frames_sequence(scene, arm, frame_entries, out_dir)
        boxes = []
        for i in range(len(frame_entries)):
            bb = alpha_bbox(str(out_dir / f"f{i:02d}.png"))
            if bb is not None:
                boxes.append(bb[:4])
        if not boxes:
            return
        ux0 = min(b[0] for b in boxes)
        uy0 = min(b[1] for b in boxes)
        ux1 = max(b[2] for b in boxes)
        uy1 = max(b[3] for b in boxes)
        l, t, r, b_bot = bounds
        k = min(
            1.0,
            (ax - l) / max(1.0, ax - ux0) if ux0 < ax else 1.0,
            (r - ax) / max(1.0, ux1 - ax) if ux1 > ax else 1.0,
            (ay - t) / max(1.0, ay - uy0) if uy0 < ay else 1.0,
            (b_bot - ay) / max(1.0, uy1 - ay) if uy1 > ay else 1.0,
        )
        print(f"  safety fit {out_dir.name}: union={(ux0, uy0, ux1, uy1)} k={k:.3f}", flush=True)
        if k >= 0.998:
            return
        cam.data.ortho_scale = cam.data.ortho_scale / k
        px_per_m = RENDER_W / cam.data.ortho_scale
        pred_x = RENDER_W / 2.0 + (ax - RENDER_W / 2.0) * k
        pred_y = RENDER_H / 2.0 + (ay - RENDER_H / 2.0) * k
        dx_need = ax - pred_x
        dy_need = ay - pred_y
        cam_rot = cam.matrix_world.to_3x3()
        right = (cam_rot @ Vector((1, 0, 0))).normalized()
        up = (cam_rot @ Vector((0, 1, 0))).normalized()
        cam.location = cam.location - right * (dx_need / px_per_m) + up * (dy_need / px_per_m)
        bpy.context.view_layer.update()
    render_frames_sequence(scene, arm, frame_entries, out_dir)


def render_unit(spec: dict, ref_offsets: dict, preview_only: bool) -> None:
    scene, arm, act_idle, act_run = prepare_unit(spec, ref_offsets)
    start_idle = float(act_idle.frame_range[0]) + 2.0
    build_camera_for_scale(
        scene,
        arm,
        act_idle,
        start_idle,
        float(spec["target_h"]),
        c_init=90.0,
        hero_light=bool(spec.get("cartoon", False)),
    )

    out_dir = ASSETS_SRC / "_frames" / spec["key"]
    out_dir.mkdir(parents=True, exist_ok=True)

    if preview_only:
        scene.frame_set(int(round(start_idle)))
        bpy.context.view_layer.update()
        scene.render.filepath = str(ASSETS_SRC / "_preview" / f"{spec['key']}.png")
        bpy.ops.render.render(write_still=True)
        bb = alpha_bbox(scene.render.filepath)
        print(f"preview {spec['key']}: bbox={bb}", flush=True)
        return

    idle_frames: list[float] = []
    n = 8
    if spec.get("idle_pingpong"):
        seq = [0, 1, 2, 3, 4, 3, 2, 1]
        s0, e0 = float(act_idle.frame_range[0]), float(act_idle.frame_range[1])
        span = (e0 - s0) * float(spec.get("idle_span", 1.0))
        for idx in seq:
            idle_frames.append(s0 + span * (idx / 4.0))
    else:
        span_ratio = float(spec.get("idle_span", 1.0))
        s0, e0 = float(act_idle.frame_range[0]), float(act_idle.frame_range[1])
        span = (e0 - s0) * span_ratio
        for i in range(n):
            idle_frames.append(s0 + span * (i / n))

    rs0, re0 = float(act_run.frame_range[0]), float(act_run.frame_range[1])
    rspan = re0 - rs0
    run_frames = [rs0 + rspan * (i / n) for i in range(n)]

    all_frames = [(act_idle, fnum) for fnum in idle_frames] + [(act_run, fnum) for fnum in run_frames]
    render_frames_with_safety_fit(scene, scene.camera, arm, all_frames, out_dir)
    cam_obj = scene.camera
    meta = {
        "ortho_scale": float(cam_obj.data.ortho_scale),
        "location": [float(v) for v in cam_obj.location],
        "rotation_euler": [float(v) for v in cam_obj.rotation_euler],
    }
    (out_dir / "cam_meta.json").write_text(json.dumps(meta), encoding="utf-8")

    print(f"done {spec['key']} -> {out_dir} (16 frames)", flush=True)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview-only", action="store_true")
    parser.add_argument("--only", type=str, default="")
    args = parser.parse_args(argv)

    (ASSETS_SRC / "_frames").mkdir(parents=True, exist_ok=True)
    (ASSETS_SRC / "_preview").mkdir(parents=True, exist_ok=True)
    ref_offsets = compute_reference_offsets()

    only = {s for s in args.only.split(",") if s}
    for spec in UNITS:
        if only and spec["key"] not in only:
            continue
        render_unit(spec, ref_offsets, args.preview_only)


if __name__ == "__main__":
    main()
