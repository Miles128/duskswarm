/**
 * 掉落与拾取磁吸规则（纯逻辑，不依赖 Phaser）。
 */
import { BALANCE } from "./balance";
/** 基础拾取半径（格）：配合 2–5 格身位风筝走位拾取经验金币 */
export const BASE_PICKUP_RADIUS = BALANCE.loot.basePickupRadius;

/** 金币落地超过该秒数后自动飞向玩家，避免满地经验捡不到 */
export const COIN_AUTO_MAGNET_AGE = BALANCE.loot.coinAutoMagnetAge;

/** 磁吸宝珠面值（额外金币/经验奖励） */
export const MAGNET_ORB_VALUE = BALANCE.loot.magnetOrbValue;
/** 磁吸宝珠掉落概率（原各来源 100% 必掉，砍到现有概率的 10%） */
export const MAGNET_ORB_DROP_CHANCE = BALANCE.loot.magnetOrbDropChance;
/** 每升一级，磁吸宝珠掉率变为上一级倍率的比例（每级 ×0.9，等级 1 为满额） */
export const MAGNET_ORB_LEVEL_DECAY_MUL = BALANCE.loot.magnetOrbLevelDecayMul;
/** 按角色等级计算磁吸宝珠实际掉落概率：每级乘 DECAY_MUL（无保底） */
export function magnetOrbDropChanceAtLevel(
  baseChance: number,
  level: number,
): number {
  const lv = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
  return baseChance * Math.pow(MAGNET_ORB_LEVEL_DECAY_MUL, lv - 1);
}

/** 判定一次磁吸宝珠掉落（消费 1 次随机数；缺省等级按 1 级计算） */
export function rollMagnetOrbDrop(
  nextRandom: () => number,
  level = 1,
): boolean {
  return (
    nextRandom() < magnetOrbDropChanceAtLevel(MAGNET_ORB_DROP_CHANCE, level)
  );
}

/** 治疗宝珠拾取回复的最大生命比例 */
export const HEAL_ORB_HEAL_PCT = BALANCE.loot.healOrbHealPct;
/** 普通小怪击杀掉落治疗宝珠概率 */
export const HEAL_ORB_SMALL_DROP_CHANCE = BALANCE.loot.healOrbSmallDropChance;
/** 大型普通怪（蛮兵 / 冲锋怪）击杀掉落治疗宝珠概率 */
export const HEAL_ORB_LARGE_DROP_CHANCE = BALANCE.loot.healOrbLargeDropChance;
/** 精英击杀额外掉落治疗宝珠概率 */
export const HEAL_ORB_ELITE_DROP_CHANCE = BALANCE.loot.healOrbEliteDropChance;
/** 每升一级，治疗宝珠掉率变为上一级倍率的比例（每级 ×0.9） */
export const HEAL_ORB_LEVEL_DECAY_MUL = BALANCE.loot.healOrbLevelDecayMul;

/** 按角色等级计算治疗宝珠实际掉落概率：每级乘 DECAY_MUL（等级 1 为满额） */
export function healOrbDropChanceAtLevel(
  baseChance: number,
  level: number,
): number {
  const lv = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
  return baseChance * Math.pow(HEAL_ORB_LEVEL_DECAY_MUL, lv - 1);
}

export interface HealOrbDropContext {
  large: boolean;
  elite: boolean;
  treasure: boolean;
  miniBoss: boolean;
  /** 角色当前等级（缺省按 1 级计算） */
  level?: number;
}

/**
 * 结算一次击杀掉落的治疗宝珠数量：
 * - 巨型精英固定掉 1 颗、宝箱斥候固定掉 1 颗（不受等级衰减、不消耗随机数）
 * - 精英 30%、大型怪 5%、普通小怪 0.4% 基础概率掉 1 颗，实际概率每升 1 级 ×0.9
 *   （各消耗 1 次随机数）
 */
export function rollHealOrbDrops(
  ctx: HealOrbDropContext,
  nextRandom: () => number,
): number {
  if (ctx.miniBoss) return 1;
  if (ctx.treasure) return 1;
  const baseChance = ctx.elite
    ? HEAL_ORB_ELITE_DROP_CHANCE
    : ctx.large
      ? HEAL_ORB_LARGE_DROP_CHANCE
      : HEAL_ORB_SMALL_DROP_CHANCE;
  const chance = healOrbDropChanceAtLevel(baseChance, ctx.level ?? 1);
  return nextRandom() < chance ? 1 : 0;
}

export interface SpecialOrbSlotLike {
  active: boolean;
  orb: boolean;
  healOrb: boolean;
  frenzyOrb?: boolean;
  stormOrb?: boolean;
}

