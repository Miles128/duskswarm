import { describe, expect, it } from "vitest";
import {
  ALTAR_TRIGGER_RADIUS,
  CACHE_COIN_COUNT,
  CACHE_MAX_FIGHT_TIME,
  CACHE_REROLL_REWARD,
  CACHE_TRIGGER_RADIUS,
  SPRING_HEAL_PER_SEC_PCT,
  SPRING_MAX_HEAL_PCT,
  SPRING_RADIUS,
  abortCacheSpawn,
  cacheGuardCount,
  createLandmarkStore,
  landmarkMarkerStyle,
  landmarkProgressOf,
  stepCacheFight,
  stepSpring,
  triggerAltar,
  triggerCache,
} from "./landmarks";
import { createRun } from "./run";

describe("地标玩法状态机", () => {
  it("常量合理且 RunState 每局拥有独立地标状态表", () => {
    expect(SPRING_RADIUS).toBeGreaterThan(2.5);
    expect(SPRING_HEAL_PER_SEC_PCT).toBeCloseTo(0.06);
    expect(SPRING_MAX_HEAL_PCT).toBeCloseTo(0.6);
    expect(CACHE_TRIGGER_RADIUS).toBeGreaterThan(SPRING_RADIUS);
    expect(CACHE_REROLL_REWARD).toBe(1);
    expect(CACHE_COIN_COUNT).toBeGreaterThan(10);
    const a = createRun("warrior", 1);
    const b = createRun("warrior", 1);
    expect(a.landmarks).not.toBe(b.landmarks);
    expect(Object.keys(a.landmarks)).toHaveLength(0);
  });

  it("灵泉按时间回复并扣减储量，离开/枯涸不回复，满血不浪费储量", () => {
    const store = createLandmarkStore();
    const p = landmarkProgressOf(store, "0,1");
    expect(p.springLeftPct).toBeCloseTo(SPRING_MAX_HEAL_PCT);

    // 在泉内站 1 秒：回复 6% maxHp，剩余池减少 6%
    const h1 = stepSpring(p, true, 1, 1);
    expect(h1).toBeCloseTo(0.06);
    expect(p.springLeftPct).toBeCloseTo(0.54);

    // 离开泉不回复也不扣储量
    expect(stepSpring(p, false, 2, 1)).toBe(0);
    expect(p.springLeftPct).toBeCloseTo(0.54);

    // 满血（missing=0）不消耗储量
    expect(stepSpring(p, true, 1, 0)).toBe(0);
    expect(p.springLeftPct).toBeCloseTo(0.54);

    // 只差一点血时只回复缺口、不溢出浪费池子
    expect(stepSpring(p, true, 1, 0.02)).toBeCloseTo(0.02);
    expect(p.springLeftPct).toBeCloseTo(0.52);

    // 把剩余池吸干：最后一次只返回剩余量并归零
    const last = stepSpring(p, true, 100, 1);
    expect(last).toBeCloseTo(0.52);
    expect(p.springLeftPct).toBe(0);
    expect(stepSpring(p, true, 1, 1)).toBe(0);
    expect(landmarkMarkerStyle(p, "shrine").alpha).toBeLessThan(0.3);
  });

  it("藏宝点只能触发一次，守卫清空或超时进入 done 并发奖一次", () => {
    const store = createLandmarkStore();
    const p = landmarkProgressOf(store, "2,-3");
    expect(p.cacheStatus).toBe("dormant");

    expect(triggerCache(p)).toBe(true);
    expect(p.cacheStatus).toBe("fighting");
    expect(triggerCache(p)).toBe(false);

    // 存活守卫未清完时继续计时但不发奖
    expect(stepCacheFight(p, 3, 1)).toBe(false);
    expect(p.fightTimer).toBeCloseTo(1);

    // 守卫清空 -> 返回 true 一次，之后不重复发奖
    expect(stepCacheFight(p, 0, 0.1)).toBe(true);
    expect(p.cacheStatus).toBe("done");
    expect(stepCacheFight(p, 0, 0.1)).toBe(false);
    expect(landmarkMarkerStyle(p, "ruin").alpha).toBeLessThan(0.3);

    // 超时兜底
    const p2 = landmarkProgressOf(store, "timeout");
    triggerCache(p2);
    expect(stepCacheFight(p2, 5, CACHE_MAX_FIGHT_TIME)).toBe(true);
    expect(p2.cacheStatus).toBe("done");
  });

  it("敌人池满时可中止本次触发回退到 dormant 等待重试", () => {
    const p = landmarkProgressOf(createLandmarkStore(), "abort");
    triggerCache(p);
    abortCacheSpawn(p);
    expect(p.cacheStatus).toBe("dormant");
    expect(p.fightTimer).toBe(0);
    expect(triggerCache(p)).toBe(true);
  });

  it("守卫数量与标记样式随等级和状态合理变化", () => {
    expect(cacheGuardCount(1)).toBe(8);
    expect(cacheGuardCount(20)).toBe(13);
    expect(cacheGuardCount(200)).toBe(16);

    const p = landmarkProgressOf(createLandmarkStore(), "style");
    const fresh = landmarkMarkerStyle(undefined, "shrine");
    expect(fresh.radar.length).toBeGreaterThan(0);
    expect(fresh.color).toBe(landmarkMarkerStyle(p, "shrine").color);
    expect(fresh.alpha).toBeGreaterThan(0.5);
  });

  it("祭坛只能点亮一次，点亮前后标记样式明显不同", () => {
    expect(ALTAR_TRIGGER_RADIUS).toBeGreaterThan(2.5);
    const p = landmarkProgressOf(createLandmarkStore(), "altar-1");
    expect(p.altarLit).toBe(false);
    const unlit = landmarkMarkerStyle(p, "altar");
    expect(triggerAltar(p)).toBe(true);
    expect(p.altarLit).toBe(true);
    expect(triggerAltar(p)).toBe(false);
    const lit = landmarkMarkerStyle(p, "altar");
    expect(lit.radar).not.toBe(unlit.radar);
    expect(lit.alpha).toBeGreaterThan(unlit.alpha);
  });
});
