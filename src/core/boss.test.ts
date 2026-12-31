import { describe, expect, it } from "vitest";
import bossesJson from "../data/bosses.json";
import {
  BOSS_DEFS,
  BOSS_ENDLESS_INTERVAL,
  BOSS_FIRST_TIME,
  BOSS_HP_MUL,
  BOSS_INTERVAL,
  bossKindForIndex,
  bossMaxHp,
  bossMoveSpeedMul,
  bossSpecForSpawn,
  createBossBrain,
  createBossActionBuffer,
  shouldOfferRunEnd,
  stepBossBrain,
  type BossAction,
  type BossKindId,
} from "./boss";
import { spawnTuning } from "./spawn";

describe("大关 Boss 定义与时间表", () => {
  it("3 只主题 Boss 定义齐全且时间表从 3 分钟起每 3 分钟一只", () => {
    expect(BOSS_FIRST_TIME).toBe(180);
    expect(BOSS_INTERVAL).toBe(180);
    expect(BOSS_ENDLESS_INTERVAL).toBe(150);
    expect(Object.keys(BOSS_DEFS).sort()).toEqual([
      "frost-lich",
      "magma-lord",
      "warden",
    ]);
    expect(bossKindForIndex(0)).toBe("warden");
    expect(bossKindForIndex(1)).toBe("magma-lord");
    expect(bossKindForIndex(2)).toBe("frost-lich");
    expect(bossKindForIndex(3)).toBe("warden");
  });

  it("Boss 最大生命整体放大 25%，随时间与无尽轮次增长，出场规格包含半径与碰撞", () => {
    expect(BOSS_HP_MUL).toBeCloseTo(1.25, 8);
    expect(bossMaxHp(0, 180)).toBeCloseTo(6800, 8);
    const base = bossMaxHp(0, 180);
    expect(base).toBeGreaterThan(1000);
    expect(bossMaxHp(1, 360)).toBeGreaterThan(base);
    expect(bossMaxHp(2, 540)).toBeGreaterThan(bossMaxHp(1, 360));
    expect(bossMaxHp(3, 720)).toBeGreaterThan(bossMaxHp(0, 180) * 1.2);
    const spec = bossSpecForSpawn(0, 180);
    expect(spec.maxHp).toBeCloseTo(base);
    expect(spec.radius).toBeGreaterThan(0.5);
    expect(spec.radius).toBeCloseTo(0.68, 8);
    expect(spec.scale).toBeGreaterThan(1.5);
    expect(spec.damage).toBeGreaterThan(0);
  });

  it("Boss 伤害与小怪共用同一条时间成长倍率，并在 3 分钟锚定基础值", () => {
    const base = bossSpecForSpawn(0, BOSS_FIRST_TIME).damage;
    expect(base).toBeCloseTo(BOSS_DEFS.warden.damage, 8);
    expect(bossSpecForSpawn(0, 120).damage).toBeCloseTo(base, 8);
    const mobBase = spawnTuning(BOSS_FIRST_TIME).dmgMul;
    for (const t of [360, 540, 720]) {
      const bossRatio = bossSpecForSpawn(0, t).damage / base;
      const mobRatio = spawnTuning(t).dmgMul / mobBase;
      expect(bossRatio).toBeCloseTo(mobRatio, 8);
    }
    // 无尽轮次不再额外叠加伤害倍率，只随局内时间成长
    expect(bossSpecForSpawn(3, 720).damage).toBeCloseTo(
      BOSS_DEFS.warden.damage *
        (spawnTuning(720).dmgMul / spawnTuning(BOSS_FIRST_TIME).dmgMul),
      8,
    );
  });

  it("通关收束条件只在击破 3 只且未选无尽时成立", () => {
    expect(shouldOfferRunEnd(2, false)).toBe(false);
    expect(shouldOfferRunEnd(3, false)).toBe(true);
    expect(shouldOfferRunEnd(3, true)).toBe(false);
    expect(shouldOfferRunEnd(4, false)).toBe(true);
  });
});

