/**
 * 可学习技能（方案 A 职能分桶）：
 * - 默认在池：每职业 1 个高单伤长冷却（role: "burst"）+ 4 个高片伤长冷却（role: "aoe"），
 *   潜行者额外保留 5 个片伤终结技选项（含 buff 类切割），全部为本职业专属技能（通用在池 0 个）；
 *   单局技能栏上限 1 个单伤槽 + 5 个片伤槽（共 6 个；常规职业在池 5 个、潜行者 6 个均可全部学会）。
 * - 非默认技能（inPool: false）保留数据与实现，不进默认抽取，但可按 id 学习兼容旧逻辑。
 */
import { BALANCE } from "./balance";
import skillsJson from "../data/skills.json";
import {
  attackReachOf,
  getClass,
  warriorReachLimitOf,
  type ClassId,
  type SkillDef,
  type SkillKind,
} from "./classes";
import type { RunState } from "./run";
import { SKILL_SIGNATURES } from "./skillVisuals";
import { MAX_PROJECTILE_PIERCE } from "./skillPatterns";

/** 通用技能的 classId 标记：任何职业都可学习 */
export const GENERAL_SKILL_OWNER = "general" as const;
export type SkillOwner = ClassId | typeof GENERAL_SKILL_OWNER;
export type SkillRole = "burst" | "aoe";

export interface LearnableSkillDef extends SkillDef {
  id: string;
  classId: SkillOwner;
  /** 职能标签：burst 高单伤长冷却，aoe 高片伤长冷却 */
  role: SkillRole;
  /** 是否进入默认新技能卡池；false 为保留的旧技能实现 */
  inPool: boolean;
  /** 片伤技能的群场合计 DPS 相对单伤基准的标定倍率（在池 aoe 必填，1.6–3.0，按覆盖分档） */
  groupDpsFactor?: number;
  /** 该技能专属定制觉醒（名称 + 形态描述），所有技能必填 */
  awaken: { name: string; desc: string };
}

const CLASS_IDS: readonly ClassId[] = [
  "warrior",
  "mage",
  "hunter",
  "rogue",
  "priest",
  "paladin",
];

export const POOL_BURST_PER_CLASS = BALANCE.skillRules.poolBurstPerClass;
export const POOL_AOE_PER_CLASS = BALANCE.skillRules.poolAoePerClass;
/** 各职业默认在池片伤技能数量（潜行者有 5 个终结技选项，其余职业 4 个） */
export const POOL_AOE_BY_CLASS: Readonly<Record<ClassId, number>> =
  BALANCE.skillRules.poolAoeByClass;
export const GENERAL_POOL_SKILL_COUNT =
  BALANCE.skillRules.generalPoolSkillCount;
export const AOE_GROUP_DPS_FACTOR_MIN = BALANCE.skillRules.aoeGroupDpsFactorMin;
export const AOE_GROUP_DPS_FACTOR_MAX = BALANCE.skillRules.aoeGroupDpsFactorMax;
/** 可学习技能单次施放最多回复的最大生命比例 */
export const SKILL_HEAL_PCT_MAX = BALANCE.skillRules.skillHealPctMax;

export const MAX_BURST_SKILLS = BALANCE.skillRules.maxBurstSkills;
export const MAX_AOE_SKILLS = BALANCE.skillRules.maxAoeSkills;
/** 单局最多同时持有的通用技能数量（防止通用技能占满片伤槽） */
export const MAX_GENERAL_SKILLS = BALANCE.skillRules.maxGeneralSkills;
/** 单局最多持有的可学习技能数（不含初始技能 / 终结技 / 大招） */
export const MAX_LEARNED_SKILLS = BALANCE.skillRules.maxLearnedSkills;

const LEARNABLE_KINDS: readonly SkillKind[] = [
  "projectile",
  "nova",
  "dash",
  "shield",
  "beam",
  "call",
  "orbit",
  "cone",
  "strike",
  "buff",
];

