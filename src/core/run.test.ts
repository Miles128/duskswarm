import { describe, expect, it } from "vitest";
import {
  COMBO_BONUS_PER_KILL,
  COMBO_CAP,
  COMBO_WINDOW,
  DASH_COOLDOWN,
  REROLLS_CAP,
  ULT_MAGE_TICK_DAMAGE,
  ULT_MAGE_TICK_INTERVAL,
  ULT_PRIEST_PLAGUE_DOT_DPS,
  ULT_PRIEST_PLAGUE_DOT_DURATION,
  ULT_PRIEST_PLAGUE_LIFESTEAL_PCT,
  ULT_PRIEST_PLAGUE_RADIUS,
  ULT_WARRIOR_SHIELD_PCT,
  ULT_WARRIOR_SLOW_DURATION,
  ULT_WARRIOR_SLOW_PCT,
  ULT_WARRIOR_SLOW_RADIUS,
  RAGE_FROM_DAMAGE_FULL_HP,
  ROGUE_BLADE_STORM_RADIUS,
  ROGUE_BLADE_STORM_TICK_DAMAGE_MUL,
  ROGUE_BLADE_STORM_TICK_INTERVAL,
  PERFECT_DODGE_HEAL_PCT,
  PERFECT_DODGE_RESOURCE_PCT,
  PRIEST_RESOURCE_INTERVAL,
  PRIEST_FINISHER_HEAL_PCT,
  PRIEST_FINISHER_SHIELD_PCT,
  addXp,
  applyDamage,
  applyClassPassive,
  applyBasicAttackLifesteal,
  basicAttackDamageMul,
  basicAttackLifestealPct,
  bloodEdgeHealDamagePct,
  armPerfectDodge,
  armPostStealthEvasion,
  attackIntervalOf,
  canAutoCastFinisher,
  canPayEnergy,
  canPayMana,
  canPayRage,
  canStartClassSkill,
  classSkillRateMul,
  noteClassSkillPlayerHit,
  paladinBasicAttackManaGain,
  PALADIN_BASIC_ATTACK_MANA_GAIN,
  demonHunterBasicAttackManaGain,
  DEMON_HUNTER_BASIC_ATTACK_MANA_GAIN,
  rageRegenOf,
  regenRage,
  startClassSkill,
  tickClassSkill,
  comboBonus,
  comboMilestone,
  consumeGuaranteedCrit,
  createModifiers,
  applyPlayerSlow,
  createRun,
  damageTakenMul,
  disarmPerfectDodge,
  tickPerfectDodge,
  DASH_INVULN_DURATION,
  energyRegenOf,
  FINISHER_FLASH_DURATION,
  finisherFlashRatio,
  grantRerolls,
  grantShield,
  grantUltShield,
  rogueBladeStormTickDamage,
  tickRogueBladeStorm,
  ultMageTickDamage,
  ultPriestPlagueDps,
  hasEnergyResource,
  hasManaResource,
  hasRageResource,
  manaRegenOf,
  meleeDodgeChanceOf,
  mergeTimedBonusBuff,
  parseRunSeedParam,
  payEnergy,
  payMana,
  payRage,
  rageFromDamageTaken,
  randomRunSeed,
  refreshRuneSpeedBuff,
  canReroll,
  heal,
  moveSpeedOf,
  recalcMaxHp,
  regenEnergy,
  regenMana,
  registerKill,
  resolvePerfectDodge,
  rollEvasion,
  rollMeleeEvasion,
  skillBaseDamage,
  skillEnergyCostOf,
  skillManaCostOf,
  skillRageCostOf,
  skillRageGainOf,
  sliceAttackSpeedMul,
  tickFinisherCooldown,
  triggerAutoFinisher,
  WARRIOR_FINISHER_COOLDOWN,
  WARRIOR_FINISHER_RAGE_COST,
  sliceSpeedMultiplier,
  spendReroll,
  startSkillCooldownOf,
  tickCombatBuffs,
  ultAttackSpeedMul,
  ultCritBonus,
  ultDamageMul,
  ultDamageTakenMul,
  ultRegenPerSec,
  updateCombo,
  xpForLevel,
} from "./run";
import { getClass } from "./classes";
import { Rng } from "./rng";
import { BALANCE } from "./balance";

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
    expect(rogue.modifiers.critDmgMul).toBeCloseTo(2);
    expect(rogue.modifiers.meleeDodgeChance).toBeCloseTo(0.1);

    const priest = createRun("priest");
    expect(priest.modifiers.regen).toBeCloseTo(0.6);

    const shaman = createRun("shaman");
    expect(shaman.modifiers.rageRegenAdd).toBeCloseTo(1);

    const dh = createRun("demon-hunter");
    expect(dh.modifiers.damageMul).toBeCloseTo(1);
    expect(dh.modifiers.critChance).toBeCloseTo(0.1);
    expect(dh.modifiers.meleeDodgeChance).toBeCloseTo(0.05);
  });

  it("createModifiers 默认值", () => {
    const m = createModifiers();
    expect(m.damageMul).toBe(1);
    expect(m.critChance).toBe(0.05);
    expect(m.critDmgMul).toBe(2);
    expect(m.damageTakenMul).toBe(1);
    expect(DASH_COOLDOWN).toBe(2.2);
    expect(PRIEST_RESOURCE_INTERVAL).toBe(2.5);
    expect(PRIEST_FINISHER_HEAL_PCT).toBe(0.12);
    expect(PRIEST_FINISHER_SHIELD_PCT).toBe(0.15);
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

  it("加速符文提供 6 秒移速增益，可刷新但不叠加，到期恢复", () => {
    const run = createRun("rogue");
    const base = run.classDef.moveSpeed;
    expect(run.runeSpeedTimer).toBe(0);
    expect(moveSpeedOf(run)).toBeCloseTo(base);

    refreshRuneSpeedBuff(run);
    expect(run.runeSpeedTimer).toBe(6);
    expect(moveSpeedOf(run)).toBeCloseTo(base * 1.25);

    tickCombatBuffs(run, 5.9);
    expect(run.runeSpeedTimer).toBeCloseTo(0.1);
    refreshRuneSpeedBuff(run);
    expect(run.runeSpeedTimer).toBe(6);
    expect(moveSpeedOf(run)).toBeCloseTo(base * 1.25);

    tickCombatBuffs(run, 6);
    expect(run.runeSpeedTimer).toBe(0);
    expect(moveSpeedOf(run)).toBeCloseTo(base);
  });
});

