import { describe, expect, it } from "vitest";
import {
  mergeSlowState,
  zoneFirstTickDelay,
  resolveCombatTargets,
  rollDamage,
  slowSpeedMultiplier,
  expectedCritMultiplier,
  splashDamageRatio,
  executeDamageMultiplier,
  canSpreadDotDepth,
  effectiveFreezeDuration,
  DOT_SPREAD_MAX_DEPTH,
  DOT_SPREAD_MAX_TARGETS,
  canAutoCastStartSkill,
  pickStartSkillTarget,
  freezeDurationForTarget,
  damageTargetWithFollowup,
  computeBloodEdgeBuff,
  computeSliceBuff,
  bloodEdgeHealDamage,
  MAX_DOT_SOURCES,
  createDotSourceSlots,
  resetDotSourceSlots,
  applyDotSource,
  summarizeDotSources,
  tickDotSources,
  pickDotSpreadSource,
  resolveDotDamageStep,
  type DotSlotSummary,
  type DotSpreadSource,
  type DotStepResult,
} from "./combat";
import { AWAKEN_PROJECTILE_SLOW_MUL } from "./mastery";
import { Rng } from "./rng";

describe("伤害与暴击", () => {
  it("forceCrit 必定暴击并乘暴击倍率", () => {
    const rng = new Rng(1);
    const roll = rollDamage(
      100,
      { critChance: 0, critDmgMul: 2.5 },
      rng,
      0,
      true,
    );
    expect(roll.crit).toBe(true);
    expect(roll.amount).toBeCloseTo(250);
  });

  it("暴击率 0 且无加成时不暴击", () => {
    const rng = new Rng(2);
    for (let i = 0; i < 20; i++) {
      const roll = rollDamage(50, { critChance: 0, critDmgMul: 2 }, rng);
      expect(roll.crit).toBe(false);
      expect(roll.amount).toBe(50);
    }
  });

  it("暴击率与额外暴击率叠加并被夹紧到 1", () => {
    const always = rollDamage(
      10,
      { critChance: 1.5, critDmgMul: 2 },
      new Rng(3),
    );
    expect(always.crit).toBe(true);
    expect(always.amount).toBe(20);

    const rng = new Rng(4);
    let crits = 0;
    for (let i = 0; i < 1000; i++) {
      if (rollDamage(10, { critChance: 0.2, critDmgMul: 3 }, rng, 0.3).crit)
        crits++;
    }
    // 期望约 500 次
    expect(crits).toBeGreaterThan(430);
    expect(crits).toBeLessThan(570);
  });

  it("同种子结果可复现", () => {
    const a = new Rng(77);
    const b = new Rng(77);
    for (let i = 0; i < 20; i++) {
      expect(rollDamage(100, { critChance: 0.3, critDmgMul: 2 }, a)).toEqual(
        rollDamage(100, { critChance: 0.3, critDmgMul: 2 }, b),
      );
    }
  });
});

describe("减速语义", () => {
  it("slowPct 是减速比例：0.4 = 减速 40%、剩余移速 0.6", () => {
    expect(slowSpeedMultiplier(0.4)).toBeCloseTo(0.6);
    expect(slowSpeedMultiplier(0.5)).toBeCloseTo(0.5);
    expect(slowSpeedMultiplier(-1)).toBe(1);
    expect(slowSpeedMultiplier(1.5)).toBe(0);
  });

  it("多个减速取最强减速与最长持续时间", () => {
    const first = mergeSlowState(1, 0, 0.4, 2);
    expect(first.speedMul).toBeCloseTo(0.6);
    expect(first.timer).toBe(2);
    // 更弱但不同持续时间的减速不会把速度覆盖得更慢，但保留较长计时
    const weaker = mergeSlowState(first.speedMul, first.timer, 0.3, 3);
    expect(weaker.speedMul).toBeCloseTo(0.6);
    expect(weaker.timer).toBe(3);
    // 更强的减速立刻生效
    const stronger = mergeSlowState(weaker.speedMul, weaker.timer, 0.5, 1);
    expect(stronger.speedMul).toBeCloseTo(0.5);
    expect(stronger.timer).toBe(3);
    expect(mergeSlowState(1, 0, 0, 0)).toEqual({ speedMul: 1, timer: 0 });
  });

  it("投射物觉醒增强减速比例，而不是放大剩余移速系数", () => {
    // 寒冰箭基础 slow = 0.5（减速 50%），觉醒后减速 62.5%（速度 ×0.375）
    const awakenedSlowPct = 0.5 * AWAKEN_PROJECTILE_SLOW_MUL;
    expect(slowSpeedMultiplier(awakenedSlowPct)).toBeCloseTo(0.375);
    expect(slowSpeedMultiplier(awakenedSlowPct)).toBeLessThan(0.5);
  });
});

