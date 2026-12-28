/**
 * 单局状态与派生数值（纯逻辑）。
 */
import { BALANCE } from "./balance";
import {
  getClass,
  type ClassDef,
  type ClassId,
  type SkillDef,
} from "./classes";
import { Rng } from "./rng";
import { mergeSlowState } from "./combat";
import { createLandmarkStore, type LandmarkStore } from "./landmarks";
import {
  createRelicRunState,
  type ChestTier,
  type RelicRunState,
} from "./relics";
import { createDamageStats, type RunDamageStats } from "./stats";
import { frenzyAttackSpeedMul, frenzyMoveMul } from "./loot";
import { RUNE_SPEED_DURATION, RUNE_SPEED_MUL } from "./terrain";
import {
  masteryCooldownMul,
  masteryDamageMul,
  masteryLevel,
  masteryStartCardId,
} from "./mastery";

export interface Modifiers {
  damageMul: number;
  attackSpeedMul: number;
  moveSpeedMul: number;
  maxHpMul: number;
  critChance: number;
  critDmgMul: number;
  pickupMul: number;
  xpMul: number;
  areaMul: number;
  cooldownMul: number;
  regen: number;
  skillDmgMul: number;
  /** 受到伤害倍率（越低越肉） */
  damageTakenMul: number;
  /** 击杀触发尸爆的概率（0–0.75） */
  corpseExplosionChance: number;
  /** 投射物额外弹射次数 */
  bounceCount: number;
  /** 投射物命中触发连锁闪电的概率 */
  chainLightningChance: number;
}

export function createModifiers(): Modifiers {
  return {
    damageMul: 1,
    attackSpeedMul: 1,
    moveSpeedMul: 1,
    maxHpMul: 1,
    critChance: BALANCE.run.baseCritChance,
    critDmgMul: BALANCE.run.baseCritDmgMul,
    pickupMul: 1,
    xpMul: 1,
    areaMul: 1,
    cooldownMul: 1,
    regen: 0,
    skillDmgMul: 1,
    damageTakenMul: 1,
    corpseExplosionChance: 0,
    bounceCount: 0,
    chainLightningChance: 0,
  };
}

export interface RunState {
  seed: number;
  /** 玩法随机流：刷怪、词缀、暴击、抽卡等 */
  rng: Rng;
  /** 纯表现随机流：粒子散布、飘字抖动等，不能影响玩法随机序列 */
  fxRng: Rng;
  /** 各地标进度（灵泉剩余池、藏宝点守卫战状态），key 为地标 id */
  landmarks: LandmarkStore;
  classDef: ClassDef;
  time: number;
  level: number;
  xp: number;
  xpToNext: number;
  gold: number;
  kills: number;
  baseHp: number;
  maxHp: number;
  hp: number;
  shield: number;
  /** 护盾剩余秒数 */
  shieldTimer: number;
  resource: number;
  /** 第二资源：能量（潜行者 0–100；其他职业恒为 0） */
  energy: number;
  /** 独立移动朝向（仅由移动输入/冲刺更新，供 backSwing 甩轴使用，不被技能瞄准覆盖） */
  moveFacingX: number;
  moveFacingY: number;
  modifiers: Modifiers;
  cardStacks: Record<string, number>;
  pendingLevelUps: number;
  /** 已学会的可学习技能 id（本职业专属 + 通用技能，最多 4 个） */
  learnedSkills: string[];
  /** 初始技能（1 键主动施放）的剩余冷却（秒） */
  startSkillCooldown: number;
  /** 可学习技能的剩余冷却（秒），键为技能 id */
  skillCooldowns: Record<string, number>;
  /** 冲刺冷却（秒）；dashCdMax 由 modifiers.cooldownMul 推导 */
  dashCooldown: number;
  /** 冲刺无敌 / 受击保护剩余秒数 */
  invuln: number;
  /** 大招冷却（秒） */
  ultCooldown: number;
  /** 大招增益剩余时间（秒） */
  ultTimer: number;
  /** 剑刃乱舞持续旋风跳伤计时（秒），未开启时归零 */
  ultPulseTimer: number;
  /** 最近一次自动终结技释放时的局内时间（用于 HUD 闪光反馈，未释放过为 -1） */
  lastFinisherTime: number;
  /** 切割：普攻攻速增益剩余秒数与当前倍率（未生效为 0 / 1） */
  sliceTimer: number;
  sliceSpeedMul: number;
  /** 敌方减速剩余秒数与移速乘数（全局取最强不叠乘，上限 30%） */
  slowTimer: number;
  slowMul: number;
  slowZoneTimer: number;
  slowZoneMul: number;
  /** 烟幕刃爆：隐身剩余秒数（敌人失去目标，主动攻击会打破隐身） */
  stealthTimer: number;
  /** 烟幕刃爆：闪避增益剩余秒数与闪避率（0–1） */
  evasionTimer: number;
  evasionBonus: number;
  /** 暗影步：下一次伤害是否必定暴击 */
  guaranteedCrit: boolean;
  /** 暗影步：原地残影剩余秒数与位置（吸引敌人） */
  decoyTimer: number;
  decoyX: number;
  decoyY: number;
  /** 当前连杀数与剩余连杀窗口（秒） */
  combo: number;
  comboTimer: number;
  comboBest: number;
  /** 本次冲刺是否还能触发完美闪避 */
  perfectDodgeArmed: boolean;
  perfectDodgeTimer: number;
  perfectDodgeCount: number;
  /** 本局剩余重抽次数 */
  rerollsLeft: number;
  /** 本局已选卡牌次数（用于前期新技能卡保底） */
  cardPicks: number;
  /** 加速符文移速增益剩余秒数（踩上符文刷新为 6 秒） */
  runeSpeedTimer: number;
  /** 狂热宝珠剩余增益秒数（移速/攻速/冷却恢复加成） */
  frenzyTimer: number;
  /** 已持有圣遗物星级与触发计数 */
  relics: RelicRunState;
  /** 伤害来源累计与峰值 DPS 统计 */
  damageStats: RunDamageStats;
  /** 本局累计回复生命总量 */
  totalHealed: number;
  /** 已击破大关 Boss 数量 */
  bossKills: number;
  /** 第 3 只 Boss 击破后是否已进入无尽模式 */
  endlessMode: boolean;
  /** 第 3 只 Boss 击破后是否正待玩家选择结算/无尽 */
  bossClearPending: boolean;
  /** 本局是否以通关胜利结算 */
  victory: boolean;
  /** 已拾取但尚未弹出圣遗物选择的宝箱队列（FIFO） */
  pendingChestTiers: ChestTier[];
}

