/**
 * 局内圣遗物、金/银宝箱奖励与圣遗物三选一（纯逻辑）。
 * 圣遗物独立持有与升星，不写入静态卡池 CARDS，不污染技能卡池标尺。
 */
import { BALANCE } from "./balance";
import type { Rng } from "./rng";
import type { RunState } from "./run";

export type RelicId =
  | "storm-ring"
  | "crimson-necklace"
  | "shadow-cloak"
  | "prism-shard"
  | "alchemist-chalice"
  | "greed-heart"
  | "magnet-core"
  | "immortal-sigil"
  | "hunter-hourglass"
  | "blood-gem";

export interface RelicDef {
  id: RelicId;
  name: string;
  desc: string;
  desc2: string;
  rare: boolean;
  weight: number;
  iconKey: string;
  /** 是否进入宝箱圣遗物池；false 为旧版保留，不参与抽取 */
  inPool: boolean;
}

export interface RelicRunState {
  stars: Record<string, number>;
  crimsonStacks: number;
  stormCounter: number;
  chaliceTimer: number;
  greedProgress: number;
  immortalUsed: number;
  hourglassHits: number;
}

export const RELIC_IDS: readonly RelicId[] = [
  "storm-ring",
  "crimson-necklace",
  "shadow-cloak",
  "prism-shard",
  "alchemist-chalice",
  "greed-heart",
  "magnet-core",
  "immortal-sigil",
  "hunter-hourglass",
  "blood-gem",
];

export const RELIC_DEFS: Readonly<Record<RelicId, RelicDef>> = {
  "storm-ring": {
    id: "storm-ring",
    name: "雷暴指环",
    desc: "每第 5 次主动职业技能施放后，在落雷目标处追加一道圣雷",
    desc2: "升星 ★2：落雷伤害大幅提升（×1.6）",
    rare: false,
    weight: 10,
    iconKey: "storm-orb",
    inPool: true,
  },
  "crimson-necklace": {
    id: "crimson-necklace",
    name: "猩红项链",
    desc: "每击杀 1 只怪全伤 +0.06%（上限 +36%），受击时损失 1/3 层数",
    desc2: "升星 ★2：每层 +0.09%，上限提升至 +54%",
    rare: false,
    weight: 10,
    iconKey: "lethal",
    inPool: true,
  },
  "shadow-cloak": {
    id: "shadow-cloak",
    name: "残影斗篷",
    desc: "冲刺结束时留下持续 3 秒的减速伤害尾迹区域",
    desc2: "升星 ★2：尾迹更大、持续 4 秒且减速更强",
    rare: false,
    weight: 10,
    iconKey: "shadowstep",
    inPool: true,
  },
  "prism-shard": {
    id: "prism-shard",
    name: "棱镜碎片",
    desc: "投射物类职业技能额外 +1 弹道，单发伤害 ×0.88",
    desc2: "升星 ★2：额外 +2 弹道，单发伤害 ×0.86",
    rare: true,
    weight: 6,
    iconKey: "volley",
    inPool: false,
  },
  "alchemist-chalice": {
    id: "alchemist-chalice",
    name: "炼金圣杯",
    desc: "每 45 秒在脚下凝结 1 颗治疗宝珠（首颗 25 秒）",
    desc2: "升星 ★2：凝结间隔缩短为 25 秒",
    rare: false,
    weight: 10,
    iconKey: "heal",
    inPool: true,
  },
  "greed-heart": {
    id: "greed-heart",
    name: "贪婪魔像心",
    desc: "拾取半径 ×1.5；每拾取累计 30 金币使下一次攻击必定暴击",
    desc2: "升星 ★2：拾取半径 ×2.0，每 20 金币即可触发必暴",
    rare: true,
    weight: 6,
    iconKey: "magnet",
    inPool: true,
  },
  "magnet-core": {
    id: "magnet-core",
    name: "磁暴核心",
    desc: "拾取磁吸宝珠时引爆全屏磁暴，重伤周围敌人（Boss 只受固定部分）",
    desc2: "升星 ★2：磁暴伤害大幅提升（×1.6）",
    rare: false,
    weight: 10,
    iconKey: "chain-lightning",
    inPool: true,
  },
  "immortal-sigil": {
    id: "immortal-sigil",
    name: "不朽徽记",
    desc: "每局 1 次：受到致命伤害时有 50% 概率免死，回复 15% 生命并获得 2.5 秒无敌",
    desc2: "升星 ★2：每局可触发 2 次（每次仍为 50% 概率）",
    rare: false,
    weight: 10,
    iconKey: "shield",
    inPool: true,
  },
  "hunter-hourglass": {
    id: "hunter-hourglass",
    name: "追猎沙漏",
    desc: "每第 3 次冲刺命中敌人时，随机使一个冷却中的已学技能剩余冷却 -2 秒",
    desc2: "升星 ★2：剩余冷却改为 -4 秒",
    rare: false,
    weight: 10,
    iconKey: "haste",
    inPool: true,
  },
  "blood-gem": {
    id: "blood-gem",
    name: "嗜血宝石",
    desc: "每次暴击回复自身 0.5% 最大生命",
    desc2: "升星 ★2：每次暴击回复自身 1% 最大生命",
    rare: true,
    weight: 6,
    iconKey: "lethal",
    inPool: true,
  },
};

