/**
 * 实体与地形阻挡的碰撞：
 * 用实体包围盒覆盖的格判断是否撞墙，逐轴移动实现沿墙滑动。
 */
import {
  blocksProjectile,
  isBlockedKind,
  tileAt,
  type GameMap,
} from "./terrain";

export interface Body {
  x: number;
  y: number;
  radius: number;
}

export interface MoveResult {
  hitX: boolean;
  hitY: boolean;
}

export function isBlockedAt(
  map: GameMap,
  x: number,
  y: number,
  radius: number,
): boolean {
  const minX = Math.floor(x - radius);
  const maxX = Math.floor(x + radius);
  const minY = Math.floor(y - radius);
  const maxY = Math.floor(y + radius);
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      if (isBlockedKind(tileAt(map, tx, ty))) return true;
    }
  }
  return false;
}

/** 点状弹道是否撞到阻挡格（深水不挡弹道） */
export function isBlockedPoint(map: GameMap, x: number, y: number): boolean {
  return blocksProjectile(tileAt(map, Math.floor(x), Math.floor(y)));
}

/** 原地移动并沿墙滑动；返回是否在某个轴上撞墙 */
export function moveWithCollision(
  map: GameMap,
  body: Body,
  dx: number,
  dy: number,
): MoveResult {
  let hitX = false;
  let hitY = false;
  const nx = body.x + dx;
  if (!isBlockedAt(map, nx, body.y, body.radius)) {
    body.x = nx;
  } else {
    hitX = true;
  }
  const ny = body.y + dy;
  if (!isBlockedAt(map, body.x, ny, body.radius)) {
    body.y = ny;
  } else {
    hitY = true;
  }
  return { hitX, hitY };
}

/** 线段与圆最早交点参数 t∈[0,1]；不相交返回 -1，起点在圆内返回 0 */
export function segmentCircleFirstHit(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  r: number,
): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const fx = x0 - cx;
  const fy = y0 - cy;
  const a = dx * dx + dy * dy;
  if (a < 1e-12) return fx * fx + fy * fy <= r * r ? 0 : -1;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : -1;
}

/** 返回线段最早撞到阻挡弹道格的位置参数 t∈[0,1]，未命中返回 -1（零分配热路径函数） */
export function firstProjectileBlockT(
  map: GameMap,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return -1;
  let tx = Math.floor(x0);
  let ty = Math.floor(y0);
  const stepX = dx > 1e-12 ? 1 : dx < -1e-12 ? -1 : 0;
  const stepY = dy > 1e-12 ? 1 : dy < -1e-12 ? -1 : 0;
  let tMaxX =
    stepX === 0
      ? Number.POSITIVE_INFINITY
      : (stepX > 0 ? tx + 1 - x0 : x0 - tx) / Math.abs(dx);
  let tMaxY =
    stepY === 0
      ? Number.POSITIVE_INFINITY
      : (stepY > 0 ? ty + 1 - y0 : y0 - ty) / Math.abs(dy);
  const tDeltaX = stepX === 0 ? Number.POSITIVE_INFINITY : 1 / Math.abs(dx);
  const tDeltaY = stepY === 0 ? Number.POSITIVE_INFINITY : 1 / Math.abs(dy);
  const maxSteps =
    Math.abs(Math.floor(x1) - tx) + Math.abs(Math.floor(y1) - ty) + 4;

  for (let step = 0; step < maxSteps; step++) {
    if (blocksProjectile(tileAt(map, tx, ty))) return step === 0 ? 0 : -1;
    const tNext = Math.min(tMaxX, tMaxY);
    if (tNext > 1 || !Number.isFinite(tNext)) return -1;
    if (Math.abs(tMaxX - tMaxY) < 1e-12) {
      tx += stepX;
      ty += stepY;
      tMaxX += tDeltaX;
      tMaxY += tDeltaY;
    } else if (tMaxX < tMaxY) {
      tx += stepX;
      tMaxX += tDeltaX;
    } else {
      ty += stepY;
      tMaxY += tDeltaY;
    }
    if (blocksProjectile(tileAt(map, tx, ty))) return Math.max(0, tNext);
  }
  return -1;
}

/** 整段弹体轨迹是否先撞到阻挡弹道的墙/柱/树；命中时把撞墙点（略微退到墙外）写入 out */
export function firstProjectileBlockPoint(
  map: GameMap,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  out: { x: number; y: number },
): boolean {
  const t = firstProjectileBlockT(map, x0, y0, x1, y1);
  if (t < 0) return false;
  const length = Math.hypot(x1 - x0, y1 - y0);
  const epsT = length > 1e-9 ? Math.min(1e-6, 1e-4 / length) : 0;
  const safeT = Math.max(0, t - epsT);
  out.x = x0 + (x1 - x0) * safeT;
  out.y = y0 + (y1 - y0) * safeT;
  return true;
}

/** 两点间弹道视线是否畅通（深水不挡弹道，墙/柱/树挡） */
export function hasProjectileLineOfSight(
  map: GameMap,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  return firstProjectileBlockT(map, x0, y0, x1, y1) < 0;
}

/** 两点距离 */
export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
