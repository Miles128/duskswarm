import { describe, expect, it } from "vitest";
import {
  MELEE_AUTO_ATTACK_RANGE_LIMIT,
  attackReachOf,
  getClass,
} from "./classes";
import {
  LEARNABLE_SKILLS,
  MAX_LEARNED_SKILLS,
  learnSkill,
  poolSkillsOf,
} from "./skills";
import {
  applyDamage,
  armPerfectDodge,
  canAutoCastFinisher,
  canStartClassSkill,
  consumeEarthShieldOnHit,
  createRun,
  damageTakenMul,
  finisherCooldownBaseOf,
  finisherResourceCostOf,
  armFelEmpower,
  consumeFelEmpower,
  damageReflectAmount,
  grantDamageReflect,
  hasEarthShield,
  isChannelingSkill,
  isChannelingUlt,
  tickCombatBuffs,
  monkUltReflectDamage,
  moveSpeedOf,
  rageRegenOf,
  regenRage,
  resolvePerfectDodge,
  startClassSkill,
  tickMonkUltDrink,
  tickMonkUltDrinkInPlace,
  tickUltAndShieldTimers,
  triggerAutoFinisher,
  ultAttackSpeedMul,
  ultCooldownRecoveryMul,
  ultCritBonus,
  ultDamageReflectPct,
  ultDamageTakenMul,
  ultMoveSpeedMul,
} from "./run";
import { pickCard } from "./cards";
import { applyDemonHunterKillTalents, applyMonkComboHeal } from "./talents";
import {
  estimateLearnableSkillDps,
  estimateStartSkillSingleTargetDpsAt,
  skillModelCooldown,
} from "./mastery";
import { getLearnableSkill, type LearnableSkillDef } from "./skills";
import { BALANCE } from "./balance";

describe("回归：气劲爆发连击倍率与恶魔猎手暴击模型", () => {
  it("气劲爆发连击增伤进入技能模型（5 点真气 2 倍伤害）", () => {
    const chi = getLearnableSkill("chi-burst")!;
    const noCombo: LearnableSkillDef = {
      ...chi,
      comboConsume: false,
      comboDmgPerPoint: 0,
    };
    const expected = 1 + BALANCE.mastery.comboConsumeModelPoints * 0.2;
    expect(
      estimateLearnableSkillDps(chi, 0) / estimateLearnableSkillDps(noCombo, 0),
    ).toBeCloseTo(expected, 5);
  });

  it("恶魔猎手初始技能单目标期望计入 +5% 暴击被动", () => {
    const dh = getClass("demon-hunter");
    const withPassive = estimateStartSkillSingleTargetDpsAt(
      dh.startSkill,
      "demon-hunter",
      0,
      2,
      0.34,
    );
    const baseline = estimateStartSkillSingleTargetDpsAt(
      dh.startSkill,
      "warrior",
      0,
      2,
      0.34,
    );
    const baseCrit = BALANCE.run.baseCritChance;
    const critDmg = BALANCE.run.baseCritDmgMul;
    const expected =
      (1 +
        (baseCrit + BALANCE.run.classPassives.demonHunterCritChanceAdd) *
          (critDmg - 1)) /
      (1 + baseCrit * (critDmg - 1));
    expect(withPassive / baseline).toBeCloseTo(expected, 6);
  });
});

