import { describe, expect, it } from "vitest";
import cardsJson from "../data/cards.json";
import {
  CARDS,
  CHEST_CARD_IDS,
  CHEST_CARD_MAX_STACKS,
  OVERFLOW_CARD_ID,
  SKILL_UNLOCK_LEVELS,
  cardCategoryLabel,
  eligibleCards,
  isSkillUnlockLevel,
  masteryCardsFor,
  pickCard,
  pickChestCard,
  rollCards,
  skillCardsFor,
} from "./cards";
import { Rng } from "./rng";
import { createRun } from "./run";

describe("升级卡牌基础规则", () => {
  it("卡池 id 唯一，权重与上限有效", () => {
    const ids = new Set(CARDS.map((c) => c.id));
    expect(ids.size).toBe(CARDS.length);
    for (const c of CARDS) {
      expect(c.weight).toBeGreaterThan(0);
      expect(c.maxStacks).toBeGreaterThan(0);
      expect(c.name.length).toBeGreaterThan(0);
    }
  });

  it("rollCards 不放回抽卡，同种子结果一致且不重复", () => {
    const run = createRun("warrior");
    const a = rollCards(run, new Rng(11), 3).map((c) => c.id);
    const b = rollCards(run, new Rng(11), 3).map((c) => c.id);
    expect(a).toEqual(b);
    expect(a.length).toBe(3);
    expect(new Set(a).size).toBe(3);
    for (let seed = 1; seed <= 30; seed++) {
      const rolled = rollCards(run, new Rng(seed), 4);
      expect(new Set(rolled.map((c) => c.id)).size).toBe(rolled.length);
    }
  });

  it("默认在池卡满层后移出 eligibleCards", () => {
    const run = createRun("rogue");
    for (let i = 0; i < 6; i++) pickCard(run, "blade");
    const ids = new Set<string>();
    for (let seed = 1; seed < 60; seed++) {
      for (const c of rollCards(run, new Rng(seed), 3)) ids.add(c.id);
    }
    expect(ids.has("blade")).toBe(false);
    expect(eligibleCards(run).some((c) => c.id === "blade")).toBe(false);
  });

  it("达到上限后再选会抛错，未知卡牌抛错", () => {
    const run = createRun("rogue");
    for (let i = 0; i < 4; i++) pickCard(run, "magnet");
    expect(() => pickCard(run, "magnet")).toThrow(/上限/);
    expect(() => pickCard(run, "nope")).toThrow(/未知/);
  });

  it("旧非默认卡保留实现：体质以外旧功能卡手动选取仍生效", () => {
    const run = createRun("warrior");
    pickCard(run, "swift");
    expect(run.modifiers.moveSpeedMul).toBeCloseTo(1.08);
    pickCard(run, "lethal");
    expect(run.modifiers.critDmgMul).toBeCloseTo(2.25);
    pickCard(run, "wind");
    expect(run.modifiers.cooldownMul).toBeCloseTo(0.88);
    pickCard(run, "regen");
    expect(run.modifiers.regen).toBeCloseTo(0.5);
  });

  it("默认属性卡效果符合新预算标尺", () => {
    const run = createRun("warrior");
    pickCard(run, "blade");
    expect(run.modifiers.damageMul).toBeCloseTo(1.08);
    pickCard(run, "haste");
    expect(run.modifiers.attackSpeedMul).toBeCloseTo(1.08);
    expect(run.modifiers.cooldownMul).toBeCloseTo(1 / 1.08);
    pickCard(run, "precise");
    expect(run.modifiers.critChance).toBeCloseTo(0.11);
    expect(run.modifiers.critDmgMul).toBeCloseTo(2.08);
  });

  it("体质卡每层最大生命乘 1.1 并额外回复 15% 最大生命", () => {
    const run = createRun("mage"); // baseHp 90
    run.hp = 50;
    pickCard(run, "vitality");
    expect(run.maxHp).toBe(Math.round(90 * 1.1));
    expect(run.hp).toBeCloseTo(50 + (run.maxHp - 90) + run.maxHp * 0.15);
  });

  it("5 张宝箱属性卡不进升级池，效果与 10 层上限符合设计", () => {
    expect(CHEST_CARD_IDS).toHaveLength(5);
    expect(CHEST_CARD_MAX_STACKS).toBe(10);
    const run = createRun("warrior");
    const baseHp = run.baseHp;
    for (const id of CHEST_CARD_IDS) {
      const def = CARDS.find((c) => c.id === id);
      expect(def?.inDefaultPool).toBe(false);
      expect(def?.maxStacks).toBe(10);
      expect(eligibleCards(run).some((c) => c.id === id)).toBe(false);
    }
    for (let seed = 1; seed <= 30; seed++) {
      const rolled = rollCards(run, new Rng(seed), 4);
      expect(rolled.some((c) => c.id.startsWith("chest-"))).toBe(false);
    }

    pickChestCard(run, "chest-hp");
    expect(run.maxHp).toBe(Math.round(baseHp * 1.1));
    pickChestCard(run, "chest-speed");
    expect(run.modifiers.moveSpeedMul).toBeCloseTo(1.02);
    pickChestCard(run, "chest-attack-speed");
    expect(run.modifiers.attackSpeedMul).toBeCloseTo(1.05);
    pickChestCard(run, "chest-damage");
    expect(run.modifiers.damageMul).toBeCloseTo(1.08);
    pickChestCard(run, "chest-regen");
    expect(run.modifiers.regen).toBeCloseTo(0.5);

    // 血量卡按基础值线性叠加 10 层：基础生命 × 2.0，不滚雪球
    for (let i = 1; i < 10; i++) pickChestCard(run, "chest-hp");
    expect(run.modifiers.maxHpMul).toBeCloseTo(2);
    expect(run.maxHp).toBe(Math.round(baseHp * 2));
  });

  it("疗伤卡即时回血且满血不入池", () => {
    const run = createRun("warrior");
    run.hp = 10;
    expect(eligibleCards(run).some((c) => c.id === "heal")).toBe(true);
    pickCard(run, "heal");
    expect(run.hp).toBeCloseTo(10 + 130 * 0.35);
  });

  it("池子抽干到只剩疗伤时返回疗伤，不会死循环", () => {
    const run = createRun("warrior");
    let guard = 0;
    while (eligibleCards(run).some((c) => c.id !== "heal") && guard++ < 500) {
      const next = eligibleCards(run).find((c) => c.id !== "heal");
      if (!next) break;
      pickCard(run, next.id);
    }
    run.hp = run.maxHp * 0.5;
    const cards = rollCards(run, new Rng(1), 4);
    expect(cards.map((c) => c.id)).toEqual(["heal"]);
  });

  it("满血且全部常规卡满层抽空卡池时返回余烬精华兜底，可重复选取不死锁", () => {
    const run = createRun("mage");
    let guard = 0;
    while (
      eligibleCards(run).some(
        (c) => c.id !== "heal" && c.id !== OVERFLOW_CARD_ID,
      ) &&
      guard++ < 2000
    ) {
      const next = eligibleCards(run).find(
        (c) => c.id !== "heal" && c.id !== OVERFLOW_CARD_ID,
      );
      if (!next) break;
      pickCard(run, next.id);
    }
    run.hp = run.maxHp;
    expect(eligibleCards(run).map((c) => c.id)).toEqual([OVERFLOW_CARD_ID]);
    for (const lv of [3, 4, 22]) {
      const rolled = rollCards(run, new Rng(7), 4, lv);
      expect(rolled.map((c) => c.id)).toEqual([OVERFLOW_CARD_ID]);
      const beforeDmg = run.modifiers.damageMul;
      pickCard(run, OVERFLOW_CARD_ID);
      expect(run.modifiers.damageMul).toBeCloseTo(beforeDmg * 1.03, 8);
    }
  });

  it("尸爆、弹射、连锁闪电回归默认卡池且描述无停用字样", () => {
    const run = createRun("warrior");
    for (const id of ["corpse-blast", "ricochet", "chain-lightning"]) {
      const def = CARDS.find((c) => c.id === id);
      expect(def?.inDefaultPool).toBe(true);
      expect(def?.desc).not.toContain("默认卡池已关闭");
      expect(eligibleCards(run).some((c) => c.id === id)).toBe(true);
    }
  });
});

