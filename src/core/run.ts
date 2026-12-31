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
import { createRegionStore, type RegionStore } from "./regions";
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
import { flurryAttackSpeedMul } from "./talents";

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
  /** 回蓝宝珠等物品提供的每秒额外资源回复（法力 / 怒气 / 能量各自独立） */
  manaRegenAdd: number;
  rageRegenAdd: number;
  energyRegenAdd: number;
  skillDmgMul: number;
  /** 受到伤害倍率（越低越肉） */
  damageTakenMul: number;
  /** 对近战攻击的常驻闪避率（0–1） */
  meleeDodgeChance: number;
  /** 击杀触发尸爆的概率（0–0.75） */
  corpseExplosionChance: number;
  /** 投射物额外弹射次数 */
  bounceCount: number;
  /** 投射物弹射每跳伤害额外倍率（遗物 / 天赋等外部加成，萨满被动不再提供） */
  bounceDmgMul: number;
  /** 冲刺冷却倍率（武僧被动「轻身」；独立于通用 cooldownMul） */
  dashCooldownMul: number;
  /** 投射物命中触发连锁闪电的概率 */
  chainLightningChance: number;
  /* ------------------------- 职业被动天赋卡 ------------------------- */
  /** 乱舞：每层攻速、最大层数与持续时间 */
  flurryPerStack: number;
  flurryMaxStacks: number;
  flurryDuration: number;
  /** 泰坦之握：顺劈溅射半径、最大目标数与伤害比例 */
  titanGripRadius: number;
  titanGripMaxTargets: number;
  titanGripDamagePct: number;
  /** 血之狂热：受击后每秒回复最大生命比例与持续时间 */
  bloodCrazeHealPctPerSec: number;
  bloodCrazeDuration: number;
  /** 复苏之风：触发阈值、总回复比例、持续、冷却与减速 */
  secondWindThreshold: number;
  secondWindHealPct: number;
  secondWindDuration: number;
  secondWindCooldown: number;
  secondWindSlowRadius: number;
  secondWindSlowPct: number;
  secondWindSlowDuration: number;
  /** 点燃 / 穿刺射击：暴击附加 DoT 比例与持续秒数 */
  critDotPct: number;
  critDotDur: number;
  /** 碎冰：引爆半径、伤害、减速与内置冷却 */
  shatterRadius: number;
  shatterDamagePct: number;
  shatterSlowPct: number;
  shatterSlowDuration: number;
  shatterCooldown: number;
  /** 奥术专注：触发概率、冷却缩短与持续秒数 */
  clearcastingChance: number;
  clearcastingCooldownCut: number;
  clearcastingDuration: number;
  /** 炽热连击：触发层数、爆炸半径与爆炸伤害比例 */
  hotStreakThreshold: number;
  hotStreakExplosionRadius: number;
  hotStreakExplosionPct: number;
  /** 独狼：分裂箭数量与伤害比例 */
  loneWolfSplitCount: number;
  loneWolfSplitDamagePct: number;
  /** 荷枪实弹：充能间隔与击杀刷新概率 */
  lockAndLoadInterval: number;
  lockAndLoadKillRefreshChance: number;
  /** 狙击训练：所需静止秒数与穿透数 */
  sniperRequiredTime: number;
  sniperPierce: number;
  /** 封印命运：影袭暴击额外连击点 */
  sealFateComboBonus: number;
  /** 致命偷袭：目标血量阈值与追加伤害比例 */
  lethalityThreshold: number;
  lethalityDamagePct: number;
  /** 致命毒药：影袭命中附加 DoT 比例与持续秒数 */
  startPoisonPct: number;
  startPoisonDur: number;
  /** 夜行者：额外连击点、暗影溅射半径与伤害比例 */
  nightstalkerComboBonus: number;
  nightstalkerSplashRadius: number;
  nightstalkerSplashPct: number;
  /** 圣光涌动：触发概率、治疗比例与回蓝量 */
  surgeOfLightChance: number;
  surgeOfLightHealPct: number;
  surgeOfLightMana: number;
  /** 吸血鬼的拥抱：伤害吸血比例 */
  lifestealPct: number;
  /** 精神分流：持续、每秒回蓝与惩击弹射参数 */
  spiritTapDuration: number;
  spiritTapManaPerSec: number;
  spiritTapBounceTargets: number;
  spiritTapBounceDamagePct: number;
  spiritTapBounceRange: number;
  /** 救赎之魂：致命伤害时回复比例与无敌秒数 */
  spiritOfRedemptionHealPct: number;
  spiritOfRedemptionInvuln: number;
  /** 命令圣印：触发概率、半径与伤害比例 */
  sealOfCommandChance: number;
  sealOfCommandRadius: number;
  sealOfCommandDamagePct: number;
  /** 复仇：最大层数、圣光冲击半径与伤害比例 */
  vengeanceMaxStacks: number;
  vengeanceShockRadius: number;
  vengeanceShockDamagePct: number;
  /** 炽热防御者：低血阈值、减伤、免死回血比例与冷却 */
  ardentDefenderThreshold: number;
  ardentDefenderLowHpDr: number;
  ardentDefenderSaveHealPct: number;
  ardentDefenderCooldown: number;
  /** 清算：受击触发概率与必暴击增伤倍率 */
  reckoningChance: number;
  reckoningDamageMul: number;
  /* ------------------------- 萨满 / 恶魔猎手 / 武僧天赋卡 ------------------------- */
  /** 邪能甲壳：恶魔变形额外减伤与开启回血比例 */
  dhTransformExtraDr: number;
  dhTransformHealPct: number;
  /** 噬魂：击杀回复最大生命比例；不倦追猎：击杀缩短大招冷却秒数 */
  dhKillHealPct: number;
  dhKillUltCdCut: number;
  /** 猎魔身法：冲刺后获得护盾比例与持续秒数 */
  dhDashShieldPct: number;
  dhDashShieldDur: number;
  /** 大地守护：大地护盾额外减伤与受击回血加成比例 */
  shamanEarthExtraDr: number;
  shamanEarthHealBonusPct: number;
  /** 雷鸣新生：元素过载触发回血比例 */
  shamanFinisherHealPct: number;
  /** 大地共鸣：拥有大地护盾期间伤害加成比例 */
  shamanEarthDamageBonus: number;
  /** 醉意护体：拥有护盾期间受到伤害降低比例 */
  monkShieldDr: number;
  /** 吐纳：每消耗 1 点真气回复的最大生命比例 */
  monkComboHealPct: number;
  /** 轻身铁步：冲刺后减伤持续时间与减伤比例 */
  dashGuardDuration: number;
  dashGuardDr: number;
  /** 闪转腾挪：完美闪避额外回复生命比例与资源量 */
  perfectDodgeExtraHealPct: number;
  perfectDodgeExtraResource: number;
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
    manaRegenAdd: 0,
    rageRegenAdd: 0,
    energyRegenAdd: 0,
    skillDmgMul: 1,
    damageTakenMul: 1,
    meleeDodgeChance: 0,
    corpseExplosionChance: 0,
    bounceCount: 0,
    bounceDmgMul: 1,
    dashCooldownMul: 1,
    chainLightningChance: 0,
    flurryPerStack: 0,
    flurryMaxStacks: 0,
    flurryDuration: 0,
    titanGripRadius: 0,
    titanGripMaxTargets: 0,
    titanGripDamagePct: 0,
    bloodCrazeHealPctPerSec: 0,
    bloodCrazeDuration: 0,
    secondWindThreshold: 0,
    secondWindHealPct: 0,
    secondWindDuration: 0,
    secondWindCooldown: 0,
    secondWindSlowRadius: 0,
    secondWindSlowPct: 0,
    secondWindSlowDuration: 0,
    critDotPct: 0,
    critDotDur: 0,
    shatterRadius: 0,
    shatterDamagePct: 0,
    shatterSlowPct: 0,
    shatterSlowDuration: 0,
    shatterCooldown: 0,
    clearcastingChance: 0,
    clearcastingCooldownCut: 0,
    clearcastingDuration: 0,
    hotStreakThreshold: 0,
    hotStreakExplosionRadius: 0,
    hotStreakExplosionPct: 0,
    loneWolfSplitCount: 0,
    loneWolfSplitDamagePct: 0,
    lockAndLoadInterval: 0,
    lockAndLoadKillRefreshChance: 0,
    sniperRequiredTime: 0,
    sniperPierce: 0,
    sealFateComboBonus: 0,
    lethalityThreshold: 0,
    lethalityDamagePct: 0,
    startPoisonPct: 0,
    startPoisonDur: 0,
    nightstalkerComboBonus: 0,
    nightstalkerSplashRadius: 0,
    nightstalkerSplashPct: 0,
    surgeOfLightChance: 0,
    surgeOfLightHealPct: 0,
    surgeOfLightMana: 0,
    lifestealPct: 0,
    spiritTapDuration: 0,
    spiritTapManaPerSec: 0,
    spiritTapBounceTargets: 0,
    spiritTapBounceDamagePct: 0,
    spiritTapBounceRange: 0,
    spiritOfRedemptionHealPct: 0,
    spiritOfRedemptionInvuln: 0,
    sealOfCommandChance: 0,
    sealOfCommandRadius: 0,
    sealOfCommandDamagePct: 0,
    vengeanceMaxStacks: 0,
    vengeanceShockRadius: 0,
    vengeanceShockDamagePct: 0,
    ardentDefenderThreshold: 0,
    ardentDefenderLowHpDr: 0,
    ardentDefenderSaveHealPct: 0,
    ardentDefenderCooldown: 0,
    reckoningChance: 0,
    reckoningDamageMul: 1,
    dhTransformExtraDr: 0,
    dhTransformHealPct: 0,
    dhKillHealPct: 0,
    dhKillUltCdCut: 0,
    dhDashShieldPct: 0,
    dhDashShieldDur: 0,
    shamanEarthExtraDr: 0,
    shamanEarthHealBonusPct: 0,
    shamanFinisherHealPct: 0,
    shamanEarthDamageBonus: 0,
    monkShieldDr: 0,
    monkComboHealPct: 0,
    dashGuardDuration: 0,
    dashGuardDr: 0,
    perfectDodgeExtraHealPct: 0,
    perfectDodgeExtraResource: 0,
  };
}

