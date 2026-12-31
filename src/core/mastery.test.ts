import { describe, expect, it } from "vitest";
import { CLASSES } from "./classes";
import {
  MASTERY_MAX_LEVEL,
  awakenDescForKind,
  isAwakened,
  learnableDashSpec,
  learnableBeamSpec,
  learnableCallSpec,
  learnableConeSpec,
  learnableOrbitSpec,
  learnableNovaSpec,
  learnableProjectileSpec,
  learnableShieldSpec,
  masteryCooldownMul,
  masteryDamageMul,
  masteryLevel,
  masterySkillCardId,
  masteryStartCardId,
} from "./mastery";
import { attackIntervalOf, createRun, skillBaseDamage } from "./run";
import { eligibleCards, masteryCardsFor, pickCard } from "./cards";
import { learnSkill, getLearnableSkill, LEARNABLE_SKILLS } from "./skills";
import { computeCastParts } from "./skillModel";

describe("技能精研与觉醒（纯逻辑）", () => {
  it("精研等级夹在 0–3，每层伤害 ×1.25，冷却倍率保持 1", () => {
    expect(MASTERY_MAX_LEVEL).toBe(3);
    expect(masteryDamageMul(0)).toBeCloseTo(1, 6);
    expect(masteryDamageMul(1)).toBeCloseTo(1.25, 6);
    expect(masteryDamageMul(3)).toBeCloseTo(1.953125, 6);
    expect(masteryDamageMul(99)).toBeCloseTo(1.953125, 6);
    expect(masteryDamageMul(-1)).toBeCloseTo(1, 6);
    expect(masteryCooldownMul(0)).toBe(1);
    expect(masteryCooldownMul(2)).toBe(1);
    expect(masteryCooldownMul(99)).toBe(1);
  });

  it("所有职业有初始技能觉醒描述，所有技能类型有觉醒回退描述", () => {
    for (const c of CLASSES) {
      expect(c.startAwaken.name.length).toBeGreaterThan(0);
      expect(c.startAwaken.desc.length).toBeGreaterThan(0);
    }
    for (const kind of [
      "cone",
      "strike",
      "projectile",
      "nova",
      "dash",
      "shield",
    ] as const) {
      expect(awakenDescForKind(kind).length).toBeGreaterThan(0);
    }
  });

  it("初始技能精研卡最多 3 层，第 3 层为觉醒卡，满层后移出卡池", () => {
    const run = createRun("warrior");
    const cardId = masteryStartCardId("warrior");
    expect(eligibleCards(run).some((c) => c.id === cardId)).toBe(true);
    pickCard(run, cardId);
    pickCard(run, cardId);
    expect(isAwakened(run, cardId)).toBe(false);
    const awakeningCard = masteryCardsFor(run).find((c) => c.id === cardId);
    expect(awakeningCard?.rarity).toBe("rare");
    expect(awakeningCard?.name).toContain("觉醒");
    expect(awakeningCard?.desc).toContain("25%");
    pickCard(run, cardId);
    expect(masteryLevel(run, cardId)).toBe(3);
    expect(isAwakened(run, cardId)).toBe(true);
    expect(masteryCardsFor(run).some((c) => c.id === cardId)).toBe(false);
    expect(() => pickCard(run, cardId)).toThrow(/未知卡牌/);
  });

  it("初始技能精研只放大伤害、不改变攻击间隔，每层 DPS ×1.25", () => {
    const run = createRun("warrior");
    const skill = run.classDef.startSkill;
    const cardId = masteryStartCardId("warrior");
    expect(skillBaseDamage(run, skill, cardId)).toBeCloseTo(skill.damage);
    expect(attackIntervalOf(run, skill, cardId)).toBeCloseTo(skill.cooldown);
    pickCard(run, cardId);
    pickCard(run, cardId);
    expect(skillBaseDamage(run, skill, cardId)).toBeCloseTo(
      skill.damage * 1.5625,
    );
    expect(attackIntervalOf(run, skill, cardId)).toBeCloseTo(skill.cooldown);
  });

  it("可学习技能学会后才出现精研卡，满 3 级觉醒且模型冷却不变", () => {
    const run = createRun("mage");
    const skill = getLearnableSkill("frostbolt")!;
    const cardId = masterySkillCardId("frostbolt");
    expect(masteryCardsFor(run).some((c) => c.id === cardId)).toBe(false);
    learnSkill(run, "frostbolt");
    expect(masteryCardsFor(run).some((c) => c.id === cardId)).toBe(true);
    pickCard(run, cardId);
    pickCard(run, cardId);
    pickCard(run, cardId);
    expect(isAwakened(run, cardId)).toBe(true);
    expect(skillBaseDamage(run, skill, cardId)).toBeCloseTo(
      skill.damage * 1.953125,
    );
  });

  it("默认在池技能的定制觉醒形态合法且经过伤害归一缩放", () => {
    const f = getLearnableSkill("frostbolt")!;
    expect(learnableProjectileSpec(f, false).count).toBe(1);
    const fs = learnableProjectileSpec(f, true);
    expect(fs.count).toBe(3);
    expect(fs.damageMul).toBeGreaterThan(0.1);
    expect(fs.damageMul).toBeLessThanOrEqual(1);

    const m = getLearnableSkill("meteor")!;
    expect(learnableCallSpec(m, true).count).toBe(1);
    expect(learnableCallSpec(m, true).radiusMul).toBeGreaterThan(1);

    const vanishSpec = learnableNovaSpec(getLearnableSkill("vanish")!, true);
    expect(vanishSpec.radiusMul).toBeGreaterThan(1);
    const whipSpec = learnableBeamSpec(getLearnableSkill("shadow-whip")!, true);
    expect(whipSpec.lengthMul).toBeGreaterThan(1);
    expect(
      learnableNovaSpec(getLearnableSkill("consecration-wave")!, true)
        .zoneDuration,
    ).toBeGreaterThan(0);

    const fn = getLearnableSkill("frost-nova")!;
    const fns = learnableNovaSpec(fn, true);
    expect(fns.radiusMul).toBeGreaterThan(1);
    expect(fns.damageMul).toBeGreaterThan(0.1);
    expect(fns.damageMul).toBeLessThanOrEqual(1);

    const charge = learnableDashSpec(getLearnableSkill("charge")!, true);
    expect(charge.secondWaveMul).toBeGreaterThan(0);
    expect(charge.damageMul).toBeGreaterThan(0.1);

    const sweep = getLearnableSkill("sword-wave")!;
    const sweepAw = learnableConeSpec(sweep, true);
    expect(sweepAw.rangeMul).toBe(1);
    expect(sweepAw.halfAngleMul).toBeGreaterThan(1);
    expect(sweepAw.damageMul).toBeGreaterThan(0.12);
    expect(sweepAw.damageMul).toBeLessThanOrEqual(1);

    const venom = getLearnableSkill("venom-spray")!;
    const venomAw = learnableConeSpec(venom, true);
    expect(venomAw.rangeMul).toBeGreaterThan(1);
    expect(venomAw.halfAngleMul).toBeGreaterThan(1);
    expect(venomAw.damageMul).toBeGreaterThan(0.12);
    expect(venomAw.damageMul).toBeLessThanOrEqual(1);

    // 保留的非默认护盾旧技能觉醒数据仍可用
    const ab = learnableShieldSpec("arcane-barrier", true);
    expect(ab.shieldMul).toBeGreaterThan(1);
    expect(ab.novaRadius).toBeGreaterThan(0);
    expect(learnableShieldSpec("arcane-barrier", false).novaRadius).toBe(0);
  });

  it("猎人觉醒保持各自几何身份：多重射击扩宽扇面，贯星重箭仍为单巨箭并加宽", () => {
    const multi = getLearnableSkill("multi-shot")!;
    const msAw = learnableProjectileSpec(multi, true);
    expect(msAw.count).toBe(11);
    expect(msAw.spreadRad).toBeCloseTo((108 * Math.PI) / 180, 10);
    expect(msAw.pierce).toBe(0);

    const wind = getLearnableSkill("piercing-shot")!;
    const wBase = learnableProjectileSpec(wind, false);
    const wAw = learnableProjectileSpec(wind, true);
    expect(wBase.count).toBe(1);
    expect(wAw.count).toBe(1);
    expect(wAw.spreadRad).toBe(0);
    expect(wBase.pierce).toBe(8);
    expect(wAw.pierce).toBe(12);
    expect(wBase.radiusMul).toBe(1);
    expect(wAw.radiusMul).toBeCloseTo(1.25, 10);
    const widerGroup = computeCastParts(wind, "projectile", {
      ...wBase,
      radiusMul: 2.5,
    });
    expect(widerGroup.groupDirect).toBeGreaterThan(
      computeCastParts(wind, "projectile", wBase).groupDirect,
    );
  });

  it("满 3 级精研卡展示专属觉醒名称与形态描述", () => {
    const run = createRun("mage");
    learnSkill(run, "frostbolt");
    const cardId = masterySkillCardId("frostbolt");
    pickCard(run, cardId);
    pickCard(run, cardId);
    const card = masteryCardsFor(run).find((c) => c.id === cardId);
    const def = getLearnableSkill("frostbolt")!;
    expect(card?.name).toContain(def.awaken.name);
    expect(card?.desc).toContain(def.awaken.desc);
  });
});

