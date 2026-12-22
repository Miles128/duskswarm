import { describe, expect, it } from "vitest";
import {
  DASH_COOLDOWN,
  PRIEST_RESOURCE_INTERVAL,
  addXp,
  applyDamage,
  applyClassPassive,
  attackIntervalOf,
  createModifiers,
  createRun,
  damageTakenMul,
  heal,
  moveSpeedOf,
  recalcMaxHp,
  skillBaseDamage,
  ultAttackSpeedMul,
  ultCritBonus,
  ultDamageMul,
  ultDamageTakenMul,
  ultRegenPerSec,
  xpForLevel,
} from "./run";
import { getClass } from "./classes";

describe("单局状态与职业被动", () => {
  it("各职业基础生命与被动生效", () => {
    const warrior = createRun("warrior");
    expect(warrior.maxHp).toBe(130);
    expect(warrior.hp).toBe(130);
    expect(warrior.modifiers.damageTakenMul).toBeCloseTo(0.85);

    const paladin = createRun("paladin");
    expect(paladin.maxHp).toBe(125);
    expect(paladin.modifiers.damageTakenMul).toBeCloseTo(0.92);

    const mage = createRun("mage");
    expect(mage.maxHp).toBe(90);
    expect(mage.modifiers.areaMul).toBeCloseTo(1.1);

    const hunter = createRun("hunter");
    expect(hunter.modifiers.critChance).toBeCloseTo(0.13);

    const rogue = createRun("rogue");
    expect(rogue.modifiers.critDmgMul).toBeCloseTo(2.25);

    const priest = createRun("priest");
    expect(priest.modifiers.regen).toBeCloseTo(0.6);
  });

  it("createModifiers 默认值", () => {
    const m = createModifiers();
    expect(m.damageMul).toBe(1);
    expect(m.critChance).toBe(0.05);
    expect(m.critDmgMul).toBe(2);
    expect(m.damageTakenMul).toBe(1);
    expect(DASH_COOLDOWN).toBe(2.2);
    expect(PRIEST_RESOURCE_INTERVAL).toBe(1.5);
  });

  it("applyClassPassive 可叠加到已有修饰器", () => {
    const mods = createModifiers();
    applyClassPassive(getClass("mage"), mods);
    applyClassPassive(getClass("mage"), mods);
    expect(mods.areaMul).toBeCloseTo(1.21);
  });

  it("初始技能冷却受攻速影响，伤害受增伤影响", () => {
    const run = createRun("warrior");
    const skill = run.classDef.startSkill;
    expect(attackIntervalOf(run, skill)).toBeCloseTo(skill.cooldown);
    run.modifiers.attackSpeedMul = 2;
    expect(attackIntervalOf(run, skill)).toBeCloseTo(skill.cooldown / 2);
    run.modifiers.damageMul = 1.5;
    run.modifiers.skillDmgMul = 1.2;
    expect(skillBaseDamage(run, skill)).toBeCloseTo(skill.damage * 1.5 * 1.2);
  });

  it("移动速度由职业基础移速与修饰器决定", () => {
    const run = createRun("rogue");
    expect(moveSpeedOf(run)).toBeCloseTo(3.9);
    run.modifiers.moveSpeedMul = 1.5;
    expect(moveSpeedOf(run)).toBeCloseTo(3.9 * 1.5);
  });
});