describe("经验与升级", () => {
  it("经验曲线递增且前中期平滑、比旧二次曲线更轻", () => {
    expect(xpForLevel(1)).toBe(7);
    expect(xpForLevel(2)).toBe(11);
    expect(xpForLevel(3)).toBe(17);
    for (let lv = 1; lv < 60; lv++) {
      expect(xpForLevel(lv + 1)).toBeGreaterThan(xpForLevel(lv));
    }
    // 10 级升 11 级需求远低于旧公式（旧 10 级约 197、20 级约 768）
    expect(xpForLevel(10)).toBeLessThan(75);
    expect(xpForLevel(20)).toBeLessThan(230);
  });

  it("addXp 处理连续升级并增加上限与回血", () => {
    const run = createRun("mage");
    const hpBefore = run.hp;
    const gained = addXp(run, 18); // 7 + 11 = 18 → 连升两级
    expect(gained).toBe(2);
    expect(run.level).toBe(3);
    expect(run.pendingLevelUps).toBe(2);
    expect(run.xp).toBe(0);
    expect(run.xpToNext).toBe(xpForLevel(3));
    // 每级基础生命 +5%：90 → 94.5 → 99.225
    expect(run.baseHp).toBeCloseTo(90 * 1.05 * 1.05);
    expect(run.maxHp).toBe(Math.round(90 * 1.05 * 1.05));
    expect(run.hp).toBeGreaterThanOrEqual(hpBefore);
  });

  it("addXp 计入 xpMul 并保留溢出经验", () => {
    const run = createRun("warrior");
    run.modifiers.xpMul = 2;
    const gained = addXp(run, 4); // 8 经验 ≥ 7，溢出 1
    expect(gained).toBe(1);
    expect(run.xp).toBe(1);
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
    hunter.ultTimer = 8;
    expect(ultAttackSpeedMul(hunter)).toBeCloseTo(2);
    expect(ultCritBonus(hunter)).toBeCloseTo(0.2);

    const rogue = createRun("rogue");
    rogue.ultTimer = 8;
    expect(ultAttackSpeedMul(rogue)).toBeCloseTo(1.7);
    expect(ultCritBonus(rogue)).toBeCloseTo(0.1);

    const paladin = createRun("paladin");
    expect(ultDamageMul(paladin)).toBe(1);
    paladin.ultTimer = 6;
    expect(ultDamageMul(paladin)).toBe(1);
    expect(ultDamageTakenMul(paladin)).toBe(0);
    expect(ultRegenPerSec(paladin)).toBeCloseTo(paladin.maxHp * 0.05);
    const pBefore = paladin.hp;
    paladin.hp = 50;
    expect(applyDamage(paladin, 999)).toBe(0);
    expect(paladin.hp).toBe(50);
    paladin.hp = pBefore;
    paladin.ultTimer = 0;
    expect(ultRegenPerSec(paladin)).toBe(0);
    expect(ultDamageTakenMul(paladin)).toBeCloseTo(1);

    const mage = createRun("mage");
    mage.ultTimer = 3;
    expect(ultAttackSpeedMul(mage)).toBe(1);
    expect(ultDamageMul(mage)).toBe(1);
  });
});

describe("大招附加效果与剑刃乱舞纯逻辑", () => {
  it("盾墙开启护盾按 20% 最大生命叠加、受 60% 上限夹紧并取较长持续，减速参数为 50% / 3 秒 / 6 格", () => {
    const run = createRun("warrior");
    grantUltShield(run, ULT_WARRIOR_SHIELD_PCT, run.classDef.ultimate.duration);
    expect(run.shield).toBeCloseTo(run.maxHp * 0.2);
    expect(run.shieldTimer).toBe(8);
    grantUltShield(run, 0.5, 3);
    expect(run.shield).toBeCloseTo(run.maxHp * 0.6);
    expect(run.shieldTimer).toBe(8);

    expect(ULT_WARRIOR_SHIELD_PCT).toBeCloseTo(0.2);
    expect(ULT_WARRIOR_SLOW_PCT).toBeCloseTo(0.5);
    expect(ULT_WARRIOR_SLOW_DURATION).toBe(3);
    expect(ULT_WARRIOR_SLOW_RADIUS).toBe(6);
  });

  it("暴风雪每 0.4 秒跳伤 45 并吃伤害修饰器，持续时长读职业配置 8 秒", () => {
    const run = createRun("mage");
    expect(run.classDef.ultimate.duration).toBe(8);
    expect(ULT_MAGE_TICK_INTERVAL).toBeCloseTo(0.4);
    expect(ULT_MAGE_TICK_DAMAGE).toBeCloseTo(45);
    expect(ultMageTickDamage(run)).toBeCloseTo(45);
    expect(ultMageTickDamage(run) / ULT_MAGE_TICK_INTERVAL).toBeCloseTo(112.5);
    run.modifiers.damageMul = 2;
    run.modifiers.skillDmgMul = 1.5;
    expect(ultMageTickDamage(run)).toBeCloseTo(135);
  });

  it("牧师大招改为噬灵瘟疫：半径 9、基础 35 DPS、持续 8 秒、不致死且按 5% 伤害回血", () => {
    const run = createRun("priest");
    expect(run.classDef.ultimate.name).toBe("噬灵瘟疫");
    expect(run.classDef.ultimate.cooldown).toBe(40);
    expect(ULT_PRIEST_PLAGUE_RADIUS).toBe(9);
    expect(ULT_PRIEST_PLAGUE_DOT_DPS).toBe(35);
    expect(ULT_PRIEST_PLAGUE_DOT_DURATION).toBe(8);
    expect(ULT_PRIEST_PLAGUE_LIFESTEAL_PCT).toBeCloseTo(0.05, 8);
    expect(ultPriestPlagueDps(run)).toBeCloseTo(35);
    run.modifiers.damageMul = 2;
    run.modifiers.skillDmgMul = 1.5;
    expect(ultPriestPlagueDps(run)).toBeCloseTo(105);
  });

  it("剑刃乱舞旋风半径 6、每 0.5 秒按初始技能基础伤害结算一跳", () => {
    const rogue = createRun("rogue");
    expect(ROGUE_BLADE_STORM_RADIUS).toBe(6);
    expect(ROGUE_BLADE_STORM_TICK_INTERVAL).toBeCloseTo(0.5);
    expect(ROGUE_BLADE_STORM_TICK_DAMAGE_MUL).toBe(1);
    expect(rogueBladeStormTickDamage(rogue)).toBeCloseTo(48.4);
    rogue.modifiers.damageMul = 1.5;
    rogue.modifiers.skillDmgMul = 2;
    expect(rogueBladeStormTickDamage(rogue)).toBeCloseTo(145.2);
  });

  it("剑刃乱舞脉冲计时：非潜行或未开启大招不计跳并重置，8 秒大招恰好结算 16 跳且结束后清零", () => {
    const mage = createRun("mage");
    mage.ultTimer = 5;
    mage.ultPulseTimer = 0.4;
    expect(tickRogueBladeStorm(mage, 0.1)).toBe(0);
    expect(mage.ultPulseTimer).toBe(0);

    const rogue = createRun("rogue");
    rogue.ultPulseTimer = 0.2;
    expect(tickRogueBladeStorm(rogue, 0.1)).toBe(0);
    expect(rogue.ultPulseTimer).toBe(0);

    rogue.ultTimer = rogue.classDef.ultimate.duration;
    rogue.ultPulseTimer = 0.15;
    let totalTicks = 0;
    const dt = 0.05;
    for (let i = 0; i < 160; i++) {
      totalTicks += tickRogueBladeStorm(rogue, dt);
      rogue.ultTimer = Math.max(0, rogue.ultTimer - dt);
    }
    expect(totalTicks).toBe(16);
    expect(rogue.ultPulseTimer).toBeGreaterThan(0);
    expect(tickRogueBladeStorm(rogue, 0.05)).toBe(0);
    expect(rogue.ultPulseTimer).toBe(0);
  });
});

