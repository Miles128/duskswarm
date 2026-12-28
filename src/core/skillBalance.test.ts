import { describe, expect, it } from "vitest";
import { CLASSES, type ClassId } from "./classes";
import {
  getLearnableSkill,
  LEARNABLE_SKILLS,
  poolSkillsOf,
  novaAllowsEmptyCast,
  skillCooldownTotal,
  type LearnableSkillDef,
} from "./skills";
import {
  estimateLearnableSkillDps,
  estimateStartSkillSingleTargetDpsAt,
  learnableBeamSpec,
  learnableCallSpec,
  learnableConeSpec,
  learnableDashSpec,
  learnableNovaSpec,
  learnableOrbitSpec,
  learnableProjectileSpec,
  learnableShieldSpec,
  learnableStrikeSpec,
  learnableGroupBudgetRatio,
  masteryDamageMul,
  startAwakenDamageScale,
  AWAKEN_SINGLE_LV3_MIN_RATIO,
  AWAKEN_SHIELD_NOVA_RADIUS,
} from "./mastery";
import {
  computeSingleTargetPointParts,
  kindUsesSpecDotMul,
  singleTargetProbePoints,
  type SkillModelShape,
} from "./skillModel";
import {
  backSwingDir,
  moveBackSwingDir,
  orbitSweepHitsPoint,
} from "./skillPatterns";
import {
  canPayMana,
  createRun,
  manaRegenOf,
  payMana,
  regenMana,
  skillManaCostOf,
  tickRogueBladeStorm,
  ultPriestPlagueImpactDamage,
} from "./run";
import { pickCard } from "./cards";
import { BALANCE } from "./balance";

function fullSpec(def: LearnableSkillDef, aw: boolean): SkillModelShape {
  switch (def.kind) {
    case "projectile":
      return learnableProjectileSpec(def, aw);
    case "nova":
      return learnableNovaSpec(def, aw);
    case "cone":
      return learnableConeSpec(def, aw);
    case "dash":
      return learnableDashSpec(def, aw);
    case "strike":
      return learnableStrikeSpec(def, aw);
    case "beam":
      return learnableBeamSpec(def, aw);
    case "call":
      return learnableCallSpec(def, aw);
    case "orbit":
      return learnableOrbitSpec(def, aw);
    default:
      return { damageMul: 1, dotMul: 1 };
  }
}

const shapeCheckedSkills = LEARNABLE_SKILLS.filter(
  (s) => s.kind !== "buff" && s.kind !== "shield",
);

describe("觉醒归一修复回归（同点比较、dotMul 不被覆盖、逐点上下限）", () => {
  it("全部非护盾非增益技能在同一空间探针点上 Lv3/Lv2 单伤比值落在上下限内且不为 0", () => {
    expect(shapeCheckedSkills.length).toBe(44);
    for (const def of shapeCheckedSkills) {
      const bSpec = fullSpec(def, false);
      const aSpec = fullSpec(def, true);
      const dm = (aSpec as { damageMul?: number }).damageMul ?? 1;
      const dsA = kindUsesSpecDotMul(def.kind) ? (aSpec.dotMul ?? 1) : 1;
      const dsB = kindUsesSpecDotMul(def.kind) ? (bSpec.dotMul ?? 1) : 1;
      expect(dm, def.id).toBeGreaterThanOrEqual(0.18);
      expect(dm, def.id).toBeLessThanOrEqual(1);
      const pts = singleTargetProbePoints(def, def.kind, bSpec);
      for (const pt of pts) {
        const pb = computeSingleTargetPointParts(def, def.kind, bSpec, pt);
        const pa = computeSingleTargetPointParts(def, def.kind, aSpec, pt);
        const bTot = pb.direct + pb.dot * dsB;
        if (bTot <= 1e-6) continue;
        const aTot = pa.direct * dm + pa.dot * dsA;
        const ratio =
          (aTot / bTot) * (masteryDamageMul(3) / masteryDamageMul(2));
        expect(
          aTot,
          `${def.id} d=${pt.x} r=${pt.radius} 觉醒0伤`,
        ).toBeGreaterThan(0);
        expect(
          ratio,
          `${def.id} d=${pt.x} r=${pt.radius} 下限`,
        ).toBeGreaterThanOrEqual(AWAKEN_SINGLE_LV3_MIN_RATIO - 1e-6);
        expect(
          ratio,
          `${def.id} d=${pt.x} r=${pt.radius} 上限`,
        ).toBeLessThanOrEqual(BALANCE.mastery.awakenSinglePointMaxRatio + 1e-6);
      }
    }
  });

  it("投射物与 novas 形态定制的 dotMul 不被默认参数覆盖为 1", () => {
    expect(
      learnableProjectileSpec(getLearnableSkill("smoke-bomb")!, true).dotMul,
    ).toBeCloseTo(1.15, 6);
    expect(
      learnableProjectileSpec(getLearnableSkill("serpent-sting")!, true).dotMul,
    ).toBeCloseTo(1.1, 6);
    expect(
      learnableProjectileSpec(getLearnableSkill("shadow-blast")!, true).dotMul,
    ).toBeCloseTo(1.1, 6);
    expect(
      learnableNovaSpec(getLearnableSkill("venom-nova")!, true).dotMul,
    ).toBeCloseTo(1.15, 6);
  });

  it("estimate* 支持可选期望暴击倍率且直伤放大而 DoT 不暴击", () => {
    const f = getLearnableSkill("fan-of-knives")!;
    const plain = estimateLearnableSkillDps(f, 0);
    const crit = estimateLearnableSkillDps(f, 0, { critMultiplier: 1.2 });
    expect(crit).toBeCloseTo(plain * 1.2, 4);
  });
});