export const MAX_RELIC_TYPES = BALANCE.relics.maxRelicTypes;
export const RELIC_MAX_STARS = BALANCE.relics.relicMaxStars;
export const RELIC_CHOICES_COUNT = BALANCE.relics.relicChoicesCount;

export const CHALICE_FIRST_DELAY = BALANCE.relics.chaliceFirstDelay;
export const CHALICE_INTERVAL = BALANCE.relics.chaliceInterval;
export const CHALICE_INTERVAL_STAR2 = BALANCE.relics.chaliceIntervalStar2;

export const CRIMSON_STACK_CAP = BALANCE.relics.crimsonStackCap;
export const CRIMSON_PER_STACK = BALANCE.relics.crimsonPerStack;
export const CRIMSON_PER_STACK_STAR2 = BALANCE.relics.crimsonPerStackStar2;

export const GREED_COINS_PER_CRIT = BALANCE.relics.greedCoinsPerCrit;
export const GREED_COINS_PER_CRIT_STAR2 = BALANCE.relics.greedCoinsPerCritStar2;

export const IMMORTAL_INVULN_DURATION = BALANCE.relics.immortalInvulnDuration;
export const IMMORTAL_HEAL_PCT = BALANCE.relics.immortalHealPct;
export const IMMORTAL_TRIGGER_CHANCE = BALANCE.relics.immortalTriggerChance;

export const HUNTER_HOURGLASS_HIT_INTERVAL =
  BALANCE.relics.hunterHourglassHitInterval;
export const HUNTER_HOURGLASS_COOLDOWN_REDUCE =
  BALANCE.relics.hunterHourglassCooldownReduce;
export const HUNTER_HOURGLASS_COOLDOWN_REDUCE_STAR2 =
  BALANCE.relics.hunterHourglassCooldownReduceStar2;
export const BLOOD_GEM_HEAL_PCT = BALANCE.relics.bloodGemHealPct;
export const BLOOD_GEM_HEAL_PCT_STAR2 = BALANCE.relics.bloodGemHealPctStar2;

export function getRelicDef(id: string): RelicDef | null {
  return RELIC_IDS.includes(id as RelicId) ? RELIC_DEFS[id as RelicId] : null;
}

export function createRelicRunState(): RelicRunState {
  return {
    stars: {},
    crimsonStacks: 0,
    stormCounter: 0,
    chaliceTimer: CHALICE_FIRST_DELAY,
    greedProgress: 0,
    immortalUsed: 0,
    hourglassHits: 0,
  };
}

export function relicStars(run: RunState, id: RelicId): number {
  const raw = run.relics.stars[id] ?? 0;
  if (!Number.isFinite(raw)) return 0;
  return Math.min(RELIC_MAX_STARS, Math.max(0, Math.floor(raw)));
}

export function hasRelic(run: RunState, id: RelicId): boolean {
  return relicStars(run, id) > 0;
}

export function relicTypeCount(run: RunState): number {
  let count = 0;
  for (const id of RELIC_IDS) {
    if (relicStars(run, id) > 0) count += 1;
  }
  return count;
}

