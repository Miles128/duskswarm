/**
 * 扩充怪物技能的纯逻辑状态机与几何规则（不依赖 Phaser / DOM）。
 * 所有热路径函数写入调用方传入的 out 复用对象，避免每帧分配。
 */
import type { ChargerPhase } from "./enemyAi";

export interface TimedSkillSpec {
  cooldown: number;
  windup: number;
  recover: number;
}

export interface TimedAiStateLike {
  phase: ChargerPhase;
  timer: number;
  cooldown: number;
}

export interface TimedAiResult {
  phase: ChargerPhase;
  timer: number;
  cooldown: number;
  fire: boolean;
}

export interface BomberAiStateLike {
  phase: ChargerPhase;
  timer: number;
}

export interface BomberAiResult {
  phase: ChargerPhase;
  timer: number;
  detonate: boolean;
}

export interface MedicHealCandidate {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  role?: string;
  miniBoss: boolean;
  treasure: boolean;
  summoned: boolean;
  healLock: number;
}

export function stepTimedSkillAi(
  state: TimedAiStateLike,
  dt: number,
  spec: TimedSkillSpec,
  canTrigger: boolean,
  out: TimedAiResult,
): TimedAiResult {
  const step = Math.max(0, dt);
  out.fire = false;
  if (state.phase === "chase") {
    const cd = Math.max(0, state.cooldown - step);
    if (cd <= 0 && canTrigger) {
      out.phase = "windup";
      out.timer = spec.windup;
      out.cooldown = cd;
    } else {
      out.phase = "chase";
      out.timer = 0;
      out.cooldown = cd;
    }
    return out;
  }
  if (state.phase === "windup") {
    const timer = Math.max(0, state.timer - step);
    if (timer <= 0) {
      out.phase = "recover";
      out.timer = spec.recover;
      out.cooldown = spec.cooldown;
      out.fire = true;
    } else {
      out.phase = "windup";
      out.timer = timer;
      out.cooldown = state.cooldown;
    }
    return out;
  }
  if (state.phase === "recover") {
    const timer = Math.max(0, state.timer - step);
    out.cooldown = Math.max(0, state.cooldown - step);
    out.phase = timer <= 0 ? "chase" : "recover";
    out.timer = timer;
    return out;
  }
  out.phase = "chase";
  out.timer = 0;
  out.cooldown = Math.max(0, state.cooldown);
  return out;
}

export function stepBomberAi(
  state: BomberAiStateLike,
  dt: number,
  distance: number,
  triggerRange: number,
  windup: number,
  out: BomberAiResult,
): BomberAiResult {
  const step = Math.max(0, dt);
  out.detonate = false;
  if (state.phase === "chase") {
    if (distance <= triggerRange) {
      out.phase = "windup";
      out.timer = windup;
    } else {
      out.phase = "chase";
      out.timer = 0;
    }
    return out;
  }
  if (state.phase === "windup") {
    const timer = Math.max(0, state.timer - step);
    out.phase = "windup";
    out.timer = timer;
    out.detonate = timer <= 0;
    return out;
  }
  out.phase = "chase";
  out.timer = 0;
  return out;
}

/* --------------------------- 扑击/滑翔共用状态机 --------------------------- */

export interface DiveSkillSpec {
  cooldown: number;
  windup: number;
  diveTime: number;
  recoverTime: number;
}

/**
 * 夜翼蝠扑击 / 石像鬼滑翔共用的四阶段状态机（写回同一 out，不分配对象）：
 * chase（冷却恢复）→ windup（原地蓄势，方向由场景锁定）→ charge（高速直线俯冲，撞墙/超时中止）
 * → recover（落地硬直/拉起）→ chase。windup 结束切入 charge 的那一帧 fire=true。
 */