describe("同一次范围结算的目标快照", () => {
  interface Dummy {
    id: number;
    active: boolean;
    activationId: number;
    kind: "original" | "child";
  }

  it("处理过程中分裂生成到后方空槽的子怪不会被同一发 AOE 命中", () => {
    const pool: Dummy[] = [
      { id: 0, active: true, activationId: 1, kind: "original" },
      { id: 1, active: true, activationId: 2, kind: "original" },
      { id: 2, active: false, activationId: 0, kind: "original" },
      { id: 3, active: false, activationId: 0, kind: "original" },
    ];
    const hitIds: number[] = [];
    const count = resolveCombatTargets(
      pool,
      (e) => e.activationId,
      (e) => e.active,
      (e) => {
        hitIds.push(e.id);
        e.active = false;
        if (e.id === 0) {
          // 模拟分裂：向后方空槽填充新子怪
          pool[2] = { id: 100, active: true, activationId: 10, kind: "child" };
        }
      },
    );
    expect(count).toBe(2);
    expect(hitIds).toEqual([0, 1]);
    expect(pool[2].kind).toBe("child");
    expect(pool[2].active).toBe(true);
  });

  it("目标在轮到它之前死亡且槽位被复用时，不会把槽位里的新单位当成旧目标结算", () => {
    const pool: Dummy[] = [
      { id: 0, active: true, activationId: 1, kind: "original" },
      { id: 1, active: true, activationId: 2, kind: "original" },
    ];
    const seenActivations: number[] = [];
    const count = resolveCombatTargets(
      pool,
      (e) => e.activationId,
      () => true,
      (e) => {
        seenActivations.push(e.activationId);
        if (e.id === 0) {
          // 模拟连锁效果提前杀死槽位 1，并在同一槽位对象上原地激活新子怪
          pool[1].active = false;
          pool[1].activationId = 3;
          pool[1].kind = "child";
          pool[1].active = true;
        }
      },
    );
    expect(count).toBe(1);
    expect(seenActivations).toEqual([1]);
  });
});

describe("期望暴击倍率（纯逻辑）", () => {
  it("与 rollDamage 概率模型一致：1 + 有效暴击率 × (暴伤 - 1)", () => {
    expect(
      expectedCritMultiplier({ critChance: 0.05, critDmgMul: 2 }),
    ).toBeCloseTo(1.05, 8);
    expect(
      expectedCritMultiplier({ critChance: 0.2, critDmgMul: 2.5 }, 0.1),
    ).toBeCloseTo(1 + 0.3 * 1.5, 8);
    expect(
      expectedCritMultiplier({ critChance: -0.2, critDmgMul: 2 }),
    ).toBeCloseTo(1, 8);
    expect(
      expectedCritMultiplier({ critChance: 1.5, critDmgMul: 2 }),
    ).toBeCloseTo(2, 8);
  });
});

describe("处决增伤（审判）", () => {
  it("目标生命比例不高于阈值时按 +bonus 增伤，否则为 1；非法参数安全返回 1", () => {
    expect(executeDamageMultiplier(35, 100, 0.35, 0.5)).toBeCloseTo(1.5);
    expect(executeDamageMultiplier(34, 100, 0.35, 0.5)).toBeCloseTo(1.5);
    expect(executeDamageMultiplier(36, 100, 0.35, 0.5)).toBe(1);
    expect(executeDamageMultiplier(10, 100, 0, 0.5)).toBe(1);
    expect(executeDamageMultiplier(10, 100, 0.35, 0)).toBe(1);
    expect(executeDamageMultiplier(10, 0, 0.35, 0.5)).toBe(1);
  });
});

