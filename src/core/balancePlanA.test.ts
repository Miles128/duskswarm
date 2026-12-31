import { describe, expect, it } from "vitest";
import { CLASSES } from "./classes";
import { expectedCritMultiplier } from "./combat";
import {
  CARDS,
  CARD_EQ_DPS_TARGET,
  CARD_HP_GROWTH,
  SKILL_UNLOCK_LEVELS,
  eligibleCards,
  pickCard,
  rollCards,
  skillCardsFor,
} from "./cards";
import {
  AOE_GROUP_DPS_FACTOR_MAX,
  AOE_GROUP_DPS_FACTOR_MIN,
  MAX_AOE_SKILLS,
  MAX_BURST_SKILLS,
  MAX_LEARNED_SKILLS,
  POOL_AOE_PER_CLASS,
  POOL_BURST_PER_CLASS,
  GENERAL_POOL_SKILL_COUNT,
  POOL_AOE_BY_CLASS,
  LEARNABLE_SKILLS,
  getLearnableSkill,
  learnSkill,
  learnableSkillCandidates,
  learnableSkillsOf,
  skillCooldownTotal,
  type LearnableSkillDef,
} from "./skills";
import {
  MASTERY_DPS_GROWTH,
  START_SKILL_EQ_DPS_TARGET,
  AWAKEN_SINGLE_LV3_MIN_RATIO,
  AWAKEN_SINGLE_LV3_MAX_RATIO,
  estimateLearnableSingleTargetDps,
  estimateLearnableSkillDps,
  estimateLearnableTargets,
  estimateStartSkillDps,
  estimateStartSkillSingleTargetDpsAt,
  startAwakenDamageScale,
  masteryDamageMul,
} from "./mastery";
import { attackIntervalOf, createRun, skillBaseDamage } from "./run";
import { Rng } from "./rng";

function poolSkillsOf(classId: (typeof CLASSES)[number]["id"]) {
  return learnableSkillsOf(classId).filter((s) => s.inPool);
}

function defaultPoolLearnables() {
  return LEARNABLE_SKILLS.filter((s) => s.inPool);
}

