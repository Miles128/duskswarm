import { describe, expect, it } from "vitest";
import { CLASSES } from "./classes";
import { ENEMIES, getEnemy, parseEnemyDef } from "./enemies";

const NEW_ROLES = [
  "bulwark",
  "bomber",
  "weaver",
  "frostcaster",
  "medic",
  "necro",
  "nightwing",
  "gargoyle",
  "hurler",
  "butcher",
  "archer",
] as const;

describe("扩充怪物数据表", () => {
  it("共 16 种怪物且 11 个扩充角色全部在池有合法技能参数", () => {
    expect(ENEMIES).toHaveLength(16);
    for (const role of NEW_ROLES) {
      const def = ENEMIES.find((e) => e.role === role);
      expect(def, role).toBeDefined();
      expect(getEnemy(def!.id)).toBe(def);
      expect(def!.ability).toBeDefined();
      expect(def!.xp).toBeGreaterThan(0);
    }
  });

  it("关键平衡数值硬断言与方案一致", () => {
    const bulwark = getEnemy("bulwark");
    expect(bulwark.hp).toBe(32);
    expect(bulwark.ability?.frontReduction).toBe(0.5);
    expect(bulwark.ability?.angleDeg).toBe(55);

    const bomber = getEnemy("bomber");
    expect(bomber.ability?.windup).toBe(0.95);
    expect(bomber.ability?.damageMul).toBeCloseTo(1.75);
    expect(bomber.ability?.effectRadius).toBeCloseTo(2.2);

    const weaver = getEnemy("weaver");
    expect(weaver.ability?.slowPct).toBeCloseTo(0.3);
    expect(weaver.ability?.duration).toBe(5);

    const frost = getEnemy("frostcaster");
    expect(frost.ability?.count).toBe(6);
    expect(frost.ability?.slowPct).toBeCloseTo(0.15);

    const medic = getEnemy("medic");
    expect(medic.ability?.healPct).toBeCloseTo(0.06);
    expect(medic.ability?.targetLockDuration).toBeCloseTo(1.5);

    const necro = getEnemy("necro");
    expect(necro.ability?.summonHpMul).toBeCloseTo(0.55);
    expect(necro.ability?.perCasterCap).toBe(5);
    expect(necro.ability?.globalCap).toBe(24);

    const nightwing = getEnemy("nightwing");
    expect(nightwing.hp).toBe(14);
    expect(nightwing.ability?.orbitRadius).toBeCloseTo(3.2);
    expect(nightwing.ability?.diveSpeedMul).toBeCloseTo(3.3);
    expect(nightwing.ability?.diveTime).toBeCloseTo(0.5);

    const gargoyle = getEnemy("gargoyle");
    expect(gargoyle.hp).toBe(92);
    expect(gargoyle.ability?.diveSpeedMul).toBeCloseTo(10);
    expect(gargoyle.ability?.petrifyDamageTakenMul).toBeCloseTo(1.35);
    expect(gargoyle.ability?.recover).toBeCloseTo(1.6);
    expect(gargoyle.ability?.diveTime).toBeCloseTo(0.65);
    expect(gargoyle.ability?.triggerRange).toBeCloseTo(6.5);

    const hurler = getEnemy("hurler");
    expect(hurler.xp).toBe(2);
    expect(hurler.ability?.effectRadius).toBeCloseTo(1.9);
    expect(hurler.ability?.duration).toBeCloseTo(3.6);
    expect(hurler.ability?.tickInterval).toBeCloseTo(0.5);
    expect(hurler.ability?.slowPct).toBeCloseTo(0.18);

    const butcher = getEnemy("butcher");
    expect(butcher.xp).toBe(3);
    expect(butcher.ability?.pullDistance).toBeCloseTo(2.4);
    expect(butcher.ability?.attackRange).toBeCloseTo(7.4);
    expect(butcher.ability?.projSpeed).toBeCloseTo(15);
    expect(butcher.ability?.projLife).toBeCloseTo(0.5);

    const archer = getEnemy("archer");
    expect(archer.hp).toBe(24);
    expect(archer.role).toBe("archer");
    expect(archer.ability?.cooldown).toBeCloseTo(2.8);
    expect(archer.ability?.windup).toBeCloseTo(0.6);
    expect(archer.ability?.maxKeepDist).toBeCloseTo(7.5);
    expect(archer.ability?.attackRange).toBe(9);
    expect(archer.ability?.projSpeed).toBeCloseTo(12);
    expect(archer.ability?.projLife).toBeCloseTo(0.85);
  });

  it("类型与节奏分层：近战为主，快慢、坦克/输出与远近程齐备", () => {
    const rangedOrSupport = new Set([
      "spitter",
      "weaver",
      "frostcaster",
      "medic",
      "necro",
      "hurler",
      "archer",
    ]);
    const ranged = ENEMIES.filter(
      (e) => e.role !== undefined && rangedOrSupport.has(e.role),
    );
    const melee = ENEMIES.filter(
      (e) => e.role === undefined || !rangedOrSupport.has(e.role),
    );
    expect(ranged).toHaveLength(7);
    expect(melee).toHaveLength(9);
    expect(melee.length).toBeGreaterThan(ranged.length);

    const speeds = ENEMIES.map((e) => e.speed);
    expect(Math.max(...speeds)).toBeGreaterThanOrEqual(4.2);
    expect(Math.min(...speeds)).toBeLessThanOrEqual(1.4);
    // 高速突击（≥3.1）与慢速重装（≤2.1）各至少 3 种
    expect(ENEMIES.filter((e) => e.speed >= 3.1).length).toBeGreaterThanOrEqual(
      3,
    );
    const tanks = ENEMIES.filter(
      (e) =>
        e.role === "bulwark" ||
        e.role === "gargoyle" ||
        (e.hp >= 78 && e.speed <= 2.1),
    );
    expect(tanks.length).toBeGreaterThanOrEqual(3);
    for (const t of tanks) expect(t.radius).toBeGreaterThanOrEqual(0.28);

    // 第二批 4 种分别补足：最快脆皮近战 / 高血坦克近战 / 慢速远程炮击 / 拉拽控制近战
    expect(getEnemy("nightwing").speed).toBeGreaterThan(
      getEnemy("runner").speed,
    );
    expect(getEnemy("gargoyle").hp).toBeGreaterThanOrEqual(90);
    expect(getEnemy("hurler").role).toBe("hurler");
    expect(getEnemy("butcher").ability?.pullDistance).toBeGreaterThan(2);
  });

  it("怪物平均移速约为职业平均移速的 65%（9 职业基准）", () => {
    const avgPlayer =
      CLASSES.reduce((sum, c) => sum + c.moveSpeed, 0) / CLASSES.length;
    const avgEnemy =
      ENEMIES.reduce((sum, e) => sum + e.speed, 0) / ENEMIES.length;
    expect(avgEnemy / avgPlayer).toBeCloseTo(0.65, 2);
  });

  it("未知角色、缺必需参数、比例越界与非整数数量一律抛错", () => {
    const base = {
      id: "bulwark",
      name: "测试",
      hp: 32,
      speed: 1.2,
      radius: 0.36,
      damage: 11,
      xp: 3,
      size: "small",
      color: "#ffffff",
      colorDark: "#000000",
    };
    expect(() => parseEnemyDef({ ...base, role: "mystery" })).toThrow(
      /未知行为模板/,
    );
    expect(() =>
      parseEnemyDef({
        ...base,
        role: "bulwark",
        ability: { cooldown: 5.5 },
      }),
    ).toThrow(/缺少必需技能参数/);
    expect(() =>
      parseEnemyDef({
        ...base,
        role: "weaver",
        ability: {
          cooldown: 4.5,
          windup: 0.55,
          minKeepDist: 3.5,
          maxKeepDist: 6.5,
          attackRange: 8,
          effectRadius: 1.7,
          duration: 5,
          slowPct: 1.2,
          slowDuration: 0.3,
        },
      }),
    ).toThrow(/比例参数越界/);
    expect(() =>
      parseEnemyDef({
        ...base,
        role: "frostcaster",
        ability: {
          ...getEnemy("frostcaster").ability,
          count: 2.5,
        },
      }),
    ).toThrow(/正整数/);
    const butcherAbility = {
      ...getEnemy("butcher").ability,
    } as Record<string, unknown>;
    delete butcherAbility.pullDistance;
    expect(() =>
      parseEnemyDef({
        ...base,
        role: "butcher",
        ability: butcherAbility,
      }),
    ).toThrow(/缺少必需技能参数/);
    const archerAbility = {
      ...getEnemy("archer").ability,
    } as Record<string, unknown>;
    delete archerAbility.projSpeed;
    expect(() =>
      parseEnemyDef({
        ...base,
        role: "archer",
        ability: archerAbility,
      }),
    ).toThrow(/缺少必需技能参数/);
  });
});
