/**
 * 45° 俯视等距投影（2:1 菱形）。
 * 世界坐标仍是平面 (x, y)；渲染层把 (x, y, z) 映射到屏幕：
 *   sx = (x - y) * K
 *   sy = (x + y) * 0.5 * K - z * K
 * 深度 depth = x + y：越大越靠屏幕下方、越靠前。
 */
export const ISO_K = 40;

export interface Vec2 {
  x: number;
  y: number;
}

export interface ScreenPoint {
  sx: number;
  sy: number;
}

export function project(x: number, y: number, z = 0, k = ISO_K): ScreenPoint {
  return {
    sx: (x - y) * k,
    sy: (x + y) * 0.5 * k - z * k,
  };
}

export function depthOf(x: number, y: number, z = 0): number {
  return x + y + z * 0.001;
}

/** 屏幕方向（sx 向右为正，sy 向下为正）→ 归一化世界方向。屏幕“上”= 世界 (-x, -y) 对角。 */
export function screenDirToWorld(sx: number, sy: number): Vec2 {
  const x = 0.5 * sx + sy;
  const y = -0.5 * sx + sy;
  const len = Math.hypot(x, y);
  if (len < 1e-6) return { x: 0, y: 0 };
  return { x: x / len, y: y / len };
}

/** 世界方向 → 屏幕方向（用于朝向、挥砍特效等表现），返回归一化屏幕向量。 */
export function worldDirToScreen(dx: number, dy: number): Vec2 {
  const sx = dx - dy;
  const sy = 0.5 * (dx + dy);
  const len = Math.hypot(sx, sy);
  if (len < 1e-6) return { x: 0, y: 0 };
  return { x: sx / len, y: sy / len };
}