describe("方案 A：职能分桶技能池与平均化预算", () => {
  it("每职业默认在池恰好 1 个高单伤长冷却 + 4 个高片伤长冷却（潜行者 5 个），全部为职业专属、通用池为 0", () => {
    expect(POOL_BURST_PER_CLASS).toBe(1);
    expect(POOL_AOE_PER_CLASS).toBe(4);
    expect(GENERAL_POOL_SKILL_COUNT).toBe(0);
    for (const c of CLASSES) {
      const inPool = poolSkillsOf(c.id);
      const expectedAoe = POOL_AOE_BY_CLASS[c.id];
      expect(inPool).toHaveLength(1 + expectedAoe);
      const bursts = inPool.filter((s) => s.role === "burst");
      const aoes = inPool.filter((s) => s.role === "aoe");
      expect(bursts).toHaveLength(1);
      expect(aoes).toHaveLength(expectedAoe);
      const burst = bursts[0]!;
      const noCdComboBuff = (s: LearnableSkillDef) =>
        s.cooldown === 0 && (s.comboConsume ?? false) && s.kind === "buff";
      if (noCdComboBuff(burst)) {
        expect(burst.cooldown).toBe(0);
      } else {
        expect(burst.cooldown).toBeGreaterThanOrEqual(8);
        expect(burst.cooldown).toBeLessThanOrEqual(14);
      }
      for (const a of aoes) {
        if ((a.energyCost ?? 0) > 0 || noCdComboBuff(a)) {
          expect(a.cooldown).toBe(0);
          continue;
        }
        expect(a.cooldown).toBeGreaterThanOrEqual(4);
        expect(a.cooldown).toBeLessThanOrEqual(10);
      }
      for (const s of inPool) {
        if ((s.energyCost ?? 0) > 0) {
          expect(s.desc).toContain("无冷却");
          expect(s.desc).not.toContain("0 秒");
        } else if (noCdComboBuff(s)) {
          expect(s.desc).toContain("无冷却");
          expect(s.desc).not.toContain("冷却 0 秒");
        } else expect(s.desc).toContain(`${s.cooldown} 秒`);
      }
    }
    const generalPool = LEARNABLE_SKILLS.filter(
      (s) => s.classId === "general" && s.inPool,
    );
    expect(generalPool).toHaveLength(GENERAL_POOL_SKILL_COUNT);
    for (const g of generalPool) {
      expect(g.role).toBe("aoe");
      expect(g.cooldown).toBeGreaterThanOrEqual(4);
    }
    expect(
      LEARNABLE_SKILLS.filter((s) => s.inPool).every(
        (s) => s.classId !== "general",
      ),
    ).toBe(true);
  });

  it("移出默认池的旧技能仍保留在数据与查询中（不主动删功能）", () => {
    const legacy = LEARNABLE_SKILLS.filter((s) => !s.inPool);
    expect(legacy.length).toBeGreaterThanOrEqual(5);
    for (const s of legacy) {
      expect(getLearnableSkill(s.id)).toBe(s);
    }
  });

  it("片伤 groupDpsFactor 分档合法且模型群伤均值高于爆发位（burst 强化后比值收拢）", () => {
    const pool = defaultPoolLearnables();
    const bursts = pool.filter((s) => s.role === "burst");
    const aoes = pool.filter((s) => s.role === "aoe");
    expect(AOE_GROUP_DPS_FACTOR_MIN).toBe(1.6);
    expect(AOE_GROUP_DPS_FACTOR_MAX).toBe(3);
    for (const a of aoes) {
      expect(a.groupDpsFactor).toBeDefined();
      expect(a.groupDpsFactor!).toBeGreaterThanOrEqual(
        AOE_GROUP_DPS_FACTOR_MIN,
      );
      expect(a.groupDpsFactor!).toBeLessThanOrEqual(AOE_GROUP_DPS_FACTOR_MAX);
    }
    const mean = (arr: number[]) => arr.reduce((x, y) => x + y, 0) / arr.length;
    const avgFactor = mean(aoes.map((a) => a.groupDpsFactor!));
    expect(avgFactor).toBeGreaterThan(2.1);
    expect(avgFactor).toBeLessThan(2.6);

    // 爆发位强化单伤后仍保留一定范围形态，模型群伤均值要求高于爆发位即可（原 1.6 下限压制 burst 均衡）
    const modelBurstAvg = mean(
      bursts.map((s) => estimateLearnableSkillDps(s, 0)),
    );
    const modelAoeAvg = mean(aoes.map((s) => estimateLearnableSkillDps(s, 0)));
    const ratio = modelAoeAvg / modelBurstAvg;
    expect(ratio).toBeGreaterThanOrEqual(1.1);
    expect(ratio).toBeLessThanOrEqual(3.0);
  });

  it("DPS 计算计入冷却/资源时间：冷却或能量消耗翻倍则模型 DPS 减半，无冷却连击增益时长翻倍则 DPS 翻倍", () => {
    for (const s of defaultPoolLearnables()) {
      const d1 = estimateLearnableSkillDps(s, 0);
      if (s.cooldown > 0) {
        const doubled = { ...s, cooldown: s.cooldown * 2 };
        expect(estimateLearnableSkillDps(doubled, 0)).toBeCloseTo(d1 / 2, 8);
      } else if ((s.energyCost ?? 0) > 0) {
        const doubled = { ...s, energyCost: (s.energyCost ?? 0) * 2 };
        expect(estimateLearnableSkillDps(doubled, 0)).toBeCloseTo(d1 / 2, 8);
      } else {
        expect(s.comboConsume).toBe(true);
        const doubled = {
          ...s,
          durationPerCombo: (s.durationPerCombo ?? 0) * 2,
        };
        expect(estimateLearnableSkillDps(doubled, 0)).toBeCloseTo(d1 * 2, 8);
      }
    }
  });

  it("单伤位与片伤位在平均化 DPS 下保留单体强度与覆盖广度差别", () => {
    const pool = defaultPoolLearnables();
    const bursts = pool.filter((s) => s.role === "burst");
    const aoes = pool.filter((s) => s.role === "aoe");
    const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    const burstTargets = mean(
      bursts.map((s) => estimateLearnableTargets(s, 0)),
    );
    const aoeTargets = mean(aoes.map((s) => estimateLearnableTargets(s, 0)));
    const burstSingle = mean(
      bursts.map((s) => estimateLearnableSingleTargetDps(s, 0)),
    );
    const aoeSingle = mean(
      aoes.map((s) => estimateLearnableSingleTargetDps(s, 0)),
    );
    expect(burstTargets).toBeLessThan(aoeTargets);
    expect(burstSingle).toBeGreaterThan(aoeSingle);
  });

  it("不同职业基础技能攻击间隔有差异，且基础技能等效 DPS 平均化", () => {
    const intervals = new Set(CLASSES.map((c) => c.startSkill.cooldown));
    expect(intervals.size).toBeGreaterThanOrEqual(4);
    for (const c of CLASSES) {
      const dps = estimateStartSkillDps(c.startSkill, c.id, 0);
      expect(dps).toBeGreaterThan(START_SKILL_EQ_DPS_TARGET * 0.9);
      expect(dps).toBeLessThan(START_SKILL_EQ_DPS_TARGET * 1.1);
    }
  });
});

