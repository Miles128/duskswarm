/**
 * 实体与地形阻挡的碰撞：
 * 用实体包围盒覆盖的格判断是否撞墙，逐轴移动实现沿墙滑动。
 */
import { isBlockedKind, tileAt, type GameMap } from "./terrain";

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

/** 点状弹道是否撞到阻挡格 */
export function isBlockedPoint(map: GameMap, x: number, y: number): boolean {
  return isBlockedKind(tileAt(map, Math.floor(x), Math.floor(y)));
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

/** 两点距离 */
export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
