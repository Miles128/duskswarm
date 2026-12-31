/**
 * 刷怪节奏与怪物构成（纯函数，时间单位为秒）。
 * 随着时间推移：间隔缩短、每批数量增加、血量与伤害提升、重型怪占比上升。
 */
import { BALANCE } from "./balance";
import type { EnemyKindId } from "./enemies";
import type { MapTheme } from "./terrain";
import type { Rng } from "./rng";

export const HP_GROWTH_LINEAR = BALANCE.spawn.hpGrowthLinear;
export const HP_GROWTH_QUADRATIC = BALANCE.spawn.hpGrowthQuadratic;
/** 刷怪速率曲线倍率（仅参与推导每秒刷怪速率，不影响固定 tick 间隔） */
export const SPAWN_RATE_MUL = BALANCE.spawn.spawnRateMul;
/** 大关 Boss 存活期间普通刷怪速率倍率 */
export const BOSS_ALIVE_SPAWN_RATE_MUL = BALANCE.spawn.bossAliveSpawnRateMul;

/** Boss 存活时普通刷怪速率额外倍率（不存活为 1） */
export function bossAliveSpawnRateMul(bossAlive: boolean): number {
  return bossAlive ? BOSS_ALIVE_SPAWN_RATE_MUL : 1;
}
/** 固定刷怪检查间隔（秒）：永远不变，与刷怪速率无关 */
export const SPAWN_TICK_INTERVAL = BALANCE.spawn.spawnTickInterval;
/** 开局预填的刷怪累加量，保证首次 tick 立即刷怪 */
export const SPAWN_INITIAL_BUDGET = BALANCE.spawn.spawnInitialBudget;
export const SPAWN_INTERVAL_START = BALANCE.spawn.spawnIntervalStart;
export const SPAWN_INTERVAL_MIN = BALANCE.spawn.spawnIntervalMin;

