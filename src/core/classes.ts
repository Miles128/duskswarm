import { BALANCE } from "./balance";
import classesJson from "../data/classes.json";

export type ClassId =
  | "warrior"
  | "mage"
  | "hunter"
  | "rogue"
  | "priest"
  | "paladin"
  | "shaman"
  | "demon-hunter"
  | "monk";
export type SkillKind =
  | "cone"
  | "strike"
  | "projectile"
  | "nova"
  | "dash"
  | "shield"
  | "beam"
  | "call"
  | "orbit"
  | "buff";
export type BulletVisual =
  | "orb"
  | "arrow"
  | "knife"
  | "holy"
  | "crescent"
  | "ice-lance"
  | "fireball"
  | "fang"
  | "hammer"
  | "shadow-orb"
  | "sun-spear"
  | "shield"
  | "holy-cross"
  | "bomb"
  | "net"
  | "swift-arrow"
  | "gale-lance";

export interface SkillDef {
  kind: SkillKind;
  name: string;
  desc: string;
  cooldown: number;
  damage: number;
  range: number;
  halfAngle: number;
  projSpeed: number;
  projRadius: number;
  aoeRadius: number;
  critBonus?: number;
  /** 减速比例（0.4 = 减速 40%，剩余移速 ×0.6），0 / 省略表示不减速 */
  slow?: number;
  /** 减速持续时间（秒） */
  slowDur?: number;
  /** 持续伤害：每秒伤害（基础值，受增伤修饰器影响） */
  dotDps?: number;
  /** 持续伤害持续时间（秒） */
  dotDur?: number;
  /** 弹道数量（乱射等扇形齐射） */
  count?: number;
  /** 扇形总角度（度） */
  spread?: number;
  /** 冲锋 / 瞬步最大距离（格） */
  distance?: number;
  /** 护盾 / 增益持续时间（秒） */
  duration?: number;
  /** 护盾量：最大生命百分比（0.15 = 15%） */
  shieldPct?: number;
  /** 技能专属颜色（十六进制 #rrggbb；省略时用职业色） */
  color?: string;
  /** 投射物 / 飞刀贴图样式（省略时按职业推导） */
  visual?: BulletVisual;
  /** 投射物自带基础弹射次数 */
  bounces?: number;
  /** 溅射/落点冲击对非直接主目标的伤害比例（0–1，缺省 1 全体等伤） */
  splashDamageMul?: number;
  /** 技能自带弹射每跳伤害倍率（缺省沿用全局 BOUNCE_DAMAGE_MUL） */
  bounceDamageMul?: number;
  /** 穿透弹额外穿透敌人数（不爆炸直接穿过，0/省略表示命中即停） */
  pierce?: number;
  /** 光束半宽（格）；cross 光束时为单臂半宽 */
  beamWidth?: number;
  /** 是否以目标点为中心释放十字交叉光束（半长取 aoeRadius） */
  cross?: boolean;
  /** 坠落轰炸围绕目标散布半径（格） */
  scatterRadius?: number;
  /** 坠落轰炸首批落地预警秒数 */
  fallDelay?: number;
  /** 环绕武器角速度（弧度/秒） */
  orbitSpeed?: number;
  /** 环绕武器伤害判定间隔（秒） */
  tickInterval?: number;
  /** 施放消耗的法力（仅法力职业使用） */
  manaCost?: number;
  /** 施放消耗的能量（仅潜行者能量使用；如刀扇 50 能量） */
  energyCost?: number;
  /** 施放消耗的怒气（仅怒气职业使用） */
  rageCost?: number;
  /** 施放成功固定获得的怒气（仅怒气职业使用；如冲锋 10 怒气） */
  rageGain?: number;
  /** 施放成功积攒的连击点 */
  comboGain?: number;
  /** 是否消耗全部连击点强化本次伤害 */
  comboConsume?: boolean;
  /** 每消耗 1 点连击点追加的伤害倍率（0.35 = 每点 +35%） */
  comboDmgPerPoint?: number;
  /** 施放成功时回复的最大生命比例（0.05 = 5%），用于圣骑士 / 牧师等圣光续航技能 */
  healPct?: number;
  /** 施放成功时立即回复的最大生命比例（0.05 = 5%），通用施放回血字段（如血刃） */
  castHealPct?: number;
  /** 增益类终结技：每消耗 1 点连击点提升的增益持续秒数（血刃 1s/点、切割 2s/点） */
  durationPerCombo?: number;
  /** 增益类终结技：施放时每消耗 1 点连击点立即回复的最大生命比例（0.008 = 每点 0.8%） */
  castHealPctPerCombo?: number;
  /** 近战扇形命中后的击退距离（格） */
  knockback?: number;
  /** 向后甩击：沿角色当前朝向的反方向挥出扇形，不转身、适合风筝（不击退） */
  backSwing?: boolean;
  /** 回旋飞刃：向身后掷出后自由转向追踪最近敌人、穿透沿途目标，飞出射程或撞墙后折返回自身，去程/回程各命中一次 */
  boomerang?: boolean;
  /** DoT / 减益在目标死亡时的传染半径（格） */
  dotSpreadRadius?: number;
  /** 易伤比例（0.12 = 目标受到的所有伤害 +12%），与 dotDps 一同施加 */
  vulnAmp?: number;
  /** 易伤持续时间（秒） */
  vulnDur?: number;
  /** 移动流血：每移动 1 格受到的伤害 = 本次技能伤害 × 此倍率 */
  moveBleedMul?: number;
  /** 移动流血持续时间（秒） */
  moveBleedDur?: number;
  /** 命中后留下地面区域持续秒数（如陨石火坑） */
  groundDuration?: number;
  /** 留场区域半径 = 命中半径 × 此倍率 */
  groundRadiusMul?: number;
  /** 留场区域每跳伤害 = 本次命中伤害 × 此倍率（每 0.5 秒一跳） */
  groundDamageMul?: number;
  /** 留场光环跟随玩家移动：仅 nova 使用，改为不造成瞬发直伤、只生成跟随光环（如献祭光环） */
  groundFollowPlayer?: boolean;
  /** 引导类持续技能：引导期间普通攻击停止（如武僧旋风腿） */
  channeled?: boolean;
  /** 仅生成留场区域、不造成瞬发直伤（如萨满熔岩图腾放置） */
  zoneOnly?: boolean;
  /** 扇形吸附：将命中敌人拉到面前该距离处（格） */
  pullTo?: number;
  /** 施放后短时反射敌方伤害比例与持续秒数（duration） */
  reflectPct?: number;
  /** 投射物命中分裂：代数与搜索半径（1→2→4→8） */
  splitGenerations?: number;
  splitRange?: number;
  /** 突进落点后的追击段数/范围/伤害倍率（如武僧疾风连踢） */
  followUpHits?: number;
  followUpRange?: number;
  followUpDamageMul?: number;
  /** 留场区域每秒为站在其中的玩家回复的最大生命比例 */
  groundHealPctPerSec?: number;
  /** 处决阈值：目标生命比例不高于该值时触发额外伤害 */
  executeThreshold?: number;
  /** 处决额外伤害倍率（0.5 = +50%） */
  executeBonusMul?: number;
  /** 非致死 DoT：该技能施加的持续伤害实例最低只把目标打到剩 1 点生命，绝不直接击杀 */
  nonLethalDot?: boolean;
  /** DoT 吸血比例：该技能持续伤害实际造成伤害的比例转化为玩家生命（0.05 = 5%） */
  lifestealPct?: number;
  /** 冻结时长（秒）；冻结期间无法移动/攻击，精英与巨型减半 */
  freezeDur?: number;
  /** 单体诅咒溅射半径（如暗言术·痛 3 格） */
  dotSplashRadius?: number;
  /** 溅射总目标数上限（含主目标，如 3） */
  dotSplashMax?: number;
  /** 溅射目标效果倍率（0.5 = 50% 效果） */
  dotSplashScale?: number;
  /** 施放后下一次伤害必定暴击 */
  nextCrit?: boolean;
  /** 施放后在原地留下吸引敌人的残影秒数 */
  decoyDuration?: number;
  /** 施放后进入隐身的秒数（期间敌人失去目标） */
  stealthDuration?: number;
  /** 施放后提升的闪避率（0–1，例如 0.5 = +50%） */
  evasionBonus?: number;
  evasionDuration?: number;
  /** 隐身结束后才开启的闪避率（0–1，例如 0.5 = +50%） */
  postStealthEvasionBonus?: number;
  /** 隐身结束后开启的闪避持续秒数 */
  postStealthEvasionDuration?: number;
  /** 隐身结束后的闪避是否仅对近战攻击生效 */
  postStealthEvasionMeleeOnly?: boolean;
  /** 终结技：每消耗 1 点连击点提升的攻击速度比例（0.1 = +10%） */
  atkSpeedPerPoint?: number;
  /** 终结技：攻击速度倍率上限（2 = 200% 攻速） */
  atkSpeedCap?: number;
  /** 终结技：每消耗 1 点连击点提升的普通攻击伤害比例（0.1 = +10%） */
  basicDmgPerPoint?: number;
  /** 终结技：普通攻击伤害倍率上限（2 = +100% 伤害） */
  basicDmgCap?: number;
  /** 终结技：固定普通攻击伤害加成（0.1 = +10%，随精研成长，不随连击点变化） */
  basicDmgBonus?: number;
  /** 终结技：普通攻击造成伤害回复生命的比例（0.1 = 10% 吸血） */
  basicHealPct?: number;
  /** 终结技：血刃回复生命转额外伤害比例（实际回复量 × 此值，0.1 = 10% 转伤） */
  healDamagePct?: number;
}

