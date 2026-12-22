import { describe, expect, it } from "vitest";
import { Rng } from "./rng";

describe("种子随机数", () => {
  it("相同种子产生相同序列", () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const seqA = Array.from({ length: 8 }, () => a.next());
    const seqB = Array.from({ length: 8 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it("不同种子序列不同", () => {
    const a = new Rng(1);
    const b = new Rng(2);
    expect(a.next()).not.toBe(b.next());
  });

  it("next 落在 [0,1)，int / range 落在区间内", () => {
    const rng = new Rng(7);
    for (let i = 0; i < 200; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = rng.int(0, 4);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(4);
      const r = rng.range(-2, 3);
      expect(r).toBeGreaterThanOrEqual(-2);
      expect(r).toBeLessThanOrEqual(3);
    }
  });

  it("shuffle 不改变元素集合", () => {
    const rng = new Rng(9);
    const arr = [1, 2, 3, 4, 5];
    const out = rng.shuffle([...arr]);
    expect(out.length).toBe(arr.length);
    expect([...out].sort((x, y) => x - y)).toEqual(arr);
  });

  it("pick 空列表抛错", () => {
    expect(() => new Rng(1).pick([])).toThrow();
  });
});
