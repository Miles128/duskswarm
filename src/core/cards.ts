/**
 * 升级四选一卡池（纯逻辑）。
 */
import { BALANCE } from "./balance";
import cardsJson from "../data/cards.json";
import type { ClassId } from "./classes";
import type { RunState } from "./run";
import { heal, recalcMaxHp } from "./run";
import type { Rng } from "./rng";
import {
  getLearnableSkill,
  learnSkill,
  learnableSkillCandidates,
  skillCardId,
} from "./skills";
import {
  MASTERY_DPS_GROWTH,
  MASTERY_MAX_LEVEL,
  awakenDescForKind,
  masteryLevel,
  masterySkillCardId,
  masteryStartCardId,
} from "./mastery";

export type CardRarity = "common" | "rare" | "heal" | "skill";
/** 卡牌类别决定角标文案；rarity 只负责颜色与稀有度边框，两者不再混用 */
export type CardCategory =
  "attribute" | "skill" | "mastery" | "awaken" | "heal" | "mechanic" | "talent";

const CARD_CATEGORY_LABEL: Record<CardCategory, string> = {
  attribute: "属性",
  skill: "新技能",
  mastery: "精研",
  awaken: "觉醒",
  heal: "恢复",
  mechanic: "特效",
  talent: "天赋",
};

export function cardCategoryLabel(category: CardCategory): string {
  return CARD_CATEGORY_LABEL[category] ?? "属性";
}

export interface CardDef {
  id: string;
  name: string;
  desc: string;
  weight: number;
  maxStacks: number;
  rarity: CardRarity;
  category: CardCategory;
  /** 是否进入默认升级卡池；false 为保留的旧卡实现，不参与默认抽取 */
  inDefaultPool: boolean;
  /** 职业专属被动天赋卡所属职业；普通卡与通用卡省略 */
  classId?: ClassId;
  apply(run: RunState): void;
}

/** 整体升级卡牌每层等效 DPS 目标增幅（约 +8%） */
export const CARD_EQ_DPS_TARGET = BALANCE.cards.cardEqDpsTarget;
/** 血量升级卡牌每层最大生命增幅（+10%） */
export const CARD_HP_GROWTH = BALANCE.cards.cardHpGrowth;
/** 体质卡额外立即回复最大生命比例 */
export const CARD_VITALITY_HEAL_PCT = BALANCE.cards.cardVitalityHealPct;

/** 宝箱专属属性卡 id（不是圣遗物，不进升级四选一池，每张最多叠加 10 层） */
export const CHEST_CARD_IDS = [
  "chest-hp",
  "chest-speed",
  "chest-attack-speed",
  "chest-damage",
  "chest-regen",
  "chest-mana-orb",
] as const;
export type ChestCardId = (typeof CHEST_CARD_IDS)[number];
export const CHEST_CARD_MAX_STACKS = BALANCE.cards.chestCardMaxStacks;

interface RawCardData {
  id: string;
  name: string;
  desc: string;
  weight: number;
  maxStacks: number;
  rarity: CardRarity;
  category: CardCategory;
  inDefaultPool: boolean;
  classId?: ClassId;
  params: Record<string, number>;
}