describe("技能解锁等级与类别角标", () => {
  it("技能解锁等级节点只出新技能卡，其他等级不出；所有职业在节点内学满在池技能", () => {
    expect(SKILL_UNLOCK_LEVELS).toEqual([2, 4, 6, 8, 10, 12]);
    expect(isSkillUnlockLevel(2)).toBe(true);
    expect(isSkillUnlockLevel(12)).toBe(true);
    expect(isSkillUnlockLevel(1)).toBe(false);
    expect(isSkillUnlockLevel(3)).toBe(false);

    for (const classId of [
      "warrior",
      "mage",
      "hunter",
      "rogue",
      "priest",
      "paladin",
    ] as const) {
      const run = createRun(classId, 7);
      const totalPoolSkills = skillCardsFor(run).length;
      expect(totalPoolSkills).toBeGreaterThan(0);
      for (const level of SKILL_UNLOCK_LEVELS) {
        if (skillCardsFor(run).length === 0) continue;
        const rolled = rollCards(run, new Rng(level * 31), 4, level);
        expect(rolled.length).toBeGreaterThan(0);
        expect(rolled.every((c) => c.category === "skill")).toBe(true);
        expect(new Set(rolled.map((c) => c.id)).size).toBe(rolled.length);
        pickCard(run, rolled[0]!.id);
      }
      expect(skillCardsFor(run)).toEqual([]);
      expect(run.learnedSkills).toHaveLength(totalPoolSkills);
      for (let i = 0; i < 30; i++) {
        const rolled = rollCards(run, new Rng(i + 1), 4, 3);
        expect(rolled.some((c) => c.category === "skill")).toBe(false);
      }
    }
  });

  it("类别标签正确且默认新技能卡均带 skill 类别", () => {
    expect(cardCategoryLabel("skill")).toBe("新技能");
    expect(cardCategoryLabel("mastery")).toBe("精研");
    expect(cardCategoryLabel("awaken")).toBe("觉醒");
    expect(cardCategoryLabel("attribute")).toBe("属性");
    expect(cardCategoryLabel("heal")).toBe("恢复");
    expect(cardCategoryLabel("mechanic")).toBe("特效");

    const run = createRun("warrior");
    for (const card of skillCardsFor(run)) expect(card.category).toBe("skill");
    const startMastery = masteryCardsFor(run).find((c) =>
      c.id.startsWith("mastery-start-"),
    );
    expect(startMastery?.category).toBe("mastery");
    expect(startMastery?.desc).toContain("25%");
  });
});

describe("卡牌数据文件驱动", () => {
  it("CARDS 元数据逐项与 data/cards.json 一致", () => {
    expect(CARDS).toHaveLength(cardsJson.length);
    for (const raw of cardsJson) {
      const def = CARDS.find((c) => c.id === raw.id);
      expect(def).toBeTruthy();
      expect(def?.name).toBe(raw.name);
      expect(def?.desc).toBe(raw.desc);
      expect(def?.weight).toBe(raw.weight);
      expect(def?.maxStacks).toBe(raw.maxStacks);
      expect(def?.rarity).toBe(raw.rarity);
      expect(def?.category).toBe(raw.category);
      expect(def?.inDefaultPool).toBe(raw.inDefaultPool);
    }
  });
});
