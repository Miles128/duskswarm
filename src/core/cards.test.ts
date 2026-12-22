import { describe, expect, it } from "vitest";
import {
  CARDS,
  eligibleCards,
  pickCard,
  rollCards,
  skillCardsFor,
} from "./cards";
import { Rng } from "./rng";
import { createRun } from "./run";

describe("升级卡牌", () => {
  it("卡池 id 唯一，权重与上限有效", () => {
    const ids = new Set(CARDS.map((c) => c.id));
    expect(ids.size).toBe(CARDS.length);
    for (const c of CARDS) {
      expect(c.weight).toBeGreaterThan(0);
      expect(c.maxStacks).toBeGreaterThan(0);
      expect(c.name.length).toBeGreaterThan(0);
    }
  });

  it("rollCards 不放回抽 3 张，同种子结果一致", () => {
    const run = createRun("warrior");
    const a = rollCards(run, new Rng(11), 3).map((c) => c.id);
    const b = rollCards(run, new Rng(11), 3).map((c) => c.id);
    expect(a).toEqual(b);
    expect(a.length).toBe(3);
    expect(new Set(a).size).toBe(3);
  });

  it("满层的卡不会再次出现", () => {
    const run = createRun("rogue");
    for (let i = 0; i < 4; i++) pickCard(run, "magnet");
    const ids = new Set<string>();
    for (let seed = 1; seed < 60; seed++) {
      for (const c of rollCards(run, new Rng(seed), 3)) ids.add(c.id);
    }
    expect(ids.has("magnet")).toBe(false);
    expect(ids.size).toBeGreaterThan(3);
    expect(eligibleCards(run).some((c) => c.id === "magnet")).toBe(false);
  });

  it("pickCard 生效并累计层数", () => {
    const run = createRun("warrior");
    pickCard(run, "blade");
    expect(run.modifiers.damageMul).toBeCloseTo(1.12);
    expect(run.cardStacks.blade).toBe(1);

    pickCard(run, "haste");
    expect(run.modifiers.attackSpeedMul).toBeCloseTo(1.1);

    pickCard(run, "precise");
    expect(run.modifiers.critChance).toBeCloseTo(0.11);

    pickCard(run, "lethal");
    expect(run.modifiers.critDmgMul).toBeCloseTo(2.25);

    pickCard(run, "magnet");
    expect(run.modifiers.pickupMul).toBeCloseTo(1.3);

    pickCard(run, "scholar");
    expect(run.modifiers.xpMul).toBeCloseTo(1.15);

    pickCard(run, "wind");
    expect(run.modifiers.cooldownMul).toBeCloseTo(0.88);

    pickCard(run, "regen");
    expect(run.modifiers.regen).toBeCloseTo(0.5);
  });

  it("体质卡同时提高上限、当前生命并回复", () => {
    const run = createRun("mage"); // maxHp 90
    run.hp = 50;
    pickCard(run, "vitality"); // maxHp → 103（90*1.15 浮点结果 103.4999… 四舍五入）
    expect(run.maxHp).toBe(103);
    // 当前生命：50 + 13（上限增量）+ 10.3（回复 10%）= 73.3
    expect(run.hp).toBeCloseTo(73.3);
  });

  it("疗伤卡即时回血 35%", () => {
    const run = createRun("warrior");
    run.hp = 10;
    pickCard(run, "heal");
    expect(run.hp).toBeCloseTo(10 + 130 * 0.35);
  });

  it("达到上限后再选会抛错，未知卡牌抛错", () => {
    const run = createRun("rogue");
    for (let i = 0; i < 4; i++) pickCard(run, "magnet");
    expect(() => pickCard(run, "magnet")).toThrow(/上限/);
    expect(() => pickCard(run, "nope")).toThrow(/未知/);
  });

  it("池子不足 3 张时返回剩余全部", () => {
    const run = createRun("warrior");
    const nonHeal = CARDS.filter((c) => c.id !== "heal");
    // 先把除疗伤外的所有静态卡抽满，并学会该职业的新技能卡
    for (const c of nonHeal) {
      for (let i = 0; i < c.maxStacks; i++) pickCard(run, c.id);
    }
    for (const c of skillCardsFor(run)) pickCard(run, c.id);
    const cards = rollCards(run, new Rng(1), 3);
    expect(cards.map((c) => c.id)).toEqual(["heal"]);
  });
});