/** 职业资源类型：怒气 / 连击点 / 法力 */
export type ResourceKind = "rage" | "combo" | "mana";

export interface ResourceDef {
  kind: ResourceKind;
  name: string;
  max: number;
  /** 法力职业每秒回复量（kind === "mana" 必填） */
  regen?: number;
  /** 资源专属回蓝/回资源机制短说明（用于 HUD 提示） */
  mechanicDesc?: string;
  /** 怒气 / 连击点满值后自动释放的终结技 */
  finisherName?: string;
  finisherDesc?: string;
}

export interface UltimateDef {
  name: string;
  desc: string;
  cooldown: number;
  duration: number;
}

/** 固定职业主动技能（不占可学习技能槽，默认手动按键施放） */
export interface ClassSkillDef {
  name: string;
  desc: string;
  cooldown: number;
  /** 唤醒类持续技能的总时长（秒）；护盾层数类技能可省略 */
  duration?: number;
  /** 每秒回复最大法力与最大生命的比例（0.1 = 10%/秒，仅唤醒类） */
  pctPerSec?: number;
  /** 被攻击后效果减半的持续秒数（仅唤醒类） */
  hitHalveDuration?: number;
  /** 被攻击后效果倍率（0.5 = 减半，仅唤醒类） */
  hitHalveMul?: number;
  /** 护盾层数类技能：可触发受击回血的层数（如萨满大地护盾 6 层） */
  charges?: number;
  /** 护盾层数类技能：每次被直接攻击触发回复的最大生命比例 */
  hitHealPct?: number;
  /** 护盾层数类技能：层数存在期间受到伤害的倍率（0.8 = 减伤 20%） */
  damageTakenMul?: number;
  /** 瞬发类职业技能：施放成功时立即回复的最大生命比例（0.1 = 10%） */
  healPct?: number;
  /** 瞬发类职业技能：向身后跳跃距离 = 冲刺距离 × 该倍率（3 = 3 倍冲刺距离） */
  backDashDistanceMul?: number;
}

