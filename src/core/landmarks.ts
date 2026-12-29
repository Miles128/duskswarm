/**
 * 地标玩法纯逻辑：灵泉石环（有限池持续回血）与古遗迹藏宝点（守卫战 + 一次性宝藏奖励）。
 * 状态存于 RunState.landmarks，重开 createRun 重建；不依赖 Phaser 或 DOM。
 */
import { BALANCE } from "./balance";
export const SPRING_RADIUS = BALANCE.landmarks.springRadius;
/** 单处灵泉可回复的最大生命总比例（0.6 = 60%） */
export const SPRING_MAX_HEAL_PCT = BALANCE.landmarks.springMaxHealPct;
/** 灵泉每秒回复最大生命比例（6%/秒，约 10 秒吸干） */
export const SPRING_HEAL_PER_SEC_PCT = BALANCE.landmarks.springHealPerSecPct;

export const CACHE_TRIGGER_RADIUS = BALANCE.landmarks.cacheTriggerRadius;
/** 守卫战超时兜底秒数（防拉怪脱离导致永远无法领奖） */
export const CACHE_MAX_FIGHT_TIME = BALANCE.landmarks.cacheMaxFightTime;
export const CACHE_REROLL_REWARD = BALANCE.landmarks.cacheRerollReward;
export const CACHE_COIN_COUNT = BALANCE.landmarks.cacheCoinCount;
export const CACHE_COIN_VALUE = BALANCE.landmarks.cacheCoinValue;
export const ALTAR_TRIGGER_RADIUS = BALANCE.landmarks.altarTriggerRadius;

export type LandmarkKind = "ruin" | "shrine" | "altar";

export interface LandmarkProgress {
  /** 灵泉剩余可回复生命比例（占最大生命，0 表示枯竭） */
  springLeftPct: number;
  /** 藏宝点守卫战阶段（仅 ruin 使用） */
  cacheStatus: "dormant" | "fighting" | "done";
  /** 守卫战已进行秒数 */
  fightTimer: number;
  /** 祭坛是否已点亮（仅 altar 使用） */
  altarLit: boolean;
}

export type LandmarkStore = Record<string, LandmarkProgress>;

export function createLandmarkStore(): LandmarkStore {
  return {};
}

export function defaultLandmarkProgress(): LandmarkProgress {
  return {
    springLeftPct: SPRING_MAX_HEAL_PCT,
    cacheStatus: "dormant",
    fightTimer: 0,
    altarLit: false,
  };
}

export function landmarkProgressOf(
  store: LandmarkStore,
  id: string,
): LandmarkProgress {
  let p = store[id];
  if (!p) {
    p = defaultLandmarkProgress();
    store[id] = p;
  }
  return p;
}

/**
 * 灵泉每帧步进，返回本次应回复的最大生命比例。
 * missingHpFrac 为玩家当前生命缺口比例（0..1），满血时不消耗灵泉储量。
 */
export function stepSpring(
  prog: LandmarkProgress,
  inside: boolean,
  dt: number,
  missingHpFrac: number,
): number {
  if (!inside || dt <= 0 || prog.springLeftPct <= 0 || missingHpFrac <= 0) {
    return 0;
  }
  const want = Math.min(SPRING_HEAL_PER_SEC_PCT * dt, missingHpFrac);
  const actual = Math.min(want, prog.springLeftPct);
  prog.springLeftPct = Math.max(0, prog.springLeftPct - actual);
  return actual;
}

/** 首次触发藏宝点守卫战；已在战斗或已完成时返回 false */
export function triggerCache(prog: LandmarkProgress): boolean {
  if (prog.cacheStatus !== "dormant") return false;
  prog.cacheStatus = "fighting";
  prog.fightTimer = 0;
  return true;
}

/** 敌人池槽位不足导致守卫未放出时回退到待触发 */
export function abortCacheSpawn(prog: LandmarkProgress): void {
  prog.cacheStatus = "dormant";
  prog.fightTimer = 0;
}

/** 推进守卫战；守卫清空或超时进入 done 并返回 true（仅一次） */
export function stepCacheFight(
  prog: LandmarkProgress,
  aliveGuards: number,
  dt: number,
): boolean {
  if (prog.cacheStatus !== "fighting") return false;
  prog.fightTimer += Math.max(0, dt);
  if (aliveGuards <= 0 || prog.fightTimer >= CACHE_MAX_FIGHT_TIME) {
    prog.cacheStatus = "done";
    return true;
  }
  return false;
}

/** 藏宝点守卫数量：基础 8 只，随等级增加至上限 16 */
export function cacheGuardCount(runLevel: number): number {
  return Math.min(16, 8 + Math.floor(Math.max(1, runLevel) / 4));
}

/** 点亮祭坛（仅首次成功）；点亮后可获得宝箱并登记片区探访 */
export function triggerAltar(prog: LandmarkProgress): boolean {
  if (prog.altarLit) return false;
  prog.altarLit = true;
  return true;
}

export interface LandmarkMarkerStyle {
  /** 地面光环 Phaser 色值 */
  color: number;
  alpha: number;
  /** 小地图 CSS 色值 */
  radar: string;
}

/** 统一推导地标地面光环与小地图颜色（已完成/枯竭置灰，UI 传 undefined 时按初始态） */
export function landmarkMarkerStyle(
  prog: LandmarkProgress | undefined,
  kind: LandmarkKind,
): LandmarkMarkerStyle {
  if (kind === "shrine") {
    const depleted = (prog?.springLeftPct ?? SPRING_MAX_HEAL_PCT) <= 0;
    return depleted
      ? { color: 0x5a6468, alpha: 0.22, radar: "#5c6a6c" }
      : { color: 0x5fe8c8, alpha: 0.6, radar: "#69e2d2" };
  }
  if (kind === "altar") {
    return prog?.altarLit
      ? { color: 0xffe07a, alpha: 0.8, radar: "#ffe07a" }
      : { color: 0xc98a3d, alpha: 0.45, radar: "#c98a3d" };
  }
  const status = prog?.cacheStatus ?? "dormant";
  if (status === "fighting") {
    return { color: 0xff7a45, alpha: 0.85, radar: "#ff8a4a" };
  }
  if (status === "done") {
    return { color: 0x6a6250, alpha: 0.2, radar: "#7a725e" };
  }
  return { color: 0xf2c96b, alpha: 0.55, radar: "#f2c96b" };
}
