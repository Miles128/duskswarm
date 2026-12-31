import { describe, expect, it } from "vitest";
import {
  BOSS_ALIVE_SPAWN_RATE_MUL,
  ELITE_AFFIXES,
  ELITE_MAX_CHANCE,
  ELITE_START_TIME,
  MINI_BOSS_DAMAGE_MUL,
  MINI_BOSS_HP_MUL,
  MINI_BOSS_RADIUS_MUL,
  SPAWN_INITIAL_BUDGET,
  SPAWN_INTERVAL_MIN,
  SPAWN_INTERVAL_START,
  SPAWN_RATE_MUL,
  SPAWN_TICK_INTERVAL,
  bossAliveSpawnRateMul,
  eliteChance,
  enemyDamageScale,
  getEliteAffix,
  makeEliteRoll,
  miniBossAffixAt,
  newEnemyShare,
  pickEnemyKind,
  rollElite,
  spawnRatePerSecond,
  spawnTuning,
  stepSpawnBudget,
} from "./spawn";
import { Rng } from "./rng";
import { getEnemy, type EnemyKindId } from "./enemies";

describe("刷怪节奏", () => {
  it("刷怪检查间隔恒为 0.5 秒，速率随时间增长且与间隔无关", () => {
    expect(SPAWN_TICK_INTERVAL).toBeCloseTo(0.5);
    expect(SPAWN_INITIAL_BUDGET).toBeGreaterThan(0);
    expect(SPAWN_RATE_MUL).toBe(0.5);
    expect(SPAWN_INTERVAL_START).toBeCloseTo(2.5);
    expect(SPAWN_INTERVAL_MIN).toBeCloseTo(0.64);
    let lastRate = 0;
    for (let t = 0; t <= 900; t += 15) {
      const s = spawnTuning(t);
      expect(s.interval).toBeCloseTo(SPAWN_TICK_INTERVAL);
      expect(s.rate).toBeGreaterThanOrEqual(lastRate - 1e-9);
      expect(s.rate).toBeGreaterThanOrEqual(0.8 - 1e-9);
      expect(s.rate).toBeLessThanOrEqual(7.8125 + 1e-9);
      lastRate = s.rate;
    }
    expect(spawnTuning(0).interval).toBeCloseTo(0.5);
    expect(spawnTuning(0).rate).toBeCloseTo(0.8);
    expect(spawnRatePerSecond(0)).toBeCloseTo(0.8);
    expect(spawnTuning(600).rate).toBeCloseTo(5 / 0.964);
    expect(spawnTuning(780).rate).toBeCloseTo(5 / 0.64);
    expect(spawnTuning(300).rate).toBeGreaterThan(spawnTuning(60).rate);
    expect(spawnTuning(-5)).toEqual(spawnTuning(0));
  });

  it("固定 tick 累加器按速率换算生成数量，余量跨 tick 累积", () => {
    let acc = 0;
    let total = 0;
    for (let i = 0; i < 10; i++) {
      const step = stepSpawnBudget(acc, 0.8);
      acc = step.accumulator;
      total += step.count;
      expect(step.count).toBeGreaterThanOrEqual(0);
      expect(step.accumulator).toBeGreaterThanOrEqual(0);
      expect(step.accumulator).toBeLessThan(1);
    }
    // 0.8 只/秒 × 5 秒 = 4 只，10 个 tick 后余量为 0
    expect(total).toBe(4);
    expect(acc).toBeCloseTo(0, 8);

    // 高倍率同 tick 间隔：单 tick 可生成多只，tick 间隔不变
    const high = stepSpawnBudget(0, 8);
    expect(high.count).toBe(4);
    expect(high.accumulator).toBeCloseTo(0, 8);

    // 片区 / Boss 倍率只缩放速率，不改变 0.5 秒 tick
    const slow = stepSpawnBudget(0, 0.8 * 0.2 * 0.5);
    expect(slow.count).toBe(0);
    expect(slow.accumulator).toBeCloseTo(0.04, 8);

    expect(stepSpawnBudget(0.25, -5)).toEqual({ count: 0, accumulator: 0.25 });
    expect(stepSpawnBudget(0, 0, 0)).toEqual({ count: 0, accumulator: 0 });
  });

  it("Boss 存活时普通刷怪速率减半，结束后恢复", () => {
    expect(BOSS_ALIVE_SPAWN_RATE_MUL).toBe(0.5);
    expect(bossAliveSpawnRateMul(true)).toBe(0.5);
    expect(bossAliveSpawnRateMul(false)).toBe(1);
  });

  it("血量与伤害倍率随时间增长", () => {
    expect(spawnTuning(0).hpMul).toBe(1);
    expect(spawnTuning(0).dmgMul).toBe(1);
    expect(spawnTuning(180).hpMul).toBeGreaterThan(3);
    expect(spawnTuning(360).hpMul).toBeGreaterThan(
      spawnTuning(180).hpMul * 1.5,
    );
    expect(spawnTuning(300).dmgMul).toBeCloseTo(1.9);
    expect(spawnTuning(600).hpMul).toBeCloseTo(18.4);
    for (const t of [0, 45, 180, 360, 600]) {
      expect(enemyDamageScale(t)).toBeCloseTo(spawnTuning(t).dmgMul, 12);
    }
  });

  it("精英与巨型精英的攻血倍率固定且相对小怪不随时间额外加速", () => {
    expect(MINI_BOSS_HP_MUL).toBeCloseTo(6, 8);
    expect(MINI_BOSS_DAMAGE_MUL).toBeCloseTo(3, 8);
    expect(MINI_BOSS_RADIUS_MUL).toBeCloseTo(1.32, 8);
    expect(makeEliteRoll("swift").radiusMul).toBeCloseTo(0.78, 8);
    for (const t of [45, 180, 360, 600]) {
      const roll = makeEliteRoll("volatile");
      expect(roll.hpMul).toBeCloseTo(3, 8);
      expect(roll.damageMul).toBeCloseTo(2, 8);
      const eliteDelta = enemyDamageScale(t) * roll.damageMul;
      const mobDelta = enemyDamageScale(t);
      expect(eliteDelta / mobDelta).toBeCloseTo(2, 8);
    }
  });

  it("40 秒前不会出现重型怪，之后权重上升", () => {
    const rng = new Rng(123);
    for (let i = 0; i < 400; i++) {
      expect(pickEnemyKind(10, rng)).not.toBe("brute");
    }
    const early = new Rng(5);
    const late = new Rng(5);
    let earlyBrutes = 0;
    let lateBrutes = 0;
    for (let i = 0; i < 2000; i++) {
      if (pickEnemyKind(45, early) === "brute") earlyBrutes++;
      if (pickEnemyKind(300, late) === "brute") lateBrutes++;
    }
    expect(lateBrutes).toBeGreaterThan(earlyBrutes);
    expect(lateBrutes).toBeGreaterThan(150);
    expect(lateBrutes).toBeLessThan(800);
  });

  it("20 秒前只有骷髅/猎犬，随后解锁远程萨满与冲锋蛮兵，所有时间只返回合法怪种", () => {
    const early = new Rng(5);
    const earlySet = new Set<string>();
    for (let i = 0; i < 300; i++) earlySet.add(pickEnemyKind(10, early));
    expect([...earlySet].sort()).toEqual(["runner", "slime"]);

    const rng = new Rng(99);
    const kinds = new Set<string>();
    for (let t = 0; t <= 600; t += 20) {
      for (let i = 0; i < 600; i++) kinds.add(pickEnemyKind(t, rng));
    }
    expect([...kinds].sort()).toEqual(
      [
        "bomber",
        "brute",
        "bulwark",
        "charger",
        "medic",
        "necro",
        "nightwing",
        "hurler",
        "gargoyle",
        "butcher",
        "archer",
        "runner",
        "slime",
        "spitter",
        "weaver",
        "frostcaster",
      ].sort(),
    );
  });
});