const CARD_RARITIES: readonly CardRarity[] = [
  "common",
  "rare",
  "heal",
  "skill",
];
const CARD_CATEGORIES: readonly CardCategory[] = [
  "attribute",
  "skill",
  "mastery",
  "awaken",
  "heal",
  "mechanic",
  "talent",
];
const TALENT_CLASS_IDS: readonly ClassId[] = [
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
const KNOWN_CARD_IDS: ReadonlySet<string> = new Set([
  "blade",
  "haste",
  "focus",
  "precise",
  "vitality",
  "heal",
  "chest-hp",
  "chest-speed",
  "chest-attack-speed",
  "chest-damage",
  "chest-regen",
  "chest-mana-orb",
  "lethal",
  "expanse",
  "swift",
  "magnet",
  "scholar",
  "wind",
  "regen",
  "corpse-blast",
  "ricochet",
  "chain-lightning",
  "ember-essence",
  "talent-warrior-flurry",
  "talent-warrior-titans-grip",
  "talent-warrior-blood-craze",
  "talent-warrior-second-wind",
  "talent-mage-ignite",
  "talent-mage-shatter",
  "talent-mage-clearcasting",
  "talent-mage-hot-streak",
  "talent-hunter-piercing-shots",
  "talent-hunter-lone-wolf",
  "talent-hunter-lock-and-load",
  "talent-hunter-sniper-training",
  "talent-rogue-seal-fate",
  "talent-rogue-lethality",
  "talent-rogue-deadly-poison",
  "talent-rogue-nightstalker",
  "talent-priest-surge-of-light",
  "talent-priest-vampiric-embrace",
  "talent-priest-spirit-tap",
  "talent-priest-spirit-of-redemption",
  "talent-paladin-seal-of-command",
  "talent-paladin-vengeance",
  "talent-paladin-ardent-defender",
  "talent-paladin-reckoning",
  "talent-demon-hunter-fel-carapace",
  "talent-demon-hunter-soul-harvest",
  "talent-demon-hunter-evasive-leap",
  "talent-demon-hunter-relentless-hunt",
  "talent-shaman-earth-ward",
  "talent-shaman-storm-renewal",
  "talent-shaman-conduction",
  "talent-shaman-earth-resonance",
  "talent-monk-drunk-guard",
  "talent-monk-breath",
  "talent-monk-iron-step",
  "talent-monk-flowing-dodge",
]);

const REQUIRED_CARD_PARAMS: Record<string, readonly string[]> = {
  blade: ["bonus"],
  haste: ["bonus"],
  focus: ["bonus"],
  precise: ["critChance", "critDmgMul"],
  vitality: ["maxHpGrowth", "healPct"],
  heal: ["healPct"],
  "chest-hp": ["maxHpAdd"],
  "chest-speed": ["speedBonus"],
  "chest-attack-speed": ["speedBonus"],
  "chest-damage": ["damageMul"],
  "chest-regen": ["regen"],
  "chest-mana-orb": ["manaPerSec", "ragePerSec", "energyPerSec"],
  lethal: ["critDmgAdd"],
  expanse: ["areaAdd"],
  swift: ["speedAdd"],
  magnet: ["pickupAdd"],
  scholar: ["xpAdd"],
  wind: ["cooldownMul"],
  regen: ["regen"],
  "corpse-blast": ["cap", "add"],
  ricochet: ["bounces"],
  "chain-lightning": ["cap", "add"],
  "ember-essence": ["damageMul"],
  "talent-warrior-flurry": ["perStack", "maxStacks", "duration"],
  "talent-warrior-titans-grip": ["radius", "maxTargets", "damagePct"],
  "talent-warrior-blood-craze": ["healPctPerSec", "duration"],
  "talent-warrior-second-wind": [
    "threshold",
    "healPct",
    "duration",
    "cooldown",
    "slowRadius",
    "slowPct",
    "slowDuration",
  ],
  "talent-mage-ignite": ["pct", "duration"],
  "talent-mage-shatter": [
    "radius",
    "damagePct",
    "slowPct",
    "slowDuration",
    "cooldown",
  ],
  "talent-mage-clearcasting": ["chance", "cooldownCut", "duration"],
  "talent-mage-hot-streak": ["stacks", "radius", "explosionPct"],
  "talent-hunter-piercing-shots": ["pct", "duration"],
  "talent-hunter-lone-wolf": ["splitCount", "damagePct"],
  "talent-hunter-lock-and-load": ["interval", "killRefreshChance"],
  "talent-hunter-sniper-training": ["requiredTime", "pierce"],
  "talent-rogue-seal-fate": ["comboBonus"],
  "talent-rogue-lethality": ["threshold", "damagePct"],
  "talent-rogue-deadly-poison": ["pct", "duration"],
  "talent-rogue-nightstalker": [
    "comboBonus",
    "splashRadius",
    "splashDamagePct",
  ],
  "talent-priest-surge-of-light": ["chance", "healPct", "mana"],
  "talent-priest-vampiric-embrace": ["lifestealPct"],
  "talent-priest-spirit-tap": [
    "duration",
    "manaPerSec",
    "bounceTargets",
    "bounceDamagePct",
    "bounceRange",
  ],
  "talent-priest-spirit-of-redemption": ["healPct", "invuln"],
  "talent-paladin-seal-of-command": ["chance", "radius", "damagePct"],
  "talent-paladin-vengeance": ["maxStacks", "radius", "damagePct"],
  "talent-paladin-ardent-defender": [
    "threshold",
    "lowHpDr",
    "saveHealPct",
    "cooldown",
  ],
  "talent-paladin-reckoning": ["chance", "damageBonus"],
  "talent-demon-hunter-fel-carapace": ["transformExtraDr", "transformHealPct"],
  "talent-demon-hunter-soul-harvest": ["killHealPct"],
  "talent-demon-hunter-evasive-leap": ["dashShieldPct", "shieldDuration"],
  "talent-demon-hunter-relentless-hunt": ["killUltCdCut"],
  "talent-shaman-earth-ward": ["earthExtraDr", "earthHealBonusPct"],
  "talent-shaman-storm-renewal": ["finisherHealPct"],
  "talent-shaman-conduction": ["pct", "duration"],
  "talent-shaman-earth-resonance": ["earthDamageBonus"],
  "talent-monk-drunk-guard": ["shieldDr"],
  "talent-monk-breath": ["healPctPerCombo"],
  "talent-monk-iron-step": ["dashGuardDur", "dashGuardDr"],
  "talent-monk-flowing-dodge": ["perfectDodgeHealPct", "perfectDodgeResource"],
};

/** 卡池抽干后的无限兜底卡 id（不进常规 eligibleCards，仅抽空时出现） */
export const OVERFLOW_CARD_ID = "ember-essence";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseCardsJson(raw: unknown): RawCardData[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error("cards.json 必须是非空数组");
  }
  const seen = new Set<string>();
  const out: RawCardData[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.id !== "string") {
      throw new Error("卡牌定义必须是带 id 的对象");
    }
    const id = item.id;
    if (!KNOWN_CARD_IDS.has(id) || seen.has(id)) {
      throw new Error(`未知或重复的静态卡牌 id：${id}`);
    }
    seen.add(id);
    const { name, desc, weight, maxStacks, rarity, category, inDefaultPool } =
      item;
    if (
      typeof name !== "string" ||
      !name ||
      typeof desc !== "string" ||
      !desc ||
      typeof weight !== "number" ||
      !Number.isFinite(weight) ||
      weight <= 0 ||
      typeof maxStacks !== "number" ||
      !Number.isInteger(maxStacks) ||
      maxStacks <= 0 ||
      typeof rarity !== "string" ||
      !CARD_RARITIES.includes(rarity as CardRarity) ||
      typeof category !== "string" ||
      !CARD_CATEGORIES.includes(category as CardCategory) ||
      typeof inDefaultPool !== "boolean"
    ) {
      throw new Error(`卡牌 ${id} 基础字段非法`);
    }
    let classId: ClassId | undefined;
    if (item.classId !== undefined) {
      if (
        typeof item.classId !== "string" ||
        !TALENT_CLASS_IDS.includes(item.classId as ClassId)
      ) {
        throw new Error(`卡牌 ${id} 职业受限字段非法`);
      }
      classId = item.classId as ClassId;
    }
    if (category === "talent" && !classId) {
      throw new Error(`天赋卡 ${id} 必须指定 classId`);
    }
    if (category !== "talent" && classId) {
      throw new Error(`非天赋卡 ${id} 不应指定 classId`);
    }
    const rawParams = item.params;
    if (!isRecord(rawParams)) {
      throw new Error(`卡牌 ${id} 缺少 params 数值表`);
    }
    const params: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawParams)) {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        throw new Error(`卡牌 ${id} 参数 ${k} 非法`);
      }
      params[k] = v;
    }
    for (const key of REQUIRED_CARD_PARAMS[id] ?? []) {
      if (!(key in params)) {
        throw new Error(`卡牌 ${id} 缺少必填参数 ${key}`);
      }
    }
    out.push({
      id,
      name,
      desc,
      weight,
      maxStacks,
      rarity: rarity as CardRarity,
      category: category as CardCategory,
      inDefaultPool,
      ...(classId ? { classId } : {}),
      params,
    });
  }
  return out;
}

