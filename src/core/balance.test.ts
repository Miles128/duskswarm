import { describe, expect, it } from "vitest";
import { BALANCE } from "./balance";

describe("集中数值配置", () => {
  it("所有数值有限，对象池容量为正整数且深冻结防运行时篡改", () => {
    let count = 0;
    const walk = (v: unknown): void => {
      if (typeof v === "number") {
        expect(Number.isFinite(v)).toBe(true);
        count++;
        return;
      }
      expect(v).toBeTruthy();
      for (const child of Object.values(v as Record<string, unknown>))
        walk(child);
    };
    walk(BALANCE);
    expect(count).toBeGreaterThan(200);
    expect(Object.isFrozen(BALANCE)).toBe(true);
    expect(Object.isFrozen(BALANCE.scene)).toBe(true);
    for (const key of [
      "maxEnemies",
      "maxBullets",
      "maxEnemyShots",
      "maxCoins",
      "maxZones",
      "maxEnemyHazards",
    ] as const) {
      const n = BALANCE.scene[key];
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThan(0);
    }
  });

  it("穿透上限留出命中记录余量", () => {
    expect(BALANCE.skillPatterns.bulletHitRecordCapacity).toBeGreaterThan(
      BALANCE.skillPatterns.maxProjectilePierce,
    );
  });
});
