/**
 * 临时场地事件纯逻辑（喷火墙 / 地雷阵 / 空投补给）：
 * 几何、地雷状态机、落点选择与奖励掷骰，不依赖 Phaser 或 DOM。
 */
import { BALANCE } from "./balance";
import { rollMagnetOrbDrop } from "./loot";
import type { Rng } from "./rng";

const FLAME_WALL = BALANCE.fieldEvents.flameWall;
const MINE = BALANCE.fieldEvents.minefield;
const SUPPLY = BALANCE.fieldEvents.supplyDrop;
const METEOR = BALANCE.fieldEvents.meteorRain;
const BLIGHT = BALANCE.fieldEvents.blightPools;

export const FLAME_WALL_WARN_TIME = FLAME_WALL.warnTime;
export const FLAME_WALL_BURN_TIME = FLAME_WALL.burnTime;
export const FLAME_WALL_HALF_LENGTH = FLAME_WALL.halfLength;
export const FLAME_WALL_HALF_WIDTH = FLAME_WALL.halfWidth;
export const FLAME_WALL_TICK_INTERVAL = FLAME_WALL.tickInterval;
export const FLAME_WALL_MONSTER_DAMAGE = FLAME_WALL.monsterDamage;
export const FLAME_WALL_PLAYER_DAMAGE = FLAME_WALL.playerDamage;
export const FLAME_WALL_DOT_DPS = FLAME_WALL.dotDps;
export const FLAME_WALL_DOT_DURATION = FLAME_WALL.dotDuration;

export const MINE_SPAWN_INTERVAL = MINE.spawnInterval;
export const MINE_MAX_ACTIVE = MINE.maxMines;
export const MINE_ARM_DELAY = MINE.armDelay;
export const MINE_TRIGGER_RADIUS = MINE.triggerRadius;
export const MINE_BLAST_RADIUS = MINE.blastRadius;
export const MINE_LIFETIME = MINE.lifetime;
export const MINE_MONSTER_DAMAGE = MINE.monsterDamage;
export const MINE_PLAYER_DAMAGE = MINE.playerDamage;
export const MINE_SPAWN_MIN_DIST = MINE.spawnMinDist;
export const MINE_SPAWN_MAX_DIST = MINE.spawnMaxDist;
export const MINE_CHAIN_DEPTH = MINE.chainDepth;
export const MINE_CHAIN_DELAY = MINE.chainDelay;
export const MINE_KNOCKBACK = MINE.knockback;

export const SUPPLY_LAND_DELAY = SUPPLY.landDelay;
export const SUPPLY_LIFETIME = SUPPLY.lifetime;
export const SUPPLY_PICKUP_RADIUS = SUPPLY.pickupRadius;
export const SUPPLY_SPAWN_MIN_DIST = SUPPLY.spawnMinDist;
export const SUPPLY_SPAWN_MAX_DIST = SUPPLY.spawnMaxDist;

export const METEOR_WARN_TIME = METEOR.warnTime;
export const METEOR_SPAWN_INTERVAL = METEOR.spawnInterval;
export const METEOR_SPAWN_MIN_DIST = METEOR.spawnMinDist;
export const METEOR_SPAWN_MAX_DIST = METEOR.spawnMaxDist;
export const METEOR_RADIUS = METEOR.radius;
export const METEOR_MONSTER_DAMAGE = METEOR.monsterDamage;
export const METEOR_PLAYER_DAMAGE = METEOR.playerDamage;
export const METEOR_DOT_DPS = METEOR.dotDps;
export const METEOR_DOT_DURATION = METEOR.dotDuration;
export const METEOR_KNOCKBACK = METEOR.knockback;

export const BLIGHT_POOL_COUNT = BLIGHT.poolCount;
export const BLIGHT_POOL_LIFE = BLIGHT.poolLife;
export const BLIGHT_RADIUS = BLIGHT.radius;
export const BLIGHT_TICK_INTERVAL = BLIGHT.tickInterval;
export const BLIGHT_SPAWN_MIN_DIST = BLIGHT.spawnMinDist;
export const BLIGHT_SPAWN_MAX_DIST = BLIGHT.spawnMaxDist;
export const BLIGHT_MONSTER_DAMAGE = BLIGHT.monsterDamage;
export const BLIGHT_PLAYER_DAMAGE = BLIGHT.playerDamage;
export const BLIGHT_SLOW_PCT = BLIGHT.slowPct;
export const BLIGHT_SLOW_DURATION = BLIGHT.slowDuration;
export const BLIGHT_DOT_DPS = BLIGHT.dotDps;
export const BLIGHT_DOT_DURATION = BLIGHT.dotDuration;