function applyCardEffect(
  run: RunState,
  id: string,
  p: Record<string, number>,
): void {
  switch (id) {
    case "blade":
      run.modifiers.damageMul *= 1 + p.bonus!;
      break;
    case "haste":
      run.modifiers.attackSpeedMul *= 1 + p.bonus!;
      run.modifiers.cooldownMul /= 1 + p.bonus!;
      break;
    case "focus":
      run.modifiers.damageMul *= 1 + p.bonus!;
      run.modifiers.attackSpeedMul *= 1 + p.bonus!;
      run.modifiers.cooldownMul /= 1 + p.bonus!;
      break;
    case "precise":
      run.modifiers.critChance += p.critChance!;
      run.modifiers.critDmgMul += p.critDmgMul!;
      break;
    case "vitality":
      run.modifiers.maxHpMul *= 1 + p.maxHpGrowth!;
      recalcMaxHp(run);
      heal(run, run.maxHp * p.healPct!);
      break;
    case "heal":
      heal(run, run.maxHp * p.healPct!);
      break;
    case "chest-hp":
      run.modifiers.maxHpMul += p.maxHpAdd!;
      recalcMaxHp(run);
      break;
    case "chest-speed":
      run.modifiers.moveSpeedMul *= 1 + p.speedBonus!;
      break;
    case "chest-attack-speed":
      run.modifiers.attackSpeedMul *= 1 + p.speedBonus!;
      break;
    case "chest-damage":
    case "ember-essence":
      run.modifiers.damageMul *= p.damageMul!;
      break;
    case "chest-regen":
    case "regen":
      run.modifiers.regen += p.regen!;
      break;
    case "chest-mana-orb":
      run.modifiers.manaRegenAdd += p.manaPerSec!;
      run.modifiers.rageRegenAdd += p.ragePerSec!;
      run.modifiers.energyRegenAdd += p.energyPerSec!;
      break;
    case "lethal":
      run.modifiers.critDmgMul += p.critDmgAdd!;
      break;
    case "expanse":
      run.modifiers.areaMul += p.areaAdd!;
      break;
    case "swift":
      run.modifiers.moveSpeedMul += p.speedAdd!;
      break;
    case "magnet":
      run.modifiers.pickupMul += p.pickupAdd!;
      break;
    case "scholar":
      run.modifiers.xpMul += p.xpAdd!;
      break;
    case "wind":
      run.modifiers.cooldownMul *= p.cooldownMul!;
      break;
    case "corpse-blast":
      run.modifiers.corpseExplosionChance = Math.min(
        p.cap!,
        run.modifiers.corpseExplosionChance + p.add!,
      );
      break;
    case "ricochet":
      run.modifiers.bounceCount += p.bounces!;
      break;
    case "chain-lightning":
      run.modifiers.chainLightningChance = Math.min(
        p.cap!,
        run.modifiers.chainLightningChance + p.add!,
      );
      break;
    case "talent-warrior-flurry":
      run.modifiers.flurryPerStack = p.perStack!;
      run.modifiers.flurryMaxStacks = p.maxStacks!;
      run.modifiers.flurryDuration = p.duration!;
      break;
    case "talent-warrior-titans-grip":
      run.modifiers.titanGripRadius = p.radius!;
      run.modifiers.titanGripMaxTargets = p.maxTargets!;
      run.modifiers.titanGripDamagePct = p.damagePct!;
      break;
    case "talent-warrior-blood-craze":
      run.modifiers.bloodCrazeHealPctPerSec = p.healPctPerSec!;
      run.modifiers.bloodCrazeDuration = p.duration!;
      break;
    case "talent-warrior-second-wind":
      run.modifiers.secondWindThreshold = p.threshold!;
      run.modifiers.secondWindHealPct = p.healPct!;
      run.modifiers.secondWindDuration = p.duration!;
      run.modifiers.secondWindCooldown = p.cooldown!;
      run.modifiers.secondWindSlowRadius = p.slowRadius!;
      run.modifiers.secondWindSlowPct = p.slowPct!;
      run.modifiers.secondWindSlowDuration = p.slowDuration!;
      break;
    case "talent-mage-ignite":
      run.modifiers.critDotPct = p.pct!;
      run.modifiers.critDotDur = p.duration!;
      break;
    case "talent-mage-shatter":
      run.modifiers.shatterRadius = p.radius!;
      run.modifiers.shatterDamagePct = p.damagePct!;
      run.modifiers.shatterSlowPct = p.slowPct!;
      run.modifiers.shatterSlowDuration = p.slowDuration!;
      run.modifiers.shatterCooldown = p.cooldown!;
      break;
    case "talent-mage-clearcasting":
      run.modifiers.clearcastingChance = p.chance!;
      run.modifiers.clearcastingCooldownCut = p.cooldownCut!;
      run.modifiers.clearcastingDuration = p.duration!;
      break;
    case "talent-mage-hot-streak":
      run.modifiers.hotStreakThreshold = p.stacks!;
      run.modifiers.hotStreakExplosionRadius = p.radius!;
      run.modifiers.hotStreakExplosionPct = p.explosionPct!;
      break;
    case "talent-hunter-piercing-shots":
      run.modifiers.critDotPct = p.pct!;
      run.modifiers.critDotDur = p.duration!;
      break;
    case "talent-hunter-lone-wolf":
      run.modifiers.loneWolfSplitCount = p.splitCount!;
      run.modifiers.loneWolfSplitDamagePct = p.damagePct!;
      break;
    case "talent-hunter-lock-and-load":
      run.modifiers.lockAndLoadInterval = p.interval!;
      run.modifiers.lockAndLoadKillRefreshChance = p.killRefreshChance!;
      run.lockAndLoadTimer = 0;
      break;
    case "talent-hunter-sniper-training":
      run.modifiers.sniperRequiredTime = p.requiredTime!;
      run.modifiers.sniperPierce = p.pierce!;
      break;
    case "talent-rogue-seal-fate":
      run.modifiers.sealFateComboBonus += p.comboBonus!;
      break;
    case "talent-rogue-lethality":
      run.modifiers.lethalityThreshold = p.threshold!;
      run.modifiers.lethalityDamagePct = p.damagePct!;
      break;
    case "talent-rogue-deadly-poison":
      run.modifiers.startPoisonPct = p.pct!;
      run.modifiers.startPoisonDur = p.duration!;
      break;
    case "talent-rogue-nightstalker":
      run.modifiers.nightstalkerComboBonus = p.comboBonus!;
      run.modifiers.nightstalkerSplashRadius = p.splashRadius!;
      run.modifiers.nightstalkerSplashPct = p.splashDamagePct!;
      break;
    case "talent-priest-surge-of-light":
      run.modifiers.surgeOfLightChance = p.chance!;
      run.modifiers.surgeOfLightHealPct = p.healPct!;
      run.modifiers.surgeOfLightMana = p.mana!;
      break;
    case "talent-priest-vampiric-embrace":
      run.modifiers.lifestealPct += p.lifestealPct!;
      break;
    case "talent-priest-spirit-tap":
      run.modifiers.spiritTapDuration = p.duration!;
      run.modifiers.spiritTapManaPerSec = p.manaPerSec!;
      run.modifiers.spiritTapBounceTargets = p.bounceTargets!;
      run.modifiers.spiritTapBounceDamagePct = p.bounceDamagePct!;
      run.modifiers.spiritTapBounceRange = p.bounceRange!;
      break;
    case "talent-priest-spirit-of-redemption":
      run.modifiers.spiritOfRedemptionHealPct = p.healPct!;
      run.modifiers.spiritOfRedemptionInvuln = p.invuln!;
      break;
    case "talent-paladin-seal-of-command":
      run.modifiers.sealOfCommandChance = p.chance!;
      run.modifiers.sealOfCommandRadius = p.radius!;
      run.modifiers.sealOfCommandDamagePct = p.damagePct!;
      break;
    case "talent-paladin-vengeance":
      run.modifiers.vengeanceMaxStacks = p.maxStacks!;
      run.modifiers.vengeanceShockRadius = p.radius!;
      run.modifiers.vengeanceShockDamagePct = p.damagePct!;
      break;
    case "talent-paladin-ardent-defender":
      run.modifiers.ardentDefenderThreshold = p.threshold!;
      run.modifiers.ardentDefenderLowHpDr = p.lowHpDr!;
      run.modifiers.ardentDefenderSaveHealPct = p.saveHealPct!;
      run.modifiers.ardentDefenderCooldown = p.cooldown!;
      break;
    case "talent-paladin-reckoning":
      run.modifiers.reckoningChance = p.chance!;
      run.modifiers.reckoningDamageMul = 1 + p.damageBonus!;
      break;
    case "talent-demon-hunter-fel-carapace":
      run.modifiers.dhTransformExtraDr = p.transformExtraDr!;
      run.modifiers.dhTransformHealPct = p.transformHealPct!;
      break;
    case "talent-demon-hunter-soul-harvest":
      run.modifiers.dhKillHealPct = p.killHealPct!;
      break;
    case "talent-demon-hunter-evasive-leap":
      run.modifiers.dhDashShieldPct = p.dashShieldPct!;
      run.modifiers.dhDashShieldDur = p.shieldDuration!;
      break;
    case "talent-demon-hunter-relentless-hunt":
      run.modifiers.dhKillUltCdCut = p.killUltCdCut!;
      break;
    case "talent-shaman-earth-ward":
      run.modifiers.shamanEarthExtraDr = p.earthExtraDr!;
      run.modifiers.shamanEarthHealBonusPct = p.earthHealBonusPct!;
      break;
    case "talent-shaman-storm-renewal":
      run.modifiers.shamanFinisherHealPct = p.finisherHealPct!;
      break;
    case "talent-shaman-conduction":
      run.modifiers.critDotPct = p.pct!;
      run.modifiers.critDotDur = p.duration!;
      break;
    case "talent-shaman-earth-resonance":
      run.modifiers.shamanEarthDamageBonus = p.earthDamageBonus!;
      break;
    case "talent-monk-drunk-guard":
      run.modifiers.monkShieldDr = p.shieldDr!;
      break;
    case "talent-monk-breath":
      run.modifiers.monkComboHealPct = p.healPctPerCombo!;
      break;
    case "talent-monk-iron-step":
      run.modifiers.dashGuardDuration = p.dashGuardDur!;
      run.modifiers.dashGuardDr = p.dashGuardDr!;
      break;
    case "talent-monk-flowing-dodge":
      run.modifiers.perfectDodgeExtraHealPct = p.perfectDodgeHealPct!;
      run.modifiers.perfectDodgeExtraResource = p.perfectDodgeResource!;
      break;
    default:
      throw new Error(`卡牌缺少效果实现：${id}`);
  }
}