describe("毒蛇钉刺传播深度与冻结时长（纯逻辑）", () => {
  it("死亡传染最多 2 个目标、最多传播 2 层（初始层 0 可传到 1、2 层）", () => {
    expect(DOT_SPREAD_MAX_TARGETS).toBe(2);
    expect(DOT_SPREAD_MAX_DEPTH).toBe(2);
    expect(canSpreadDotDepth(0)).toBe(true);
    expect(canSpreadDotDepth(1)).toBe(true);
    expect(canSpreadDotDepth(2)).toBe(false);
    expect(canSpreadDotDepth(5)).toBe(false);
    expect(canSpreadDotDepth(-1)).toBe(true);
  });

  it("冻结时长对精英/巨型等抗性目标减半，非法时长安全为 0", () => {
    expect(effectiveFreezeDuration(1.2, false)).toBeCloseTo(1.2);
    expect(effectiveFreezeDuration(1.2, true)).toBeCloseTo(0.6);
    expect(effectiveFreezeDuration(-1, false)).toBe(0);
    expect(effectiveFreezeDuration(0, true)).toBe(0);
  });
});

describe("溅射副伤害比例（主目标满伤、波及副目标折扣）", () => {
  it("主目标恒为 1，非主目标取 splashMul（缺省为 1）", () => {
    expect(splashDamageRatio(true, 0.35)).toBe(1);
    expect(splashDamageRatio(false, 0.35)).toBeCloseTo(0.35, 8);
    expect(splashDamageRatio(false)).toBe(1);
    expect(splashDamageRatio(false, 0.4)).toBeCloseTo(0.4, 8);
  });
});

describe("P0 场景与模型共享纯规则（隐身、初始索敌、切割）", () => {
  it("隐身期间自动普攻停手，隐身结束后恢复", () => {
    expect(canAutoCastStartSkill(0)).toBe(true);
    expect(canAutoCastStartSkill(2.4)).toBe(false);
    expect(canAutoCastStartSkill(0.01)).toBe(false);
    expect(canAutoCastStartSkill(0, true)).toBe(false);
    expect(canAutoCastStartSkill(2.4, true)).toBe(false);
  });

  it("初始技能索敌取射程内最近目标而非最高血量目标", () => {
    const nearTrash = { active: true, x: 2, y: 0, hp: 20 };
    const farBrute = { active: true, x: 3.5, y: 0, hp: 500 };
    const deadClose = { active: false, x: 0.5, y: 0, hp: 10 };
    expect(
      pickStartSkillTarget(0, 0, 3.8, [nearTrash, farBrute, deadClose]),
    ).toBe(nearTrash);
    expect(pickStartSkillTarget(0, 0, 1.5, [nearTrash, farBrute])).toBeNull();
    expect(pickStartSkillTarget(0, 0, 10, [deadClose])).toBeNull();
  });

  it("切割无冷却可随时覆盖、持续 2 秒/点、不锁历史最高倍率且每层精研增益 +25%", () => {
    const first = computeSliceBuff(8, 0.1, 2, 1, 2);
    expect(first.sliceTimer).toBe(16);
    expect(first.sliceSpeedMul).toBeCloseTo(1.8, 8);

    // 无冷却低连击可立即覆盖倍率与持续时间，而不是永久锁在 1.8
    const lowAfter = computeSliceBuff(1, 0.1, 2, 1, 2);
    expect(lowAfter.sliceSpeedMul).toBeCloseTo(1.1, 8);
    expect(lowAfter.sliceTimer).toBe(2);

    // 10 点连击：持续 20 秒、攻速 200%
    const full = computeSliceBuff(10, 0.1, 2, 1, 2);
    expect(full.sliceTimer).toBe(20);
    expect(full.sliceSpeedMul).toBeCloseTo(2, 8);

    // growthMul = masteryDamageMul(lv) 时，3 点连击下攻速增益幅度每层精确 ×1.25
    const muls = [1, 1.25, 1.5625, 1.953125];
    const uplifts = muls.map(
      (m) => computeSliceBuff(3, 0.1, 2, m, 2).sliceSpeedMul - 1,
    );
    for (let i = 1; i < uplifts.length; i++) {
      expect(uplifts[i]! / uplifts[i - 1]!).toBeCloseTo(1.25, 8);
    }
  });
});

