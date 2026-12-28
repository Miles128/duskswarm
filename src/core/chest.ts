/**
 * 宝箱奖励抽取：圣遗物与宝箱专属属性卡的混合三选一（纯逻辑）。
 */
import { BALANCE } from "./balance";
import type { Rng } from "./rng";
import type { RunState } from "./run";
import {
  chestCardCandidates,
  getCardDef,
  type CardRarity,
  type ChestCardId,
} from "./cards";
import {
  RELIC_CHOICES_COUNT,
  relicOfferTitle,
  rollRelicOffers,
  type ChestTier,
  type RelicOffer,
} from "./relics";

/** 宝箱三选一命中「宝箱属性卡」分支的概率（不是圣遗物） */
export const CHEST_STAT_CARD_CHANCE: Readonly<Record<ChestTier, number>> =
  BALANCE.chest.statCardChance;

export type ChestOffer =
  RelicOffer | { kind: "chest-card"; cardId: ChestCardId };

export interface ChestOfferTitle {
  name: string;
  desc: string;
  rarity: CardRarity;
  iconKey: string;
  categoryLabel: string;
  maxStacks: number;
}

/**
 * 宝箱三选一：先按宝箱档次掷出属性卡概率（白银 75% / 黄金 50%），
 * 命中时优先给出不重复且未满 10 层的宝箱属性卡，不足 count 项或未命中时
 * 用圣遗物/补给补满。
 */
export function rollChestOffers(
  run: RunState,
  rng: Rng,
  tier: ChestTier,
  count = RELIC_CHOICES_COUNT,
): ChestOffer[] {
  const target = Math.max(0, Math.floor(count));
  const out: ChestOffer[] = [];
  if (target > 0 && rng.next() < CHEST_STAT_CARD_CHANCE[tier]) {
    const pool = chestCardCandidates(run);
    while (out.length < target && pool.length > 0) {
      const idx = rng.int(0, pool.length - 1);
      const picked = pool[idx]!;
      pool.splice(idx, 1);
      out.push({ kind: "chest-card", cardId: picked.id as ChestCardId });
    }
  }
  const remaining = target - out.length;
  if (remaining > 0) {
    out.push(...rollRelicOffers(run, rng, remaining));
  }
  return out;
}

export function chestOfferTitle(
  offer: ChestOffer,
  run: RunState,
): ChestOfferTitle {
  if (offer.kind !== "chest-card") {
    return { ...relicOfferTitle(offer, run), maxStacks: 1 };
  }
  const def = getCardDef(offer.cardId);
  if (!def) throw new Error(`未知宝箱属性卡：${offer.cardId}`);
  return {
    name: def.name,
    desc: def.desc,
    rarity: def.rarity,
    iconKey: def.id,
    categoryLabel: "属性",
    maxStacks: def.maxStacks,
  };
}

/** 宝箱奖励展示用唯一 id：圣遗物/补给沿用 relic-*，属性卡直接使用卡牌 id */
export function chestOfferCardId(offer: ChestOffer): string {
  if (offer.kind === "relic") return `relic-${offer.relicId}`;
  if (offer.kind === "supply") return `relic-${offer.supplyId}`;
  return offer.cardId;
}
