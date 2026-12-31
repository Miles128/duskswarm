import { describe, expect, it } from "vitest";
import { LEARNABLE_SKILLS, getLearnableSkill } from "./skills";
import {
  estimateLearnableSkillDps,
  estimateLearnableSingleTargetDps,
  estimateLearnableTargets,
  learnableBeamSpec,
  learnableProjectileSpec,
  learnableStrikeSpec,
  learnableSkillEqDpsTarget,
  learnableGroupBudgetRatio,
  strikeAcquireRangeOf,
  skillModelCooldown,
  masteryDamageMul,
  AWAKEN_SINGLE_LV3_MIN_RATIO,
  AWAKEN_SINGLE_LV3_MAX_RATIO,
  SKILL_EQ_DPS_TARGET,
} from "./mastery";
import {
  computeCastParts,
  computeSingleTargetPointParts,
  kindUsesSpecDotMul,
  type SkillModelShape,
  singleTargetProbePoints,
  segmentCircleFirstHit,
} from "./skillModel";
import { callStrikeSplashRule } from "./skillPatterns";
import * as M from "./mastery";

const pool = LEARNABLE_SKILLS.filter((s) => s.inPool);
const poolProjectiles = pool.filter((s) => s.kind === "projectile");

function fullSpec(
  def: (typeof pool)[number],
  awakened: boolean,
): SkillModelShape & { damageMul: number } {
  switch (def.kind) {
    case "projectile":
      return learnableProjectileSpec(def, awakened);
    case "nova":
      return M.learnableNovaSpec(def, awakened);
    case "cone":
      return M.learnableConeSpec(def, awakened);
    case "dash":
      return M.learnableDashSpec(def, awakened);
    case "strike":
      return learnableStrikeSpec(def, awakened);
    case "beam":
      return learnableBeamSpec(def, awakened);
    case "call":
      return M.learnableCallSpec(def, awakened);
    case "orbit":
      return M.learnableOrbitSpec(def, awakened);
    default:
      return { damageMul: 1, dotMul: 1 };
  }
}

