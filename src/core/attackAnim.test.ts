import { describe, expect, it } from "vitest";
import {
  allHeroAttackSheetKeys,
  attackClipDuration,
  attackClipForSkill,
  attackFrameState,
  attackHitRatio,
  attackSwingProgress,
  basicAttackClipFor,
  extraAttackClipsFor,
  heroAttackSheetKey,
  resolveAttackClip,
  ultimateAttackClipFor,
  weaponAnchorAt,
  weaponTrailSpecFor,
} from "./attackAnim";

describe("攻击动作阶段模型与剪辑映射", () => {
  it("阶段化帧映射：前摇在 0–1 帧、出手在 2–5 帧、收势在 5–7 帧且单调推进", () => {
    const dur = 0.4;
    const windup = attackFrameState(0, dur, "basic");
    expect(windup.phase).toBe("windup");
    expect(windup.frame).toBe(0);
    expect(windup.impact).toBe(false);
    const active = attackFrameState(dur * 0.35, dur, "basic");
    expect(active.phase).toBe("active");
    expect(active.frame).toBeGreaterThanOrEqual(2);
    expect(active.frame).toBeLessThanOrEqual(5);
    const recover = attackFrameState(dur * 0.9, dur, "basic");
    expect(recover.phase).toBe("recover");
    expect(recover.frame).toBeGreaterThanOrEqual(5);
    expect(recover.impact).toBe(true);
    const end = attackFrameState(dur, dur, "basic");
    expect(end.frame).toBe(7);
    // 命中时刻位于前摇之后、收势之前
    const hit = attackHitRatio("basic");
    expect(hit).toBeGreaterThan(0.22);
    expect(hit).toBeLessThan(0.5);
    expect(attackFrameState(dur * (hit - 0.01), dur, "basic").impact).toBe(
      false,
    );
    expect(attackFrameState(dur * (hit + 0.01), dur, "basic").impact).toBe(
      true,
    );
    expect(attackSwingProgress(0, dur, "basic")).toBe(-1);
    expect(attackSwingProgress(dur * 0.35, dur, "basic")).toBeGreaterThan(0);
    expect(attackSwingProgress(dur * 0.9, dur, "basic")).toBe(-1);
  });

  it("重动作前摇更长、引导剪辑循环出手帧", () => {
    const heavy = attackFrameState(0.05, attackClipDuration("heavy"), "heavy");
    expect(heavy.phase).toBe("windup");
    expect(heavy.frame).toBeLessThanOrEqual(1);
    expect(attackClipDuration("heavy")).toBeGreaterThan(
      attackClipDuration("basic"),
    );
    for (const t of [0, 0.1, 0.31, 0.59]) {
      const ch = attackFrameState(t, 0.6, "channel");
      expect(ch.phase).toBe("active");
      expect(ch.frame).toBeGreaterThanOrEqual(2);
      expect(ch.frame).toBeLessThanOrEqual(5);
    }
  });

  it("每职业基础与额外剪辑都有正背序列 key，缺失剪辑回落到 basic", () => {
    expect(resolveAttackClip("mage", "kick")).toBe("basic");
    expect(resolveAttackClip("priest", "channel")).toBe("cast");
    expect(resolveAttackClip("monk", "kick")).toBe("kick");
    expect(heroAttackSheetKey("warrior", "heavy", false, true)).toBe(
      "hero-warrior-attack-heavy",
    );
    expect(heroAttackSheetKey("warrior", "heavy", true, true)).toBe(
      "hero-warrior-attack-heavy-back",
    );
    expect(heroAttackSheetKey("warrior", "kick", false, true)).toBe(
      "hero-warrior-attack-heavy",
    );
    expect(heroAttackSheetKey("warrior", "heavy", false, false)).toBe(
      "hero-warrior",
    );
    const keys = allHeroAttackSheetKeys();
    expect(keys).toContain("hero-warrior-attack");
    expect(keys).toContain("hero-warrior-attack-heavy-back");
    expect(new Set(keys).size).toBe(keys.length);
    const ids = [
      "warrior",
      "paladin",
      "rogue",
      "hunter",
      "mage",
      "priest",
      "shaman",
      "demon-hunter",
      "monk",
    ];
    const expected = ids.reduce(
      (sum, id) => sum + 2 + extraAttackClipsFor(id).length * 2,
      0,
    );
    expect(keys.length).toBe(expected);
  });

  it("技能形态映射到对应剪辑：萨满近战 heavy、猎人后甩 melee、暗影鞭笞 channel", () => {
    expect(basicAttackClipFor("shaman")).toBe("heavy");
    expect(attackClipForSkill("shaman", "lightning-bolt", "strike")).toBe(
      "heavy",
    );
    expect(attackClipForSkill("paladin", "judgement", "call")).toBe("throw");
    expect(attackClipForSkill("rogue", "blade-dance", "orbit")).toBe("spin");
    expect(attackClipForSkill("hunter", "hunter-backlash", "cone")).toBe(
      "melee",
    );
    expect(attackClipForSkill("priest", "shadow-whip", "beam")).toBe("cast");
    expect(attackClipForSkill("monk", "flying-kick", "dash")).toBe("kick");
    expect(attackClipForSkill("mage", "frostbolt", "projectile")).toBe("cast");
    // 未渲染剪辑自动回落
    expect(attackClipForSkill("mage", "custom-beam", "beam")).toBe("cast");
    expect(ultimateAttackClipFor("warrior")).toBe("spin");
    expect(ultimateAttackClipFor("priest")).toBe("cast");
  });
});

describe("武器锚点拖尾纯逻辑", () => {
  it("锚点随进度与瞄准方向变化，双持职业提供第二车道", () => {
    const a0 = weaponAnchorAt("warrior", "heavy", 0, 0);
    const a1 = weaponAnchorAt("warrior", "heavy", 1, 0);
    expect(Math.hypot(a1.x - a0.x, a1.y - a0.y)).toBeGreaterThan(20);
    const aimUp = weaponAnchorAt("warrior", "heavy", 0.5, -Math.PI / 2);
    const aimRight = weaponAnchorAt("warrior", "heavy", 0.5, 0);
    expect(
      Math.hypot(aimUp.x - aimRight.x, aimUp.y - aimRight.y),
    ).toBeGreaterThan(5);
    const dual = weaponTrailSpecFor("rogue").dual;
    expect(dual).toBe(true);
    const lane0 = weaponAnchorAt("rogue", "spin", 0.4, 0, 0);
    const lane1 = weaponAnchorAt("rogue", "spin", 0.4, 0, 1);
    expect(lane0).not.toEqual(lane1);
    expect(weaponTrailSpecFor("warrior").radius).toBeGreaterThan(
      weaponTrailSpecFor("monk").radius,
    );
    expect(weaponTrailSpecFor("未知职业").width).toBeGreaterThan(0);
  });
});