const CARD_DATA = parseCardsJson(cardsJson);

export const CARDS: readonly CardDef[] = CARD_DATA.map((c) => ({
  id: c.id,
  name: c.name,
  desc: c.desc,
  weight: c.weight,
  maxStacks: c.maxStacks,
  rarity: c.rarity,
  category: c.category,
  inDefaultPool: c.inDefaultPool,
  ...(c.classId ? { classId: c.classId } : {}),
  apply: (run) => applyCardEffect(run, c.id, c.params),
}));

for (const c of CARDS) {
  if (c.id.startsWith("chest-") && c.maxStacks !== CHEST_CARD_MAX_STACKS) {
    throw new Error(`宝箱属性卡 ${c.id} 层数上限应为 ${CHEST_CARD_MAX_STACKS}`);
  }
}

const BY_ID = new Map<string, CardDef>(CARDS.map((c) => [c.id, c]));

/** 按 id 查找静态卡牌定义（含宝箱属性卡与旧版保留卡）；动态技能/精研卡不在其中 */
export function getCardDef(id: string): CardDef | null {
  return BY_ID.get(id) ?? null;
}

/** 是否为宝箱专属属性卡 id */
export function isChestCardId(id: string): id is ChestCardId {
  return (CHEST_CARD_IDS as readonly string[]).includes(id);
}

