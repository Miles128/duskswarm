/**
 * 技能精研与觉醒（纯逻辑）。
 * - 每个技能（初始技能 / 已学习技能）独立精研卡，最多 3 级；每级等效 DPS 提升约 25%。
 * - 精研倍率只乘伤害与效果产出（masteryDamageMul = 1.25^lv），不再叠冷却缩减，保证每层曲线精确可控。
 * - 第 3 级触发「觉醒」改变技能形态（多弹道、环射、留场区域等）。觉醒 damageMul / dotMul 与
 *   estimate* 模型共用 core/skillModel.ts 的场景一致几何结算：默认按参考怪群归一（群伤每层 ×1.25），
 *   并以全射程×多半径对单探针下限保护 damageMul/dotMul，杜绝觉醒后任意距离单伤塌陷、漏单或 0 伤。
 */
import { zoneFirstTickDelay } from "./combat";
import { BALANCE } from "./balance";
import {
  CLASSES,
  getClass,
  type ClassId,
  type SkillDef,
  type SkillKind,
} from "./classes";
import type { RunState } from "./run";
import {
  computeCastParts,
  computeSingleTargetPointParts,
  singleTargetProbePoints,
  kindUsesSpecDotMul,
  type SkillModelDef,
  type SkillModelShape,
  type CastParts,
} from "./skillModel";

export {
  AWAKEN_NOVA_RING_BULLET_DAMAGE_MUL,
  AWAKEN_NOVA_RING_BULLET_SPEED,
  AWAKEN_NOVA_RING_BULLET_LIFE,
} from "./skillModel";

export const MASTERY_MAX_LEVEL = BALANCE.mastery.masteryMaxLevel;
export const MASTERY_DPS_GROWTH = BALANCE.mastery.masteryDpsGrowth;

/** 单伤基准参考预算常数（保留导出兼容；模型实际值由 skillModel 几何结算给出） */
export const SKILL_EQ_DPS_TARGET = BALANCE.mastery.skillEqDpsTarget;
export const SKILL_EQ_DPS_TOLERANCE = BALANCE.mastery.skillEqDpsTolerance;
export const START_SKILL_EQ_DPS_TARGET = BALANCE.mastery.startSkillEqDpsTarget;
/** 片伤技能总 DPS 预算按模型覆盖目标数适度下调（覆盖越广，单技能总伤略低） */
export const AOE_COVERAGE_DPS_DECAY = BALANCE.mastery.aoeCoverageDpsDecay;
export const AOE_COVERAGE_DPS_FLOOR = BALANCE.mastery.aoeCoverageDpsFloor;
export const REF_CROWD_DENSITY = BALANCE.mastery.refCrowdDensity;
export const REF_MAX_AOE_TARGETS = BALANCE.mastery.refMaxAoeTargets;
export const REF_FAN_SPREAD_DAMP = BALANCE.mastery.refFanSpreadDamp;
export const BOUNCE_EXTRA_EFFICIENCY = BALANCE.mastery.bounceExtraEfficiency;
export const NOVA_RING_HIT_EFFICIENCY = BALANCE.mastery.novaRingHitEfficiency;
export const AWAKEN_SHAPE_POWER_RATIO = BALANCE.mastery.awakenShapePowerRatio;

/** 觉醒机制形态参数（GameScene 与纯逻辑模型共用；总输出由 spec.damageMul 归一） */
export const AWAKEN_CONE_RING_DAMAGE_MUL =
  BALANCE.mastery.awakenConeRingDamageMul;
export const AWAKEN_CONE_RING_RADIUS_MUL =
  BALANCE.mastery.awakenConeRingRadiusMul;
export const AWAKEN_PALADIN_ZONE_RADIUS =
  BALANCE.mastery.awakenPaladinZoneRadius;
export const AWAKEN_PALADIN_ZONE_DURATION =
  BALANCE.mastery.awakenPaladinZoneDuration;
export const AWAKEN_PALADIN_ZONE_DAMAGE_MUL =
  BALANCE.mastery.awakenPaladinZoneDamageMul;
export const AWAKEN_STRIKE_CRIT_BONUS = BALANCE.mastery.awakenStrikeCritBonus;
export const AWAKEN_STRIKE_EXTRA_DAMAGE_MUL =
  BALANCE.mastery.awakenStrikeExtraDamageMul;
export const AWAKEN_STRIKE_EXTRA_RANGE = BALANCE.mastery.awakenStrikeExtraRange;
export const AWAKEN_MAGE_SIDE_COUNT = BALANCE.mastery.awakenMageSideCount;
export const AWAKEN_MAGE_SIDE_DAMAGE_MUL =
  BALANCE.mastery.awakenMageSideDamageMul;
export const AWAKEN_MAGE_SIDE_AOE_MUL = BALANCE.mastery.awakenMageSideAoeMul;
export const AWAKEN_MAGE_MAIN_AOE_MUL = BALANCE.mastery.awakenMageMainAoeMul;
export const AWAKEN_HUNTER_SIDE_DAMAGE_MUL =
  BALANCE.mastery.awakenHunterSideDamageMul;
export const AWAKEN_HUNTER_SIDE_SPREAD = BALANCE.mastery.awakenHunterSideSpread;
export const AWAKEN_PRIEST_AOE_RADIUS = BALANCE.mastery.awakenPriestAoeRadius;
export const AWAKEN_PROJECTILE_EXTRA_COUNT =
  BALANCE.mastery.awakenProjectileExtraCount;
export const AWAKEN_PROJECTILE_FAN_SPREAD =
  BALANCE.mastery.awakenProjectileFanSpread;
export const AWAKEN_PROJECTILE_SPREAD_BONUS_DEG =
  BALANCE.mastery.awakenProjectileSpreadBonusDeg;
export const AWAKEN_PROJECTILE_AOE_MUL = BALANCE.mastery.awakenProjectileAoeMul;
export const AWAKEN_PROJECTILE_DOT_MUL = BALANCE.mastery.awakenProjectileDotMul;
export const AWAKEN_PROJECTILE_SLOW_MUL =
  BALANCE.mastery.awakenProjectileSlowMul;
export const AWAKEN_NOVA_AREA_MUL = BALANCE.mastery.awakenNovaAreaMul;
export const AWAKEN_NOVA_SHIELD_PCT = BALANCE.mastery.awakenNovaShieldPct;
export const AWAKEN_DASH_DISTANCE_BONUS =
  BALANCE.mastery.awakenDashDistanceBonus;
export const AWAKEN_DASH_AREA_MUL = BALANCE.mastery.awakenDashAreaMul;
export const AWAKEN_SHIELD_MUL = BALANCE.mastery.awakenShieldMul;
export const AWAKEN_SHIELD_NOVA_RADIUS = BALANCE.mastery.awakenShieldNovaRadius;
export const AWAKEN_SHIELD_NOVA_HP_PCT = BALANCE.mastery.awakenShieldNovaHpPct;
export const AWAKEN_SHAMAN_CHAIN_BOUNCES =
  BALANCE.mastery.awakenShamanChainBounces;
export const AWAKEN_SHAMAN_CHAIN_DAMAGE_MUL =
  BALANCE.mastery.awakenShamanChainDamageMul;
export const AWAKEN_SHAMAN_CHAIN_EFFICIENCY =
  BALANCE.mastery.awakenShamanChainEfficiency;

