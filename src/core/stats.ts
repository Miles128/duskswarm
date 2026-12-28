/**
 * 单局伤害统计、峰值 DPS 与伤害占比（纯逻辑）。
 * 使用固定长度秒桶环形数组，跨帧结算不新建数组或对象。
 */
import { BALANCE } from "./balance";
export const DPS_WINDOW_SECONDS = BALANCE.stats.dpsWindowSeconds;

export interface RunDamageStats {
  bySource: Record<string, number>;
  /** 每秒伤害环形桶，长度 DPS_WINDOW_SECONDS */
  buckets: Float64Array;
  /** 上次写入的秒序号（Math.floor(time)），未写入过为 -1 */
  bucketSec: number;
  /** 当前滑动窗口的每秒伤害 */
  windowDps: number;
  peakDps: number;
  totalDamage: number;
}

export function createDamageStats(): RunDamageStats {
  return {
    bySource: {},
    buckets: new Float64Array(DPS_WINDOW_SECONDS),
    bucketSec: -1,
    windowDps: 0,
    peakDps: 0,
    totalDamage: 0,
  };
}

export function recordDamage(
  stats: RunDamageStats,
  source: string,
  amount: number,
  time: number,
): void {
  if (!(amount > 0) || !Number.isFinite(amount)) return;
  const sec = Math.max(0, Math.floor(time));
  if (stats.bucketSec < 0) {
    stats.buckets.fill(0);
    stats.bucketSec = sec;
  } else if (sec > stats.bucketSec) {
    const gap = sec - stats.bucketSec;
    if (gap >= DPS_WINDOW_SECONDS) {
      stats.buckets.fill(0);
    } else {
      for (let i = 1; i <= gap; i++) {
        stats.buckets[(stats.bucketSec + i) % DPS_WINDOW_SECONDS] = 0;
      }
    }
    stats.bucketSec = sec;
  }
  stats.buckets[sec % DPS_WINDOW_SECONDS] += amount;
  stats.bySource[source] = (stats.bySource[source] ?? 0) + amount;
  stats.totalDamage += amount;

  // 当前秒向前回溯最多 DPS_WINDOW_SECONDS 个完整秒桶，按实际经历秒数求均值
  let windowSum = 0;
  let span = 0;
  for (let offset = 0; offset < DPS_WINDOW_SECONDS; offset++) {
    const s = sec - offset;
    if (s < 0) break;
    windowSum += stats.buckets[s % DPS_WINDOW_SECONDS];
    span += 1;
    if (s <= 0) break;
  }
  const spanSec = Math.max(1, span);
  const dps = windowSum / spanSec;
  stats.windowDps = dps;
  if (dps > stats.peakDps) stats.peakDps = dps;
}

export interface DamageBreakdownItem {
  source: string;
  label: string;
  damage: number;
  pct: number;
}

export function damageBreakdown(
  stats: RunDamageStats,
  labelOf: (source: string) => string,
  limit = 6,
): DamageBreakdownItem[] {
  const entries = Object.entries(stats.bySource)
    .filter(([, dmg]) => dmg > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, Math.max(0, Math.floor(limit)));
  const total = stats.totalDamage;
  return entries.map(([source, damage]) => ({
    source,
    label: labelOf(source),
    damage,
    pct: total > 0 ? (damage / total) * 100 : 0,
  }));
}