/** 可继续叠加的宝箱属性卡（未满 10 层） */
export function chestCardCandidates(run: RunState): CardDef[] {
  const out: CardDef[] = [];
  for (const id of CHEST_CARD_IDS) {
    const def = BY_ID.get(id);
    if (!def) continue;
    if ((run.cardStacks[id] ?? 0) < def.maxStacks) out.push(def);
  }
  return out;
}

/** 升级时解锁新技能的等级节点（达到这些等级的那次升级四选一只出未学本职业新技能卡） */
export const SKILL_UNLOCK_LEVELS: readonly number[] =
  BALANCE.cards.skillUnlockLevels;

export function isSkillUnlockLevel(level: number): boolean {
  return SKILL_UNLOCK_LEVELS.includes(level);
}

/** 当前可学习的新技能卡（默认候选全部为本职业专属：单伤权重 18 / 片伤权重 12；学会或槽满后移出） */
export function skillCardsFor(run: RunState): CardDef[] {
  return learnableSkillCandidates(run).map((s) => ({
    id: skillCardId(s.id),
    name: s.name,
    desc: s.desc,
    weight:
      s.role === "burst"
        ? BALANCE.cards.skillBurstWeight
        : BALANCE.cards.skillAoeWeight,
    maxStacks: 1,
    rarity: "skill" as const,
    category: "skill",
    inDefaultPool: true,
    apply: (r: RunState) => learnSkill(r, s.id),
  }));
}

