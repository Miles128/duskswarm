/**
 * 特殊怪种 AI 的移动向量与阶段状态机（纯函数，场景层只负责碰撞与执行）。
 */
import { BALANCE } from "./balance";
/* --------------------------- 远程：暗影萨满 --------------------------- */

export const SPITTER_MIN_DIST = BALANCE.enemyAi.spitterMinDist;
export const SPITTER_MAX_DIST = BALANCE.enemyAi.spitterMaxDist;
export const SPITTER_SHOT_RANGE = BALANCE.enemyAi.spitterShotRange;
export const SPITTER_SHOT_INTERVAL = BALANCE.enemyAi.spitterShotInterval;
export const SPITTER_SHOT_SPEED = BALANCE.enemyAi.spitterShotSpeed;
export const SPITTER_SHOT_LIFE = BALANCE.enemyAi.spitterShotLife;
export const SPITTER_SHOT_RADIUS = BALANCE.enemyAi.spitterShotRadius;

/**
 * 萨满移动方向（返回归一化向量或零向量）：
 * 太近撤离（背离玩家），太远沿流场逼近，处于射程甜区则停步施法。
 */
export function spitterMoveDirection(
  toPlayerX: number,
  toPlayerY: number,
  flowX: number,
  flowY: number,
  minDist = SPITTER_MIN_DIST,
  maxDist = SPITTER_MAX_DIST,
): { x: number; y: number } {
  const d = Math.hypot(toPlayerX, toPlayerY);
  if (d < 1e-4) return { x: 0, y: 0 };
  if (d < minDist) return { x: -toPlayerX / d, y: -toPlayerY / d };
  if (d > maxDist) {
    const fl = Math.hypot(flowX, flowY);
    if (fl > 1e-4) return { x: flowX / fl, y: flowY / fl };
    return { x: toPlayerX / d, y: toPlayerY / d };
  }
  return { x: 0, y: 0 };
}

export function spitterShouldFire(
  distance: number,
  shotCd: number,
  maxRange = SPITTER_SHOT_RANGE,
): boolean {
  return shotCd <= 0 && distance <= maxRange;
}

/** 远离玩家方向的单位向量（宝箱斥候逃跑用） */
export function fleeDirection(
  toPlayerX: number,
  toPlayerY: number,
): { x: number; y: number } {
  const d = Math.hypot(toPlayerX, toPlayerY);
  if (d < 1e-4) return { x: 1, y: 0 };
  return { x: -toPlayerX / d, y: -toPlayerY / d };
}

/* --------------------------- 冲锋：兽人蛮兵 --------------------------- */

export type ChargerPhase = "chase" | "windup" | "charge" | "recover";

export const CHARGER_TRIGGER_DIST = BALANCE.enemyAi.chargerTriggerDist;
export const CHARGER_WINDUP_TIME = BALANCE.enemyAi.chargerWindupTime;
export const CHARGER_CHARGE_TIME = BALANCE.enemyAi.chargerChargeTime;
export const CHARGER_RECOVER_TIME = BALANCE.enemyAi.chargerRecoverTime;
export const CHARGER_COOLDOWN = BALANCE.enemyAi.chargerCooldown;
/** 冲锋速度相对步行速度的倍率 */
export const CHARGER_CHARGE_SPEED_MUL = BALANCE.enemyAi.chargerChargeSpeedMul;

export interface ChargerAiState {
  phase: ChargerPhase;
  /** 当前阶段剩余秒数 */
  timer: number;
  /** 下次可发起冲锋的冷却秒数 */
  cooldown: number;
}

/**
 * 推进蛮兵状态机（输入状态不被修改）：
 * chase → windup（进入距离且冷却结束）→ charge（预警结束）→ recover（冲完或撞墙）→ chase。
 */
export function stepChargerAi(
  state: ChargerAiState,
  dt: number,
  distance: number,
  hitWall = false,
): ChargerAiState {
  const step = Math.max(0, dt);
  const cooldown =
    state.phase === "chase"
      ? Math.max(0, state.cooldown - step)
      : state.cooldown;
  const timer = Math.max(0, state.timer - step);
  switch (state.phase) {
    case "chase":
      if (cooldown <= 0 && distance <= CHARGER_TRIGGER_DIST) {
        return { phase: "windup", timer: CHARGER_WINDUP_TIME, cooldown };
      }
      return { phase: "chase", timer: 0, cooldown };
    case "windup":
      if (timer <= 0) {
        return { phase: "charge", timer: CHARGER_CHARGE_TIME, cooldown };
      }
      return { phase: "windup", timer, cooldown };
    case "charge":
      if (hitWall || timer <= 0) {
        return {
          phase: "recover",
          timer: CHARGER_RECOVER_TIME,
          cooldown: CHARGER_COOLDOWN,
        };
      }
      return { phase: "charge", timer, cooldown };
    case "recover":
      if (timer <= 0) {
        return { phase: "chase", timer: 0, cooldown };
      }
      return { phase: "recover", timer, cooldown };
    default:
      return { phase: "chase", timer: 0, cooldown };
  }
}