export function stepDiveAi(
  state: TimedAiStateLike,
  dt: number,
  spec: DiveSkillSpec,
  canTrigger: boolean,
  hitWall: boolean,
  out: TimedAiResult,
): TimedAiResult {
  const step = Math.max(0, dt);
  out.fire = false;
  if (state.phase === "chase") {
    const cd = Math.max(0, state.cooldown - step);
    if (cd <= 0 && canTrigger) {
      out.phase = "windup";
      out.timer = Math.max(0, spec.windup);
      out.cooldown = cd;
    } else {
      out.phase = "chase";
      out.timer = 0;
      out.cooldown = cd;
    }
    return out;
  }
  if (state.phase === "windup") {
    const timer = Math.max(0, state.timer - step);
    if (timer <= 0) {
      out.phase = "charge";
      out.timer = Math.max(0, spec.diveTime);
      out.cooldown = Math.max(0, spec.cooldown);
      out.fire = true;
    } else {
      out.phase = "windup";
      out.timer = timer;
      out.cooldown = state.cooldown;
    }
    return out;
  }
  if (state.phase === "charge") {
    const timer = Math.max(0, state.timer - step);
    if (timer <= 0 || hitWall) {
      out.phase = "recover";
      out.timer = Math.max(0, spec.recoverTime);
      out.cooldown = state.cooldown;
    } else {
      out.phase = "charge";
      out.timer = timer;
      out.cooldown = state.cooldown;
    }
    return out;
  }
  const timer = Math.max(0, state.timer - step);
  const cd = Math.max(0, state.cooldown - step);
  out.phase = timer <= 0 ? "chase" : "recover";
  out.timer = timer;
  out.cooldown = cd;
  return out;
}

/**
 * 夜翼蝠环绕方向：在半径 orbitRadius 处沿切线绕行（orbitSign 正负决定顺逆时针），
 * 偏离圆环时叠加径向回归分量；返回单位向量并写入 out。目标重合时沿流场方向退化。
 */
export function nightwingOrbitDirection(
  toPlayerX: number,
  toPlayerY: number,
  flowX: number,
  flowY: number,
  orbitRadius: number,
  orbitSign: number,
  out: { x: number; y: number },
): { x: number; y: number } {
  const d = Math.hypot(toPlayerX, toPlayerY);
  const fl = Math.hypot(flowX, flowY);
  const fx = fl > 1e-4 ? flowX / fl : 1;
  const fy = fl > 1e-4 ? flowY / fl : 0;
  if (d < 1e-4) {
    out.x = fx;
    out.y = fy;
    return out;
  }
  const r = Math.max(0.1, orbitRadius);
  const sign = orbitSign >= 0 ? 1 : -1;
  const rx = toPlayerX / d;
  const ry = toPlayerY / d;
  const radial = Math.max(-0.85, Math.min(0.85, (d - r) / r));
  const vx = -ry * sign + rx * radial * 1.7;
  const vy = rx * sign + ry * radial * 1.7;
  const len = Math.hypot(vx, vy);
  if (len < 1e-4) {
    out.x = fx;
    out.y = fy;
    return out;
  }
  out.x = vx / len;
  out.y = vy / len;
  return out;
}

/** 石像鬼落地石化（recover 阶段）承受伤害倍率，其余阶段为 1 */
export function gargoylePetrifyDamageMul(
  phase: ChargerPhase,
  petrifyMul: number,
): number {
  return phase === "recover" ? petrifyMul : 1;
}

/** 周期危险区（毒池等）跳伤计时：返回同一 out，fire 表示本帧触发一次周期伤害 */
export function stepHazardPulse(
  timer: number,
  dt: number,
  interval: number,
  out: { fire: boolean; timer: number },
): { fire: boolean; timer: number } {
  const period = Math.max(0.05, interval);
  const t = timer - Math.max(0, dt);
  if (t <= 0) {
    out.fire = true;
    out.timer = Math.max(1e-6, period + (t % period));
  } else {
    out.fire = false;
    out.timer = t;
  }
  return out;
}

/** 钩索命中后的拉拽位移：沿弹体速度反方向（朝投掷者）拉回 distance 格，写入 out */
export function hookPullDisplacement(
  vx: number,
  vy: number,
  distance: number,
  out: { x: number; y: number },
): { x: number; y: number } {
  const len = Math.hypot(vx, vy);
  if (len < 1e-6 || distance <= 0) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  out.x = (-vx / len) * distance;
  out.y = (-vy / len) * distance;
  return out;
}

/** 来源位于正面半角内时返回 (1 - reduction)，其余返回 1 */
export function shieldFrontDamageMul(
  facingX: number,
  facingY: number,
  toSourceX: number,
  toSourceY: number,
  halfAngleDeg: number,
  reduction: number,
): number {
  const fl = Math.hypot(facingX, facingY);
  const sl = Math.hypot(toSourceX, toSourceY);
  if (fl < 1e-6 || sl < 1e-6) return 1;
  const cosHalf = Math.cos((halfAngleDeg * Math.PI) / 180);
  const dot = (facingX * toSourceX + facingY * toSourceY) / (fl * sl);
  return dot >= cosHalf ? 1 - reduction : 1;
}

