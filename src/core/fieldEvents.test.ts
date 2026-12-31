import { describe, expect, it } from "vitest";
import { BALANCE } from "./balance";
import {
  BLIGHT_POOL_LIFE,
  BLIGHT_RADIUS,
  BLIGHT_TICK_INTERVAL,
  FLAME_WALL_HALF_LENGTH,
  FLAME_WALL_HALF_WIDTH,
  METEOR_RADIUS,
  METEOR_WARN_TIME,
  MINE_ARM_DELAY,
  MINE_LIFETIME,
  MINE_TRIGGER_RADIUS,
  flameWallLayout,
  insideBlightPool,
  insideFlameWall,
  mineCanSpreadChain,
  mineCanTrigger,
  pickSpotAround,
  pointToSegmentDistance,
  resetBlightPool,
  resetMeteorStrike,
  resetMineState,
  rollSupplyReward,
  scheduleMineChain,
  stepBlightPool,
  stepMeteorStrike,
  stepMineState,
} from "./fieldEvents";
import { magnetOrbDropChanceAtLevel } from "./loot";
import { Rng } from "./rng";

describe("场地事件纯逻辑", () => {
  it("喷火墙布局：方向/偏移确定，线段长度为 2×半长且不压在玩家脚下", () => {
    const rng = new Rng(42);
    const a = flameWallLayout(rng, 10, 20);
    const b = flameWallLayout(new Rng(42), 10, 20);
    expect(a).toEqual(b);
    const len = Math.hypot(a.x2 - a.x1, a.y2 - a.y1);
    expect(len).toBeCloseTo(FLAME_WALL_HALF_LENGTH * 2);
    const dist = pointToSegmentDistance(10, 20, a.x1, a.y1, a.x2, a.y2);
    expect(dist).toBeGreaterThanOrEqual(
      BALANCE.fieldEvents.flameWall.offsetMin - 1e-6,
    );
    expect(dist).toBeLessThanOrEqual(
      BALANCE.fieldEvents.flameWall.offsetMax + 1e-6,
    );
    expect(dist).toBeGreaterThan(FLAME_WALL_HALF_WIDTH);
    // 多次生成都在安全偏移范围内且方向仅 0/45/90/135°
    for (let i = 0; i < 100; i++) {
      const w = flameWallLayout(rng, 0, 0);
      const d = pointToSegmentDistance(0, 0, w.x1, w.y1, w.x2, w.y2);
      expect(d).toBeGreaterThan(FLAME_WALL_HALF_WIDTH);
      const ang = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
      const k = ang / (Math.PI * 0.25);
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
    }
  });

  it("点到线段距离与火墙燃烧带判定（含目标半径与端点限制）", () => {
    expect(pointToSegmentDistance(0, 1, -5, 0, 5, 0)).toBeCloseTo(1);
    expect(pointToSegmentDistance(0, 0, -5, 0, 5, 0)).toBe(0);
    expect(pointToSegmentDistance(7, 0, -5, 0, 5, 0)).toBeCloseTo(2);
    const wall = { x1: -4, y1: 0, x2: 4, y2: 0 };
    expect(insideFlameWall(0, FLAME_WALL_HALF_WIDTH - 0.1, wall)).toBe(true);
    expect(insideFlameWall(0, FLAME_WALL_HALF_WIDTH + 0.1, wall)).toBe(false);
    expect(insideFlameWall(0, FLAME_WALL_HALF_WIDTH + 0.1, wall, 0.2)).toBe(
      true,
    );
    expect(insideFlameWall(5, 0, wall)).toBe(false);
    expect(insideFlameWall(4.4, 0, wall, 0.5)).toBe(true);
  });

  it("地雷状态机：延迟武装→可触发→寿命耗尽失效，连锁延迟爆炸不扩散第二层", () => {
    const mine = {
      active: false,
      armTimer: 0,
      life: 0,
      armed: false,
      chainTimer: -1,
      chainDepth: 0,
    };
    resetMineState(mine);
    expect(mine.active).toBe(true);
    expect(mine.armed).toBe(false);
    expect(mine.armTimer).toBeCloseTo(MINE_ARM_DELAY);
    expect(mine.life).toBeCloseTo(MINE_LIFETIME);

    expect(stepMineState(mine, MINE_ARM_DELAY - 0.01)).toBe("idle");
    expect(mine.armed).toBe(false);
    expect(mineCanTrigger(mine, 0.2)).toBe(false);
    expect(stepMineState(mine, 0.02)).toBe("idle");
    expect(mine.armed).toBe(true);
    expect(mineCanTrigger(mine, MINE_TRIGGER_RADIUS)).toBe(true);
    expect(mineCanTrigger(mine, MINE_TRIGGER_RADIUS + 0.2)).toBe(false);
    expect(mineCanTrigger(mine, MINE_TRIGGER_RADIUS + 0.2, 0.3)).toBe(true);

    // 已排入连锁的地雷不再被近距离提前触发，倒计时结束返回 chain
    scheduleMineChain(mine, 1);
    expect(mine.chainDepth).toBe(1);
    expect(mine.chainTimer).toBeGreaterThan(0);
    expect(mineCanTrigger(mine, 0.1)).toBe(false);
    expect(mineCanSpreadChain(0)).toBe(true);
    expect(mineCanSpreadChain(1)).toBe(false);
    expect(stepMineState(mine, mine.chainTimer + 0.01)).toBe("chain");

    // 新雷：寿命耗尽返回 expired
    resetMineState(mine);
    let result = stepMineState(mine, 0);
    expect(result).toBe("idle");
    result = stepMineState(mine, MINE_LIFETIME - 0.1);
    expect(result).toBe("idle");
    result = stepMineState(mine, 0.2);
    expect(result).toBe("expired");
    expect(mine.armed).toBe(false);
  });

  it("陨石雨状态机：预警倒计时归零触发一次 impact 并失效，范围覆盖大落点", () => {
    const strike = { active: false, warnTimer: 0, impacted: false };
    resetMeteorStrike(strike);
    expect(strike.active).toBe(true);
    expect(strike.warnTimer).toBeCloseTo(METEOR_WARN_TIME);
    expect(stepMeteorStrike(strike, METEOR_WARN_TIME - 0.01)).toBe("idle");
    expect(strike.active).toBe(true);
    expect(stepMeteorStrike(strike, 0.02)).toBe("impact");
    expect(strike.active).toBe(false);
    expect(strike.impacted).toBe(true);
    expect(stepMeteorStrike(strike, 1)).toBe("idle");
    expect(METEOR_RADIUS).toBeGreaterThan(2.5);
  });

  it("腐蚀毒池状态机：按周期返回 tick，寿命耗尽返回 expired，范围判定含目标半径", () => {
    const pool = { active: false, life: 0, tickTimer: 0 };
    resetBlightPool(pool);
    expect(pool.active).toBe(true);
    expect(pool.life).toBeCloseTo(BLIGHT_POOL_LIFE);
    expect(stepBlightPool(pool, BLIGHT_TICK_INTERVAL - 0.01)).toBe("idle");
    expect(stepBlightPool(pool, 0.02)).toBe("tick");
    expect(stepBlightPool(pool, BLIGHT_POOL_LIFE + 1)).toBe("expired");
    expect(pool.active).toBe(false);
    expect(insideBlightPool(0, 0, 0, 0)).toBe(true);
    expect(insideBlightPool(BLIGHT_RADIUS - 0.1, 0, 0, 0)).toBe(true);
    expect(insideBlightPool(BLIGHT_RADIUS + 0.1, 0, 0, 0)).toBe(false);
    expect(
      insideBlightPool(BLIGHT_RADIUS + 0.1, 0, 0, 0, BLIGHT_RADIUS, 0.3),
    ).toBe(true);
  });

  it("pickSpotAround 遵守距离区间、回调校验与重试次数，且种子可复现", () => {
    const a = pickSpotAround(new Rng(7), 10, 20, 4, 6, () => true, 5);
    const b = pickSpotAround(new Rng(7), 10, 20, 4, 6, () => true, 5);
    expect(a).not.toBeNull();
    expect(a).toEqual(b);
    if (!a) throw new Error("未找到落点");
    const d = Math.hypot(a.x - 10, a.y - 20);
    expect(d).toBeGreaterThanOrEqual(4);
    expect(d).toBeLessThanOrEqual(6);

    let calls = 0;
    const none = pickSpotAround(
      new Rng(7),
      0,
      0,
      3,
      5,
      () => {
        calls++;
        return false;
      },
      9,
    );
    expect(none).toBeNull();
    expect(calls).toBe(9);
  });

  it("空投补给奖励：固定金币与治疗宝珠，重抽/磁吸按种子确定性掷骰且磁吸掉率随等级衰减", () => {
    const cfg = BALANCE.fieldEvents.supplyDrop;
    const rng = new Rng(123);
    const expectedRng = new Rng(123);
    const expectedReroll = expectedRng.next() < cfg.rerollChance;
    const expectedMagnet =
      expectedRng.next() <
      magnetOrbDropChanceAtLevel(BALANCE.loot.magnetOrbDropChance, 11);
    const reward = rollSupplyReward(rng, 11);
    expect(reward.coinCount).toBe(cfg.coinCount);
    expect(reward.coinValue).toBe(cfg.coinValue);
    expect(reward.healOrbs).toBe(cfg.healOrbs);
    expect(reward.reroll).toBe(expectedReroll);
    expect(reward.magnet).toBe(expectedMagnet);
    expect(rollSupplyReward(new Rng(123), 11)).toEqual(reward);
  });
});
