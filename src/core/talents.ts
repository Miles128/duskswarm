/**
 * 职业被动天赋卡（致敬 WoW 经典被动天赋）的纯逻辑运行时辅助。
 * 数值全部由 cards.json → Modifiers 提供，这里只负责规则推导与状态推进。
 */
import { heal, type RunState } from "./run";

/* ----------------------------- 战士 ----------------------------- */

/** 乱舞：暴击叠加攻速层数并刷新持续时间 */
export function stackFlurry(run: RunState): void {
  const max = Math.floor(run.modifiers.flurryMaxStacks);
  if (max <= 0) return;
  run.flurryStacks = Math.min(max, run.flurryStacks + 1);
  run.flurryTimer = Math.max(run.flurryTimer, run.modifiers.flurryDuration);
}

/** 乱舞提供的普攻攻速倍率（未激活为 1） */
export function flurryAttackSpeedMul(run: RunState): number {
  if (run.modifiers.flurryMaxStacks <= 0 || run.flurryTimer <= 0) return 1;
  return (
    1 +
    Math.max(0, run.flurryStacks) * Math.max(0, run.modifiers.flurryPerStack)
  );
}

/** 血之狂热：当前帧应回复的生命量（由场景调用 heal 结算） */
export function bloodCrazeHealAmount(run: RunState, dt: number): number {
  if (run.modifiers.bloodCrazeHealPctPerSec <= 0 || run.bloodCrazeTimer <= 0) {
    return 0;
  }
  const d = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  return run.maxHp * run.modifiers.bloodCrazeHealPctPerSec * d;
}

/** 复苏之风：生命首次降至阈值以下且冷却就绪时触发 */
export function trySecondWind(run: RunState): boolean {
  const mods = run.modifiers;
  if (
    mods.secondWindThreshold <= 0 ||
    mods.secondWindHealPct <= 0 ||
    mods.secondWindDuration <= 0 ||
    run.secondWindCooldownTimer > 0 ||
    run.hp <= 0 ||
    run.hp > run.maxHp * mods.secondWindThreshold
  ) {
    return false;
  }
  run.secondWindHealTimer = Math.max(
    run.secondWindHealTimer,
    mods.secondWindDuration,
  );
  run.secondWindCooldownTimer = Math.max(0, mods.secondWindCooldown);
  return true;
}

/** 复苏之风：当前帧应回复的生命量（持续 duration 秒共回复 healPct 最大生命） */
export function secondWindHealAmount(run: RunState, dt: number): number {
  const mods = run.modifiers;
  if (
    mods.secondWindHealPct <= 0 ||
    mods.secondWindDuration <= 0 ||
    run.secondWindHealTimer <= 0
  ) {
    return 0;
  }
  const d = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  return (run.maxHp * mods.secondWindHealPct * d) / mods.secondWindDuration;
}

/* ----------------------------- 法师 ----------------------------- */

/** 碎冰：1.5 秒内置冷却是否允许引爆并进入冷却 */
export function tryShatterCooldown(run: RunState): boolean {
  if (run.modifiers.shatterCooldown <= 0) return false;
  if (run.shatterCooldownTimer > 0) return false;
  run.shatterCooldownTimer = run.modifiers.shatterCooldown;
  return true;
}

/** 奥术专注：掷骰判定是否获得清晰预兆 */
export function tryProcClearcasting(run: RunState, roll: number): boolean {
  const chance = run.modifiers.clearcastingChance;
  if (chance <= 0 || !(roll < chance)) return false;
  grantClearcasting(run);
  return true;
}

/** 授予清晰预兆（下一次可学习技能不耗蓝且缩短冷却） */
export function grantClearcasting(run: RunState): void {
  if (run.modifiers.clearcastingChance <= 0) return;
  run.clearcastingReady = true;
  run.clearcastingTimer = Math.max(0, run.modifiers.clearcastingDuration);
}

/** 消耗清晰预兆，返回实际消耗时缩短的冷却秒数（未激活返回 -1） */
export function consumeClearcasting(run: RunState): number {
  if (!run.clearcastingReady) return -1;
  const cut = Math.max(0, run.modifiers.clearcastingCooldownCut);
  run.clearcastingReady = false;
  run.clearcastingTimer = 0;
  return cut;
}

export interface TalentDamageRollStart {
  /** 伤害基础值额外倍率（清算额外增伤） */
  bonusMul: number;
  /** 附加暴击率（保留给后续扩展） */
  critBonus: number;
  /** 是否强制本次暴击（清算 / 夜行者 / 炽热连击） */
  forceCrit: boolean;
  /** 本次是否消耗了炽热连击 */
  hotStreakConsumed: boolean;
  /** 本次是否消耗了清算 */
  reckoningConsumed: boolean;
  /** 本次是否消耗了夜行者 */
  nightstalkerConsumed: boolean;
}

