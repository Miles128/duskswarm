import { describe, expect, it } from "vitest";
import { pickCard } from "./cards";
import {
  attackIntervalOf,
  createRun,
  damageTakenMul,
  tickCombatBuffs,
} from "./run";
import {
  afterTalentDamageRoll,
  applySurgeOfLight,
  armLoneWolf,
  armNightstalker,
  beginTalentDamageRoll,
  bloodCrazeHealAmount,
  consumeClearcasting,
  consumeLockAndLoad,
  consumeLoneWolf,
  consumeSniperTraining,
  consumeVengeanceShock,
  flurryAttackSpeedMul,
  grantClearcasting,
  lockAndLoadReady,
  refreshLockAndLoad,
  refreshSpiritTap,
  sealOfCommandProc,
  secondWindHealAmount,
  spiritTapManaGain,
  stackFlurry,
  stackVengeance,
  surgeOfLightProc,
  tryArdentDefender,
  tryProcClearcasting,
  tryReckoningProc,
  trySecondWind,
  tryShatterCooldown,
  trySpiritOfRedemption,
  updateStandStill,
  vengeanceReady,
  sniperTrainingReady,
} from "./talents";

describe("战士天赋机制", () => {
  it("乱舞：暴击叠层刷新、提高普攻攻速，到期清空", () => {
    const run = createRun("warrior");
    pickCard(run, "talent-warrior-flurry");
    const skill = run.classDef.startSkill;
    const baseInterval = attackIntervalOf(run, skill);
    for (let i = 0; i < 4; i++) stackFlurry(run);
    expect(run.flurryStacks).toBe(3);
    expect(run.flurryTimer).toBe(4);
    expect(flurryAttackSpeedMul(run)).toBeCloseTo(1.45);
    expect(attackIntervalOf(run, skill)).toBeCloseTo(baseInterval / 1.45);
    tickCombatBuffs(run, 3);
    expect(run.flurryTimer).toBeCloseTo(1);
    stackFlurry(run);
    expect(run.flurryTimer).toBe(4);
    tickCombatBuffs(run, 4.1);
    expect(run.flurryStacks).toBe(0);
    expect(run.flurryTimer).toBe(0);
    expect(flurryAttackSpeedMul(run)).toBe(1);
    expect(attackIntervalOf(run, skill)).toBeCloseTo(baseInterval);
  });

  it("血之狂热：受击后持续按最大生命比例回复，到期停止", () => {
    const run = createRun("warrior");
    pickCard(run, "talent-warrior-blood-craze");
    expect(bloodCrazeHealAmount(run, 1)).toBe(0);
    run.bloodCrazeTimer = 4;
    expect(bloodCrazeHealAmount(run, 1)).toBeCloseTo(run.maxHp * 0.012);
    tickCombatBuffs(run, 4.1);
    expect(run.bloodCrazeTimer).toBe(0);
    expect(bloodCrazeHealAmount(run, 1)).toBe(0);
  });

  it("复苏之风：生命首次降到阈值以下时触发回血与冷却，冷却结束后可再触发", () => {
    const run = createRun("warrior");
    pickCard(run, "talent-warrior-second-wind");
    run.hp = run.maxHp * 0.4;
    expect(trySecondWind(run)).toBe(false);
    run.hp = run.maxHp * 0.3;
    expect(trySecondWind(run)).toBe(true);
    expect(run.secondWindHealTimer).toBe(5);
    expect(run.secondWindCooldownTimer).toBe(25);
    expect(secondWindHealAmount(run, 5)).toBeCloseTo(run.maxHp * 0.2);
    expect(trySecondWind(run)).toBe(false);
    tickCombatBuffs(run, 25.1);
    expect(run.secondWindCooldownTimer).toBe(0);
    expect(run.secondWindHealTimer).toBe(0);
    run.hp = run.maxHp * 0.3;
    expect(trySecondWind(run)).toBe(true);
  });
});