describe("连杀（Combo）", () => {
  it("击杀刷新 2 秒窗口并累计连杀与最高纪录", () => {
    const run = createRun("warrior");
    expect(run.combo).toBe(0);
    expect(run.comboBest).toBe(0);
    expect(comboBonus(run)).toBeCloseTo(1);

    expect(registerKill(run)).toBe(1);
    expect(registerKill(run)).toBe(2);
    expect(run.comboTimer).toBeCloseTo(COMBO_WINDOW);
    expect(run.comboBest).toBe(2);
    registerKill(run);
    expect(run.combo).toBe(3);
    expect(run.comboBest).toBe(3);
  });

  it("窗口耗尽清空连杀，之后重新计数但不回退最高纪录", () => {
    const run = createRun("warrior");
    registerKill(run);
    registerKill(run);
    expect(updateCombo(run, 1.0)).toBe(false);
    expect(run.combo).toBe(2);
    expect(updateCombo(run, 1.2)).toBe(true);
    expect(run.combo).toBe(0);
    expect(run.comboTimer).toBe(0);
    expect(run.comboBest).toBe(2);
    expect(updateCombo(run, 1)).toBe(false);
    expect(registerKill(run)).toBe(1);
    expect(run.comboBest).toBe(2);
  });

  it("连杀加成按层数线性提高并封顶 +30%", () => {
    const run = createRun("warrior");
    run.combo = 10;
    expect(comboBonus(run)).toBeCloseTo(1 + 10 * COMBO_BONUS_PER_KILL);
    run.combo = COMBO_CAP;
    expect(comboBonus(run)).toBeCloseTo(1.3);
    run.combo = COMBO_CAP + 100;
    expect(comboBonus(run)).toBeCloseTo(1.3);
  });

  it("里程碑：10 与 25 的倍数", () => {
    expect(comboMilestone(9)).toBe(0);
    expect(comboMilestone(10)).toBe(10);
    expect(comboMilestone(11)).toBe(0);
    expect(comboMilestone(24)).toBe(0);
    expect(comboMilestone(25)).toBe(25);
    expect(comboMilestone(50)).toBe(50);
    expect(comboMilestone(75)).toBe(75);
  });
});

describe("完美闪避", () => {
  it("冲刺标记后可触发一次：刷新冷却、计数、回血并返回资源奖励", () => {
    const run = createRun("warrior");
    run.hp = 80;
    run.dashCooldown = 1.5;
    armPerfectDodge(run);
    const res = resolvePerfectDodge(run);
    expect(res).not.toBeNull();
    if (!res) return;
    expect(res.resourceGain).toBe(
      Math.max(
        1,
        Math.round(run.classDef.resource.max * PERFECT_DODGE_RESOURCE_PCT),
      ),
    );
    expect(res.healed).toBeCloseTo(run.maxHp * PERFECT_DODGE_HEAL_PCT);
    expect(run.hp).toBeCloseTo(80 + run.maxHp * PERFECT_DODGE_HEAL_PCT);
    expect(run.dashCooldown).toBe(0);
    expect(run.perfectDodgeCount).toBe(1);
    expect(run.perfectDodgeArmed).toBe(false);
    // 同一次冲刺不能重复触发
    expect(resolvePerfectDodge(run)).toBeNull();
    expect(run.perfectDodgeCount).toBe(1);
  });

  it("未标记时无法触发；disarm 取消失效", () => {
    const run = createRun("mage");
    expect(resolvePerfectDodge(run)).toBeNull();
    armPerfectDodge(run);
    disarmPerfectDodge(run);
    expect(resolvePerfectDodge(run)).toBeNull();
    expect(run.perfectDodgeCount).toBe(0);
  });

  it("法力职业完美闪避回复 15% 最大法力", () => {
    const run = createRun("mage");
    armPerfectDodge(run);
    const res = resolvePerfectDodge(run);
    expect(res?.resourceGain).toBe(
      Math.round(run.classDef.resource.max * PERFECT_DODGE_RESOURCE_PCT),
    );
  });
});

