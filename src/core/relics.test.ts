import { describe, expect, it } from "vitest";
import {
  CHALICE_INTERVAL,
  GREED_COINS_PER_CRIT,
  IMMORTAL_INVULN_DURATION,
  MAX_RELIC_TYPES,
  RELIC_DEFS,
  RELIC_IDS,
  RELIC_MAX_STARS,
  canUpgradeOrAdd,
  chestRewardFor,
  createRelicRunState,
  greedPickupMul,
  hasRelic,
  magnetCoreDamage,
  ownedRelicList,
  relicDamageMul,
  relicOnCoinPicked,
  relicOnKill,
  relicOnPlayerDamaged,
  relicPrismExtra,
  relicShadowCloakTrail,
  relicSkillCastProc,
  relicStars,
  relicTypeCount,
  rollRelicOffers,
  stepRelicTimers,
  stormRingBaseDamage,
  stormRingDamageMul,
  tryImmortalSigil,
} from "./relics";
import { Rng } from "./rng";
import { createRun, type RunState } from "./run";

function runWithRelics(ids: string[]): RunState {
  const r = createRun("warrior");
  for (const id of ids) {
    r.relics.stars[id] = (r.relics.stars[id] ?? 0) + 1;
  }
  return r;
}

describe("圣遗物持有与升星", () => {
  it("定义 8 件圣遗物且 id 唯一、文案与权重合法", () => {
    expect(RELIC_IDS).toHaveLength(8);
    expect(Object.keys(RELIC_DEFS)).toHaveLength(8);
    expect(new Set(RELIC_IDS).size).toBe(8);
    for (const id of RELIC_IDS) {
      const d = RELIC_DEFS[id];
      expect(d.id).toBe(id);
      expect(d.name.length).toBeGreaterThan(0);
      expect(d.desc.length).toBeGreaterThan(0);
      expect(d.weight).toBeGreaterThan(0);
    }
  });

  it("同名圣遗物从 1 星升到 2 星，满星或超 6 槽时折算补给", () => {
    const r = createRun("mage");
    expect(r.relics).toEqual(createRelicRunState());
    expect(grantOutcome(r, "storm-ring")).toBe("new");
    expect(relicStars(r, "storm-ring")).toBe(1);
    expect(hasRelic(r, "storm-ring")).toBe(true);
    expect(r.relics.stars["storm-ring"]).toBe(1);

    // 同名第 2 次：升 2 星
    expect(canUpgradeOrAdd(r, "storm-ring")).toBe(true);
    r.relics.stars["storm-ring"] = 2;
    expect(relicStars(r, "storm-ring")).toBe(RELIC_MAX_STARS);
    expect(canUpgradeOrAdd(r, "storm-ring")).toBe(false);

    // 占满 6 个不同槽位后不能再加新种类，但未满星旧件仍可升星
    const others = RELIC_IDS.filter((id) => id !== "storm-ring").slice(0, 5);
    for (const id of others) r.relics.stars[id] = 1;
    expect(relicTypeCount(r)).toBe(MAX_RELIC_TYPES);
    expect(canUpgradeOrAdd(r, "storm-ring")).toBe(false);
    expect(canUpgradeOrAdd(r, others[0]!)).toBe(true);
    expect(relicTypeCount(r)).toBe(6);
    expect(ownedRelicList(r)).toHaveLength(6);
  });

  it("grantRelic 覆盖 new / upgraded / converted 三种结果", () => {
    const r = createRun("mage");
    expect(grantRelicResult(r, "greed-heart")).toEqual({
      outcome: "new",
      stars: 1,
    });
    expect(grantRelicResult(r, "greed-heart")).toEqual({
      outcome: "upgraded",
      stars: 2,
    });
    expect(grantRelicResult(r, "greed-heart")).toEqual({
      outcome: "converted",
      stars: 2,
    });
    expect(relicTypeCount(r)).toBe(1);
  });
});

import { grantRelic } from "./relics";
function grantOutcome(
  r: RunState,
  id: Parameters<typeof grantRelic>[1],
): string {
  return grantRelic(r, id).outcome;
}
function grantRelicResult(
  r: RunState,
  id: Parameters<typeof grantRelic>[1],
): ReturnType<typeof grantRelic> {
  return grantRelic(r, id);
}

describe("宝箱奖励与圣遗物三选一", () => {
  it("白银/黄金宝箱回血、治疗宝珠、重抽与选项数符合设计", () => {
    const silver = chestRewardFor("silver");
    const gold = chestRewardFor("gold");
    expect(silver.healPct).toBeCloseTo(0.2);
    expect(silver.healOrbs).toBe(1);
    expect(silver.rerolls).toBe(0);
    expect(gold.healPct).toBeCloseTo(0.4);
    expect(gold.healOrbs).toBe(2);
    expect(gold.rerolls).toBe(1);
    expect(silver.relicChoices).toBe(3);
    expect(gold.relicChoices).toBe(3);
  });

  it("rollRelicOffers 不重复给已满星圣遗物，且恒返回指定数量", () => {
    const r = createRun("warrior");
    for (let seed = 1; seed <= 50; seed++) {
      const offers = rollRelicOffers(r, new Rng(seed), 3);
      expect(offers).toHaveLength(3);
      const relicIds = offers
        .filter((o) => o.kind === "relic")
        .map((o) => (o.kind === "relic" ? o.relicId : ""));
      expect(new Set(relicIds).size).toBe(relicIds.length);
      expect(offers.some((o) => o.kind === "relic")).toBe(true);
    }

    // 全部满星/占满 6 槽且无升星空间时退化为补给项，仍给满 3 个
    for (const id of RELIC_IDS) r.relics.stars[id] = 2;
    const full = rollRelicOffers(r, new Rng(7), 3);
    expect(full).toHaveLength(3);
    expect(full.every((o) => o.kind === "supply")).toBe(true);
  });
});