export function validateProjectilePierce(s: {
  id?: string;
  pierce?: number;
  aoeRadius?: number;
}): true {
  if (s.pierce === undefined) return true;
  const label = s.id ?? "未知";
  if (
    !Number.isInteger(s.pierce) ||
    s.pierce < 0 ||
    s.pierce > MAX_PROJECTILE_PIERCE
  )
    throw new Error(
      `技能 ${label}: pierce 应为 0–${MAX_PROJECTILE_PIERCE} 的整数`,
    );
  if (s.pierce > 0 && (s.aoeRadius ?? 0) > 0)
    throw new Error(`技能 ${label}: pierce 仅用于 aoeRadius=0 的非爆炸弹`);
  return true;
}

export const LEARNABLE_SKILLS: readonly LearnableSkillDef[] = (
  skillsJson as unknown as LearnableSkillDef[]
).filter((s) => {
  if (s.classId !== GENERAL_SKILL_OWNER && !CLASS_IDS.includes(s.classId))
    throw new Error(`技能 ${s.id}: 未知职业 ${String(s.classId)}`);
  if (!s.id || s.id.startsWith("skill-"))
    throw new Error(`技能 id 非法: ${String(s.id)}`);
  if (!LEARNABLE_KINDS.includes(s.kind))
    throw new Error(`技能 ${s.id}: 可学习技能效果类型非法 ${String(s.kind)}`);
  const isEnergySkill = (s.energyCost ?? 0) > 0;
  if (isEnergySkill) {
    if (s.cooldown !== 0)
      throw new Error(`技能 ${s.id}: 能量无冷却技能 cooldown 必须为 0`);
  } else if (!(s.cooldown >= 2)) {
    throw new Error(`技能 ${s.id}: 冷却应 >= 2 秒`);
  }
  if (!(s.damage >= 0)) throw new Error(`技能 ${s.id}: 伤害非法`);
  if (s.role !== "burst" && s.role !== "aoe")
    throw new Error(`技能 ${s.id}: 职能 role 必须为 burst 或 aoe`);
  if (typeof s.inPool !== "boolean")
    throw new Error(`技能 ${s.id}: inPool 必须为布尔值`);
  if (!s.awaken?.name || !s.awaken?.desc)
    throw new Error(`技能 ${s.id}: 缺少专属觉醒名称或描述`);
  if (s.color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(s.color))
    throw new Error(`技能 ${s.id}: 颜色格式应为 #rrggbb`);
  if (s.manaCost !== undefined && !(s.manaCost >= 0))
    throw new Error(`技能 ${s.id}: 法力消耗非法`);
  if (s.energyCost !== undefined && !(s.energyCost > 0))
    throw new Error(`技能 ${s.id}: 能量消耗非法`);
  if (s.rageCost !== undefined && !(s.rageCost > 0))
    throw new Error(`技能 ${s.id}: 怒气消耗非法`);
  if (s.rageGain !== undefined && !(s.rageGain > 0))
    throw new Error(`技能 ${s.id}: 怒气获取量非法`);
  if (
    s.rageCost !== undefined &&
    s.classId !== GENERAL_SKILL_OWNER &&
    getClass(s.classId).resource.kind !== "rage"
  ) {
    throw new Error(`技能 ${s.id}: 该职业没有怒气资源`);
  }
  if (
    s.rageGain !== undefined &&
    s.classId !== GENERAL_SKILL_OWNER &&
    getClass(s.classId).resource.kind !== "rage"
  ) {
    throw new Error(`技能 ${s.id}: 该职业没有怒气资源`);
  }
  if (
    s.energyCost !== undefined &&
    s.classId !== GENERAL_SKILL_OWNER &&
    !getClass(s.classId).energy
  ) {
    throw new Error(`技能 ${s.id}: 该职业没有能量第二资源`);
  }
  if (s.comboConsume && s.classId !== "rogue")
    throw new Error(`技能 ${s.id}: 仅潜行者技能可消耗连击点`);
  if (s.comboGain !== undefined && !(s.comboGain > 0))
    throw new Error(`技能 ${s.id}: 连击点获取量非法`);
  if (
    s.healPct !== undefined &&
    !(s.healPct > 0 && s.healPct <= SKILL_HEAL_PCT_MAX)
  )
    throw new Error(
      `技能 ${s.id}: 回复生命比例应在 0–${SKILL_HEAL_PCT_MAX} 之间`,
    );
  const manaClass =
    s.classId !== GENERAL_SKILL_OWNER &&
    getClass(s.classId).resource.kind === "mana";
  if (s.inPool && manaClass && !(s.manaCost && s.manaCost > 0))
    throw new Error(`技能 ${s.id}: 法力职业默认在池技能必须消耗法力`);
  if (s.inPool && !manaClass && (s.manaCost ?? 0) > 0)
    throw new Error(`技能 ${s.id}: 非法力职业技能不应配置法力消耗`);
  const rageClass =
    s.classId !== GENERAL_SKILL_OWNER &&
    getClass(s.classId).resource.kind === "rage";
  if (
    s.inPool &&
    rageClass &&
    !((s.rageCost ?? 0) > 0) &&
    !((s.rageGain ?? 0) > 0)
  )
    throw new Error(`技能 ${s.id}: 怒气职业默认在池技能必须消耗或产生怒气`);
  if (s.inPool && !rageClass && (s.rageCost ?? 0) > 0)
    throw new Error(`技能 ${s.id}: 非怒气职业技能不应配置怒气消耗`);
  if (s.inPool && !rageClass && (s.rageGain ?? 0) > 0)
    throw new Error(`技能 ${s.id}: 非怒气职业技能不应配置怒气获取`);
  if (
    s.inPool &&
    s.classId === "warrior" &&
    s.kind !== "dash" &&
    attackReachOf(s) > warriorReachLimitOf(s.kind, s.id) + 1e-9
  ) {
    throw new Error(
      `技能 ${s.id}: 战士非冲锋技能攻击距离 ${attackReachOf(s)} 超过上限 ${warriorReachLimitOf(s.kind, s.id)}`,
    );
  }
  const sig = SKILL_SIGNATURES[s.id];
  if (!sig || sig.owner !== s.classId)
    throw new Error(`技能 ${s.id}: 缺少与归属职业一致的专属视觉签名`);
  if (s.kind === "cone") {
    if (!(s.range > 0) || !(s.halfAngle > 0))
      throw new Error(`技能 ${s.id}: 扇形挥砍 range / halfAngle 必须大于 0`);
    const maxConeRange = s.backSwing ? 10 : 9;
    if (!(s.range <= maxConeRange))
      throw new Error(`技能 ${s.id}: 扇形挥砍射程不应超过 ${maxConeRange} 格`);
  }
  if (s.kind === "beam") {
    if (!(defBeamWidth(s) > 0))
      throw new Error(`技能 ${s.id}: beamWidth 必须大于 0`);
    if (s.cross && s.aoeRadius < 3)
      throw new Error(`技能 ${s.id}: 十字斩臂长 aoeRadius 过小`);
    if (!s.cross && s.range < 3.5)
      throw new Error(`技能 ${s.id}: 光束射程过短`);
  }
  if (s.kind === "call") {
    if (
      (s.count ?? 0) < 1 ||
      s.aoeRadius < 1 ||
      (s.scatterRadius !== undefined && s.scatterRadius < 0)
    )
      throw new Error(
        `技能 ${s.id}: 坠落轰炸 count / aoeRadius / scatterRadius 非法`,
      );
    if (!(s.fallDelay && s.fallDelay > 0))
      throw new Error(`技能 ${s.id}: 坠落预警 fallDelay 必须大于 0`);
  }
  if (s.kind === "strike") {
    if (!(s.range > 0))
      throw new Error(`技能 ${s.id}: 单体突刺 strike 必须配置 range`);
    if (s.aoeRadius !== undefined && s.aoeRadius < 0)
      throw new Error(`技能 ${s.id}: 戳刺溅射 aoeRadius 非法`);
  }
  if (s.kind === "orbit") {
    if (
      (s.count ?? 0) < 2 ||
      !(s.orbitSpeed && s.orbitSpeed > 0) ||
      !(s.tickInterval && s.tickInterval > 0) ||
      !(s.duration && s.duration >= 2)
    )
      throw new Error(`技能 ${s.id}: 环绕武器参数非法`);
  }
  if (s.kind === "buff") {
    if (s.damage !== 0)
      throw new Error(`技能 ${s.id}: 增益类终结技不应有直接伤害`);
    if (!s.comboConsume)
      throw new Error(`技能 ${s.id}: 增益类终结技必须消耗连击点`);
    const hasAtkSpeed =
      (s.atkSpeedPerPoint ?? 0) > 0 || s.atkSpeedCap !== undefined;
    const hasBasicDmg =
      (s.basicDmgPerPoint ?? 0) > 0 || s.basicDmgCap !== undefined;
    if (!hasAtkSpeed && !hasBasicDmg)
      throw new Error(
        `技能 ${s.id}: 增益类终结技缺少 atkSpeedPerPoint 或 basicDmgPerPoint`,
      );
    if (hasAtkSpeed) {
      if (!(s.atkSpeedPerPoint && s.atkSpeedPerPoint > 0))
        throw new Error(`技能 ${s.id}: 增益类终结技缺少 atkSpeedPerPoint`);
      if (!(s.atkSpeedCap && s.atkSpeedCap >= 1))
        throw new Error(`技能 ${s.id}: 增益类终结技缺少 atkSpeedCap`);
    }
    if (hasBasicDmg) {
      if (!(s.basicDmgPerPoint && s.basicDmgPerPoint > 0))
        throw new Error(`技能 ${s.id}: 增益类终结技缺少 basicDmgPerPoint`);
      if (!(s.basicDmgCap && s.basicDmgCap >= 1))
        throw new Error(`技能 ${s.id}: 增益类终结技缺少 basicDmgCap`);
      if (!(s.basicHealPct && s.basicHealPct > 0 && s.basicHealPct <= 1))
        throw new Error(`技能 ${s.id}: 普攻增益终结技缺少basicHealPct（0–1）`);
    }
    if (!(s.duration && s.duration > 0))
      throw new Error(`技能 ${s.id}: 增益类终结技缺少 duration`);
  }
  if (s.basicDmgPerPoint !== undefined && !(s.basicDmgPerPoint > 0))
    throw new Error(`技能 ${s.id}: basicDmgPerPoint 必须大于 0`);
  if (s.basicDmgCap !== undefined && !(s.basicDmgCap >= 1))
    throw new Error(`技能 ${s.id}: basicDmgCap 必须不小于 1`);
  if (
    s.basicHealPct !== undefined &&
    !(s.basicHealPct > 0 && s.basicHealPct <= 1)
  )
    throw new Error(`技能 ${s.id}: basicHealPct 应在 (0, 1] 之间`);
  if (s.knockback !== undefined && !(s.knockback > 0))
    throw new Error(`技能 ${s.id}: knockback 必须大于 0`);
  validateProjectilePierce(s);
  if (s.backSwing !== undefined && s.kind !== "cone")
    throw new Error(`技能 ${s.id}: backSwing 向后甩击仅支持 cone 扇形`);
  if (s.backSwing && s.knockback)
    throw new Error(`技能 ${s.id}: 向后甩击不应配置击退 knockback`);
  if (s.boomerang !== undefined) {
    if (typeof s.boomerang !== "boolean")
      throw new Error(`技能 ${s.id}: boomerang 必须为布尔值`);
    if (s.boomerang && s.kind !== "projectile")
      throw new Error(`技能 ${s.id}: boomerang 回旋飞刃仅支持 projectile`);
    if (s.boomerang && (s.aoeRadius ?? 0) > 0)
      throw new Error(`技能 ${s.id}: boomerang 回旋飞刃不应配置爆炸半径`);
    if (s.boomerang && (s.pierce ?? 0) > 0)
      throw new Error(
        `技能 ${s.id}: boomerang 回旋飞刃自带穿透，无需配置 pierce`,
      );
  }
  if (s.dotSpreadRadius !== undefined && !(s.dotSpreadRadius > 0))
    throw new Error(`技能 ${s.id}: dotSpreadRadius 必须大于 0`);
  if (s.vulnAmp !== undefined && !(s.vulnAmp > 0 && s.vulnAmp <= 1))
    throw new Error(`技能 ${s.id}: vulnAmp 应在 (0, 1] 之间`);
  if (s.vulnAmp !== undefined && !(s.vulnDur && s.vulnDur > 0))
    throw new Error(`技能 ${s.id}: 配置 vulnAmp 时必须配置 vulnDur`);
  if (
    (s.moveBleedMul !== undefined || s.moveBleedDur !== undefined) &&
    !((s.moveBleedMul ?? 0) > 0 && (s.moveBleedDur ?? 0) > 0)
  )
    throw new Error(
      `技能 ${s.id}: 移动流血需同时配置 moveBleedMul / moveBleedDur`,
    );
  if (
    s.groundDuration !== undefined &&
    !(
      s.groundDuration > 0 &&
      (s.groundRadiusMul ?? 0) > 0 &&
      (s.groundDamageMul ?? 0) >= 0
    )
  )
    throw new Error(`技能 ${s.id}: 留场区域参数 ground* 非法`);
  if (
    s.groundHealPctPerSec !== undefined &&
    !(s.groundHealPctPerSec > 0 && s.groundHealPctPerSec <= 0.2)
  )
    throw new Error(`技能 ${s.id}: groundHealPctPerSec 应在 (0, 0.2] 之间`);
  if (
    (s.executeThreshold !== undefined || s.executeBonusMul !== undefined) &&
    !(
      (s.executeThreshold ?? 0) > 0 &&
      (s.executeThreshold ?? 0) <= 1 &&
      (s.executeBonusMul ?? 0) > 0
    )
  )
    throw new Error(`技能 ${s.id}: 处决参数 execute* 非法`);
  if (s.nonLethalDot !== undefined && typeof s.nonLethalDot !== "boolean")
    throw new Error(`技能 ${s.id}: nonLethalDot 必须为布尔值`);
  if (
    s.lifestealPct !== undefined &&
    !(s.lifestealPct > 0 && s.lifestealPct <= 1)
  )
    throw new Error(`技能 ${s.id}: lifestealPct 应在 (0, 1] 之间`);
  if (
    (s.nonLethalDot === true || (s.lifestealPct ?? 0) > 0) &&
    !((s.dotDps ?? 0) > 0 && (s.dotDur ?? 0) > 0)
  )
    throw new Error(`技能 ${s.id}: 非致死/吸血参数需配合有效 dotDps 与 dotDur`);
  if (s.freezeDur !== undefined && !(s.freezeDur > 0 && s.freezeDur <= 3))
    throw new Error(`技能 ${s.id}: freezeDur 应在 (0, 3] 秒之间`);
  if (
    s.dotSplashRadius !== undefined &&
    !(s.dotSplashRadius > 0 && s.dotSplashRadius <= 6)
  )
    throw new Error(`技能 ${s.id}: dotSplashRadius 非法`);
  if (
    s.dotSplashMax !== undefined &&
    (!Number.isInteger(s.dotSplashMax) || s.dotSplashMax < 1)
  )
    throw new Error(`技能 ${s.id}: dotSplashMax 必须为正整数`);
  if (
    s.dotSplashScale !== undefined &&
    !(s.dotSplashScale > 0 && s.dotSplashScale <= 1)
  )
    throw new Error(`技能 ${s.id}: dotSplashScale 应在 (0, 1] 之间`);
  if (s.stealthDuration !== undefined && !(s.stealthDuration > 0))
    throw new Error(`技能 ${s.id}: stealthDuration 必须大于 0`);
  if (
    s.evasionBonus !== undefined &&
    !(s.evasionBonus > 0 && s.evasionBonus <= 0.75)
  )
    throw new Error(`技能 ${s.id}: evasionBonus 应在 (0, 0.75] 之间`);
  if (s.evasionDuration !== undefined && !(s.evasionDuration > 0))
    throw new Error(`技能 ${s.id}: evasionDuration 必须大于 0`);
  if (s.decoyDuration !== undefined && !(s.decoyDuration > 0))
    throw new Error(`技能 ${s.id}: decoyDuration 必须大于 0`);
  if (s.inPool) {
    if (s.kind === "shield")
      throw new Error(`技能 ${s.id}: 纯护盾技能不进入默认等效 DPS 技能池`);
    if (!isEnergySkill) {
      if (s.role === "burst" && (s.cooldown < 8 || s.cooldown > 14))
        throw new Error(`技能 ${s.id}: 高单伤技能冷却应在 8–14 秒长冷却区间`);
      if (
        s.role === "aoe" &&
        (s.cooldown < 5.5 || s.cooldown > 8) &&
        !s.boomerang
      )
        throw new Error(
          `技能 ${s.id}: 高片伤技能冷却应在 5.5–8 秒中长冷却区间`,
        );
    }
    if (s.classId === GENERAL_SKILL_OWNER && s.role !== "aoe")
      throw new Error(`通用在池技能 ${s.id} 必须为片伤职能 aoe`);
    if (s.role === "aoe") {
      if (
        typeof s.groupDpsFactor !== "number" ||
        s.groupDpsFactor < AOE_GROUP_DPS_FACTOR_MIN ||
        s.groupDpsFactor > AOE_GROUP_DPS_FACTOR_MAX
      ) {
        throw new Error(
          `片伤技能 ${s.id}: groupDpsFactor 必须在 ${AOE_GROUP_DPS_FACTOR_MIN}–${AOE_GROUP_DPS_FACTOR_MAX} 之间`,
        );
      }
    }
  }
  return true;
});