describe("技能专属精研卡：每层约 +25% 等效 DPS", () => {
  it("精研倍率常数与数值正确", () => {
    expect(MASTERY_DPS_GROWTH).toBeCloseTo(1.25, 6);
    expect(masteryDamageMul(0)).toBeCloseTo(1, 6);
    expect(masteryDamageMul(1)).toBeCloseTo(1.25, 6);
    expect(masteryDamageMul(2)).toBeCloseTo(1.5625, 6);
    expect(masteryDamageMul(3)).toBeCloseTo(1.953125, 6);
  });

  it("每个默认在池技能 Lv1/Lv2 精确 +25%，Lv3 觉醒对群正增长且对单在保护区间", () => {
    for (const def of defaultPoolLearnables()) {
      const d = [0, 1, 2, 3].map((lv) => estimateLearnableSkillDps(def, lv));
      const st = [0, 1, 2, 3].map((lv) =>
        estimateLearnableSingleTargetDps(def, lv),
      );
      expect(d[1]! / d[0]!, def.id).toBeCloseTo(1.25, 6);
      expect(d[2]! / d[1]!, def.id).toBeCloseTo(1.25, 6);
      expect(d[3]! / d[2]!, def.id).toBeGreaterThan(1.02);
      expect(d[3]! / d[2]!, def.id).toBeLessThan(2.4);
      for (let lv = 1; lv <= 3; lv++) {
        const r = st[lv]! / st[lv - 1]!;
        expect(r, `${def.id} 对单 Lv${lv}`).toBeGreaterThanOrEqual(
          AWAKEN_SINGLE_LV3_MIN_RATIO - 1e-6,
        );
        expect(r, `${def.id} 对单 Lv${lv}`).toBeLessThanOrEqual(
          AWAKEN_SINGLE_LV3_MAX_RATIO + 1e-6,
        );
      }
    }
  });

  it("初始技能精研 Lv1/Lv2 严格 +25%，Lv3 群模型正增长且各距离单目标对 Boss 不倒退", () => {
    for (const c of CLASSES) {
      const d = [0, 1, 2, 3].map((lv) =>
        estimateStartSkillDps(c.startSkill, c.id, lv),
      );
      expect(d[1]! / d[0]!).toBeCloseTo(1.25, 2);
      expect(d[2]! / d[1]!).toBeCloseTo(1.25, 2);
      expect(d[3]! / d[2]!).toBeGreaterThan(1.2);
      expect(d[3]! / d[2]!).toBeLessThan(3.0);
      expect(startAwakenDamageScale(c.startSkill, c.id)).toBe(1);
      const range = c.startSkill.range;
      for (let i = 0; i <= 8; i++) {
        const dist =
          c.startSkill.kind === "projectile"
            ? Math.max(0.6, range * 0.12) +
              ((range * 0.95 - Math.max(0.6, range * 0.12)) * i) / 8
            : 0.5 + ((range * 0.95 - 0.5) * i) / 8;
        for (const r of [0.28, 0.34, 0.95]) {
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
          if (d2 > 1e-6) {
            expect(
              d3 / d2,
              `${c.id} d=${dist} r=${r} 觉醒对单`,
            ).toBeGreaterThanOrEqual(1.25 - 1e-6);
          }
        }
      }
    }
  });

  it("真实 RunState 公式下未觉醒精研每层伤害 +25% 且冷却不再额外缩短", () => {
    const run = createRun("mage");
    learnSkill(run, "frostbolt");
    const def = getLearnableSkill("frostbolt");
    if (!def) throw new Error("缺少 frostbolt");
    const dpsOf = () =>
      skillBaseDamage(run, def, `mastery-${def.id}`) /
      skillCooldownTotal(run, def);
    const d0 = dpsOf();
    pickCard(run, "mastery-frostbolt");
    const d1 = dpsOf();
    pickCard(run, "mastery-frostbolt");
    const d2 = dpsOf();
    expect(d1 / d0).toBeCloseTo(1.25, 6);
    expect(d2 / d1).toBeCloseTo(1.25, 6);
    expect(run.modifiers.cooldownMul).toBeCloseTo(1, 6);
    void attackIntervalOf;
  });
});