describe("统一几何伤害模型（skillModel）与精研跨层契约", () => {
  it("在池投射物在 Lv0 与觉醒 Lv3 的全有效射程上对单体（小体型半径）均非零直接命中", () => {
    expect(poolProjectiles.length).toBeGreaterThanOrEqual(6);
    for (const def of poolProjectiles) {
      for (const awakened of [false, true]) {
        const spec = learnableProjectileSpec(def, awakened);
        for (const radius of [0.28, 0.34]) {
          for (let d = 1.5; d <= def.range + 1e-6; d += 0.4) {
            const p = computeCastParts(def, "projectile", spec, {
              singleDistance: d,
              singleTargetRadius: radius,
            });
            expect(
              p.singleDirect,
              `${def.id} awaken=${awakened} d=${d.toFixed(2)} r=${radius}`,
            ).toBeGreaterThan(0);
          }
          const endP = computeCastParts(def, "projectile", spec, {
            singleDistance: def.range,
            singleTargetRadius: radius,
          });
          expect(endP.singleDirect, `${def.id} 最大射程端点`).toBeGreaterThan(
            0,
          );
        }
      }
    }
  });

  it("同一空间探针集上觉醒 Lv3 对任何交战距离/体型都不出现单伤衰减或 0 伤（最终 spec 含 damageMul/dotMul）", () => {
    for (const def of pool) {
      if (def.kind === "buff") continue;
      const bSpec = fullSpec(def, false);
      const aSpec = fullSpec(def, true);
      const dm = aSpec.damageMul ?? 1;
      // 安全夹紧边界 [0.18, 1] 中的下限不触发（所有技能 damageMul 自然高于 0.2）
      expect(dm, `${def.id} damageMul 不触下限`).toBeGreaterThan(0.2);
      expect(dm, `${def.id} damageMul 上限`).toBeLessThanOrEqual(1);

      const pBList = singleTargetProbePoints(def, def.kind, bSpec);
      const dsB = kindUsesSpecDotMul(def.kind) ? (bSpec.dotMul ?? 1) : 1;
      const dsA = kindUsesSpecDotMul(def.kind) ? (aSpec.dotMul ?? 1) : 1;
      for (let j = 0; j < pBList.length; j++) {
        const pb = computeSingleTargetPointParts(
          def,
          def.kind,
          bSpec,
          pBList[j]!,
        );
        const pa = computeSingleTargetPointParts(
          def,
          def.kind,
          aSpec,
          pBList[j]!,
        );
        const bTot = pb.direct + pb.dot * dsB;
        if (bTot <= 1e-6) continue; // 基准本身打不到的位置不作对单约束
        const aTot = pa.direct * dm + pa.dot * dsA;
        const pt = pBList[j]!;
        const ratio =
          (aTot / bTot) * (masteryDamageMul(3) / masteryDamageMul(2));
        expect(
          aTot,
          `${def.id} Lv3 在 d=${pt.x.toFixed(2)} r=${pt.radius} 处 0 伤`,
        ).toBeGreaterThan(0);
        expect(
          ratio,
          `${def.id} Lv3/Lv2 在 d=${pt.x.toFixed(2)} r=${pt.radius} 处比值`,
        ).toBeGreaterThanOrEqual(AWAKEN_SINGLE_LV3_MIN_RATIO - 1e-6);
      }
    }
  });

  it("冷却/能量消耗翻倍时群伤与对单模型 DPS 精确减半，无冷却连击增益时长翻倍则翻倍（缓存不串参）", () => {
    for (const def of pool) {
      const cd = def.cooldown ?? 0;
      const noCdComboBuff = cd === 0 && (def.energyCost ?? 0) <= 0;
      const scaled = noCdComboBuff
        ? {
            ...def,
            durationPerCombo: (def.durationPerCombo ?? 0) * 2,
          }
        : cd > 0
          ? { ...def, cooldown: cd * 2 }
          : { ...def, cooldown: 0, energyCost: (def.energyCost ?? 10) * 2 };
      const factor = noCdComboBuff ? 2 : 0.5;
      expect(estimateLearnableSkillDps(scaled, 0), def.id).toBeCloseTo(
        estimateLearnableSkillDps(def, 0) * factor,
        8,
      );
      expect(estimateLearnableSkillDps(scaled, 3), def.id).toBeCloseTo(
        estimateLearnableSkillDps(def, 3) * factor,
        8,
      );
      expect(estimateLearnableSingleTargetDps(scaled, 3), def.id).toBeCloseTo(
        estimateLearnableSingleTargetDps(def, 3) * factor,
        8,
      );
    }
  });

  it("精研模型与 skillModel 结算一致：对单每层保护正增长、对群每层正增长，等级间曲线单调", () => {
    expect(pool.length).toBe(46);
    for (const def of pool) {
      const g = [0, 1, 2, 3].map((lv) => estimateLearnableSkillDps(def, lv));
      const st = [0, 1, 2, 3].map((lv) =>
        estimateLearnableSingleTargetDps(def, lv),
      );
      for (const v of [...g, ...st]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThan(0);
      }
      expect(g[1]! / g[0]!, def.id).toBeCloseTo(1.25, 8);
      expect(g[2]! / g[1]!, def.id).toBeCloseTo(1.25, 8);
      expect(g[3]! / g[2]!, def.id).toBeGreaterThan(1.02);
      expect(g[3]! / g[2]!, def.id).toBeLessThan(2.4);
      for (let lv = 1; lv <= 3; lv++) {
        const r = st[lv]! / st[lv - 1]!;
        expect(r).toBeGreaterThanOrEqual(AWAKEN_SINGLE_LV3_MIN_RATIO - 1e-6);
        expect(r).toBeLessThanOrEqual(AWAKEN_SINGLE_LV3_MAX_RATIO + 1e-6);
      }
      // 孤立单目标不会被穿透额外次数虚增，也不受怪群覆盖人数虚增
      expect(estimateLearnableTargets(def, 0)).toBeGreaterThanOrEqual(1);
    }
  });

  it("伤害线性缩放与 WeakMap 缓存正确：基础伤害翻倍模型输出精确翻倍", () => {
    for (const def of pool.slice(0, 8)) {
      const d0 = estimateLearnableSkillDps(def, 0);
      const doubled = estimateLearnableSkillDps(
        { ...def, damage: def.damage * 2 },
        0,
      );
      expect(doubled).toBeCloseTo(d0 * 2, 6);
    }
  });

  it("暗言术·痛觉醒溅射真实生效，模型不再靠压暗主目标 DoT 凑数", () => {
    const swp = getLearnableSkill("shadow-word-pain")!;
    const baseSpec = learnableBeamSpec(swp, false);
    const awSpec = learnableBeamSpec(swp, true);
    expect(baseSpec.dotSplashRadiusMul).toBe(1);
    expect(baseSpec.dotSplashMaxAdd).toBe(0);
    expect(awSpec.dotSplashRadiusMul!).toBeGreaterThan(1);
    expect(awSpec.dotSplashMaxAdd!).toBeGreaterThan(0);

    const pBase = computeCastParts(swp, "beam", baseSpec);
    const pAw = computeCastParts(swp, "beam", awSpec);
    expect(pAw.groupDot).toBeGreaterThan(pBase.groupDot);
    expect(estimateLearnableSingleTargetDps(swp, 3)).toBeGreaterThan(
      estimateLearnableSingleTargetDps(swp, 2),
    );
    // 场景 dot = dotDps * spec.dotMul；模型对单也按同一 spec.dotMul 计
    expect(awSpec.dotMul).toBeGreaterThan(0.7);
    expect(awSpec.dotMul).toBeLessThanOrEqual(1);
  });

  it("strike 索敌 rangeMul 与场景共享同一函数且随觉醒生效", () => {
    const evis = getLearnableSkill("eviscerate")!;
    const b = learnableStrikeSpec(evis, false);
    const aw = learnableStrikeSpec(evis, true);
    expect(aw.rangeMul).toBeGreaterThan(1);
    expect(strikeAcquireRangeOf(3.6, 1, aw)).toBeCloseTo(3.6 * aw.rangeMul, 8);
    expect(strikeAcquireRangeOf(3.6, 1, aw)).toBeGreaterThan(
      strikeAcquireRangeOf(3.6, 1, b),
    );
  });

  it("burst 坠落溅射共享规则：仅 burst 首段按 splashMul 折算非主目标，后续段与 aoe 保持全段等伤（与原场景一致）", () => {
    expect(callStrikeSplashRule("burst", 0.22, true)).toEqual({
      splashMul: 0.22,
      primaryScaled: true,
    });
    expect(callStrikeSplashRule("burst", undefined, true)).toEqual({
      splashMul: 1,
      primaryScaled: true,
    });
    expect(callStrikeSplashRule("burst", 0.22, false)).toEqual({
      splashMul: 1,
      primaryScaled: false,
    });
    expect(callStrikeSplashRule("aoe", 0.22, true)).toEqual({
      splashMul: 1,
      primaryScaled: false,
    });
  });

  it("扫掠线段圆相交不漏高速薄目标，也不误报远离线段", () => {
    // 线段跨过圆心但端点都在圆外
    expect(segmentCircleFirstHit(-2, 0, 2, 0, 0, 0, 0.5)).toBeCloseTo(0.375, 6);
    expect(segmentCircleFirstHit(-2, 2, 2, 2, 0, 0, 0.5)).toBe(-1);
  });

  it("精研冷却模型契约与 groupDpsFactor 参考目标函数保持有效", () => {
    for (const def of pool) {
      const cd = skillModelCooldown(def);
      expect(cd).toBeGreaterThan(0);
      expect(estimateLearnableSkillDps(def, 3)).toBeCloseTo(
        (estimateLearnableSkillDps(def, 3) / masteryDamageMul(3)) *
          masteryDamageMul(3),
        6,
      );
    }
    const aoe = pool.find((s) => s.role === "aoe" && s.groupDpsFactor)!;
    expect(learnableSkillEqDpsTarget(aoe)).toBeCloseTo(
      SKILL_EQ_DPS_TARGET * aoe.groupDpsFactor!,
      6,
    );
    const burst = pool.find((s) => s.role === "burst")!;
    expect(learnableSkillEqDpsTarget(burst)).toBeCloseTo(
      SKILL_EQ_DPS_TARGET,
      6,
    );
    // groupDpsFactor 不再是孤立死字段：同时驱动参考预算与预算兑现率纯函数
    const scaledFactor = {
      ...aoe,
      groupDpsFactor: aoe.groupDpsFactor! * 2,
    };
    expect(learnableSkillEqDpsTarget(scaledFactor)).toBeCloseTo(
      learnableSkillEqDpsTarget(aoe) * 2,
      6,
    );
    for (const s of pool) {
      const r = learnableGroupBudgetRatio(s);
      expect(Number.isFinite(r)).toBe(true);
      expect(r).toBeGreaterThan(0);
      expect(r).toBeCloseTo(
        estimateLearnableSkillDps(s, 0) / learnableSkillEqDpsTarget(s),
        8,
      );
    }
  });
});

