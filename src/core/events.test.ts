import { describe, expect, it } from "vitest";
import { Rng } from "./rng";
import {
  EVENT_DEFS,
  EVENT_INTERVAL,
  RING_SIEGE_GAP_HALF_ANGLE,
  TREASURE_IMP_LIFETIME,
  pickEliteDuo,
  pickEventKind,
  ringSiegeCount,
  ringSiegePoints,
  treasureImpCount,
} from "./events";

describe("周期短事件纯逻辑", () => {
  it("事件选择不连续重复同一事件，且定义完整", () => {
    const rng = new Rng(42);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const k = pickEventKind(rng, "ring-siege");
      expect(k).not.toBe("ring-siege");
      expect(EVENT_DEFS[k].title.length).toBeGreaterThan(0);
      seen.add(k);
    }
    expect(seen.size).toBe(2);
    expect(EVENT_INTERVAL).toBe(50);
  });

  it("环形合围留出指定角度的逃生缺口，其余点落在半径圆周上", () => {
    const pts = ringSiegePoints(24.5, 24.5, 8.5, 20, 0);
    expect(pts.length).toBeGreaterThan(0);
    expect(pts.length).toBeLessThan(20);
    for (const p of pts) {
      const dx = p.x - 24.5;
      const dy = p.y - 24.5;
      expect(Math.hypot(dx, dy)).toBeCloseTo(8.5);
      const ang = Math.atan2(dy, dx);
      const norm = ang < 0 ? ang + Math.PI * 2 : ang;
      const nearGap = Math.min(norm, Math.PI * 2 - norm);
      expect(nearGap).toBeGreaterThanOrEqual(RING_SIEGE_GAP_HALF_ANGLE - 1e-9);
    }
    expect(ringSiegeCount(0)).toBe(12);
    expect(ringSiegeCount(9999)).toBe(24);
  });

  it("宝箱斥候数量分档、存活时间合理；双人组词缀不同且互补", () => {
    expect(treasureImpCount(60)).toBe(1);
    expect(treasureImpCount(200)).toBe(2);
    expect(TREASURE_IMP_LIFETIME).toBeGreaterThan(5);
    const rng = new Rng(7);
    for (let i = 0; i < 30; i++) {
      const [a, b] = pickEliteDuo(rng);
      expect(a).not.toBe(b);
    }
  });
});