describe("血刃普攻增伤/吸血增益纯规则", () => {
  it("无冷却可随时覆盖、持续 1 秒/点、普攻增伤固定 +10%、每点立即回复 0.8% 最大生命且精研每层 +25%", () => {
    const first = computeBloodEdgeBuff(10, 0.1, 1, 1, 0.008);
    expect(first.bloodTimer).toBe(10);
    expect(first.bloodDmgMul).toBeCloseTo(1.1, 8);
    expect(first.castHealPct).toBeCloseTo(0.08, 8);

    const low = computeBloodEdgeBuff(1, 0.1, 1, 1, 0.008);
    expect(low.bloodTimer).toBe(1);
    expect(low.bloodDmgMul).toBeCloseTo(1.1, 8);
    expect(low.castHealPct).toBeCloseTo(0.008, 8);

    const grown = computeBloodEdgeBuff(3, 0.1, 1.25, 1, 0.008);
    expect(grown.bloodDmgMul - 1).toBeCloseTo(0.1 * 1.25, 8);
    expect(grown.castHealPct).toBeCloseTo(0.024, 8);
  });

  it("血刃回血转伤：实际回复生命 × 10% 造成额外伤害，无效输入为 0", () => {
    expect(bloodEdgeHealDamage(10, 0.1)).toBeCloseTo(1, 8);
    expect(bloodEdgeHealDamage(7.5, 0.1)).toBeCloseTo(0.75, 8);
    expect(bloodEdgeHealDamage(0, 0.1)).toBe(0);
    expect(bloodEdgeHealDamage(-5, 0.1)).toBe(0);
    expect(bloodEdgeHealDamage(10, 0)).toBe(0);
    expect(bloodEdgeHealDamage(Number.NaN, 0.1)).toBe(0);
  });
});

