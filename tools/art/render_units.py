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
    attach_object_world,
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

ROGUE_BODY = [
    "Rogue_ArmLeft",
    "Rogue_ArmRight",
    "Rogue_Body",
    "Rogue_Head",
    "Rogue_LegLeft",
    "Rogue_LegRight",
]

KNIGHT_UNHELMETED_BODY = [
    "Knight_ArmLeft",
    "Knight_ArmRight",
    "Knight_Body",
    "Knight_Head",
    "Knight_LegLeft",
    "Knight_LegRight",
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

# 第二批扩充怪物（总数 15 种）：夜翼蝠 / 石像鬼 / 腐尸投手 / 钩魂屠夫（另追加荒野弩手，共 16 种）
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
    {
        "key": "enemy-archer",
        "glb": ADV_DIR / "Rogue_Hooded.glb",
        "keep": ROGUE_HOODED_BODY + ["Rogue_Cape", "2H_Crossbow"],
        "cartoon": True,
        "idle": "2H_Ranged_Aiming",
        "run": "Running_A",
        "target_h": 178,
        "rot_deg": 180.0,
        "root_scale": (1.06, 1.06, 1.0),
        "dye_polygons": [
            {"obj": "Rogue_Head_Hooded", "keep": "skin", "flat": (0.74, 0.52, 0.12)},
            {"obj": "Rogue_Body", "keep": "skin", "flat": (0.22, 0.17, 0.10)},
            {"obj": "Rogue_ArmLeft", "keep": "skin", "flat": (0.26, 0.20, 0.12)},
            {"obj": "Rogue_ArmRight", "keep": "skin", "flat": (0.26, 0.20, 0.12)},
        ],
        "restyle": [
            {"obj": "Rogue_Cape", "flat": (0.06, 0.27, 0.34)},
            {"obj": "Rogue_LegLeft", "flat": (0.13, 0.11, 0.09)},
            {"obj": "Rogue_LegRight", "flat": (0.13, 0.11, 0.09)},
        ],
        "acc": "archer",
    },
])

# 第三批新增职业：萨满 / 恶魔猎手 / 武僧
UNITS.extend([
    {
        "key": "hero-shaman",
        "glb": ADV_DIR / "Barbarian.glb",
        "keep": BARB_BODY + ["Barbarian_Cape"],
        "weapons": [("Skeleton_Staff.gltf", "handslot.r", "staff_r", {"shaft_dir": (-0.32, 0.92, -0.12), "grip_shift": 0.26, "width_dir": (0.3, 0.0, 1.0)})],
        "staff_gem_ext": {"mode": "far_tip", "color": (0.10, 0.62, 0.95), "strength": 1.15, "radius": 0.15},
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 192,
        "rot_deg": 180.0,
        "dye_polygons": [
            {"obj": "Barbarian_Body", "keep": "skin", "flat": (0.06, 0.52, 0.74)},
            {"obj": "Barbarian_ArmLeft", "keep": "skin", "flat": (0.06, 0.50, 0.70)},
            {"obj": "Barbarian_ArmRight", "keep": "skin", "flat": (0.06, 0.50, 0.70)},
            {"obj": "Barbarian_LegLeft", "keep": "skin", "flat": (0.035, 0.24, 0.30)},
            {"obj": "Barbarian_LegRight", "keep": "skin", "flat": (0.035, 0.24, 0.30)},
        ],
        "restyle": [
            {"obj": "Barbarian_Cape", "flat": (0.035, 0.36, 0.42)},
        ],
        "acc": "shaman",
        "portrait_square": True,
    },
    {
        "key": "hero-demon-hunter",
        "glb": ADV_DIR / "Knight.glb",
        "keep": KNIGHT_UNHELMETED_BODY + ["Knight_Cape"],
        "cartoon": True,
        "idle": "Unarmed_Idle",
        "run": "Running_A",
        "target_h": 192,
        "rot_deg": 180.0,
        "restyle": [
            {"obj": "Knight_Body", "flat": (0.045, 0.060, 0.050)},
            {"obj": "Knight_ArmLeft", "flat": (0.055, 0.085, 0.062)},
            {"obj": "Knight_ArmRight", "flat": (0.055, 0.085, 0.062)},
            {"obj": "Knight_LegLeft", "flat": (0.035, 0.048, 0.040)},
            {"obj": "Knight_LegRight", "flat": (0.035, 0.048, 0.040)},
            {"obj": "Knight_Cape", "flat": (0.06, 0.24, 0.065)},
        ],
        "acc": "demon-hunter",
        "portrait_square": True,
    },
    {
        "key": "hero-monk",
        "glb": ADV_DIR / "Rogue.glb",
        "keep": ROGUE_BODY,
        "cartoon": True,
        "idle": "Unarmed_Idle",
        "run": "Running_A",
        "target_h": 188,
        "rot_deg": 180.0,
        "dye_polygons": [
            {"obj": "Rogue_Body", "keep": "skin", "flat": (0.68, 0.075, 0.04)},
            {"obj": "Rogue_ArmLeft", "keep": "skin", "flat": (0.68, 0.075, 0.04)},
            {"obj": "Rogue_ArmRight", "keep": "skin", "flat": (0.68, 0.075, 0.04)},
            {"obj": "Rogue_LegLeft", "keep": "skin", "flat": (0.075, 0.042, 0.03)},
            {"obj": "Rogue_LegRight", "keep": "skin", "flat": (0.075, 0.042, 0.03)},
        ],
        "acc": "monk",
        "portrait_square": True,
    },
])