describe("经验与升级", () => {
  it("经验曲线递增", () => {
    expect(xpForLevel(1)).toBe(8);
    expect(xpForLevel(2)).toBe(15);
    expect(xpForLevel(3)).toBe(26);
    for (let lv = 1; lv < 60; lv++) {
      expect(xpForLevel(lv + 1)).toBeGreaterThan(xpForLevel(lv));
    }
  });

  it("addXp 处理连续升级并增加上限与回血", () => {
    const run = createRun("mage");
    const hpBefore = run.hp;
    const gained = addXp(run, 23); // 8 + 15 = 23 → 连升两级
    expect(gained).toBe(2);
    expect(run.level).toBe(3);
    expect(run.pendingLevelUps).toBe(2);
    expect(run.xp).toBe(0);
    expect(run.xpToNext).toBe(xpForLevel(3));
    // 每级基础生命 +3：90 → 96
    expect(run.baseHp).toBe(96);
    expect(run.maxHp).toBe(96);
    expect(run.hp).toBeGreaterThanOrEqual(hpBefore);
  });

  it("addXp 计入 xpMul 并保留溢出经验", () => {
    const run = createRun("warrior");
    run.modifiers.xpMul = 2;
    const gained = addXp(run, 5); // 10 经验 ≥ 8
    expect(gained).toBe(1);
    expect(run.xp).toBe(2);
    expect(run.pendingLevelUps).toBe(1);
  });

  it("addXp 非正数不生效", () => {
    const run = createRun("warrior");
    expect(addXp(run, 0)).toBe(0);
    expect(addXp(run, -10)).toBe(0);
    expect(run.level).toBe(1);
  });

  it("recalcMaxHp 上限提高时当前生命同步增加，降低时夹紧", () => {
    const run = createRun("mage");
    run.modifiers.maxHpMul = 1.5; // 90 → 135
    recalcMaxHp(run);
    expect(run.maxHp).toBe(135);
    expect(run.hp).toBe(135);
    run.hp = 100;
    run.modifiers.maxHpMul = 1;
    recalcMaxHp(run);
    expect(run.maxHp).toBe(90);
    expect(run.hp).toBe(90);
  });

  it("heal 不超过最大生命", () => {
    const run = createRun("warrior");
    run.hp = 50;
    heal(run, 20);
    expect(run.hp).toBe(70);
    heal(run, 9999);
    expect(run.hp).toBe(130);
    heal(run, -5);
    expect(run.hp).toBe(130);
  });
});

describe("受击、护盾与大招增益", () => {
  it("受伤倍率：战士板甲与大招盾墙", () => {
    const run = createRun("warrior");
    expect(damageTakenMul(run)).toBeCloseTo(0.85);
    run.ultTimer = 3;
    expect(ultDamageTakenMul(run)).toBeCloseTo(0.3);
    expect(damageTakenMul(run)).toBeCloseTo(0.85 * 0.3);
    run.ultTimer = 0;
    expect(ultDamageTakenMul(run)).toBe(1);
  });

  it("applyDamage 先扣护盾再扣血，并计入受伤倍率", () => {
    const run = createRun("mage"); // 受伤倍率 1
    run.hp = 90;
    run.shield = 10;
    const lost = applyDamage(run, 25);
    expect(run.shield).toBe(0);
    expect(run.hp).toBe(75);
    expect(lost).toBe(15);
  });

  it("护盾不足时溢出伤害扣血，生命不为负", () => {
    const run = createRun("mage");
    run.hp = 10;
    run.shield = 5;
    applyDamage(run, 999);
    expect(run.shield).toBe(0);
    expect(run.hp).toBe(0);
  });

  it("大招增益按职业生效且只在大招持续时间内", () => {
    const hunter = createRun("hunter");
    expect(ultAttackSpeedMul(hunter)).toBe(1);
    expect(ultCritBonus(hunter)).toBe(0);
    hunter.ultTimer = 5;
    expect(ultAttackSpeedMul(hunter)).toBeCloseTo(1.8);
    expect(ultCritBonus(hunter)).toBeCloseTo(0.15);

    const rogue = createRun("rogue");
    rogue.ultTimer = 5;
    expect(ultAttackSpeedMul(rogue)).toBeCloseTo(1.7);
    expect(ultCritBonus(rogue)).toBeCloseTo(0.1);

    const paladin = createRun("paladin");
    expect(ultDamageMul(paladin)).toBe(1);
    paladin.ultTimer = 6;
    expect(ultDamageMul(paladin)).toBeCloseTo(1.5);
    expect(ultRegenPerSec(paladin)).toBeCloseTo(paladin.maxHp * 0.02);
    paladin.ultTimer = 0;
    expect(ultRegenPerSec(paladin)).toBe(0);

    const mage = createRun("mage");
    mage.ultTimer = 3;
    expect(ultAttackSpeedMul(mage)).toBe(1);
    expect(ultDamageMul(mage)).toBe(1);
  });
});