describe("初始技能觉醒主伤害不缩放、单刷全距离正增长", () => {
  it("startAwakenDamageScale 恒为 1 且所有职业各距离单目标 L3/L2 ≥ 1.25", () => {
    for (const c of CLASSES) {
      expect(startAwakenDamageScale(c.startSkill, c.id)).toBe(1);
      const range = c.startSkill.range;
      for (let i = 0; i <= 10; i++) {
        const dist =
          c.startSkill.kind === "projectile"
            ? Math.max(0.5, range * 0.1) +
              ((range * 0.95 - Math.max(0.5, range * 0.1)) * i) / 10
            : 0.4 + ((range * 0.95 - 0.4) * i) / 10;
        for (const r of [0.28, 0.34, 0.52, 0.95]) {
          const d1 = estimateStartSkillSingleTargetDpsAt(
            c.startSkill,
            c.id,
            1,
            dist,
            r,
          );
          const d0 = estimateStartSkillSingleTargetDpsAt(
            c.startSkill,
            c.id,
            0,
            dist,
            r,
          );
          const d2 = estimateStartSkillSingleTargetDpsAt(
            c.startSkill,
            c.id,
            2,
            dist,
            r,
          );
          const d3 = estimateStartSkillSingleTargetDpsAt(
            c.startSkill,
            c.id,
            3,
            dist,
            r,
          );
          if (d0 <= 1e-6) continue;
          expect(d1 / d0, `${c.id} L1/L0 d=${dist}`).toBeCloseTo(1.25, 5);
          expect(d2 / d1, `${c.id} L2/L1 d=${dist}`).toBeCloseTo(1.25, 5);
          expect(
            d3 / d2,
            `${c.id} L3/L2 d=${dist.toFixed(2)} r=${r}`,
          ).toBeGreaterThanOrEqual(
            BALANCE.mastery.startAwakenSingleMinRatio - 1e-6,
          );
        }
      }
    }
  });

  it("初始觉醒描述百分比与 balance.json 侧向弹伤害系数一致", () => {
    expect(Math.round(BALANCE.mastery.awakenMageSideDamageMul * 100)).toBe(30);
    expect(Math.round(BALANCE.mastery.awakenHunterSideDamageMul * 100)).toBe(
      30,
    );
    expect(CLASSES.find((c) => c.id === "mage")!.startAwaken.desc).toContain(
      "30% 伤害",
    );
    expect(CLASSES.find((c) => c.id === "hunter")!.startAwaken.desc).toContain(
      "30% 伤害",
    );
  });
});