describe("法师天赋机制", () => {
  it("碎冰：内置冷却就绪才能引爆，冷却随时间恢复", () => {
    const run = createRun("mage");
    pickCard(run, "talent-mage-shatter");
    expect(tryShatterCooldown(run)).toBe(true);
    expect(run.shatterCooldownTimer).toBeCloseTo(1.5);
    expect(tryShatterCooldown(run)).toBe(false);
    tickCombatBuffs(run, 1.5);
    expect(run.shatterCooldownTimer).toBe(0);
    expect(tryShatterCooldown(run)).toBe(true);
  });

  it("奥术专注：概率获得清晰预兆，消耗缩短冷却，超时失效", () => {
    const run = createRun("mage");
    pickCard(run, "talent-mage-clearcasting");
    expect(tryProcClearcasting(run, 0.2)).toBe(false);
    expect(tryProcClearcasting(run, 0.19)).toBe(true);
    expect(run.clearcastingReady).toBe(true);
    expect(run.clearcastingTimer).toBe(6);
    expect(consumeClearcasting(run)).toBeCloseTo(1.5);
    expect(run.clearcastingReady).toBe(false);
    expect(consumeClearcasting(run)).toBe(-1);
    grantClearcasting(run);
    tickCombatBuffs(run, 5.9);
    expect(run.clearcastingReady).toBe(true);
    tickCombatBuffs(run, 0.2);
    expect(run.clearcastingReady).toBe(false);
    expect(run.clearcastingTimer).toBe(0);
  });

  it("炽热连击：暴击叠层，满层后下一击必暴并标记爆炸，消耗后清空", () => {
    const run = createRun("mage");
    pickCard(run, "talent-mage-hot-streak");
    let start = beginTalentDamageRoll(run, 0, true);
    expect(start.forceCrit).toBe(false);
    afterTalentDamageRoll(run, true, start.hotStreakConsumed, true);
    expect(run.hotStreakStacks).toBe(1);
    start = beginTalentDamageRoll(run, 0, true);
    afterTalentDamageRoll(run, true, start.hotStreakConsumed, true);
    expect(run.hotStreakStacks).toBe(2);
    start = beginTalentDamageRoll(run, 0, true);
    expect(start.hotStreakConsumed).toBe(true);
    expect(start.forceCrit).toBe(true);
    expect(start.bonusMul).toBe(1);
    expect(run.hotStreakStacks).toBe(0);
    expect(run.hotStreakExplosionPending).toBe(true);
    afterTalentDamageRoll(run, true, start.hotStreakConsumed, true);
    expect(run.hotStreakStacks).toBe(0);
    // 非主要伤害掷骰不消耗层数
    afterTalentDamageRoll(run, true, false, true);
    afterTalentDamageRoll(run, true, false, true);
    const secondary = beginTalentDamageRoll(run, 0, false);
    expect(secondary.hotStreakConsumed).toBe(false);
    expect(run.hotStreakStacks).toBe(2);
  });
});

describe("猎人天赋机制", () => {
  it("独狼：击杀获得一次孤狼齐射充能，施放后消耗且不叠加", () => {
    const run = createRun("hunter");
    pickCard(run, "talent-hunter-lone-wolf");
    expect(armLoneWolf(run)).toBe(true);
    expect(run.loneWolfReady).toBe(true);
    expect(armLoneWolf(run)).toBe(false);
    expect(consumeLoneWolf(run)).toBe(true);
    expect(run.loneWolfReady).toBe(false);
    expect(consumeLoneWolf(run)).toBe(false);
  });

  it("荷枪实弹：就绪→消耗进入充能→冷却结束再次就绪，击杀可立即刷新", () => {
    const run = createRun("hunter");
    pickCard(run, "talent-hunter-lock-and-load");
    expect(lockAndLoadReady(run)).toBe(true);
    expect(consumeLockAndLoad(run)).toBe(true);
    expect(run.lockAndLoadTimer).toBe(6);
    expect(lockAndLoadReady(run)).toBe(false);
    tickCombatBuffs(run, 3);
    expect(run.lockAndLoadTimer).toBe(3);
    refreshLockAndLoad(run);
    expect(run.lockAndLoadTimer).toBe(0);
    expect(lockAndLoadReady(run)).toBe(true);
    tickCombatBuffs(run, 6);
    expect(lockAndLoadReady(run)).toBe(true);
  });

  it("狙击训练：静止累计到 2 秒就绪，移动清零，施放消耗后重新计时", () => {
    const run = createRun("hunter");
    pickCard(run, "talent-hunter-sniper-training");
    updateStandStill(run, false, 1);
    expect(run.standStillTimer).toBe(1);
    expect(sniperTrainingReady(run)).toBe(false);
    updateStandStill(run, false, 1);
    expect(sniperTrainingReady(run)).toBe(true);
    expect(consumeSniperTraining(run)).toBe(true);
    expect(run.standStillTimer).toBe(0);
    expect(consumeSniperTraining(run)).toBe(false);
    updateStandStill(run, false, 2);
    expect(sniperTrainingReady(run)).toBe(true);
    updateStandStill(run, true, 0.1);
    expect(run.standStillTimer).toBe(0);
    expect(sniperTrainingReady(run)).toBe(false);
  });
});

describe("潜行者天赋机制", () => {
  it("夜行者：消失后标记下一次攻击必暴击并待触发暗影溅射，非主要掷骰不消耗", () => {
    const run = createRun("rogue");
    pickCard(run, "talent-rogue-nightstalker");
    armNightstalker(run);
    expect(run.nightstalkerReady).toBe(true);
    const secondary = beginTalentDamageRoll(run, 0, false);
    expect(secondary.nightstalkerConsumed).toBe(false);
    expect(run.nightstalkerReady).toBe(true);
    const start = beginTalentDamageRoll(run, 0, true);
    expect(start.nightstalkerConsumed).toBe(true);
    expect(start.forceCrit).toBe(true);
    expect(run.nightstalkerReady).toBe(false);
    expect(run.nightstalkerStrikePending).toBe(true);
  });
});

