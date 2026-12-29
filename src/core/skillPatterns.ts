/**
 * 差异化技能形态纯逻辑：直线光束 / 十字斩几何与密集方向瞄准、坠落轰炸散布与延迟、环绕武器角度、
 * 投射物扇形角（偶数发内侧收紧）、穿透弹命中记录。零 Phaser / DOM 依赖，场景层直接调用。
 */
import { BALANCE } from "./balance";
import { segmentCircleFirstHit } from "./collision";
import { ISO_K } from "./iso";

/** 技能索敌相对标称射程的额外容差（模型与场景共用） */
export const SKILL_ACQUIRE_RANGE_BONUS =
  BALANCE.skillPatterns.skillAcquireRangeBonus;

/** 向后甩击方向：当前朝向的单位反方向（风筝逃跑时指向身后追兵），零向量回退 (-1, 0) */
export function backSwingDir(
  facingX: number,
  facingY: number,
): { x: number; y: number } {
  const len = Math.hypot(facingX, facingY);
  if (len < 1e-6) return { x: -1, y: 0 };
  return { x: -facingX / len || 0, y: -facingY / len || 0 };
}

/** 甩击甩轴方向：优先取玩家独立移动朝向的反方向，避免自动普攻/技能瞄准覆盖 this.facing 后甩向空地 */
export function moveBackSwingDir(
  moveFacingX: number,
  moveFacingY: number,
  aimFacingX: number,
  aimFacingY: number,
): { x: number; y: number } {
  if (Math.hypot(moveFacingX, moveFacingY) > 1e-6) {
    return backSwingDir(moveFacingX, moveFacingY);
  }
  return backSwingDir(aimFacingX, aimFacingY);
}

/** 环绕刀体在一个 tick 间隔内按子步扫掠判定命中：消除刀体角度跳变造成的采样空洞，场景与 skillModel 共用 */
export function orbitSweepHitsPoint(
  cx: number,
  cy: number,
  prevElapsed: number,
  elapsed: number,
  radius: number,
  count: number,
  angularSpeed: number,
  phaseOffset: number,
  tx: number,
  ty: number,
  reach: number,
  substeps: number,
): boolean {
  const steps = Math.max(1, Math.floor(substeps));
  const reachSq = reach * reach;
  const dt = (elapsed - prevElapsed) / steps;
  for (let s = 1; s <= steps; s++) {
    const t = prevElapsed + dt * s;
    for (let j = 0; j < count; j++) {
      const a = orbitBladeAngle(j, count, t, angularSpeed, phaseOffset);
      const dx = tx - (cx + Math.cos(a) * radius);
      const dy = ty - (cy + Math.sin(a) * radius);
      if (dx * dx + dy * dy <= reachSq) return true;
    }
  }
  return false;
}

/** 扇形挥砍命中判定：相对施法者的偏移 (dx, dy) 是否落在轴向 (ox, oy) 的扇区内 */
export function pointInCone(
  dx: number,
  dy: number,
  ox: number,
  oy: number,
  range: number,
  halfAngle: number,
  targetRadius = 0,
): boolean {
  const d = Math.hypot(dx, dy);
  if (d > range + targetRadius) return false;
  if (d <= 0.05) return true;
  const oLen = Math.hypot(ox, oy);
  if (oLen < 1e-6) return false;
  return (dx * ox + dy * oy) / (d * oLen) >= Math.cos(halfAngle) - 1e-9;
}

export function groundTextureScale(
  radiusTiles: number,
  textureSize: number,
): { x: number; y: number } {
  const sx =
    (Math.max(0, radiusTiles) * Math.SQRT2 * 2 * ISO_K) /
    Math.max(1, textureSize);
  return { x: sx, y: sx * 0.5 };
}

export function pointInBand(
  x: number,
  y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  halfWidth: number,
  targetRadius = 0,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-9)
    t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lenSq));
  const nx = ax + dx * t;
  const ny = ay + dy * t;
  const reach = Math.max(0, halfWidth) + Math.max(0, targetRadius);
  return Math.hypot(x - nx, y - ny) <= reach + 1e-9;
}

export function pointInCross(
  x: number,
  y: number,
  cx: number,
  cy: number,
  angle: number,
  halfLength: number,
  halfWidth: number,
  targetRadius = 0,
): boolean {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const armX = c * halfLength;
  const armY = s * halfLength;
  if (
    pointInBand(
      x,
      y,
      cx - armX,
      cy - armY,
      cx + armX,
      cy + armY,
      halfWidth,
      targetRadius,
    )
  ) {
    return true;
  }
  const perpX = -s * halfLength;
  const perpY = c * halfLength;
  return pointInBand(
    x,
    y,
    cx - perpX,
    cy - perpY,
    cx + perpX,
    cy + perpY,
    halfWidth,
    targetRadius,
  );
}