export function ownedRelicList(
  run: RunState,
): Array<{ id: RelicId; stars: number; name: string; iconKey: string }> {
  const list: Array<{
    id: RelicId;
    stars: number;
    name: string;
    iconKey: string;
  }> = [];
  for (const id of RELIC_IDS) {
    const stars = relicStars(run, id);
    if (stars <= 0) continue;
    const def = RELIC_DEFS[id];
    list.push({ id, stars, name: def.name, iconKey: def.iconKey });
  }
  return list;
}

export function canUpgradeOrAdd(run: RunState, id: RelicId): boolean {
  if (!RELIC_DEFS[id].inPool) return false;
  const stars = relicStars(run, id);
  if (stars >= RELIC_MAX_STARS) return false;
  if (stars > 0) return true;
  return relicTypeCount(run) < MAX_RELIC_TYPES;
}

export interface GrantRelicResult {
  outcome: "new" | "upgraded" | "converted";
  stars: number;
}

/** 授予圣遗物：新件置 1 星、1 星升 2 星；满星或无空位时返回 converted（由场景折算回血与金币） */
export function grantRelic(run: RunState, id: RelicId): GrantRelicResult {
  const stars = relicStars(run, id);
  if (stars >= RELIC_MAX_STARS) {
    return { outcome: "converted", stars: RELIC_MAX_STARS };
  }
  if (stars > 0) {
    run.relics.stars[id] = stars + 1;
    return { outcome: "upgraded", stars: stars + 1 };
  }
  if (relicTypeCount(run) >= MAX_RELIC_TYPES) {
    return { outcome: "converted", stars: 0 };
  }
  run.relics.stars[id] = 1;
  return { outcome: "new", stars: 1 };
}

/* ----------------------------- 宝箱奖励 ----------------------------- */

export type ChestTier = "silver" | "gold";

export interface ChestOpenReward {
  healPct: number;
  healOrbs: number;
  rerolls: number;
  relicChoices: number;
}

export const CHEST_REWARDS: Readonly<Record<ChestTier, ChestOpenReward>> =
  BALANCE.relics.chestRewards;

export function chestRewardFor(tier: ChestTier): ChestOpenReward {
  return CHEST_REWARDS[tier];
}

export type RelicSupplyId = "supply-heal" | "supply-gold";

export type RelicOffer =
  | { kind: "relic"; relicId: RelicId }
  | { kind: "supply"; supplyId: RelicSupplyId };

export function relicOfferTitle(
  offer: RelicOffer,
  run: RunState,
): {
  name: string;
  desc: string;
  rarity: "rare" | "heal" | "common";
  iconKey: string;
  categoryLabel: string;
} {
  if (offer.kind === "relic") {
    const def = RELIC_DEFS[offer.relicId];
    const nextStars = Math.min(
      RELIC_MAX_STARS,
      relicStars(run, offer.relicId) + 1,
    );
    return {
      name: nextStars >= 2 ? `${def.name} ★2` : def.name,
      desc: nextStars >= 2 ? def.desc2 : def.desc,
      rarity: def.rare || nextStars >= 2 ? "rare" : "common",
      iconKey: def.iconKey,
      categoryLabel: nextStars >= 2 ? "圣遗物升星" : "圣遗物",
    };
  }
  if (offer.supplyId === "supply-heal") {
    return {
      name: "治愈秘药",
      desc: "立即回复 40% 最大生命，并额外获得 1 次重抽",
      rarity: "heal",
      iconKey: "heal",
      categoryLabel: "宝箱补给",
    };
  }
  return {
    name: "秘金宝箱",
    desc: "立即回复 20% 最大生命，并爆出大量金币",
    rarity: "common",
    iconKey: "vitality",
    categoryLabel: "宝箱补给",
  };
}