describe("8 件圣遗物触发与数值钩子", () => {
  it("雷暴指环每第 5 次主动技能触发一次，2 星伤害提高", () => {
    const r = runWithRelics(["storm-ring"]);
    let procs = 0;
    for (let i = 0; i < 11; i++) if (relicSkillCastProc(r)) procs += 1;
    expect(procs).toBe(2);
    expect(stormRingBaseDamage(10)).toBeCloseTo(140);
    expect(stormRingDamageMul(r)).toBeCloseTo(1);
    r.relics.stars["storm-ring"] = 2;
    expect(stormRingDamageMul(r)).toBeCloseTo(1.6);
    expect(relicSkillCastProc(createRun("warrior"))).toBe(false);
  });

  it("猩红项链击杀叠层增伤、受击掉 1/3 层数，无圣遗物不生效", () => {
    const r = runWithRelics(["crimson-necklace"]);
    expect(relicDamageMul(r)).toBeCloseTo(1);
    for (let i = 0; i < 100; i++) relicOnKill(r);
    expect(relicDamageMul(r)).toBeCloseTo(1 + 100 * 0.0006);
    relicOnPlayerDamaged(r);
    expect(r.relics.crimsonStacks).toBe(66);
    const plain = createRun("mage");
    relicOnKill(plain);
    expect(plain.relics.crimsonStacks).toBe(0);
    expect(relicDamageMul(plain)).toBe(1);
  });

  it("残影斗篷返回尾迹区域参数并随等级与星级成长，棱镜增加投射物数", () => {
    const r = runWithRelics(["shadow-cloak"]);
    expect(relicShadowCloakTrail(r)).not.toBeNull();
    expect(relicShadowCloakTrail(createRun("warrior"))).toBeNull();
    expect(relicPrismExtra(r)).toEqual({ extraProjectiles: 0, damageMul: 1 });
    r.relics.stars["prism-shard"] = 1;
    expect(relicPrismExtra(r).extraProjectiles).toBe(1);
    expect(relicPrismExtra(r).damageMul).toBeCloseTo(0.88);
    r.relics.stars["prism-shard"] = 2;
    expect(relicPrismExtra(r).extraProjectiles).toBe(2);
  });

  it("炼金圣杯计时到点产出治疗宝珠并重置周期", () => {
    const r = runWithRelics(["alchemist-chalice"]);
    expect(stepRelicTimers(r, 10)).toBe(0);
    expect(r.relics.chaliceTimer).toBeCloseTo(15);
    expect(stepRelicTimers(r, 15)).toBe(1);
    expect(r.relics.chaliceTimer).toBeCloseTo(CHALICE_INTERVAL);
    expect(stepRelicTimers(createRun("mage"), 999)).toBe(0);
  });

  it("贪婪魔像心扩大拾取范围，每累计 30 金币赋予一次必暴击", () => {
    const r = runWithRelics(["greed-heart"]);
    expect(greedPickupMul(r)).toBeCloseTo(1.5);
    r.guaranteedCrit = false;
    expect(relicOnCoinPicked(r, GREED_COINS_PER_CRIT - 1)).toBe(false);
    expect(r.guaranteedCrit).toBe(false);
    expect(relicOnCoinPicked(r, 1)).toBe(true);
    expect(r.guaranteedCrit).toBe(true);
    expect(greedPickupMul(createRun("mage"))).toBe(1);
  });

  it("磁暴核心伤害对普通怪附加当前生命比例、对 Boss 只取固定部分", () => {
    const mob = magnetCoreDamage(1000, false, 5, 1);
    const boss = magnetCoreDamage(100000, true, 5, 1);
    expect(mob).toBeGreaterThan(boss);
    expect(magnetCoreDamage(0, false, 5, 2)).toBeGreaterThan(
      magnetCoreDamage(0, false, 5, 1),
    );
  });

  it("不朽徽记抵消致命伤并给短暂无敌，次数随星级提升且用完后失效", () => {
    const r = runWithRelics(["immortal-sigil"]);
    r.hp = 0;
    expect(tryImmortalSigil(r)).toBe(true);
    expect(r.hp).toBeGreaterThan(0);
    expect(r.invuln).toBeCloseTo(IMMORTAL_INVULN_DURATION);
    r.hp = 0;
    r.invuln = 0;
    expect(tryImmortalSigil(r)).toBe(false);
    r.relics.stars["immortal-sigil"] = 2;
    expect(tryImmortalSigil(r)).toBe(true);
    expect(tryImmortalSigil(createRun("mage"))).toBe(false);
  });
});

describe("回归：圣遗物抽取随机流纪律", () => {
  it("三项均为圣遗物时不白消费补给项的随机数", () => {
    class CountingRng extends Rng {
      calls = 0;
      override next(): number {
        this.calls++;
        return super.next();
      }
    }
    const rng = new CountingRng(42);
    const offers = rollRelicOffers(createRun("mage"), rng, 3);
    expect(offers.every((o) => o.kind === "relic")).toBe(true);
    expect(rng.calls).toBe(3);
  });
});