/** 每局初始免费重抽次数 */
export const RUN_REROLLS = BALANCE.run.runRerolls;
/** 重抽次数持有上限（防无限囤积） */
export const REROLLS_CAP = BALANCE.run.rerollsCap;

/** 从 level 升到 level+1 所需经验：前期平缓快升，中后期缓慢增长避免 quadratic 卡级 */
export function xpForLevel(level: number): number {
  const n = Math.max(0, level - 1);
  return Math.floor(
    BALANCE.run.xpBase +
      BALANCE.run.xpLinear * n +
      BALANCE.run.xpQuadratic * n * n,
  );
}

export function canReroll(run: RunState): boolean {
  return run.rerollsLeft > 0;
}

/** 消耗一次重抽；次数不足返回 false */
export function spendReroll(run: RunState): boolean {
  if (run.rerollsLeft <= 0) return false;
  run.rerollsLeft -= 1;
  return true;
}

/** 奖励重抽次数并受上限夹紧，返回实际增加的次数 */
export function grantRerolls(run: RunState, amount: number): number {
  const before = run.rerollsLeft;
  run.rerollsLeft = Math.min(
    REROLLS_CAP,
    run.rerollsLeft + Math.max(0, Math.floor(amount)),
  );
  return run.rerollsLeft - before;
}

/** 生成非零 32 位开局种子；随机源可注入以便单测 */
export function randomRunSeed(random: () => number = Math.random): number {
  const seed = Math.floor(Math.max(0, random()) * 0x1_0000_0000) >>> 0;
  return seed === 0 ? 1 : seed;
}

/** 解析 URL 的 ?seed= 调试种子（仅接受 1..0xffffffff 的整数，非法返回 null） */
export function parseRunSeedParam(raw: string | null): number | null {
  if (raw === null || !/^\d+$/.test(raw.trim())) return null;
  const value = Number(raw.trim());
  if (!Number.isSafeInteger(value) || value < 1 || value > 0xffff_ffff) {
    return null;
  }
  return value >>> 0;
}

export const DASH_COOLDOWN = BALANCE.run.dashCooldown;
export const DASH_INVULN_DURATION = BALANCE.run.dashInvulnDuration;
export const PERFECT_DODGE_WINDOW_DURATION =
  BALANCE.run.perfectDodgeWindowDuration;