/** 从可新增/升星的圣遗物中加权不放回抽 count 项，不足时以补给项填满 */
export function rollRelicOffers(
  run: RunState,
  rng: Rng,
  count = RELIC_CHOICES_COUNT,
): RelicOffer[] {
  const target = Math.max(0, Math.floor(count));
  const pool = RELIC_IDS.filter((id) => canUpgradeOrAdd(run, id)).map((id) => ({
    id,
    weight: RELIC_DEFS[id].weight,
  }));
  const out: RelicOffer[] = [];
  while (out.length < target && pool.length > 0) {
    let total = 0;
    for (const p of pool) total += p.weight;
    let r = rng.next() * total;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i]!.weight;
      if (r < 0) {
        idx = i;
        break;
      }
    }
    const chosen = pool[idx]!;
    out.push({ kind: "relic", relicId: chosen.id });
    pool.splice(idx, 1);
  }
  if (out.length < target) {
    let supplyToggle = rng.next() < 0.5 ? 0 : 1;
    while (out.length < target) {
      out.push({
        kind: "supply",
        supplyId: supplyToggle % 2 === 0 ? "supply-heal" : "supply-gold",
      });
      supplyToggle += 1;
    }
  }
  return out;
}

/* ----------------------------- 效果钩子 ----------------------------- */

export function relicDamageMul(run: RunState): number {
  if (!hasRelic(run, "crimson-necklace")) return 1;
  const stars = relicStars(run, "crimson-necklace");
  const per = stars >= 2 ? CRIMSON_PER_STACK_STAR2 : CRIMSON_PER_STACK;
  return 1 + Math.min(run.relics.crimsonStacks, CRIMSON_STACK_CAP) * per;
}

export function relicOnKill(run: RunState): void {
  if (!hasRelic(run, "crimson-necklace")) return;
  run.relics.crimsonStacks = Math.min(
    CRIMSON_STACK_CAP,
    run.relics.crimsonStacks + 1,
  );
}

export function relicOnPlayerDamaged(run: RunState): void {
  if (!hasRelic(run, "crimson-necklace")) return;
  if (run.relics.crimsonStacks <= 0) return;
  run.relics.crimsonStacks -= Math.ceil(run.relics.crimsonStacks / 3);
}

export function relicSkillCastProc(run: RunState): boolean {
  if (!hasRelic(run, "storm-ring")) return false;
  run.relics.stormCounter += 1;
  return run.relics.stormCounter % BALANCE.relics.stormRingCastInterval === 0;
}

export function stormRingBaseDamage(level: number): number {
  return (
    BALANCE.relics.stormRingDamageBase +
    Math.max(1, level) * BALANCE.relics.stormRingDamagePerLevel
  );
}

export function stormRingDamageMul(run: RunState): number {
  return relicStars(run, "storm-ring") >= RELIC_MAX_STARS
    ? BALANCE.relics.stormRingStar2DamageMul
    : 1;
}

export function relicShadowCloakTrail(run: RunState): {
  radius: number;
  duration: number;
  tickDamage: number;
  slowPct: number;
} | null {
  const stars = relicStars(run, "shadow-cloak");
  if (stars <= 0) return null;
  const levelScale =
    1 + run.level * BALANCE.relics.shadowCloakLevelScalePerLevel;
  const spec =
    stars >= RELIC_MAX_STARS
      ? BALANCE.relics.shadowCloakStar2
      : BALANCE.relics.shadowCloakStar1;
  return {
    radius: spec.radius,
    duration: spec.duration,
    tickDamage: spec.tickDamage * levelScale,
    slowPct: spec.slowPct,
  };
}

export function relicPrismExtra(run: RunState): {
  extraProjectiles: number;
  damageMul: number;
} {
  const stars = relicStars(run, "prism-shard");
  if (stars >= RELIC_MAX_STARS) return BALANCE.relics.prismStar2;
  if (stars === 1) return BALANCE.relics.prismStar1;
  return { extraProjectiles: 0, damageMul: 1 };
}

export function stepRelicTimers(run: RunState, dt: number): number {
  const stars = relicStars(run, "alchemist-chalice");
  if (stars <= 0 || !Number.isFinite(dt) || !(dt > 0)) return 0;
  const interval = stars >= 2 ? CHALICE_INTERVAL_STAR2 : CHALICE_INTERVAL;
  run.relics.chaliceTimer -= dt;
  let drops = 0;
  let guard = 0;
  while (run.relics.chaliceTimer <= 0 && guard < 16) {
    drops += 1;
    run.relics.chaliceTimer += interval;
    guard += 1;
  }
  return drops;
}