describe("精英与词缀", () => {
  it("45 秒前精英概率为 0，之后单调上升并有上限", () => {
    expect(eliteChance(0)).toBe(0);
    expect(eliteChance(ELITE_START_TIME - 1)).toBe(0);
    expect(eliteChance(ELITE_START_TIME)).toBeGreaterThan(0);
    expect(eliteChance(ELITE_START_TIME)).toBeLessThanOrEqual(0.05);
    expect(eliteChance(600)).toBeGreaterThan(eliteChance(120));
    expect(eliteChance(99999)).toBeLessThanOrEqual(ELITE_MAX_CHANCE);
    expect(eliteChance(99999)).toBeCloseTo(ELITE_MAX_CHANCE);
  });

  it("45 秒前 rollElite 必为 null，之后能掷出全部 3 种词缀", () => {
    const rng = new Rng(7);
    for (let i = 0; i < 200; i++) {
      expect(rollElite(10, rng)).toBeNull();
    }
    const seen = new Set<string>();
    for (let t = 60; t <= 400; t += 10) {
      for (let i = 0; i < 120; i++) {
        const roll = rollElite(t, rng);
        if (!roll) continue;
        seen.add(roll.affix);
        expect(roll.hpMul).toBeGreaterThan(1);
        expect(roll.xpMul).toBeGreaterThan(1);
        expect(roll.radiusMul).toBeCloseTo(0.78, 8);
        expect(roll.scaleMul).toBeGreaterThan(1);
        if (roll.affix === "swift") {
          expect(roll.speedMul).toBeGreaterThan(1.5);
        } else {
          expect(roll.speedMul).toBeLessThan(1.1);
        }
      }
    }
    expect([...seen].sort()).toEqual(["split", "swift", "volatile"]);
  });

  it("词缀表完整且 id 唯一，同种子掷骰可复现", () => {
    expect(ELITE_AFFIXES).toHaveLength(3);
    expect(new Set(ELITE_AFFIXES.map((a) => a.id)).size).toBe(3);
    for (const a of ELITE_AFFIXES) {
      expect(getEliteAffix(a.id)).toBe(a);
      expect(a.name.length).toBeGreaterThan(0);
      expect(a.desc.length).toBeGreaterThan(0);
    }
    const a = rollElite(200, new Rng(42));
    const b = rollElite(200, new Rng(42));
    expect(a).toEqual(b);
  });
});