describe("法力条与主动技能冷却", () => {
  it("法力职业开局满蓝，怒气/连击职业开局为 0", () => {
    for (const id of ["mage", "hunter", "priest", "paladin"] as const) {
      const run = createRun(id);
      expect(hasManaResource(run)).toBe(true);
      expect(run.resource).toBe(run.classDef.resource.max);
      expect(run.startSkillCooldown).toBe(0);
    }
    for (const id of ["warrior", "rogue"] as const) {
      const run = createRun(id);
      expect(hasManaResource(run)).toBe(false);
      expect(run.resource).toBe(0);
      expect(run.startSkillCooldown).toBe(0);
    }
  });

  it("回蓝按职业每秒回复量推进并夹紧到上限；非法力职业不受影响", () => {
    const mage = createRun("mage");
    expect(manaRegenOf(mage)).toBe(5);
    expect(mage.classDef.resource.regen).toBe(5);
    mage.resource = 10;
    regenMana(mage, 2);
    expect(mage.resource).toBeCloseTo(10 + 5 * 2);
    regenMana(mage, 999);
    expect(mage.resource).toBe(mage.classDef.resource.max);
    regenMana(mage, -1);
    expect(mage.resource).toBe(mage.classDef.resource.max);

    const warrior = createRun("warrior");
    warrior.resource = 30;
    regenMana(warrior, 3);
    expect(warrior.resource).toBe(30);
    expect(manaRegenOf(warrior)).toBe(0);
  });

  it("回蓝宝珠加成：法力/怒气/能量每秒额外 +1，不受冷却缩放放大", () => {
    const mage = createRun("mage");
    mage.modifiers.cooldownMul = 0.8;
    mage.modifiers.manaRegenAdd = 1;
    expect(manaRegenOf(mage)).toBeCloseTo(5 / 0.8 + 1);

    const rogue = createRun("rogue");
    expect(energyRegenOf(rogue)).toBe(20);
    rogue.energy = 0;
    rogue.modifiers.energyRegenAdd = 1;
    expect(energyRegenOf(rogue)).toBe(21);
    regenEnergy(rogue, 1);
    expect(rogue.energy).toBeCloseTo(21);

    const warrior = createRun("warrior");
    expect(rageRegenOf(warrior)).toBe(0);
    expect(regenRage(warrior, 1)).toBe(false);
    warrior.modifiers.rageRegenAdd = 1;
    expect(rageRegenOf(warrior)).toBe(1);
    warrior.resource = 0;
    expect(regenRage(warrior, 1)).toBe(false);
    expect(warrior.resource).toBeCloseTo(1);
    warrior.resource = warrior.classDef.resource.max - 0.5;
    expect(regenRage(warrior, 1)).toBe(true);
    expect(warrior.resource).toBe(warrior.classDef.resource.max);
    expect(regenRage(warrior, 1)).toBe(false);
  });

  it("技能法力消耗：法力职业扣蓝且蓝不足时拒绝；非法力职业恒为 0", () => {
    const mage = createRun("mage");
    const fireball = mage.classDef.startSkill;
    expect(skillManaCostOf(mage, fireball)).toBe(0);
    const learned = { manaCost: 24 };
    const cost = skillManaCostOf(mage, learned);
    expect(cost).toBe(24);
    expect(canPayMana(mage, cost)).toBe(true);
    const before = mage.resource;
    expect(payMana(mage, cost)).toBe(true);
    expect(mage.resource).toBeCloseTo(before - cost);
    expect(canPayMana(mage, mage.resource + 1)).toBe(false);
    const remain = mage.resource;
    expect(payMana(mage, mage.resource + 1)).toBe(false);
    expect(mage.resource).toBe(remain);

    const warrior = createRun("warrior");
    expect(skillManaCostOf(warrior, learned)).toBe(0);
    expect(canPayMana(warrior, 999)).toBe(true);
    expect(payMana(warrior, 999)).toBe(true);
    expect(warrior.resource).toBe(0);
  });

  it("潜行者能量：开局满能量，按秒回复夹紧上限；扣 50 能量与不足拒绝；他职业无能量", () => {
    const rogue = createRun("rogue");
    expect(hasEnergyResource(rogue)).toBe(true);
    expect(rogue.energy).toBe(100);
    expect(energyRegenOf(rogue)).toBe(20);
    const fan = { energyCost: 50 };
    expect(skillEnergyCostOf(rogue, fan)).toBe(50);
    expect(canPayEnergy(rogue, 50)).toBe(true);
    expect(payEnergy(rogue, 50)).toBe(true);
    expect(rogue.energy).toBe(50);
    rogue.energy = 20;
    expect(canPayEnergy(rogue, 50)).toBe(false);
    expect(payEnergy(rogue, 50)).toBe(false);
    expect(rogue.energy).toBe(20);
    regenEnergy(rogue, 1.5);
    expect(rogue.energy).toBeCloseTo(50);
    regenEnergy(rogue, 999);
    expect(rogue.energy).toBe(100);
    regenEnergy(rogue, -5);
    expect(rogue.energy).toBe(100);

    const warrior = createRun("warrior");
    expect(hasEnergyResource(warrior)).toBe(false);
    expect(warrior.energy).toBe(0);
    expect(skillEnergyCostOf(warrior, fan)).toBe(0);
    expect(canPayEnergy(warrior, 999)).toBe(true);
    expect(payEnergy(warrior, 999)).toBe(true);
    regenEnergy(warrior, 5);
    expect(warrior.energy).toBe(0);
  });

  it("受击怒气按实际掉血比例折算：损失 100% 最大生命获得 200 怒气", () => {
    expect(RAGE_FROM_DAMAGE_FULL_HP).toBe(200);
    expect(rageFromDamageTaken(130, 130)).toBeCloseTo(200);
    expect(rageFromDamageTaken(65, 130)).toBeCloseTo(100);
    expect(rageFromDamageTaken(13, 130)).toBeCloseTo(20);
    expect(rageFromDamageTaken(0, 130)).toBe(0);
    expect(rageFromDamageTaken(-5, 130)).toBe(0);
    expect(rageFromDamageTaken(Number.NaN, 130)).toBe(0);
    expect(rageFromDamageTaken(10, 0)).toBe(0);
    expect(rageFromDamageTaken(999, 130)).toBeCloseTo(200);
  });

  it("技能怒气消耗：仅怒气职业扣怒气且不足时拒绝；他职业恒为 0", () => {
    const warrior = createRun("warrior");
    expect(hasRageResource(warrior)).toBe(true);
    const charge = { rageCost: 40 };
    expect(skillRageCostOf(warrior, charge)).toBe(40);
    warrior.resource = 39;
    expect(canPayRage(warrior, 40)).toBe(false);
    expect(payRage(warrior, 40)).toBe(false);
    expect(warrior.resource).toBe(39);
    warrior.resource = 55;
    expect(canPayRage(warrior, 40)).toBe(true);
    expect(payRage(warrior, 40)).toBe(true);
    expect(warrior.resource).toBeCloseTo(15);

    const mage = createRun("mage");
    expect(hasRageResource(mage)).toBe(false);
    expect(skillRageCostOf(mage, charge)).toBe(0);
    expect(skillRageGainOf(mage, { rageGain: 10 })).toBe(0);
    expect(canPayRage(mage, 999)).toBe(true);
    const before = mage.resource;
    expect(payRage(mage, 999)).toBe(true);
    expect(mage.resource).toBe(before);
    expect(skillRageGainOf(warrior, { rageGain: 10 })).toBe(10);
    expect(skillRageGainOf(warrior, {})).toBe(0);
  });

  it("狂怒旋风：怒气满 100 触发，半径 8 格 1 倍武器伤害，耗 40 怒气并进入 10 秒冷却（受 cooldownMul 缩短）", () => {
    expect(WARRIOR_FINISHER_RAGE_COST).toBe(40);
    expect(WARRIOR_FINISHER_COOLDOWN).toBe(10);
    expect(BALANCE.run.warriorFinisherRadius).toBe(8);
    expect(BALANCE.run.warriorFinisherDamageMul).toBe(1);
    const warrior = createRun("warrior");
    warrior.resource = 99;
    expect(canAutoCastFinisher(warrior)).toBe(false);
    expect(triggerAutoFinisher(warrior)).toBe(false);
    expect(warrior.resource).toBe(99);
    expect(warrior.finisherCooldown).toBe(0);

    warrior.resource = warrior.classDef.resource.max;
    warrior.time = 12.5;
    expect(canAutoCastFinisher(warrior)).toBe(true);
    expect(triggerAutoFinisher(warrior)).toBe(true);
    expect(warrior.resource).toBeCloseTo(60);
    expect(warrior.finisherCooldown).toBeCloseTo(10);
    expect(warrior.lastFinisherTime).toBe(12.5);
    expect(canAutoCastFinisher(warrior)).toBe(false);

    // 冷却期间怒气再次回满也不触发，冷却结束后才可再次自动释放
    warrior.resource = warrior.classDef.resource.max;
    expect(triggerAutoFinisher(warrior)).toBe(false);
    expect(warrior.resource).toBe(warrior.classDef.resource.max);
    tickFinisherCooldown(warrior, 9.5);
    expect(canAutoCastFinisher(warrior)).toBe(false);
    tickFinisherCooldown(warrior, 0.5);
    expect(warrior.finisherCooldown).toBe(0);
    expect(canAutoCastFinisher(warrior)).toBe(true);

    const hasted = createRun("warrior");
    hasted.modifiers.cooldownMul = 0.8;
    hasted.resource = hasted.classDef.resource.max;
    expect(triggerAutoFinisher(hasted)).toBe(true);
    expect(hasted.finisherCooldown).toBeCloseTo(8);

    const mage = createRun("mage");
    mage.finisherCooldown = 0;
    expect(canAutoCastFinisher(mage)).toBe(false);
    expect(triggerAutoFinisher(mage)).toBe(false);
  });

  it("初始技能主动冷却时长复用攻速 / 大招攻速公式", () => {
    const run = createRun("warrior");
    const skill = run.classDef.startSkill;
    expect(startSkillCooldownOf(run)).toBeCloseTo(skill.cooldown);
    run.modifiers.attackSpeedMul = 2;
    expect(startSkillCooldownOf(run)).toBeCloseTo(skill.cooldown / 2);
    const hunter = createRun("hunter");
    hunter.ultTimer = 8;
    expect(startSkillCooldownOf(hunter)).toBeCloseTo(
      hunter.classDef.startSkill.cooldown / 2,
    );
  });
});

