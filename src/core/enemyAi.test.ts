import { describe, expect, it } from "vitest";
import {
  CHARGER_CHARGE_TIME,
  CHARGER_CHARGE_SPEED_MUL,
  CHARGER_RECOVER_TIME,
  CHARGER_TRIGGER_DIST,
  CHARGER_WINDUP_TIME,
  fleeDirection,
  spitterMoveDirection,
  spitterShouldFire,
  stepChargerAi,
  type ChargerAiState,
} from "./enemyAi";

describe("暗影萨满 AI（纯逻辑）", () => {
  it("太近远离、太远沿流场逼近、甜区停步", () => {
    const away = spitterMoveDirection(2, 0, -1, 0, 4.5, 7.2);
    expect(away.x).toBeCloseTo(-1);
    expect(away.y).toBeCloseTo(0);

    const approach = spitterMoveDirection(10, 0, -0.8, 0.6, 4.5, 7.2);
    expect(approach.x).toBeCloseTo(-0.8);
    expect(approach.y).toBeCloseTo(0.6);

    const hold = spitterMoveDirection(6, 0, 1, 0, 4.5, 7.2);
    expect(hold).toEqual({ x: 0, y: 0 });
  });

  it("冷却就绪且在射程内才开火；逃跑方向归一化背离玩家", () => {
    expect(spitterShouldFire(8, 0)).toBe(true);
    expect(spitterShouldFire(8, 0.5)).toBe(false);
    expect(spitterShouldFire(12, 0)).toBe(false);
    const f = fleeDirection(-3, 4);
    expect(f.x).toBeCloseTo(0.6);
    expect(f.y).toBeCloseTo(-0.8);
    expect(fleeDirection(0, 0)).toEqual({ x: 1, y: 0 });
  });
});

describe("兽人蛮兵冲锋状态机（纯逻辑）", () => {
  it("完整走完 chase → windup → charge → recover → chase，并进入冷却", () => {
    let s: ChargerAiState = { phase: "chase", timer: 0, cooldown: 0 };
    s = stepChargerAi(s, 0.016, CHARGER_TRIGGER_DIST + 2);
    expect(s.phase).toBe("chase");

    s = stepChargerAi(s, 0.016, CHARGER_TRIGGER_DIST - 0.5);
    expect(s.phase).toBe("windup");
    expect(s.timer).toBeCloseTo(CHARGER_WINDUP_TIME);

    s = stepChargerAi(s, CHARGER_WINDUP_TIME, 2);
    expect(s.phase).toBe("charge");
    expect(s.timer).toBeCloseTo(CHARGER_CHARGE_TIME);

    s = stepChargerAi(s, CHARGER_CHARGE_TIME, 2);
    expect(s.phase).toBe("recover");
    expect(s.cooldown).toBeGreaterThan(0);

    s = stepChargerAi(s, CHARGER_RECOVER_TIME, 2);
    expect(s.phase).toBe("chase");
    expect(s.cooldown).toBeGreaterThan(0);
    // 冷却中再次贴近也不会立刻冲锋
    expect(stepChargerAi(s, 0.016, 2).phase).toBe("chase");
  });

  it("冲锋撞墙立即转入硬直 recover；冷却与常量保持安全值", () => {
    const s = stepChargerAi(
      { phase: "charge", timer: CHARGER_CHARGE_TIME, cooldown: 0 },
      0.05,
      3,
      true,
    );
    expect(s.phase).toBe("recover");
    expect(CHARGER_CHARGE_SPEED_MUL).toBeGreaterThan(3);
  });
});