/**
 * 申请特殊宝珠（磁吸 / 治疗）槽位：优先空闲槽，满池时只回收普通金币槽，
 * 不覆盖仍在场上的其它宝珠；没有可回收入口时返回 null。
 */
export function acquireSpecialOrbSlot<T extends SpecialOrbSlotLike>(
  pool: readonly T[],
): T | null {
  for (const slot of pool) {
    if (!slot.active) return slot;
  }
  for (const slot of pool) {
    if (!slot.orb && !slot.healOrb && !slot.frenzyOrb && !slot.stormOrb)
      return slot;
  }
  return null;
}

export interface MagnetCoinLike {
  active: boolean;
  magnet: boolean;
}

/** 判断金币本帧是否应进入磁吸追踪状态 */
export function shouldAttractCoin(
  coin: { magnet: boolean; age: number },
  distance: number,
  pickupRadius: number,
): boolean {
  return (
    coin.magnet || distance < pickupRadius || coin.age >= COIN_AUTO_MAGNET_AGE
  );
}

/** 把场上所有活跃金币置为磁吸追踪状态（磁吸宝珠效果），返回受影响金币数 */
export function magnetizeAllCoins(coins: readonly MagnetCoinLike[]): number {
  let count = 0;
  for (const c of coins) {
    if (!c.active) continue;
    c.magnet = true;
    count += 1;
  }
  return count;
}

/* ----------------------------- 新宝珠与宝箱掉落 ----------------------------- */

/** 狂热宝珠持续秒数 */
export const FRENZY_ORB_DURATION = BALANCE.loot.frenzyOrbDuration;
/** 狂热期间移速倍率、攻速倍率与冷却恢复速度倍率 */
export const FRENZY_MOVE_MUL = BALANCE.loot.frenzyMoveMul;
export const FRENZY_ATTACK_SPEED_MUL = BALANCE.loot.frenzyAttackSpeedMul;
export const FRENZY_COOLDOWN_MUL = BALANCE.loot.frenzyCooldownMul;

/** 雷暴宝珠伤害半径（格） */
export const STORM_ORB_RADIUS = BALANCE.loot.stormOrbRadius;

export function frenzyMoveMul(frenzyTimer: number): number {
  return frenzyTimer > 0 ? FRENZY_MOVE_MUL : 1;
}

export function frenzyAttackSpeedMul(frenzyTimer: number): number {
  return frenzyTimer > 0 ? FRENZY_ATTACK_SPEED_MUL : 1;
}

export function frenzyCooldownRecoveryMul(frenzyTimer: number): number {
  return frenzyTimer > 0 ? FRENZY_COOLDOWN_MUL : 1;
}

/** 雷暴宝珠基础落雷伤害（随角色等级成长，场景再乘伤害修饰器） */
export function stormOrbBaseDamage(level: number): number {
  return (
    BALANCE.loot.stormOrbDamageBase +
    Math.max(1, level) * BALANCE.loot.stormOrbDamagePerLevel
  );
}

export type BonusOrbKind = "frenzy" | "storm";

export interface BonusOrbDropContext {
  elite: boolean;
  miniBoss: boolean;
  boss: boolean;
}

/**
 * 额外功能宝珠掉落：Boss 与大 Boss 由宝箱与专属掉落覆盖（返回 null 不耗随机数）；
 * 巨型精英必掉 1 颗雷暴宝珠（不耗随机数）；普通精英 14% 狂热 / 14% 雷暴（消费 1 次随机数）。
 */
export function rollBonusOrbDrop(
  ctx: BonusOrbDropContext,
  nextRandom: () => number,
): BonusOrbKind | null {
  if (ctx.boss) return null;
  if (ctx.miniBoss) return "storm";
  if (!ctx.elite) return null;
  const r = nextRandom();
  if (r < BALANCE.loot.bonusOrbFrenzyChance) return "frenzy";
  if (r < BALANCE.loot.bonusOrbStormCumulativeChance) return "storm";
  return null;
}

export type ChestDropKind = "silver" | "gold";

export interface ChestDropContext {
  elite: boolean;
  miniBoss: boolean;
  boss: boolean;
}

/** 普通精英击杀掉落白银宝箱概率 */
export const CHEST_ELITE_DROP_CHANCE = BALANCE.loot.chestEliteDropChance;

/** 宝箱掉落：Boss 必掉黄金宝箱，巨型精英 100% 掉白银宝箱；精英 25% 掉白银宝箱（消费 1 次随机数）；普通怪不掉 */
export function rollChestDrop(
  ctx: ChestDropContext,
  nextRandom: () => number,
): ChestDropKind | null {
  if (ctx.boss) return "gold";
  if (ctx.miniBoss) return "silver";
  if (!ctx.elite) return null;
  return nextRandom() < CHEST_ELITE_DROP_CHANCE ? "silver" : null;
}
