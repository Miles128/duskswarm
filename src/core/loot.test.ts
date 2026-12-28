import { describe, expect, it } from "vitest";
import {
  COIN_AUTO_MAGNET_AGE,
  HEAL_ORB_ELITE_DROP_CHANCE,
  HEAL_ORB_HEAL_PCT,
  HEAL_ORB_LARGE_DROP_CHANCE,
  MAGNET_ORB_VALUE,
  acquireSpecialOrbSlot,
  magnetizeAllCoins,
  rollHealOrbDrops,
  shouldAttractCoin,
} from "./loot";

describe("掉落磁吸规则", () => {
  it("磁吸范围、已磁吸或超龄金币会被吸引，其余留在原地", () => {
    const fresh = { magnet: false, age: 1 };
    expect(shouldAttractCoin(fresh, 5, 2.4)).toBe(false);
    expect(shouldAttractCoin(fresh, 2.0, 2.4)).toBe(true);
    expect(shouldAttractCoin({ magnet: true, age: 0 }, 20, 2.4)).toBe(true);
    expect(
      shouldAttractCoin({ magnet: false, age: COIN_AUTO_MAGNET_AGE }, 30, 2.4),
    ).toBe(true);
  });

  it("magnetizeAllCoins 只标记活跃金币并返回数量，参数与面值合法", () => {
    const coins = [
      { active: true, magnet: false },
      { active: false, magnet: false },
      { active: true, magnet: true },
    ];
    expect(magnetizeAllCoins(coins)).toBe(2);
    expect(coins.map((c) => c.magnet)).toEqual([true, false, true]);
    expect(MAGNET_ORB_VALUE).toBeGreaterThan(0);
  });
});

describe("治疗宝珠掉落规则", () => {
  it("巨型精英掉 2 颗、宝箱斥候掉 1 颗，且不消耗随机数", () => {
    let calls = 0;
    const next = () => {
      calls += 1;
      return 0.99;
    };
    expect(
      rollHealOrbDrops(
        { large: true, elite: true, treasure: true, miniBoss: true },
        next,
      ),
    ).toBe(2);
    expect(
      rollHealOrbDrops(
        { large: false, elite: false, treasure: true, miniBoss: false },
        next,
      ),
    ).toBe(1);
    expect(calls).toBe(0);
  });

  it("普通小体型非精英怪不掉宝珠且不消耗随机数", () => {
    let calls = 0;
    const drops = rollHealOrbDrops(
      { large: false, elite: false, treasure: false, miniBoss: false },
      () => {
        calls += 1;
        return 0;
      },
    );
    expect(drops).toBe(0);
    expect(calls).toBe(0);
  });

  it("精英与大型怪各按概率掉落且只消费 1 次随机数", () => {
    let calls = 0;
    const counting = (value: number) => () => {
      calls += 1;
      return value;
    };
    expect(
      rollHealOrbDrops(
        { large: false, elite: true, treasure: false, miniBoss: false },
        counting(HEAL_ORB_ELITE_DROP_CHANCE - 0.001),
      ),
    ).toBe(1);
    expect(
      rollHealOrbDrops(
        { large: true, elite: true, treasure: false, miniBoss: false },
        counting(HEAL_ORB_ELITE_DROP_CHANCE),
      ),
    ).toBe(0);
    expect(
      rollHealOrbDrops(
        { large: true, elite: false, treasure: false, miniBoss: false },
        counting(HEAL_ORB_LARGE_DROP_CHANCE - 0.001),
      ),
    ).toBe(1);
    expect(
      rollHealOrbDrops(
        { large: true, elite: false, treasure: false, miniBoss: false },
        counting(HEAL_ORB_LARGE_DROP_CHANCE),
      ),
    ).toBe(0);
    expect(calls).toBe(4);
    expect(HEAL_ORB_HEAL_PCT).toBeGreaterThan(0);
    expect(HEAL_ORB_HEAL_PCT).toBeLessThanOrEqual(0.3);
  });

  it("特殊宝珠槽位优先用空槽，满池只回收普通金币、不顶掉其它宝珠", () => {
    const make = (active: boolean, orb: boolean, healOrb: boolean) => ({
      active,
      orb,
      healOrb,
    });
    const pool = [make(true, true, false), make(false, false, false)];
    expect(acquireSpecialOrbSlot(pool)).toBe(pool[1]);

    const full = [
      make(true, true, false),
      make(true, false, true),
      make(true, false, false),
    ];
    expect(acquireSpecialOrbSlot(full)).toBe(full[2]);

    const onlyOrbs = [make(true, true, false), make(true, false, true)];
    expect(acquireSpecialOrbSlot(onlyOrbs)).toBeNull();
    expect(acquireSpecialOrbSlot([])).toBeNull();
  });
});

