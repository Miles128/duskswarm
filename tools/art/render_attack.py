"""渲染 6 职业的攻击 / 施法动作序列（8 帧，与正立面同相机、同朝向，供攻击叠加动画使用）。"""

from __future__ import annotations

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
}


def render_attack_unit(spec: dict, ref_offsets: dict) -> None:
    key = spec["key"]
    action_name = ATTACK_ACTION[key]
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
    apply_saved_front_camera(scene, scene.camera, key)
    act_atk = apply_action(arm, action_name)
    a0, a1 = float(act_atk.frame_range[0]), float(act_atk.frame_range[1])
    out_dir = SRC / "_frames_attack" / key
    entries = [(act_atk, a0 + (a1 - a0) * min(1.0, i / 6.5)) for i in range(8)]
    render_frames_sequence(scene, arm, entries, out_dir)
    print(f"attack done {key} ({action_name})", flush=True)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    only: set[str] = set()
    if "--only" in argv:
        idx = argv.index("--only")
        if idx + 1 < len(argv):
            only = {s for s in argv[idx + 1].split(",") if s}
    ref_offsets = compute_reference_offsets()
    for spec in UNITS:
        if spec["key"] in ATTACK_ACTION and (not only or spec["key"] in only):
            render_attack_unit(spec, ref_offsets)


if __name__ == "__main__":
    main()