describe("职业回蓝机制（唤醒 / 圣骑士普攻 / 牧师溢出治疗 / 回蓝宝珠）", () => {
  it("法师唤醒：施放进入 10 秒持续与 30 秒冷却，每秒回复 10% 最大生命与法力", () => {
    const run = createRun("mage");
    expect(canStartClassSkill(run)).toBe(true);
    run.hp = 10;
    run.resource = 0;
    expect(startClassSkill(run)).toBe(true);
    expect(run.classSkillTimer).toBe(10);
    expect(run.classSkillCooldown).toBeCloseTo(30);
    expect(canStartClassSkill(run)).toBe(false);
    expect(startClassSkill(run)).toBe(false);
    tickClassSkill(run, 1);
    expect(run.hp).toBeCloseTo(10 + run.maxHp * 0.1);
    expect(run.resource).toBeCloseTo(run.classDef.resource.max * 0.1);
    expect(run.classSkillTimer).toBeCloseTo(9);
    tickClassSkill(run, 9);
    expect(run.hp).toBeCloseTo(run.maxHp);
    expect(run.resource).toBeCloseTo(run.classDef.resource.max);
    expect(run.classSkillTimer).toBe(0);
    expect(classSkillRateMul(run)).toBe(1);
  });

  it("法师唤醒被攻击后 2 秒内效果减半，重复受击刷新，结束后恢复全速", () => {
    const run = createRun("mage");
    run.hp = 10;
    run.resource = 0;
    startClassSkill(run);
    expect(noteClassSkillPlayerHit(run)).toBe(true);
    expect(run.classSkillHalvedTimer).toBe(2);
    expect(classSkillRateMul(run)).toBeCloseTo(0.5);
    tickClassSkill(run, 1);
    expect(run.hp).toBeCloseTo(10 + run.maxHp * 0.05);
    expect(run.resource).toBeCloseTo(run.classDef.resource.max * 0.05);
    expect(run.classSkillHalvedTimer).toBeCloseTo(1);
    // 再次受击刷新为 2 秒并返回 false（不是首次进入减半）
    tickClassSkill(run, 0.5);
    expect(noteClassSkillPlayerHit(run)).toBe(false);
    expect(run.classSkillHalvedTimer).toBeCloseTo(2);
    // 走过 2 秒减半窗口后的 1 秒按全速回复
    const hpBefore = run.hp;
    const manaBefore = run.resource;
    tickClassSkill(run, 2);
    expect(run.classSkillHalvedTimer).toBeCloseTo(0);
    tickClassSkill(run, 1);
    expect(run.hp - hpBefore).toBeGreaterThan(run.maxHp * 0.05);
    expect(run.resource - manaBefore).toBeGreaterThan(
      run.classDef.resource.max * 0.05,
    );
    expect(classSkillRateMul(run)).toBe(1);
    tickClassSkill(run, 10);
    expect(run.classSkillTimer).toBe(0);
    expect(noteClassSkillPlayerHit(run)).toBe(false);
  });

  it("唤醒为法师专属：无固定职业技能的职业无法施放，且冷却吃 cooldownMul", () => {
    const warrior = createRun("warrior");
    expect(canStartClassSkill(warrior)).toBe(false);
    expect(startClassSkill(warrior)).toBe(false);
    tickClassSkill(warrior, 1);
    expect(noteClassSkillPlayerHit(warrior)).toBe(false);

    const mage = createRun("mage");
    mage.modifiers.cooldownMul = 0.8;
    expect(startClassSkill(mage)).toBe(true);
    expect(mage.classSkillCooldown).toBeCloseTo(30 * 0.8);
  });

  it("猎人向后跳跃：瞬发回复 10% 最大生命，10 秒冷却吃 cooldownMul，不进入持续状态", () => {
    const hunter = createRun("hunter");
    hunter.hp = hunter.maxHp * 0.5;
    expect(canStartClassSkill(hunter)).toBe(true);
    expect(startClassSkill(hunter)).toBe(true);
    expect(hunter.hp).toBeCloseTo(hunter.maxHp * 0.6, 6);
    expect(hunter.classSkillCooldown).toBeCloseTo(10, 8);
    expect(hunter.classSkillTimer).toBe(0);
    expect(hunter.classSkillCharges).toBe(0);
    expect(canStartClassSkill(hunter)).toBe(false);
    expect(startClassSkill(hunter)).toBe(false);

    hunter.classSkillCooldown = 0;
    hunter.hp = hunter.maxHp * 0.95;
    hunter.modifiers.cooldownMul = 0.5;
    expect(startClassSkill(hunter)).toBe(true);
    expect(hunter.hp).toBeCloseTo(hunter.maxHp, 6);
    expect(hunter.classSkillCooldown).toBeCloseTo(5, 8);
    expect(hunter.totalHealed).toBeCloseTo(
      hunter.maxHp * 0.1 + hunter.maxHp * 0.05,
      6,
    );
  });

  it("圣骑士普通攻击每次回复 5 点法力，夹紧上限；其他职业为 0", () => {
    expect(PALADIN_BASIC_ATTACK_MANA_GAIN).toBe(5);
    const paladin = createRun("paladin");
    paladin.resource = 10;
    expect(paladinBasicAttackManaGain(paladin)).toBe(5);
    expect(paladin.resource).toBe(15);
    paladin.resource = paladin.classDef.resource.max - 2;
    expect(paladinBasicAttackManaGain(paladin)).toBe(2);
    expect(paladin.resource).toBe(paladin.classDef.resource.max);
    const mage = createRun("mage");
    mage.resource = 10;
    expect(paladinBasicAttackManaGain(mage)).toBe(0);
    expect(mage.resource).toBe(10);
  });

  it("恶魔猎手战刃斩每次命中回复 1 点邪能，夹紧上限；其他职业为 0", () => {
    expect(DEMON_HUNTER_BASIC_ATTACK_MANA_GAIN).toBe(1);
    const dh = createRun("demon-hunter");
    dh.resource = 10;
    expect(demonHunterBasicAttackManaGain(dh)).toBe(1);
    expect(dh.resource).toBe(11);
    dh.resource = dh.classDef.resource.max;
    expect(demonHunterBasicAttackManaGain(dh)).toBe(0);
    expect(dh.resource).toBe(dh.classDef.resource.max);
    const paladin = createRun("paladin");
    paladin.resource = 10;
    expect(demonHunterBasicAttackManaGain(paladin)).toBe(0);
    expect(paladin.resource).toBe(10);
  });

  it("牧师溢出治疗按 100% 转化为法力，非牧师不转化；实际回复量仍计入 totalHealed", () => {
    const priest = createRun("priest");
    priest.hp = priest.maxHp - 10;
    priest.resource = 20;
    const healed = heal(priest, 35);
    expect(healed).toBe(10);
    expect(priest.hp).toBe(priest.maxHp);
    expect(priest.resource).toBeCloseTo(45);
    expect(priest.totalHealed).toBeCloseTo(10);
    // 满血时任何治疗全额转蓝
    heal(priest, 12);
    expect(priest.resource).toBeCloseTo(57);
    // 法力上限夹紧
    priest.resource = priest.classDef.resource.max - 3;
    heal(priest, 100);
    expect(priest.resource).toBe(priest.classDef.resource.max);

    const mage = createRun("mage");
    mage.hp = mage.maxHp;
    mage.resource = 20;
    heal(mage, 50);
    expect(mage.resource).toBe(20);
  });
});