export interface FlameWallLayout {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const FLAME_WALL_ANGLES = [
  0,
  Math.PI * 0.25,
  Math.PI * 0.5,
  Math.PI * 0.75,
] as const;

/**
 * 在玩家附近生成一条直线火墙：随机方向（0/45/90/135°）+ 法线偏移到玩家一侧，
 * 保证火墙不压在玩家脚下，1.4 秒预警内可侧移躲开。
 */
export function flameWallLayout(
  rng: Rng,
  cx: number,
  cy: number,
): FlameWallLayout {
  const angle =
    FLAME_WALL_ANGLES[rng.int(0, FLAME_WALL_ANGLES.length - 1)] ?? 0;
  const side = rng.next() < 0.5 ? -1 : 1;
  const offset = rng.range(FLAME_WALL.offsetMin, FLAME_WALL.offsetMax);
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const nx = -dirY;
  const ny = dirX;
  const centerX = cx + nx * offset * side;
  const centerY = cy + ny * offset * side;
  return {
    x1: centerX - dirX * FLAME_WALL_HALF_LENGTH,
    y1: centerY - dirY * FLAME_WALL_HALF_LENGTH,
    x2: centerX + dirX * FLAME_WALL_HALF_LENGTH,
    y2: centerY + dirY * FLAME_WALL_HALF_LENGTH,
  };
}

/** 点到线段的最近距离（格） */
export function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const qx = x1 + dx * t;
  const qy = y1 + dy * t;
  return Math.hypot(px - qx, py - qy);
}

/** 点是否位于火墙燃烧带内（考虑目标半径） */
export function insideFlameWall(
  px: number,
  py: number,
  wall: FlameWallLayout,
  extraRadius = 0,
): boolean {
  return (
    pointToSegmentDistance(px, py, wall.x1, wall.y1, wall.x2, wall.y2) <=
    FLAME_WALL_HALF_WIDTH + Math.max(0, extraRadius)
  );
}

export interface MineState {
  active: boolean;
  armTimer: number;
  life: number;
  armed: boolean;
  /** >= 0 表示已被连锁引爆计划，倒计时结束后爆炸 */
  chainTimer: number;
  /** 当前地雷由哪一层连锁触发（0 为主动/踩踏触发） */
  chainDepth: number;
}

export type MineStepResult = "idle" | "expired" | "chain";

export function resetMineState(mine: MineState): void {
  mine.active = true;
  mine.armTimer = MINE_ARM_DELAY;
  mine.life = MINE_LIFETIME;
  mine.armed = false;
  mine.chainTimer = -1;
  mine.chainDepth = 0;
}

/** 推进一颗地雷：武装延迟→生效→寿命耗尽；被连锁排队的雷到点返回 chain */
export function stepMineState(mine: MineState, dt: number): MineStepResult {
  if (!mine.active || dt <= 0) return "idle";
  if (mine.chainTimer >= 0) {
    mine.chainTimer -= dt;
    if (mine.chainTimer <= 0) {
      mine.chainTimer = -1;
      return "chain";
    }
    return "idle";
  }
  if (!mine.armed) {
    mine.armTimer -= dt;
    if (mine.armTimer <= 0) {
      mine.armTimer = 0;
      mine.armed = true;
    }
  }
  mine.life -= dt;
  if (mine.life <= 0) {
    mine.life = 0;
    mine.armed = false;
    return "expired";
  }
  return "idle";
}

/** 已武装且未被连锁排队的地雷是否可被目标靠近触发 */
export function mineCanTrigger(
  mine: MineState,
  distance: number,
  extraRadius = 0,
): boolean {
  return (
    mine.active &&
    mine.armed &&
    mine.chainTimer < 0 &&
    distance <= MINE_TRIGGER_RADIUS + Math.max(0, extraRadius)
  );
}

/** 本次爆炸是否还能向外扩散一层连锁 */
export function mineCanSpreadChain(depth: number): boolean {
  return depth < MINE_CHAIN_DEPTH;
}