describe("牧师天赋机制", () => {
  it("圣光涌动：概率触发并按比例回血回蓝", () => {
    const run = createRun("priest");
    pickCard(run, "talent-priest-surge-of-light");
    expect(surgeOfLightProc(run, 0.25)).toBe(false);
    expect(surgeOfLightProc(run, 0.24)).toBe(true);
    run.hp = 20;
    run.resource = 10;
    const res = applySurgeOfLight(run);
    expect(res.healed).toBeCloseTo(run.maxHp * 0.02);
    expect(run.hp).toBeCloseTo(20 + run.maxHp * 0.02);
    expect(res.mana).toBe(4);
    expect(run.resource).toBe(14);
  });

  it("精神分流：击杀刷新计时，期间持续回蓝，非施法职业不生效", () => {
    const run = createRun("priest");
    pickCard(run, "talent-priest-spirit-tap");
    expect(spiritTapManaGain(run, 1)).toBe(0);
    expect(refreshSpiritTap(run)).toBe(true);
    expect(run.spiritTapTimer).toBe(6);
    expect(spiritTapManaGain(run, 1)).toBe(2);
    tickCombatBuffs(run, 6.1);
    expect(run.spiritTapTimer).toBe(0);
    expect(spiritTapManaGain(run, 1)).toBe(0);
    const warrior = createRun("warrior");
    warrior.spiritTapTimer = 6;
    expect(spiritTapManaGain(warrior, 1)).toBe(0);
  });

  it("救赎之魂：每局首次致命伤害时存活并获得无敌", () => {
    const run = createRun("priest");
    pickCard(run, "talent-priest-spirit-of-redemption");
    run.hp = 0;
    expect(trySpiritOfRedemption(run)).toBe(true);
    expect(run.hp).toBe(Math.round(run.maxHp * 0.35));
    expect(run.invuln).toBeCloseTo(2.5);
    expect(run.spiritOfRedemptionUsed).toBe(true);
    run.hp = 0;
    expect(trySpiritOfRedemption(run)).toBe(false);
  });
});

describe("圣骑士天赋机制", () => {
  it("命令圣印：概率判定严格且不越界", () => {
    const run = createRun("paladin");
    pickCard(run, "talent-paladin-seal-of-command");
    expect(sealOfCommandProc(run, 0.25)).toBe(false);
    expect(sealOfCommandProc(run, 0.24)).toBe(true);
  });

  it("复仇：暴击叠层封顶，满层由下一次十字军打击消耗触发冲击", () => {
    const run = createRun("paladin");
    pickCard(run, "talent-paladin-vengeance");
    for (let i = 0; i < 4; i++) stackVengeance(run);
    expect(run.vengeanceStacks).toBe(3);
    expect(vengeanceReady(run)).toBe(true);
    expect(consumeVengeanceShock(run)).toBe(true);
    expect(run.vengeanceStacks).toBe(0);
    expect(vengeanceReady(run)).toBe(false);
    expect(consumeVengeanceShock(run)).toBe(false);
  });

  it("炽热防御者：低血减伤、致命伤害免死回血与冷却结束后可再次触发", () => {
    const run = createRun("paladin");
    pickCard(run, "talent-paladin-ardent-defender");
    const base = run.modifiers.damageTakenMul;
    run.hp = Math.round(run.maxHp * 0.3);
    expect(damageTakenMul(run)).toBeCloseTo(base * 0.8);
    run.hp = run.maxHp;
    expect(damageTakenMul(run)).toBeCloseTo(base);
    run.hp = 0;
    expect(tryArdentDefender(run)).toBe(true);
    expect(run.hp).toBe(Math.round(run.maxHp * 0.2));
    expect(run.ardentDefenderCooldownTimer).toBe(60);
    run.hp = 0;
    expect(tryArdentDefender(run)).toBe(false);
    tickCombatBuffs(run, 60.1);
    expect(run.ardentDefenderCooldownTimer).toBe(0);
    run.hp = 0;
    expect(tryArdentDefender(run)).toBe(true);
  });

  it("清算：受击概率触发，下一次伤害必暴并额外增伤，非主要掷骰不消耗", () => {
    const run = createRun("paladin");
    pickCard(run, "talent-paladin-reckoning");
    expect(tryReckoningProc(run, 0.25)).toBe(false);
    expect(tryReckoningProc(run, 0.24)).toBe(true);
    expect(run.reckoningReady).toBe(true);
    expect(tryReckoningProc(run, 0.01)).toBe(false);
    const secondary = beginTalentDamageRoll(run, 0, false);
    expect(secondary.reckoningConsumed).toBe(false);
    expect(run.reckoningReady).toBe(true);
    const start = beginTalentDamageRoll(run, 0, true);
    expect(start.reckoningConsumed).toBe(true);
    expect(start.forceCrit).toBe(true);
    expect(start.bonusMul).toBeCloseTo(1.5);
    expect(run.reckoningReady).toBe(false);
  });
});