describe("法力经济与全组合 burst 施放不锁死", () => {
  const manaClassIds: ClassId[] = ["mage", "hunter", "priest", "paladin"];

  it("全部法力组合无修饰蓝耗需求与基础回蓝比在 0.88–1.12 内，回蓝随冷却恢复缩放", () => {
    for (const cid of manaClassIds) {
      const cls = CLASSES.find((c) => c.id === cid)!;
      const regen = cls.resource.regen!;
      const burst = poolSkillsOf(cid).find((s) => s.role === "burst")!;
      const aoes = poolSkillsOf(cid).filter((s) => s.role === "aoe");
      const allTriples: string[][] = [];
      for (let i = 0; i < aoes.length; i++)
        for (let j = i + 1; j < aoes.length; j++)
          for (let k = j + 1; k < aoes.length; k++)
            allTriples.push([aoes[i]!.id, aoes[j]!.id, aoes[k]!.id]);
      for (const trio of allTriples) {
        const raw =
          burst.manaCost! / burst.cooldown +
          trio.reduce((acc, id) => {
            const d = getLearnableSkill(id)!;
            return acc + d.manaCost! / d.cooldown;
          }, 0);
        expect(raw / regen, `${cid}:${trio.join("+")}`).toBeGreaterThanOrEqual(
          0.88,
        );
        expect(raw / regen, `${cid}:${trio.join("+")}`).toBeLessThanOrEqual(
          1.12,
        );
      }
      const run = createRun(cid);
      const r0 = manaRegenOf(run);
      pickCard(run, "haste");
      pickCard(run, "haste");
      expect(manaRegenOf(run)).toBeGreaterThan(r0);
      expect(manaRegenOf(run)).toBeCloseTo(r0 / run.modifiers.cooldownMul, 6);
    }
  });

  it("真实 RunState 法力状态下 burst 优先或末位尝试均不蓝耗锁死（burst 与 AOE 顺序无关）", () => {
    for (const cid of manaClassIds) {
      const burst = poolSkillsOf(cid).find((s) => s.role === "burst")!;
      const aoes = poolSkillsOf(cid).filter((s) => s.role === "aoe");
      for (let i = 0; i < aoes.length; i++)
        for (let j = i + 1; j < aoes.length; j++)
          for (let k = j + 1; k < aoes.length; k++) {
            const ids = [burst.id, aoes[i]!.id, aoes[j]!.id, aoes[k]!.id];
            for (const cards of [{}, { haste: 3, focus: 3 }]) {
              for (const burstFirst of [true, false]) {
                const run = createRun(cid, 1234);
                for (const [cidCard, n] of Object.entries(cards)) {
                  for (let s = 0; s < n; s++) pickCard(run, cidCard);
                }
                for (const id of ids) run.skillCooldowns[id] = 0;
                const order = burstFirst ? ids : [...ids.slice(1), ids[0]!];
                const casts: Record<string, number> = {};
                for (const id of ids) casts[id] = 0;
                const T = 60;
                const dt = 1 / 60;
                let starveTime = 0;
                for (let step = 0; step < T / dt; step++) {
                  regenMana(run, dt);
                  for (const id of ids) {
                    const rem = run.skillCooldowns[id] ?? 0;
                    if (rem > 0) run.skillCooldowns[id] = Math.max(0, rem - dt);
                  }
                  let anyStarve = false;
                  for (const id of order) {
                    if ((run.skillCooldowns[id] ?? 0) > 0) continue;
                    const def = getLearnableSkill(id)!;
                    const cost = skillManaCostOf(run, def);
                    if (canPayMana(run, cost)) {
                      payMana(run, cost);
                      run.skillCooldowns[id] = skillCooldownTotal(run, def);
                      casts[id] = (casts[id] ?? 0) + 1;
                    } else {
                      anyStarve = true;
                    }
                  }
                  if (anyStarve) starveTime += dt;
                }
                const burstIdeal = T / skillCooldownTotal(run, burst);
                const tag = `${cid}:${ids.join("+")}:${burstFirst}:${JSON.stringify(cards)}`;
                expect(
                  casts[burst.id]! / burstIdeal,
                  `${tag} burst兑现率`,
                ).toBeGreaterThanOrEqual(0.9);
                expect(
                  starveTime / T,
                  `${tag} 蓝荒时间占比`,
                ).toBeLessThanOrEqual(0.2);
              }
            }
          }
    }
  });
});