/** 将相邻地雷排入下一层连锁（不改变其位置与寿命） */
export function scheduleMineChain(mine: MineState, depth: number): void {
  if (!mine.active || !mine.armed || mine.chainTimer >= 0) return;
  mine.chainDepth = depth;
  mine.chainTimer = MINE_CHAIN_DELAY;
}

export interface FieldSpot {
  x: number;
  y: number;
}

/** 在玩家周围环形随机找可放置的场地落点（每次尝试消耗 2 个随机数） */
export function pickSpotAround(
  rng: Rng,
  cx: number,
  cy: number,
  minDist: number,
  maxDist: number,
  isAllowed: (x: number, y: number) => boolean,
  attempts = 10,
): FieldSpot | null {
  const span = Math.max(0, maxDist - minDist);
  for (let i = 0; i < attempts; i++) {
    const ang = rng.range(0, Math.PI * 2);
    const dist = minDist + rng.range(0, span);
    const x = cx + Math.cos(ang) * dist;
    const y = cy + Math.sin(ang) * dist;
    if (isAllowed(x, y)) return { x, y };
  }
  return null;
}

/** 陨石雨落点状态机：预警 → 落地冲击 → 失效 */
export interface MeteorStrikeState {
  active: boolean;
  warnTimer: number;
  impacted: boolean;
}

export function resetMeteorStrike(strike: MeteorStrikeState): void {
  strike.active = true;
  strike.warnTimer = METEOR_WARN_TIME;
  strike.impacted = false;
}

export type MeteorStepResult = "idle" | "impact";

/** 推进一颗陨石预警；预警归零时返回 impact 并立即失效（由场景结算范围伤害） */
export function stepMeteorStrike(
  strike: MeteorStrikeState,
  dt: number,
): MeteorStepResult {
  if (!strike.active || strike.impacted || dt <= 0) return "idle";
  strike.warnTimer -= dt;
  if (strike.warnTimer > 0) return "idle";
  strike.warnTimer = 0;
  strike.impacted = true;
  strike.active = false;
  return "impact";
}

/** 腐蚀毒池状态机：持续存在并按 tick 结算范围伤害与减速 */
export interface BlightPoolState {
  active: boolean;
  life: number;
  tickTimer: number;
}

export function resetBlightPool(
  pool: BlightPoolState,
  life = BLIGHT_POOL_LIFE,
): void {
  pool.active = true;
  pool.life = Math.max(0, life);
  pool.tickTimer = BLIGHT_TICK_INTERVAL;
}

export type BlightStepResult = "idle" | "tick" | "expired";

export function stepBlightPool(
  pool: BlightPoolState,
  dt: number,
): BlightStepResult {
  if (!pool.active || dt <= 0) return "idle";
  pool.life -= dt;
  if (pool.life <= 0) {
    pool.life = 0;
    pool.active = false;
    return "expired";
  }
  pool.tickTimer -= dt;
  if (pool.tickTimer <= 0) {
    pool.tickTimer += BLIGHT_TICK_INTERVAL;
    if (pool.tickTimer <= 0) pool.tickTimer = BLIGHT_TICK_INTERVAL;
    return "tick";
  }
  return "idle";
}

/** 目标是否位于圆形毒池范围内（含目标半径） */
export function insideBlightPool(
  px: number,
  py: number,
  cx: number,
  cy: number,
  radius = BLIGHT_RADIUS,
  extraRadius = 0,
): boolean {
  return Math.hypot(px - cx, py - cy) <= radius + Math.max(0, extraRadius);
}

export interface SupplyReward {
  coinCount: number;
  coinValue: number;
  healOrbs: number;
  reroll: boolean;
  magnet: boolean;
}

/** 空投补给固定奖励：金币簇 + 治疗宝珠，附带概率重抽/磁吸宝珠（磁吸掉率随等级衰减） */
export function rollSupplyReward(rng: Rng, level = 1): SupplyReward {
  const reroll = rng.next() < SUPPLY.rerollChance;
  const magnet = rollMagnetOrbDrop(() => rng.next(), level);
  return {
    coinCount: SUPPLY.coinCount,
    coinValue: SUPPLY.coinValue,
    healOrbs: SUPPLY.healOrbs,
    reroll,
    magnet,
  };
}