/** 初始技能精研卡 id */
export function masteryStartCardId(classId: ClassId): string {
  return `mastery-start-${classId}`;
}

/** 可学习技能精研卡 id */
export function masterySkillCardId(skillId: string): string {
  return `mastery-${skillId}`;
}

/** 当前精研等级（0–3） */
export function masteryLevel(run: RunState, cardId: string): number {
  const stacks = run.cardStacks[cardId] ?? 0;
  if (!Number.isFinite(stacks)) return 0;
  return Math.max(0, Math.min(MASTERY_MAX_LEVEL, Math.floor(stacks)));
}

/** 是否已觉醒（精研满 3 级） */
export function isAwakened(run: RunState, cardId: string): boolean {
  return masteryLevel(run, cardId) >= MASTERY_MAX_LEVEL;
}

/** 精研等级 → 技能伤害与效果倍率：每层精确 ×1.25 */
export function masteryDamageMul(level: number): number {
  if (!Number.isFinite(level)) return 1;
  const lv = Math.max(0, Math.min(MASTERY_MAX_LEVEL, Math.floor(level)));
  return Math.pow(MASTERY_DPS_GROWTH, lv);
}

/** 精研不再缩减冷却（保持每层 25% 纯强度，避免与攻速/冷却卡复利膨胀） */
export function masteryCooldownMul(_level: number): number {
  return 1;
}