describe("潜行者终结技增益（切割 / 烟幕 / 暗影步）", () => {
  it("切割攻速倍率按连击点线性提升，10 点达到 200%，受上限夹紧", () => {
    expect(sliceSpeedMultiplier(0)).toBe(1);
    expect(sliceSpeedMultiplier(5)).toBeCloseTo(1.5);
    expect(sliceSpeedMultiplier(10)).toBeCloseTo(2);
    expect(sliceSpeedMultiplier(10, 0.12, 2.2)).toBeCloseTo(2.2);
    expect(sliceSpeedMultiplier(99)).toBeCloseTo(2);
    expect(sliceSpeedMultiplier(-3)).toBe(1);
  });

  it("切割增益只加快初始普攻间隔，不改变可学习技能冷却；计时到期自动复位", () => {
    const run = createRun("rogue");
    const base = attackIntervalOf(run, run.classDef.startSkill);
    run.sliceTimer = 30;
    run.sliceSpeedMul = 2;
    expect(sliceAttackSpeedMul(run)).toBe(2);
    expect(attackIntervalOf(run, run.classDef.startSkill)).toBeCloseTo(
      base / 2,
    );
    expect(startSkillCooldownOf(run)).toBeCloseTo(base / 2);
    tickCombatBuffs(run, 10);
    expect(run.sliceTimer).toBeCloseTo(20);
    expect(sliceAttackSpeedMul(run)).toBe(2);
    tickCombatBuffs(run, 30);
    expect(run.sliceTimer).toBe(0);
    expect(run.sliceSpeedMul).toBe(1);
    expect(sliceAttackSpeedMul(run)).toBe(1);
    expect(attackIntervalOf(run, run.classDef.startSkill)).toBeCloseTo(base);
  });

  it("血刃增益：普攻伤害倍率与吸血比例生效，计时到期自动复位", () => {
    const run = createRun("rogue");
    expect(basicAttackDamageMul(run)).toBe(1);
    expect(basicAttackLifestealPct(run)).toBe(0);
    run.bloodTimer = 12;
    run.bloodDmgMul = 1.6;
    run.bloodHealPct = 0.1;
    run.bloodHealDmgPct = 0.1;
    expect(basicAttackDamageMul(run)).toBeCloseTo(1.6, 8);
    expect(basicAttackLifestealPct(run)).toBeCloseTo(0.1, 8);
    expect(bloodEdgeHealDamagePct(run)).toBeCloseTo(0.1, 8);
    tickCombatBuffs(run, 10);
    expect(run.bloodTimer).toBeCloseTo(2, 8);
    expect(basicAttackDamageMul(run)).toBeCloseTo(1.6, 8);
    expect(bloodEdgeHealDamagePct(run)).toBeCloseTo(0.1, 8);
    tickCombatBuffs(run, 3);
    expect(run.bloodTimer).toBe(0);
    expect(run.bloodDmgMul).toBe(1);
    expect(run.bloodHealPct).toBe(0);
    expect(run.bloodHealDmgPct).toBe(0);
    expect(basicAttackDamageMul(run)).toBe(1);
    expect(basicAttackLifestealPct(run)).toBe(0);
    expect(bloodEdgeHealDamagePct(run)).toBe(0);
  });

  it("血刃普攻吸血：按实际造成伤害的 10% 回血，满血溢出截断且未生效为 0", () => {
    const run = createRun("rogue");
    run.hp = 40;
    expect(applyBasicAttackLifesteal(run, 100)).toBe(0);
    run.bloodTimer = 12;
    run.bloodDmgMul = 1.6;
    run.bloodHealPct = 0.1;
    expect(applyBasicAttackLifesteal(run, 100)).toBeCloseTo(10, 8);
    expect(run.hp).toBeCloseTo(50, 8);
    run.hp = run.maxHp - 2;
    expect(applyBasicAttackLifesteal(run, 100)).toBeCloseTo(2, 8);
    expect(run.hp).toBe(run.maxHp);
    expect(applyBasicAttackLifesteal(run, 0)).toBe(0);
  });

  it("烟幕闪避按概率生效并消费玩法随机流；计时结束后不再生效", () => {
    const run = createRun("rogue");
    const rng = new Rng(7);
    expect(rollEvasion(run, rng)).toBe(false);
    run.evasionTimer = 4;
    run.evasionBonus = 0.5;
    const expected = new Rng(7).next() < 0.5;
    expect(rollEvasion(run, new Rng(7))).toBe(expected);
    run.evasionBonus = 1;
    expect(rollEvasion(run, new Rng(7))).toBe(true);
    tickCombatBuffs(run, 5);
    expect(run.evasionTimer).toBe(0);
    expect(run.evasionBonus).toBe(0);
    expect(rollEvasion(run, new Rng(7))).toBe(false);
  });

  it("潜行者近战闪避：常驻 10%，烟雾弹隐身结束后 4 秒内叠加至 60% 并到期复位", () => {
    const run = createRun("rogue");
    expect(meleeDodgeChanceOf(run)).toBeCloseTo(0.1);
    armPostStealthEvasion(run, 0.5, 4, true);
    run.stealthTimer = 4;
    tickCombatBuffs(run, 2);
    expect(run.stealthTimer).toBeCloseTo(2);
    expect(run.meleeEvasionTimer).toBe(0);
    expect(meleeDodgeChanceOf(run)).toBeCloseTo(0.1);
    tickCombatBuffs(run, 2);
    expect(run.stealthTimer).toBe(0);
    expect(run.pendingPostStealthEvasion).toBe(false);
    expect(run.meleeEvasionTimer).toBeCloseTo(4);
    expect(meleeDodgeChanceOf(run)).toBeCloseTo(0.6);
    expect(run.evasionTimer).toBe(0);

    const rngA = new Rng(11);
    const expected = new Rng(11).next() < 0.6;
    expect(rollMeleeEvasion(run, rngA)).toBe(expected);

    // 隐身被主动出手打破同样会启动窗口
    armPostStealthEvasion(run, 0.5, 4, true);
    run.stealthTimer = 0;
    run.meleeEvasionTimer = 0;
    run.meleeEvasionBonus = 0;
    tickCombatBuffs(run, 0.1);
    expect(run.meleeEvasionTimer).toBeCloseTo(4);
    expect(run.meleeEvasionBonus).toBeCloseTo(0.5);
    tickCombatBuffs(run, 4);
    expect(run.meleeEvasionTimer).toBe(0);
    expect(run.meleeEvasionBonus).toBe(0);
    expect(meleeDodgeChanceOf(run)).toBeCloseTo(0.1);

    // 无窗口时仍有常驻 10% 基础闪避
    const rngB = new Rng(23);
    const baseExpected = new Rng(23).next() < 0.1;
    expect(rollMeleeEvasion(run, rngB)).toBe(baseExpected);
  });

  it("暗影步必暴击标记只能消费一次；残影计时到期清零", () => {
    const run = createRun("rogue");
    expect(consumeGuaranteedCrit(run)).toBe(false);
    run.guaranteedCrit = true;
    expect(consumeGuaranteedCrit(run)).toBe(true);
    expect(run.guaranteedCrit).toBe(false);
    expect(consumeGuaranteedCrit(run)).toBe(false);
    run.decoyTimer = 2;
    tickCombatBuffs(run, 1.5);
    expect(run.decoyTimer).toBeCloseTo(0.5);
    tickCombatBuffs(run, 1);
    expect(run.decoyTimer).toBe(0);
  });
});