function masteryDesc(nextLevel: number, awakenText: string): string {
  const pctDmg = Math.round((MASTERY_DPS_GROWTH - 1) * 100);
  if (nextLevel >= MASTERY_MAX_LEVEL) {
    return `基础伤害成长 +${pctDmg}%，觉醒新形态并重新平衡单轮伤害：${awakenText}`;
  }
  return `该技能伤害与效果 +${pctDmg}%（精研 ${nextLevel}/${MASTERY_MAX_LEVEL}）`;
}

/**
 * 技能精研 / 觉醒卡：
 * - 初始技能始终有一张（最多 3 层）
 * - 每个已学习的可学习技能各有一张（最多 3 层）
 */
export function masteryCardsFor(run: RunState): CardDef[] {
  const cards: CardDef[] = [];
  const def = run.classDef;

  const startId = masteryStartCardId(def.id);
  const startLvl = masteryLevel(run, startId);
  if (startLvl < MASTERY_MAX_LEVEL) {
    const next = startLvl + 1;
    const awakened = next >= MASTERY_MAX_LEVEL;
    cards.push({
      id: startId,
      name: awakened
        ? `觉醒·${def.startSkill.name}`
        : `${def.startSkill.name}·精研`,
      desc: masteryDesc(
        next,
        `${def.startAwaken.name} — ${def.startAwaken.desc}`,
      ),
      weight: BALANCE.cards.masteryStartWeight,
      maxStacks: MASTERY_MAX_LEVEL,
      rarity: awakened ? "rare" : "skill",
      category: awakened ? "awaken" : "mastery",
      inDefaultPool: true,
      apply: () => {},
    });
  }

  for (const skillId of run.learnedSkills) {
    const skill = getLearnableSkill(skillId);
    if (!skill) continue;
    const cardId = masterySkillCardId(skillId);
    const lvl = masteryLevel(run, cardId);
    if (lvl >= MASTERY_MAX_LEVEL) continue;
    const next = lvl + 1;
    const awakened = next >= MASTERY_MAX_LEVEL;
    cards.push({
      id: cardId,
      name: awakened
        ? `觉醒·${skill.awaken?.name ?? skill.name}`
        : `${skill.name}·精研`,
      desc: masteryDesc(
        next,
        skill.awaken
          ? `${skill.awaken.name} — ${skill.awaken.desc}`
          : awakenDescForKind(skill.kind),
      ),
      weight: BALANCE.cards.masterySkillWeight,
      maxStacks: MASTERY_MAX_LEVEL,
      rarity: awakened ? "rare" : "skill",
      category: awakened ? "awaken" : "mastery",
      inDefaultPool: true,
      apply: () => {},
    });
  }
  return cards;
}