describe("觉醒伤害缩放系数处于非夹紧区间", () => {
  it("默认在池技能觉醒 damageMul 不触及上下夹紧边界，保证精研曲线精确", () => {
    for (const s of LEARNABLE_SKILLS.filter((x) => x.inPool)) {
      if (s.kind === "projectile") {
        const dm = learnableProjectileSpec(s, true).damageMul;
        expect(dm, s.id).toBeGreaterThan(0.13);
        expect(dm, s.id).toBeLessThanOrEqual(1);
      } else if (s.kind === "nova") {
        const dm = learnableNovaSpec(s, true).damageMul;
        expect(dm, s.id).toBeGreaterThan(0.13);
        expect(dm, s.id).toBeLessThanOrEqual(1);
      } else if (s.kind === "dash") {
        const dm = learnableDashSpec(s, true).damageMul;
        expect(dm, s.id).toBeGreaterThan(0.16);
        expect(dm, s.id).toBeLessThanOrEqual(1);
      } else if (s.kind === "beam") {
        expect(learnableBeamSpec(s, true).damageMul, s.id).toBeGreaterThan(
          0.13,
        );
      } else if (s.kind === "call") {
        expect(learnableCallSpec(s, true).damageMul, s.id).toBeGreaterThan(
          0.13,
        );
      } else if (s.kind === "cone") {
        const dm = learnableConeSpec(s, true).damageMul;
        expect(dm, s.id).toBeGreaterThan(0.13);
        expect(dm, s.id).toBeLessThanOrEqual(1);
      } else if (s.kind === "orbit") {
        expect(learnableOrbitSpec(s, true).damageMul, s.id).toBeGreaterThan(
          0.13,
        );
      }
    }
  });
});

describe("回归：精研层数非有限保护", () => {
  it("cardStacks 为 NaN / Infinity 时精研等级回退安全值，伤害倍率有限", () => {
    const run = createRun("mage");
    run.cardStacks["mastery-start-mage"] = Number.NaN;
    expect(masteryLevel(run, "mastery-start-mage")).toBe(0);
    expect(masteryDamageMul(Number.NaN)).toBe(1);
  });
});
