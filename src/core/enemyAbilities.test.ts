import { describe, expect, it } from "vitest";
import {
  archerAimDirection,
  gargoylePetrifyDamageMul,
  hookPullDisplacement,
  nightwingOrbitDirection,
  pickSummonOffsets,
  radialShotVelocity,
  resolveCastPoint,
  selectMedicTargets,
  shieldFrontDamageMul,
  stepBomberAi,
  stepDiveAi,
  stepHazardPulse,
  stepTimedSkillAi,
  type BomberAiResult,
  type MedicHealCandidate,
  type TimedAiResult,
} from "./enemyAbilities";

describe("通用吟唱/冷却状态机", () => {
  const out: TimedAiResult = {
    phase: "chase",
    timer: 0,
    cooldown: 0,
    fire: false,
  };

  it("冷却耗尽且条件满足进入预警，预警结束当帧 fire=true 并进入后摇", () => {
    const spec = { cooldown: 4.5, windup: 0.6, recover: 0.4 };
    let s: TimedAiResult = {
      phase: "chase",
      timer: 0,
      cooldown: 0.5,
      fire: false,
    };
    s = stepTimedSkillAi(s, 0.5, spec, false, out);
    expect(s).toMatchObject({ phase: "chase", cooldown: 0, fire: false });
    s = stepTimedSkillAi(s, 0.1, spec, false, out);
    expect(s.phase).toBe("chase");

    s = { phase: "chase", timer: 0, cooldown: 0, fire: false };
    s = stepTimedSkillAi(s, 0.05, spec, true, out);
    expect(s).toMatchObject({ phase: "windup", fire: false });
    expect(s.timer).toBeCloseTo(0.6);

    s = stepTimedSkillAi(s, 0.3, spec, false, out);
    expect(s.fire).toBe(false);
    s = stepTimedSkillAi(s, 0.3, spec, false, out);
    expect(s).toMatchObject({ phase: "recover", fire: true });
    expect(s.timer).toBeCloseTo(0.4);
    expect(s.cooldown).toBeCloseTo(4.5);

    s = stepTimedSkillAi(s, 0.4, spec, true, out);
    expect(s.phase).toBe("chase");
    expect(s.fire).toBe(false);
  });

  it("返回同一 out 引用，不产生新对象", () => {
    const s = { phase: "chase" as const, timer: 0, cooldown: 1 };
    expect(
      stepTimedSkillAi(
        s,
        0.1,
        { cooldown: 4, windup: 0.5, recover: 0.2 },
        false,
        out,
      ),
    ).toBe(out);
  });
});

describe("爆桶工兵引爆状态机", () => {
  it("进入触发距离开始预警，倒计时归零触发 detonate", () => {
    const out: BomberAiResult = {
      phase: "chase",
      timer: 0,
      detonate: false,
    };
    let r = stepBomberAi(
      { phase: "chase", timer: 0 },
      0.016,
      2.0,
      1.7,
      0.95,
      out,
    );
    expect(r).toBe(out);
    expect(r.phase).toBe("chase");
    expect(r.detonate).toBe(false);

    r = stepBomberAi({ phase: "chase", timer: 0 }, 0.016, 1.6, 1.7, 0.95, out);
    expect(r.phase).toBe("windup");
    expect(r.timer).toBeCloseTo(0.95);
    expect(r.detonate).toBe(false);

    r = stepBomberAi({ phase: "windup", timer: 0.4 }, 0.3, 5, 1.7, 0.95, out);
    expect(r.detonate).toBe(false);
    r = stepBomberAi({ phase: "windup", timer: 0.2 }, 0.3, 5, 1.7, 0.95, out);
    expect(r.detonate).toBe(true);
  });
});