/** 自动终结技触发后的 HUD 闪光反馈时长（秒） */
export const FINISHER_FLASH_DURATION = BALANCE.run.finisherFlashDuration;
/** 返回当前终结技 HUD 闪光强度（1 → 0；未触发或已结束为 0） */
export function finisherFlashRatio(run: RunState): number {
  if (run.lastFinisherTime < 0) return 0;
  const elapsed = Math.max(0, run.time - run.lastFinisherTime);
  return Math.max(0, Math.min(1, 1 - elapsed / FINISHER_FLASH_DURATION));
}

/** 牧师神圣能量的自动积累间隔（秒） */
export const PRIEST_RESOURCE_INTERVAL = BALANCE.run.priestResourceInterval;
/** 牧师神圣能量终结技（治疗术）回复的最大生命比例与护盾比例 */
export const PRIEST_FINISHER_HEAL_PCT = BALANCE.run.priestFinisherHealPct;
export const PRIEST_FINISHER_SHIELD_PCT = BALANCE.run.priestFinisherShieldPct;

export function createRun(classId: ClassId, seed = 20261223): RunState {
  const classDef = getClass(classId);
  const modifiers = createModifiers();
  applyClassPassive(classDef, modifiers);
  const baseHp = classDef.baseHp;
  const maxHp = Math.round(baseHp * modifiers.maxHpMul);
  return {
    seed: seed >>> 0,
    rng: new Rng(seed),
    fxRng: new Rng((seed ^ 0x9e3779b9) >>> 0),
    landmarks: createLandmarkStore(),
    classDef,
    time: 0,
    level: 1,
    xp: 0,
    xpToNext: xpForLevel(1),
    gold: 0,
    kills: 0,
    baseHp,
    maxHp,
    hp: maxHp,
    shield: 0,
    shieldTimer: 0,
    resource: classDef.resource.kind === "mana" ? classDef.resource.max : 0,
    energy: classDef.energy?.max ?? 0,
    moveFacingX: 1,
    moveFacingY: 0,
    modifiers,
    cardStacks: {},
    pendingLevelUps: 0,
    learnedSkills: [],
    startSkillCooldown: 0,
    skillCooldowns: {},
    dashCooldown: 0,
    invuln: 0,
    ultCooldown: 0,
    ultTimer: 0,
    ultPulseTimer: 0,
    lastFinisherTime: -1,
    sliceTimer: 0,
    sliceSpeedMul: 1,
    slowTimer: 0,
    slowMul: 1,
    slowZoneTimer: 0,
    slowZoneMul: 1,
    stealthTimer: 0,
    evasionTimer: 0,
    evasionBonus: 0,
    guaranteedCrit: false,
    decoyTimer: 0,
    decoyX: 0,
    decoyY: 0,
    combo: 0,
    comboTimer: 0,
    comboBest: 0,
    perfectDodgeArmed: false,
    perfectDodgeTimer: 0,
    perfectDodgeCount: 0,
    rerollsLeft: RUN_REROLLS,
    cardPicks: 0,
    runeSpeedTimer: 0,
    frenzyTimer: 0,
    relics: createRelicRunState(),
    damageStats: createDamageStats(),
    totalHealed: 0,
    bossKills: 0,
    endlessMode: false,
    bossClearPending: false,
    victory: false,
    pendingChestTiers: [],
  };
}

/** 职业被动（写进 Modifiers） */
export function applyClassPassive(def: ClassDef, mods: Modifiers): void {
  switch (def.id) {
    case "warrior":
      mods.damageTakenMul *= BALANCE.run.classPassives.warriorDamageTakenMul;
      break;
    case "paladin":
      mods.damageTakenMul *= BALANCE.run.classPassives.paladinDamageTakenMul;
      break;
    case "mage":
      mods.areaMul *= BALANCE.run.classPassives.mageAreaMul;
      break;
    case "hunter":
      mods.critChance += BALANCE.run.classPassives.hunterCritChanceAdd;
      break;
    case "rogue":
      mods.critDmgMul += BALANCE.run.classPassives.rogueCritDmgAdd;
      break;
    case "priest":
      mods.regen += BALANCE.run.classPassives.priestRegenAdd;
      break;
  }
}

/** 重新计算最大生命；上限提高时当前生命同步增加相同数值 */
export function recalcMaxHp(run: RunState): void {
  const next = Math.round(run.baseHp * run.modifiers.maxHpMul);
  const delta = next - run.maxHp;
  run.maxHp = next;
  if (delta > 0) run.hp += delta;
  run.hp = Math.max(1, Math.min(run.hp, run.maxHp));
}