function defBeamWidth(s: LearnableSkillDef): number {
  return s.beamWidth ?? 0;
}

const POOL_MOTIFS = new Set<string>();
for (const s of LEARNABLE_SKILLS) {
  if (!s.inPool) continue;
  const motif = SKILL_SIGNATURES[s.id]!.motif;
  if (POOL_MOTIFS.has(motif)) throw new Error(`默认池视觉母题重复：${motif}`);
  POOL_MOTIFS.add(motif);
}

const BY_ID = new Map<string, LearnableSkillDef>(
  LEARNABLE_SKILLS.map((s) => [s.id, s]),
);
if (BY_ID.size !== LEARNABLE_SKILLS.length)
  throw new Error("可学习技能 id 重复");

for (const cid of CLASS_IDS) {
  const inPool = LEARNABLE_SKILLS.filter((s) => s.inPool && s.classId === cid);
  const bursts = inPool.filter((s) => s.role === "burst").length;
  const aoes = inPool.filter((s) => s.role === "aoe").length;
  const expectedAoes = POOL_AOE_BY_CLASS[cid] ?? POOL_AOE_PER_CLASS;
  if (bursts !== POOL_BURST_PER_CLASS || aoes !== expectedAoes) {
    throw new Error(
      `职业 ${cid} 默认在池技能应为 ${POOL_BURST_PER_CLASS} 单伤 + ${expectedAoes} 片伤，实际 ${bursts} 单伤 + ${aoes} 片伤`,
    );
  }
}
const generalPoolCount = LEARNABLE_SKILLS.filter(
  (s) => s.inPool && s.classId === GENERAL_SKILL_OWNER,
).length;
if (generalPoolCount !== GENERAL_POOL_SKILL_COUNT) {
  throw new Error(
    `通用默认在池技能数量应为 ${GENERAL_POOL_SKILL_COUNT}，实际 ${generalPoolCount}`,
  );
}