describe("骸骨盾卫正面减伤几何", () => {
  it("正前方 ±55° 内减伤，侧面与背面不减伤，零向量不减伤", () => {
    expect(shieldFrontDamageMul(1, 0, 3, 0, 55, 0.5)).toBeCloseTo(0.5);
    expect(shieldFrontDamageMul(1, 0, 2, 2, 55, 0.5)).toBeCloseTo(0.5);
    const outside = Math.cos((50 * Math.PI) / 180) * 2.5;
    expect(shieldFrontDamageMul(1, 0, outside, 2, 55, 0.5)).toBeCloseTo(0.5);
    expect(shieldFrontDamageMul(1, 0, 0.5, 2, 55, 0.5)).toBe(1);
    expect(shieldFrontDamageMul(1, 0, -3, 0, 55, 0.5)).toBe(1);
    expect(shieldFrontDamageMul(1, 0, 0, 0, 55, 0.5)).toBe(1);
    expect(shieldFrontDamageMul(0, 0, 1, 0, 55, 0.5)).toBe(1);
  });
});

describe("弹道与可达落点", () => {
  it("6 向子晶以母弹方向为基准均匀旋转且速率一致", () => {
    const p0 = { x: 0, y: 0 };
    const p1 = { x: 0, y: 0 };
    radialShotVelocity(4.2, 0, 0, 6, 3.8, p0);
    radialShotVelocity(4.2, 0, 1, 6, 3.8, p1);
    expect(p0.x).toBeCloseTo(3.8);
    expect(p0.y).toBeCloseTo(0);
    expect(Math.hypot(p1.x, p1.y)).toBeCloseTo(3.8);
    expect(p1.y).toBeGreaterThan(3);
  });

  it("投网落点不超过射程，遇到墙沿连线退到最后可通行点", () => {
    const out = { x: 0, y: 0 };
    resolveCastPoint(0, 0, 20, 0, 8, () => false, out);
    expect(out.x).toBeCloseTo(8);
    expect(out.y).toBeCloseTo(0);

    resolveCastPoint(0, 0, 6, 0, 8, (x) => x >= 3, out);
    expect(out.x).toBeLessThan(3);
    expect(out.x).toBeCloseTo(2.75);
  });
});

describe("血祭医师目标筛选", () => {
  function cand(
    partial: Partial<MedicHealCandidate> & { x: number },
  ): MedicHealCandidate {
    return {
      y: 0,
      hp: 50,
      maxHp: 100,
      role: "slime",
      miniBoss: false,
      treasure: false,
      summoned: false,
      healLock: 0,
      ...partial,
    } as MedicHealCandidate;
  }

  it("排除自己/医师/巨型精英/召唤物/被锁目标与满血目标，按失血比例优先选最多 N 个", () => {
    const list: Array<MedicHealCandidate & { id: string }> = [
      { ...cand({ x: 1, hp: 90 }), id: "near" },
      { ...cand({ x: 2, hp: 20 }), id: "lowest" },
      { ...cand({ x: 3, hp: 40 }), id: "mid" },
      { ...cand({ x: 2, hp: 10, role: "medic" }), id: "other-medic" },
      { ...cand({ x: 2, hp: 10, miniBoss: true }), id: "miniboss" },
      { ...cand({ x: 2, hp: 10, summoned: true }), id: "summon" },
      { ...cand({ x: 2, hp: 10, healLock: 0.8 }), id: "locked" },
      { ...cand({ x: 12, hp: 5 }), id: "far" },
    ];
    const out: Array<MedicHealCandidate & { id: string }> = [];
    const n = selectMedicTargets(0, 0, list, 4.5, 2, out);
    expect(n).toBe(2);
    expect(out.map((c) => c.id)).toEqual(["lowest", "mid"]);
    expect(out.length).toBe(2);
  });
});

describe("召唤落点生成", () => {
  it("在可通行点给出确定性的多个位置，全阻挡时返回 0 且不新建 out 元素", () => {
    const out = Array.from({ length: 3 }, () => ({ x: 0, y: 0 }));
    expect(pickSummonOffsets(10, 10, 3, 2.5, () => false, out)).toBe(3);
    expect(out[0].x).not.toBe(10);
    expect(pickSummonOffsets(10, 10, 3, 2.5, () => true, out)).toBe(0);
    expect(pickSummonOffsets(0, 0, 2, 2.5, (x) => Math.abs(x) < 1, out)).toBe(
      2,
    );
  });
});