/** 掷骰前统一处理必暴击与增伤消耗（炽热连击 / 清算 / 夜行者） */
export function beginTalentDamageRoll(
  run: RunState,
  critBonus: number,
  consumeGuarantee: boolean,
): TalentDamageRollStart {
  const mods = run.modifiers;
  let bonusMul = 1;
  let forceCrit = false;
  let hotStreakConsumed = false;
  let reckoningConsumed = false;
  let nightstalkerConsumed = false;
  if (consumeGuarantee) {
    const threshold = Math.floor(mods.hotStreakThreshold);
    if (threshold > 0 && run.hotStreakStacks >= threshold) {
      run.hotStreakStacks = 0;
      run.hotStreakExplosionPending = true;
      forceCrit = true;
      hotStreakConsumed = true;
    }
    if (run.reckoningReady) {
      run.reckoningReady = false;
      forceCrit = true;
      bonusMul *= mods.reckoningDamageMul;
      reckoningConsumed = true;
    }
    if (run.nightstalkerReady) {
      run.nightstalkerReady = false;
      run.nightstalkerStrikePending = true;
      forceCrit = true;
      nightstalkerConsumed = true;
    }
  }
  return {
    bonusMul,
    critBonus,
    forceCrit,
    hotStreakConsumed,
    reckoningConsumed,
    nightstalkerConsumed,
  };
}

/** 掷骰后累计炽热连击层数（消耗的那一击不立即回层） */
export function afterTalentDamageRoll(
  run: RunState,
  crit: boolean,
  hotStreakConsumed: boolean,
  allowStack: boolean,
): void {
  const threshold = Math.floor(run.modifiers.hotStreakThreshold);
  if (!allowStack || threshold <= 0 || !crit || hotStreakConsumed) return;
  run.hotStreakStacks = Math.min(threshold, run.hotStreakStacks + 1);
}

/* ----------------------------- 猎人 ----------------------------- */

/** 独狼：击杀后获得一次孤狼齐射（不叠加，保持一次充能） */
export function armLoneWolf(run: RunState): boolean {
  if (run.modifiers.loneWolfSplitCount <= 0 || run.loneWolfReady) return false;
  run.loneWolfReady = true;
  return true;
}

/** 消耗孤狼齐射充能 */
export function consumeLoneWolf(run: RunState): boolean {
  if (!run.loneWolfReady) return false;
  run.loneWolfReady = false;
  return true;
}

/** 荷枪实弹是否就绪 */
export function lockAndLoadReady(run: RunState): boolean {
  return run.modifiers.lockAndLoadInterval > 0 && run.lockAndLoadTimer <= 0;
}

/** 消耗荷枪实弹并开始下一轮充能（未就绪返回 false） */
export function consumeLockAndLoad(run: RunState): boolean {
  if (!lockAndLoadReady(run)) return false;
  run.lockAndLoadTimer = Math.max(0, run.modifiers.lockAndLoadInterval);
  return true;
}

/** 击杀刷新荷枪实弹（立即可用） */
export function refreshLockAndLoad(run: RunState): void {
  if (run.modifiers.lockAndLoadInterval <= 0) return;
  run.lockAndLoadTimer = 0;
}

/** 狙击训练：静止时累计计时，移动立即清零 */
export function updateStandStill(
  run: RunState,
  moved: boolean,
  dt: number,
): void {
  if (moved) {
    run.standStillTimer = 0;
    return;
  }
  const d = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  run.standStillTimer += d;
}

/** 狙击训练是否已就绪（静止达到要求时长） */
export function sniperTrainingReady(run: RunState): boolean {
  const required = run.modifiers.sniperRequiredTime;
  return required > 0 && run.standStillTimer >= required;
}

/** 消耗狙击姿态：重置静止计时（未就绪返回 false） */
export function consumeSniperTraining(run: RunState): boolean {
  if (!sniperTrainingReady(run)) return false;
  run.standStillTimer = 0;
  return true;
}

/* ----------------------------- 潜行者 ----------------------------- */

/** 夜行者：施放消失后标记下一次攻击 */
export function armNightstalker(run: RunState): void {
  if (
    run.modifiers.nightstalkerComboBonus <= 0 &&
    run.modifiers.nightstalkerSplashRadius <= 0
  ) {
    return;
  }
  run.nightstalkerReady = true;
}

/* ----------------------------- 牧师 ----------------------------- */

/** 圣光涌动是否触发（roll ∈ [0,1)） */
export function surgeOfLightProc(run: RunState, roll: number): boolean {
  const chance = run.modifiers.surgeOfLightChance;
  return chance > 0 && roll < chance;
}

/** 圣光涌动触发后的治疗与回蓝（写入 RunState） */
export function applySurgeOfLight(run: RunState): {
  healed: number;
  mana: number;
} {
  if (run.modifiers.surgeOfLightChance <= 0) return { healed: 0, mana: 0 };
  const beforeMana = run.resource;
  const healed = heal(
    run,
    run.maxHp * Math.max(0, run.modifiers.surgeOfLightHealPct),
  );
  let mana = 0;
  if (run.classDef.resource.kind === "mana") {
    run.resource = Math.min(
      run.classDef.resource.max,
      run.resource + Math.max(0, run.modifiers.surgeOfLightMana),
    );
    mana = run.resource - beforeMana;
  }
  return { healed, mana };
}