export interface RunState {
  seed: number;
  /** 玩法随机流：刷怪、词缀、暴击、抽卡等 */
  rng: Rng;
  /** 纯表现随机流：粒子散布、飘字抖动等，不能影响玩法随机序列 */
  fxRng: Rng;
  /** 各地标进度（灵泉剩余池、藏宝点守卫战状态、祭坛点亮状态），key 为地标 id */
  landmarks: LandmarkStore;
  /** 各片区滞留计时与探访记忆，key 为 "片区dx,片区dy" */
  regions: RegionStore;
  /** 已触发过屋内宝箱的小屋 id 集合（每局重置） */
  lootedHouseChests: Record<string, boolean>;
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
  /** 已学会的可学习技能 id（本职业专属 + 通用技能，最多 6 个） */
  learnedSkills: string[];
  /** 初始技能（1 键主动施放）的剩余冷却（秒） */
  startSkillCooldown: number;
  /** 可学习技能的剩余冷却（秒），键为技能 id */
  skillCooldowns: Record<string, number>;
  /** 引导类技能剩余秒数（如武僧旋风腿）；>0 时普通攻击停止 */
  channelTimer: number;
  /** 盾反等短时反射敌方伤害：剩余秒数与反射比例 */
  damageReflectTimer: number;
  damageReflectPct: number;
  /** 恶魔猎手邪能冲锋强化窗口：下一次战刃横扫增伤并回能 */
  felEmpowerTimer: number;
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
  /** 战士自动终结技（狂怒旋风）剩余冷却（秒） */
  finisherCooldown: number;
  /** 切割：普攻攻速增益剩余秒数与当前倍率（未生效为 0 / 1） */
  sliceTimer: number;
  sliceSpeedMul: number;
  /** 血刃：普攻增伤与吸血增益剩余秒数、当前增伤倍率、吸血比例与回血转伤比例（未生效为 0 / 1 / 0 / 0） */
  bloodTimer: number;
  bloodDmgMul: number;
  bloodHealPct: number;
  bloodHealDmgPct: number;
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
  /** 烟雾弹：隐身结束后开启的近战闪避待触发参数与生效计时 */
  pendingPostStealthEvasion: boolean;
  pendingPostStealthEvasionDuration: number;
  pendingPostStealthEvasionBonus: number;
  pendingPostStealthEvasionMeleeOnly: boolean;
  meleeEvasionTimer: number;
  meleeEvasionBonus: number;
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
  /** 乱舞层数与剩余秒数 */
  flurryStacks: number;
  flurryTimer: number;
  /** 血之狂热剩余秒数 */
  bloodCrazeTimer: number;
  /** 复苏之风冷却与持续回血剩余秒数 */
  secondWindCooldownTimer: number;
  secondWindHealTimer: number;
  /** 碎冰内置冷却剩余秒数 */
  shatterCooldownTimer: number;
  /** 清晰预兆是否就绪与剩余秒数 */
  clearcastingReady: boolean;
  clearcastingTimer: number;
  /** 炽热连击当前层数与待触发的烈焰爆炸 */
  hotStreakStacks: number;
  hotStreakExplosionPending: boolean;
  /** 独狼齐射充能 */
  loneWolfReady: boolean;
  /** 荷枪实弹充能剩余秒数（0 表示就绪） */
  lockAndLoadTimer: number;
  /** 狙击训练静止计时（秒） */
  standStillTimer: number;
  /** 夜行者：下一次攻击必暴击与待触发暗影溅射 */
  nightstalkerReady: boolean;
  nightstalkerStrikePending: boolean;
  /** 精神分流剩余秒数 */
  spiritTapTimer: number;
  /** 救赎之魂本局是否已触发 */
  spiritOfRedemptionUsed: boolean;
  /** 复仇当前层数 */
  vengeanceStacks: number;
  /** 炽热防御者免死冷却剩余秒数 */
  ardentDefenderCooldownTimer: number;
  /** 清算：下一次伤害必定暴击并增伤 */
  reckoningReady: boolean;
  /** 固定职业主动技能（法师唤醒）冷却、持续与受击减半计时 */
  classSkillCooldown: number;
  classSkillTimer: number;
  classSkillHalvedTimer: number;
  /** 护盾层数类固定职业技能（萨满大地护盾）剩余层数 */
  classSkillCharges: number;
  /** 冲刺后减伤增益剩余秒数（武僧轻身铁步） */
  dashGuardTimer: number;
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
    regions: createRegionStore(),
    lootedHouseChests: {},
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
    channelTimer: 0,
    damageReflectTimer: 0,
    damageReflectPct: 0,
    felEmpowerTimer: 0,
    dashCooldown: 0,
    invuln: 0,
    ultCooldown: 0,
    ultTimer: 0,
    ultPulseTimer: 0,
    lastFinisherTime: -1,
    finisherCooldown: 0,
    sliceTimer: 0,
    sliceSpeedMul: 1,
    bloodTimer: 0,
    bloodDmgMul: 1,
    bloodHealPct: 0,
    bloodHealDmgPct: 0,
    slowTimer: 0,
    slowMul: 1,
    slowZoneTimer: 0,
    slowZoneMul: 1,
    stealthTimer: 0,
    evasionTimer: 0,
    evasionBonus: 0,
    pendingPostStealthEvasion: false,
    pendingPostStealthEvasionDuration: 0,
    pendingPostStealthEvasionBonus: 0,
    pendingPostStealthEvasionMeleeOnly: false,
    meleeEvasionTimer: 0,
    meleeEvasionBonus: 0,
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
    flurryStacks: 0,
    flurryTimer: 0,
    bloodCrazeTimer: 0,
    secondWindCooldownTimer: 0,
    secondWindHealTimer: 0,
    shatterCooldownTimer: 0,
    clearcastingReady: false,
    clearcastingTimer: 0,
    hotStreakStacks: 0,
    hotStreakExplosionPending: false,
    loneWolfReady: false,
    lockAndLoadTimer: 0,
    standStillTimer: 0,
    nightstalkerReady: false,
    nightstalkerStrikePending: false,
    spiritTapTimer: 0,
    spiritOfRedemptionUsed: false,
    vengeanceStacks: 0,
    ardentDefenderCooldownTimer: 0,
    reckoningReady: false,
    classSkillCooldown: 0,
    classSkillTimer: 0,
    classSkillHalvedTimer: 0,
    classSkillCharges: 0,
    dashGuardTimer: 0,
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
      mods.meleeDodgeChance += BALANCE.run.classPassives.rogueMeleeDodgeChance;
      break;
    case "priest":
      mods.regen += BALANCE.run.classPassives.priestRegenAdd;
      break;
    case "shaman":
      mods.rageRegenAdd += BALANCE.run.classPassives.shamanRageRegenAdd;
      break;
    case "demon-hunter":
      mods.meleeDodgeChance +=
        BALANCE.run.classPassives.demonHunterMeleeDodgeChance;
      mods.critChance += BALANCE.run.classPassives.demonHunterCritChanceAdd;
      break;
    case "monk":
      mods.moveSpeedMul *= BALANCE.run.classPassives.monkMoveSpeedMul;
      mods.dashCooldownMul *= BALANCE.run.classPassives.monkDashCooldownMul;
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

/** 治疗并返回实际回复量；牧师溢出的治疗按比例转化为法力 */
export function heal(run: RunState, amount: number): number {
  if (!Number.isFinite(amount) || !(amount > 0)) return 0;
  const before = run.hp;
  run.hp = Math.min(run.maxHp, run.hp + amount);
  const healed = run.hp - before;
  run.totalHealed += healed;
  const overflow = amount - healed;
  if (
    overflow > 0 &&
    run.classDef.id === "priest" &&
    run.classDef.resource.kind === "mana"
  ) {
    const gain = overflow * BALANCE.run.priestOverhealManaRatio;
    run.resource = Math.min(run.classDef.resource.max, run.resource + gain);
  }
  return healed;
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
  const resourceGain =
    Math.max(
      1,
      Math.round(run.classDef.resource.max * PERFECT_DODGE_RESOURCE_PCT),
    ) + Math.max(0, Math.round(run.modifiers.perfectDodgeExtraResource));
  const before = run.hp;
  heal(
    run,
    run.maxHp *
      (PERFECT_DODGE_HEAL_PCT +
        Math.max(0, run.modifiers.perfectDodgeExtraHealPct)),
  );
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
    run.baseHp *= 1 + BALANCE.run.levelBaseHpGrowthPct;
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
    frenzyMoveMul(run.frenzyTimer) *
    ultMoveSpeedMul(run)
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
  if (run.classDef.id === "shaman")
    return BALANCE.run.ultBuffs.shamanAttackSpeedMul;
  if (run.classDef.id === "demon-hunter")
    return BALANCE.run.ultBuffs.demonHunterAttackSpeedMul;
  return 1;
}

/** 大招增益：暴击率加成 */
export function ultCritBonus(run: RunState): number {
  if (run.ultTimer <= 0) return 0;
  if (run.classDef.id === "hunter") return BALANCE.run.ultBuffs.hunterCritBonus;
  if (run.classDef.id === "rogue") return BALANCE.run.ultBuffs.rogueCritBonus;
  if (run.classDef.id === "demon-hunter")
    return BALANCE.run.ultBuffs.demonHunterCritBonus;
  return 0;
}

/** 大招增益：移动速度倍率（萨满嗜血术 / 恶魔猎手恶魔变形） */
export function ultMoveSpeedMul(run: RunState): number {
  if (run.ultTimer <= 0) return 1;
  if (run.classDef.id === "shaman")
    return BALANCE.run.ultBuffs.shamanMoveSpeedMul;
  if (run.classDef.id === "demon-hunter")
    return BALANCE.run.ultBuffs.demonHunterMoveSpeedMul;
  return 1;
}

/** 大招增益：冷却恢复速度倍率（萨满嗜血术，乘在冷却计时推进速率上） */
export function ultCooldownRecoveryMul(run: RunState): number {
  if (run.ultTimer <= 0) return 1;
  if (run.classDef.id === "shaman")
    return BALANCE.run.ultBuffs.shamanCooldownRecoveryMul;
  return 1;
}

/** 大招增益：伤害倍率 */
export function ultDamageMul(_run: RunState): number {
  return 1;
}

/** 圣骑士大招（圣佑术）：持续期间免疫一切伤害 */
export function isUltInvulnerable(run: RunState): boolean {
  return run.ultTimer > 0 && run.classDef.id === "paladin";
}

/** 是否处于武僧大招「烈酒豪饮」原地引导中：期间无法移动、冲刺、施放技能与自动普攻 */
export function isChannelingUlt(run: RunState): boolean {
  return run.ultTimer > 0 && run.classDef.id === "monk";
}

/** 是否处于技能引导中（如武僧旋风腿）：期间普通攻击停止 */
export function isChannelingSkill(run: RunState): boolean {
  return run.channelTimer > 0;
}

/** 开启短时伤害反射（战士盾反等） */
export function grantDamageReflect(
  run: RunState,
  pct: number,
  durationSec: number,
): void {
  if (
    !Number.isFinite(pct) ||
    !Number.isFinite(durationSec) ||
    pct <= 0 ||
    durationSec <= 0
  )
    return;
  run.damageReflectPct = Math.min(1, Math.max(run.damageReflectPct, pct));
  run.damageReflectTimer = Math.max(run.damageReflectTimer, durationSec);
}

/** 当前反射姿态按实际承伤返回反弹伤害（无姿态或非法伤害返回 0） */
export function damageReflectAmount(
  run: RunState,
  damageReceived: number,
): number {
  if (run.damageReflectTimer <= 0) return 0;
  if (!Number.isFinite(damageReceived) || damageReceived <= 0) return 0;
  return damageReceived * Math.max(0, run.damageReflectPct);
}

/** 邪能冲锋后开启 4 秒强化窗口 */
export function armFelEmpower(run: RunState, durationSec = 4): void {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return;
  run.felEmpowerTimer = Math.max(run.felEmpowerTimer, durationSec);
}

/** 消耗邪能冲锋强化窗口：激活时返回 true */
export function consumeFelEmpower(run: RunState): boolean {
  if (run.felEmpowerTimer <= 0) return false;
  run.felEmpowerTimer = 0;
  return true;
}

/** 大招增益：受伤倍率（盾墙减伤 / 圣佑术无敌） */
export function ultDamageTakenMul(run: RunState): number {
  if (run.ultTimer <= 0) return 1;
  if (run.classDef.id === "warrior")
    return BALANCE.run.ultBuffs.warriorDamageTakenMul;
  if (run.classDef.id === "demon-hunter") {
    const extraDr = Math.min(
      0.9,
      Math.max(0, run.modifiers.dhTransformExtraDr),
    );
    return BALANCE.run.ultBuffs.demonHunterDamageTakenMul * (1 - extraDr);
  }
  if (run.classDef.id === "monk")
    return BALANCE.run.ultBuffs.monkDamageTakenMul;
  if (run.classDef.id === "paladin") return 0;
  return 1;
}

/** 大招增益：每秒额外回复 */
export function ultRegenPerSec(run: RunState): number {
  if (run.ultTimer <= 0) return 0;
  if (run.classDef.id === "paladin")
    return run.maxHp * BALANCE.run.ultBuffs.paladinRegenMaxHpPerSec;
  return 0;
}

/** 武僧大招「烈酒豪饮」：引导期间将实际承伤的 50% 反弹给攻击者 */
export const ULT_MONK_DAMAGE_REFLECT_PCT = BALANCE.run.ultMonkDamageReflectPct;
export function ultDamageReflectPct(run: RunState): number {
  if (!isChannelingUlt(run)) return 0;
  return Math.max(0, ULT_MONK_DAMAGE_REFLECT_PCT);
}
/** 按实际受到的伤害（扣血 + 护盾吸收之和）计算反弹伤害 */
export function monkUltReflectDamage(
  run: RunState,
  damageReceived: number,
): number {
  if (!Number.isFinite(damageReceived) || damageReceived <= 0) return 0;
  return damageReceived * ultDamageReflectPct(run);
}

/** 武僧大招「烈酒豪饮」：原地引导 6 秒，每秒回复 15% 最大生命，溢出治疗转为永久保留护盾（不随大招结束消失） */
export const ULT_MONK_HEAL_PCT_PER_SEC = BALANCE.run.ultMonkHealPctPerSec;

/** 原地结算武僧大招回复（不分配对象；非武僧/未引导时直接返回） */
export function tickMonkUltDrinkInPlace(run: RunState, dt: number): void {
  if (run.classDef.id !== "monk" || run.ultTimer <= 0) return;
  const d = Math.min(Number.isFinite(dt) ? Math.max(0, dt) : 0, run.ultTimer);
  if (d <= 0) return;
  const amount = run.maxHp * ULT_MONK_HEAL_PCT_PER_SEC * d;
  const hpBefore = run.hp;
  heal(run, amount);
  const healed = run.hp - hpBefore;
  const overflow = amount - healed;
  if (overflow > 1e-9) {
    grantShield(run, overflow / run.maxHp, 0);
  }
}

/** 测试/统计用包装：返回本次实际回血与护盾增量 */
export function tickMonkUltDrink(
  run: RunState,
  dt: number,
): { healed: number; shieldGained: number } {
  if (run.classDef.id !== "monk" || run.ultTimer <= 0) {
    return { healed: 0, shieldGained: 0 };
  }
  const hpBefore = run.hp;
  const shieldBefore = run.shield;
  tickMonkUltDrinkInPlace(run, dt);
  return {
    healed: run.hp - hpBefore,
    shieldGained: run.shield - shieldBefore,
  };
}

/** 推进大招计时与限时护盾计时；无时限护盾（shieldTimer=0，如烈酒豪饮溢出盾）保留至被击破 */
export function tickUltAndShieldTimers(run: RunState, dt: number): void {
  const d = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  if (d <= 0) return;
  if (run.ultTimer > 0) {
    run.ultTimer = Math.max(0, run.ultTimer - d);
  }
  if (run.shieldTimer > 0) {
    run.shieldTimer -= d;
    if (run.shieldTimer <= 0) {
      run.shieldTimer = 0;
      run.shield = 0;
    }
  }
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

/** 受击掉光 100% 最大生命时折算的怒气总量（按实际掉血比例线性折算） */
export const RAGE_FROM_DAMAGE_FULL_HP = BALANCE.run.rageFromDamageFullHp;
/** 受击怒气：按本次实际失去的生命占最大生命比例折算（满比例 200 怒气） */
export function rageFromDamageTaken(hpLost: number, maxHp: number): number {
  if (
    !Number.isFinite(hpLost) ||
    !Number.isFinite(maxHp) ||
    hpLost <= 0 ||
    maxHp <= 0
  )
    return 0;
  return Math.min(1, hpLost / maxHp) * RAGE_FROM_DAMAGE_FULL_HP;
}

/** 是否为法力职业（法师 / 猎人 / 牧师 / 圣骑士） */
export function hasManaResource(run: RunState): boolean {
  return run.classDef.resource.kind === "mana";
}

/** 是否为怒气/满值自动终结技槽职业（战士怒气、萨满漩涡值） */
export function hasRageResource(run: RunState): boolean {
  return run.classDef.resource.kind === "rage";
}

/** 施放技能的怒气消耗；非怒气职业恒为 0 */
export function skillRageCostOf(
  run: RunState,
  skill: { rageCost?: number },
): number {
  if (!hasRageResource(run)) return 0;
  return Math.max(0, skill.rageCost ?? 0);
}

/** 当前怒气是否足够支付 cost */
export function canPayRage(run: RunState, cost: number): boolean {
  if (!hasRageResource(run)) return true;
  return run.resource + 1e-9 >= Math.max(0, cost);
}

/** 扣除怒气；不足时不扣并返回 false */
export function payRage(run: RunState, cost: number): boolean {
  const need = Math.max(0, cost);
  if (!canPayRage(run, need)) return false;
  if (hasRageResource(run)) {
    run.resource = Math.max(0, run.resource - need);
  }
  return true;
}

/** 技能施放成功固定获得的怒气；非怒气职业恒为 0 */
export function skillRageGainOf(
  run: RunState,
  skill: { rageGain?: number },
): number {
  if (!hasRageResource(run)) return 0;
  return Math.max(0, skill.rageGain ?? 0);
}

/** 法力职业每秒回复量：基础回蓝随冷却恢复缩放 + 回蓝宝珠等物品固定加成；非 mana 职业为 0 */
export function manaRegenOf(run: RunState): number {
  if (!hasManaResource(run)) return 0;
  const base = run.classDef.resource.regen ?? 0;
  const cdMul = run.modifiers.cooldownMul > 0 ? run.modifiers.cooldownMul : 1;
  const factor = Math.min(
    BALANCE.run.manaRegenCooldownCap,
    Math.pow(1 / cdMul, BALANCE.run.manaRegenCooldownExponent),
  );
  return base * factor + Math.max(0, run.modifiers.manaRegenAdd);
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

/** 圣骑士普通攻击每次命中回复的法力 */
export const PALADIN_BASIC_ATTACK_MANA_GAIN =
  BALANCE.run.paladinBasicAttackManaGain;
/** 圣骑士普通攻击施放成功回复法力（其他职业为 0），返回实际回复量 */
export function paladinBasicAttackManaGain(run: RunState): number {
  if (run.classDef.id !== "paladin") return 0;
  const before = run.resource;
  run.resource = Math.min(
    run.classDef.resource.max,
    run.resource + PALADIN_BASIC_ATTACK_MANA_GAIN,
  );
  return run.resource - before;
}

/** 恶魔猎手普通攻击每次命中回复的邪能 */
export const DEMON_HUNTER_BASIC_ATTACK_MANA_GAIN =
  BALANCE.run.demonHunterBasicAttackManaGain;
/** 恶魔猎手普通攻击施放成功回复邪能（其他职业为 0），返回实际回复量 */
export function demonHunterBasicAttackManaGain(run: RunState): number {
  if (run.classDef.id !== "demon-hunter") return 0;
  const before = run.resource;
  run.resource = Math.min(
    run.classDef.resource.max,
    run.resource + DEMON_HUNTER_BASIC_ATTACK_MANA_GAIN,
  );
  return run.resource - before;
}

/** 怒气职业每秒额外回复的怒气（回蓝宝珠等物品提供）；非怒气职业为 0 */
export function rageRegenOf(run: RunState): number {
  if (run.classDef.resource.kind !== "rage") return 0;
  return Math.max(0, run.modifiers.rageRegenAdd);
}

/** 推进怒气自动回复；从非满值跨到满值时返回 true（供场景判定自动终结技） */
export function regenRage(run: RunState, dt: number): boolean {
  const perSec = rageRegenOf(run);
  if (perSec <= 0) return false;
  const max = run.classDef.resource.max;
  if (run.resource >= max) return false;
  run.resource = Math.min(max, run.resource + perSec * Math.max(0, dt));
  return run.resource >= max;
}

/* ------------------------- 战士自动终结技（狂怒旋风） ------------------------- */

/** 狂怒旋风每次消耗的怒气 */
export const WARRIOR_FINISHER_RAGE_COST = BALANCE.run.warriorFinisherRageCost;
/** 狂怒旋风基础冷却（秒，受 cooldownMul 缩短） */
export const WARRIOR_FINISHER_COOLDOWN = BALANCE.run.warriorFinisherCooldown;

/** 怒气满值且狂怒旋风冷却完毕时可自动施放 */
export function canAutoCastFinisher(run: RunState): boolean {
  if (run.classDef.resource.kind !== "rage") return false;
  return (
    run.resource + 1e-9 >= run.classDef.resource.max &&
    run.finisherCooldown <= 0
  );
}

/** 推进狂怒旋风冷却（仅 playing 逻辑帧调用，dt 已含冷却恢复倍率） */
export function tickFinisherCooldown(run: RunState, dt: number): void {
  const d = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  if (run.finisherCooldown > 0) {
    run.finisherCooldown = Math.max(0, run.finisherCooldown - d);
  }
}

/** 当前怒气职业的自动终结技资源消耗（战士狂怒旋风 40、萨满元素过载 100） */
export function finisherResourceCostOf(run: RunState): number {
  if (run.classDef.id === "shaman")
    return BALANCE.run.shamanFinisherResourceCost;
  return WARRIOR_FINISHER_RAGE_COST;
}

/** 当前怒气职业的自动终结技基础冷却（未乘 cooldownMul） */
export function finisherCooldownBaseOf(run: RunState): number {
  if (run.classDef.id === "shaman") return BALANCE.run.shamanFinisherCooldown;
  return WARRIOR_FINISHER_COOLDOWN;
}

/** 释放自动终结技：按职业扣除资源并进入冷却；条件不满足返回 false 且不改状态 */
export function triggerAutoFinisher(run: RunState): boolean {
  if (!canAutoCastFinisher(run)) return false;
  const cdMul = run.modifiers.cooldownMul > 0 ? run.modifiers.cooldownMul : 1;
  run.resource = Math.max(0, run.resource - finisherResourceCostOf(run));
  run.finisherCooldown = finisherCooldownBaseOf(run) * cdMul;
  run.lastFinisherTime = run.time;
  return true;
}

/* ------------------------- 固定职业主动技能（唤醒 / 大地护盾） ------------------------- */

/** 固定职业技能是否为护盾层数类（萨满大地护盾） */
export function isClassSkillChargeShield(run: RunState): boolean {
  return (run.classDef.classSkill?.charges ?? 0) > 0;
}

/** 是否可以施放固定职业主动技能（唤醒不可叠加持续；大地护盾冷却完毕即可刷新层数） */
export function canStartClassSkill(run: RunState): boolean {
  const def = run.classDef.classSkill;
  if (!def) return false;
  if ((def.charges ?? 0) > 0) return run.classSkillCooldown <= 0;
  return run.classSkillCooldown <= 0 && run.classSkillTimer <= 0;
}

/** 施放固定职业主动技能；成功进入持续/刷新区数并开始冷却（受 cooldownMul 影响） */
export function startClassSkill(run: RunState): boolean {
  const def = run.classDef.classSkill;
  if (!def || !canStartClassSkill(run)) return false;
  const cdMul = run.modifiers.cooldownMul > 0 ? run.modifiers.cooldownMul : 1;
  run.classSkillCooldown = def.cooldown * cdMul;
  run.classSkillTimer = 0;
  run.classSkillHalvedTimer = 0;
  if ((def.charges ?? 0) > 0) {
    run.classSkillCharges = Math.floor(def.charges ?? 0);
  } else {
    run.classSkillTimer = def.duration ?? 0;
  }
  if ((def.healPct ?? 0) > 0) {
    heal(run, run.maxHp * Math.min(1, Math.max(0, def.healPct ?? 0)));
  }
  return true;
}

/** 大地护盾是否生效中（剩余层数 > 0） */
export function hasEarthShield(run: RunState): boolean {
  return isClassSkillChargeShield(run) && run.classSkillCharges > 0;
}

/** 大地护盾存在期间受到的伤害倍率（基础 0.8 × 天赋「大地守护」额外减伤） */
export function earthShieldDamageTakenMul(run: RunState): number {
  if (!hasEarthShield(run)) return 1;
  const def = run.classDef.classSkill;
  const base = Math.min(1, Math.max(0, def?.damageTakenMul ?? 1));
  const extra = Math.min(1, Math.max(0, run.modifiers.shamanEarthExtraDr));
  return base * (1 - extra);
}

/** 被直接攻击时结算大地护盾：消耗 1 层并回复最大生命（含天赋加成）；无护盾返回 null */
export function consumeEarthShieldOnHit(
  run: RunState,
): { chargesLeft: number; healed: number } | null {
  if (!hasEarthShield(run)) return null;
  const def = run.classDef.classSkill;
  run.classSkillCharges = Math.max(0, run.classSkillCharges - 1);
  const healPct =
    Math.max(0, def?.hitHealPct ?? 0) +
    Math.max(0, run.modifiers.shamanEarthHealBonusPct);
  const healed = heal(run, run.maxHp * healPct);
  return { chargesLeft: run.classSkillCharges, healed };
}

/** 玩家被攻击：唤醒类技能持续期间进入（或刷新）效果减半计时，返回是否新进入减半 */
export function noteClassSkillPlayerHit(run: RunState): boolean {
  const def = run.classDef.classSkill;
  if (!def || !(def.pctPerSec && def.pctPerSec > 0)) return false;
  if (run.classSkillTimer <= 0) return false;
  const newly = run.classSkillHalvedTimer <= 0;
  run.classSkillHalvedTimer = Math.max(
    run.classSkillHalvedTimer,
    def.hitHalveDuration ?? 0,
  );
  return newly;
}

/** 当前固定职业主动技能回复倍率（被攻击后的减半窗口内为 hitHalveMul） */
export function classSkillRateMul(run: RunState): number {
  const def = run.classDef.classSkill;
  if (
    !def ||
    !(def.pctPerSec && def.pctPerSec > 0) ||
    run.classSkillTimer <= 0 ||
    run.classSkillHalvedTimer <= 0
  )
    return 1;
  return def.hitHalveMul ?? 1;
}

/** 推进唤醒类固定职业技能：每秒回复最大生命与最大法力，受击减半窗口内按倍率折算 */
export function tickClassSkill(run: RunState, dt: number): void {
  const def = run.classDef.classSkill;
  if (!def || !(def.pctPerSec && def.pctPerSec > 0)) return;
  if (run.classSkillTimer <= 0) return;
  const halveMul = def.hitHalveMul ?? 1;
  let remain = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  let guard = 0;
  while (remain > 1e-9 && run.classSkillTimer > 1e-9 && guard++ < 8) {
    const halved = run.classSkillHalvedTimer > 0;
    let step = Math.min(remain, run.classSkillTimer);
    if (halved) step = Math.min(step, run.classSkillHalvedTimer);
    if (step <= 0) break;
    const rate = def.pctPerSec * (halved ? halveMul : 1);
    const hpGain = run.maxHp * rate * step;
    if (hpGain > 0) heal(run, hpGain);
    if (run.classDef.resource.kind === "mana") {
      run.resource = Math.min(
        run.classDef.resource.max,
        run.resource + run.classDef.resource.max * rate * step,
      );
    }
    run.classSkillTimer = Math.max(0, run.classSkillTimer - step);
    if (run.classSkillHalvedTimer > 0) {
      run.classSkillHalvedTimer = Math.max(0, run.classSkillHalvedTimer - step);
    }
    remain -= step;
    if (run.classSkillTimer <= 1e-9) {
      run.classSkillTimer = 0;
      run.classSkillHalvedTimer = 0;
      break;
    }
  }
}

/** 是否拥有能量第二资源（潜行者） */
export function hasEnergyResource(run: RunState): boolean {
  return Boolean(run.classDef.energy);
}

/** 能量每秒回复量（基础回复 + 回蓝宝珠等物品加成）；无能量职业为 0 */
export function energyRegenOf(run: RunState): number {
  if (!run.classDef.energy) return 0;
  return run.classDef.energy.regen + Math.max(0, run.modifiers.energyRegenAdd);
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
  run.energy = Math.min(
    def.max,
    run.energy + energyRegenOf(run) * Math.max(0, dt),
  );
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

/** 当前血刃增益提供的普攻伤害倍率（未生效为 1） */
export function basicAttackDamageMul(run: RunState): number {
  return run.bloodTimer > 0 ? Math.max(1, run.bloodDmgMul) : 1;
}

/** 当前血刃增益提供的普攻吸血比例（未生效为 0） */
export function basicAttackLifestealPct(run: RunState): number {
  return run.bloodTimer > 0 ? Math.max(0, run.bloodHealPct) : 0;
}

/** 当前血刃增益提供的回血转伤比例（未生效为 0） */
export function bloodEdgeHealDamagePct(run: RunState): number {
  return run.bloodTimer > 0 ? Math.max(0, run.bloodHealDmgPct) : 0;
}

/** 普攻实际造成伤害按血刃吸血比例回复生命，返回实际回复量（满血为 0） */
export function applyBasicAttackLifesteal(
  run: RunState,
  dealt: number,
): number {
  if (!Number.isFinite(dealt) || dealt <= 0) return 0;
  const pct = basicAttackLifestealPct(run);
  if (pct <= 0) return 0;
  return heal(run, dealt * pct);
}

/** 合并同类限时增益：不同倍率与时长不互相拼接，更强增益整组覆盖，同倍率取较长时长 */
export function mergeTimedBonusBuff(
  currentTimer: number,
  currentBonus: number,
  newTimer: number,
  newBonus: number,
): { timer: number; bonus: number } {
  const nt = Number.isFinite(newTimer) ? Math.max(0, newTimer) : 0;
  const nb = Number.isFinite(newBonus) ? Math.max(0, newBonus) : 0;
  const ct = Number.isFinite(currentTimer) ? Math.max(0, currentTimer) : 0;
  const cb =
    ct > 0 && Number.isFinite(currentBonus) ? Math.max(0, currentBonus) : 0;
  if (nt <= 0 || nb <= 0) return { timer: ct, bonus: cb };
  if (ct <= 0) return { timer: nt, bonus: nb };
  if (nb > cb) return { timer: nt, bonus: nb };
  if (nb === cb) return { timer: Math.max(ct, nt), bonus: nb };
  return { timer: ct, bonus: cb };
}

/** 推进跨帧战斗增益计时：切割 / 隐身 / 闪避 / 残影；到期自动复位 */
export function tickCombatBuffs(run: RunState, dt: number): void {
  const d = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  if (run.channelTimer > 0) {
    run.channelTimer = Math.max(0, run.channelTimer - d);
  }
  if (run.damageReflectTimer > 0) {
    run.damageReflectTimer = Math.max(0, run.damageReflectTimer - d);
    if (run.damageReflectTimer <= 0) run.damageReflectPct = 0;
  }
  if (run.felEmpowerTimer > 0) {
    run.felEmpowerTimer = Math.max(0, run.felEmpowerTimer - d);
  }
  if (run.sliceTimer > 0) {
    run.sliceTimer = Math.max(0, run.sliceTimer - d);
    if (run.sliceTimer <= 0) run.sliceSpeedMul = 1;
  }
  if (run.bloodTimer > 0) {
    run.bloodTimer = Math.max(0, run.bloodTimer - d);
    if (run.bloodTimer <= 0) {
      run.bloodDmgMul = 1;
      run.bloodHealPct = 0;
      run.bloodHealDmgPct = 0;
    }
  }
  if (run.meleeEvasionTimer > 0) {
    run.meleeEvasionTimer = Math.max(0, run.meleeEvasionTimer - d);
    if (run.meleeEvasionTimer <= 0) run.meleeEvasionBonus = 0;
  }
  if (run.evasionTimer > 0) {
    run.evasionTimer = Math.max(0, run.evasionTimer - d);
    if (run.evasionTimer <= 0) run.evasionBonus = 0;
  }
  if (run.stealthTimer > 0)
    run.stealthTimer = Math.max(0, run.stealthTimer - d);
  if (run.pendingPostStealthEvasion && run.stealthTimer <= 0) {
    run.pendingPostStealthEvasion = false;
    const dur = run.pendingPostStealthEvasionDuration;
    const bonus = run.pendingPostStealthEvasionBonus;
    if (run.pendingPostStealthEvasionMeleeOnly) {
      const merged = mergeTimedBonusBuff(
        run.meleeEvasionTimer,
        run.meleeEvasionBonus,
        dur,
        bonus,
      );
      run.meleeEvasionTimer = merged.timer;
      run.meleeEvasionBonus = merged.bonus;
    } else {
      const merged = mergeTimedBonusBuff(
        run.evasionTimer,
        run.evasionBonus,
        dur,
        bonus,
      );
      run.evasionTimer = merged.timer;
      run.evasionBonus = merged.bonus;
    }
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
  if (run.flurryTimer > 0) {
    run.flurryTimer = Math.max(0, run.flurryTimer - d);
    if (run.flurryTimer <= 0) run.flurryStacks = 0;
  }
  if (run.bloodCrazeTimer > 0)
    run.bloodCrazeTimer = Math.max(0, run.bloodCrazeTimer - d);
  if (run.secondWindCooldownTimer > 0)
    run.secondWindCooldownTimer = Math.max(0, run.secondWindCooldownTimer - d);
  if (run.secondWindHealTimer > 0)
    run.secondWindHealTimer = Math.max(0, run.secondWindHealTimer - d);
  if (run.shatterCooldownTimer > 0)
    run.shatterCooldownTimer = Math.max(0, run.shatterCooldownTimer - d);
  if (run.clearcastingReady) {
    run.clearcastingTimer = Math.max(0, run.clearcastingTimer - d);
    if (run.clearcastingTimer <= 0) run.clearcastingReady = false;
  }
  if (run.lockAndLoadTimer > 0)
    run.lockAndLoadTimer = Math.max(0, run.lockAndLoadTimer - d);
  if (run.spiritTapTimer > 0)
    run.spiritTapTimer = Math.max(0, run.spiritTapTimer - d);
  if (run.ardentDefenderCooldownTimer > 0)
    run.ardentDefenderCooldownTimer = Math.max(
      0,
      run.ardentDefenderCooldownTimer - d,
    );
  if (run.dashGuardTimer > 0)
    run.dashGuardTimer = Math.max(0, run.dashGuardTimer - d);
}

/** 预约隐身结束后的闪避增益：隐身计时归零（自然结束或主动出手打破）后生效 */
export function armPostStealthEvasion(
  run: RunState,
  bonus: number,
  duration: number,
  meleeOnly: boolean,
): void {
  if (!Number.isFinite(bonus) || !Number.isFinite(duration)) return;
  if (bonus <= 0 || duration <= 0) return;
  run.pendingPostStealthEvasion = true;
  run.pendingPostStealthEvasionBonus = Math.min(1, bonus);
  run.pendingPostStealthEvasionDuration = duration;
  run.pendingPostStealthEvasionMeleeOnly = meleeOnly;
}

/** 闪避判定：处于闪避增益期间按概率完全避开一次可闪避伤害（消费玩法随机流） */
export function rollEvasion(run: RunState, rng: Rng): boolean {
  if (run.evasionTimer <= 0 || run.evasionBonus <= 0) return false;
  return rng.next() < Math.min(1, run.evasionBonus);
}

/** 当前对近战攻击的闪避率：常驻被动 + 烟雾弹隐身结束后窗口加成（上限 100%） */
export function meleeDodgeChanceOf(run: RunState): number {
  const base = Math.max(0, run.modifiers.meleeDodgeChance);
  const buff =
    run.meleeEvasionTimer > 0 ? Math.max(0, run.meleeEvasionBonus) : 0;
  return Math.min(1, base + buff);
}

/** 近战闪避判定：按当前近战闪避率完全避开一次近战攻击（消费玩法随机流） */
export function rollMeleeEvasion(run: RunState, rng: Rng): boolean {
  const chance = meleeDodgeChanceOf(run);
  if (chance <= 0) return false;
  return rng.next() < chance;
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
      frenzyAttackSpeedMul(run.frenzyTimer) *
      flurryAttackSpeedMul(run))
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
  let mul = run.modifiers.damageTakenMul * ultDamageTakenMul(run);
  mul *= earthShieldDamageTakenMul(run);
  if (run.shield > 0 && run.modifiers.monkShieldDr > 0) {
    mul *= 1 - Math.min(1, Math.max(0, run.modifiers.monkShieldDr));
  }
  if (run.dashGuardTimer > 0 && run.modifiers.dashGuardDr > 0) {
    mul *= 1 - Math.min(1, Math.max(0, run.modifiers.dashGuardDr));
  }
  const threshold = run.modifiers.ardentDefenderThreshold;
  if (threshold > 0 && run.hp > 0 && run.hp <= run.maxHp * threshold) {
    const dr = Math.min(1, Math.max(0, run.modifiers.ardentDefenderLowHpDr));
    mul *= 1 - dr;
  }
  return mul;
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
