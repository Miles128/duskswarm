/** 对象池分配与满载回收策略（纯逻辑，不依赖 Phaser）。 */

export interface PoolSlot {
  active: boolean;
}

/**
 * 申请一个可复用槽位：优先空闲槽；满载时回收「剩余时间最短」的活跃槽。
 * 返回 recycled 标记供调用方区分；池为空时返回 null。
 */
export function acquireRecyclableSlot<T extends PoolSlot>(
  pool: readonly T[],
  remainingOf: (slot: T) => number,
): { slot: T; recycled: boolean } | null {
  for (const slot of pool) {
    if (!slot.active) return { slot, recycled: false };
  }
  let best: T | null = null;
  let bestRemaining = Number.POSITIVE_INFINITY;
  for (const slot of pool) {
    const remaining = remainingOf(slot);
    if (remaining < bestRemaining) {
      bestRemaining = remaining;
      best = slot;
    }
  }
  return best ? { slot: best, recycled: true } : null;
}

export interface CoinLike extends PoolSlot {
  x: number;
  y: number;
  value: number;
}

/**
 * 申请金币槽位：有空槽则新建；满池时合并到离掉落点最近且通过 canMergeInto 过滤的活跃金币，
 * 保证经验/金币总额不因池上限而丢失（场景传入过滤避免污染特殊宝珠）。
 */
export function acquireCoinSlot<T extends CoinLike>(
  pool: readonly T[],
  x: number,
  y: number,
  canMergeInto?: (slot: T) => boolean,
): { slot: T; merged: boolean } | null {
  for (const slot of pool) {
    if (!slot.active) return { slot, merged: false };
  }
  let best: T | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (const slot of pool) {
    if (canMergeInto && !canMergeInto(slot)) continue;
    const dx = slot.x - x;
    const dy = slot.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestDistSq) {
      bestDistSq = d;
      best = slot;
    }
  }
  return best ? { slot: best, merged: true } : null;
}