export function getLearnableSkill(id: string): LearnableSkillDef | undefined {
  return BY_ID.get(id);
}

/** 某职业的全部专属可学习技能数据（含 inPool: false 的保留技能） */
export function learnableSkillsOf(classId: ClassId): LearnableSkillDef[] {
  return LEARNABLE_SKILLS.filter((s) => s.classId === classId);
}

/** 某职业默认进入新技能卡池的专属技能（不含通用池） */
export function poolSkillsOf(classId: ClassId): LearnableSkillDef[] {
  return LEARNABLE_SKILLS.filter((s) => s.inPool && s.classId === classId);
}

export function generalSkills(): LearnableSkillDef[] {
  return LEARNABLE_SKILLS.filter((s) => s.classId === GENERAL_SKILL_OWNER);
}

/** 已学习的某职能技能数量 */
export function learnedSkillCountByRole(
  run: RunState,
  role: SkillRole,
): number {
  let count = 0;
  for (const id of run.learnedSkills) {
    if (BY_ID.get(id)?.role === role) count++;
  }
  return count;
}

export function learnedGeneralSkillCount(run: RunState): number {
  let count = 0;
  for (const id of run.learnedSkills) {
    if (BY_ID.get(id)?.classId === GENERAL_SKILL_OWNER) count++;
  }
  return count;
}

