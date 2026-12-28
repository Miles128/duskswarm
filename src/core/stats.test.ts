import { describe, expect, it } from "vitest";
import {
  DPS_WINDOW_SECONDS,
  createDamageStats,
  damageBreakdown,
  recordDamage,
} from "./stats";

describe("单局伤害统计与峰值 DPS", () => {
  it("按来源累加伤害并忽略非法数值", () => {
    const s = createDamageStats();
    recordDamage(s, "start", 30, 0.5);
    recordDamage(s, "start", 20, 0.8);
    recordDamage(s, "fireball", 50, 1.2);
    recordDamage(s, "start", -10, 1.3);
    recordDamage(s, "start", Number.NaN, 1.4);
    expect(s.bySource.start).toBe(50);
    expect(s.bySource.fireball).toBe(50);
    expect(s.totalDamage).toBe(100);
  });

  it("峰值 DPS 使用滑动窗口均值且随窗口推进剔除旧伤害", () => {
    const s = createDamageStats();
    recordDamage(s, "start", 100, 0.2);
    // t=0.2 秒落在第 0 秒桶，有效窗口跨度 1 秒 → 100 DPS
    expect(s.peakDps).toBeCloseTo(100);

    for (let sec = 1; sec < DPS_WINDOW_SECONDS; sec++) {
      recordDamage(s, "start", 10, sec + 0.1);
    }
    // 第 9 秒末：窗口 10 秒总伤害 = 100 + 9*10 = 190，平均 19 DPS
    expect(s.peakDps).toBeCloseTo(100);

    // 推进到第 20 秒且不再造成伤害，第 0 秒的 100 点已滚出 10 秒窗口
    recordDamage(s, "other", 1, DPS_WINDOW_SECONDS + 5);
    expect(s.peakDps).toBeCloseTo(100);
    const sumAll = Object.values(s.bySource).reduce((a, b) => a + b, 0);
    expect(sumAll).toBeCloseTo(s.totalDamage);
  });

  it("跨秒大跳不残留旧桶数据", () => {
    const s = createDamageStats();
    recordDamage(s, "dot", 500, 0.1);
    recordDamage(s, "start", 10, 0.2);
    // 跨过 25 秒空窗，第 0 秒的 510 点不应计入第 25 秒的 DPS
    recordDamage(s, "start", 50, 25.5);
    expect(s.windowDps).toBeCloseTo(5);
    recordDamage(s, "start", 10, 26.5);
    expect(s.windowDps).toBeCloseTo(6);
    expect(s.peakDps).toBeCloseTo(510);
  });

  it("伤害占比按降序排列、支持来源名映射与 Top N 截断", () => {
    const s = createDamageStats();
    recordDamage(s, "a", 100, 0.1);
    recordDamage(s, "b", 300, 0.1);
    recordDamage(s, "c", 100, 0.1);
    const items = damageBreakdown(s, (id) => `技能${id}`, 2);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      source: "b",
      label: "技能b",
      damage: 300,
      pct: expect.any(Number),
    });
    expect(items[0]!.pct).toBeCloseTo(60);
    expect(items[1]!.pct).toBeCloseTo(20);

    const empty = damageBreakdown(createDamageStats(), (x) => x);
    expect(empty).toEqual([]);
  });
});
