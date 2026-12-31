import { describe, expect, it } from "vitest";
import { CLASSES, type ClassId } from "./classes";
import {
  getLearnableSkill,
  novaAllowsEmptyCast,
  poolSkillsOf,
  type LearnableSkillDef,
} from "./skills";
import {
  estimateLearnableSkillDps,
  estimateLearnableSingleTargetDps,
  estimateLearnableTargets,
  estimateStartSkillDps,
  estimateStartSkillSingleTargetDpsAt,
  learnableProjectileSpec,
} from "./mastery";

interface ClassAoeProfile {
  id: ClassId;
  /** 初始技能群伤 DPS（精研 Lv0 / Lv3） */
  startGroup0: number;
  startGroup3: number;
  /** 初始技能对单均值 DPS（精研 Lv0 / Lv3） */
  startSingle0: number;
  startSingle3: number;
  /** 片伤槽全部技能群伤 DPS 合计（Lv0 / Lv3，含增益类） */
  poolAoe0: number;
  poolAoe3: number;
  /** 仅直接输出型片伤技能群伤 DPS 合计（排除增益类，Lv0 / Lv3） */
  combatAoe0: number;
  combatAoe3: number;
  /** 全部可学习技能群伤 DPS 合计（Lv0 / Lv3） */
  poolAll0: number;
  poolAll3: number;
  /** 毕业群伤：初始技能 + 全部在池可学习技能（Lv0 / Lv3） */
  fullGroup0: number;
  fullGroup3: number;
  /** 毕业对单：初始技能对单均值 + 全部在池技能对单（Lv0 / Lv3） */
  fullSingle0: number;
  fullSingle3: number;
  /** 片伤技能平均覆盖目标数 */
  avgTargets: number;
}

function startSingleAverage(c: (typeof CLASSES)[number], lv: number): number {
  let sum = 0;
  const range = c.startSkill.range;
  for (let i = 0; i <= 8; i++) {
    const dist =
      c.startSkill.kind === "projectile"
        ? Math.max(0.6, range * 0.12) +
          ((range * 0.95 - Math.max(0.6, range * 0.12)) * i) / 8
        : 0.5 + ((range * 0.95 - 0.5) * i) / 8;
    sum += estimateStartSkillSingleTargetDpsAt(
      c.startSkill,
      c.id,
      lv,
      dist,
      0.34,
    );
  }
  return sum / 9;
}

function simulateClassAoe(c: (typeof CLASSES)[number]): ClassAoeProfile {
  const pool = poolSkillsOf(c.id);
  const aoes = pool.filter((s) => s.role === "aoe");
  const combatAoes = aoes.filter((s) => s.kind !== "buff");
  const sum = (arr: LearnableSkillDef[], lv: 0 | 3) =>
    arr.reduce((acc, s) => acc + estimateLearnableSkillDps(s, lv), 0);
  const sumSingle = (arr: LearnableSkillDef[], lv: 0 | 3) =>
    arr.reduce((acc, s) => acc + estimateLearnableSingleTargetDps(s, lv), 0);
  const startGroup0 = estimateStartSkillDps(c.startSkill, c.id, 0);
  const startGroup3 = estimateStartSkillDps(c.startSkill, c.id, 3);
  const poolAll0 = sum(pool, 0);
  const poolAll3 = sum(pool, 3);
  return {
    id: c.id,
    startGroup0,
    startGroup3,
    startSingle0: startSingleAverage(c, 0),
    startSingle3: startSingleAverage(c, 3),
    poolAoe0: sum(aoes, 0),
    poolAoe3: sum(aoes, 3),
    combatAoe0: sum(combatAoes, 0),
    combatAoe3: sum(combatAoes, 3),
    poolAll0,
    poolAll3,
    fullGroup0: startGroup0 + poolAll0,
    fullGroup3: startGroup3 + poolAll3,
    fullSingle0: startSingleAverage(c, 0) + sumSingle(pool, 0),
    fullSingle3: startSingleAverage(c, 3) + sumSingle(pool, 3),
    avgTargets:
      aoes.reduce((acc, s) => acc + estimateLearnableTargets(s, 0), 0) /
      aoes.length,
  };
}