/** 可学习技能的通用回退觉醒描述（按效果类型） */
export function awakenDescForKind(kind: SkillKind): string {
  switch (kind) {
    case "projectile":
      return "弹道形态扩展，单发伤害经形态平衡分摊";
    case "cone":
      return "近战扇形范围扩大并强化附带效果，伤害经形态平衡分摊";
    case "nova":
      return "范围形态扩展并附带冲击波，单发伤害经形态平衡分摊";
    case "dash":
      return "突进距离延长并追加余波，伤害经形态平衡分摊";
    case "shield":
      return "护盾量与触发震击形态强化";
    case "beam":
      return "光束形态扩展，单道伤害经形态平衡分摊";
    case "call":
      return "坠落轰炸密度与覆盖扩展，单次伤害经形态平衡分摊";
    case "orbit":
      return "环绕武器数量与持续时间扩展，单次伤害经形态平衡分摊";
    case "strike":
      return "单体突刺范围与溅射扩大，伤害经形态平衡分摊";
    case "buff":
      return "增益持续时间与效果强化";
    default:
      return "技能形态强化";
  }
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** 持续区域在场景计时规则下的等效跳伤次数（首跳 min(0.15, interval/2) 秒，之后每 interval 秒一跳） */
export function zoneTickCount(duration: number, tickInterval = 0.5): number {
  if (duration <= 0 || tickInterval <= 0) return 0;
  const first = zoneFirstTickDelay(tickInterval);
  if (duration <= first) return 0;
  return Math.ceil((duration - first) / tickInterval - 1e-6);
}

/** 参考怪群密度下半径覆盖的平均目标数（封顶 REF_MAX_AOE_TARGETS） */
export function modelTargetsInRadius(radius: number): number {
  return Math.min(
    REF_MAX_AOE_TARGETS,
    Math.PI * radius * radius * REF_CROWD_DENSITY,
  );
}

function modelTargetsInSector(range: number, halfAngle: number): number {
  const area = halfAngle * range * range;
  return Math.min(1.6, Math.max(1, area * REF_CROWD_DENSITY * 0.55));
}

function classCritChance(classId: ClassId): number {
  let chance = BALANCE.run.baseCritChance;
  if (classId === "hunter") {
    chance += BALANCE.run.classPassives.hunterCritChanceAdd;
  } else if (classId === "demon-hunter") {
    chance += BALANCE.run.classPassives.demonHunterCritChanceAdd;
  }
  return chance;
}

function standardCritExpected(critBonus = 0, classId?: ClassId): number {
  const baseCrit =
    classId !== undefined
      ? classCritChance(classId)
      : BALANCE.run.baseCritChance;
  const critDmg = BALANCE.run.baseCritDmgMul;
  return 1 + Math.min(1, baseCrit + critBonus) * (critDmg - 1);
}

export const PIERCE_GROUP_EFFICIENCY = BALANCE.mastery.pierceGroupEfficiency;
/** 多波次坠落轰炸对同一怪群的重复覆盖折减（总伤随波次数线性增长而非封顶 8 目标） */
export const CALL_GROUP_HIT_EFFICIENCY = BALANCE.mastery.callGroupHitEfficiency;

export interface LearnableProjectileSpec {
  count: number;
  spreadRad: number;
  /** 未乘 areaMul 的爆炸半径 */
  aoeRadius: number;
  /** 技能自带 + 觉醒额外弹射（未含卡牌加成） */
  bounces: number;
  /** 穿透弹额外穿透敌人数 */
  pierce?: number;
  /** 弹体碰撞与视觉半径倍率（默认 1） */
  radiusMul?: number;
  /** 觉醒形态伤害归一系数（非觉醒为 1） */
  damageMul: number;
  slowMul: number;
  dotMul: number;
}

export interface LearnableProjectileInput {
  id: string;
  count?: number;
  spread?: number;
  aoeRadius: number;
  bounces?: number;
  pierce?: number;
}

interface ModelSkillFields extends LearnableProjectileInput {
  role?: "burst" | "aoe";
  kind: SkillKind;
  cooldown: number;
  damage: number;
  dotDps?: number;
  dotDur?: number;
  spread?: number;
  range?: number;
  halfAngle?: number;
  critBonus?: number;
  slow?: number;
  shieldPct?: number;
  splashDamageMul?: number;
  bounceDamageMul?: number;
  pierce?: number;
  projRadius?: number;
  beamWidth?: number;
  cross?: boolean;
  scatterRadius?: number;
  fallDelay?: number;
  duration?: number;
  orbitSpeed?: number;
  tickInterval?: number;
  classId?: string;
  energyCost?: number;
  comboConsume?: boolean;
  comboDmgPerPoint?: number;
  /** 易伤 / 传染 / 移动流血 / 留场 / 处决等新增机制字段（供模型与场景共用） */
  dotSpreadRadius?: number;
  vulnAmp?: number;
  vulnDur?: number;
  moveBleedMul?: number;
  moveBleedDur?: number;
  groundDuration?: number;
  groundRadiusMul?: number;
  groundDamageMul?: number;
  groundFollowPlayer?: boolean;
  groundHealPctPerSec?: number;
  executeThreshold?: number;
  executeBonusMul?: number;
  knockback?: number;
  /** 增益类终结技：每点连击点攻速加成 / 上限 */
  atkSpeedPerPoint?: number;
  atkSpeedCap?: number;
  /** 增益类终结技：固定普攻增伤、回血转伤、每点连击点持续时间与施放回复比例 */
  basicDmgBonus?: number;
  healDamagePct?: number;
  durationPerCombo?: number;
  castHealPctPerCombo?: number;
  /** 冻结 / 溅射字段（供场景与模型共用） */
  freezeDur?: number;
  dotSplashRadius?: number;
  dotSplashMax?: number;
  dotSplashScale?: number;
  groupDpsFactor?: number;
  backSwing?: boolean;
}

/** 保留导出兼容的旧增益名义伤害常量（新 buff 模型由 computeSliceBuff 实际攻速增益折算） */
export const BUFF_MODEL_DAMAGE_VALUE = BALANCE.mastery.buffModelDamageValue;

/** 连击点消耗技能在等效 DPS 模型中按 3 点连击点期望计算 */
export const COMBO_CONSUME_MODEL_POINTS =
  BALANCE.mastery.comboConsumeModelPoints;

/** 技能静态定义缓存（WeakMap 键为 def 对象引用：测试传入新展开对象不会读到旧缓存） */
interface SpecCacheSlot {
  spec: SkillModelShape;
  parts: CastParts;
}
export const AWAKEN_SINGLE_LV3_MIN_RATIO =
  BALANCE.mastery.awakenSingleLv3MinRatio;
export const AWAKEN_SINGLE_LV3_MAX_RATIO =
  BALANCE.mastery.awakenSingleLv3MaxRatio;

const SPEC_CACHE = new WeakMap<
  object,
  { kind: SkillKind; base?: SpecCacheSlot; aw?: SpecCacheSlot }
>();
const BUFF_PARTS_CACHE = new WeakMap<object, CastParts>();

const BASE_PROBES = new WeakMap<object, { direct: number; dot: number }[]>();

function meanOf(arr: readonly number[]): number {
  if (arr.length === 0) return 0;
  let sum = 0;
  for (const v of arr) sum += v;
  return sum / arr.length;
}

function getOrBuildSpec<S extends SkillModelShape & { damageMul: number }>(
  cacheKey: object,
  modelDef: SkillModelDef,
  kind: SkillKind,
  awakened: boolean,
  build: (isAw: boolean, damageMul: number, dotMul?: number) => S,
): S {
  let entry = SPEC_CACHE.get(cacheKey);
  if (!entry || entry.kind !== kind) {
    entry = { kind };
    SPEC_CACHE.set(cacheKey, entry);
  }
  const hit = awakened ? entry.aw : entry.base;
  if (hit) return hit.spec as S;
  if (!awakened) {
    const spec = build(false, 1, 1);
    const groupParts = computeCastParts(modelDef, kind, spec, {
      comboPoints: COMBO_CONSUME_MODEL_POINTS,
    });
    const probes = singleTargetProbePoints(modelDef, kind, spec);
    const pB = probes.map((p) =>
      computeSingleTargetPointParts(modelDef, kind, spec, p, {
        comboPoints: COMBO_CONSUME_MODEL_POINTS,
      }),
    );
    const parts: CastParts = {
      ...groupParts,
      singleDirect: meanOf(pB.map((x) => x.direct)),
      singleDot: meanOf(pB.map((x) => x.dot)),
    };
    entry.base = { spec, parts };
    BASE_PROBES.set(spec as object, pB);
    return spec;
  }
  getOrBuildSpec(cacheKey, modelDef, kind, false, build);
  const baseSpec = entry.base!.spec;
  const baseParts = entry.base!.parts;
  const rawShape = build(true, 1);
  const rawGroup = computeCastParts(modelDef, kind, rawShape, {
    comboPoints: COMBO_CONSUME_MODEL_POINTS,
  });

  // 双向保护归一（场景一致 skillModel 逐点几何结算）：
  // 1. 群伤预算：damageMul 使参考怪群每轮伤害乘 damageMul 后与基准一致（未触发对单保护时群伤每层精确 ×1.25）；
  // 2. 对单保护下限：在近/中/远全射程探针与多种体型半径上逐点校验，取能让所有探针 Lv3/Lv2 ≥ AWAKEN_SINGLE_LV3_MIN_RATIO
  //    的最小 damageMul，确保任何交战距离都不出现觉醒单伤塌陷/0 伤。
  const usesSpecDot = kindUsesSpecDotMul(kind);
  const probesB = singleTargetProbePoints(modelDef, kind, baseSpec);
  const pB =
    BASE_PROBES.get(baseSpec as object) ??
    probesB.map((p) =>
      computeSingleTargetPointParts(modelDef, kind, baseSpec, p, {
        comboPoints: COMBO_CONSUME_MODEL_POINTS,
      }),
    );
  const pA = probesB.map((p) =>
    computeSingleTargetPointParts(modelDef, kind, rawShape, p, {
      comboPoints: COMBO_CONSUME_MODEL_POINTS,
    }),
  );

  let damageMul = 1;
  let dotMul = rawShape.dotMul ?? 1;
  const baseG = baseParts.groupDirect + baseParts.groupDot;

  if (usesSpecDot && rawGroup.groupDirect <= 1e-6 && rawGroup.groupDot > 1e-6) {
    // 纯 DoT 形态：通过 dotMul 同时完成群伤预算与对单探针保护
    const dotGroup = rawGroup.groupDot > 1e-6 ? baseG / rawGroup.groupDot : 1;
    let dotSingleFloor = 0;
    for (let j = 0; j < probesB.length; j++) {
      const b = pB[j]!.direct + pB[j]!.dot;
      if (b <= 1e-6) continue;
      const aDot = pA[j]!.dot;
      dotSingleFloor =
        aDot > 1e-6
          ? Math.max(
              dotSingleFloor,
              ((AWAKEN_SINGLE_LV3_MIN_RATIO / MASTERY_DPS_GROWTH) * b) / aDot,
            )
          : 10;
    }
    dotMul = Math.min(3, Math.max(0.05, Math.max(dotGroup, dotSingleFloor)));
    damageMul = 1;
  } else {
    const dsFixed = usesSpecDot ? dotMul : 1;
    const dMulGroup =
      rawGroup.groupDirect > 1e-6
        ? Math.max(
            0,
            (baseG - rawGroup.groupDot * dsFixed) / rawGroup.groupDirect,
          )
        : 0;
    let dMulSingleFloor = 0;
    for (let j = 0; j < probesB.length; j++) {
      const b = pB[j]!.direct + pB[j]!.dot;
      if (b <= 1e-6) continue;
      const aDir = pA[j]!.direct;
      const aDotScaled = pA[j]!.dot * dsFixed;
      const needB = (AWAKEN_SINGLE_LV3_MIN_RATIO / MASTERY_DPS_GROWTH) * b;
      if (aDir > 1e-6) {
        dMulSingleFloor = Math.max(
          dMulSingleFloor,
          (needB - aDotScaled) / aDir,
        );
      } else if (aDotScaled < needB) {
        dMulSingleFloor = 10; // 形状在该距离无法命中，交由测试暴露而非静默放过
      }
    }
    damageMul = Math.min(
      1,
      Math.max(0.18, Math.max(dMulGroup, dMulSingleFloor)),
    );
  }

  const spec = build(true, damageMul, dotMul);
  const parts: CastParts = {
    groupDirect: rawGroup.groupDirect,
    groupDot: rawGroup.groupDot,
    targets: rawGroup.targets,
    singleDirect: meanOf(pA.map((x) => x.direct)),
    singleDot: meanOf(pA.map((x) => x.dot)),
  };
  entry.aw = { spec, parts };
  return spec;
}

function getEstimateSpecAndParts(
  def: ModelSkillFields,
  awakened: boolean,
): SpecCacheSlot {
  const kind = def.kind;
  switch (kind) {
    case "projectile":
      learnableProjectileSpec(def, awakened);
      break;
    case "nova":
      learnableNovaSpec(def, awakened);
      break;
    case "cone":
      learnableConeSpec(def, awakened);
      break;
    case "dash":
      learnableDashSpec(def, awakened);
      break;
    case "strike":
      learnableStrikeSpec(def, awakened);
      break;
    case "beam":
      learnableBeamSpec(def, awakened);
      break;
    case "call":
      learnableCallSpec(def, awakened);
      break;
    case "orbit":
      learnableOrbitSpec(def, awakened);
      break;
    default:
      break;
  }
  const entry = SPEC_CACHE.get(def);
  if (entry) {
    const slot = awakened ? entry.aw : entry.base;
    if (slot) return slot;
  }
  if (kind === "buff") {
    let parts = BUFF_PARTS_CACHE.get(def);
    if (!parts) {
      parts = computeCastParts(
        def,
        "buff",
        {},
        { comboPoints: COMBO_CONSUME_MODEL_POINTS },
      );
      BUFF_PARTS_CACHE.set(def, parts);
    }
    return { spec: { damageMul: 1, dotMul: 1 }, parts };
  }
  return {
    spec: { damageMul: 1, dotMul: 1 },
    parts: {
      singleDirect: 0,
      singleDot: 0,
      groupDirect: 0,
      groupDot: 0,
      targets: 1,
    },
  };
}

/**
 * 技能等效冷却：普通技能取 cooldown；无冷却连击技能按连击点累积时间折算
 * （参考连击点 / 影袭每击 1 点速率）；无冷却能量技能按能量回复折算（能量消耗 / 每秒回复）。
 */
export function skillModelCooldown(def: {
  cooldown?: number;
  energyCost?: number;
  classId?: string;
  comboConsume?: boolean;
}): number {
  if ((def.cooldown ?? 0) > 0) return def.cooldown as number;
  if (def.comboConsume) {
    const owner = CLASSES.find((c) => c.id === def.classId);
    const attackInterval = (
      owner && owner.resource.kind === "combo" ? owner : getClass("rogue")
    ).startSkill.cooldown;
    return Math.max(
      0.05,
      COMBO_CONSUME_MODEL_POINTS * Math.max(0.05, attackInterval),
    );
  }
  const regen =
    def.classId === "rogue" ? (getClass("rogue").energy?.regen ?? 20) : 20;
  return Math.max(0.05, (def.energyCost ?? 0) / Math.max(1, regen));
}

export function learnableProjectileSpec(
  def: LearnableProjectileInput,
  awakened: boolean,
): LearnableProjectileSpec {
  const baseCount = def.count ?? 1;
  const baseBounces = def.bounces ?? 0;
  return getOrBuildSpec(
    def,
    def as SkillModelDef,
    "projectile",
    awakened,
    (isAw, damageMul, dotMul) => {
      const base: LearnableProjectileSpec = {
        count: baseCount,
        spreadRad: baseCount === 1 ? 0 : degToRad(def.spread ?? 0),
        aoeRadius: def.aoeRadius,
        bounces: baseBounces,
        pierce: def.pierce ?? 0,
        radiusMul: 1,
        damageMul: 1,
        slowMul: 1,
        dotMul: 1,
      };
      if (!isAw)
        return { ...base, damageMul, dotMul: dotMul ?? base.dotMul ?? 1 };
      let shape: LearnableProjectileSpec;
      switch (def.id) {
        case "frostbolt":
          shape = {
            count: 3,
            spreadRad: degToRad(5),
            aoeRadius: def.aoeRadius,
            bounces: baseBounces,
            pierce: base.pierce,
            damageMul: 1,
            slowMul: AWAKEN_PROJECTILE_SLOW_MUL,
            dotMul: 1,
          };
          break;
        case "wind-piercer":
        case "piercing-shot": {
          const basePierce = def.pierce ?? 0;
          shape = {
            ...base,
            count: 1,
            spreadRad: 0,
            pierce: basePierce + 4,
            radiusMul: 1.25,
          };
          break;
        }
        case "avengers-shield": {
          shape = {
            ...base,
            count: baseCount,
            spreadRad: base.spreadRad,
            aoeRadius: def.aoeRadius,
            bounces: baseBounces + 2,
            pierce: base.pierce,
            damageMul: 1,
            slowMul: 1.15,
            dotMul: 1,
          };
          break;
        }
        case "multi-shot":
          shape = {
            ...base,
            count: 11,
            spreadRad: degToRad(108),
            aoeRadius: 0,
            pierce: 0,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1,
          };
          break;
        case "volley":
          shape = {
            ...base,
            count: 10,
            spreadRad: degToRad(88),
            damageMul: 1,
            slowMul: 1,
            dotMul: 1,
          };
          break;
        case "hunter-net":
          shape = {
            ...base,
            count: 2,
            spreadRad: degToRad(4),
            aoeRadius: def.aoeRadius,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1,
          };
          break;
        case "smoke-bomb":
          shape = {
            ...base,
            count: 2,
            spreadRad: degToRad(8),
            aoeRadius: def.aoeRadius * 1.2,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1.15,
          };
          break;
        case "rogue-backlash":
          shape = {
            ...base,
            count: 2,
            spreadRad: degToRad(20),
            aoeRadius: def.aoeRadius,
            bounces: baseBounces,
            pierce: base.pierce,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1,
          };
          break;
        case "thunder-chain":
          shape = {
            ...base,
            bounces: baseBounces + 2,
            radiusMul: 1.2,
          };
          break;
        case "arc-chain":
          shape = {
            ...base,
            bounces: baseBounces + 2,
            radiusMul: 1.15,
          };
          break;
        case "glaive-toss":
          shape = {
            ...base,
            count: 1,
            spreadRad: 0,
            radiusMul: 1.25,
          };
          break;
        case "flame-volley":
          shape = {
            ...base,
            count: 1,
            spreadRad: 0,
            aoeRadius: def.aoeRadius * 1.15,
            bounces: baseBounces + 2,
            pierce: base.pierce,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1,
          };
          break;
        case "serpent-sting":
          shape = {
            count: 2,
            spreadRad: degToRad(2),
            aoeRadius: def.aoeRadius,
            bounces: baseBounces,
            pierce: base.pierce,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1.1,
          };
          break;
        case "judgement":
          shape = {
            count: 3,
            spreadRad: degToRad(16),
            aoeRadius: def.aoeRadius,
            bounces: baseBounces,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1,
          };
          break;
        case "shadow-blast":
          shape = {
            count: 3,
            spreadRad: degToRad(5),
            aoeRadius: def.aoeRadius * 1.1,
            bounces: baseBounces,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1.1,
          };
          break;
        case "meteor":
          shape = {
            count: 3,
            spreadRad: degToRad(42),
            aoeRadius: def.aoeRadius * 1.1,
            bounces: baseBounces,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1,
          };
          break;
        case "storm-orb":
          shape = {
            count: baseCount,
            spreadRad: 0,
            aoeRadius: def.aoeRadius,
            bounces: baseBounces + 2,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1,
          };
          break;
        case "holy-fan":
          shape = {
            count: baseCount + 3,
            spreadRad: degToRad(BALANCE.mastery.awakenHolyFanSpreadDeg),
            aoeRadius: def.aoeRadius * 1.12,
            bounces: baseBounces,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1,
          };
          break;
        default:
          shape = {
            count:
              baseCount === 1 && (def.aoeRadius ?? 0) < 1.2
                ? baseCount
                : baseCount + AWAKEN_PROJECTILE_EXTRA_COUNT,
            spreadRad:
              baseCount === 1
                ? degToRad((def.spread ?? 0) + 20)
                : degToRad(
                    (def.spread ?? 0) + AWAKEN_PROJECTILE_SPREAD_BONUS_DEG,
                  ),
            aoeRadius: def.aoeRadius * AWAKEN_PROJECTILE_AOE_MUL,
            bounces: baseBounces,
            damageMul: 1,
            slowMul: 1,
            dotMul: 1.1,
          };
      }

      // 新默认在池里的爆炸箭等单发技能若走 default 且 baseCount=1，让其在觉醒时也扩为 3 发扇形
      if (def.id === "explosive-shot") {
        shape = {
          ...shape,
          count: 3,
          spreadRad: degToRad(30),
          aoeRadius: def.aoeRadius * 1.02,
          dotMul: 1.1,
        };
      }
      return { ...shape, damageMul, dotMul: dotMul ?? shape.dotMul ?? 1 };
    },
  );
}

export interface LearnableNovaSpec {
  radiusMul: number;
  damageMul: number;
  slowOverride: number | null;
  dotMul: number;
  shieldPct: number;
  ringBullets: number;
  zoneDuration: number;
  zoneRadiusMul: number;
  zoneDamageMul: number;
}

export interface LearnableNovaInput {
  id: string;
  aoeRadius: number;
  slow?: number;
  shieldPct?: number;
}

export function learnableNovaSpec(
  def: LearnableNovaInput,
  awakened: boolean,
): LearnableNovaSpec {
  return getOrBuildSpec(
    def,
    def as SkillModelDef,
    "nova",
    awakened,
    (isAw, damageMul, dotMul) => {
      const base: LearnableNovaSpec = {
        radiusMul: 1,
        damageMul: 1,
        slowOverride: null,
        dotMul: 1,
        shieldPct: def.shieldPct ?? 0,
        ringBullets: 0,
        zoneDuration: 0,
        zoneRadiusMul: 1,
        zoneDamageMul: 0,
      };
      if (!isAw)
        return { ...base, damageMul, dotMul: dotMul ?? base.dotMul ?? 1 };
      let shape: LearnableNovaSpec;
      switch (def.id) {
        case "thunderclap":
          shape = { ...base, radiusMul: 1.15 };
          break;
        case "frost-nova":
          shape = { ...base, radiusMul: 1.2 };
          break;
        case "magma-totem":
          shape = { ...base, radiusMul: 1.15 };
          break;
        case "earthquake":
          shape = { ...base, radiusMul: 1.2 };
          break;
        case "fan-of-knives":
          shape = { ...base, radiusMul: 1.2 };
          break;
        case "blade-ring":
          shape = { ...base, radiusMul: 1.2, ringBullets: 12 };
          break;
        case "venom-nova":
          shape = {
            ...base,
            radiusMul: 1.2,
            dotMul: 1.15,
            zoneDuration: 3,
            zoneRadiusMul: 0.85,
            zoneDamageMul: 0.18,
          };
          break;
        case "consecration-wave":
          shape = {
            ...base,
            radiusMul: 1.2,
            zoneDuration: 2,
            zoneRadiusMul: 1,
            zoneDamageMul: 0,
          };
          break;
        case "holy-shield":
          shape = {
            ...base,
            radiusMul: 1.2,
            shieldPct: (def.shieldPct ?? 0.1) * 1.4,
          };
          break;
        default:
          shape = { ...base, radiusMul: 1.15 };
      }
      return { ...shape, damageMul, dotMul: dotMul ?? shape.dotMul ?? 1 };
    },
  );
}

export interface LearnableConeSpec {
  rangeMul: number;
  halfAngleMul: number;
  slowOverride: number | null;
  shieldMul: number;
  damageMul: number;
}

export interface LearnableConeInput {
  id: string;
  range?: number;
  halfAngle?: number;
}

/** 近战扇形挥砍（cone）：与初始技能同几何，命中前方 range 内 halfAngle 扇区敌人 */
export function learnableConeSpec(
  def: LearnableConeInput,
  awakened: boolean,
): LearnableConeSpec {
  return getOrBuildSpec(
    def,
    def as SkillModelDef,
    "cone",
    awakened,
    (isAw, damageMul, dotMul) => {
      const base: LearnableConeSpec = {
        rangeMul: 1,
        halfAngleMul: 1,
        slowOverride: null,
        shieldMul: 1,
        damageMul: 1,
      };
      if (!isAw) return { ...base, damageMul, dotMul: dotMul ?? 1 };
      let shape: LearnableConeSpec = {
        ...base,
        rangeMul: 1.1,
        halfAngleMul: 1.15,
      };
      switch (def.id) {
        case "sword-wave":
          shape = {
            ...base,
            rangeMul: 1,
            halfAngleMul: 1.25,
            slowOverride: 0.3,
          };
          break;
        case "sword-fall":
          shape = {
            ...base,
            rangeMul: 1.08,
            halfAngleMul: 1.2,
          };
          break;
        case "hammer-toss":
          shape = {
            ...base,
            rangeMul: 1.1,
            halfAngleMul: 1.2,
          };
          break;
        case "palm-wave":
          shape = {
            ...base,
            rangeMul: 1.12,
            halfAngleMul: 1.15,
          };
          break;
        case "fan-of-knives":
          shape = { ...base, rangeMul: 1.12, halfAngleMul: 1.25 };
          break;
        case "venom-spray":
          shape = { ...base, rangeMul: 1.12, halfAngleMul: 1.2 };
          break;
        case "hunter-backlash":
          shape = { ...base, rangeMul: 1.15, halfAngleMul: 1.2 };
          break;
        case "rogue-backlash":
          shape = { ...base, rangeMul: 1.15, halfAngleMul: 1.2 };
          break;
        case "eviscerate":
          shape = { ...base, rangeMul: 1.12, halfAngleMul: 1.2 };
          break;
      }
      return { ...shape, damageMul, dotMul: dotMul ?? 1 };
    },
  );
}

export interface LearnableStrikeSpec {
  rangeMul: number;
  radiusMul: number;
  damageMul: number;
}

export function strikeAcquireRangeOf(
  range: number,
  areaMul: number,
  spec: Pick<LearnableStrikeSpec, "rangeMul">,
): number {
  return range * areaMul * spec.rangeMul;
}

export interface LearnableStrikeInput {
  id: string;
  range?: number;
  aoeRadius?: number;
}

/** 单体突刺（strike）：主目标满伤，小范围溅射按 splashDamageMul 折算 */
export function learnableStrikeSpec(
  def: LearnableStrikeInput,
  awakened: boolean,
): LearnableStrikeSpec {
  return getOrBuildSpec(
    def,
    def as SkillModelDef,
    "strike",
    awakened,
    (isAw, damageMul, dotMul) => {
      const base: LearnableStrikeSpec = {
        rangeMul: 1,
        radiusMul: 1,
        damageMul: 1,
      };
      if (!isAw) return { ...base, damageMul, dotMul: dotMul ?? 1 };
      const shape: LearnableStrikeSpec = {
        rangeMul: 1.1,
        radiusMul: 1.25,
        damageMul: 1,
      };
      return { ...shape, damageMul, dotMul: dotMul ?? 1 };
    },
  );
}

export interface LearnableDashSpec {
  distanceAdd: number;
  radiusMul: number;
  damageMul: number;
  secondWaveMul: number;
  secondWaveRadiusMul: number;
  slowPct: number;
  slowDur: number;
  critBonusAdd: number;
}

export interface LearnableDashInput {
  id: string;
  kind?: SkillKind;
  cooldown?: number;
  damage?: number;
  aoeRadius?: number;
  splashDamageMul?: number;
}

export function learnableDashSpec(
  def: LearnableDashInput,
  awakened: boolean,
): LearnableDashSpec {
  return getOrBuildSpec(
    def,
    def as SkillModelDef,
    "dash",
    awakened,
    (isAw, damageMul, dotMul) => {
      const base: LearnableDashSpec = {
        distanceAdd: 0,
        radiusMul: 1,
        damageMul: 1,
        secondWaveMul: 0,
        secondWaveRadiusMul: 1,
        slowPct: 0,
        slowDur: 0,
        critBonusAdd: 0,
      };
      if (!isAw) return { ...base, damageMul, dotMul: dotMul ?? 1 };
      let shape: LearnableDashSpec = {
        ...base,
        distanceAdd: AWAKEN_DASH_DISTANCE_BONUS,
        radiusMul: AWAKEN_DASH_AREA_MUL,
      };
      if (def.id === "charge") {
        shape = {
          ...shape,
          radiusMul: 1.15,
          secondWaveMul: 0.35,
          secondWaveRadiusMul: 1.1,
          slowPct: 0.25,
          slowDur: 1.5,
        };
      } else if (def.id === "shadowstep") {
        shape = { ...shape, distanceAdd: 1, radiusMul: 1.2 };
      }
      return { ...shape, damageMul, dotMul: dotMul ?? 1 };
    },
  );
}

export interface LearnableShieldSpec {
  shieldMul: number;
  novaRadius: number;
  novaHpPct: number;
}

export function learnableShieldSpec(
  _id: string,
  awakened: boolean,
): LearnableShieldSpec {
  if (!awakened) {
    return { shieldMul: 1, novaRadius: 0, novaHpPct: 0 };
  }
  return {
    shieldMul: AWAKEN_SHIELD_MUL,
    novaRadius: AWAKEN_SHIELD_NOVA_RADIUS,
    novaHpPct: AWAKEN_SHIELD_NOVA_HP_PCT,
  };
}

export interface LearnableBeamSpec {
  count: number;
  spreadRad: number;
  lengthMul: number;
  widthMul: number;
  dotMul: number;
  damageMul: number;
  /** 暗言术·痛溅射半径倍率与额外溅射目标数（仅暗言分支读取；默认 1 / 0 保持 Lv0 行为不变） */
  dotSplashRadiusMul?: number;
  dotSplashMaxAdd?: number;
}

export interface LearnableBeamInput {
  id: string;
  count?: number;
  spread?: number;
  range?: number;
  beamWidth?: number;
  cross?: boolean;
}

export function learnableBeamSpec(
  def: LearnableBeamInput,
  awakened: boolean,
): LearnableBeamSpec {
  const baseCount = def.count ?? 1;
  return getOrBuildSpec(
    def,
    def as SkillModelDef,
    "beam",
    awakened,
    (isAw, damageMul, dotMul) => {
      const base: LearnableBeamSpec = {
        count: baseCount,
        spreadRad: baseCount === 1 ? 0 : degToRad(def.spread ?? 0),
        lengthMul: 1,
        widthMul: 1,
        dotMul: 1,
        damageMul: 1,
        dotSplashRadiusMul: 1,
        dotSplashMaxAdd: 0,
      };
      if (!isAw)
        return { ...base, damageMul, dotMul: dotMul ?? base.dotMul ?? 1 };
      let shape: LearnableBeamSpec = { ...base, widthMul: 1.2, lengthMul: 1.1 };
      switch (def.id) {
        case "shadow-word-pain":
          shape = {
            ...base,
            lengthMul: 1.15,
            widthMul: 1.25,
            dotMul: 1,
            dotSplashRadiusMul: 1.35,
            dotSplashMaxAdd: 2,
          };
          break;
        case "arcane-beam":
          shape = { ...base, count: 3, spreadRad: degToRad(5), widthMul: 1.05 };
          break;
        case "seismic-rend":
          shape = {
            ...base,
            count: 1,
            widthMul: 1.25,
          };
          break;
        case "shadow-cross":
          shape = {
            ...base,
            count: 2,
            spreadRad: degToRad(45),
            lengthMul: 1.08,
            widthMul: 1.05,
          };
          break;
        case "holy-lance":
          shape = {
            ...base,
            count: 3,
            spreadRad: degToRad(24),
            widthMul: 1.05,
          };
          break;
        case "seraph-orbit":
          shape = {
            ...base,
            count: 3,
            spreadRad: degToRad(24),
            widthMul: 1.08,
          };
          break;
        case "shadow-whip":
          shape = { ...base, lengthMul: 1.15, widthMul: 1.2 };
          break;
        case "eye-beam":
          shape = {
            ...base,
            count: 2,
            spreadRad: degToRad(12),
            widthMul: 1.05,
            lengthMul: 1.08,
          };
          break;
      }
      return { ...shape, damageMul, dotMul: dotMul ?? shape.dotMul ?? 1 };
    },
  );
}

export interface LearnableCallSpec {
  count: number;
  radiusMul: number;
  scatterMul: number;
  dotMul: number;
  damageMul: number;
}

export interface LearnableCallInput {
  id: string;
  count?: number;
}

export function learnableCallSpec(
  def: LearnableCallInput,
  awakened: boolean,
): LearnableCallSpec {
  return getOrBuildSpec(
    def,
    def as SkillModelDef,
    "call",
    awakened,
    (isAw, damageMul, dotMul) => {
      const base: LearnableCallSpec = {
        count: def.count ?? 1,
        radiusMul: 1,
        scatterMul: 1,
        dotMul: 1,
        damageMul: 1,
      };
      if (!isAw)
        return { ...base, damageMul, dotMul: dotMul ?? base.dotMul ?? 1 };
      let shape: LearnableCallSpec = {
        ...base,
        count: base.count + 2,
        radiusMul: 1.08,
        scatterMul: 1.08,
      };
      switch (def.id) {
        case "meteor":
          shape = { ...base, count: 1, radiusMul: 1.2 };
          break;
        case "volley":
          shape = { ...base, count: 18, radiusMul: 1.1, scatterMul: 1.1 };
          break;
        case "judgement":
          shape = { ...base, count: 1, radiusMul: 1.3 };
          break;
        case "holy-beacon":
          shape = { ...base, count: 9, radiusMul: 1.08, scatterMul: 1.15 };
          break;
      }
      return { ...shape, damageMul, dotMul: dotMul ?? shape.dotMul ?? 1 };
    },
  );
}

export interface LearnableOrbitSpec {
  count: number;
  radiusMul: number;
  durationMul: number;
  damageMul: number;
}

export interface LearnableOrbitInput {
  id: string;
  count?: number;
}

export function learnableOrbitSpec(
  def: LearnableOrbitInput,
  awakened: boolean,
): LearnableOrbitSpec {
  return getOrBuildSpec(
    def,
    def as SkillModelDef,
    "orbit",
    awakened,
    (isAw, damageMul, dotMul) => {
      const base: LearnableOrbitSpec = {
        count: def.count ?? 3,
        radiusMul: 1,
        durationMul: 1,
        damageMul: 1,
      };
      if (!isAw) return { ...base, damageMul, dotMul: dotMul ?? 1 };
      let shape: LearnableOrbitSpec = {
        ...base,
        count: base.count + 2,
        radiusMul: 1.15,
        durationMul: 1.12,
      };
      if (def.id === "blade-dance") {
        shape = { ...base, count: 10, radiusMul: 1.18, durationMul: 1.15 };
      } else if (def.id === "sacred-halo") {
        shape = { ...base, count: 7, radiusMul: 1.1, durationMul: 1.15 };
      } else if (def.id === "hammer-toss") {
        shape = { ...base, count: 7, radiusMul: 1.15, durationMul: 1.12 };
      } else if (def.id === "seraph-orbit") {
        shape = { ...base, count: 8, radiusMul: 1.2, durationMul: 1.15 };
      }
      return { ...shape, damageMul, dotMul: dotMul ?? 1 };
    },
  );
}

/* ------------------------------------------------------------------ */
/* 统一等效 DPS 纯模型（供预算测试、精研曲线验证与离线数值标定）            */
/* ------------------------------------------------------------------ */

/** 参考怪群合计等效 DPS（skillModel 场景一致几何结算；Lv1/Lv2 严格 ×1.25，Lv3 覆盖扩展带来正增益） */
function computePartsForCrit(
  def: ModelSkillFields,
  spec: SkillModelShape,
  critMultiplier: number,
): CastParts {
  const opts = {
    comboPoints: COMBO_CONSUME_MODEL_POINTS,
    critMultiplier,
  };
  const group = computeCastParts(def, def.kind, spec, opts);
  const probes = singleTargetProbePoints(def, def.kind, spec);
  const pts = probes.map((p) =>
    computeSingleTargetPointParts(def, def.kind, spec, p, opts),
  );
  return {
    groupDirect: group.groupDirect,
    groupDot: group.groupDot,
    targets: group.targets,
    singleDirect: meanOf(pts.map((x) => x.direct)),
    singleDot: meanOf(pts.map((x) => x.dot)),
  };
}

export function estimateLearnableSkillDps(
  def: ModelSkillFields,
  masteryLv = 0,
  opts?: { critMultiplier?: number },
): number {
  const { spec, parts: baseParts } = getEstimateSpecAndParts(
    def,
    masteryLv >= MASTERY_MAX_LEVEL,
  );
  const parts =
    opts?.critMultiplier !== undefined && opts.critMultiplier !== 1
      ? computePartsForCrit(def, spec, opts.critMultiplier)
      : baseParts;
  const dotScale = kindUsesSpecDotMul(def.kind) ? (spec.dotMul ?? 1) : 1;
  const perCast =
    parts.groupDirect * (spec.damageMul ?? 1) + parts.groupDot * dotScale;
  return (perCast / skillModelCooldown(def)) * masteryDamageMul(masteryLv);
}

/** 孤立单目标等效 DPS：全射程/体型探针均值；Lv1/Lv2 严格 ×1.25，Lv3 在保护区间内正增长 */
export function estimateLearnableSingleTargetDps(
  def: ModelSkillFields,
  masteryLv = 0,
  opts?: { critMultiplier?: number },
): number {
  const { spec, parts: baseParts } = getEstimateSpecAndParts(
    def,
    masteryLv >= MASTERY_MAX_LEVEL,
  );
  const parts =
    opts?.critMultiplier !== undefined && opts.critMultiplier !== 1
      ? computePartsForCrit(def, spec, opts.critMultiplier)
      : baseParts;
  const dotScale = kindUsesSpecDotMul(def.kind) ? (spec.dotMul ?? 1) : 1;
  const perCast =
    parts.singleDirect * (spec.damageMul ?? 1) + parts.singleDot * dotScale;
  return (perCast / skillModelCooldown(def)) * masteryDamageMul(masteryLv);
}

/** 参考怪群单轮被技能效果覆盖的去重目标数（skillModel 真实几何判定） */
export function estimateLearnableTargets(
  def: ModelSkillFields,
  masteryLv = 0,
): number {
  return getEstimateSpecAndParts(def, masteryLv >= MASTERY_MAX_LEVEL).parts
    .targets;
}

/** 片伤/单伤参考预算目标（读取 groupDpsFactor 供离线标定引用；不直接乘入场景伤害） */
export function learnableSkillEqDpsTarget(def: ModelSkillFields): number {
  const factor =
    def.role === "aoe" && (def.groupDpsFactor ?? 0) > 0
      ? def.groupDpsFactor!
      : 1;
  return SKILL_EQ_DPS_TARGET * factor;
}

/**
 * 群伤预算兑现率：Lv0 场景一致模型群伤 DPS / groupDpsFactor 折算参考预算目标。
 * 供离线标定与平衡面板识别 groupDpsFactor 标称分档与真实几何兑现的偏差（>1 超标称，<1 低于标称）；
 * 纯推导只读，不反写场景伤害。
 */
export function learnableGroupBudgetRatio(def: ModelSkillFields): number {
  return estimateLearnableSkillDps(def, 0) / learnableSkillEqDpsTarget(def);
}

interface StartPowerResult {
  power: number;
  targets: number;
}

/** 初始技能每轮期望伤害模型：与 GameScene castCone / castStrike / castProjectile 分项公式一致 */
function startSkillPower(
  skill: SkillDef,
  classId: ClassId,
  awakened: boolean,
  scale: number,
): StartPowerResult {
  const s = awakened ? scale : 1;
  const range = skill.range;
  if (skill.kind === "cone") {
    const targets = Math.max(1, modelTargetsInSector(range, skill.halfAngle));
    const main =
      skill.damage *
      targets *
      standardCritExpected(skill.critBonus ?? 0, classId);
    let extra = 0;
    if (awakened && classId === "paladin") {
      const zoneTargets = Math.max(
        0.25,
        modelTargetsInRadius(AWAKEN_PALADIN_ZONE_RADIUS) * 0.5,
      );
      extra =
        skill.damage *
        AWAKEN_PALADIN_ZONE_DAMAGE_MUL *
        zoneTickCount(AWAKEN_PALADIN_ZONE_DURATION, 0.5) *
        zoneTargets;
    } else if (awakened) {
      const rRing = range * AWAKEN_CONE_RING_RADIUS_MUL;
      const netRingArea = Math.max(
        0.25,
        Math.PI * rRing * rRing - skill.halfAngle * range * range,
      );
      const ringTargets = netRingArea * REF_CROWD_DENSITY * 0.5;
      extra =
        skill.damage *
        AWAKEN_CONE_RING_DAMAGE_MUL *
        ringTargets *
        standardCritExpected(skill.critBonus ?? 0, classId);
    }
    return { power: (main + extra) * s, targets: targets + (awakened ? 1 : 0) };
  }
  if (skill.kind === "strike") {
    const critBonus =
      (skill.critBonus ?? 0) + (awakened ? AWAKEN_STRIKE_CRIT_BONUS : 0);
    const main = skill.damage * standardCritExpected(critBonus, classId);
    const extra = awakened
      ? skill.damage *
        AWAKEN_STRIKE_EXTRA_DAMAGE_MUL *
        standardCritExpected(critBonus, classId)
      : 0;
    return { power: (main + extra) * s, targets: awakened ? 1.6 : 1 };
  }

  // projectile 初始技能（法力职业不再有充能倍率，模型按纯冷却 DPS 计算）
  const mainAoe =
    skill.aoeRadius *
    (awakened && classId === "mage" ? AWAKEN_MAGE_MAIN_AOE_MUL : 1);
  const mainTargets =
    mainAoe > 0
      ? Math.max(1, Math.min(2.0, modelTargetsInRadius(mainAoe) * 0.6))
      : 1;
  const main =
    skill.damage *
    mainTargets *
    standardCritExpected(skill.critBonus ?? 0, classId);
  let extra = 0;
  if (awakened && classId === "mage") {
    const sideAoe = skill.aoeRadius * AWAKEN_MAGE_SIDE_AOE_MUL;
    const sideTargets = Math.max(
      1,
      Math.min(2.0, modelTargetsInRadius(sideAoe) * 0.6),
    );
    extra =
      AWAKEN_MAGE_SIDE_COUNT *
      skill.damage *
      AWAKEN_MAGE_SIDE_DAMAGE_MUL *
      sideTargets *
      standardCritExpected(skill.critBonus ?? 0, classId);
  } else if (awakened && classId === "hunter") {
    extra =
      2 *
      skill.damage *
      AWAKEN_HUNTER_SIDE_DAMAGE_MUL *
      standardCritExpected(skill.critBonus ?? 0, classId);
  } else if (awakened && classId === "shaman") {
    extra =
      skill.damage *
      AWAKEN_SHAMAN_CHAIN_DAMAGE_MUL *
      AWAKEN_SHAMAN_CHAIN_BOUNCES *
      AWAKEN_SHAMAN_CHAIN_EFFICIENCY *
      standardCritExpected(skill.critBonus ?? 0, classId);
  }
  // 牧师觉醒惩击把主弹爆炸半径改为 AWAKEN_PRIEST_AOE_RADIUS
  const priestTargets =
    awakened && classId === "priest"
      ? Math.max(
          1,
          Math.min(2.0, modelTargetsInRadius(AWAKEN_PRIEST_AOE_RADIUS) * 0.6),
        )
      : mainTargets;
  const mainAdj = main * (priestTargets / mainTargets);
  return { power: (mainAdj + extra) * s, targets: priestTargets };
}

/** 初始技能单目标结算的期望暴击倍率（与场景基础 Modifiers + 职业被动一致，不 import run 避免循环依赖） */
function startClassCritExpected(classId: ClassId, skillCritBonus = 0): number {
  const baseCrit = classCritChance(classId);
  const critDmg = BALANCE.run.baseCritDmgMul;
  const chance = Math.min(1, Math.max(0, baseCrit + skillCritBonus));
  return 1 + chance * (critDmg - 1);
}

/**
 * 初始技能对孤立单目标的每轮期望伤害（未乘觉醒缩放，线性可乘 scale），与场景 castCone/castStrike/castProjectile 公式对齐。
 * includeExtras=false 时只算主伤害（供觉醒缩放的保守下限推导，要求主伤害单刷绝不倒退）。
 */
export function startSkillSingleTargetExpected(
  skill: SkillDef,
  classId: ClassId,
  awakened: boolean,
  dist: number,
  targetRadius: number,
  includeExtras = true,
): number {
  const r = targetRadius;
  if (skill.kind === "cone") {
    if (dist > skill.range + r) return 0;
    const ce = startClassCritExpected(classId, skill.critBonus ?? 0);
    let total = skill.damage * ce;
    if (awakened && includeExtras) {
      if (classId === "paladin") {
        const ticks = zoneTickCount(AWAKEN_PALADIN_ZONE_DURATION, 0.5);
        total += skill.damage * AWAKEN_PALADIN_ZONE_DAMAGE_MUL * ticks * ce;
      } else if (dist <= skill.range * AWAKEN_CONE_RING_RADIUS_MUL + r) {
        total += skill.damage * AWAKEN_CONE_RING_DAMAGE_MUL * ce;
      }
    }
    return total;
  }
  if (skill.kind === "strike") {
    const cb =
      (skill.critBonus ?? 0) + (awakened ? AWAKEN_STRIKE_CRIT_BONUS : 0);
    return skill.damage * startClassCritExpected(classId, cb);
  }
  const ce = startClassCritExpected(classId, skill.critBonus ?? 0);
  const mainLife =
    classId === "mage"
      ? BALANCE.skillModel.startLifeMage
      : classId === "hunter"
        ? BALANCE.skillModel.startLifeHunter
        : classId === "shaman"
          ? BALANCE.skillModel.startLifeShaman
          : BALANCE.skillModel.startLifePriest;
  const mainTravel = 0.45 + skill.projSpeed * mainLife;
  let total = dist <= mainTravel + r + skill.projRadius ? skill.damage * ce : 0;
  if (awakened && includeExtras) {
    if (classId === "mage") {
      const sideTravel =
        0.45 +
        skill.projSpeed *
          BALANCE.mastery.awakenMageSideSpeedMul *
          BALANCE.skillModel.startMageSideLife;
      const hitOffset =
        dist * Math.sin(BALANCE.mastery.awakenMageSideSpreadRad);
      if (
        hitOffset <= r + Math.max(0.14, skill.projRadius * 0.8) &&
        dist <= sideTravel
      ) {
        total +=
          BALANCE.mastery.awakenMageSideCount *
          skill.damage *
          AWAKEN_MAGE_SIDE_DAMAGE_MUL *
          ce;
      }
    } else if (classId === "hunter") {
      const sideTravel =
        0.45 + skill.projSpeed * BALANCE.skillModel.startLifeHunter;
      const hitOffset = dist * Math.sin(AWAKEN_HUNTER_SIDE_SPREAD);
      if (hitOffset <= r + skill.projRadius && dist <= sideTravel) {
        total += 2 * skill.damage * AWAKEN_HUNTER_SIDE_DAMAGE_MUL * ce;
      }
    }
  }
  return total;
}

/** 初始技能觉醒伤害缩放：主伤害恒不缩放（恒为 1），觉醒附加形态为纯增量，保证各距离单伤 L3/L2 ≥ 1.25 */
export function startAwakenDamageScale(
  _skill: SkillDef,
  _classId: ClassId,
): number {
  return 1;
}

/** 初始技能在参考距离 (dist, radius) 的单目标模型 DPS（含精研与觉醒缩放、职业基础暴击） */
export function estimateStartSkillSingleTargetDpsAt(
  skill: SkillDef,
  classId: ClassId,
  masteryLv = 0,
  dist = 2,
  targetRadius = 0.34,
): number {
  const lv = Math.max(0, Math.min(MASTERY_MAX_LEVEL, masteryLv));
  const awakened = lv >= MASTERY_MAX_LEVEL;
  const scale = awakened ? startAwakenDamageScale(skill, classId) : 1;
  const expected =
    startSkillSingleTargetExpected(
      skill,
      classId,
      awakened,
      dist,
      targetRadius,
      true,
    ) * scale;
  return (expected / skill.cooldown) * masteryDamageMul(lv);
}

/** 初始技能在模型中的群伤等效 DPS（含精研倍率；Lv3 含主伤害保底与觉醒附加覆盖） */
export function estimateStartSkillDps(
  skill: SkillDef,
  classId: ClassId,
  masteryLv = 0,
): number {
  const lv = Math.max(0, Math.min(MASTERY_MAX_LEVEL, masteryLv));
  const p = startSkillPower(skill, classId, lv >= MASTERY_MAX_LEVEL, 1).power;
  return (p / skill.cooldown) * masteryDamageMul(lv);
}
