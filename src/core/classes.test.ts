import { describe, expect, it } from "vitest";
import {
  CLASSES,
  consumeMageCharge,
  gainResource,
  getClass,
  resetResource,
} from "./classes";

describe("职业数据", () => {
  it("六个首发职业齐全且字段有效", () => {
    expect(CLASSES.map((c) => c.id)).toEqual([
      "warrior",
      "mage",
      "hunter",
      "rogue",
      "priest",
      "paladin",
    ]);
    for (const c of CLASSES) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.baseHp).toBeGreaterThan(50);
      expect(c.moveSpeed).toBeGreaterThan(1);
      expect(c.startSkill.cooldown).toBeGreaterThan(0);
      expect(c.startSkill.damage).toBeGreaterThan(0);
      expect(c.resource.max).toBeGreaterThan(0);
      expect(c.ultimate.cooldown).toBeGreaterThan(0);
      expect(c.passive.name.length).toBeGreaterThan(0);
    }
  });

  it("getClass 找不到时抛错", () => {
    expect(getClass("mage").name).toBe("法师");
    expect(() => getClass("unknown" as never)).toThrow();
  });
});

describe("职业资源", () => {
  it("法师：4 层充能后下一次施放强化并清零", () => {
    let res = 0;
    const max = getClass("mage").resource.max;
    for (let i = 1; i <= 4; i++) {
      const r = consumeMageCharge(res, max);
      expect(r.empowered).toBe(false);
      expect(r.resource).toBe(i);
      res = r.resource;
    }
    const big = consumeMageCharge(res, max);
    expect(big.empowered).toBe(true);
    expect(big.resource).toBe(0);
  });

  it("通用资源增长：夹紧到上限并报告满值", () => {
    const max = 5;
    expect(gainResource(0, max, 1)).toEqual({ resource: 1, full: false });
    expect(gainResource(4, max, 1)).toEqual({ resource: 5, full: true });
    expect(gainResource(4, max, 99)).toEqual({ resource: 5, full: true });
    expect(gainResource(5, max, 1)).toEqual({ resource: 5, full: true });
    expect(gainResource(2, 100, 10)).toEqual({ resource: 12, full: false });
    expect(gainResource(2, 100, -5)).toEqual({ resource: 2, full: false });
  });

  it("终结技释放后资源清零", () => {
    expect(resetResource()).toBe(0);
  });
});