export function heal(run: RunState, amount: number): void {
  if (!Number.isFinite(amount) || !(amount > 0)) return;
  const before = run.hp;
  run.hp = Math.min(run.maxHp, run.hp + amount);
  run.totalHealed += run.hp - before;
}

/* ------------------------------------------------------------------ */
/* 连杀（2 秒窗口，金币 / 经验加成）                                     */
/* ------------------------------------------------------------------ */

export const COMBO_WINDOW = BALANCE.run.comboWindow;
export const COMBO_CAP = BALANCE.run.comboCap;
export const COMBO_BONUS_PER_KILL = BALANCE.run.comboBonusPerKill;

/** 击杀一名敌人：刷新连杀窗口并返回新的连杀数 */
export function registerKill(run: RunState): number {
  run.combo += 1;
  run.comboTimer = COMBO_WINDOW;
  if (run.combo > run.comboBest) run.comboBest = run.combo;
  return run.combo;
}

/** 推进连杀计时；窗口耗尽时清零连杀，返回本次是否发生了清零 */
export function updateCombo(run: RunState, dt: number): boolean {
  if (run.comboTimer <= 0) return false;
  run.comboTimer -= Math.max(0, dt);
  if (run.comboTimer > 0) return false;
  run.comboTimer = 0;
  run.combo = 0;
  return true;
}

/** 连杀带来的金币 / 经验倍率（最高 +30%） */
export function comboBonus(run: RunState): number {
  return 1 + Math.min(run.combo, COMBO_CAP) * COMBO_BONUS_PER_KILL;
}

/** 连杀里程碑（10 / 25 的倍数），未达里程碑返回 0 */
export function comboMilestone(combo: number): number {
  if (combo === 10) return 10;
  if (combo >= 25 && combo % 25 === 0) return combo;
  return 0;
}

/* ------------------------------------------------------------------ */
/* 完美闪避（冲刺无敌期间闪过一次攻击）                                  */
/* ------------------------------------------------------------------ */

export const PERFECT_DODGE_HEAL_PCT = BALANCE.run.perfectDodgeHealPct;
export const PERFECT_DODGE_RESOURCE_PCT = BALANCE.run.perfectDodgeResourcePct;

/** 冲刺开始时调用：允许本次冲刺触发一次完美闪避 */
export function armPerfectDodge(run: RunState): void {
  run.perfectDodgeArmed = true;
  run.perfectDodgeTimer = PERFECT_DODGE_WINDOW_DURATION;
}

/** 推进完美闪避窗口计时（独立于其它来源的长无敌） */
export function tickPerfectDodge(run: RunState, dt: number): void {
  if (!run.perfectDodgeArmed) {
    run.perfectDodgeTimer = 0;
    return;
  }
  run.perfectDodgeTimer -= Number.isFinite(dt) ? Math.max(0, dt) : 0;
  if (run.perfectDodgeTimer <= 0) disarmPerfectDodge(run);
}

/** 冲刺无敌结束后调用：取消尚未触发的完美闪避 */
export function disarmPerfectDodge(run: RunState): void {
  run.perfectDodgeArmed = false;
  run.perfectDodgeTimer = 0;
}

/**
 * 结算完美闪避：取消标记、计数 +1、立刻刷新冲刺冷却并回复少量生命。
 * 返回本次应获得的职业资源量；未处于可触发状态时返回 null。
 */
export function resolvePerfectDodge(
  run: RunState,
): { resourceGain: number; healed: number } | null {
  if (!run.perfectDodgeArmed) return null;
  disarmPerfectDodge(run);
  run.perfectDodgeCount += 1;
  run.dashCooldown = 0;
  const resourceGain = Math.max(
    1,
    Math.round(run.classDef.resource.max * PERFECT_DODGE_RESOURCE_PCT),
  );
  const before = run.hp;
  heal(run, run.maxHp * PERFECT_DODGE_HEAL_PCT);
  return { resourceGain, healed: run.hp - before };
}

/** 增加经验并结算连续升级；返回本次升了几级 */
export function addXp(run: RunState, rawAmount: number): number {
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return 0;
  const scaled = rawAmount * run.modifiers.xpMul;
  if (!Number.isFinite(scaled) || scaled <= 0) return 0;
  run.xp += scaled;
  let gained = 0;
  while (run.xp >= run.xpToNext && gained < BALANCE.run.xpLevelupLoopCap) {
    run.xp -= run.xpToNext;
    run.level += 1;
    run.xpToNext = xpForLevel(run.level);
    run.baseHp += BALANCE.run.levelBaseHpGain;
    recalcMaxHp(run);
    heal(run, run.maxHp * BALANCE.run.levelHealPct);
    run.pendingLevelUps += 1;
    gained += 1;
  }
  return gained;
}