/** 职业主动技能向后跳跃的实际距离（格）：冲刺速度 × 冲刺时长 × 倍率 */
export function classSkillBackJumpDistance(
  skill: ClassSkillDef | undefined,
): number {
  const mul = skill?.backDashDistanceMul ?? 0;
  if (!(mul > 0)) return 0;
  return BALANCE.scene.dashSpeed * BALANCE.scene.dashTime * mul;
}

export interface AwakenDef {
  name: string;
  desc: string;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  role: string;
  color: string;
  colorDark: string;
  glyph: string;
  baseHp: number;
  moveSpeed: number;
  passive: { name: string; desc: string };
  startSkill: SkillDef;
  /** 初始技能精研满 3 级后的觉醒效果（展示 + 规则描述） */
  startAwaken: AwakenDef;
  resource: ResourceDef;
  /** 第二资源：能量（潜行者：刀扇等技能消耗，随时间回复） */
  energy?: { name: string; max: number; regen: number };
  ultimate: UltimateDef;
  /** 固定职业主动技能（如法师「唤醒」，不占可学习技能槽） */
  classSkill?: ClassSkillDef;
}

export const CLASS_IDS: readonly ClassId[] = [
  "warrior",
  "mage",
  "hunter",
  "rogue",
  "priest",
  "paladin",
  "shaman",
  "demon-hunter",
  "monk",
];