export function greedPickupMul(run: RunState): number {
  const stars = relicStars(run, "greed-heart");
  if (stars >= RELIC_MAX_STARS) return BALANCE.relics.greedPickupStar2;
  if (stars === 1) return BALANCE.relics.greedPickupStar1;
  return 1;
}

export function relicOnCoinPicked(run: RunState, value: number): boolean {
  const stars = relicStars(run, "greed-heart");
  if (stars <= 0 || !(value > 0)) return false;
  const need = stars >= 2 ? GREED_COINS_PER_CRIT_STAR2 : GREED_COINS_PER_CRIT;
  run.relics.greedProgress += value;
  if (run.relics.greedProgress < need) return false;
  run.relics.greedProgress %= need;
  run.guaranteedCrit = true;
  return true;
}

export function magnetCoreDamage(
  currentHp: number,
  isBoss: boolean,
  level: number,
  stars: number,
): number {
  const base =
    (BALANCE.relics.magnetCoreDamageBase +
      Math.max(1, level) * BALANCE.relics.magnetCoreDamagePerLevel) *
    (stars >= RELIC_MAX_STARS ? BALANCE.relics.stormRingStar2DamageMul : 1);
  if (isBoss) return base;
  return base + Math.max(0, currentHp) * BALANCE.relics.magnetCoreHpPctDamage;
}

/**
 * 追猎沙漏：每次冲刺接触敌人调用一次。
 * 每第 3 次命中返回本次应减少的技能冷却秒数（★1 2 秒 / ★2 4 秒），其余返回 0。
 */
export function relicHourglassOnDashHit(run: RunState): number {
  if (!hasRelic(run, "hunter-hourglass")) return 0;
  run.relics.hourglassHits += 1;
  if (run.relics.hourglassHits < HUNTER_HOURGLASS_HIT_INTERVAL) return 0;
  run.relics.hourglassHits = 0;
  return relicStars(run, "hunter-hourglass") >= RELIC_MAX_STARS
    ? HUNTER_HOURGLASS_COOLDOWN_REDUCE_STAR2
    : HUNTER_HOURGLASS_COOLDOWN_REDUCE;
}

/**
 * 从正在冷却的已学技能中随机选一个减少剩余冷却秒数。
 * 没有可减少的技能时不消耗随机数；仅一个候选时也无需掷骰。
 */
export function applyHourglassCooldown(
  run: RunState,
  seconds: number,
  nextRandom: () => number,
): string | null {
  if (!(seconds > 0)) return null;
  const cooling: string[] = [];
  for (const id of run.learnedSkills) {
    if ((run.skillCooldowns[id] ?? 0) > 0) cooling.push(id);
  }
  if (cooling.length === 0) return null;
  const idx =
    cooling.length === 1
      ? 0
      : Math.min(
          cooling.length - 1,
          Math.max(0, Math.floor(nextRandom() * cooling.length)),
        );
  const id = cooling[idx]!;
  run.skillCooldowns[id] = Math.max(0, (run.skillCooldowns[id] ?? 0) - seconds);
  return id;
}

/** 嗜血宝石：每次暴击回复的最大生命值（★1 0.5% / ★2 1%，未持有返回 0） */
export function relicCritHealAmount(run: RunState): number {
  const stars = relicStars(run, "blood-gem");
  if (stars <= 0) return 0;
  const pct =
    stars >= RELIC_MAX_STARS ? BLOOD_GEM_HEAL_PCT_STAR2 : BLOOD_GEM_HEAL_PCT;
  return run.maxHp * pct;
}

export function tryImmortalSigil(
  run: RunState,
  nextRandom: () => number,
): boolean {
  const stars = relicStars(run, "immortal-sigil");
  const maxTriggers = stars >= 2 ? 2 : stars === 1 ? 1 : 0;
  if (maxTriggers <= 0 || run.relics.immortalUsed >= maxTriggers) return false;
  if (nextRandom() >= IMMORTAL_TRIGGER_CHANCE) return false;
  run.relics.immortalUsed += 1;
  run.hp = Math.min(
    run.maxHp,
    Math.max(1, Math.max(run.hp, run.maxHp * IMMORTAL_HEAL_PCT)),
  );
  run.invuln = Math.max(run.invuln, IMMORTAL_INVULN_DURATION);
  return true;
}