describe("DoT 多来源叠加槽位", () => {
  const makeSummary = (): DotSlotSummary => ({
    dps: 0,
    timeLeft: 0,
    spreadRadius: 0,
  });
  const makeSpread = (): DotSpreadSource => ({
    key: "",
    dps: 0,
    dur: 0,
    radius: 0,
    depth: 0,
    vulnAmp: 0,
    vulnDur: 0,
  });

  it("不同来源 key 的 DoT 同时生效且 DPS 相加", () => {
    const slots = createDotSourceSlots();
    const sum = makeSummary();
    expect(applyDotSource(slots, "serpent-sting", 28, 5)).toBe(true);
    expect(applyDotSource(slots, "meteor", 20, 4)).toBe(true);
    summarizeDotSources(slots, sum);
    expect(sum.dps).toBeCloseTo(48, 8);
    expect(sum.timeLeft).toBeCloseTo(5, 8);

    tickDotSources(slots, 4.5);
    summarizeDotSources(slots, sum);
    expect(sum.dps).toBeCloseTo(28, 8);
    expect(sum.timeLeft).toBeCloseTo(0.5, 8);

    tickDotSources(slots, 0.6);
    summarizeDotSources(slots, sum);
    expect(sum.dps).toBe(0);
    expect(sum.timeLeft).toBe(0);
  });

  it("同一来源 key 重复施加也按独立实例叠层且各自独立计时", () => {
    const slots = createDotSourceSlots();
    const sum = makeSummary();
    applyDotSource(slots, "serpent-sting", 28, 5);
    applyDotSource(slots, "serpent-sting", 20, 2);
    summarizeDotSources(slots, sum);
    expect(sum.dps).toBeCloseTo(48, 8);
    expect(sum.timeLeft).toBeCloseTo(5, 8);

    tickDotSources(slots, 2.1);
    summarizeDotSources(slots, sum);
    expect(sum.dps).toBeCloseTo(28, 8);

    applyDotSource(slots, "serpent-sting", 32, 5);
    summarizeDotSources(slots, sum);
    expect(sum.dps).toBeCloseTo(60, 8);
  });

  it("槽位到期复用时清空旧的传染半径、传染深度与完整时长", () => {
    const slots = createDotSourceSlots();
    applyDotSource(slots, "serpent-sting", 30, 5, 3.2, 1);
    tickDotSources(slots, 6);
    applyDotSource(slots, "serpent-sting", 20, 4, 0, 0);
    const spread = makeSpread();
    expect(pickDotSpreadSource(slots, spread)).toBe(false);
  });

  it("死亡传染只挑带传染半径的来源自身 DPS，不打包其他来源的高 DoT", () => {
    const slots = createDotSourceSlots();
    applyDotSource(slots, "serpent-sting", 28, 5, 3.2, 0);
    applyDotSource(slots, "shadow-word-pain", 90, 5);
    const spread = makeSpread();
    expect(pickDotSpreadSource(slots, spread)).toBe(true);
    expect(spread.key).toBe("serpent-sting");
    expect(spread.dps).toBeCloseTo(28, 8);
    expect(spread.dur).toBeCloseTo(5, 8);
    expect(spread.radius).toBeCloseTo(3.2, 8);
    expect(spread.depth).toBe(0);
  });

  it("满槽时替换剩余时间最短的槽且数组长度不变", () => {
    const slots = createDotSourceSlots();
    expect(slots).toHaveLength(MAX_DOT_SOURCES);
    for (let i = 0; i < MAX_DOT_SOURCES; i++) {
      applyDotSource(slots, `skill-${i}`, 10 + i, 10 - i * 0.5);
    }
    const sum = makeSummary();
    summarizeDotSources(slots, sum);
    expect(sum.dps).toBeCloseTo(((10 + 17) * 8) / 2, 8);
    applyDotSource(slots, "new-source", 99, 10);
    expect(slots).toHaveLength(MAX_DOT_SOURCES);
    summarizeDotSources(slots, sum);
    expect(sum.dps).toBeCloseTo(((10 + 17) * 8) / 2 - 17 + 99, 8);

    resetDotSourceSlots(slots);
    summarizeDotSources(slots, sum);
    expect(sum.dps).toBe(0);
    expect(sum.timeLeft).toBe(0);
  });

  it("非致死吸血 DoT 槽位参数写入，并在到期复用与重置时清空", () => {
    const slots = createDotSourceSlots();
    applyDotSource(slots, "devouring-plague", 3, 6, 0, 0, 0, 0, true, 0.05);
    expect(slots[0]!.nonLethal).toBe(true);
    expect(slots[0]!.lifestealPct).toBeCloseTo(0.05, 8);

    tickDotSources(slots, 7);
    applyDotSource(slots, "meteor", 20, 4);
    expect(slots[0]!.nonLethal).toBe(false);
    expect(slots[0]!.lifestealPct).toBe(0);

    applyDotSource(slots, "devouring-plague", 3, 6, 0, 0, 0, 0, true, 0.05);
    resetDotSourceSlots(slots);
    expect(slots.every((s) => !s.nonLethal && s.lifestealPct === 0)).toBe(true);
  });

  it("噬灵瘟疫弱腐蚀对普通低血怪与高级怪均不致死，仅按实际掉血的 5% 回血", () => {
    const slots = createDotSourceSlots();
    applyDotSource(slots, "devouring-plague", 3, 6, 0, 0, 0, 0, true, 0.05);
    const out: DotStepResult = { hpAfter: 0, lifesteal: 0 };

    resolveDotDamageStep(slots, 20, 1, 1, out);
    expect(out.hpAfter).toBeCloseTo(17, 8);
    expect(out.lifesteal).toBeCloseTo(3 * 0.05, 8);

    resolveDotDamageStep(slots, 2, 1, 1, out);
    expect(out.hpAfter).toBe(1);
    expect(out.lifesteal).toBeCloseTo(1 * 0.05, 8);

    resolveDotDamageStep(slots, 1, 1, 1, out);
    expect(out.hpAfter).toBe(1);
    expect(out.lifesteal).toBe(0);

    resolveDotDamageStep(slots, 5000, 1, 1, out);
    expect(out.hpAfter).toBe(4997);
    expect(out.lifesteal).toBeCloseTo(3 * 0.05, 8);
  });

  it("多个非致死实例叠加仍只打到剩 1 血；与普通致死 DoT 共存时致死 DoT 可击杀且不产生吸血", () => {
    const multiWeak = createDotSourceSlots();
    applyDotSource(multiWeak, "devouring-plague", 3, 6, 0, 0, 0, 0, true, 0.05);
    applyDotSource(multiWeak, "devouring-plague", 3, 6, 0, 0, 0, 0, true, 0.05);
    const out: DotStepResult = { hpAfter: 0, lifesteal: 0 };
    resolveDotDamageStep(multiWeak, 2, 1, 1, out);
    expect(out.hpAfter).toBe(1);
    expect(out.lifesteal).toBeCloseTo(0.05, 8);

    const mixed = createDotSourceSlots();
    applyDotSource(mixed, "devouring-plague", 4, 6, 0, 0, 0, 0, true, 0.05);
    applyDotSource(mixed, "meteor", 6, 4);
    resolveDotDamageStep(mixed, 10, 1, 1, out);
    expect(out.hpAfter).toBe(1);
    expect(out.lifesteal).toBeCloseTo(3 * 0.05, 8);

    const lethal = createDotSourceSlots();
    applyDotSource(lethal, "devouring-plague", 4, 6, 0, 0, 0, 0, true, 0.05);
    applyDotSource(lethal, "meteor", 20, 4);
    resolveDotDamageStep(lethal, 10, 1, 1, out);
    expect(out.hpAfter).toBe(0);
    expect(out.lifesteal).toBe(0);

    resolveDotDamageStep(multiWeak, 20, 0, 1, out);
    expect(out.hpAfter).toBe(20);
    expect(out.lifesteal).toBe(0);
  });
});