describe("整体升级卡牌：约 +8% 等效 DPS，生命 +10%，机制卡移出默认池", () => {
  it("导出预算常数符合目标", () => {
    expect(CARD_EQ_DPS_TARGET).toBeCloseTo(0.08, 6);
    expect(CARD_HP_GROWTH).toBeCloseTo(0.1, 6);
  });

  it("锋刃每层全伤独立乘算约 +8% 等效 DPS", () => {
    const run = createRun("warrior");
    let prev = run.modifiers.damageMul;
    for (let i = 0; i < 4; i++) {
      pickCard(run, "blade");
      expect(run.modifiers.damageMul / prev).toBeCloseTo(1.08, 6);
      prev = run.modifiers.damageMul;
    }
  });

  it("急速每层同时提升攻击频率与技能冷却频率约 +8%", () => {
    const run = createRun("hunter");
    learnSkill(run, "volley");
    const volley = getLearnableSkill("volley")!;
    for (let i = 0; i < 3; i++) {
      const startFreq0 = 1 / attackIntervalOf(run, run.classDef.startSkill);
      const cdFreq0 = 1 / skillCooldownTotal(run, volley);
      pickCard(run, "haste");
      expect(
        1 / attackIntervalOf(run, run.classDef.startSkill) / startFreq0,
      ).toBeCloseTo(1.08, 6);
      expect(1 / skillCooldownTotal(run, volley) / cdFreq0).toBeCloseTo(
        1.08,
        6,
      );
    }
  });

  it("技能精进每层伤害与循环复合提升约 +8.2% 等效 DPS", () => {
    const run = createRun("paladin");
    for (let i = 0; i < 3; i++) {
      const beforeDmg = run.modifiers.damageMul;
      const beforeCd = run.modifiers.cooldownMul;
      pickCard(run, "focus");
      const dmgRatio = run.modifiers.damageMul / beforeDmg;
      const cdFreqRatio = beforeCd / run.modifiers.cooldownMul;
      expect(dmgRatio * cdFreqRatio).toBeCloseTo(1.0816, 4);
    }
  });

  it("精准暴击卡每层边际期望 DPS 约 +8%（6%–8.6% 区间）", () => {
    for (const classId of ["warrior", "hunter", "rogue"] as const) {
      const run = createRun(classId);
      for (let i = 0; i < 4; i++) {
        const before = expectedCritMultiplier(run.modifiers);
        pickCard(run, "precise");
        const after = expectedCritMultiplier(run.modifiers);
        expect(after / before).toBeGreaterThan(1.06);
        expect(after / before).toBeLessThan(1.086);
      }
    }
  });

  it("体质卡每层最大生命 +10%", () => {
    const run = createRun("mage");
    for (let i = 0; i < 3; i++) {
      const before = run.modifiers.maxHpMul;
      pickCard(run, "vitality");
      expect(run.modifiers.maxHpMul / before).toBeCloseTo(1.1, 6);
    }
  });

  it("尸爆/弹射/连锁闪电等旧功能卡保留数据但移出默认卡池", () => {
    const excludedIds = [
      "magnet",
      "swift",
      "scholar",
      "regen",
      "wind",
      "expanse",
      "lethal",
      "corpse-blast",
      "ricochet",
      "chain-lightning",
    ];
    for (const id of excludedIds) {
      const def = CARDS.find((c) => c.id === id);
      expect(def, `应保留旧卡数据 ${id}`).toBeDefined();
      expect(def!.inDefaultPool).toBe(false);
    }
    for (const classId of ["warrior", "mage", "hunter"] as const) {
      const run = createRun(classId);
      for (let seed = 1; seed <= 200; seed++) {
        const rolled = rollCards(run, new Rng(seed), 4).map((c) => c.id);
        for (const id of excludedIds) expect(rolled).not.toContain(id);
      }
      for (const id of excludedIds) {
        expect(eligibleCards(run).some((c) => c.id === id)).toBe(false);
      }
    }
    // 保留旧实现：仍可按 id 直接选取生效
    const legacyRun = createRun("warrior");
    pickCard(legacyRun, "magnet");
    expect(legacyRun.modifiers.pickupMul).toBeCloseTo(1.3);
    pickCard(legacyRun, "corpse-blast");
    expect(legacyRun.modifiers.corpseExplosionChance).toBeCloseTo(0.25);
    pickCard(legacyRun, "ricochet");
    expect(legacyRun.modifiers.bounceCount).toBe(1);
    pickCard(legacyRun, "chain-lightning");
    expect(legacyRun.modifiers.chainLightningChance).toBeCloseTo(0.22);
  });

  it("疗伤卡仅在非满血时进入卡池", () => {
    const run = createRun("mage");
    expect(eligibleCards(run).some((c) => c.id === "heal")).toBe(false);
    run.hp = run.maxHp * 0.5;
    expect(eligibleCards(run).some((c) => c.id === "heal")).toBe(true);
    pickCard(run, "heal");
    expect(run.hp).toBeGreaterThan(run.maxHp * 0.5);
  });
});