export interface SpawnTuning {
  /** 固定刷怪检查间隔（秒），恒为 SPAWN_TICK_INTERVAL */
  interval: number;
  /** 每秒期望刷怪数（不含片区与 Boss 倍率） */
  rate: number;
  hpMul: number;
  dmgMul: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** 敌人伤害的统一时间倍率：小怪 / 精英 / 巨型精英 / Boss 共用同一条成长曲线 */
export function enemyDamageScale(time: number): number {
  return 1 + Math.max(0, time) * BALANCE.spawn.dmgGrowthLinear;
}

/** 基准每秒刷怪速率（由旧版批量 / 间隔曲线换算，时间上单调不减） */
export function spawnRatePerSecond(time: number): number {
  const t = Math.max(0, time);
  const pacingInterval = clamp(
    SPAWN_INTERVAL_START -
      t * BALANCE.spawn.intervalDecayRaw * (1 / SPAWN_RATE_MUL),
    SPAWN_INTERVAL_MIN,
    SPAWN_INTERVAL_START,
  );
  const batch = Math.min(
    BALANCE.spawn.batchMax,
    BALANCE.spawn.batchBase + Math.floor(t / BALANCE.spawn.batchStepSeconds),
  );
  return batch / pacingInterval;
}

export function spawnTuning(time: number): SpawnTuning {
  const t = Math.max(0, time);
  const rate = spawnRatePerSecond(t);
  const hpMul =
    1 + t * HP_GROWTH_LINEAR + Math.pow(t / 60, 2) * HP_GROWTH_QUADRATIC;
  const dmgMul = enemyDamageScale(t);
  return { interval: SPAWN_TICK_INTERVAL, rate, hpMul, dmgMul };
}

export interface SpawnTickResult {
  count: number;
  accumulator: number;
}

/**
 * 固定 tick 的刷怪累加器：每 tick 按 `ratePerSec × tickInterval` 累加期望生成数，
 * 取整得到本次生成数，小数余量留到后续 tick。速率只改生成数量，不改 tick 间隔。
 */
export function stepSpawnBudget(
  accumulator: number,
  ratePerSec: number,
  tickInterval: number = SPAWN_TICK_INTERVAL,
): SpawnTickResult {
  const total =
    Math.max(0, accumulator) +
    Math.max(0, ratePerSec) * Math.max(0, tickInterval);
  const count = Math.floor(total + 1e-9);
  return { count, accumulator: Math.max(0, total - count) };
}

export const FIRST_WAVE_ENEMY_IDS: readonly EnemyKindId[] = [
  "bulwark",
  "bomber",
  "weaver",
  "frostcaster",
  "medic",
  "necro",
  "nightwing",
  "hurler",
  "gargoyle",
  "butcher",
  "archer",
];

export interface NewEnemySpawnProfile {
  unlockTime: number;
  baseWeight: number;
  cap: number;
}

/** 扩充怪（第一批 6 种 + 第二批 4 种 + 弓弩手）的解锁时间、内部基础权重与同屏软上限 */
export const FIRST_WAVE_ENEMY_SPAWN: Readonly<
  Partial<Record<EnemyKindId, NewEnemySpawnProfile>>
> = {
  bulwark: { unlockTime: 25, baseWeight: 14, cap: 12 },
  bomber: { unlockTime: 30, baseWeight: 16, cap: 14 },
  weaver: { unlockTime: 35, baseWeight: 12, cap: 8 },
  frostcaster: { unlockTime: 50, baseWeight: 11, cap: 6 },
  medic: { unlockTime: 110, baseWeight: 5, cap: 3 },
  necro: { unlockTime: 125, baseWeight: 4, cap: 4 },
  nightwing: { unlockTime: 28, baseWeight: 14, cap: 14 },
  hurler: { unlockTime: 55, baseWeight: 10, cap: 6 },
  gargoyle: { unlockTime: 70, baseWeight: 7, cap: 5 },
  butcher: { unlockTime: 85, baseWeight: 8, cap: 6 },
  archer: { unlockTime: 45, baseWeight: 12, cap: 8 },
};

const FIRST_WAVE_THEME_MUL: Readonly<
  Record<MapTheme, Readonly<Partial<Record<EnemyKindId, number>>>>
> = {
  wilds: {
    bulwark: 0.8,
    bomber: 1.4,
    weaver: 1.5,
    frostcaster: 0.9,
    medic: 0.8,
    necro: 0.7,
    nightwing: 1.5,
    hurler: 1.3,
    gargoyle: 0.6,
    butcher: 0.9,
    archer: 1.5,
  },
  dungeon: {
    bulwark: 1.6,
    bomber: 1,
    weaver: 1,
    frostcaster: 0.8,
    medic: 1.5,
    necro: 1.6,
    nightwing: 1.2,
    hurler: 0.8,
    gargoyle: 1.7,
    butcher: 1.5,
    archer: 1.1,
  },
  forge: {
    bulwark: 0.9,
    bomber: 1.7,
    weaver: 1.1,
    frostcaster: 0.6,
    medic: 1,
    necro: 0.8,
    nightwing: 0.7,
    hurler: 1.5,
    gargoyle: 1.1,
    butcher: 1.3,
    archer: 0.9,
  },
  frost: {
    bulwark: 1.4,
    bomber: 0.6,
    weaver: 1.2,
    frostcaster: 1.7,
    medic: 1,
    necro: 1.2,
    nightwing: 1,
    hurler: 0.6,
    gargoyle: 1.4,
    butcher: 1,
    archer: 0.7,
  },
};

/** 新怪在总刷怪权重中的目标份额：20s 前 0，20–60s 爬到 0.22，60–150s 爬到 0.32 封顶 */
export function newEnemyShare(time: number): number {
  const t = Math.max(0, time);
  if (t < 20) return 0;
  if (t <= 60) return ((t - 20) / 40) * 0.22;
  return Math.min(0.32, 0.22 + ((t - 60) / 90) * 0.1);
}

export interface PickEnemyKindOptions {
  theme?: MapTheme;
  activeCounts?: Readonly<Partial<Record<EnemyKindId, number>>>;
}

const PICK_KIND_SLOTS: Array<[EnemyKindId, number]> = [
  ["slime", 0],
  ["runner", 0],
  ["brute", 0],
  ["spitter", 0],
  ["charger", 0],
  ["bulwark", 0],
  ["bomber", 0],
  ["weaver", 0],
  ["frostcaster", 0],
  ["medic", 0],
  ["necro", 0],
  ["nightwing", 0],
  ["hurler", 0],
  ["gargoyle", 0],
  ["butcher", 0],
  ["archer", 0],
];

/** 单次刷怪选种：保留旧 5 种内部比例，新怪按份额分配；每次只消费 1 次 rng */
export function pickEnemyKind(
  time: number,
  rng: Rng,
  opts?: PickEnemyKindOptions,
): EnemyKindId {
  const t = Math.max(0, time);
  const brute = t < 40 ? 0 : Math.min(20, 7 + (t - 40) * 0.05);
  const spitter = t < 20 ? 0 : Math.min(18, 6 + (t - 20) * 0.06);
  const charger = t < 35 ? 0 : Math.min(15, 5 + (t - 35) * 0.05);
  const runner = 30 + Math.min(12, t * 0.02);
  const slime = Math.max(28, 100 - brute - runner);
  const legacyWeights = [slime, runner, brute, spitter, charger];
  let legacyTotal = 0;
  for (const w of legacyWeights) legacyTotal += w;

  const share = newEnemyShare(t);
  let newRawTotal = 0;
  const newWeights: number[] = [];
  if (share > 0) {
    for (const kind of FIRST_WAVE_ENEMY_IDS) {
      const profile = FIRST_WAVE_ENEMY_SPAWN[kind];
      let w = 0;
      if (profile) {
        const ramp = Math.min(1, Math.max(0, (t - profile.unlockTime) / 40));
        const active = opts?.activeCounts?.[kind] ?? 0;
        const themeMul = opts?.theme
          ? (FIRST_WAVE_THEME_MUL[opts.theme][kind] ?? 1)
          : 1;
        if (ramp > 0 && active < profile.cap) {
          w = profile.baseWeight * ramp * themeMul;
        }
      }
      newWeights.push(w);
      newRawTotal += w;
    }
  }

  const useNew = share > 0 && newRawTotal > 0;
  const nLegacy = legacyWeights.length;
  for (let i = 0; i < nLegacy; i++) {
    const slot = PICK_KIND_SLOTS[i];
    if (slot) slot[1] = legacyWeights[i]! * (useNew ? 1 - share : 1);
  }
  let total = legacyTotal * (useNew ? 1 - share : 1);
  if (useNew) {
    for (let i = 0; i < FIRST_WAVE_ENEMY_IDS.length; i++) {
      const slot = PICK_KIND_SLOTS[nLegacy + i];
      const w = (newWeights[i]! / newRawTotal) * share * legacyTotal;
      if (slot) slot[1] = w;
      total += w;
    }
  }

  let r = rng.next() * total;
  for (let i = 0; i < PICK_KIND_SLOTS.length; i++) {
    const slot = PICK_KIND_SLOTS[i]!;
    if (slot[1] <= 0) continue;
    r -= slot[1];
    if (r < 0) return slot[0];
  }
  return "slime";
}

/* ------------------------------------------------------------------ */
/* 精英与词缀                                                           */
/* ------------------------------------------------------------------ */

export type EliteAffix = "swift" | "volatile" | "split";

export interface EliteAffixDef {
  id: EliteAffix;
  name: string;
  desc: string;
  color: string;
}

export const ELITE_AFFIXES: readonly EliteAffixDef[] = [
  { id: "swift", name: "迅捷", desc: "移动速度大幅提升", color: "#7be0ff" },
  {
    id: "volatile",
    name: "爆裂",
    desc: "死亡后短暂延迟原地爆炸",
    color: "#ff8a4a",
  },
  {
    id: "split",
    name: "分裂",
    desc: "死亡时分裂出 2 只小怪",
    color: "#b98cff",
  },
];

export function getEliteAffix(id: EliteAffix): EliteAffixDef {
  const def = ELITE_AFFIXES.find((a) => a.id === id);
  if (!def) throw new Error(`未知精英词缀：${id}`);
  return def;
}

export const ELITE_START_TIME = BALANCE.spawn.eliteStartTime;
export const ELITE_MAX_CHANCE = BALANCE.spawn.eliteMaxChance;
export const VOLATILE_FUSE_TIME = BALANCE.spawn.volatileFuseTime;
export const VOLATILE_RADIUS = BALANCE.spawn.volatileRadius;
export const VOLATILE_DAMAGE_MUL = BALANCE.spawn.volatileDamageMul;
export const SPLIT_CHILD_COUNT = BALANCE.spawn.splitChildCount;
export const SPLIT_CHILD_HP_PCT = BALANCE.spawn.splitChildHpPct;
export const SPLIT_CHILD_SCALE = BALANCE.spawn.splitChildScale;

export interface EliteRoll {
  affix: EliteAffix;
  hpMul: number;
  speedMul: number;
  damageMul: number;
  xpMul: number;
  radiusMul: number;
  scaleMul: number;
}

/** 单次刷怪出现精英的概率：45 秒前为 0，之后缓慢爬升并有上限 */
export function eliteChance(time: number): number {
  const t = Math.max(0, time);
  if (t < ELITE_START_TIME) return 0;
  return Math.min(
    ELITE_MAX_CHANCE,
    BALANCE.spawn.eliteBaseChance +
      (t - ELITE_START_TIME) * BALANCE.spawn.eliteChancePerSec,
  );
}

/** 指定词缀构造精英数值（普通掷骰与事件强制精英共用） */
export function makeEliteRoll(affix: EliteAffix): EliteRoll {
  const swift = affix === "swift";
  const p = BALANCE.spawn.eliteRollParams;
  return {
    affix,
    hpMul: p.hpMul,
    speedMul: swift ? p.speedMulSwift : p.speedMulNormal,
    damageMul: p.damageMul,
    xpMul: p.xpMul,
    radiusMul: p.radiusMul,
    scaleMul: p.scaleMul,
  };
}

/** 掷骰决定本次刷出的敌人是否精英；非精英返回 null（只消耗 1 次随机数） */
const NO_SPLIT_AFFIXES: readonly EliteAffixDef[] = ELITE_AFFIXES.filter(
  (a) => a.id !== "split",
);

/** 治疗/召唤类支援怪排除分裂词缀，避免子怪继承或放大支援压力 */
export function allowedEliteAffixes(
  kind?: EnemyKindId,
): readonly EliteAffixDef[] {
  if (kind === "medic" || kind === "necro") return NO_SPLIT_AFFIXES;
  return ELITE_AFFIXES;
}

export function rollElite(
  time: number,
  rng: Rng,
  kind?: EnemyKindId,
): EliteRoll | null {
  if (rng.next() >= eliteChance(time)) return null;
  const affix = rng.pick(allowedEliteAffixes(kind)).id;
  return makeEliteRoll(affix);
}

/* ------------------------------------------------------------------ */
/* 90 秒周期巨型精英（小 Boss 节点）                                     */
/* ------------------------------------------------------------------ */

export const MINI_BOSS_FIRST_TIME = BALANCE.spawn.miniBossFirstTime;
export const MINI_BOSS_INTERVAL = BALANCE.spawn.miniBossInterval;
export const MINI_BOSS_HP_MUL = BALANCE.spawn.miniBossHpMul;
export const MINI_BOSS_DAMAGE_MUL = BALANCE.spawn.miniBossDamageMul;
export const MINI_BOSS_RADIUS_MUL = BALANCE.spawn.miniBossRadiusMul;
export const MINI_BOSS_SCALE = BALANCE.spawn.miniBossScale;
export const MINI_BOSS_XP = BALANCE.spawn.miniBossXp;
export const MINI_BOSS_REROLL_REWARD = BALANCE.spawn.miniBossRerollReward;

const MINI_BOSS_AFFIX_CYCLE: readonly EliteAffix[] = [
  "volatile",
  "swift",
  "split",
];

/** 第 index 只（0 起）巨型精英的词缀轮换 */
export function miniBossAffixAt(index: number): EliteAffix {
  const i = Math.max(0, Math.floor(index)) % MINI_BOSS_AFFIX_CYCLE.length;
  return MINI_BOSS_AFFIX_CYCLE[i] ?? "volatile";
}