/** 指定职能槽当前是否仍有空位 */
export function roleSlotAvailable(run: RunState, role: SkillRole): boolean {
  if (run.learnedSkills.length >= MAX_LEARNED_SKILLS) return false;
  return role === "burst"
    ? learnedSkillCountByRole(run, "burst") < MAX_BURST_SKILLS
    : learnedSkillCountByRole(run, "aoe") < MAX_AOE_SKILLS;
}

/**
 * 当前仍可学习的新技能列表：只推荐 inPool 默认在池技能，
 * 且对应职能槽（单伤 1 / 片伤 5）与总技能栏（6）未满。
 */
export function learnableSkillCandidates(run: RunState): LearnableSkillDef[] {
  return LEARNABLE_SKILLS.filter(
    (s) =>
      s.inPool &&
      s.classId === run.classDef.id &&
      !run.learnedSkills.includes(s.id) &&
      roleSlotAvailable(run, s.role),
  );
}

export function skillCardId(skillId: string): string {
  return `skill-${skillId}`;
}

/** 学会一个新技能；重复学习空操作，职业不符、职能槽或总技能栏满时抛错 */
export function learnSkill(run: RunState, skillId: string): void {
  const def = BY_ID.get(skillId);
  if (!def) throw new Error(`未知技能：${skillId}`);
  if (def.classId !== GENERAL_SKILL_OWNER && def.classId !== run.classDef.id) {
    throw new Error(`技能 ${skillId} 不属于职业 ${run.classDef.id}`);
  }
  if (run.learnedSkills.includes(skillId)) return;
  if (
    def.classId === GENERAL_SKILL_OWNER &&
    learnedGeneralSkillCount(run) >= MAX_GENERAL_SKILLS
  ) {
    throw new Error(
      `通用技能槽已满（最多携带 ${MAX_GENERAL_SKILLS} 个通用技能）`,
    );
  }
  if (!roleSlotAvailable(run, def.role)) {
    throw new Error(
      def.role === "burst"
        ? `单伤技能槽已满（最多 ${MAX_BURST_SKILLS} 个单伤技能）`
        : `片伤技能槽已满（最多 ${MAX_AOE_SKILLS} 个片伤技能）`,
    );
  }
  run.learnedSkills.push(skillId);
  run.skillCooldowns[skillId] = 0;
}

