/**
 * 机制型卡牌的纯数值与索敌规则：尸爆、弹射、连锁闪电。
 * 不依赖 Phaser，参数集中在常量与修饰器中便于测试。
 */
import { BALANCE } from "./balance";
/** 尸爆：爆炸基础伤害、半径与连锁最大递归层数 */
export const CORPSE_EXPLOSION_DAMAGE_BASE =
  BALANCE.mechanics.corpseExplosionDamageBase;
export const CORPSE_EXPLOSION_RADIUS = BALANCE.mechanics.corpseExplosionRadius;
export const MAX_CORPSE_CHAIN_DEPTH = BALANCE.mechanics.maxCorpseChainDepth;

/** 弹射：最大索敌距离、每跳伤害倍率与重新索敌寿命 */
export const BOUNCE_RANGE = BALANCE.mechanics.bounceRange;
export const BOUNCE_DAMAGE_MUL = BALANCE.mechanics.bounceDamageMul;
export const BOUNCE_LIFE = BALANCE.mechanics.bounceLife;

/** 连锁闪电：最大弹跳目标数、单跳索敌距离、基础伤害与每跳衰减 */
export const CHAIN_LIGHTNING_MAX_TARGETS =
  BALANCE.mechanics.chainLightningMaxTargets;
export const CHAIN_LIGHTNING_RANGE = BALANCE.mechanics.chainLightningRange;
export const CHAIN_LIGHTNING_BASE_DAMAGE =
  BALANCE.mechanics.chainLightningBaseDamage;
export const CHAIN_LIGHTNING_FALLOFF = BALANCE.mechanics.chainLightningFalloff;
/** 闪电弧视觉保留时长（秒） */
export const CHAIN_BOLT_VISUAL_LIFE = BALANCE.mechanics.chainBoltVisualLife;

export interface MechanicTarget {
  active: boolean;
  x: number;
  y: number;
}

/**
 * 寻找离 (x, y) 最近、距离不超过 maxRange、且不在 excludeIds 中的活跃目标。
 * 弹射与连锁闪电每一跳共用此函数。
 */
export function findNearestUnvisitedTarget<T extends MechanicTarget>(
  x: number,
  y: number,
  maxRange: number,
  targets: readonly T[],
  excludeIds: readonly number[],
  idOf: (target: T) => number,
): T | null {
  let best: T | null = null;
  let bestSq = maxRange * maxRange;
  for (const t of targets) {
    if (!t.active) continue;
    const id = idOf(t);
    if (excludeIds.includes(id)) continue;
    const dx = t.x - x;
    const dy = t.y - y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestSq) {
      bestSq = dSq;
      best = t;
    }
  }
  return best;
}

/** 连锁闪电第 hopIndex 跳（0 起）的伤害 */
export function chainHopDamage(base: number, hopIndex: number): number {
  const hop = Math.max(0, hopIndex);
  return base * Math.pow(CHAIN_LIGHTNING_FALLOFF, hop);
}

/** 尸爆触发概率夹紧到 0..1 */
export function clampProcChance(chance: number): number {
  return Math.max(0, Math.min(1, chance));
}
