import { describe, expect, it } from "vitest";
import { BALANCE } from "./balance";
import {
  CLASSES,
  classSkillBackJumpDistance,
  comboDamageMultiplier,
  consumeMageCharge,
  gainResource,
  getClass,
  isManaClass,
  resetResource,
} from "./classes";

describe("职业数据", () => {
  it("九个职业齐全且字段有效", () => {
    expect(CLASSES.map((c) => c.id)).toEqual([
      "warrior",
      "mage",
      "hunter",
      "rogue",
      "priest",
      "paladin",
      "shaman",
      "demon-hunter",
      "monk",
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

  it("战士与潜行者初始攻击距离均为 3.5 格", () => {
    expect(getClass("warrior").startSkill.range).toBe(3.5);
    expect(getClass("rogue").startSkill.range).toBe(3.5);
    expect(getClass("warrior").startSkill.desc).toContain("3.5 格");
    expect(getClass("rogue").startSkill.desc).toContain("3.5 格");
  });

  it("所有职业大招基础冷却默认 40 秒，常规持续 8 秒（武僧烈酒豪饮 6 秒）", () => {
    for (const c of CLASSES) {
      expect(c.ultimate.cooldown).toBe(40);
      expect(c.ultimate.duration).toBe(c.id === "monk" ? 6 : 8);
    }
    expect(getClass("monk").ultimate.name).toBe("烈酒豪饮");
    expect(getClass("shaman").classSkill?.name).toBe("大地护盾");
    expect(getClass("hunter").classSkill?.name).toBe("向后跳跃");
  });

  it("职业被动描述与数值配置一致：潜行者近战闪避 10%、恶魔猎手近战闪避 5% 与暴击 5%、萨满每秒回 1 点漩涡值", () => {
    expect(getClass("rogue").passive.desc).toContain("10%");
    expect(getClass("demon-hunter").passive.desc).toContain("闪避率 +5%");
    expect(getClass("demon-hunter").passive.desc).toContain("暴击率 +5%");
    expect(getClass("demon-hunter").passive.desc).toContain("1 点邪能");
    expect(getClass("demon-hunter").resource.mechanicDesc).toContain(
      "1 点邪能",
    );
    expect(getClass("shaman").passive.desc).toContain("1 点漩涡值");
  });

  it("getClass 找不到时抛错", () => {
    expect(getClass("mage").name).toBe("法师");
    expect(() => getClass("unknown" as never)).toThrow();
  });
});

describe("职业资源", () => {
  it("资源体系：战士怒气、潜行者连击点，法猎牧骑为法力并配置回蓝", () => {
    expect(getClass("warrior").resource.kind).toBe("rage");
    expect(getClass("warrior").resource.finisherName).toBe("狂怒旋风");
    expect(getClass("warrior").startSkill.rageCost ?? 0).toBe(0);
    expect(getClass("rogue").resource.kind).toBe("combo");
    expect(getClass("rogue").resource.finisherName).toBe("终结技");
    expect(getClass("rogue").resource.max).toBe(10);
    expect(getClass("rogue").energy?.max).toBe(100);
    expect(getClass("rogue").energy?.regen).toBe(20);
    for (const id of [
      "mage",
      "hunter",
      "priest",
      "paladin",
      "demon-hunter",
    ] as const) {
      const def = getClass(id);
      expect(isManaClass(id)).toBe(true);
      expect(def.resource.kind).toBe("mana");
      expect(def.resource.regen).toBe(5);
      // 初始技能是自动连续普攻，不消耗法力
      expect(def.startSkill.manaCost ?? 0).toBe(0);
      expect(def.resource.finisherName).toBeUndefined();
    }
    expect(isManaClass("warrior")).toBe(false);
    expect(isManaClass("rogue")).toBe(false);
  });

  it("法师唤醒、萨满大地护盾与猎人向后跳跃配置完整，其余职业不持有固定主动技能", () => {
    const mage = getClass("mage");
    const skill = mage.classSkill!;
    expect(skill.name).toBe("唤醒");
    expect(skill.duration).toBe(10);
    expect(skill.pctPerSec).toBeCloseTo(0.1);
    expect(skill.hitHalveDuration).toBe(2);
    expect(skill.hitHalveMul).toBeCloseTo(0.5);
    expect(skill.cooldown).toBeGreaterThan(skill.duration ?? 0);
    expect(skill.desc).toContain("10%");

    const shaman = getClass("shaman");
    const earthShield = shaman.classSkill!;
    expect(earthShield.name).toBe("大地护盾");
    expect(earthShield.cooldown).toBe(10);
    expect(earthShield.charges).toBe(6);
    expect(earthShield.hitHealPct).toBeCloseTo(0.05);
    expect(earthShield.damageTakenMul).toBeCloseTo(0.8);
    expect(earthShield.desc).toContain("20%");
    expect(earthShield.desc).toContain("6 层");

    const hunter = getClass("hunter");
    const backJump = hunter.classSkill!;
    expect(backJump.name).toBe("向后跳跃");
    expect(backJump.cooldown).toBe(10);
    expect(backJump.healPct).toBeCloseTo(0.1, 8);
    expect(backJump.backDashDistanceMul).toBe(3);
    expect(backJump.desc).toContain("3 倍冲刺距离");
    expect(backJump.desc).toContain("10%");
    expect(classSkillBackJumpDistance(backJump)).toBeCloseTo(
      BALANCE.scene.dashSpeed * BALANCE.scene.dashTime * 3,
      8,
    );
    expect(classSkillBackJumpDistance(undefined)).toBe(0);

    for (const id of [
      "warrior",
      "rogue",
      "priest",
      "paladin",
      "demon-hunter",
      "monk",
    ] as const) {
      expect(getClass(id).classSkill).toBeUndefined();
    }
    expect(getClass("priest").resource.mechanicDesc).toContain("溢出治疗");
    expect(getClass("paladin").resource.mechanicDesc).toContain("5");
  });

  it("旧版法师充能纯函数保留兼容：4 层充能后下一次强化并清零", () => {
    let res = 0;
    const max = 4;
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

  it("连击点消耗倍率：每点 +35%，5 点 2.75 倍，负数/小数向下取整保护", () => {
    expect(comboDamageMultiplier(0, 0.35)).toBeCloseTo(1, 6);
    expect(comboDamageMultiplier(1, 0.35)).toBeCloseTo(1.35, 6);
    expect(comboDamageMultiplier(5, 0.35)).toBeCloseTo(2.75, 6);
    expect(comboDamageMultiplier(5.9, 0.35)).toBeCloseTo(2.75, 6);
    expect(comboDamageMultiplier(-3, 0.35)).toBeCloseTo(1, 6);
  });
});