export interface BurstTargetLike {
  active: boolean;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  elite?: boolean;
  miniBoss?: boolean;
}

/** 单伤爆发技能索敌：锁定距离内当前血量最高的敌人；同血量时取距离更近者 */
export function pickBurstTarget<T extends BurstTargetLike>(
  px: number,
  py: number,
  maxRange: number,
  targets: readonly T[],
  canTarget?: (target: T) => boolean,
): T | null {
  if (!Number.isFinite(maxRange) || maxRange < 0) return null;
  let best: T | null = null;
  let bestHp = -Infinity;
  let bestD = Infinity;
  for (const t of targets) {
    if (!t.active || !Number.isFinite(t.hp)) continue;
    if (canTarget && !canTarget(t)) continue;
    const d = Math.hypot(t.x - px, t.y - py);
    if (d > maxRange) continue;
    if (best === null || t.hp > bestHp || (t.hp === bestHp && d < bestD)) {
      best = t;
      bestHp = t.hp;
      bestD = d;
    }
  }
  return best;
}

/** nova 技能周围无命中敌人时是否仍允许施放成功（脱战烟雾 / 自疗新星） */
export function novaAllowsEmptyCast(def: {
  id: string;
  healPct?: number;
}): boolean {
  return def.id === "vanish" || (def.healPct ?? 0) > 0;
}

/** 可学习技能的实际冷却（受冷却修饰器影响；精研不再缩减冷却） */
export function skillCooldownTotal(
  run: RunState,
  def: LearnableSkillDef,
): number {
  return def.cooldown * run.modifiers.cooldownMul;
}
