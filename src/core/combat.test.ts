import { describe, expect, it } from "vitest";
import { rollDamage } from "./combat";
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
