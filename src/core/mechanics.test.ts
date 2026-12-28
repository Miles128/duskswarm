import { describe, expect, it } from "vitest";
import {
  BOUNCE_RANGE,
  CHAIN_LIGHTNING_MAX_TARGETS,
  CHAIN_LIGHTNING_RANGE,
  chainHopDamage,
  clampProcChance,
  findNearestUnvisitedTarget,
  type MechanicTarget,
} from "./mechanics";

interface Dummy extends MechanicTarget {
  id: number;
  active: boolean;
  x: number;
  y: number;
}

function make(id: number, x: number, y: number, active = true): Dummy {
  return { id, x, y, active };
}

describe("机制卡纯逻辑（弹射 / 连锁闪电）", () => {
  const idOf = (t: Dummy): number => t.id;

  it("findNearestUnvisitedTarget 选最近活跃且未排除的目标，并受距离上限约束", () => {
    const targets = [
      make(1, 1, 0),
      make(2, 3, 0),
      make(3, 2, 0, false),
      make(4, 100, 0),
    ];
    expect(findNearestUnvisitedTarget(0, 0, 10, targets, [], idOf)?.id).toBe(1);
    expect(findNearestUnvisitedTarget(0, 0, 10, targets, [1], idOf)?.id).toBe(
      2,
    );
    // 排除 1、2 且 3 未激活，只剩下 100 格外目标 -> 超出范围返回 null
    expect(
      findNearestUnvisitedTarget(0, 0, 10, targets, [1, 2], idOf),
    ).toBeNull();
  });

  it("连锁闪电可按跳跃点接力（每一跳都受单跳范围约束）", () => {
    // 起点到 C 超过单跳距离，但 A -> B -> C 每跳都在范围内
    const a = make(10, 0, 0);
    const b = make(11, CHAIN_LIGHTNING_RANGE - 0.5, 0);
    const c = make(12, CHAIN_LIGHTNING_RANGE * 2 - 1, 0);
    expect(Math.hypot(c.x - a.x, c.y - a.y)).toBeGreaterThan(
      CHAIN_LIGHTNING_RANGE,
    );
    const exclude: number[] = [];
    let x = a.x;
    let y = a.y;
    const hit: number[] = [];
    for (let hop = 0; hop < CHAIN_LIGHTNING_MAX_TARGETS; hop++) {
      const t = findNearestUnvisitedTarget(
        x,
        y,
        CHAIN_LIGHTNING_RANGE,
        [a, b, c],
        exclude,
        idOf,
      );
      if (!t) break;
      exclude.push(t.id);
      hit.push(t.id);
      x = t.x;
      y = t.y;
    }
    expect(hit).toEqual([10, 11, 12]);
  });

  it("伤害随跳数衰减、触发概率夹在 0..1、弹射距离常量合理", () => {
    expect(chainHopDamage(100, 0)).toBe(100);
    expect(chainHopDamage(100, 1)).toBeCloseTo(85);
    expect(chainHopDamage(100, 2)).toBeCloseTo(72.25);
    expect(clampProcChance(-1)).toBe(0);
    expect(clampProcChance(1.5)).toBe(1);
    expect(BOUNCE_RANGE).toBeGreaterThan(4);
  });
});