export const CLASSES: readonly ClassDef[] = (
  classesJson as unknown as ClassDef[]
).filter((c) => {
  if (!CLASS_IDS.includes(c.id))
    throw new Error(`未知职业 id: ${String(c.id)}`);
  if (!(c.startSkill.cooldown > 0))
    throw new Error(`职业 ${c.id}: 冷却必须大于 0`);
  if (
    c.startSkill.kind !== "cone" &&
    c.startSkill.kind !== "strike" &&
    c.startSkill.kind !== "projectile"
  )
    throw new Error(
      `职业 ${c.id}: 初始技能效果类型非法 ${String(c.startSkill.kind)}`,
    );
  if (!c.startAwaken?.name || !c.startAwaken?.desc)
    throw new Error(`职业 ${c.id}: 缺少初始技能觉醒描述`);
  if (!(c.resource.max > 0))
    throw new Error(`职业 ${c.id}: 资源上限必须大于 0`);
  if (
    c.resource.kind !== "rage" &&
    c.resource.kind !== "combo" &&
    c.resource.kind !== "mana"
  )
    throw new Error(`职业 ${c.id}: 资源类型非法 ${String(c.resource.kind)}`);
  if (c.resource.kind === "mana") {
    if (!(c.resource.regen && c.resource.regen > 0))
      throw new Error(`职业 ${c.id}: 法力职业必须配置每秒回蓝 regen`);
  } else {
    if (!c.resource.finisherName || !c.resource.finisherDesc)
      throw new Error(`职业 ${c.id}: 怒气/连击职业必须配置终结技`);
  }
  if (c.classSkill) {
    const sk = c.classSkill;
    if (!sk.name || !sk.desc)
      throw new Error(`职业 ${c.id}: 固定职业技能缺少名称或描述`);
    if (!(sk.cooldown > 0))
      throw new Error(`职业 ${c.id}: 固定职业技能冷却必须大于 0`);
    const chargeShield = sk.charges !== undefined;
    const channelSkill =
      sk.duration !== undefined ||
      sk.pctPerSec !== undefined ||
      sk.hitHalveDuration !== undefined ||
      sk.hitHalveMul !== undefined;
    if (chargeShield) {
      if (!Number.isInteger(sk.charges) || (sk.charges ?? 0) < 1)
        throw new Error(`职业 ${c.id}: 固定职业技能护盾层数必须为正整数`);
      if (!((sk.hitHealPct ?? 0) > 0 && (sk.hitHealPct ?? 0) <= 1))
        throw new Error(`职业 ${c.id}: 固定职业技能受击回血比例应在 (0, 1]`);
      if (!((sk.damageTakenMul ?? 0) > 0 && (sk.damageTakenMul ?? 0) <= 1))
        throw new Error(`职业 ${c.id}: 固定职业技能减伤倍率应在 (0, 1]`);
    } else if (channelSkill) {
      if (!((sk.duration ?? 0) > 0))
        throw new Error(`职业 ${c.id}: 固定职业技能时长必须大于 0`);
      if (!((sk.pctPerSec ?? 0) > 0 && (sk.pctPerSec ?? 0) <= 1))
        throw new Error(`职业 ${c.id}: 固定职业技能每秒回复比例应在 (0, 1]`);
      if (!((sk.hitHalveDuration ?? 0) > 0))
        throw new Error(`职业 ${c.id}: 固定职业技能受击减半时长必须大于 0`);
      if (!((sk.hitHalveMul ?? 0) > 0 && (sk.hitHalveMul ?? 0) <= 1))
        throw new Error(`职业 ${c.id}: 固定职业技能受击减伤倍率应在 (0, 1]`);
    } else {
      if (!((sk.healPct ?? 0) > 0 && (sk.healPct ?? 0) <= 1))
        throw new Error(`职业 ${c.id}: 瞬发固定职业技能回血比例应在 (0, 1]`);
      if (!((sk.backDashDistanceMul ?? 0) > 0))
        throw new Error(`职业 ${c.id}: 瞬发固定职业技能跳跃倍率必须大于 0`);
    }
  }
  if ((c.startSkill.manaCost ?? 0) !== 0)
    throw new Error(`职业 ${c.id}: 初始技能为自动连续攻击，不应消耗法力`);
  if ((c.startSkill.rageCost ?? 0) !== 0)
    throw new Error(`职业 ${c.id}: 初始技能为自动连续攻击，不应消耗怒气`);
  return true;
});

/** 是否为法力职业（法师 / 猎人 / 牧师 / 圣骑士） */
export function isManaClass(id: ClassId): boolean {
  return getClass(id).resource.kind === "mana";
}

if (CLASSES.length !== CLASS_IDS.length) {
  throw new Error(
    `职业数量不符：期望 ${CLASS_IDS.length}，实际 ${CLASSES.length}`,
  );
}