describe("回归：DoT 非有限输入、冻结抗性与池槽复用快照", () => {
  it("DoT 槽拒绝非有限 dps / dur，结算拒绝非有限 dt / vulnMul", () => {
    const slots = createDotSourceSlots();
    expect(applyDotSource(slots, "nan", Number.NaN, 3)).toBe(false);
    expect(applyDotSource(slots, "inf", 10, Number.POSITIVE_INFINITY)).toBe(
      false,
    );
    expect(applyDotSource(slots, "ok", 10, 3)).toBe(true);
    const out: DotStepResult = { hpAfter: 100, lifesteal: 0 };
    resolveDotDamageStep(slots, 100, Number.NaN, 1, out);
    expect(out.hpAfter).toBe(100);
    resolveDotDamageStep(slots, 100, 0.1, Number.NaN, out);
    expect(out.hpAfter).toBe(100);
  });

  it("Boss 冻结减免只乘一次 0.35，不叠加精英减半", () => {
    expect(freezeDurationForTarget(4, true, true)).toBeCloseTo(4 * 0.35);
    expect(freezeDurationForTarget(4, false, true)).toBeCloseTo(2);
    expect(freezeDurationForTarget(4, false, false)).toBeCloseTo(4);
  });

  it("damageTargetWithFollowup 在目标死亡且槽位被新怪复用时不再把后续效果施加给新怪", () => {
    const slot = { active: true, activationId: 10, dot: 0 };
    damageTargetWithFollowup(
      slot,
      (t) => {
        t.active = false;
        t.active = true;
        t.activationId = 11;
      },
      (t) => {
        t.dot += 1;
      },
    );
    expect(slot.dot).toBe(0);

    const alive = { active: true, activationId: 20, dot: 0 };
    damageTargetWithFollowup(
      alive,
      () => {},
      (t) => {
        t.dot += 1;
      },
    );
    expect(alive.dot).toBe(1);
  });

  it("pickStartSkillTarget 支持目标可达过滤，跳过墙后最近敌人而选可达敌人", () => {
    const blocked = { active: true, x: 1, y: 0 };
    const reachable = { active: true, x: 2.5, y: 0 };
    expect(
      pickStartSkillTarget(0, 0, 5, [blocked, reachable], (t) => t !== blocked),
    ).toBe(reachable);
  });
});

describe("区域首跳延迟共享规则", () => {
  it("首跳延迟取 min(0.15, interval/2)，非正间隔安全为 0", () => {
    expect(zoneFirstTickDelay(0.5)).toBeCloseTo(0.15);
    expect(zoneFirstTickDelay(0.2)).toBeCloseTo(0.1);
    expect(zoneFirstTickDelay(0)).toBe(0);
  });
});

describe("减速槽过期与非有限慢速保护", () => {
  it("currentTimer 已归零时忽略残留 currentSpeedMul；NaN 减速比例视为无减速", () => {
    expect(mergeSlowState(0.5, 0, 0.2, 2)).toEqual({ speedMul: 0.8, timer: 2 });
    expect(slowSpeedMultiplier(Number.NaN)).toBe(1);
  });
});