describe("甩轴朝向、环绕扫掠与机制常量一致性", () => {
  it("moveBackSwingDir 以移动朝向反方向为准，不受瞄准朝向覆盖", () => {
    const a = moveBackSwingDir(1, 0, 0, 1);
    expect(a.x).toBeCloseTo(-1, 6);
    expect(a.y).toBeCloseTo(0, 6);
    const b = moveBackSwingDir(0, 1, -1, 0);
    expect(b.x).toBeCloseTo(0, 6);
    expect(b.y).toBeCloseTo(-1, 6);
    const fallback = moveBackSwingDir(0, 0, 0, 1);
    expect(fallback).toEqual(backSwingDir(0, 1));
  });

  it("orbitSweepHitsPoint 子步扫到两 tick 之间的刀体路径，单端点采样漏判时它能命中", () => {
    const hitSweep = orbitSweepHitsPoint(
      0,
      0,
      0,
      1,
      4,
      1,
      Math.PI,
      0,
      0,
      4,
      1,
      4,
    );
    const hitEndOnly = orbitSweepHitsPoint(
      0,
      0,
      0,
      1,
      4,
      1,
      Math.PI,
      0,
      0,
      4,
      1,
      1,
    );
    expect(hitSweep).toBe(true);
    expect(hitEndOnly).toBe(false);
  });

  it("novaAllowsEmptyCast 对自疗新星与消失放行、普通无盾新星不放行", () => {
    expect(novaAllowsEmptyCast(getLearnableSkill("vanish")!)).toBe(true);
    expect(novaAllowsEmptyCast(getLearnableSkill("holy-surge")!)).toBe(true);
    expect(novaAllowsEmptyCast(getLearnableSkill("thunderclap")!)).toBe(false);
    expect(novaAllowsEmptyCast(getLearnableSkill("frost-nova")!)).toBe(false);
  });

  it("盾震半径引用 BALANCE 常量并与文案一致；牧师大招含即时冲击且吃增伤；闪避时长独立", () => {
    const shSpec = learnableShieldSpec("power-word-shield", true);
    expect(shSpec.novaRadius).toBe(AWAKEN_SHIELD_NOVA_RADIUS);
    expect(shSpec.novaRadius).toBe(BALANCE.mastery.awakenShieldNovaRadius);
    expect(getLearnableSkill("power-word-shield")!.awaken.desc).toContain(
      `${shSpec.novaRadius}`,
    );

    const run = createRun("priest");
    const baseImp = ultPriestPlagueImpactDamage(run);
    expect(baseImp).toBeCloseTo(BALANCE.run.ultPriestPlagueImpactDamage, 6);
    run.modifiers.damageMul *= 2;
    expect(ultPriestPlagueImpactDamage(run)).toBeCloseTo(baseImp * 2, 6);
    expect(run.classDef.ultimate.desc).toContain(
      `${BALANCE.run.ultPriestPlagueImpactDamage}`,
    );

    const smoke = getLearnableSkill("smoke-bomb")!;
    const vanish = getLearnableSkill("vanish")!;
    expect(smoke.stealthDuration).toBeLessThan(vanish.stealthDuration!);
    expect(smoke.evasionDuration).toBe(4);
    expect(vanish.evasionDuration).toBe(4);

    const rogue = createRun("rogue");
    rogue.ultTimer = 5;
    rogue.ultPulseTimer = 0.05;
    rogue.stealthTimer = 2;
    expect(tickRogueBladeStorm(rogue, 0.1)).toBeGreaterThanOrEqual(1);
  });
});

describe("groupDpsFactor 分档与模型群伤排序一致", () => {
  it("标签范围合法、均值居中、普通 AoE 兑现率收拢且高标签组模型群伤高于低标签组", () => {
    const aoes = poolAoes();
    const meanGdf =
      aoes.reduce((s, a) => s + (a.groupDpsFactor ?? 0), 0) / aoes.length;
    expect(meanGdf).toBeGreaterThan(2.1);
    expect(meanGdf).toBeLessThan(2.6);
    const special = new Set(["slice-and-dice", "shadow-whip"]);
    const normal = aoes.filter((a) => !special.has(a.id));
    const brs: number[] = [];
    for (const a of normal) {
      const br = learnableGroupBudgetRatio(a);
      brs.push(br);
      expect(br, a.id).toBeGreaterThanOrEqual(0.6);
      expect(br, a.id).toBeLessThanOrEqual(2.0);
    }
    expect(brs.length).toBeGreaterThan(15);
    const byGdf = [...aoes].sort(
      (a, b) => (b.groupDpsFactor ?? 0) - (a.groupDpsFactor ?? 0),
    );
    const meanOf = (arr: LearnableSkillDef[]) =>
      arr.reduce((s, a) => s + estimateLearnableSkillDps(a, 0), 0) / arr.length;
    expect(meanOf(byGdf.slice(0, 6))).toBeGreaterThan(
      meanOf(byGdf.slice(byGdf.length - 6)),
    );
  });
});

function poolAoes(): LearnableSkillDef[] {
  return LEARNABLE_SKILLS.filter((s) => s.inPool && s.role === "aoe");
}