describe("开局种子与表现随机流隔离", () => {
  it("消费 fxRng 不会改变 gameplay rng 的序列", () => {
    const a = createRun("mage", 12345);
    const b = createRun("mage", 12345);
    for (let i = 0; i < 200; i++) {
      b.fxRng.next();
      b.fxRng.range(-1, 1);
    }
    for (let i = 0; i < 50; i++) {
      expect(a.rng.next()).toBe(b.rng.next());
    }
    // 同种子的表现流自身可复现，且独立推进
    const c = createRun("mage", 12345);
    expect(c.fxRng.next()).toBe(createRun("mage", 12345).fxRng.next());
  });

  it("randomRunSeed 生成非零 uint32，URL seed 参数严格校验", () => {
    expect(randomRunSeed(() => 0)).toBe(1);
    expect(randomRunSeed(() => 0.5)).toBe(0x8000_0000);
    expect(randomRunSeed(() => 0.999999)).toBeGreaterThan(0);
    expect(parseRunSeedParam("12345")).toBe(12345);
    expect(parseRunSeedParam("4294967295")).toBe(0xffff_ffff);
    expect(parseRunSeedParam("0")).toBeNull();
    expect(parseRunSeedParam("-2")).toBeNull();
    expect(parseRunSeedParam("abc")).toBeNull();
    expect(parseRunSeedParam("4294967296")).toBeNull();
    expect(parseRunSeedParam(null)).toBeNull();
  });

  it("终结技 HUD 闪光随时长从 1 衰减到 0", () => {
    const run = createRun("warrior");
    expect(finisherFlashRatio(run)).toBe(0);
    run.lastFinisherTime = run.time;
    expect(finisherFlashRatio(run)).toBe(1);
    run.time += FINISHER_FLASH_DURATION / 2;
    expect(finisherFlashRatio(run)).toBeCloseTo(0.5);
    run.time += FINISHER_FLASH_DURATION;
    expect(finisherFlashRatio(run)).toBe(0);
  });
});

