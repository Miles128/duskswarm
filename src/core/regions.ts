/**
 * 片区滞留与探访记忆（纯逻辑）。
 *
 * - 以 96×96 片区为单位记录玩家累计停留时间；同一片区待久后该片区刷怪速率逐渐下降。
 * - 点亮祭坛、触发灵泉或开启古遗迹等事件会登记片区“已探访”；未触底前重置滞留值，
 *   一旦刷怪速率降到下限（20%）即锁定，离开再回来或再次触发事件都不会恢复。
 * - 状态挂载在 RunState.regions，重开时随 createRun 重建；不依赖 Phaser 或 DOM。
 */
import { BALANCE } from "./balance";

export const REGION_DWELL_GRACE_SECONDS = BALANCE.regions.dwellGraceSeconds;
export const REGION_DWELL_RAMP_SECONDS = BALANCE.regions.dwellRampSeconds;
export const REGION_MIN_SPAWN_RATE_MUL = BALANCE.regions.minSpawnRateMul;
/** 累计停留达到该秒数时刷怪速率触底并永久锁定 */
export const REGION_DWELL_SATURATION_SECONDS =
  REGION_DWELL_GRACE_SECONDS + REGION_DWELL_RAMP_SECONDS;

export type RegionVisitEvent = "altar" | "shrine" | "ruin";

export interface RegionState {
  /** 玩家在该片区累计停留秒数（用于推导刷怪衰减，触底后封顶） */
  dwell: number;
  /** 是否已触底锁定：刷怪速率停在 20%，不会再恢复 */
  locked: boolean;
  /** 是否经地标事件登记为“已探访” */
  visited: boolean;
  /** 最近一次登记探访的事件类型 */
  visitedBy: RegionVisitEvent | null;
  /** 最近一次登记探访的局内时间（秒） */
  visitedAt: number;
}

export type RegionStore = Record<string, RegionState>;

export interface RegionCoord {
  x: number;
  y: number;
}

export function createRegionStore(): RegionStore {
  return {};
}

/** 世界坐标所属片区整数坐标（支持负坐标） */
export function regionCoordAt(x: number, y: number): RegionCoord {
  const size = BALANCE.mapgen.districtSize;
  return {
    x: Math.floor(x / size),
    y: Math.floor(y / size),
  };
}

export function regionKeyFromCell(dx: number, dy: number): string {
  return `${dx},${dy}`;
}

export function regionKeyAt(x: number, y: number): string {
  const size = BALANCE.mapgen.districtSize;
  return regionKeyFromCell(Math.floor(x / size), Math.floor(y / size));
}

export function regionStateOf(store: RegionStore, key: string): RegionState {
  let state = store[key];
  if (!state) {
    state = {
      dwell: 0,
      locked: false,
      visited: false,
      visitedBy: null,
      visitedAt: 0,
    };
    store[key] = state;
  }
  return state;
}

/** 由累计停留秒数推导当前片区刷怪速率倍率：宽限期内 1，之后线性降至下限 */
export function dwellSpawnRateMul(dwellSeconds: number): number {
  const t = Math.max(0, dwellSeconds);
  if (t <= REGION_DWELL_GRACE_SECONDS) return 1;
  const u = Math.min(
    1,
    (t - REGION_DWELL_GRACE_SECONDS) / REGION_DWELL_RAMP_SECONDS,
  );
  return 1 - (1 - REGION_MIN_SPAWN_RATE_MUL) * u;
}

/** 按已缓存的片区 key 推进停留计时（场景每帧热路径使用，避免重复构造坐标对象与 key 字符串） */
export function stepRegionDwellByKey(
  store: RegionStore,
  key: string,
  dt: number,
): RegionState {
  const state = regionStateOf(store, key);
  if (state.locked) {
    state.dwell = REGION_DWELL_SATURATION_SECONDS;
    return state;
  }
  if (Number.isFinite(dt) && dt > 0) state.dwell += dt;
  if (state.dwell >= REGION_DWELL_SATURATION_SECONDS) {
    state.dwell = REGION_DWELL_SATURATION_SECONDS;
    state.locked = true;
  }
  return state;
}

/** 推进玩家所在片区的停留计时，触底后封顶并锁定，返回该片区状态 */
export function stepRegionDwell(
  store: RegionStore,
  x: number,
  y: number,
  dt: number,
): RegionState {
  return stepRegionDwellByKey(store, regionKeyAt(x, y), dt);
}

/**
 * 地标事件登记片区探访；未触底时重置滞留值，已触底锁定后不再恢复刷怪速度。
 * 返回本次是否为首次登记探访。
 */
export function markRegionVisited(
  store: RegionStore,
  x: number,
  y: number,
  event: RegionVisitEvent,
  time: number,
): boolean {
  const state = regionStateOf(store, regionKeyAt(x, y));
  const first = !state.visited;
  state.visited = true;
  state.visitedBy = event;
  state.visitedAt = time;
  if (!state.locked) state.dwell = 0;
  return first;
}

export interface RegionStatus {
  key: string;
  coord: RegionCoord;
  state: RegionState | null;
  /** 当前片区刷怪速率倍率（未滞留为 1） */
  spawnRateMul: number;
}

/** 查询任意世界坐标的片区状态与当前刷怪倍率（无记录时不创建对象） */
export function regionStatusAt(
  store: RegionStore,
  x: number,
  y: number,
): RegionStatus {
  const coord = regionCoordAt(x, y);
  const key = `${coord.x},${coord.y}`;
  const state = store[key] ?? null;
  return {
    key,
    coord,
    state,
    spawnRateMul: dwellSpawnRateMul(state?.dwell ?? 0),
  };
}

/** 当前片区刷怪速率倍率（供刷怪间隔换算） */
export function regionSpawnRateMul(
  store: RegionStore,
  x: number,
  y: number,
): number {
  const coord = regionCoordAt(x, y);
  return dwellSpawnRateMul(store[`${coord.x},${coord.y}`]?.dwell ?? 0);
}

/** 已登记探访的片区数量 */
export function visitedRegionCount(store: RegionStore): number {
  let count = 0;
  for (const key of Object.keys(store)) {
    if (store[key]?.visited) count++;
  }
  return count;
}