export function eligibleCards(run: RunState): CardDef[] {
  const cards = [
    ...CARDS.filter(
      (c) =>
        c.inDefaultPool &&
        (!c.classId || c.classId === run.classDef.id) &&
        (run.cardStacks[c.id] ?? 0) < c.maxStacks &&
        (c.id !== "heal" ||
          run.hp < run.maxHp * BALANCE.cards.healEligibleHpThreshold),
    ),
    ...skillCardsFor(run),
    ...masteryCardsFor(run),
  ];
  if (cards.length > 0) return cards;
  // 满血且所有常规卡满层时兜底返回余烬精华，避免升级四选一抽空无卡可点
  const fallback = BY_ID.get(OVERFLOW_CARD_ID);
  return fallback ? [fallback] : [];
}

function drawWeightedIndex(pool: readonly CardDef[], rng: Rng): number {
  let total = 0;
  for (const c of pool) total += c.weight;
  let r = rng.next() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= (pool[i] as CardDef).weight;
    if (r < 0) return i;
  }
  return pool.length - 1;
}

/**
 * 按权重不放回抽取 count 张卡：
 * - 技能解锁等级（默认 Lv.2/4/6/8/10/12）只出未学本职业新技能卡，保证每档必得一个新技能；
 * - 其他等级不出新技能卡，只抽属性 / 精研 / 机制 / 恢复卡（卡池抽干时由余烬精华兜底）。
 * `level` 为本次升级对应的角色等级（连续升多级时由调用方传入各自等级）。
 */
