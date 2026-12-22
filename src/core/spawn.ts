/**
 * 刷怪节奏与怪物构成（纯函数，时间单位为秒）。
 * 随着时间推移：间隔缩短、每批数量增加、血量与伤害提升、重型怪占比上升。
 */
import type { EnemyKindId } from "./enemies";
import type { Rng } from "./rng";

export interface SpawnTuning {
  interval: number;
  batch: number;
  hpMul: number;
  dmgMul: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function spawnTuning(time: number): SpawnTuning {
  const t = Math.max(0, time);
  const interval = clamp(1.25 - t * 0.0028, 0.32, 1.25);
  const batch = Math.min(5, 2 + Math.floor(t / 75));
  const hpMul = 1 + t * 0.012 + Math.pow(t / 60, 2) * 0.12;
  const dmgMul = 1 + t * 0.003;
  return { interval, batch, hpMul, dmgMul };
}

export function pickEnemyKind(time: number, rng: Rng): EnemyKindId {
  const t = Math.max(0, time);
  const brute = t < 40 ? 0 : Math.min(26, 8 + (t - 40) * 0.06);
  const runner = 30 + Math.min(12, t * 0.02);
  const slime = Math.max(34, 100 - brute - runner);
  let r = rng.next() * (slime + runner + brute);
  r -= slime;
  if (r < 0) return "slime";
  r -= runner;
  if (r < 0) return "runner";
  return "brute";
}