describe("巨型精英节点与强制精英构造", () => {
  it("makeEliteRoll 与 rollElite 数值一致；miniBossAffixAt 按三种词缀轮换", () => {
    for (const a of ELITE_AFFIXES) {
      const roll = makeEliteRoll(a.id);
      expect(roll.affix).toBe(a.id);
      expect(roll.hpMul).toBeCloseTo(3);
      expect(roll.damageMul).toBeCloseTo(2);
      expect(roll.xpMul).toBe(3);
    }
    expect(miniBossAffixAt(0)).toBe("volatile");
    expect(miniBossAffixAt(1)).toBe("swift");
    expect(miniBossAffixAt(2)).toBe("split");
    expect(miniBossAffixAt(3)).toBe("volatile");
  });
});

describe("扩充怪权重、主题与词缀规则（16 怪契约）", () => {
  it("扩充怪总份额 20s 前为 0，随后爬升到 0.32 封顶；前 20s 刷怪结果与旧版一致", () => {
    expect(newEnemyShare(10)).toBe(0);
    expect(newEnemyShare(40)).toBeCloseTo(0.11);
    expect(newEnemyShare(60)).toBeCloseTo(0.22);
    expect(newEnemyShare(300)).toBeCloseTo(0.32);

    const rng = new Rng(12345);
    const t0 = new Rng(12345);
    for (let i = 0; i < 500; i++) {
      expect(pickEnemyKind(15, rng)).toBe(pickEnemyKind(15, t0));
    }
  });

  it("同种子同参数可复现且每次只消费 1 次 rng；解锁前权重为 0，软上限清零权重", () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 200; i++) {
      expect(pickEnemyKind(200, a, { theme: "wilds" })).toBe(
        pickEnemyKind(200, b, { theme: "wilds" }),
      );
    }
    const seqA = new Rng(99);
    const seqB = new Rng(99);
    pickEnemyKind(100, seqA, { theme: "frost" });
    const afterOne = seqA.next();
    seqB.next();
    expect(afterOne).toBe(seqB.next());

    for (let i = 0; i < 500; i++) {
      const k = pickEnemyKind(22, new Rng(i + 1), { theme: "dungeon" });
      expect(["slime", "runner", "spitter", "bulwark"]).toContain(k);
    }

    const capped: Partial<Record<string, number>> = {
      bulwark: 99,
      bomber: 99,
      weaver: 99,
      frostcaster: 99,
      medic: 99,
      necro: 99,
      nightwing: 99,
      hurler: 99,
      gargoyle: 99,
      butcher: 99,
      archer: 99,
    };
    for (let i = 0; i < 300; i++) {
      const k = pickEnemyKind(300, new Rng(i + 7), { activeCounts: capped });
      expect(["slime", "runner", "brute", "spitter", "charger"]).toContain(k);
    }
  });

  it("新怪总份额在无软上限时约等于 newEnemyShare，主题只改内部构成", () => {
    for (const theme of ["dungeon", "wilds", "forge", "frost"] as const) {
      const rng = new Rng(2026);
      let total = 0;
      let fresh = 0;
      const newIds = new Set([
        "bulwark",
        "bomber",
        "weaver",
        "frostcaster",
        "medic",
        "necro",
        "nightwing",
        "hurler",
        "gargoyle",
        "butcher",
        "archer",
      ]);
      for (let i = 0; i < 20000; i++) {
        const k = pickEnemyKind(200, rng, { theme });
        total++;
        if (newIds.has(k)) fresh++;
      }
      expect(fresh / total).toBeGreaterThan(newEnemyShare(200) - 0.025);
      expect(fresh / total).toBeLessThan(newEnemyShare(200) + 0.025);
    }
  });

  it("第二批扩充怪按解锁时间依次登场，且地图主题显著改变其内部构成", () => {
    const gates: ReadonlyArray<readonly [number, EnemyKindId]> = [
      [27, "nightwing"],
      [54, "hurler"],
      [69, "gargoyle"],
      [84, "butcher"],
      [44, "archer"],
    ];
    for (const [t, kind] of gates) {
      for (let i = 0; i < 2500; i++) {
        expect(pickEnemyKind(t, new Rng(i + t * 7))).not.toBe(kind);
      }
    }
    const count = (theme: "wilds" | "dungeon" | "forge" | "frost") => {
      const rng = new Rng(4242);
      const tally: Record<string, number> = {};
      for (let i = 0; i < 30000; i++) {
        const k = pickEnemyKind(300, rng, { theme });
        tally[k] = (tally[k] ?? 0) + 1;
      }
      return tally;
    };
    const wilds = count("wilds");
    const dungeon = count("dungeon");
    const forge = count("forge");
    const frost = count("frost");
    const wNightHurler = (wilds.nightwing ?? 0) + (wilds.hurler ?? 0);
    const wGargButcher = (wilds.gargoyle ?? 0) + (wilds.butcher ?? 0);
    const dNightHurler = (dungeon.nightwing ?? 0) + (dungeon.hurler ?? 0);
    const dGargButcher = (dungeon.gargoyle ?? 0) + (dungeon.butcher ?? 0);
    // 荒野偏蝙蝠/投手，地牢偏石像鬼/屠夫
    expect(wNightHurler).toBeGreaterThan(wGargButcher * 2);
    expect(dGargButcher).toBeGreaterThan(dNightHurler * 0.85);
    expect(wNightHurler).toBeGreaterThan(dNightHurler * 1.2);
    expect(dGargButcher).toBeGreaterThan(wGargButcher * 1.8);
    // 熔岩工坊偏爆桶/投手/屠夫，冰霜墓穴偏霜语术士/石像鬼
    expect((forge.hurler ?? 0) + (forge.butcher ?? 0)).toBeGreaterThan(
      (frost.hurler ?? 0) + (frost.butcher ?? 0),
    );
    expect(frost.frostcaster ?? 0).toBeGreaterThan(forge.frostcaster ?? 0);
    expect(frost.gargoyle ?? 0).toBeGreaterThan(wilds.gargoyle ?? 0);
    // 荒野弩手在荒野主题显著多于冰霜墓穴
    expect(wilds.archer ?? 0).toBeGreaterThan((frost.archer ?? 0) * 1.4);
  });

  it("血祭医师与死灵祭司不会 roll 出 split 词缀，其它怪可 roll 出", () => {
    const medicSeen = new Set<string>();
    const normalSeen = new Set<string>();
    const rng = new Rng(7);
    for (let i = 0; i < 5000; i++) {
      const m = rollElite(400, rng, "medic");
      if (m) medicSeen.add(m.affix);
      const n = rollElite(400, rng);
      if (n) normalSeen.add(n.affix);
    }
    expect(medicSeen.has("split")).toBe(false);
    expect(medicSeen.size).toBe(2);
    expect(normalSeen.has("split")).toBe(true);
  });
});

describe("扩充怪物经验供给平衡契约", () => {
  it("满解锁后新怪混入的平均经验供给不超过纯旧怪池的 1.13 倍", () => {
    const cappedAll = {
      bulwark: 999,
      bomber: 999,
      weaver: 999,
      frostcaster: 999,
      medic: 999,
      necro: 999,
      nightwing: 999,
      hurler: 999,
      gargoyle: 999,
      butcher: 999,
      archer: 999,
    };
    for (const t of [120, 180, 300]) {
      const a = new Rng(1234);
      const b = new Rng(1234);
      let legacyXp = 0;
      let mixXp = 0;
      const n = 50000;
      for (let i = 0; i < n; i++) {
        legacyXp += getEnemy(
          pickEnemyKind(t, a, { activeCounts: cappedAll }),
        ).xp;
        mixXp += getEnemy(pickEnemyKind(t, b, { theme: "dungeon" })).xp;
      }
      const ratio = mixXp / legacyXp;
      expect(ratio).toBeGreaterThan(1);
      expect(ratio).toBeLessThan(1.13);
    }
  });
});
