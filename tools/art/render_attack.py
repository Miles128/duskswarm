"""渲染英雄攻击 / 施法动作序列（8 帧，与正立面同相机、同朝向），以及背面英雄攻击与怪物/Boss 出手序列。"""

from __future__ import annotations

import argparse
import math
import pathlib
import sys

import bpy

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "tools" / "art"))

from blender_common import apply_action  # noqa: E402
from render_units import (  # noqa: E402
    UNITS,
    build_camera_for_scale,
    compute_reference_offsets,
    prepare_unit,
    apply_saved_front_camera,
    render_frames_sequence,
)

SRC = REPO_ROOT / "assets_src"

ATTACK_ACTION: dict[str, str] = {
    "hero-warrior": "2H_Melee_Attack_Slice",
    "hero-paladin": "1H_Melee_Attack_Slice_Horizontal",
    "hero-mage": "Spellcast_Shoot",
    "hero-priest": "Spellcast_Shoot",
    "hero-hunter": "2H_Ranged_Shoot",
    "hero-rogue": "Dualwield_Melee_Attack_Slice",
    "hero-shaman": "Spellcast_Shoot",
    "hero-demon-hunter": "Dualwield_Melee_Attack_Slice",
    "hero-monk": "Unarmed_Melee_Attack_Punch_A",
    # 怪物出手/施法序列：11 种带技能怪 + 3 只大关 Boss
    "enemy-charger": "1H_Melee_Attack_Chop",
    "enemy-bulwark": "Block_Attack",
    "enemy-bomber": "Throw",
    "enemy-spitter": "Spellcast_Shoot",
    "enemy-frostcaster": "Spellcast_Shoot",
    "enemy-medic": "Spellcast_Long",
    "enemy-necro": "Spellcast_Summon",
    "enemy-hurler": "Throw",
    "enemy-butcher": "Throw",
    "enemy-archer": "2H_Ranged_Shoot",
    "enemy-weaver": "Throw",
    "boss-warden": "2H_Melee_Attack_Chop",
    "boss-magma-lord": "2H_Melee_Attack_Chop",
    "boss-frost-lich": "Spellcast_Long",
}

EXTRA_CLIP_ACTIONS: dict[str, dict[str, str]] = {
    "hero-warrior": {"heavy": "2H_Melee_Attack_Chop", "spin": "2H_Melee_Attack_Spin"},
    "hero-paladin": {"throw": "Throw", "cast": "Spellcast_Raise"},
    "hero-rogue": {"throw": "Throw", "spin": "Dualwield_Melee_Attack_Chop"},
    "hero-hunter": {"melee": "1H_Melee_Attack_Slice_Diagonal", "cast": "Spellcast_Raise"},
    "hero-mage": {"cast": "Spellcast_Long"},
    "hero-priest": {"cast": "Spellcast_Long"},
    "hero-shaman": {"heavy": "2H_Melee_Attack_Chop", "cast": "Spellcast_Raise"},
    "hero-demon-hunter": {"throw": "Throw", "cast": "Spellcast_Raise"},
    "hero-monk": {"kick": "Unarmed_Melee_Attack_Kick", "cast": "Spellcast_Raise"},
}

HERO_KEYS = {k for k in ATTACK_ACTION if k.startswith("hero-")}


def render_attack_unit(
    spec: dict,
    ref_offsets: dict,
    back: bool = False,
    clip: str | None = None,
) -> None:
    key = spec["key"]
    action_name = (
        EXTRA_CLIP_ACTIONS[key][clip]
        if clip is not None
        else ATTACK_ACTION[key]
    )
    scene, arm, act_idle, _ = prepare_unit(spec, ref_offsets)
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
    if back:
        root = bpy.data.objects.get("model_root")
        assert root is not None
        root.rotation_euler.z = math.radians((float(spec.get("rot_deg", 180.0)) + 180.0) % 360.0)
    apply_saved_front_camera(scene, scene.camera, key)
    act_atk = apply_action(arm, action_name)
    a0, a1 = float(act_atk.frame_range[0]), float(act_atk.frame_range[1])
    if clip is not None:
        suffix = f"_frames_attack_back_{clip}" if back else f"_frames_attack_{clip}"
    else:
        suffix = "_frames_attack_back" if back else "_frames_attack"
    out_dir = SRC / suffix / key
    entries = [(act_atk, a0 + (a1 - a0) * min(1.0, i / 6.5)) for i in range(8)]
    render_frames_sequence(scene, arm, entries, out_dir)
    print(
        f"attack{' back' if back else ''}{f' {clip}' if clip else ''} done {key} ({action_name})",
        flush=True,
    )


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", type=str, default="")
    parser.add_argument(
        "--mode",
        type=str,
        default="all",
        choices=["all", "front", "back", "heroes", "enemies", "extra", "extra-front", "extra-back"],
    )
    args = parser.parse_args(argv)
    only = {s for s in args.only.split(",") if s}
    offsets = compute_reference_offsets()
    for spec in UNITS:
        key = spec["key"]
        if key not in ATTACK_ACTION:
            continue
        if only and key not in only:
            continue
        is_hero = key in HERO_KEYS
        if args.mode in ("all", "front", "heroes", "enemies"):
            if args.mode == "heroes" and not is_hero:
                continue
            if args.mode == "enemies" and is_hero:
                continue
            render_attack_unit(spec, offsets, back=False)
        if args.mode in ("all", "back") and is_hero:
            render_attack_unit(spec, offsets, back=True)
        if args.mode in ("all", "extra", "extra-front") and key in EXTRA_CLIP_ACTIONS:
            for clip in EXTRA_CLIP_ACTIONS[key]:
                render_attack_unit(spec, offsets, back=False, clip=clip)
        if args.mode in ("all", "extra", "extra-back") and key in EXTRA_CLIP_ACTIONS:
            for clip in EXTRA_CLIP_ACTIONS[key]:
                render_attack_unit(spec, offsets, back=True, clip=clip)


if __name__ == "__main__":
    main()
