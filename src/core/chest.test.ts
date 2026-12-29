import { describe, expect, it } from "vitest";
import { CHEST_CARD_IDS, chestCardCandidates, pickChestCard } from "./cards";
import {
  CHEST_STAT_CARD_CHANCE,
  chestOfferCardId,
  chestOfferTitle,
  rollChestOffers,
} from "./chest";
import type { Rng } from "./rng";
import { createRun } from "./run";

class SeqRng {
  private values: number[];

  constructor(values: number[]) {
    this.values = [...values];
  }

  next(): number {
    return this.values.shift() ?? 0;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  pick<T>(items: readonly T[]): T {
    const item = items[this.int(0, items.length - 1)];
    if (item === undefined) throw new Error("SeqRng: 空列表");
    return item;
  }

  shuffle<T>(items: T[]): T[] {
    return items;
  }
}

function rngOf(values: number[]): Rng {
  return new SeqRng(values) as unknown as Rng;
}

describe("宝箱属性卡三选一", () => {
  it("概率常量：白银 75%，黄金 50%", () => {
    expect(CHEST_STAT_CARD_CHANCE.silver).toBeCloseTo(0.75);
    expect(CHEST_STAT_CARD_CHANCE.gold).toBeCloseTo(0.5);
  });

  it("白银命中阈值 0.75：命中给 3 张不同属性卡，未命中走圣遗物", () => {
    const run = createRun("warrior");
    const cardOffers = rollChestOffers(run, rngOf([0.74, 0, 0, 0]), "silver");
    expect(cardOffers).toHaveLength(3);
    expect(cardOffers.every((o) => o.kind === "chest-card")).toBe(true);
    expect(new Set(cardOffers.map(chestOfferCardId)).size).toBe(3);

    const relicOffers = rollChestOffers(
      run,
      rngOf([0.75, 0.5, 0.5, 0.5, 0.5]),
      "silver",
    );
    expect(relicOffers).toHaveLength(3);
    expect(relicOffers.some((o) => o.kind === "chest-card")).toBe(false);
  });

  it("黄金命中阈值 0.5：命中属性卡，未命中走圣遗物", () => {
    const run = createRun("mage");
    const cardOffers = rollChestOffers(run, rngOf([0.49, 0, 0, 0]), "gold");
    expect(cardOffers.every((o) => o.kind === "chest-card")).toBe(true);
    expect(cardOffers).toHaveLength(3);

    const relicOffers = rollChestOffers(
      run,
      rngOf([0.5, 0.5, 0.5, 0.5, 0.5]),
      "gold",
    );
    expect(relicOffers.some((o) => o.kind === "chest-card")).toBe(false);
    expect(relicOffers).toHaveLength(3);
  });

  it("属性卡满 10 层后移出候选，可用性不足时用圣遗物补满", () => {
    const run = createRun("warrior");
    const lastChestCard = CHEST_CARD_IDS[CHEST_CARD_IDS.length - 1];
    for (const id of CHEST_CARD_IDS.slice(0, -1)) {
      run.cardStacks[id] = 10;
    }
    expect(chestCardCandidates(run).map((c) => c.id)).toEqual([lastChestCard]);
    const mixed = rollChestOffers(
      run,
      rngOf([0, 0, 0.5, 0.5, 0.5, 0.5]),
      "silver",
      3,
    );
    expect(mixed).toHaveLength(3);
    expect(mixed.filter((o) => o.kind === "chest-card")).toHaveLength(1);
    expect(mixed.filter((o) => o.kind === "relic")).toHaveLength(2);

    for (const id of CHEST_CARD_IDS) run.cardStacks[id] = 10;
    expect(chestCardCandidates(run)).toHaveLength(0);
    const fallback = rollChestOffers(
      run,
      rngOf([0, 0.5, 0.5, 0.5, 0.5]),
      "gold",
    );
    expect(fallback.some((o) => o.kind === "chest-card")).toBe(false);
    expect(fallback).toHaveLength(3);
  });

  it("标题与展示 id 正确区分属性卡与圣遗物", () => {
    const run = createRun("warrior");
    const offer = {
      kind: "chest-card" as const,
      cardId: "chest-damage" as const,
    };
    const title = chestOfferTitle(offer, run);
    expect(title.categoryLabel).toBe("属性");
    expect(title.maxStacks).toBe(10);
    expect(title.desc).toContain("伤害");
    expect(chestOfferCardId(offer)).toBe("chest-damage");

    const relicTitle = chestOfferTitle(
      { kind: "relic", relicId: "storm-ring" },
      run,
    );
    expect(relicTitle.categoryLabel).toBe("圣遗物");
    expect(relicTitle.maxStacks).toBe(1);
  });

  it("选取宝箱属性卡只加层数、不占升级选卡次数，满 10 层后报错", () => {
    const run = createRun("warrior");
    const def = pickChestCard(run, "chest-regen");
    expect(def.id).toBe("chest-regen");
    expect(run.cardStacks["chest-regen"]).toBe(1);
    expect(run.modifiers.regen).toBeCloseTo(0.5);
    expect(run.cardPicks).toBe(0);

    for (let i = 1; i < 10; i++) pickChestCard(run, "chest-regen");
    expect(run.cardStacks["chest-regen"]).toBe(10);
    expect(run.modifiers.regen).toBeCloseTo(5);
    expect(() => pickChestCard(run, "chest-regen")).toThrow(/上限/);
    expect(() => pickChestCard(run, "blade")).toThrow(/不是宝箱属性卡/);
  });
});