export function crossFanHit(
  x: number,
  y: number,
  cx: number,
  cy: number,
  baseAngle: number,
  count: number,
  spreadRad: number,
  halfLength: number,
  halfWidth: number,
  targetRadius = 0,
): boolean {
  for (let i = 0; i < count; i++) {
    const a = beamAngleAt(baseAngle, count, spreadRad, i);
    if (pointInCross(x, y, cx, cy, a, halfLength, halfWidth, targetRadius))
      return true;
  }
  return false;
}

export function beamFanHit(
  x: number,
  y: number,
  ox: number,
  oy: number,
  baseAngle: number,
  count: number,
  spreadRad: number,
  length: number,
  halfWidth: number,
  targetRadius = 0,
): boolean {
  for (let i = 0; i < count; i++) {
    const a = beamAngleAt(baseAngle, count, spreadRad, i);
    const ex = ox + Math.cos(a) * length;
    const ey = oy + Math.sin(a) * length;
    if (pointInBand(x, y, ox, oy, ex, ey, halfWidth, targetRadius)) return true;
  }
  return false;
}

export function beamAngleAt(
  baseAngle: number,
  count: number,
  spreadRad: number,
  index: number,
): number {
  if (count <= 1) return baseAngle;
  return baseAngle + (index - (count - 1) / 2) * (spreadRad / (count - 1));
}

/**
 * 投射物扇形角：
 * - 奇数发按 spreadRad 均分且必含中心瞄准弹；
 * - 偶数发关于瞄准线对称，但内侧两发收紧到贴近瞄准线，保证至少两发能直击锁定目标，
 *   外侧仍展开到 ±spreadRad/2（4 发时即 外/内/内/外）。
 */
export function projectileFanAngle(
  baseAngle: number,
  spreadRad: number,
  count: number,
  index: number,
): number {
  if (count <= 1) return baseAngle;
  if (count % 2 === 1) {
    return baseAngle + (index - (count - 1) / 2) * (spreadRad / (count - 1));
  }
  const halfSpread = spreadRad / 2;
  if (count === 2) {
    return baseAngle + (index - 0.5) * spreadRad;
  }
  const half = count / 2;
  const innerOffset = Math.min(spreadRad * 0.04, 0.04);
  const positive: number[] = [];
  for (let k = 0; k < half; k++) {
    const frac = k / (half - 1);
    positive.push(innerOffset + (halfSpread - innerOffset) * frac);
  }
  const offsets: number[] = [];
  for (let k = half - 1; k >= 0; k--) offsets.push(-positive[k]!);
  for (let k = 0; k < half; k++) offsets.push(positive[k]!);
  return baseAngle + (offsets[index] ?? 0);
}

export interface BeamAimTarget {
  x: number;
  y: number;
  radius: number;
  active?: boolean;
}

function normalizeAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  let r = angle % twoPi;
  if (r <= -Math.PI) r += twoPi;
  if (r > Math.PI) r -= twoPi;
  return r;
}

/**
 * 选择让单条光束命中最多敌人的方向（怪物最密集方向）。
 * 同命中数时保留最近敌人的方向（候选顺序从最近目标开始，严格大于才替换）。
 */
export function pickDensestBeamAngle(
  ox: number,
  oy: number,
  targets: readonly BeamAimTarget[],
  length: number,
  halfWidth: number,
): number | null {
  interface Reachable {
    x: number;
    y: number;
    radius: number;
    dist: number;
    angle: number;
  }
  const reachable: Reachable[] = [];
  let nearest: { angle: number; dist: number } | null = null;
  for (const t of targets) {
    if (t.active === false) continue;
    const dx = t.x - ox;
    const dy = t.y - oy;
    const dist = Math.hypot(dx, dy);
    if (dist > length + halfWidth + Math.max(0, t.radius) + 1e-6) continue;
    const angle = Math.atan2(dy, dx);
    reachable.push({ x: t.x, y: t.y, radius: t.radius, dist, angle });
    if (!nearest || dist < nearest.dist) nearest = { angle, dist };
  }
  if (!nearest) return null;
  const bestAvailable = nearest;
  const candidates: number[] = [normalizeAngle(bestAvailable.angle)];
  const pushCandidate = (a: number) => candidates.push(normalizeAngle(a));
  const events: { angle: number; delta: number }[] = [];
  for (const t of reachable) {
    pushCandidate(t.angle);
    const reach = halfWidth + Math.max(0, t.radius);
    if (t.dist <= reach) continue;
    const alpha = Math.asin(Math.min(1, reach / t.dist));
    const start = normalizeAngle(t.angle - alpha);
    const end = normalizeAngle(t.angle + alpha);
    if (start <= end) {
      events.push({ angle: start, delta: 1 }, { angle: end, delta: -1 });
    } else {
      events.push(
        { angle: start, delta: 1 },
        { angle: Math.PI, delta: -1 },
        { angle: -Math.PI, delta: 1 },
        { angle: end, delta: -1 },
      );
    }
  }
  events.sort((a, b) => a.angle - b.angle || a.delta - b.delta);
  for (let i = 0; i < events.length; i++) {
    const next =
      i + 1 < events.length
        ? events[i + 1]!.angle
        : events[0]!.angle + Math.PI * 2;
    if (next > events[i]!.angle + 1e-6) {
      pushCandidate(events[i]!.angle + (next - events[i]!.angle) * 0.5);
    }
  }
  let bestAngle = normalizeAngle(bestAvailable.angle);
  let bestHits = -1;
  for (const angle of candidates) {
    const ex = ox + Math.cos(angle) * length;
    const ey = oy + Math.sin(angle) * length;
    let hits = 0;
    for (const t of reachable) {
      if (pointInBand(t.x, t.y, ox, oy, ex, ey, halfWidth, t.radius)) hits++;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestAngle = angle;
    }
  }
  return bestAngle;
}