export function rollCards(
  run: RunState,
  rng: Rng,
  count = 4,
  level = run.level,
): CardDef[] {
  const picked: CardDef[] = [];
  if (count > 0 && isSkillUnlockLevel(level)) {
    const skillPool = skillCardsFor(run);
    while (picked.length < count && skillPool.length > 0) {
      const idx = drawWeightedIndex(skillPool, rng);
      picked.push(skillPool[idx] as CardDef);
      skillPool.splice(idx, 1);
    }
    if (picked.length > 0) return picked;
  }
  const all = eligibleCards(run);
  const nonSkill = all.filter((c) => c.category !== "skill");
  const pool = nonSkill.length > 0 ? nonSkill : all;
  while (picked.length < count && pool.length > 0) {
    const idx = drawWeightedIndex(pool, rng);
    picked.push(pool[idx] as CardDef);
    pool.splice(idx, 1);
  }
  return picked;
}

/** 选取一张卡并应用；非法 / 已满层时抛错 */
export function pickCard(run: RunState, cardId: string): CardDef {
  const def =
    BY_ID.get(cardId) ??
    skillCardsFor(run).find((c) => c.id === cardId) ??
    masteryCardsFor(run).find((c) => c.id === cardId);
  if (!def) throw new Error(`未知卡牌：${cardId}`);
  const stacks = run.cardStacks[cardId] ?? 0;
  if (stacks >= def.maxStacks) throw new Error(`卡牌已达上限：${cardId}`);
  def.apply(run);
  run.cardStacks[cardId] = stacks + 1;
  if (!isChestCardId(cardId)) run.cardPicks += 1;
  return def;
}

/** 选取宝箱属性卡：只累加该卡层数，不占用升级选卡次数 */
export function pickChestCard(run: RunState, cardId: string): CardDef {
  if (!isChestCardId(cardId)) throw new Error(`不是宝箱属性卡：${cardId}`);
  const def = BY_ID.get(cardId);
  if (!def) throw new Error(`未知宝箱属性卡：${cardId}`);
  const stacks = run.cardStacks[cardId] ?? 0;
  if (stacks >= def.maxStacks) throw new Error(`卡牌已达上限：${cardId}`);
  def.apply(run);
  run.cardStacks[cardId] = stacks + 1;
  return def;
}
