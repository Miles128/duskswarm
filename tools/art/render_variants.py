"""渲染 v2 立牌的背面（back）与死亡倒地（death）变体，供上下方向切换与尸体倒地池使用。

用法：
  blender -b --factory-startup -P tools/art/render_variants.py -- [--only hero-warrior,enemy-runner] [--pilot]

背面帧序列：与正面一致 1024×288（0–7 待机、8–15 奔跑），角色朝向远离镜头（屏幕右上基准，水平镜像为左上）。
死亡序列：每套 8 帧（1024×144 单行的源序列，由 assemble_variants.py 拼成 1024×144 WebP），播完停最后一帧。
"""

from __future__ import annotations

import argparse
import json
import math
import pathlib
import sys

import bpy

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "tools" / "art"))

from blender_common import apply_action  # noqa: E402
from render_units import (  # noqa: E402
    UNITS,
    apply_saved_front_camera,
    build_camera_for_scale,
    compute_reference_offsets,
    prepare_unit,
    render_frames_sequence,
)

SRC = REPO_ROOT / "assets_src"


def render_back_unit(spec: dict, ref_offsets: dict, out_root: pathlib.Path) -> None:
    scene, arm, act_idle, act_run = prepare_unit(spec, ref_offsets)
    build_camera_for_scale(
        scene,
        arm,
        act_idle,
        float(act_idle.frame_range[0]) + 2.0,
        float(spec["target_h"]),
        c_init=90.0,
        hero_light=bool(spec.get("cartoon", False)),
    )
    back_spec_rot = (float(spec.get("rot_deg", 180.0)) + 180.0) % 360.0
    root = bpy.data.objects.get("model_root")
    assert root is not None
    root.rotation_euler.z = math.radians(back_spec_rot)
    out_dir = out_root / spec["key"]
    out_dir.mkdir(parents=True, exist_ok=True)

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
    all_frames = [(act_idle, f) for f in idle_frames] + [(act_run, f) for f in run_frames]
    apply_saved_front_camera(scene, scene.camera, spec["key"])
    render_frames_sequence(scene, arm, all_frames, out_dir)
    print(f"back done {spec['key']}", flush=True)


def render_death_unit(spec: dict, ref_offsets: dict, out_root: pathlib.Path) -> None:
    scene, arm, act_idle, _ = prepare_unit(spec, ref_offsets)
    start_idle = float(act_idle.frame_range[0]) + 2.0
    # 与正面完全相同的站立相机标定，保证倒地时身体大小与脚底位置跟活着时一致
    build_camera_for_scale(
        scene,
        arm,
        act_idle,
        start_idle,
        float(spec["target_h"]),
        c_init=90.0,
        hero_light=bool(spec.get("cartoon", False)),
    )
    # 固定模型根在地面原点处的屏幕位置（身体围绕落点倒下）

    # 重新构造一次同样的相机得到当前 scale，不依赖返回值缩放
    out_dir = out_root / spec["key"]
    out_dir.mkdir(parents=True, exist_ok=True)
    root = bpy.data.objects.get("model_root")
    assert root is not None
    apply_saved_front_camera(scene, scene.camera, spec["key"])

    if spec["key"] in ("enemy-runner", "enemy-nightwing"):
        # Fox 无骨骼死亡动作，由 assemble_variants.py 在拼合阶段绕脚底做 2D 侧倒生成
        return
    else:
        death_name = "Death_A" if bpy.data.actions.get("Death_A") else "Death_B"
        act_death = apply_action(arm, death_name)
        d0, d1 = float(act_death.frame_range[0]), float(act_death.frame_range[1])
        # 前 6 帧覆盖倒地过程，后 2 帧保持躺地姿态，衔接平滑且最后停在终态
        for i in range(8):
            t = min(1.0, (i / 5.0) * 0.96) if i < 6 else 0.96 + (i - 5) * 0.02
            fnum = d0 + (d1 - d0) * t
            scene.frame_set(int(fnum), subframe=fnum - int(fnum))
            bpy.context.view_layer.update()
            scene.render.filepath = str(out_dir / f"f{i:02d}.png")
            bpy.ops.render.render(write_still=True)
    print(f"death done {spec['key']}", flush=True)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", type=str, default="")
    parser.add_argument("--variant", type=str, default="both", choices=["back", "death", "both"])
    args = parser.parse_args(argv)

    only = {s for s in args.only.split(",") if s}
    ref_offsets = compute_reference_offsets()
    for spec in UNITS:
        if only and spec["key"] not in only:
            continue
        if args.variant in ("back", "both"):
            render_back_unit(spec, ref_offsets, SRC / "_frames_back")
        if args.variant in ("death", "both"):
            render_death_unit(spec, ref_offsets, SRC / "_frames_death")


if __name__ == "__main__":
    main()