export function callStrikeOffset(
  index: number,
  count: number,
  scatterRadius: number,
  randA: number,
  randB: number,
  out: { x: number; y: number },
): void {
  if (index <= 0 || count <= 1 || scatterRadius <= 0) {
    out.x = 0;
    out.y = 0;
    return;
  }
  const golden = Math.PI * (3 - Math.sqrt(5));
  const ang = index * golden + randB * 0.9;
  const frac = Math.min(1, Math.max(0, (index - 0.5) / Math.max(1, count - 1)));
  const rad =
    scatterRadius * Math.sqrt(0.18 + 0.82 * frac) * (0.75 + 0.25 * randA);
  out.x = Math.cos(ang) * rad;
  out.y = Math.sin(ang) * rad;
}

/** 坠落打击溅射与主目标判定规则（场景与模型共用）：仅 burst 首段对非主目标按 splashMul 折算并锁定主目标，后续段与 aoe 全段等伤 */
export function callStrikeSplashRule(
  role: "burst" | "aoe" | undefined,
  splashDamageMul: number | undefined,
  isFirst: boolean,
): { splashMul: number; primaryScaled: boolean } {
  if (role === "burst" && isFirst) {
    return { splashMul: splashDamageMul ?? 1, primaryScaled: true };
  }
  return { splashMul: 1, primaryScaled: false };
}

export function callStrikeDelay(
  index: number,
  count: number,
  fallDelay: number,
  duration: number,
): number {
  const span = count <= 1 ? 0 : Math.max(0, duration) * (index / (count - 1));
  return Math.max(0, fallDelay) + span;
}

export function orbitBladeAngle(
  index: number,
  count: number,
  elapsed: number,
  angularSpeed: number,
  phaseOffset: number,
): number {
  const spacing = (Math.PI * 2) / Math.max(1, count);
  return phaseOffset + elapsed * angularSpeed + index * spacing;
}

/** 场景穿透弹固定命中序号缓冲容量 */
export const BULLET_HIT_RECORD_CAPACITY =
  BALANCE.skillPatterns.bulletHitRecordCapacity;
/** 额外穿透次数上限（保留记录余量，确保穿透去重绝不溢出） */
export const MAX_PROJECTILE_PIERCE = BALANCE.skillPatterns.maxProjectilePierce;

export function hasRecordedHit(
  ids: ArrayLike<number>,
  count: number,
  id: number,
): boolean {
  const n = Math.min(ids.length, Math.max(0, count));
  for (let i = 0; i < n; i++) if (ids[i] === id) return true;
  return false;
}

/** 角度转向：当前朝向朝目标朝向最多旋转 maxStep 弧度（最短角差，用于回旋飞刃追踪与返程） */
export function rotateAngleToward(
  current: number,
  target: number,
  maxStep: number,
): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * Math.max(0, maxStep);
}

export function recordBulletHit(
  ids: Int32Array,
  count: number,
  id: number,
): number {
  if (hasRecordedHit(ids, count, id)) return count;
  if (count >= ids.length) return count;
  ids[count] = id;
  return count + 1;
}

export interface SweptBulletTargetLike {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  activationId: number;
}

/** 线段轨迹上最早命中的有效目标下标：墙后目标排除，跳过 lastHitId 与 hitIds 已记录目标；无命中返回 -1 */
export function findSweptBulletTargetIndex<T extends SweptBulletTargetLike>(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  wallT: number,
  bulletRadius: number,
  lastHitId: number,
  hitIds: ArrayLike<number>,
  hitCount: number,
  targets: readonly T[],
): number {
  let bestIdx = -1;
  let bestT = Number.POSITIVE_INFINITY;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i]!;
    if (!t.active || t.activationId === lastHitId) continue;
    if (hasRecordedHit(hitIds, hitCount, t.activationId)) continue;
    const hitT = segmentCircleFirstHit(
      x0,
      y0,
      x1,
      y1,
      t.x,
      t.y,
      t.radius + bulletRadius,
    );
    if (hitT < 0) continue;
    if (wallT >= 0 && hitT > wallT + 1e-9) continue;
    if (hitT < bestT) {
      bestT = hitT;
      bestIdx = i;
    }
  }
  return bestIdx;
}