export const MAX_PLAYER_SLOW_PCT = BALANCE.run.maxPlayerSlowPct;

/** 施加敌方减速：取当前与新增中更强的倍率、刷新到较长的剩余时间，绝不叠乘 */
export function applyPlayerSlow(
  run: RunState,
  slowPct: number,
  duration: number,
  channel: "skill" | "zone" = "skill",
): void {
  if (!Number.isFinite(slowPct) || !Number.isFinite(duration)) return;
  const pct = Math.min(MAX_PLAYER_SLOW_PCT, Math.max(0, slowPct));
  if (pct <= 0 || duration <= 0) return;
  if (channel === "zone") {
    const next = mergeSlowState(
      run.slowZoneTimer > 0 ? run.slowZoneMul : 1,
      run.slowZoneTimer,
      pct,
      duration,
    );
    run.slowZoneMul = next.speedMul;
    run.slowZoneTimer = next.timer;
  } else {
    const next = mergeSlowState(
      run.slowTimer > 0 ? run.slowMul : 1,
      run.slowTimer,
      pct,
      duration,
    );
    run.slowMul = next.speedMul;
    run.slowTimer = next.timer;
  }
}

/** 踩上加速符文：刷新限时移速增益（持续 6 秒，不叠加倍率） */
export function refreshRuneSpeedBuff(run: RunState): void {
  run.runeSpeedTimer = Math.max(run.runeSpeedTimer, RUNE_SPEED_DURATION);
}

export function moveSpeedOf(run: RunState): number {
  const skillMul = run.slowTimer > 0 ? run.slowMul : 1;
  const zoneMul = run.slowZoneTimer > 0 ? run.slowZoneMul : 1;
  const mul = Math.max(1 - MAX_PLAYER_SLOW_PCT, Math.min(skillMul, zoneMul));
  const runeMul = run.runeSpeedTimer > 0 ? RUNE_SPEED_MUL : 1;
  return (
    run.classDef.moveSpeed *
    run.modifiers.moveSpeedMul *
    mul *
    runeMul *
    frenzyMoveMul(run.frenzyTimer)
  );
}

export const ULT_WARRIOR_SHIELD_PCT = BALANCE.run.ultWarriorShieldPct;
export const ULT_WARRIOR_SLOW_PCT = BALANCE.run.ultWarriorSlowPct;
export const ULT_WARRIOR_SLOW_DURATION = BALANCE.run.ultWarriorSlowDuration;
export const ULT_WARRIOR_SLOW_RADIUS = BALANCE.run.ultWarriorSlowRadius;

export const ULT_PRIEST_PLAGUE_RADIUS = BALANCE.run.ultPriestPlagueRadius;
export const ULT_PRIEST_PLAGUE_DOT_DPS = BALANCE.run.ultPriestPlagueDotDps;
export const ULT_PRIEST_PLAGUE_DOT_DURATION =
  BALANCE.run.ultPriestPlagueDotDuration;
export const ULT_PRIEST_PLAGUE_LIFESTEAL_PCT =
  BALANCE.run.ultPriestPlagueLifestealPct;

export const ULT_MAGE_RADIUS = BALANCE.run.ultMageRadius;
export const ULT_MAGE_TICK_INTERVAL = BALANCE.run.ultMageTickInterval;
/** 原跳伤 22 / 0.4s = 55 DPS，提升 50% 后为 82.5 DPS → 每跳 33 */
export const ULT_MAGE_TICK_DAMAGE = BALANCE.run.ultMageTickDamage;
export const ULT_MAGE_SLOW_PCT = BALANCE.run.ultMageSlowPct;
export const ULT_MAGE_SLOW_DURATION = BALANCE.run.ultMageSlowDuration;

export const ROGUE_BLADE_STORM_RADIUS = BALANCE.run.rogueBladeStormRadius;
export const ROGUE_BLADE_STORM_TICK_INTERVAL =
  BALANCE.run.rogueBladeStormTickInterval;
export const ROGUE_BLADE_STORM_FIRST_TICK_DELAY =
  BALANCE.run.rogueBladeStormFirstTickDelay;
export const ROGUE_BLADE_STORM_TICK_DAMAGE_MUL =
  BALANCE.run.rogueBladeStormTickDamageMul;