/** 以母弹飞行方向为第 0 颗方位角，均匀发射 count 颗子晶 */
export function radialShotVelocity(
  baseVx: number,
  baseVy: number,
  index: number,
  count: number,
  speed: number,
  out: { x: number; y: number },
): { x: number; y: number } {
  const n = Math.max(1, Math.floor(count));
  const baseAngle = Math.atan2(baseVy, baseVx);
  const angle = baseAngle + (index * Math.PI * 2) / n;
  out.x = Math.cos(angle) * speed;
  out.y = Math.sin(angle) * speed;
  return out;
}

/**
 * 弩手起手瞄准方向：优先锁定当前朝玩家方向的单位向量；
 * 目标与自身重合时退化沿用上次瞄准方向，再无则默认 +x，写入 out 复用对象。
 */
export function archerAimDirection(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  lastX: number,
  lastY: number,
  out: { x: number; y: number },
): { x: number; y: number } {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const len = Math.hypot(dx, dy);
  if (len > 1e-4) {
    out.x = dx / len;
    out.y = dy / len;
    return out;
  }
  const lastLen = Math.hypot(lastX, lastY);
  if (lastLen > 1e-4) {
    out.x = lastX / lastLen;
    out.y = lastY / lastLen;
    return out;
  }
  out.x = 1;
  out.y = 0;
  return out;
}

/** 限制落点在 maxRange 内，并沿连线退到首个阻挡格之前的可通行点 */
export function resolveCastPoint(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  maxRange: number,
  isBlocked: (x: number, y: number) => boolean,
  out: { x: number; y: number },
): { x: number; y: number } {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(Math.max(0, maxRange), dist);
  const steps = Math.max(1, Math.ceil(clamped / 0.25));
  const stepLen = clamped / steps;
  const ux = dist > 1e-6 ? dx / dist : 1;
  const uy = dist > 1e-6 ? dy / dist : 0;
  out.x = fromX;
  out.y = fromY;
  for (let i = 1; i <= steps; i++) {
    const d = stepLen * i;
    const nx = fromX + ux * d;
    const ny = fromY + uy * d;
    if (isBlocked(nx, ny)) break;
    out.x = nx;
    out.y = ny;
  }
  return out;
}

/** 筛选血祭医师治疗目标：排除互奶/自疗/巨型精英/斥候/召唤物/锁定目标，按生命比例从低到高写入 out */
export function selectMedicTargets<
  T extends MedicHealCandidate & { role?: string },
>(
  centerX: number,
  centerY: number,
  candidates: readonly T[],
  radius: number,
  maxCount: number,
  out: T[],
): number {
  out.length = 0;
  const r2 = radius * radius;
  for (const c of candidates) {
    if (c.role === "medic") continue;
    if (c.miniBoss || c.treasure || c.summoned || c.healLock > 0) continue;
    if (c.hp >= c.maxHp - 1e-6) continue;
    const dx = c.x - centerX;
    const dy = c.y - centerY;
    if (!(dx * dx + dy * dy <= r2)) continue;
    out.push(c);
  }
  out.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  const limit = Math.max(0, Math.floor(maxCount));
  if (out.length > limit) out.length = limit;
  return out.length;
}

const SUMMON_RING_ANGLES: readonly number[] = [
  0,
  Math.PI / 3,
  (2 * Math.PI) / 3,
  Math.PI,
  (4 * Math.PI) / 3,
  (5 * Math.PI) / 3,
  Math.PI / 6,
  Math.PI / 2,
  (5 * Math.PI) / 6,
  (7 * Math.PI) / 6,
  (3 * Math.PI) / 2,
  (11 * Math.PI) / 6,
];

/** 在 2 圈共 12 个确定性偏移点中寻找 count 个可通行召唤点，写入预分配 out 对象 */
export function pickSummonOffsets(
  centerX: number,
  centerY: number,
  count: number,
  radius: number,
  isBlocked: (x: number, y: number) => boolean,
  out: Array<{ x: number; y: number }>,
): number {
  let found = 0;
  const rOuter = Math.max(0.8, radius);
  const rInner = rOuter * 0.62;
  for (let ring = 0; ring < 2 && found < count; ring++) {
    const r = ring === 0 ? rInner : rOuter;
    for (let i = 0; i < SUMMON_RING_ANGLES.length && found < count; i++) {
      const ang = SUMMON_RING_ANGLES[i] ?? 0;
      const x = centerX + Math.cos(ang) * r;
      const y = centerY + Math.sin(ang) * r;
      if (isBlocked(x, y)) continue;
      const slot = out[found];
      if (!slot) return found;
      slot.x = x;
      slot.y = y;
      found++;
    }
  }
  return found;
}