describe("方案 A：职能槽位与分桶抽取", () => {
  it("槽位规则为 1 单伤 + 5 片伤上限共 6 个，各职业在池技能均可全部学满", () => {
    expect(MAX_LEARNED_SKILLS).toBe(6);
    expect(MAX_BURST_SKILLS).toBe(1);
    expect(MAX_AOE_SKILLS).toBe(5);

    const run = createRun("warrior");
    const warriorAoes = poolSkillsOf("warrior").filter((s) => s.role === "aoe");
    expect(warriorAoes.length).toBe(4);
    for (const a of warriorAoes) learnSkill(run, a.id);
    expect(run.learnedSkills).toHaveLength(4);
    // 单伤预留槽仍然可学
    const warriorBurst = poolSkillsOf("warrior").find(
      (s) => s.role === "burst",
    )!;
    learnSkill(run, warriorBurst.id);
    expect(run.learnedSkills).toHaveLength(5);
    expect(learnableSkillCandidates(run)).toEqual([]);
    expect(skillCardsFor(run)).toEqual([]);

    // 潜行者池中有 5 个在池 aoe，加单伤共 6 个可全部学满
    const rogueRun = createRun("rogue");
    const rogueAoes = poolSkillsOf("rogue").filter((s) => s.role === "aoe");
    expect(rogueAoes.length).toBe(MAX_AOE_SKILLS);
    for (const a of rogueAoes) learnSkill(rogueRun, a.id);
    expect(rogueRun.learnedSkills).toHaveLength(MAX_AOE_SKILLS);
    const rogueBurst = poolSkillsOf("rogue").find((s) => s.role === "burst")!;
    learnSkill(rogueRun, rogueBurst.id);
    expect(rogueRun.learnedSkills).toHaveLength(MAX_LEARNED_SKILLS);
    expect(learnableSkillCandidates(rogueRun)).toEqual([]);

    // 反向顺序：先学单伤后仍可学满片伤；单伤不能学第 2 个
    const run2 = createRun("paladin");
    const palBurst = poolSkillsOf("paladin").find((s) => s.role === "burst")!;
    learnSkill(run2, palBurst.id);
    expect(learnableSkillCandidates(run2).every((s) => s.role === "aoe")).toBe(
      true,
    );
    const palAoes = poolSkillsOf("paladin").filter((s) => s.role === "aoe");
    expect(palAoes.length).toBe(4);
    for (const s of palAoes) learnSkill(run2, s.id);
    expect(run2.learnedSkills).toHaveLength(5);
    expect(learnableSkillCandidates(run2)).toEqual([]);
  });

  it("非在池技能不会被 learnableSkillCandidates 推荐", () => {
    const run = createRun("priest");
    const ids = learnableSkillCandidates(run).map((s) => s.id);
    for (const s of LEARNABLE_SKILLS.filter((x) => !x.inPool)) {
      expect(ids).not.toContain(s.id);
    }
  });

  it("技能解锁等级升级四选一全部为本职业新技能卡，节点内可学满全部在池技能", () => {
    expect(SKILL_UNLOCK_LEVELS).toEqual([2, 4, 6, 8, 10, 12]);
    for (const c of CLASSES) {
      const run = createRun(c.id, 1);
      const totalPool = poolSkillsOf(c.id).length;
      expect(totalPool).toBeLessThanOrEqual(MAX_LEARNED_SKILLS);
      expect(totalPool).toBeLessThanOrEqual(SKILL_UNLOCK_LEVELS.length);
      for (const level of SKILL_UNLOCK_LEVELS) {
        if (skillCardsFor(run).length === 0) continue;
        const rolled = rollCards(run, new Rng(level * 31), 4, level);
        expect(rolled.length).toBeGreaterThan(0);
        expect(rolled.length).toBeLessThanOrEqual(4);
        expect(rolled.every((x) => x.category === "skill")).toBe(true);
        for (const x of rolled) {
          expect(x.id.startsWith("skill-")).toBe(true);
          expect(poolSkillsOf(c.id).some((s) => `skill-${s.id}` === x.id)).toBe(
            true,
          );
        }
        pickCard(run, rolled[0]!.id);
      }
      expect(run.learnedSkills).toHaveLength(totalPool);
      expect(skillCardsFor(run)).toEqual([]);
    }
  });
});