const SHIELD_CAP_MAX_HP_PCT = BALANCE.run.shieldCapMaxHpPct;

/** 大招增益：攻速倍率 */
export function ultAttackSpeedMul(run: RunState): number {
  if (run.ultTimer <= 0) return 1;
  if (run.classDef.id === "hunter")
    return BALANCE.run.ultBuffs.hunterAttackSpeedMul;
  if (run.classDef.id === "rogue")
    return BALANCE.run.ultBuffs.rogueAttackSpeedMul;
  return 1;
}

/** 大招增益：暴击率加成 */
export function ultCritBonus(run: RunState): number {
  if (run.ultTimer <= 0) return 0;
  if (run.classDef.id === "hunter") return BALANCE.run.ultBuffs.hunterCritBonus;
  if (run.classDef.id === "rogue") return BALANCE.run.ultBuffs.rogueCritBonus;
  return 0;
}

/** 大招增益：伤害倍率 */
export function ultDamageMul(run: RunState): number {
  if (run.ultTimer <= 0) return 1;
  if (run.classDef.id === "paladin")
    return BALANCE.run.ultBuffs.paladinDamageMul;
  return 1;
}

/** 大招增益：受伤倍率（盾墙） */
export function ultDamageTakenMul(run: RunState): number {
  if (run.ultTimer > 0 && run.classDef.id === "warrior")
    return BALANCE.run.ultBuffs.warriorDamageTakenMul;
  return 1;
}

/** 大招增益：每秒额外回复 */
export function ultRegenPerSec(run: RunState): number {
  if (run.ultTimer <= 0) return 0;
  if (run.classDef.id === "paladin")
    return run.maxHp * BALANCE.run.ultBuffs.paladinRegenMaxHpPerSec;
  return 0;
}

/** 大招开启时叠加护盾：上限为 60% 最大生命，持续时间取较长者 */
export function grantShield(
  run: RunState,
  shieldPct: number,
  durationSec: number,
): void {
  if (!Number.isFinite(shieldPct) || !Number.isFinite(durationSec)) return;
  run.shield = Math.min(
    run.maxHp * SHIELD_CAP_MAX_HP_PCT,
    run.shield + run.maxHp * Math.max(0, shieldPct),
  );
  run.shieldTimer = Math.max(run.shieldTimer, Math.max(0, durationSec));
}

export function grantUltShield(
  run: RunState,
  shieldPct: number,
  durationSec: number,
): void {
  grantShield(run, shieldPct, durationSec);
}

/** 暴风雪每跳伤害（每 0.4 秒一跳，吃伤害与技能伤害修饰器） */
export function ultMageTickDamage(run: RunState): number {
  return (
    ULT_MAGE_TICK_DAMAGE * run.modifiers.damageMul * run.modifiers.skillDmgMul
  );
}

/** 噬灵瘟疫大招每秒基础腐蚀伤害（持续 6 秒，吃伤害与技能伤害修饰器，非致死且按 5% 回血） */
export function ultPriestPlagueDps(run: RunState): number {
  return (
    ULT_PRIEST_PLAGUE_DOT_DPS *
    run.modifiers.damageMul *
    run.modifiers.skillDmgMul
  );
}

/** 噬灵瘟疫大招即时冲击基础伤害（可致死，落地先结算再挂非致死腐蚀） */
export const ULT_PRIEST_PLAGUE_IMPACT_DAMAGE =
  BALANCE.run.ultPriestPlagueImpactDamage;

export function ultPriestPlagueImpactDamage(run: RunState): number {
  return (
    ULT_PRIEST_PLAGUE_IMPACT_DAMAGE *
    run.modifiers.damageMul *
    run.modifiers.skillDmgMul
  );
}

/** 剑刃乱舞每一跳的范围伤害：按初始技能基础伤害（含精研与增伤）折算 */
export function rogueBladeStormTickDamage(run: RunState): number {
  return (
    skillBaseDamage(
      run,
      run.classDef.startSkill,
      masteryStartCardId(run.classDef.id),
    ) * ROGUE_BLADE_STORM_TICK_DAMAGE_MUL
  );
}