const profiles = CLASSES.map(simulateClassAoe);
const profileById = new Map(profiles.map((p) => [p.id, p]));

describe("各职业群伤能力模拟（skillModel 参考怪群，纯逻辑）", () => {
  it("9 职业模拟结果有限为正，片伤槽数量与数据一致", () => {
    expect(profiles).toHaveLength(9);
    for (const c of CLASSES) {
      const p = profileById.get(c.id)!;
      expect(p, c.id).toBeDefined();
      const aoes = poolSkillsOf(c.id).filter((s) => s.role === "aoe");
      expect(aoes.length, c.id).toBeGreaterThanOrEqual(4);
      for (const v of [
        p.startGroup0,
        p.startGroup3,
        p.poolAoe0,
        p.poolAoe3,
        p.fullGroup0,
        p.fullGroup3,
        p.fullSingle0,
        p.fullSingle3,
      ]) {
        expect(Number.isFinite(v), c.id).toBe(true);
        expect(v, c.id).toBeGreaterThan(0);
      }
      expect(p.fullGroup3, c.id).toBeGreaterThan(p.fullGroup0);
      expect(p.fullSingle3, c.id).toBeGreaterThan(p.fullSingle0);
      expect(p.startGroup3, c.id).toBeGreaterThan(p.startGroup0);
    }
  });

  it("精研 Lv1/Lv2 每层群伤与对单精确 ×1.25，Lv3 觉醒继续正增长", () => {
    for (const c of CLASSES) {
      const start = [0, 1, 2, 3].map((lv) =>
        estimateStartSkillDps(c.startSkill, c.id, lv),
      );
      expect(start[1]! / start[0]!, `${c.id} 初始 L1/L0`).toBeCloseTo(1.25, 2);
      expect(start[2]! / start[1]!, `${c.id} 初始 L2/L1`).toBeCloseTo(1.25, 2);
      expect(start[3]!, `${c.id} 初始 L3`).toBeGreaterThan(start[2]!);
      for (const s of poolSkillsOf(c.id)) {
        const dps = [0, 1, 2, 3].map((lv) => estimateLearnableSkillDps(s, lv));
        expect(dps[1]! / dps[0]!, `${s.id} L1/L0`).toBeCloseTo(1.25, 6);
        expect(dps[2]! / dps[1]!, `${s.id} L2/L1`).toBeCloseTo(1.25, 6);
        expect(dps[3]!, `${s.id} L3`).toBeGreaterThan(dps[2]!);
        const single = [0, 1, 2, 3].map((lv) =>
          estimateLearnableSingleTargetDps(s, lv),
        );
        expect(single[3]!, `${s.id} 对单 L3`).toBeGreaterThan(single[2]!);
      }
    }
  });

  it("群伤横向区间收敛：毕业群伤/初始群伤/纯输出片伤无职业断层，片伤覆盖目标足够", () => {
    const minMaxRatio = (values: number[]) =>
      Math.max(...values) / Math.min(...values);
    const byId = (id: ClassId) => profileById.get(id)!;

    // 毕业群伤 Lv3（初始 + 全部在池技能）：当前约 1587–2771（冷却分档后短 CD 职业上限上移）
    const full3 = profiles.map((p) => p.fullGroup3);
    expect(Math.min(...full3)).toBeGreaterThan(1500);
    expect(Math.max(...full3)).toBeLessThan(2850);
    expect(minMaxRatio(full3)).toBeLessThan(1.85);

    // 初始技能群伤 Lv3：当前约 98–218（牧师初始为单体惩击，天然偏低）
    const start3 = profiles.map((p) => p.startGroup3);
    expect(Math.min(...start3)).toBeGreaterThan(90);
    expect(Math.max(...start3)).toBeLessThan(240);
    expect(minMaxRatio(start3)).toBeLessThan(2.4);

    // 纯输出型片伤 Lv3（排除增益类）：当前约 1272–2440（短 CD 技能上调后战士/法师上限提升）
    const combat3 = profiles.map((p) => p.combatAoe3);
    expect(Math.min(...combat3)).toBeGreaterThan(1200);
    expect(Math.max(...combat3)).toBeLessThan(2500);
    expect(minMaxRatio(combat3)).toBeLessThan(2.0);

    for (const p of profiles) {
      // 群伤相对对单的放大倍数（同模型同冷却口径）
      expect(
        p.fullGroup0 / p.fullSingle0,
        `${p.id} 毕业群/单`,
      ).toBeGreaterThanOrEqual(2.4);
      // 每个职业片伤技能平均至少覆盖 4 个参考怪群目标
      expect(p.avgTargets, `${p.id} 平均覆盖目标`).toBeGreaterThanOrEqual(4);
      expect(p.poolAoe3, p.id).toBeGreaterThan(p.poolAoe0);
    }

    // 代表职业定位：近战战士群伤上限最高一档，法师毕业群伤第一档
    expect(byId("warrior").combatAoe3).toBeGreaterThan(
      byId("rogue").combatAoe3,
    );
    expect(byId("mage").fullGroup3).toBeGreaterThan(byId("paladin").fullGroup3);
    // 潜行者片伤槽含增益类终结技，纯输出片伤低于战士
    expect(byId("rogue").poolAoe3).toBeGreaterThan(byId("rogue").combatAoe3);
  });

  it("三职业群伤方案 A：闪电链弹射、献祭光环跟随持续、战刃与武僧半径调整", () => {
    const arc = getLearnableSkill("arc-chain")!;
    expect(arc.name).toBe("闪电链");
    expect(arc.bounces).toBe(5);
    expect(learnableProjectileSpec(arc, true).bounces).toBe(7);
    expect(arc.damage).toBe(215);
    expect(arc.cooldown).toBe(4);

    const glaive = getLearnableSkill("glaive-toss")!;
    expect(glaive.splitGenerations).toBe(3);
    expect(glaive.splitRange).toBe(4);
    expect(learnableProjectileSpec(glaive, true).radiusMul).toBeGreaterThan(1);

    const aura = getLearnableSkill("immolation-aura")!;
    expect(aura.kind).toBe("nova");
    expect(aura.groundFollowPlayer).toBe(true);
    expect(aura.groundDuration).toBe(6);
    expect(aura.damage).toBe(50);
    // 每 0.5 秒跳一次（groundDamageMul 0.5）即每秒 50 点基础伤害
    expect(aura.groundDamageMul).toBeCloseTo(0.5, 6);
    expect(novaAllowsEmptyCast(aura)).toBe(true);
    const auraTargets = estimateLearnableTargets(aura, 0);
    expect(auraTargets).toBe(7);
    expect(estimateLearnableSkillDps(aura, 0)).toBeCloseTo(
      (auraTargets * 50 * 6) / aura.cooldown,
      6,
    );
    expect(estimateLearnableSkillDps(aura, 3)).toBeCloseTo(
      ((auraTargets * 50 * 6) / aura.cooldown) * 1.953125,
      5,
    );

    expect(getLearnableSkill("warglaive-sweep")!.range).toBeCloseTo(5.75, 6);
    const whirl = getLearnableSkill("whirl-kick")!;
    expect(whirl.kind).toBe("nova");
    expect(whirl.aoeRadius).toBe(5);
    expect(whirl.groundFollowPlayer).toBe(true);
    expect(whirl.groundDuration).toBe(3);
    expect(whirl.channeled).toBe(true);
    expect(getLearnableSkill("chi-burst")!.aoeRadius).toBe(5);
    const palm = getLearnableSkill("palm-wave")!;
    expect(palm.kind).toBe("cone");
    expect(palm.range).toBe(8);
    expect(palm.halfAngle * 2).toBeCloseTo((135 * Math.PI) / 180, 6);
    expect(palm.pullTo).toBeCloseTo(1.6, 6);
  });
});
