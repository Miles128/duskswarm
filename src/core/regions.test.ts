import { describe, expect, it } from "vitest";
import { BALANCE } from "./balance";
import {
  REGION_DWELL_GRACE_SECONDS,
  REGION_DWELL_RAMP_SECONDS,
  REGION_DWELL_SATURATION_SECONDS,
  REGION_MIN_SPAWN_RATE_MUL,
  createRegionStore,
  dwellSpawnRateMul,
  markRegionVisited,
  regionCoordAt,
  regionKeyAt,
  regionKeyFromCell,
  regionSpawnRateMul,
  regionStatusAt,
  stepRegionDwell,
  stepRegionDwellByKey,
  visitedRegionCount,
} from "./regions";
import { createRun } from "./run";

const D = BALANCE.mapgen.districtSize;

describe("片区滞留与探访记忆", () => {
  it("片区坐标按片区尺寸换算并支持负坐标", () => {
    expect(regionCoordAt(D * 0.5 + 0.5, D * 0.5 + 0.5)).toEqual({
      x: 0,
      y: 0,
    });
    expect(regionCoordAt(-0.1, -0.1)).toEqual({ x: -1, y: -1 });
    expect(regionCoordAt(-D - 5, D * 2 + 3)).toEqual({ x: -2, y: 2 });
    expect(regionKeyAt(D + 1, -1)).toBe("1,-1");
  });

  it("缓存 key 版本与坐标版本等价，且忽略非有限 dt", () => {
    const a = createRegionStore();
    const b = createRegionStore();
    stepRegionDwell(a, 10, 10, 5);
    stepRegionDwellByKey(b, regionKeyFromCell(0, 0), 5);
    stepRegionDwellByKey(b, regionKeyFromCell(0, 0), Number.NaN);
    expect(b[regionKeyFromCell(0, 0)]?.dwell).toBeCloseTo(5, 8);
    expect(b["0,0"]?.dwell).toBeCloseTo(a["0,0"]?.dwell ?? 0, 8);
  });

  it("滞留宽限期内不减速，之后线性降到下限", () => {
    expect(dwellSpawnRateMul(0)).toBe(1);
    expect(dwellSpawnRateMul(REGION_DWELL_GRACE_SECONDS)).toBe(1);
    const mid = dwellSpawnRateMul(
      REGION_DWELL_GRACE_SECONDS + REGION_DWELL_RAMP_SECONDS * 0.5,
    );
    expect(mid).toBeCloseTo(1 - (1 - REGION_MIN_SPAWN_RATE_MUL) * 0.5);
    expect(
      dwellSpawnRateMul(REGION_DWELL_GRACE_SECONDS + REGION_DWELL_RAMP_SECONDS),
    ).toBeCloseTo(REGION_MIN_SPAWN_RATE_MUL);
    expect(dwellSpawnRateMul(99999)).toBeCloseTo(REGION_MIN_SPAWN_RATE_MUL);
    expect(REGION_MIN_SPAWN_RATE_MUL).toBeCloseTo(0.2);
  });

  it("滞留按片区分别累计，离开后回来继续累计", () => {
    const store = createRegionStore();
    stepRegionDwell(store, 1, 1, 15);
    expect(regionSpawnRateMul(store, 1, 1)).toBe(1);
    // 去另一个片区不计入原片区
    stepRegionDwell(store, D + 1, 1, 10);
    expect(store[regionKeyAt(1, 1)]?.dwell).toBeCloseTo(15);
    expect(store[regionKeyAt(D + 1, 1)]?.dwell).toBeCloseTo(10);
    // 回到原片区继续累计并进入衰减
    stepRegionDwell(store, 2, 2, 10);
    expect(store[regionKeyAt(1, 1)]?.dwell).toBeCloseTo(25);
    expect(regionSpawnRateMul(store, 2, 2)).toBeLessThan(1);
    // 另一片区仍按自己的 10 秒滞留，不减速
    expect(regionSpawnRateMul(store, D + 1, 1)).toBe(1);
    // 非正 dt 不推进
    stepRegionDwell(store, 2, 2, 0);
    stepRegionDwell(store, 2, 2, -5);
    expect(store[regionKeyAt(1, 1)]?.dwell).toBeCloseTo(25);
  });

  it("地标事件登记已探访并重置该片区滞留", () => {
    const store = createRegionStore();
    stepRegionDwell(store, 10, 10, REGION_DWELL_GRACE_SECONDS + 30);
    expect(regionSpawnRateMul(store, 10, 10)).toBeLessThan(1);
    expect(markRegionVisited(store, 10, 10, "altar", 123)).toBe(true);
    expect(markRegionVisited(store, 10, 10, "shrine", 130)).toBe(false);
    const status = regionStatusAt(store, 10, 10);
    expect(status.state?.visited).toBe(true);
    expect(status.state?.visitedBy).toBe("shrine");
    expect(status.state?.visitedAt).toBe(130);
    expect(status.state?.dwell).toBe(0);
    expect(status.spawnRateMul).toBe(1);
    expect(visitedRegionCount(store)).toBe(1);
    // 另一个片区未被登记
    const other = regionStatusAt(store, D + 10, 10);
    expect(other.state).toBeNull();
    expect(other.spawnRateMul).toBe(1);
    // 未触底前重新累计到衰减区间；触底（20%）后锁定，事件不再恢复
    stepRegionDwell(store, 10, 10, REGION_DWELL_SATURATION_SECONDS);
    expect(store[regionKeyAt(10, 10)]?.locked).toBe(true);
    expect(regionSpawnRateMul(store, 10, 10)).toBeCloseTo(
      REGION_MIN_SPAWN_RATE_MUL,
    );
    expect(markRegionVisited(store, 10, 10, "ruin", 200)).toBe(false);
    expect(store[regionKeyAt(10, 10)]?.visitedBy).toBe("ruin");
    expect(regionSpawnRateMul(store, 10, 10)).toBeCloseTo(
      REGION_MIN_SPAWN_RATE_MUL,
    );
  });

  it("降到 20% 触底后离开再回来与继续停留都不会恢复", () => {
    const store = createRegionStore();
    stepRegionDwell(store, 10, 10, REGION_DWELL_SATURATION_SECONDS + 30);
    const state = store[regionKeyAt(10, 10)];
    expect(state?.locked).toBe(true);
    expect(state?.dwell).toBeCloseTo(REGION_DWELL_SATURATION_SECONDS);
    expect(regionSpawnRateMul(store, 10, 10)).toBeCloseTo(0.2);

    // 离开去其他片区再回来
    stepRegionDwell(store, D + 10, 10, 100);
    stepRegionDwell(store, 10, 10, 5);
    expect(regionSpawnRateMul(store, 10, 10)).toBeCloseTo(0.2);
    expect(store[regionKeyAt(10, 10)]?.dwell).toBeCloseTo(
      REGION_DWELL_SATURATION_SECONDS,
    );

    // 再次触发探访事件也不会恢复
    markRegionVisited(store, 10, 10, "shrine", 300);
    expect(regionSpawnRateMul(store, 10, 10)).toBeCloseTo(0.2);
  });

  it("每局 RunState 持有独立片区记忆表", () => {
    const a = createRun("warrior", 1);
    const b = createRun("warrior", 1);
    expect(a.regions).not.toBe(b.regions);
    expect(Object.keys(a.regions)).toHaveLength(0);
  });
});