/** 推进剑刃乱舞旋风跳伤计时并返回本次应结算的跳数；未开启时清零 */
export function tickRogueBladeStorm(run: RunState, dt: number): number {
  if (run.classDef.id !== "rogue" || run.ultTimer <= 1e-9) {
    run.ultPulseTimer = 0;
    return 0;
  }
  run.ultPulseTimer -= Math.max(0, dt);
  let ticks = 0;
  while (run.ultPulseTimer <= 1e-9 && ticks < 8) {
    run.ultPulseTimer += ROGUE_BLADE_STORM_TICK_INTERVAL;
    ticks++;
  }
  if (ticks >= 8 && run.ultPulseTimer <= 0) {
    run.ultPulseTimer = ROGUE_BLADE_STORM_TICK_INTERVAL;
  }
  return ticks;
}

/** 是否为法力职业（法师 / 猎人 / 牧师 / 圣骑士） */
export function hasManaResource(run: RunState): boolean {
  return run.classDef.resource.kind === "mana";
}

/** 法力职业每秒回复量（随冷却恢复倍率按指数缩放，避免急速/精进缩冷却反而加重蓝荒）；非 mana 职业为 0 */
export function manaRegenOf(run: RunState): number {
  if (!hasManaResource(run)) return 0;
  const base = run.classDef.resource.regen ?? 0;
  const cdMul = run.modifiers.cooldownMul > 0 ? run.modifiers.cooldownMul : 1;
  const factor = Math.min(
    BALANCE.run.manaRegenCooldownCap,
    Math.pow(1 / cdMul, BALANCE.run.manaRegenCooldownExponent),
  );
  return base * factor;
}

/** 施放技能的法力消耗；非法力职业恒为 0 */
export function skillManaCostOf(
  run: RunState,
  skill: { manaCost?: number },
): number {
  if (!hasManaResource(run)) return 0;
  return Math.max(0, skill.manaCost ?? 0);
}

/** 当前法力是否足够支付 cost */
export function canPayMana(run: RunState, cost: number): boolean {
  if (!hasManaResource(run)) return true;
  return run.resource + 1e-9 >= Math.max(0, cost);
}

/** 扣除法力；不足时不扣并返回 false */
export function payMana(run: RunState, cost: number): boolean {
  const need = Math.max(0, cost);
  if (!canPayMana(run, need)) return false;
  if (hasManaResource(run)) {
    run.resource = Math.max(0, run.resource - need);
  }
  return true;
}

/** 推进法力自动回复（仅 playing 逻辑帧调用），夹紧到上限 */
export function regenMana(run: RunState, dt: number): void {
  if (!hasManaResource(run)) return;
  const max = run.classDef.resource.max;
  run.resource = Math.min(
    max,
    run.resource + manaRegenOf(run) * Math.max(0, dt),
  );
}

/** 是否拥有能量第二资源（潜行者） */
export function hasEnergyResource(run: RunState): boolean {
  return Boolean(run.classDef.energy);
}

/** 能量每秒回复量；无能量职业为 0 */
export function energyRegenOf(run: RunState): number {
  return run.classDef.energy?.regen ?? 0;
}

/** 施放技能的能量消耗；无能量职业恒为 0 */
export function skillEnergyCostOf(
  run: RunState,
  skill: { energyCost?: number },
): number {
  if (!hasEnergyResource(run)) return 0;
  return Math.max(0, skill.energyCost ?? 0);
}

export function canPayEnergy(run: RunState, cost: number): boolean {
  if (!hasEnergyResource(run)) return true;
  return run.energy + 1e-9 >= Math.max(0, cost);
}

export function payEnergy(run: RunState, cost: number): boolean {
  const need = Math.max(0, cost);
  if (!canPayEnergy(run, need)) return false;
  if (hasEnergyResource(run)) {
    run.energy = Math.max(0, run.energy - need);
  }
  return true;
}

/** 推进能量自动回复（仅 playing 逻辑帧调用），夹紧到上限 */
export function regenEnergy(run: RunState, dt: number): void {
  const def = run.classDef.energy;
  if (!def) return;
  run.energy = Math.min(def.max, run.energy + def.regen * Math.max(0, dt));
}

/** 每点连击点的切割攻速加成与默认上限（10 点达到 200% 攻速） */
export const SLICE_SPEED_PER_POINT = BALANCE.run.sliceSpeedPerPoint;
export const SLICE_SPEED_CAP = BALANCE.run.sliceSpeedCap;

/** 切割攻速倍率：1 + 连击点 × 每点加成，夹紧在 [1, cap] */
export function sliceSpeedMultiplier(
  points: number,
  perPoint = SLICE_SPEED_PER_POINT,
  cap = SLICE_SPEED_CAP,
): number {
  const p = Math.max(0, Math.floor(points));
  return Math.min(Math.max(1, cap), 1 + p * Math.max(0, perPoint));
}

