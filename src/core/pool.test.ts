import { describe, expect, it } from "vitest";
import { acquireCoinSlot, acquireRecyclableSlot } from "./pool";

interface TestSlot {
  id: number;
  active: boolean;
  remaining: number;
}

describe("对象池分配与满载策略", () => {
  it("优先分配空闲槽位，不回收活跃对象", () => {
    const pool: TestSlot[] = [
      { id: 0, active: true, remaining: 0.01 },
      { id: 1, active: false, remaining: 0 },
      { id: 2, active: true, remaining: 5 },
    ];
    const res = acquireRecyclableSlot(pool, (s) => s.remaining);
    expect(res?.slot.id).toBe(1);
    expect(res?.recycled).toBe(false);
  });

  it("满载时回收剩余寿命/持续时间最短的活跃槽", () => {
    const pool: TestSlot[] = [
      { id: 0, active: true, remaining: 3 },
      { id: 1, active: true, remaining: 0.2 },
      { id: 2, active: true, remaining: 1.5 },
    ];
    const res = acquireRecyclableSlot(pool, (s) => s.remaining);
    expect(res?.slot.id).toBe(1);
    expect(res?.recycled).toBe(true);
    expect(acquireRecyclableSlot([], () => 0)).toBeNull();
  });

  it("金币有空槽则新建，满池合并到最近金币且总价值不丢", () => {
    interface Coin {
      active: boolean;
      x: number;
      y: number;
      value: number;
    }
    const coins: Coin[] = [
      { active: true, x: 2, y: 2, value: 5 },
      { active: false, x: 0, y: 0, value: 0 },
    ];
    const free = acquireCoinSlot(coins, 9, 9);
    expect(free?.merged).toBe(false);
    expect(free?.slot).toBe(coins[1]);
    coins[1] = { active: true, x: 8, y: 8, value: 3 };

    const totalBefore = coins.reduce((sum, c) => sum + c.value, 0);
    const extra = 7;
    const merged = acquireCoinSlot(coins, 2.1, 1.9);
    expect(merged?.merged).toBe(true);
    expect(merged?.slot).toBe(coins[0]);
    if (merged) merged.slot.value += extra;
    expect(coins.reduce((sum, c) => sum + c.value, 0)).toBe(
      totalBefore + extra,
    );

    // 连续多次满载掉落也不减少总面值
    for (let i = 0; i < 50; i++) {
      const acq = acquireCoinSlot(coins, i, 0);
      if (!acq) throw new Error("应有可回收的金币槽");
      if (acq.merged) acq.slot.value += 2;
      else acq.slot.value = 2;
      expect(acq.merged).toBe(true);
    }
    expect(coins.reduce((sum, c) => sum + c.value, 0)).toBe(
      totalBefore + extra + 100,
    );
    expect(acquireCoinSlot([], 0, 0)).toBeNull();
  });
});

describe("金币合并过滤", () => {
  it("池满时只合并进允许的普通金币槽，不污染特殊宝珠", () => {
    const special = { active: true, x: 0, y: 0, value: 0, special: true };
    const normal = { active: true, x: 5, y: 0, value: 2, special: false };
    const pool = [special, normal];
    const res = acquireCoinSlot(
      pool,
      0.2,
      0,
      (s) => !(s as { special?: boolean }).special,
    );
    expect(res).not.toBeNull();
    expect(res!.merged).toBe(true);
    expect(res!.slot).toBe(normal);
    const none = acquireCoinSlot(
      [special],
      0,
      0,
      (s) => !(s as { special?: boolean }).special,
    );
    expect(none).toBeNull();
  });
});