describe("回归：召唤点容量截断", () => {
  it("请求数量超过 out 容量时返回实际写入数且不越界留空洞", () => {
    const out = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ];
    const n = pickSummonOffsets(0, 0, 6, 2, () => false, out);
    expect(n).toBe(2);
    expect(out.every((p) => p.x !== 0 || p.y !== 0)).toBe(true);
  });
});

describe("第二批扩充怪：俯冲、环绕、石化与毒池规则", () => {
  it("stepDiveAi 走完 chase→windup→charge→recover→chase，撞墙立即转入硬直", () => {
    const out: TimedAiResult = {
      phase: "chase",
      timer: 0,
      cooldown: 0,
      fire: false,
    };
    const spec = {
      cooldown: 3.2,
      windup: 0.45,
      diveTime: 0.5,
      recoverTime: 0.7,
    };
    let s = stepDiveAi(
      { phase: "chase", timer: 0, cooldown: 0.4 },
      0.4,
      spec,
      true,
      false,
      out,
    );
    expect(s).toBe(out);
    expect(s).toMatchObject({ phase: "windup", fire: false });
    expect(s.timer).toBeCloseTo(0.45);

    s = stepDiveAi(s, 0.45, spec, true, false, out);
    expect(s).toMatchObject({ phase: "charge", fire: true });
    expect(s.timer).toBeCloseTo(0.5);
    expect(s.cooldown).toBeCloseTo(3.2);

    s = stepDiveAi(s, 0.2, spec, true, false, out);
    expect(s).toMatchObject({ phase: "charge", fire: false });
    expect(s.timer).toBeCloseTo(0.3);

    s = stepDiveAi(s, 0.1, spec, true, true, out);
    expect(s.phase).toBe("recover");
    expect(s.fire).toBe(false);
    expect(s.timer).toBeCloseTo(0.7);

    s = stepDiveAi(s, 0.3, spec, true, false, out);
    expect(s.phase).toBe("recover");
    expect(s.timer).toBeCloseTo(0.4);
    expect(s.cooldown).toBeCloseTo(2.9);

    s = stepDiveAi(s, 0.4, spec, true, false, out);
    expect(s.phase).toBe("chase");
    expect(s.timer).toBeCloseTo(0);
    expect(s.cooldown).toBeCloseTo(2.5);
  });

  it("stepDiveAi 冷却未归零或不可触发时保持追击，超时结束俯冲", () => {
    const out: TimedAiResult = {
      phase: "chase",
      timer: 0,
      cooldown: 0,
      fire: false,
    };
    const spec = {
      cooldown: 2,
      windup: 0.3,
      diveTime: 0.4,
      recoverTime: 0.5,
    };
    let s = stepDiveAi(
      { phase: "chase", timer: 0, cooldown: 0 },
      0.2,
      spec,
      false,
      false,
      out,
    );
    expect(s.phase).toBe("chase");
    expect(s.cooldown).toBe(0);

    s = stepDiveAi(
      { phase: "chase", timer: 0, cooldown: 0.8 },
      0.2,
      spec,
      true,
      false,
      out,
    );
    expect(s.phase).toBe("chase");
    expect(s.cooldown).toBeCloseTo(0.6);

    s = { phase: "charge", timer: 0.25, cooldown: 2, fire: false };
    s = stepDiveAi(s, 0.25, spec, true, false, out);
    expect(s.phase).toBe("recover");
    expect(s.timer).toBeCloseTo(0.5);
  });

  it("nightwingOrbitDirection 在半径上切向绕行，偏离时叠加径向回归并处理重合退化", () => {
    const out = { x: 0, y: 0 };
    expect(nightwingOrbitDirection(3.2, 0, 0, 1, 3.2, 1, out)).toBe(out);
    expect(out.x).toBeCloseTo(0, 6);
    expect(out.y).toBeCloseTo(1, 6);

    const far = nightwingOrbitDirection(6, 0, 0, 1, 3.2, 1, out);
    expect(far).toBe(out);
    expect(far.x).toBeGreaterThan(0);
    expect(far.y).toBeGreaterThan(0);
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(1, 6);

    const inside = nightwingOrbitDirection(1, 0, 0, 1, 3.2, 1, out);
    expect(inside.x).toBeLessThan(0);
    expect(inside.y).toBeGreaterThan(0);
    expect(Math.hypot(inside.x, inside.y)).toBeCloseTo(1, 6);

    const reverse = nightwingOrbitDirection(0, 3.2, 0, 1, 3.2, -1, out);
    expect(reverse.x).toBeCloseTo(1, 6);
    expect(reverse.y).toBeCloseTo(0, 6);

    const fallback = nightwingOrbitDirection(0, 0, 3, 4, 3.2, 1, out);
    expect(fallback.x).toBeCloseTo(0.6, 6);
    expect(fallback.y).toBeCloseTo(0.8, 6);
  });

  it("石像鬼仅在落地 recover 阶段承受石化增伤，其余阶段为 1", () => {
    expect(gargoylePetrifyDamageMul("recover", 1.35)).toBeCloseTo(1.35);
    expect(gargoylePetrifyDamageMul("chase", 1.35)).toBe(1);
    expect(gargoylePetrifyDamageMul("windup", 1.35)).toBe(1);
    expect(gargoylePetrifyDamageMul("charge", 1.35)).toBe(1);
  });

  it("stepHazardPulse 按周期触发跳伤并保留时间余量，写回同一 out", () => {
    const out = { fire: false, timer: 0.2 };
    expect(stepHazardPulse(out.timer, 0.1, 0.5, out)).toBe(out);
    expect(out.fire).toBe(false);
    expect(out.timer).toBeCloseTo(0.1);

    stepHazardPulse(out.timer, 0.15, 0.5, out);
    expect(out.fire).toBe(true);
    expect(out.timer).toBeCloseTo(0.45);

    stepHazardPulse(out.timer, 0.2, 0.5, out);
    expect(out.fire).toBe(false);
    expect(out.timer).toBeCloseTo(0.25);

    stepHazardPulse(out.timer, 10, 0.5, out);
    expect(out.fire).toBe(true);
    expect(out.timer).toBeGreaterThan(0);
    expect(out.timer).toBeLessThanOrEqual(0.5);

    stepHazardPulse(0.01, 0.1, 0, out);
    expect(out.fire).toBe(true);
    expect(out.timer).toBeGreaterThan(0);
    expect(out.timer).toBeLessThanOrEqual(0.05);

    stepHazardPulse(0.05, 0.05, 0, out);
    expect(out.fire).toBe(true);
    expect(out.timer).toBeCloseTo(0.05, 6);
  });

  it("hookPullDisplacement 沿弹体反方向拉回固定距离，零向量/非正距离归零", () => {
    const out = { x: 0, y: 0 };
    expect(hookPullDisplacement(3, 4, 2.4, out)).toBe(out);
    expect(out.x).toBeCloseTo(-1.44, 6);
    expect(out.y).toBeCloseTo(-1.92, 6);

    hookPullDisplacement(0, 0, 2.4, out);
    expect(out).toEqual({ x: 0, y: 0 });
    hookPullDisplacement(3, 4, 0, out);
    expect(out).toEqual({ x: 0, y: 0 });
    hookPullDisplacement(3, 4, -1, out);
    expect(out).toEqual({ x: 0, y: 0 });
  });
});

describe("荒野弩手瞄准方向锁定", () => {
  it("优先锁定朝玩家单位向量，重合时沿用上次瞄准方向并写入同一 out", () => {
    const out = { x: 0, y: 0 };
    expect(archerAimDirection(0, 0, 3, 4, 1, 0, out)).toBe(out);
    expect(out.x).toBeCloseTo(0.6);
    expect(out.y).toBeCloseTo(0.8);

    expect(archerAimDirection(2, 2, 2, 2, 0, 5, out)).toBe(out);
    expect(out.x).toBeCloseTo(0);
    expect(out.y).toBeCloseTo(1);

    archerAimDirection(0, 0, 0, 0, 0, 0, out);
    expect(out.x).toBe(1);
    expect(out.y).toBe(0);
  });
});