# 大关 Boss 独立立牌：与普通怪完全不同的体量、轮廓和材质（不复用 16 种小怪底图）
UNITS.extend([
    {
        "key": "boss-warden",
        "glb": ADV_DIR / "Knight.glb",
        "keep": KNIGHT_BODY + ["Knight_Helmet", "Knight_Cape", "2H_Sword"],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 238,
        "rot_deg": 180.0,
        "root_scale": (1.34, 1.34, 1.28),
        "glow_color": (1.0, 0.48, 0.16),
        "restyle": [
            {"obj": "Knight_Body", "flat": (0.075, 0.072, 0.085)},
            {"obj": "Knight_ArmLeft", "flat": (0.072, 0.068, 0.080)},
            {"obj": "Knight_ArmRight", "flat": (0.072, 0.068, 0.080)},
            {"obj": "Knight_LegLeft", "flat": (0.045, 0.042, 0.052)},
            {"obj": "Knight_LegRight", "flat": (0.045, 0.042, 0.052)},
            {"obj": "Knight_Helmet", "flat": (0.10, 0.085, 0.075)},
            {"obj": "Knight_Cape", "flat": (0.34, 0.05, 0.045)},
            {"obj": "Knight_Head", "flat": (0.08, 0.07, 0.06)},
        ],
        "weapon_scale": {"2H_Sword": 1.22},
        "acc": "boss-warden",
    },
    {
        "key": "boss-magma-lord",
        "glb": ADV_DIR / "Barbarian.glb",
        "keep": BARB_BODY + ["Barbarian_Cape", "2H_Axe"],
        "cartoon": True,
        "idle": "Idle",
        "run": "Running_A",
        "target_h": 224,
        "rot_deg": 180.0,
        "root_scale": (1.46, 1.46, 1.34),
        "glow_color": (1.0, 0.36, 0.05),
        "dye_polygons": [
            {"obj": "Barbarian_Head", "keep": "non_skin", "flat": (0.045, 0.032, 0.030)},
            {"obj": "Barbarian_Body", "keep": "non_skin", "flat": (0.055, 0.036, 0.032)},
            {"obj": "Barbarian_ArmLeft", "keep": "non_skin", "flat": (0.070, 0.040, 0.032)},
            {"obj": "Barbarian_ArmRight", "keep": "non_skin", "flat": (0.070, 0.040, 0.032)},
            {"obj": "Barbarian_LegLeft", "keep": "skin", "flat": (0.040, 0.030, 0.030)},
            {"obj": "Barbarian_LegRight", "keep": "skin", "flat": (0.040, 0.030, 0.030)},
        ],
        "restyle": [
            {"obj": "Barbarian_Cape", "flat": (0.55, 0.07, 0.02)},
            {"obj": "2H_Axe", "flat": (0.12, 0.085, 0.07)},
        ],
        "acc": "boss-magma",
    },
    {
        "key": "boss-frost-lich",
        "glb": SK_DIR / "Skeleton_Mage.glb",
        "keep": [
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
        "target_h": 236,
        "rot_deg": 180.0,
        "root_scale": (1.20, 1.20, 1.34),
        "glow_color": (0.28, 0.82, 1.0),
        "restyle": [
            {"obj": "Skeleton_Mage_Skull", "flat": (0.78, 0.93, 1.0)},
            {"obj": "Skeleton_Mage_Jaw", "flat": (0.74, 0.90, 0.99)},
            {"obj": "Skeleton_Mage_Body", "flat": (0.045, 0.14, 0.30)},
            {"obj": "Skeleton_Mage_ArmLeft", "flat": (0.06, 0.18, 0.36)},
            {"obj": "Skeleton_Mage_ArmRight", "flat": (0.06, 0.18, 0.36)},
            {"obj": "Skeleton_Mage_LegLeft", "flat": (0.03, 0.09, 0.20)},
            {"obj": "Skeleton_Mage_LegRight", "flat": (0.03, 0.09, 0.20)},
        ],
        "staff_gem_ext": {"mode": "far_tip", "color": (0.30, 0.85, 1.0), "strength": 2.2, "radius": 0.27},
        "acc": "boss-frost-lich",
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


def _aimed_weapon_offset(arm: bpy.types.Object, root: bpy.types.Object, bone_name: str, aim: dict) -> Matrix:
    """让外部/自建武器在骨骼头附近按模型局部 (left, up, front) 朝向与横展方向摆放，避免随 1H Idle 水平乱指。"""
    c_mat, _, _, _ = model_basis_world(root)
    pb = arm.pose.bones[bone_name]
    bone_w = arm.matrix_world @ pb.matrix
    z_local = Vector(aim.get("shaft_dir", (0.0, 1.0, 0.0))).normalized()
    ref_x = Vector(aim.get("width_dir", (1.0, 0.0, 0.0)))
    x_local = (ref_x - z_local * ref_x.dot(z_local)).normalized()
    y_local = z_local.cross(x_local).normalized()
    r3 = c_mat.to_3x3()
    x_w = (r3 @ x_local).normalized()
    y_w = (r3 @ y_local).normalized()
    z_w = (r3 @ z_local).normalized()
    if "origin_offset" in aim:
        origin_w = bone_w.translation + r3 @ Vector(aim["origin_offset"])
    else:
        origin_w = bone_w.translation + z_w * float(aim.get("grip_shift", 0.0))
    desired_w = Matrix.Translation(origin_w) @ Matrix((x_w, y_w, z_w)).transposed().to_4x4()
    return bone_w.inverted() @ desired_w


def _bm_ellipse_band(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    rx: float,
    h: float,
    rz: float,
    thick: float,
    mat_index: int,
    seg: int = 36,
) -> None:
    """绕 y_up 轴的椭圆截面环带（截面为矩形厚 thick、高 h），贴合头部/腰部轮廓。"""
    cx, cy, cz = center
    profile = ((-thick * 0.5, -h * 0.5), (thick * 0.5, -h * 0.5), (thick * 0.5, h * 0.5), (-thick * 0.5, h * 0.5))
    rings = []
    for i in range(seg):
        t = 2.0 * math.pi * i / seg
        ct, st = math.cos(t), math.sin(t)
        rings.append([bm.verts.new((cx + (rx + dr) * ct, cy + dy, cz + (rz + dr) * st)) for dr, dy in profile])
    for i in range(seg):
        ni = (i + 1) % seg
        for j in range(4):
            nj = (j + 1) % 4
            f = bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
            f.material_index = mat_index


def _bm_ribbon(bm: bmesh.types.BMesh, p0, p1, width: float, thick: float, mat_index: int) -> None:
    a, b = Vector(p0), Vector(p1)
    d = b - a
    rot = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_matrix()
    bm_box(bm, tuple((a + b) * 0.5), (width, max(d.length, 1e-4), thick), mat_index, rot)


def _bm_extrude_xz(bm: bmesh.types.BMesh, outline_xz: list[tuple[float, float]], half_thick: float, mat_index: int) -> None:
    before = set(bm.faces)
    vf = [bm.verts.new((x, half_thick, z)) for x, z in outline_xz]
    vb = [bm.verts.new((x, -half_thick, z)) for x, z in outline_xz]
    caps = [bm.faces.new(vf), bm.faces.new(list(reversed(vb)))]
    n = len(outline_xz)
    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((vb[i], vb[ni], vf[ni], vf[i]))
    bmesh.ops.triangulate(bm, faces=caps, ngon_method="EAR_CLIP")
    for f in bm.faces:
        if f not in before:
            f.material_index = mat_index


def _local_pts_rel_bone(ob: bpy.types.Object | None, arm: bpy.types.Object, root: bpy.types.Object, bone_name: str) -> list[Vector]:
    if ob is None:
        return []
    c_mat, _, _, _ = model_basis_world(root)
    inv = c_mat.inverted()
    bh = (arm.matrix_world @ arm.pose.bones[bone_name].matrix).translation
    return [inv @ (p - bh) for p in mesh_world_points(ob)]


def _section_band_params(pts_local: list[Vector], y_center: float, tol: float, pad: float) -> tuple[float, float, float]:
    sec = [p for p in pts_local if abs(p.y - y_center) < tol]
    if not sec:
        return 0.52, 0.0, 0.50
    rx = max(abs(p.x) for p in sec) + pad
    zf = max(p.z for p in sec) + pad * 0.5
    zb = min(p.z for p in sec) - pad * 0.5
    return rx, (zf + zb) * 0.5, (zf - zb) * 0.5


def _warglaive_bmesh(fel_glow, dark_iron) -> bmesh.types.BMesh:
    """武器局部坐标（+Z 刃长轴、X 横展、Y 厚度）构建双头弯月战刃。"""
    bm = bmesh.new()
    front_crescent = [
        (0.0, 0.16),
        (-0.14, 0.24), (-0.28, 0.48), (-0.31, 0.80), (-0.27, 1.14),
        (-0.16, 0.90), (-0.08, 0.64), (0.0, 0.56),
        (0.08, 0.64), (0.16, 0.90), (0.27, 1.14),
        (0.31, 0.80), (0.28, 0.48), (0.14, 0.24),
    ]
    _bm_extrude_xz(bm, front_crescent, 0.03, 0)
    bm_cone_between(bm, (0.0, 0.0, -0.26), (0.0, 0.0, 0.24), 0.038, 0.038, 1, segs=10)
    bm_cone_between(bm, (0.0, 0.0, 0.17), (0.0, 0.0, 0.27), 0.08, 0.08, 1, segs=10)
    bm_ellipsoid(bm, (0.0, 0.0, 0.23), (0.065, 0.065, 0.065), 0, subdiv=2)
    return bm


def _attach_sword_space_bmesh(
    bm: bmesh.types.BMesh,
    mats: list,
    name: str,
    arm: bpy.types.Object,
    bone_name: str,
    bone_offset: Matrix,
) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    for poly in mesh.polygons:
        poly.use_smooth = False
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    desired_world = (arm.matrix_world @ arm.pose.bones[bone_name].matrix) @ bone_offset
    return attach_object_world(ob, arm, bone_name, desired_world)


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

    elif kind == "archer":
        amber_cloth = make_solid_material(f"acc_amber_cloth_{key}", (0.86, 0.54, 0.12), roughness=0.82)
        quiver = bmesh.new()
        mats: list = []
        qverts = append_gltf_into_bmesh(quiver, mats, str(ADV_ASSETS / "quiver.gltf"))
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
        ivory_idx = len(mats)
        mats.append(ivory_cloth)
        amber_idx = len(mats)
        mats.append(amber_cloth)
        z_h = z1 - z0
        for i in range(4):
            dx = -0.06 + i * 0.042
            dy = 0.025 if i % 2 else -0.025
            a = q_base + m_map @ Vector((dx, dy, z_h - 0.20))
            b = q_base + m_map @ Vector((dx, dy, z_h + 0.38))
            bm_cone_between(quiver, a, b, 0.020, 0.020, wood_idx, segs=6)
            f0 = q_base + m_map @ Vector((dx, dy, z_h + 0.22))
            f1 = q_base + m_map @ Vector((dx, dy, z_h + 0.38))
            bm_cone_between(quiver, f0, f1, 0.058, 0.022, amber_idx if i % 2 == 0 else ivory_idx, segs=4)
        place_bmesh_on_bone(quiver, mats, f"acc_quiver_{key}", arm, root, "chest")

    elif kind == "shaman":
        cyan_cloth = make_solid_material(f"shaman_cyan_{key}", (0.07, 0.58, 0.80), roughness=0.78)
        ochre_cloth = make_solid_material(f"shaman_ochre_{key}", (0.64, 0.35, 0.06), roughness=0.82)
        cyan_bead = make_solid_material(f"shaman_bead_{key}", (0.10, 0.55, 0.85), roughness=0.3, emit=(0.12, 0.68, 0.95), emit_strength=1.1)

        head_pts = _local_pts_rel_bone(obj_by_base(scene, "Barbarian_Head"), arm, root, "head")
        y_band = 0.62
        rx_h, zc_h, rz_h = _section_band_params(head_pts, y_band, 0.10, 0.035)
        band = bmesh.new()
        _bm_ellipse_band(band, (0.0, y_band, zc_h), rx_h, 0.12, rz_h, 0.05, 0)
        _bm_ellipse_band(band, (0.0, y_band + 0.045, zc_h), rx_h + 0.012, 0.028, rz_h + 0.012, 0.052, 1)
        place_bmesh_on_bone(band, [ochre_cloth, cyan_cloth], f"acc_headband_{key}", arm, root, "head")

        feathers = bmesh.new()
        fmat = [bone_mat, cyan_cloth, ochre_cloth]
        specs_f = [
            ((0.28, y_band + 0.02, -0.34), (0.48, y_band + 0.46, -0.52), 2),
            ((0.36, y_band + 0.01, -0.28), (0.64, y_band + 0.36, -0.40), 0),
            ((-0.32, y_band + 0.02, -0.32), (-0.48, y_band + 0.36, -0.46), 1),
        ]
        for p0, p1, mi in specs_f:
            a, b = Vector(p0), Vector(p1)
            d = (b - a).normalized()
            rot_f = Vector((0, 1, 0)).rotation_difference(d).to_matrix()
            bm_cone_between(feathers, a, b, 0.016, 0.010, 0, segs=6)
            mid = a.lerp(b, 0.72)
            bm_ellipsoid(feathers, tuple(mid), (0.065, (b - a).length * 0.42, 0.026), mi, subdiv=2, rot3=rot_f)
        place_bmesh_on_bone(feathers, fmat, f"acc_feathers_{key}", arm, root, "head")

        arm_l_pts = _local_pts_rel_bone(obj_by_base(scene, "Barbarian_ArmLeft"), arm, root, "chest")
        sh_outer = max((p.x for p in arm_l_pts if 0.06 < p.y < 0.26), default=0.36)
        pad_cx = sh_outer * 0.76
        pauldron = bmesh.new()
        bm_ellipsoid(pauldron, (pad_cx, 0.15, -0.01), (0.20, 0.12, 0.22), 0, subdiv=2)
        bm_cone_between(pauldron, (pad_cx + 0.05, 0.20, 0.10), (pad_cx + 0.24, 0.38, 0.12), 0.045, 0.0, 1, segs=6)
        bm_cone_between(pauldron, (pad_cx + 0.05, 0.20, -0.12), (pad_cx + 0.25, 0.36, -0.14), 0.045, 0.0, 1, segs=6)
        place_bmesh_on_bone(pauldron, [bone_mat, ochre_cloth], f"acc_bonepauldron_{key}", arm, root, "chest")

        charms = bmesh.new()
        for i, (cx, cz) in enumerate(((pad_cx + 0.06, 0.12), (pad_cx + 0.10, 0.0), (pad_cx + 0.04, -0.12))):
            top = (cx, 0.04, cz)
            bot = (cx + 0.02, -0.22 - 0.03 * (i % 2), cz)
            bm_cone_between(charms, top, bot, 0.026, 0.018, 0, segs=6)
            bm_ellipsoid(charms, (cx, 0.01, cz), (0.042, 0.042, 0.042), 2, subdiv=2)
        place_bmesh_on_bone(charms, [bone_mat, ivory_cloth, cyan_bead], f"acc_charms_{key}", arm, root, "chest")

        body_chest_pts = _local_pts_rel_bone(obj_by_base(scene, "Barbarian_Body"), arm, root, "chest")
        _, zc_c, rz_c = _section_band_params(body_chest_pts, -0.02, 0.16, 0.0)
        neck = bmesh.new()
        for ox in (-0.24, -0.12, 0.0, 0.12, 0.24):
            oy = -0.15 + 0.24 * (abs(ox) / 0.24)
            oz = zc_c + rz_c - 0.02 + (0.03 if abs(ox) > 0.1 else 0.06)
            bm_ellipsoid(neck, (ox, oy + 0.05, oz - 0.02), (0.036, 0.036, 0.036), 1, subdiv=1)
            bm_cone_between(neck, (ox, oy + 0.02, oz), (ox, oy - 0.11, oz + 0.02), 0.032, 0.008, 0, segs=6)
        bm_ellipsoid(neck, (0.0, -0.24, zc_c + rz_c + 0.06), (0.055, 0.065, 0.04), 2, subdiv=2)
        place_bmesh_on_bone(neck, [bone_mat, ivory_cloth, cyan_bead], f"acc_necklace_{key}", arm, root, "chest")

    elif kind == "demon-hunter":
        fel_glow = make_solid_material(f"fel_glow_{key}", (0.20, 0.78, 0.06), roughness=0.3, emit=(0.15, 0.78, 0.05), emit_strength=0.9)
        dark_iron = make_solid_material(f"dh_darkiron_{key}", (0.075, 0.095, 0.085), roughness=0.42, metallic=0.45)
        blind_cloth = make_solid_material(f"dh_blindfold_{key}", (0.04, 0.05, 0.045), roughness=0.88)
        horn_mat = make_solid_material(f"dh_horn_{key}", (0.10, 0.11, 0.10), roughness=0.55)

        off_r = _aimed_weapon_offset(arm, root, "handslot.r", {"shaft_dir": (-0.52, 0.85, -0.06), "origin_offset": (-0.05, 0.0, 0.0), "width_dir": (0.0, 0.15, 1.0)})
        off_l = _aimed_weapon_offset(arm, root, "handslot.l", {"shaft_dir": (0.52, 0.85, -0.06), "origin_offset": (0.05, 0.0, 0.0), "width_dir": (0.0, 0.15, 1.0)})
        _attach_sword_space_bmesh(_warglaive_bmesh(fel_glow, dark_iron), [fel_glow, dark_iron], f"acc_warglaive_r_{key}", arm, "handslot.r", off_r)
        _attach_sword_space_bmesh(_warglaive_bmesh(fel_glow, dark_iron), [fel_glow, dark_iron], f"acc_warglaive_l_{key}", arm, "handslot.l", off_l)

        head_pts = _local_pts_rel_bone(obj_by_base(scene, "Knight_Head"), arm, root, "head")
        y_eye = 0.386
        rx_e, zc_e, rz_e = _section_band_params(head_pts, y_eye, 0.10, 0.035)
        blind = bmesh.new()
        _bm_ellipse_band(blind, (0.0, y_eye, zc_e), rx_e, 0.15, rz_e, 0.055, 0)
        z_front_outer = zc_e + rz_e + 0.03
        bm_box(blind, (0.0, y_eye, z_front_outer - 0.025), (0.74, 0.145, 0.055), 0)
        place_bmesh_on_bone(blind, [blind_cloth], f"acc_blindfold_{key}", arm, root, "head")

        knot = bmesh.new()
        bm_box(knot, (0.0, y_eye, z_front_outer + 0.012), (0.085, 0.085, 0.025), 0, Matrix.Rotation(math.radians(45), 3, "Z"))
        zb_back = zc_e - rz_e
        _bm_ribbon(knot, (-0.03, y_eye - 0.02, zb_back - 0.02), (-0.14, y_eye - 0.32, zb_back - 0.12), 0.08, 0.028, 1)
        _bm_ribbon(knot, (0.03, y_eye - 0.02, zb_back - 0.02), (0.15, y_eye - 0.28, zb_back - 0.14), 0.08, 0.028, 1)
        place_bmesh_on_bone(knot, [fel_glow, blind_cloth], f"acc_blindtail_{key}", arm, root, "head")

        horns = bmesh.new()
        for s in (-1.0, 1.0):
            b0 = (s * 0.38, 0.64, -0.06)
            b1 = (s * 0.60, 0.86, -0.10)
            b2 = (s * 0.66, 1.12, -0.02)
            bm_cone_between(horns, b0, b1, 0.105, 0.065, 0, segs=8)
            bm_cone_between(horns, b1, b2, 0.065, 0.0, 0, segs=8)
        place_bmesh_on_bone(horns, [horn_mat], f"acc_horns_{key}", arm, root, "head")

        pads = bmesh.new()
        for s in (-1.0, 1.0):
            bm_ellipsoid(pads, (s * 0.37, 0.15, 0.0), (0.19, 0.10, 0.23), 0, subdiv=2)
            bm_box(pads, (s * 0.50, 0.10, 0.0), (0.035, 0.05, 0.34), 1)
        place_bmesh_on_bone(pads, [dark_iron, fel_glow], f"acc_pauldron_{key}", arm, root, "chest")

        body_pts = _local_pts_rel_bone(obj_by_base(scene, "Knight_Body"), arm, root, "chest")
        _, zc_b, rz_b = _section_band_params(body_pts, 0.0, 0.16, 0.0)
        sigil = bmesh.new()
        bm_box(sigil, (0.0, 0.02, zc_b + rz_b + 0.03), (0.11, 0.11, 0.04), 0, Matrix.Rotation(math.radians(45), 3, "Z"))
        place_bmesh_on_bone(sigil, [fel_glow], f"acc_sigil_{key}", arm, root, "chest")

    elif kind == "monk":
        vermilion = make_solid_material(f"monk_vermilion_{key}", (0.68, 0.075, 0.04), roughness=0.8)
        ochre_gold = make_solid_material(f"monk_ochre_{key}", (0.62, 0.34, 0.055), roughness=0.55, metallic=0.2)
        wrap_ivory = make_solid_material(f"monk_wrap_{key}", (0.86, 0.78, 0.58), roughness=0.85)

        head_pts = _local_pts_rel_bone(obj_by_base(scene, "Rogue_Head"), arm, root, "head")
        y_band = 0.54
        sec_h = [p for p in head_pts if abs(p.y - y_band) < 0.06]
        zs_h = sorted(p.z for p in sec_h)
        zf_h = zs_h[int(len(zs_h) * 0.92)] if zs_h else 0.46
        zb_h = min((p.z for p in sec_h), default=-0.46)
        rx_h = (max((abs(p.x) for p in sec_h), default=0.50)) + 0.016
        zc_h = (zf_h + zb_h) * 0.5
        rz_h = (zf_h - zb_h) * 0.5 + 0.012
        hb = bmesh.new()
        _bm_ellipse_band(hb, (0.0, y_band, zc_h), rx_h, 0.11, rz_h, 0.03, 0, seg=48)
        z_knot_back = zc_h - rz_h - 0.025
        bm_ellipsoid(hb, (0.0, y_band, z_knot_back), (0.075, 0.06, 0.055), 1, subdiv=2)
        place_bmesh_on_bone(hb, [vermilion, ochre_gold], f"acc_headband_{key}", arm, root, "head")

        tails = bmesh.new()
        _bm_ribbon(tails, (-0.02, y_band - 0.03, z_knot_back - 0.015), (-0.10, y_band - 0.34, z_knot_back - 0.10), 0.085, 0.028, 0)
        _bm_ribbon(tails, (0.02, y_band - 0.03, z_knot_back - 0.015), (0.13, y_band - 0.29, z_knot_back - 0.13), 0.085, 0.028, 0)
        place_bmesh_on_bone(tails, [vermilion], f"acc_hbtails_{key}", arm, root, "head")

        c_mat, _, _, _ = model_basis_world(root)
        inv = c_mat.inverted()
        deps = bpy.context.evaluated_depsgraph_get()
        for side, hand_b, fore_b, arm_mesh in (
            ("l", "hand.l", "lowerarm.l", "Rogue_ArmLeft"),
            ("r", "hand.r", "lowerarm.r", "Rogue_ArmRight"),
        ):
            hand_w = (arm.matrix_world @ arm.pose.bones[hand_b].matrix).translation
            fore_w = (arm.matrix_world @ arm.pose.bones[fore_b].matrix).translation
            d_fore = (inv @ (hand_w - fore_w)).normalized()
            rot_w = Vector((0, 0, 1)).rotation_difference(d_fore).to_matrix()
            aob = obj_by_base(scene, arm_mesh)
            perp_dists: list[float] = []
            if aob is not None:
                ev = aob.evaluated_get(deps)
                me = ev.to_mesh()
                for v in me.vertices:
                    rel = inv @ ((ev.matrix_world @ v.co) - hand_w)
                    along = rel.dot(d_fore)
                    if -0.17 < along < 0.05:
                        perp = (rel - d_fore * along).length
                        if perp < 0.24:
                            perp_dists.append(perp)
                ev.to_mesh_clear()
            r_arm = (sum(perp_dists) / len(perp_dists) if perp_dists else 0.145) + 0.005
            wraps = bmesh.new()
            z_offsets = (-0.075, 0.0, 0.075)
            mis = (0, 1, 0)
            for z_off, mi in zip(z_offsets, mis):
                rings = []
                for i in range(24):
                    t = 2.0 * math.pi * i / 24
                    ct, st = math.cos(t), math.sin(t)
                    ring = []
                    for j in range(8):
                        p = 2.0 * math.pi * j / 8
                        rr = r_arm + 0.04 * math.cos(p)
                        ring.append(wraps.verts.new((rr * ct, rr * st, z_off + 0.04 * math.sin(p))))
                    rings.append(ring)
                for i in range(24):
                    ni = (i + 1) % 24
                    for j in range(8):
                        nj = (j + 1) % 8
                        f = wraps.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
                        f.material_index = mi
            offset_local = tuple(-d_fore * 0.14)
            place_bmesh_on_bone(wraps, [wrap_ivory, vermilion], f"acc_wraps_{side}_{key}", arm, root, hand_b, offset_local, rot_w)

        body_spine_pts = _local_pts_rel_bone(obj_by_base(scene, "Rogue_Body"), arm, root, "spine")
        y_sash = -0.06
        rx_s, zc_s, rz_s = _section_band_params(body_spine_pts, y_sash, 0.12, 0.035)
        sash = bmesh.new()
        _bm_ellipse_band(sash, (0.0, y_sash, zc_s), rx_s, 0.25, rz_s, 0.085, 0)
        _bm_ellipse_band(sash, (0.0, y_sash, zc_s), rx_s + 0.02, 0.05, rz_s + 0.02, 0.095, 1)
        z_band_front = zc_s + rz_s + 0.06
        bm_box(sash, (0.20, y_sash - 0.01, z_band_front - 0.04), (0.19, 0.17, 0.10), 1)
        bm_box(sash, (0.20, y_sash - 0.01, z_band_front - 0.01), (0.085, 0.085, 0.07), 0)
        place_bmesh_on_bone(sash, [ochre_gold, vermilion], f"acc_sash_{key}", arm, root, "spine")

        sash_tails = bmesh.new()
        _bm_ribbon(sash_tails, (0.17, y_sash - 0.09, z_band_front - 0.04), (0.14, y_sash - 0.58, z_band_front - 0.02), 0.12, 0.04, 0)
        _bm_ribbon(sash_tails, (0.27, y_sash - 0.09, z_band_front - 0.07), (0.31, y_sash - 0.50, z_band_front - 0.05), 0.085, 0.035, 1)
        place_bmesh_on_bone(sash_tails, [vermilion, ochre_gold], f"acc_sash_tails_{key}", arm, root, "spine")

    elif kind == "boss-warden":
        # 地牢典狱长：铁笼头盔 + 尖刺重肩甲 + 胸前锁链 + 腹部挂锁 + 余烬眼缝
        cage_iron = make_solid_material(f"warden_iron_{key}", (0.085, 0.08, 0.095), roughness=0.5, metallic=0.45)
        cage_edge = make_solid_material(f"warden_edge_{key}", (0.26, 0.25, 0.29), roughness=0.4, metallic=0.5)
        ember = make_solid_material(
            f"warden_ember_{key}", (1.0, 0.38, 0.08), roughness=0.3, emit=(1.0, 0.42, 0.10), emit_strength=4.5
        )
        chain = make_solid_material(f"warden_chain_{key}", (0.14, 0.135, 0.15), roughness=0.48, metallic=0.5)
        cage = bmesh.new()
        # 头盔外的竖直铁栅（前侧 5 根 + 顶部横梁），形成一眼可辨的“牢笼头”
        for x in (-0.50, -0.25, 0.0, 0.25, 0.50):
            bm_cone_between(cage, (x, 0.10, 0.62), (x * 0.86, 1.26, 0.34), 0.045, 0.038, 0, segs=6)
        for y in (0.72, 1.16):
            bm_cone_between(cage, (-0.62, y, 0.55), (0.62, y, 0.55), 0.05, 0.05, 1, segs=8)
        for s in (-1.0, 1.0):
            bm_cone_between(cage, (s * 0.56, 0.12, 0.45), (s * 0.48, 1.22, 0.28), 0.045, 0.035, 0, segs=6)
            bm_cone_between(cage, (s * 0.62, 0.40, 0.2), (s * 0.95, 0.95, -0.15), 0.11, 0.0, 1, segs=6)
            bm_cone_between(cage, (s * 0.58, 0.95, 0.05), (s * 0.82, 1.42, 0.10), 0.085, 0.0, 1, segs=6)
        # 余烬眼缝
        for s in (-1.0, 1.0):
            bm_ellipsoid(cage, (s * 0.22, 0.63, 0.66), (0.11, 0.035, 0.035), 2, subdiv=2)
        place_bmesh_on_bone(cage, [cage_iron, cage_edge, ember], f"acc_cage_{key}", arm, root, "head")
        pads = bmesh.new()
        for s in (-1.0, 1.0):
            bm_ellipsoid(pads, (s * 0.58, 0.40, -0.02), (0.30, 0.20, 0.36), 0, subdiv=2)
            bm_box(pads, (s * 0.58, 0.24, -0.02), (0.62, 0.07, 0.68), 1)
            for j in range(3):
                bm_cone_between(
                    pads,
                    (s * (0.62 + j * 0.06), 0.52 + j * 0.10, -0.22 + j * 0.22),
                    (s * (0.86 + j * 0.08), 0.92 + j * 0.12, -0.26 + j * 0.30),
                    0.085,
                    0.0,
                    1,
                    segs=6,
                )
        place_bmesh_on_bone(pads, [cage_iron, cage_edge], f"acc_warden_pads_{key}", arm, root, "chest")
        # 胸前斜跨锁链与腹部巨型挂锁
        chains = bmesh.new()
        for i in range(7):
            t = i / 6.0
            x = -0.46 + t * 0.92
            y = 0.50 - t * 0.82
            z = 0.50 + 0.08 * math.sin(t * math.pi)
            bm_torus(chains, (x, y, z), 0.075, 0.026, 0, major_seg=12, minor_seg=6)
        bm_box(chains, (0.0, -0.46, 0.54), (0.30, 0.26, 0.10), 1)
        bm_torus(chains, (0.0, -0.30, 0.53), 0.12, 0.032, 1, major_seg=16, minor_seg=6)
        bm_ellipsoid(chains, (0.0, -0.46, 0.61), (0.045, 0.045, 0.03), 2, subdiv=2)
        place_bmesh_on_bone(chains, [chain, cage_edge, ember], f"acc_chains_{key}", arm, root, "chest")
        # 背后铁枷框架，背面也保持强烈轮廓
        back = bmesh.new()
        bm_torus(back, (-0.30, 0.82, -0.42), 0.25, 0.05, 0, major_seg=16, minor_seg=6)
        bm_torus(back, (0.30, 0.82, -0.42), 0.25, 0.05, 0, major_seg=16, minor_seg=6)
        bm_cone_between(back, (-0.62, 0.82, -0.42), (0.62, 0.82, -0.42), 0.055, 0.055, 1, segs=8)
        place_bmesh_on_bone(back, [cage_iron, cage_edge], f"acc_warden_back_{key}", arm, root, "chest")

    elif kind == "boss-magma":
        # 熔岩领主：黑曜石熔岩冠 + 发光裂纹胸甲 + 双肩熔岩巨块 + 背脊熔岩刺
        basalt = make_solid_material(f"magma_basalt_{key}", (0.045, 0.036, 0.036), roughness=0.85)
        magma_hot = make_solid_material(
            f"magma_hot_{key}", (1.0, 0.34, 0.04), roughness=0.28, emit=(1.0, 0.32, 0.04), emit_strength=4.8
        )
        magma_bright = make_solid_material(
            f"magma_bright_{key}", (1.0, 0.72, 0.22), roughness=0.25, emit=(1.0, 0.70, 0.20), emit_strength=5.5
        )
        crown = bmesh.new()
        # 头部一圈不等高熔岩尖冠
        crown_specs = [
            (0.0, 0.92, 0.42, 0.62, 0.0),
            (0.34, 0.86, 0.32, 0.56, -0.35),
            (-0.34, 0.86, 0.32, 0.56, 0.35),
            (0.30, 0.84, -0.26, 0.50, -0.32),
            (-0.30, 0.84, -0.26, 0.50, 0.32),
            (0.0, 0.86, -0.38, 0.54, 0.0),
        ]
        for cx, cy, cz, h, lean in crown_specs:
            tip = (cx + lean, cy + h, cz + lean * 0.35)
            bm_cone_between(crown, (cx, cy, cz), tip, 0.15, 0.0, 0, segs=6)
            bm_cone_between(crown, (cx, cy + h * 0.32, cz + 0.02), (cx * 0.8 + lean * 0.7, cy + h * 0.92, cz + 0.06 + lean * 0.2), 0.055, 0.0, 1, segs=5)
        for s in (-1.0, 1.0):
            bm_ellipsoid(crown, (s * 0.22, 0.64, 0.62), (0.10, 0.045, 0.04), 2, subdiv=2)
        place_bmesh_on_bone(crown, [basalt, magma_hot, magma_bright], f"acc_magma_crown_{key}", arm, root, "head")
        armor = bmesh.new()
        # 胸口熔岩裂纹与腹部熔炉
        bm_ellipsoid(armor, (0.0, 0.20, 0.40), (0.25, 0.20, 0.12), 0, subdiv=2)
        for p0, p1, r in (
            ((-0.16, 0.44, 0.55), (-0.03, 0.20, 0.62), 0.035),
            ((0.02, 0.46, 0.56), (0.10, 0.22, 0.62), 0.03),
            ((-0.02, 0.20, 0.62), (-0.14, -0.16, 0.52), 0.032),
            ((0.08, 0.22, 0.61), (0.18, -0.12, 0.50), 0.028),
            ((-0.24, 0.10, 0.48), (0.24, 0.05, 0.48), 0.03),
        ):
            bm_cone_between(armor, p0, p1, r, r * 0.7, 1, segs=5)
        bm_ellipsoid(armor, (0.0, -0.36, 0.46), (0.20, 0.20, 0.10), 0, subdiv=2)
        bm_ellipsoid(armor, (0.0, -0.36, 0.55), (0.11, 0.11, 0.045), 2, subdiv=2)
        # 双肩巨型熔岩块
        for s in (-1.0, 1.0):
            bm_ellipsoid(armor, (s * 0.66, 0.42, -0.02), (0.30, 0.28, 0.34), 0, subdiv=2)
            for k in range(3):
                bm_cone_between(
                    armor,
                    (s * (0.66 + k * 0.06 - 0.06), 0.50 + k * 0.10, -0.20 + k * 0.18),
                    (s * (0.92 + k * 0.08), 0.92 + k * 0.12, -0.24 + k * 0.22),
                    0.07,
                    0.0,
                    1 if k != 1 else 2,
                    segs=6,
                )
            for yy in (0.24, 0.42, 0.58):
                bm_cone_between(armor, (s * 0.74, yy, 0.25), (s * 0.56, yy + 0.12, 0.30), 0.03, 0.02, 2, segs=5)
        place_bmesh_on_bone(armor, [basalt, magma_hot, magma_bright], f"acc_magma_armor_{key}", arm, root, "chest")
        back = bmesh.new()
        for i, (x, y, z, h) in enumerate(((-0.36, 0.55, -0.40, 0.50), (0.0, 0.68, -0.44, 0.66), (0.36, 0.55, -0.40, 0.50), (-0.20, 0.30, -0.38, 0.35), (0.20, 0.30, -0.38, 0.35))):
            bm_cone_between(back, (x, y, z), (x * 1.3, y + h, z - 0.18), 0.14, 0.0, 0, segs=6)
            bm_cone_between(back, (x, y + h * 0.3, z - 0.05), (x * 1.2, y + h * 0.92, z - 0.14), 0.05, 0.0, 1, segs=5)
        place_bmesh_on_bone(back, [basalt, magma_hot], f"acc_magma_back_{key}", arm, root, "chest")

    elif kind == "boss-frost-lich":
        # 霜墓巫妖：冰晶王冠 + 悬浮冰棱光环 + 冰肩甲 + 霜袍披肩
        ice_dark = make_solid_material(f"lich_ice_dark_{key}", (0.19, 0.45, 0.74), roughness=0.3)
        ice_glow = make_solid_material(
            f"lich_ice_glow_{key}", (0.55, 0.88, 1.0), roughness=0.2, emit=(0.42, 0.82, 1.0), emit_strength=2.6
        )
        ice_white = make_solid_material(
            f"lich_ice_white_{key}", (0.85, 0.97, 1.0), roughness=0.2, emit=(0.72, 0.94, 1.0), emit_strength=3.2
        )
        robe = make_solid_material(f"lich_robe_{key}", (0.035, 0.10, 0.22), roughness=0.82)
        crown = bmesh.new()
        # 头顶高矮错落的冰晶王冠
        for cx, cz, h, lean in (
            (0.0, 0.30, 1.05, 0.0),
            (0.24, 0.22, 0.78, 0.08),
            (-0.24, 0.22, 0.78, -0.08),
            (0.36, -0.06, 0.62, 0.14),
            (-0.36, -0.06, 0.62, -0.14),
            (0.16, -0.26, 0.52, 0.05),
            (-0.16, -0.26, 0.52, -0.05),
        ):
            base = (cx, 0.70, cz)
            tip = (cx + lean, 0.70 + h, cz + 0.02)
            bm_cone_between(crown, base, tip, 0.115, 0.0, 0, segs=5)
            bm_cone_between(crown, base, (cx + lean * 0.9, 0.70 + h * 0.72, cz + 0.05), 0.055, 0.0, 2, segs=4)
        for s in (-1.0, 1.0):
            bm_ellipsoid(crown, (s * 0.22, 0.56, 0.57), (0.095, 0.04, 0.035), 2, subdiv=2)
        place_bmesh_on_bone(crown, [ice_dark, ice_glow, ice_white], f"acc_lich_crown_{key}", arm, root, "head")
        # 背后悬浮冰棱环（6 根菱形长棱）+ 冰肩甲
        halo = bmesh.new()
        for i in range(6):
            ang = -math.pi * 0.5 + (i - 2.5) * 0.42
            cx = math.cos(ang) * 0.86
            cy = 0.46 + math.sin(ang) * 0.72
            cz = -0.46
            # 菱形双锥：中心厚、两端尖
            dirv = Vector((math.cos(ang + 0.35), math.sin(ang + 0.35), 0.0)).normalized()
            c = Vector((cx, cy, cz))
            p0 = c - dirv * 0.30
            p1 = c + dirv * 0.34
            bm_cone_between(halo, tuple(p0), tuple(c), 0.0, 0.085, 0, segs=5)
            bm_cone_between(halo, tuple(c), tuple(p1), 0.085, 0.0, 0, segs=5)
            bm_cone_between(halo, tuple(c + Vector((0, 0, -0.02))), tuple(c + dirv * 0.24), 0.04, 0.0, 1, segs=4)
        place_bmesh_on_bone(halo, [ice_dark, ice_glow, ice_white], f"acc_lich_halo_{key}", arm, root, "chest")
        mantle = bmesh.new()
        for s in (-1.0, 1.0):
            bm_ellipsoid(mantle, (s * 0.48, 0.42, 0.0), (0.22, 0.14, 0.26), 0, subdiv=2)
            for j in range(3):
                bm_cone_between(
                    mantle,
                    (s * (0.40 + j * 0.08), 0.50 + j * 0.04, -0.12 + j * 0.12),
                    (s * (0.62 + j * 0.10), 0.86 + j * 0.08, -0.22 + j * 0.18),
                    0.065,
                    0.0,
                    1 if j == 1 else 2,
                    segs=5,
                )
        # 垂落的霜袍前摆
        bm_box(mantle, (0.0, -0.12, 0.35), (0.42, 0.86, 0.06), 3)
        bm_box(mantle, (0.0, 0.28, 0.38), (0.68, 0.16, 0.09), 0)
        for s in (-1.0, 1.0):
            bm_cone_between(mantle, (s * 0.30, 0.20, 0.40), (s * 0.36, -0.50, 0.38), 0.04, 0.02, 1, segs=5)
        place_bmesh_on_bone(mantle, [ice_dark, ice_glow, ice_white, robe], f"acc_lich_mantle_{key}", arm, root, "chest")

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
    for w_entry in spec.get("weapons", []):
        filename, bone_name, ref_key = w_entry[0], w_entry[1], w_entry[2]
        bone_offset = ref_offsets[ref_key]
        if len(w_entry) > 3 and w_entry[3]:
            bone_offset = _aimed_weapon_offset(arm, root, bone_name, w_entry[3])
        attached = attach_external_weapon(
            str(SK_ASSETS / filename),
            arm,
            bone_name,
            bone_offset,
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