/** 精神分流：击杀刷新 6 秒增益 */
export function refreshSpiritTap(run: RunState): boolean {
  const duration = run.modifiers.spiritTapDuration;
  if (duration <= 0) return false;
  run.spiritTapTimer = Math.max(run.spiritTapTimer, duration);
  return true;
}

/** 精神分流：当前帧应回复的法力（由场景写入并夹紧上限） */
export function spiritTapManaGain(run: RunState, dt: number): number {
  if (
    run.classDef.resource.kind !== "mana" ||
    run.spiritTapTimer <= 0 ||
    run.modifiers.spiritTapManaPerSec <= 0
  ) {
    return 0;
  }
  const d = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  return run.modifiers.spiritTapManaPerSec * d;
}

/** 救赎之魂：每局首次致命伤害时存活并回血、获得短暂无敌 */
export function trySpiritOfRedemption(run: RunState): boolean {
  const pct = run.modifiers.spiritOfRedemptionHealPct;
  if (pct <= 0 || run.spiritOfRedemptionUsed || run.hp > 0) return false;
  run.spiritOfRedemptionUsed = true;
  run.hp = Math.min(run.maxHp, Math.max(1, Math.round(run.maxHp * pct)));
  run.totalHealed += run.hp;
  const invuln = run.modifiers.spiritOfRedemptionInvuln;
  if (invuln > 0) run.invuln = Math.max(run.invuln, invuln);
  return true;
}

/* ----------------------------- 圣骑士 ----------------------------- */

/** 命令圣印是否触发（roll ∈ [0,1)） */
export function sealOfCommandProc(run: RunState, roll: number): boolean {
  const chance = run.modifiers.sealOfCommandChance;
  return chance > 0 && roll < chance;
}

/** 复仇：暴击叠层（不刷新持续时间，叠满后由下一次十字军打击消耗） */
export function stackVengeance(run: RunState): void {
  const max = Math.floor(run.modifiers.vengeanceMaxStacks);
  if (max <= 0) return;
  run.vengeanceStacks = Math.min(max, run.vengeanceStacks + 1);
}

/** 复仇层数是否已满 */
export function vengeanceReady(run: RunState): boolean {
  const max = Math.floor(run.modifiers.vengeanceMaxStacks);
  return max > 0 && run.vengeanceStacks >= max;
}

/** 消耗满层复仇准备触发圣光冲击（未满返回 false） */
export function consumeVengeanceShock(run: RunState): boolean {
  if (!vengeanceReady(run)) return false;
  run.vengeanceStacks = 0;
  return true;
}

/** 清算是否触发（roll ∈ [0,1)），触发后下一次伤害必定暴击并增伤 */
export function tryReckoningProc(run: RunState, roll: number): boolean {
  if (run.modifiers.reckoningChance <= 0 || run.reckoningReady) return false;
  if (!(roll < run.modifiers.reckoningChance)) return false;
  run.reckoningReady = true;
  return true;
}

/** 炽热防御者：冷却就绪时抵消一次致命伤害并回复生命 */
export function tryArdentDefender(run: RunState): boolean {
  const pct = run.modifiers.ardentDefenderSaveHealPct;
  if (pct <= 0 || run.ardentDefenderCooldownTimer > 0 || run.hp > 0) {
    return false;
  }
  run.hp = Math.min(run.maxHp, Math.max(1, Math.round(run.maxHp * pct)));
  run.totalHealed += run.hp;
  run.ardentDefenderCooldownTimer = Math.max(
    0,
    run.modifiers.ardentDefenderCooldown,
  );
  return true;
}

/* ------------------------- 恶魔猎手 ------------------------- */

/** 噬魂 / 不倦追猎：击杀触发回血并缩短大招冷却（由场景在普通怪击杀时调用） */
export function applyDemonHunterKillTalents(run: RunState): {
  healed: number;
  ultCdCut: number;
} {
  let healed = 0;
  if (run.modifiers.dhKillHealPct > 0) {
    healed = heal(run, run.maxHp * run.modifiers.dhKillHealPct);
  }
  let ultCdCut = 0;
  if (run.modifiers.dhKillUltCdCut > 0 && run.ultCooldown > 0) {
    const before = run.ultCooldown;
    run.ultCooldown = Math.max(
      0,
      run.ultCooldown - run.modifiers.dhKillUltCdCut,
    );
    ultCdCut = before - run.ultCooldown;
  }
  return { healed, ultCdCut };
}

/* ------------------------- 武僧 ------------------------- */

/** 吐纳：消耗真气时按点数回复最大生命 */
export function applyMonkComboHeal(run: RunState, points: number): number {
  const p = Math.max(0, Math.floor(points));
  const pct = run.modifiers.monkComboHealPct;
  if (p <= 0 || pct <= 0) return 0;
  return heal(run, run.maxHp * pct * p);
}
