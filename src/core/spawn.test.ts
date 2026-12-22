import { describe, expect, it } from "vitest";
import { pickEnemyKind, spawnTuning } from "./spawn";
import { Rng } from "./rng";

describe("刷怪节奏", () => {
  it("间隔随时间缩短但有下限，批量有上限", () => {
    let last = Infinity;
    for (let t = 0; t <= 900; t += 15) {
      const s = spawnTuning(t);
      expect(s.interval).toBeGreaterThanOrEqual(0.32);
      expect(s.interval).toBeLessThanOrEqual(last + 1e-9);
      expect(s.batch).toBeGreaterThanOrEqual(2);
      expect(s.batch).toBeLessThanOrEqual(5);
      last = s.interval;
    }
    expect(spawnTuning(0).interval).toBeCloseTo(1.25);
    expect(spawnTuning(300).interval).toBeLessThan(spawnTuning(60).interval);
    expect(spawnTuning(-5)).toEqual(spawnTuning(0));
  });

  it("血量与伤害倍率随时间增长", () => {
    expect(spawnTuning(0).hpMul).toBe(1);
    expect(spawnTuning(0).dmgMul).toBe(1);
    expect(spawnTuning(180).hpMul).toBeGreaterThan(3);
    expect(spawnTuning(360).hpMul).toBeGreaterThan(
      spawnTuning(180).hpMul * 1.5,
    );
    expect(spawnTuning(300).dmgMul).toBeCloseTo(1.9);
  });

  it("40 秒前不会出现重型怪，之后权重上升", () => {
    const rng = new Rng(123);
    for (let i = 0; i < 400; i++) {
      expect(pickEnemyKind(10, rng)).not.toBe("brute");
    }
    const early = new Rng(5);
    const late = new Rng(5);
    let earlyBrutes = 0;
    let lateBrutes = 0;
    for (let i = 0; i < 2000; i++) {
      if (pickEnemyKind(45, early) === "brute") earlyBrutes++;
      if (pickEnemyKind(300, late) === "brute") lateBrutes++;
    }
    expect(lateBrutes).toBeGreaterThan(earlyBrutes);
    expect(lateBrutes).toBeGreaterThan(250);
    expect(lateBrutes).toBeLessThan(800);
  });

  it("所有时间都只会返回合法的怪种", () => {
    const rng = new Rng(99);
    const kinds = new Set<string>();
    for (let t = 0; t <= 600; t += 20) {
      for (let i = 0; i < 30; i++) kinds.add(pickEnemyKind(t, rng));
    }
    expect([...kinds].sort()).toEqual(["brute", "runner", "slime"]);
  });
});