describe("新职业（萨满 / 恶魔猎手 / 武僧）纯逻辑规则", () => {
  it("三职业基础、资源与近战初始射程规则正确", () => {
    const shaman = getClass("shaman");
    expect(shaman.resource.kind).toBe("rage");
    expect(shaman.resource.name).toBe("漩涡值");
    expect(shaman.resource.max).toBe(100);
    expect(shaman.resource.finisherName).toBe("元素过载");
    expect(shaman.startSkill.kind).toBe("strike");
    expect(shaman.startSkill.range).toBeLessThan(MELEE_AUTO_ATTACK_RANGE_LIMIT);
    expect(shaman.classSkill?.name).toBe("大地护盾");

    const dh = getClass("demon-hunter");
    expect(dh.resource.kind).toBe("mana");
    expect(dh.resource.name).toBe("邪能");
    expect(dh.resource.regen).toBe(5);
    expect(dh.startSkill.kind).toBe("cone");
    expect(dh.startSkill.range).toBeLessThan(MELEE_AUTO_ATTACK_RANGE_LIMIT);

    const monk = getClass("monk");
    expect(monk.resource.kind).toBe("combo");
    expect(monk.resource.name).toBe("真气");
    expect(monk.resource.max).toBe(5);
    expect(monk.startSkill.comboGain).toBe(1);
    expect(monk.startSkill.range).toBeLessThan(MELEE_AUTO_ATTACK_RANGE_LIMIT);
    expect(monk.energy).toBeUndefined();

    for (const id of ["shaman", "demon-hunter", "monk"] as const) {
      expect(poolSkillsOf(id)).toHaveLength(5);
      expect(poolSkillsOf(id).filter((s) => s.role === "burst")).toHaveLength(
        1,
      );
      expect(poolSkillsOf(id).filter((s) => s.role === "aoe")).toHaveLength(4);
      expect(getClass(id).ultimate.cooldown).toBe(40);
    }
  });

  it("职业技能池资源与射程约束：武僧射程 ≤8 且可耗真气，萨满普攻近战且技能以远程为主，恶魔猎手耗邪能", () => {
    for (const s of poolSkillsOf("monk")) {
      expect(attackReachOf(s)).toBeLessThanOrEqual(8);
    }
    const shamanPool = poolSkillsOf("shaman");
    expect(shamanPool.filter((s) => attackReachOf(s) >= 8).length).toBe(3);
    const quake = getLearnableSkill("earthquake")!;
    expect(quake.name).toBe("大地震裂");
    expect(quake.kind).toBe("nova");
    expect(quake.aoeRadius).toBe(6);
    expect(quake.knockback).toBe(4);
    expect(quake.rageGain).toBe(14);
    const whirl = getLearnableSkill("whirl-kick")!;
    expect(whirl.kind).toBe("nova");
    expect(whirl.aoeRadius).toBe(5);
    expect(whirl.groundDuration).toBe(3);
    expect(whirl.groundFollowPlayer).toBe(true);
    expect(whirl.channeled).toBe(true);
    expect(whirl.comboGain).toBe(1);
    const beacon = getLearnableSkill("holy-beacon")!;
    expect(beacon.name).toBe("圣光道标");
    expect(beacon.classId).toBe("paladin");
    expect(beacon.inPool).toBe(true);
    expect(getLearnableSkill("holy-lance")!.inPool).toBe(false);
    expect(beacon.kind).toBe("call");
    expect(beacon.count).toBe(6);
    expect(beacon.duration).toBeCloseTo(2.5, 6);
    expect(beacon.aoeRadius).toBeCloseTo(1.8, 6);
    expect(beacon.scatterRadius).toBeCloseTo(2.8, 6);
    expect(beacon.manaCost).toBe(18);
    expect(beacon.awaken.desc).toContain("额外落下 3 枚");
    expect(beacon.groupDpsFactor).toBeGreaterThanOrEqual(1.6);
    expect(beacon.groupDpsFactor).toBeLessThanOrEqual(3);
    for (const s of shamanPool) {
      expect((s.rageGain ?? 0) > 0 || (s.rageCost ?? 0) > 0).toBe(true);
      expect(s.manaCost ?? 0).toBe(0);
    }
    for (const s of poolSkillsOf("demon-hunter")) {
      expect(s.manaCost ?? 0).toBeGreaterThan(0);
    }
    for (const s of LEARNABLE_SKILLS) {
      if (!s.comboConsume) continue;
      const clsId = s.classId;
      expect(
        clsId === "general" || getClass(clsId).resource.kind === "combo",
      ).toBe(true);
    }
    for (const id of ["shaman", "demon-hunter", "monk"] as const) {
      const run = createRun(id);
      for (const s of poolSkillsOf(id)) {
        learnSkill(run, s.id);
        expect(run.learnedSkills, s.id).toContain(s.id);
      }
      expect(run.learnedSkills).toHaveLength(5);
      expect(run.learnedSkills.length).toBeLessThanOrEqual(MAX_LEARNED_SKILLS);
    }
  });

  it("职业被动写入 Modifiers：萨满每秒回 1 点漩涡值、恶魔猎手近战闪避与暴击、轻身移速与冲刺冷却", () => {
    const shaman = createRun("shaman");
    expect(shaman.modifiers.bounceDmgMul).toBe(1);
    expect(shaman.modifiers.rageRegenAdd).toBeCloseTo(1, 8);
    expect(rageRegenOf(shaman)).toBeCloseTo(1, 8);
    expect(shaman.modifiers.dashCooldownMul).toBe(1);
    shaman.resource = 0;
    regenRage(shaman, 5);
    expect(shaman.resource).toBeCloseTo(5, 8);

    const dh = createRun("demon-hunter");
    expect(dh.modifiers.damageMul).toBeCloseTo(1, 8);
    expect(dh.modifiers.critChance).toBeCloseTo(0.1, 8);
    expect(dh.modifiers.meleeDodgeChance).toBeCloseTo(0.05, 8);

    const rogue = createRun("rogue");
    expect(rogue.modifiers.meleeDodgeChance).toBeCloseTo(0.1, 8);

    const monk = createRun("monk");
    expect(monk.modifiers.moveSpeedMul).toBeCloseTo(1.08, 8);
    expect(monk.modifiers.dashCooldownMul).toBeCloseTo(0.8, 8);

    const warrior = createRun("warrior");
    expect(warrior.modifiers.bounceDmgMul).toBe(1);
    expect(warrior.modifiers.dashCooldownMul).toBe(1);
  });

  it("萨满自动终结技：满 100 漩涡值触发，扣 100 并进入 8 秒冷却（吃 cooldownMul）", () => {
    const run = createRun("shaman");
    run.resource = 99;
    expect(canAutoCastFinisher(run)).toBe(false);
    expect(triggerAutoFinisher(run)).toBe(false);

    run.resource = 100;
    expect(finisherResourceCostOf(run)).toBe(100);
    expect(finisherCooldownBaseOf(run)).toBe(8);
    expect(canAutoCastFinisher(run)).toBe(true);
    expect(triggerAutoFinisher(run)).toBe(true);
    expect(run.resource).toBe(0);
    expect(run.finisherCooldown).toBeCloseTo(8, 8);

    const hasteRun = createRun("shaman");
    hasteRun.resource = 100;
    hasteRun.modifiers.cooldownMul = 0.5;
    expect(triggerAutoFinisher(hasteRun)).toBe(true);
    expect(hasteRun.finisherCooldown).toBeCloseTo(4, 8);

    const warrior = createRun("warrior");
    expect(finisherResourceCostOf(warrior)).toBe(40);
    expect(finisherCooldownBaseOf(warrior)).toBe(10);
  });

  it("大招增益派生函数：萨满嗜血、恶魔猎手变形（移速 ×1.25）、武僧烈酒豪饮仅在 ultTimer 内生效", () => {
    const shaman = createRun("shaman");
    const baseMove = moveSpeedOf(shaman);
    expect(ultMoveSpeedMul(shaman)).toBe(1);
    shaman.ultTimer = shaman.classDef.ultimate.duration;
    expect(ultAttackSpeedMul(shaman)).toBeCloseTo(1.8, 8);
    expect(ultMoveSpeedMul(shaman)).toBeCloseTo(1.25, 8);
    expect(ultCooldownRecoveryMul(shaman)).toBeCloseTo(1.2, 8);
    expect(moveSpeedOf(shaman)).toBeCloseTo(baseMove * 1.25, 8);
    shaman.ultTimer = 0;
    expect(ultMoveSpeedMul(shaman)).toBe(1);

    const dh = createRun("demon-hunter");
    const baseDhMove = moveSpeedOf(dh);
    dh.ultTimer = dh.classDef.ultimate.duration;
    expect(ultAttackSpeedMul(dh)).toBeCloseTo(1.5, 8);
    expect(ultCritBonus(dh)).toBeCloseTo(0.15, 8);
    expect(ultMoveSpeedMul(dh)).toBeCloseTo(1.25, 8);
    expect(moveSpeedOf(dh)).toBeCloseTo(baseDhMove * 1.25, 8);
    expect(ultDamageTakenMul(dh)).toBeCloseTo(0.75, 8);
    dh.ultTimer = 0;
    expect(ultDamageTakenMul(dh)).toBe(1);

    const monk = createRun("monk");
    monk.ultTimer = monk.classDef.ultimate.duration;
    expect(monk.classDef.ultimate.name).toBe("烈酒豪饮");
    expect(ultAttackSpeedMul(monk)).toBe(1);
    expect(ultDamageTakenMul(monk)).toBeCloseTo(0.5, 8);
    expect(ultCooldownRecoveryMul(monk)).toBe(1);
  });

  it("萨满大地护盾：6 层、10 秒冷却、减伤 20%、每次受击消耗 1 层并回复 5% 最大生命", () => {
    const run = createRun("shaman");
    expect(canStartClassSkill(run)).toBe(true);
    expect(damageTakenMul(run)).toBe(1);
    expect(startClassSkill(run)).toBe(true);
    expect(run.classSkillCooldown).toBeCloseTo(10, 8);
    expect(run.classSkillCharges).toBe(6);
    expect(hasEarthShield(run)).toBe(true);
    expect(damageTakenMul(run)).toBeCloseTo(0.8, 8);
    expect(canStartClassSkill(run)).toBe(false);

    run.hp = 50;
    const before = run.hp;
    const res = consumeEarthShieldOnHit(run);
    expect(res?.chargesLeft).toBe(5);
    expect(res?.healed).toBeCloseTo(run.maxHp * 0.05, 8);
    expect(run.hp).toBeCloseTo(before + run.maxHp * 0.05, 8);
    // 扣层后仍有护盾，6 次后耗尽并恢复原承伤
    for (let i = 0; i < 5; i++) consumeEarthShieldOnHit(run);
    expect(run.classSkillCharges).toBe(0);
    expect(hasEarthShield(run)).toBe(false);
    expect(damageTakenMul(run)).toBe(1);

    // 冷却完毕可刷新回 6 层，实际伤害按减伤结算
    run.classSkillCooldown = 0;
    expect(startClassSkill(run)).toBe(true);
    expect(run.classSkillCharges).toBe(6);
    run.hp = run.maxHp;
    expect(applyDamage(run, 100)).toBeCloseTo(80, 6);
    expect(run.hp).toBeCloseTo(run.maxHp - 80, 6);
  });

  it("萨满天赋卡「大地守护 / 大地共鸣 / 雷鸣新生」与恶魔猎手天赋卡生效", () => {
    const shaman = createRun("shaman");
    pickCard(shaman, "talent-shaman-earth-ward");
    pickCard(shaman, "talent-shaman-earth-resonance");
    pickCard(shaman, "talent-shaman-storm-renewal");
    pickCard(shaman, "talent-shaman-conduction");
    startClassSkill(shaman);
    expect(damageTakenMul(shaman)).toBeCloseTo(0.8 * 0.9, 8);
    shaman.hp = shaman.maxHp * 0.5;
    const res = consumeEarthShieldOnHit(shaman);
    expect(res?.healed).toBeCloseTo(shaman.maxHp * 0.065, 8);
    expect(shaman.modifiers.shamanEarthDamageBonus).toBeCloseTo(0.12, 8);
    expect(shaman.modifiers.shamanFinisherHealPct).toBeCloseTo(0.06, 8);
    expect(shaman.modifiers.critDotPct).toBeCloseTo(0.25, 8);
    expect(shaman.modifiers.critDotDur).toBe(4);

    const dh = createRun("demon-hunter");
    pickCard(dh, "talent-demon-hunter-fel-carapace");
    pickCard(dh, "talent-demon-hunter-soul-harvest");
    pickCard(dh, "talent-demon-hunter-evasive-leap");
    pickCard(dh, "talent-demon-hunter-relentless-hunt");
    expect(dh.modifiers.dhTransformHealPct).toBeCloseTo(0.15, 8);
    expect(dh.modifiers.dhKillHealPct).toBeCloseTo(0.02, 8);
    expect(dh.modifiers.dhDashShieldPct).toBeCloseTo(0.08, 8);
    expect(dh.modifiers.dhKillUltCdCut).toBeCloseTo(1.5, 8);
    dh.ultTimer = dh.classDef.ultimate.duration;
    expect(ultDamageTakenMul(dh)).toBeCloseTo(0.75 * 0.8, 8);
    dh.hp = dh.maxHp * 0.5;
    dh.ultCooldown = 20;
    const killRes = applyDemonHunterKillTalents(dh);
    expect(killRes.healed).toBeCloseTo(dh.maxHp * 0.02, 8);
    expect(killRes.ultCdCut).toBeCloseTo(1.5, 8);
    expect(dh.ultCooldown).toBeCloseTo(18.5, 8);

    const monk = createRun("monk");
    pickCard(monk, "talent-monk-drunk-guard");
    pickCard(monk, "talent-monk-breath");
    pickCard(monk, "talent-monk-iron-step");
    pickCard(monk, "talent-monk-flowing-dodge");
    expect(monk.modifiers.monkShieldDr).toBeCloseTo(0.12, 8);
    expect(monk.modifiers.monkComboHealPct).toBeCloseTo(0.01, 8);
    expect(monk.modifiers.dashGuardDuration).toBe(2);
    expect(monk.modifiers.dashGuardDr).toBeCloseTo(0.2, 8);
    expect(monk.modifiers.perfectDodgeExtraHealPct).toBeCloseTo(0.05, 8);
    expect(monk.modifiers.perfectDodgeExtraResource).toBe(1);
    monk.hp = monk.maxHp * 0.5;
    expect(applyMonkComboHeal(monk, 3)).toBeCloseTo(monk.maxHp * 0.03, 8);
    monk.dashGuardTimer = 2;
    monk.hp = monk.maxHp;
    const hpBeforeGuard = monk.hp;
    expect(applyDamage(monk, 100)).toBeCloseTo(80, 6);
    expect(monk.hp).toBeCloseTo(hpBeforeGuard - 80, 6);
    monk.shield = 10;
    expect(damageTakenMul(monk)).toBeCloseTo(0.8 * 0.88, 8);
    // 完美闪避额外回血与真气
    monk.evasionBonus = 0;
    armPerfectDodge(monk);
    const beforeDodge = monk.hp;
    const dodge = resolvePerfectDodge(monk);
    expect(dodge?.healed).toBeCloseTo(
      Math.min(monk.maxHp - beforeDodge, monk.maxHp * 0.1),
      6,
    );
    expect(monk.dashCooldown).toBe(0);
  });

  it("武僧大招烈酒豪饮：原地引导 6 秒减伤 50%、反弹 50% 承伤、每秒回复 15% 最大生命（共 90%）、满血溢出转护盾（上限 60%）", () => {
    const run = createRun("monk");
    expect(run.classDef.ultimate.duration).toBe(6);
    run.hp = run.maxHp * 0.5;
    run.ultTimer = 6;
    expect(isChannelingUlt(run)).toBe(true);
    expect(ultDamageReflectPct(run)).toBeCloseTo(0.5, 8);
    expect(monkUltReflectDamage(run, 100)).toBeCloseTo(50, 8);
    const low = tickMonkUltDrink(run, 1);
    expect(low.healed).toBeCloseTo(run.maxHp * 0.15, 6);
    expect(low.shieldGained).toBe(0);
    expect(run.hp).toBeCloseTo(run.maxHp * 0.65, 6);

    run.hp = run.maxHp;
    run.shield = 0;
    run.shieldTimer = 0;
    const full = tickMonkUltDrink(run, 1);
    expect(full.healed).toBe(0);
    expect(full.shieldGained).toBeCloseTo(run.maxHp * 0.15, 6);
    expect(run.shieldTimer).toBe(0);
    // 连续引导满 6 秒护盾封顶 60% 最大生命
    for (let i = 0; i < 6; i++) tickMonkUltDrink(run, 1);
    expect(run.shield).toBeCloseTo(run.maxHp * 0.6, 6);

    const tanky = createRun("monk");
    tanky.ultTimer = 6;
    tanky.hp = tanky.maxHp;
    // 100 点原始伤害经大招减伤后实际承伤 50，再按承伤的 50% 反弹 25
    expect(applyDamage(tanky, 100)).toBeCloseTo(50, 6);
    expect(monkUltReflectDamage(tanky, 50)).toBeCloseTo(25, 6);
    // 护盾吸收同样计入实际承伤，反弹按扣血 + 护盾损失之和计算
    tanky.hp = tanky.maxHp;
    tanky.shield = 10;
    const beforeTotal = tanky.hp + tanky.shield;
    applyDamage(tanky, 100);
    const received = beforeTotal - (tanky.hp + tanky.shield);
    expect(received).toBeCloseTo(50, 6);
    expect(tanky.shield).toBe(0);
    expect(monkUltReflectDamage(tanky, received)).toBeCloseTo(25, 6);
    expect(monkUltReflectDamage(tanky, 0)).toBe(0);
    expect(monkUltReflectDamage(tanky, Number.NaN)).toBe(0);

    const warrior = createRun("warrior");
    warrior.ultTimer = 6;
    expect(ultDamageReflectPct(warrior)).toBe(0);
    expect(monkUltReflectDamage(warrior, 100)).toBe(0);

    // 非大招期间不触发，也不锁定行动
    tanky.ultTimer = 0;
    expect(ultDamageReflectPct(tanky)).toBe(0);
    expect(monkUltReflectDamage(tanky, 100)).toBe(0);
    expect(isChannelingUlt(tanky)).toBe(false);
    expect(isChannelingUlt(createRun("warrior"))).toBe(false);
    expect(tickMonkUltDrink(tanky, 1)).toEqual({ healed: 0, shieldGained: 0 });
  });

  it("盾反短时反射与邪能冲锋强化窗口计时", () => {
    const warrior = createRun("warrior");
    grantDamageReflect(warrior, 1, 1.5);
    expect(damageReflectAmount(warrior, 100)).toBeCloseTo(100, 8);
    tickCombatBuffs(warrior, 1);
    expect(warrior.damageReflectTimer).toBeCloseTo(0.5, 8);
    expect(damageReflectAmount(warrior, 80)).toBeCloseTo(80, 8);
    tickCombatBuffs(warrior, 0.6);
    expect(warrior.damageReflectTimer).toBe(0);
    expect(warrior.damageReflectPct).toBe(0);
    expect(damageReflectAmount(warrior, 80)).toBe(0);
    grantDamageReflect(warrior, Number.NaN, 2);
    expect(warrior.damageReflectTimer).toBe(0);

    const dh = createRun("demon-hunter");
    armFelEmpower(dh, 4);
    expect(dh.felEmpowerTimer).toBe(4);
    expect(consumeFelEmpower(dh)).toBe(true);
    expect(consumeFelEmpower(dh)).toBe(false);
    armFelEmpower(dh, 4);
    tickCombatBuffs(dh, 4.1);
    expect(dh.felEmpowerTimer).toBe(0);
    expect(consumeFelEmpower(dh)).toBe(false);
  });

  it("引导类技能计时：旋风腿引导 3 秒内普通攻击停止，计时归零后恢复", () => {
    const run = createRun("monk");
    expect(isChannelingSkill(run)).toBe(false);
    run.channelTimer = 3;
    expect(isChannelingSkill(run)).toBe(true);
    tickCombatBuffs(run, 1.5);
    expect(run.channelTimer).toBeCloseTo(1.5, 8);
    expect(isChannelingSkill(run)).toBe(true);
    tickCombatBuffs(run, 2);
    expect(run.channelTimer).toBe(0);
    expect(isChannelingSkill(run)).toBe(false);
    tickCombatBuffs(run, Number.NaN);
    expect(run.channelTimer).toBe(0);
  });

  it("武僧烈酒豪饮结束（大招计时归零）后溢出护盾永久保留，其他限时护盾照常衰减", () => {
    const run = createRun("monk");
    run.ultTimer = 6;
    run.hp = run.maxHp;
    const dt = 0.1;
    for (let i = 0; i < 30; i++) {
      tickMonkUltDrinkInPlace(run, dt);
      tickUltAndShieldTimers(run, dt);
    }
    expect(run.shield).toBeGreaterThan(0);
    expect(run.ultTimer).toBeGreaterThan(0);
    // 继续推进到大招结束：溢出护盾不随大招结束消失，且不受限时护盾计时影响
    for (let i = 0; i < 100; i++) {
      tickMonkUltDrinkInPlace(run, dt);
      tickUltAndShieldTimers(run, dt);
    }
    expect(run.ultTimer).toBe(0);
    expect(run.shield).toBeGreaterThan(0);
    expect(run.shieldTimer).toBe(0);
    const kept = run.shield;
    tickUltAndShieldTimers(run, 10);
    expect(run.shield).toBeCloseTo(kept, 8);
    // 受到伤害先扣护盾，剩余护盾继续保留
    applyDamage(run, 20);
    expect(run.shield).toBeCloseTo(kept - 20, 6);

    // 限时护盾仍按自身计时衰减
    const warrior = createRun("warrior");
    warrior.ultTimer = 0.5;
    warrior.shield = 40;
    warrior.shieldTimer = 5;
    tickUltAndShieldTimers(warrior, 1);
    expect(warrior.ultTimer).toBe(0);
    expect(warrior.shield).toBe(40);
    expect(warrior.shieldTimer).toBeCloseTo(4, 8);
  });

  it("连击等效冷却按本职业普攻间隔折算，萨满弹射技能模型不再额外乘被动倍率", () => {
    expect(
      skillModelCooldown({
        cooldown: 8.5,
        comboConsume: true,
        classId: "monk",
      }),
    ).toBeCloseTo(8.5, 8);
    expect(
      skillModelCooldown({ cooldown: 0, comboConsume: true, classId: "monk" }),
    ).toBeCloseTo(5 * getClass("monk").startSkill.cooldown, 8);
    expect(
      skillModelCooldown({ cooldown: 0, comboConsume: true, classId: "rogue" }),
    ).toBeCloseTo(5 * getClass("rogue").startSkill.cooldown, 8);

    const arc = getLearnableSkill("arc-chain")!;
    const shamanDps = estimateLearnableSkillDps(arc, 0);
    const neutralDps = estimateLearnableSkillDps(
      { ...arc, classId: "mage" },
      0,
    );
    expect(shamanDps).toBeCloseTo(neutralDps, 8);
  });
});