describe("重抽次数", () => {
  it("每局初始 2 次重抽，用完后不可再重抽", () => {
    const run = createRun("mage");
    expect(run.rerollsLeft).toBe(2);
    expect(canReroll(run)).toBe(true);
    expect(spendReroll(run)).toBe(true);
    expect(run.rerollsLeft).toBe(1);
    expect(spendReroll(run)).toBe(true);
    expect(run.rerollsLeft).toBe(0);
    expect(canReroll(run)).toBe(false);
    expect(spendReroll(run)).toBe(false);
    expect(run.rerollsLeft).toBe(0);
  });

  it("grantRerolls 增加次数并受 REROLLS_CAP 夹紧", () => {
    const run = createRun("mage");
    expect(grantRerolls(run, 3)).toBe(3);
    expect(run.rerollsLeft).toBe(5);
    expect(grantRerolls(run, 100)).toBe(REROLLS_CAP - 5);
    expect(run.rerollsLeft).toBe(REROLLS_CAP);
  });
});

describe("玩家减速（取最强不叠乘）", () => {
  it("技能与区域两槽独立计时、全局取最强且上限 30%，强效果过期后回落到弱效果", () => {
    const run = createRun("mage");
    const base = run.classDef.moveSpeed;
    applyPlayerSlow(run, 0.15, 1.5, "skill");
    expect(run.slowTimer).toBeCloseTo(1.5);
    expect(moveSpeedOf(run)).toBeCloseTo(base * 0.85);

    applyPlayerSlow(run, 0.5, 0.4, "zone");
    expect(moveSpeedOf(run)).toBeCloseTo(base * 0.7);

    tickCombatBuffs(run, 0.4);
    expect(moveSpeedOf(run)).toBeCloseTo(base * 0.85);
    tickCombatBuffs(run, 2.0);
    expect(run.slowTimer).toBe(0);
    expect(run.slowZoneTimer).toBe(0);
    expect(moveSpeedOf(run)).toBeCloseTo(base);
  });
});

describe("回归：减速覆盖与非有限输入保护", () => {
  it("同一减速槽内施加更弱减速时保留当前更强倍率，不削弱已有减速", () => {
    const run = createRun("mage");
    const base = run.classDef.moveSpeed;
    applyPlayerSlow(run, 0.3, 1.2, "skill");
    applyPlayerSlow(run, 0.1, 0.5, "skill");
    expect(moveSpeedOf(run)).toBeCloseTo(base * 0.7);
    applyPlayerSlow(run, 0.15, 0.2, "skill");
    expect(moveSpeedOf(run)).toBeCloseTo(base * 0.7);
  });

  it("addXp / applyDamage / heal 拒绝 NaN 与 Infinity，避免污染单局状态或死循环", () => {
    const run = createRun("warrior");
    const level = run.level;
    expect(addXp(run, Number.NaN)).toBe(0);
    expect(addXp(run, Number.POSITIVE_INFINITY)).toBe(0);
    expect(run.level).toBe(level);
    expect(Number.isFinite(run.xp)).toBe(true);
    applyDamage(run, Number.NaN);
    expect(Number.isFinite(run.hp)).toBe(true);
    heal(run, Number.POSITIVE_INFINITY);
    expect(run.hp).toBe(run.maxHp);
  });

  it("通用护盾授予统一走最大生命 60% 上限并刷新到较长持续时间", () => {
    const run = createRun("warrior");
    grantShield(run, 0.5, 4);
    expect(run.shield).toBeCloseTo(run.maxHp * 0.5);
    grantShield(run, 0.3, 2);
    expect(run.shield).toBeCloseTo(run.maxHp * 0.6);
    expect(run.shieldTimer).toBe(4);
  });
});

describe("回归：限时增益合并与非有限 dt 防护", () => {
  it("隐身结束闪避增益不拼接不同倍率与时长", () => {
    expect(mergeTimedBonusBuff(1, 0.5, 4, 0.3)).toEqual({
      timer: 1,
      bonus: 0.5,
    });
    expect(mergeTimedBonusBuff(1, 0.3, 4, 0.5)).toEqual({
      timer: 4,
      bonus: 0.5,
    });
    expect(mergeTimedBonusBuff(1, 0.5, 4, 0.5)).toEqual({
      timer: 4,
      bonus: 0.5,
    });
    const run = createRun("rogue");
    run.meleeEvasionTimer = 1;
    run.meleeEvasionBonus = 0.5;
    run.pendingPostStealthEvasion = true;
    run.pendingPostStealthEvasionDuration = 4;
    run.pendingPostStealthEvasionBonus = 0.3;
    run.pendingPostStealthEvasionMeleeOnly = true;
    tickCombatBuffs(run, 0.1);
    expect(run.meleeEvasionTimer).toBeCloseTo(0.9, 6);
    expect(run.meleeEvasionBonus).toBeCloseTo(0.5, 6);
  });

  it("NaN dt 不污染终结技冷却与战斗增益计时", () => {
    const run = createRun("warrior");
    run.finisherCooldown = 5;
    tickFinisherCooldown(run, Number.NaN);
    expect(run.finisherCooldown).toBe(5);
    run.sliceTimer = 5;
    run.bloodTimer = 5;
    tickCombatBuffs(run, Number.NaN);
    expect(run.sliceTimer).toBe(5);
    expect(run.bloodTimer).toBe(5);
  });
});

describe("回归：完美闪避窗口与额外无敌解耦", () => {
  it("残影/不朽等带来的额外长无敌不会延长本次冲刺的完美闪避窗口", () => {
    const run = createRun("rogue");
    run.invuln = 2.5;
    armPerfectDodge(run);
    tickPerfectDodge(run, DASH_INVULN_DURATION * 0.5);
    expect(resolvePerfectDodge(run)).not.toBeNull();
    armPerfectDodge(run);
    tickPerfectDodge(run, DASH_INVULN_DURATION + 0.05);
    expect(run.perfectDodgeArmed).toBe(false);
    expect(resolvePerfectDodge(run)).toBeNull();
  });
});