describe("向后甩击与回旋飞刃模型", () => {
  it("回身甩击（猎人）模型对单非零、对群大于对单且对单 DPS 低于常规片伤均值", () => {
    const aoes = pool.filter((s) => s.role === "aoe");
    const avgSingleDps =
      aoes.reduce(
        (sum, s) => sum + M.estimateLearnableSingleTargetDps(s, 0),
        0,
      ) / aoes.length;
    const def = getLearnableSkill("hunter-backlash")!;
    const spec = M.learnableConeSpec(def, false);
    const parts = computeCastParts(def, "cone", spec);
    expect(parts.singleDirect).toBeGreaterThan(0);
    expect(parts.groupDirect).toBeGreaterThan(parts.singleDirect);
    expect(M.estimateLearnableSingleTargetDps(def, 0)).toBeLessThan(
      avgSingleDps,
    );
    const d0 = estimateLearnableSkillDps(def, 0);
    const d3 = estimateLearnableSkillDps(def, 3);
    expect(d3).toBeGreaterThan(d0);
  });

  it("回旋飞刃（潜行者回身甩刃）去程/回程各命中，两侧探针非零且群伤高于单伤，觉醒双刃提升覆盖", () => {
    const def = getLearnableSkill("rogue-backlash")!;
    expect(def.kind).toBe("projectile");
    expect(def.boomerang).toBe(true);
    const baseSpec = M.learnableProjectileSpec(def, false);
    const awSpec = M.learnableProjectileSpec(def, true);
    expect(baseSpec.count).toBe(1);
    expect(awSpec.count).toBe(2);
    expect(awSpec.spreadRad).toBeCloseTo((20 * Math.PI) / 180, 8);
    const parts = computeCastParts(def, "projectile", baseSpec);
    expect(parts.singleDirect).toBeGreaterThan(0);
    expect(parts.groupDirect).toBeGreaterThan(parts.singleDirect);
    expect(parts.groupDirect).toBeGreaterThan(def.damage ?? 0);
    expect(estimateLearnableSkillDps(def, 0)).toBeCloseTo(
      parts.groupDirect / def.cooldown!,
      8,
    );
    expect(M.estimateLearnableSingleTargetDps(def, 0)).toBeGreaterThan(0);
    expect(estimateLearnableSkillDps(def, 3)).toBeGreaterThan(
      estimateLearnableSkillDps(def, 0),
    );
    expect(M.estimateLearnableTargets(def, 0)).toBeGreaterThanOrEqual(1);
  });
});