/** 当前切割增益提供的普攻攻速倍率（未生效为 1） */
export function sliceAttackSpeedMul(run: RunState): number {
  return run.sliceTimer > 0 ? Math.max(1, run.sliceSpeedMul) : 1;
}

/** 推进跨帧战斗增益计时：切割 / 隐身 / 闪避 / 残影；到期自动复位 */
export function tickCombatBuffs(run: RunState, dt: number): void {
  const d = Math.max(0, dt);
  if (run.sliceTimer > 0) {
    run.sliceTimer = Math.max(0, run.sliceTimer - d);
    if (run.sliceTimer <= 0) run.sliceSpeedMul = 1;
  }
  if (run.stealthTimer > 0)
    run.stealthTimer = Math.max(0, run.stealthTimer - d);
  if (run.evasionTimer > 0) {
    run.evasionTimer = Math.max(0, run.evasionTimer - d);
    if (run.evasionTimer <= 0) run.evasionBonus = 0;
  }
  if (run.decoyTimer > 0) run.decoyTimer = Math.max(0, run.decoyTimer - d);
  if (run.slowTimer > 0) {
    run.slowTimer = Math.max(0, run.slowTimer - d);
    if (run.slowTimer <= 0) run.slowMul = 1;
  }
  if (run.slowZoneTimer > 0) {
    run.slowZoneTimer = Math.max(0, run.slowZoneTimer - d);
    if (run.slowZoneTimer <= 0) run.slowZoneMul = 1;
  }
  if (run.runeSpeedTimer > 0)
    run.runeSpeedTimer = Math.max(0, run.runeSpeedTimer - d);
  if (run.frenzyTimer > 0) run.frenzyTimer = Math.max(0, run.frenzyTimer - d);
}

/** 闪避判定：处于闪避增益期间按概率完全避开一次可闪避伤害（消费玩法随机流） */
export function rollEvasion(run: RunState, rng: Rng): boolean {
  if (run.evasionTimer <= 0 || run.evasionBonus <= 0) return false;
  return rng.next() < Math.min(1, run.evasionBonus);
}

/** 消耗一次暗影步留下的必暴击标记；存在返回 true */
export function consumeGuaranteedCrit(run: RunState): boolean {
  if (!run.guaranteedCrit) return false;
  run.guaranteedCrit = false;
  return true;
}

/** 初始技能（1 键主动）完整冷却时长（吃攻速、大招攻速与精研） */
export function startSkillCooldownOf(run: RunState): number {
  return attackIntervalOf(
    run,
    run.classDef.startSkill,
    masteryStartCardId(run.classDef.id),
  );
}

/** 初始技能实际攻击间隔（秒）；传入精研卡 id 时额外计入精研冷却缩减 */
export function attackIntervalOf(
  run: RunState,
  skill: SkillDef,
  masteryCardId?: string,
): number {
  const mastery = masteryCardId
    ? masteryCooldownMul(masteryLevel(run, masteryCardId))
    : 1;
  return (
    (skill.cooldown * mastery) /
    (run.modifiers.attackSpeedMul *
      ultAttackSpeedMul(run) *
      sliceAttackSpeedMul(run) *
      frenzyAttackSpeedMul(run.frenzyTimer))
  );
}

/** 初始技能的基础伤害（已计入伤害、技能伤害、大招增伤与精研加成） */
export function skillBaseDamage(
  run: RunState,
  skill: SkillDef,
  masteryCardId?: string,
): number {
  const mastery = masteryCardId
    ? masteryDamageMul(masteryLevel(run, masteryCardId))
    : 1;
  return (
    skill.damage *
    run.modifiers.damageMul *
    run.modifiers.skillDmgMul *
    ultDamageMul(run) *
    mastery
  );
}

/** 受到伤害时的最终倍率 */
export function damageTakenMul(run: RunState): number {
  return run.modifiers.damageTakenMul * ultDamageTakenMul(run);
}

/** 应用一次攻击伤害；先扣护盾再扣血。返回实际扣血量 */
export function applyDamage(run: RunState, rawAmount: number): number {
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return 0;
  const amount = Math.max(0, rawAmount) * damageTakenMul(run);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  let remain = amount;
  if (run.shield > 0) {
    const absorbed = Math.min(run.shield, remain);
    run.shield -= absorbed;
    remain -= absorbed;
  }
  const before = run.hp;
  run.hp = Math.max(0, run.hp - remain);
  return before - run.hp;
}
