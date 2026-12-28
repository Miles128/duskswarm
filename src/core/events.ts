/**
 * 周期短事件（事件波）与宝箱斥候的纯逻辑参数与几何（不依赖 Phaser）。
 */
import { BALANCE } from "./balance";
import type { EliteAffix } from "./spawn";
import type { Rng } from "./rng";

export type EventWaveKind = "ring-siege" | "treasure-rush" | "elite-duo";

export const EVENT_FIRST_TIME = BALANCE.events.eventFirstTime;
export const EVENT_INTERVAL = BALANCE.events.eventInterval;
export const RING_SIEGE_RADIUS = BALANCE.events.ringSiegeRadius;
/** 合围留出的逃生缺口半角（弧度），正负合计约 48° 缺口 */
export const RING_SIEGE_GAP_HALF_ANGLE = BALANCE.events.ringSiegeGapHalfAngle;
export const TREASURE_IMP_LIFETIME = BALANCE.events.treasureImpLifetime;
export const TREASURE_IMP_SPEED_MUL = BALANCE.events.treasureImpSpeedMul;
export const TREASURE_HP_MUL = BALANCE.events.treasureHpMul;
export const TREASURE_IMP_XP = BALANCE.events.treasureImpXp;

export interface EventWaveDef {
  kind: EventWaveKind;
  title: string;
  subtitle: string;
  color: string;
}

export const EVENT_DEFS: Record<EventWaveKind, EventWaveDef> = {
  "ring-siege": {
    kind: "ring-siege",
    title: "合围！",
    subtitle: "环形怪潮逼近，寻找缺口突围",
    color: "#ff8a4a",
  },
  "treasure-rush": {
    kind: "treasure-rush",
    title: "宝箱斥候出现！",
    subtitle: "金色斥候正在逃跑，14 秒内追上击破",
    color: "#ffd75e",
  },
  "elite-duo": {
    kind: "elite-duo",
    title: "精英双人组！",
    subtitle: "两种词缀的精英同时降临",
    color: "#d59aff",
  },
};

/** 随机挑选事件，尽量避免与上一次重复 */
export function pickEventKind(
  rng: Rng,
  exclude?: EventWaveKind | null,
): EventWaveKind {
  const all: readonly EventWaveKind[] = [
    "ring-siege",
    "treasure-rush",
    "elite-duo",
  ];
  const pool = exclude ? all.filter((k) => k !== exclude) : all;
  return rng.pick(pool);
}

export function ringSiegeCount(time: number): number {
  const t = Math.max(0, time);
  return Math.min(24, 12 + Math.floor(t / 30));
}

export function treasureImpCount(time: number): number {
  return time >= 180 ? 2 : 1;
}

function angularDistance(a: number, b: number): number {
  let d = Math.abs(a - b) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d;
}

/**
 * 生成环形合围点位：均匀分布于圆周上，但跳过缺口角附近的点，保证玩家总有逃生方向。
 */
export function ringSiegePoints(
  cx: number,
  cy: number,
  radius: number,
  count: number,
  gapAngle: number,
  gapHalfAngle = RING_SIEGE_GAP_HALF_ANGLE,
): Array<{ x: number; y: number }> {
  const n = Math.max(1, Math.floor(count));
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2;
    if (angularDistance(ang, gapAngle) < gapHalfAngle) continue;
    points.push({
      x: cx + Math.cos(ang) * radius,
      y: cy + Math.sin(ang) * radius,
    });
  }
  return points;
}

const DUO_PAIRS: ReadonlyArray<readonly [EliteAffix, EliteAffix]> = [
  ["swift", "volatile"],
  ["volatile", "split"],
  ["split", "swift"],
];

/** 精英双人组的互补词缀组合（迅捷+爆裂 / 爆裂+分裂 / 分裂+迅捷） */
export function pickEliteDuo(rng: Rng): readonly [EliteAffix, EliteAffix] {
  return rng.pick(DUO_PAIRS);
}