describe("近战 4 格内可攻击距离与片伤覆盖半径", () => {
  it("近战自动普攻距离必须严格小于 4 格（法师火球术 9 格的 75% 仅约束战士技能）", () => {
    for (const cid of ["warrior", "paladin", "rogue"] as const) {
      const cls = CLASSES.find((c) => c.id === cid)!;
      expect(cls.startSkill.range).toBeGreaterThan(0);
      expect(cls.startSkill.range).toBeLessThan(4);
    }
  });

  it("远程职业初始技能均为远程投射，且以远程技能为主", () => {
    for (const cid of ["mage", "hunter", "priest"] as const) {
      const cls = CLASSES.find((c) => c.id === cid)!;
      expect(cls.startSkill.kind).toBe("projectile");
      expect(cls.startSkill.range).toBeGreaterThanOrEqual(9);
      const pool = poolSkillsOf(cid);
      expect(pool.filter((s) => s.range >= 8).length).toBeGreaterThanOrEqual(3);
    }
  });

  it("法力职业为法师 / 猎人 / 牧师 / 圣骑士，其余职业使用怒气或连击点", () => {
    const manaIds = CLASSES.filter((c) => c.resource.kind === "mana")
      .map((c) => c.id)
      .sort();
    expect(manaIds).toEqual([
      "demon-hunter",
      "hunter",
      "mage",
      "paladin",
      "priest",
    ]);
    for (const c of CLASSES) {
      expect(c.startSkill.manaCost ?? 0).toBe(0);
      if (c.resource.kind === "mana") {
        expect(c.resource.regen).toBeGreaterThan(0);
        for (const s of poolSkillsOf(c.id)) {
          expect(s.manaCost, `${s.id} 蓝耗`).toBeGreaterThan(0);
        }
      } else {
        expect(c.resource.finisherName?.length).toBeGreaterThan(0);
      }
    }
  });

  it("默认在池 nova 片伤技能覆盖近身范围，远程职业的防御 nova 更大", () => {
    for (const s of LEARNABLE_SKILLS.filter(
      (x) => x.inPool && x.kind === "nova",
    )) {
      expect(s.aoeRadius, s.id).toBeGreaterThanOrEqual(3.4);
      if (s.classId === "mage" || s.classId === "priest") {
        expect(s.aoeRadius, s.id).toBeGreaterThanOrEqual(4.2);
      }
    }
  });
});