describe("鞭笞持续通道与奉献地面圈模型", () => {
  it("鞭笞在射程内对单每 0.5 秒一跳共 8 跳，超射程打空", () => {
    const def = getLearnableSkill("shadow-whip")!;
    const spec = M.learnableBeamSpec(def, false);
    const inRange = computeSingleTargetPointParts(def, "beam", spec, {
      x: 6,
      y: 0,
      radius: 0.34,
    });
    expect(inRange.direct).toBeCloseTo(def.damage * 8, 6);
    const outOfRange = computeSingleTargetPointParts(def, "beam", spec, {
      x: 14,
      y: 0,
      radius: 0.34,
    });
    expect(outOfRange.direct).toBe(0);
  });

  it("奉献在脚下生成 8 秒持续灼烧区，觉醒后半径与持续时间增长", () => {
    const def = getLearnableSkill("consecration-wave")!;
    const baseSpec = M.learnableNovaSpec(def, false);
    const awSpec = M.learnableNovaSpec(def, true);
    const p = computeSingleTargetPointParts(def, "nova", baseSpec, {
      x: 2,
      y: 0,
      radius: 0.34,
    });
    expect(p.direct).toBeGreaterThan(def.damage * 10);
    const farP = computeSingleTargetPointParts(def, "nova", baseSpec, {
      x: 6,
      y: 0,
      radius: 0.34,
    });
    expect(farP.direct).toBe(0);
    const awP = computeSingleTargetPointParts(def, "nova", awSpec, {
      x: 5.5,
      y: 0,
      radius: 0.34,
    });
    expect(awP.direct).toBeGreaterThan(0);
  });
});