describe("Boss 技能循环状态机", () => {
  const baseCtx = { x: 0, y: 0, targetX: 8, targetY: 2, damage: 20 };

  function simulate(
    kind: BossKindId,
    seconds: number,
  ): {
    types: Set<BossAction["type"]>;
    sawChargeOrWindup: boolean;
    chargeWithoutWindup: boolean;
  } {
    const brain = createBossBrain(kind);
    const out = createBossActionBuffer(16);
    const ctx = { ...baseCtx };
    const types = new Set<BossAction["type"]>();
    let prevState = brain.state;
    let sawChargeOrWindup = false;
    let chargeWithoutWindup = false;
    const steps = Math.ceil(seconds / 0.05);
    for (let i = 0; i < steps; i++) {
      const n = stepBossBrain(brain, 0.05, { ...ctx, x: 0, y: 0 }, out);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(16);
      for (let k = 0; k < n; k++) types.add(out[k]!.type);
      if (brain.state === "charge") {
        sawChargeOrWindup = true;
        if (prevState !== "windup" && prevState !== "charge") {
          chargeWithoutWindup = true;
        }
      }
      prevState = brain.state;
      // 模拟目标轻微移动
      ctx.targetX = 8 * Math.cos(i * 0.01);
      ctx.targetY = 8 * Math.sin(i * 0.01);
    }
    return { types, sawChargeOrWindup, chargeWithoutWindup };
  }

  it("典狱长循环包含蓄力冲锋、弹幕环与裂隙轰炸，冲锋必先蓄力", () => {
    const r = simulate("warden", 40);
    expect(r.types.has("charge-start")).toBe(true);
    expect(r.types.has("ring")).toBe(true);
    expect(r.types.has("blast")).toBe(true);
    expect(r.sawChargeOrWindup).toBe(true);
    expect(r.chargeWithoutWindup).toBe(false);
  });

  it("熔岩领主循环包含多波扇形弹幕、陨石落点与火环", () => {
    const r = simulate("magma-lord", 40);
    expect(r.types.has("fan")).toBe(true);
    expect(r.types.has("blast")).toBe(true);
    expect(r.types.has("ring")).toBe(true);
  });

  it("霜墓巫妖循环包含冰环、弹幕扇形、召唤与冰爆", () => {
    const r = simulate("frost-lich", 50);
    expect(r.types.has("ring")).toBe(true);
    expect(r.types.has("fan")).toBe(true);
    expect(r.types.has("summon")).toBe(true);
    expect(r.types.has("blast")).toBe(true);
  });

  it("动作复用缓冲区不新建对象且扇形/环方向数值合法", () => {
    const brain = createBossBrain("magma-lord");
    const out = createBossActionBuffer(16);
    const ref = out[0];
    let sawFan = false;
    for (let i = 0; i < 400; i++) {
      const n = stepBossBrain(
        brain,
        0.05,
        { x: 0, y: 0, targetX: 5, targetY: 0, damage: 15 },
        out,
      );
      for (let k = 0; k < n; k++) {
        const a = out[k]!;
        expect(Number.isFinite(a.x)).toBe(true);
        expect(Number.isFinite(a.damage)).toBe(true);
        expect(a.damage).toBeGreaterThan(0);
        if (a.type === "fan") {
          sawFan = true;
          expect(Math.hypot(a.dx, a.dy)).toBeCloseTo(1, 5);
        }
      }
    }
    expect(sawFan).toBe(true);
    expect(out[0]).toBe(ref);
  });

  it("移动倍率在蓄力时停步、冲锋时突进、普通追击为 1", () => {
    const b = createBossBrain("warden");
    expect(bossMoveSpeedMul(b)).toBe(1);
    b.state = "windup";
    expect(bossMoveSpeedMul(b)).toBe(0);
    b.state = "charge";
    expect(bossMoveSpeedMul(b)).toBeGreaterThan(3);
    b.state = "recover";
    expect(bossMoveSpeedMul(b)).toBeGreaterThan(0);
    expect(bossMoveSpeedMul(b)).toBeLessThan(1);
  });
});

describe("Boss 数据文件驱动", () => {
  it("BOSS_DEFS 与 data/bosses.json 逐项一致", () => {
    for (const raw of bossesJson) {
      const def = BOSS_DEFS[raw.id as BossKindId];
      expect(def).toMatchObject(raw);
      expect(def.cycle).toEqual(raw.cycle);
    }
  });
});