export function getClass(id: ClassId): ClassDef {
  const def = CLASSES.find((c) => c.id === id);
  if (!def) throw new Error(`未找到职业：${id}`);
  return def;
}

/** 近战职业（战士 / 潜行者 / 圣骑士 / 恶魔猎手 / 武僧 / 萨满）自动普攻距离上限：必须严格小于 4 格 */
export const MELEE_AUTO_ATTACK_RANGE_LIMIT =
  BALANCE.classRules.meleeAutoAttackRangeLimit;
const MELEE_CLASS_IDS: readonly ClassId[] = [
  "warrior",
  "rogue",
  "paladin",
  "demon-hunter",
  "monk",
  "shaman",
];

/** 战士非突进攻击距离上限：法师火球术初始射程的 75% */
export const WARRIOR_ATTACK_REACH_RATIO =
  BALANCE.classRules.warriorAttackReachRatio;
/** 战士剑气（扇形剑气挥砍）可达的例外射程 */
export const WARRIOR_SWORD_QI_REACH = BALANCE.classRules.warriorSwordQiReach;
/** 战士直线劈刺（地缝等直线技能）可达的例外射程 */
export const WARRIOR_LINE_REACH = BALANCE.classRules.warriorLineReach;

export function warriorAttackReachLimit(): number {
  return getClass("mage").startSkill.range * WARRIOR_ATTACK_REACH_RATIO;
}

/** 战士某技能的实际射程上限（剑气 9 / 直线劈刺 7 / 其余 6.75） */
export function warriorReachLimitOf(kind: SkillKind, id?: string): number {
  if (kind === "cone" && id === "sword-wave") return WARRIOR_SWORD_QI_REACH;
  if (kind === "beam") return WARRIOR_LINE_REACH;
  return warriorAttackReachLimit();
}

/** 技能的有效攻击距离（用于职业射程约束）：范围技能取半径，直线/投射取射程，突进取位移 */
export function attackReachOf(def: SkillDef): number {
  switch (def.kind) {
    case "buff":
      return 0;
    case "nova":
    case "orbit":
    case "shield":
      return def.aoeRadius;
    case "dash":
      return Math.max(def.range, def.distance ?? 0);
    case "beam":
    case "call":
    case "projectile":
    case "cone":
    case "strike":
      return def.range;
  }
}

const warriorStart = getClass("warrior").startSkill;
if (attackReachOf(warriorStart) > warriorAttackReachLimit() + 1e-9) {
  throw new Error(
    `战士初始技能射程 ${attackReachOf(warriorStart)} 超过法师火球术射程的 ${WARRIOR_ATTACK_REACH_RATIO * 100}%`,
  );
}
for (const cid of MELEE_CLASS_IDS) {
  const range = attackReachOf(getClass(cid).startSkill);
  if (range >= MELEE_AUTO_ATTACK_RANGE_LIMIT) {
    throw new Error(
      `职业 ${cid}: 近战自动攻击距离 ${range} 必须小于 ${MELEE_AUTO_ATTACK_RANGE_LIMIT} 格`,
    );
  }
}

/* ------------------------------------------------------------------ */
/* 职业资源                                                             */
/* ------------------------------------------------------------------ */

export interface MageChargeResult {
  resource: number;
  /** 本次施放是否为强化后的炎爆术 */
  empowered: boolean;
}

/**
 * 法师：施放前判定。充能已满则本次施放强化并清零，否则充能 +1。
 * 例：上限 4，第 1~4 次施放后为 1,2,3,4，第 5 次为强化炎爆并回到 0。
 */
export function consumeMageCharge(
  resource: number,
  max: number,
): MageChargeResult {
  if (resource >= max) return { resource: 0, empowered: true };
  return { resource: Math.min(max, resource + 1), empowered: false };
}

/** 通用资源增长（战士 / 猎人 / 潜行者 / 牧师 / 圣骑士），返回是否已满可放终结技 */
export function gainResource(
  resource: number,
  max: number,
  amount: number,
): { resource: number; full: boolean } {
  const next = Math.min(max, Math.max(0, resource) + Math.max(0, amount));
  return { resource: next, full: next >= max };
}

/** 终结技释放后清零 */
export function resetResource(): number {
  return 0;
}

/** 消耗连击点技能的伤害倍率：1 + 连击点数 × 每点加成（如 0.35 → 5 点 2.75 倍） */
export function comboDamageMultiplier(
  points: number,
  perPoint: number,
): number {
  const p = Math.max(0, Math.floor(points));
  return 1 + p * Math.max(0, perPoint);
}