import { BASE_PICKUP_RADIUS } from "./loot";
describe("基础拾取半径常量", () => {
  it("基础拾取半径为 3.2 格，支持 2–5 格身位风筝拾取", () => {
    expect(BASE_PICKUP_RADIUS).toBe(3.2);
  });
});

import {
  CHEST_ELITE_DROP_CHANCE,
  FRENZY_ORB_DURATION,
  MAGNET_ORB_DROP_CHANCE,
  STORM_ORB_RADIUS,
  frenzyAttackSpeedMul,
  frenzyCooldownRecoveryMul,
  frenzyMoveMul,
  rollBonusOrbDrop,
  rollChestDrop,
  rollMagnetOrbDrop,
  stormOrbBaseDamage,
} from "./loot";

describe("新特殊宝珠与宝箱掉落规则", () => {
  it("狂热宝珠提供持续时间内移速/攻速/冷却恢复加成，结束后归 1", () => {
    expect(FRENZY_ORB_DURATION).toBeCloseTo(8);
    expect(frenzyMoveMul(FRENZY_ORB_DURATION)).toBeCloseTo(1.25);
    expect(frenzyAttackSpeedMul(1)).toBeCloseTo(1.2);
    expect(frenzyCooldownRecoveryMul(2)).toBeCloseTo(1.25);
    expect(frenzyMoveMul(0)).toBe(1);
    expect(frenzyAttackSpeedMul(-1)).toBe(1);
    expect(frenzyCooldownRecoveryMul(0)).toBe(1);
    expect(stormOrbBaseDamage(10)).toBeCloseTo(130);
    expect(STORM_ORB_RADIUS).toBeCloseTo(12);
  });

  it("精英概率掉狂热/雷暴且只消费 1 次随机数，巨型精英必掉雷暴不耗随机数", () => {
    let calls = 0;
    const next = (v: number) => () => {
      calls += 1;
      return v;
    };
    expect(
      rollBonusOrbDrop(
        { elite: true, miniBoss: false, boss: false },
        next(0.05),
      ),
    ).toBe("frenzy");
    expect(
      rollBonusOrbDrop(
        { elite: true, miniBoss: false, boss: false },
        next(0.2),
      ),
    ).toBe("storm");
    expect(
      rollBonusOrbDrop(
        { elite: true, miniBoss: false, boss: false },
        next(0.5),
      ),
    ).toBeNull();
    expect(calls).toBe(3);
    calls = 0;
    expect(
      rollBonusOrbDrop(
        { elite: true, miniBoss: true, boss: false },
        next(0.99),
      ),
    ).toBe("storm");
    expect(
      rollBonusOrbDrop(
        { elite: false, miniBoss: false, boss: false },
        next(0.01),
      ),
    ).toBeNull();
    expect(calls).toBe(0);
  });

  it("宝箱掉落：Boss 必掉黄金箱，巨型精英必掉白银箱，精英 25% 掉白银箱，普通怪不掉", () => {
    expect(CHEST_ELITE_DROP_CHANCE).toBeCloseTo(0.25);
    expect(
      rollChestDrop({ elite: true, miniBoss: false, boss: true }, () => 0.9),
    ).toBe("gold");
    expect(
      rollChestDrop({ elite: false, miniBoss: true, boss: false }, () => 0.9),
    ).toBe("silver");
    expect(
      rollChestDrop({ elite: true, miniBoss: false, boss: false }, () => 0.249),
    ).toBe("silver");
    expect(
      rollChestDrop({ elite: true, miniBoss: false, boss: false }, () => 0.25),
    ).toBeNull();
    expect(
      rollChestDrop({ elite: false, miniBoss: false, boss: false }, () => 0),
    ).toBeNull();
  });

  it("磁吸宝珠掉率砍为原有 100% 的 10%，边界判定正确", () => {
    expect(MAGNET_ORB_DROP_CHANCE).toBeCloseTo(0.1);
    expect(rollMagnetOrbDrop(() => 0.099)).toBe(true);
    expect(rollMagnetOrbDrop(() => 0.1)).toBe(false);
  });

  it("特殊宝珠槽位不会把狂热/雷暴宝珠当普通金币回收", () => {
    const make = (extra: Record<string, boolean>) => ({
      active: true,
      orb: false,
      healOrb: false,
      frenzyOrb: false,
      stormOrb: false,
      ...extra,
    });
    const pool = [make({ frenzyOrb: true }), make({ stormOrb: true })];
    expect(acquireSpecialOrbSlot(pool)).toBeNull();
  });
});
