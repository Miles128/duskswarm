import { describe, expect, it } from "vitest";
import {
  COMBO_ELITE_THRESHOLD,
  MUSIC_CALM_FULL_TIME,
  MUSIC_CALM_START_TIME,
  MUSIC_COMBAT_FULL_TIME,
  MUSIC_COMBAT_START_TIME,
  calmLevel,
  classStartSfx,
  combatIntensity,
  combatPercussion,
  eliteIntensity,
  elitePercussion,
  learnableSfx,
  musicDuck,
  musicIntensity,
} from "./audioState";
import { CLASSES } from "./classes";

describe("音乐动态强度（纯逻辑）", () => {
  it("10 秒前没有战斗层，10–15 秒淡入，15 秒后有底噪", () => {
    expect(combatIntensity(0, 999)).toBe(0);
    expect(combatIntensity(MUSIC_COMBAT_START_TIME, 999)).toBe(0);
    const mid = combatIntensity(
      (MUSIC_COMBAT_START_TIME + MUSIC_COMBAT_FULL_TIME) / 2,
      999,
    );
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
    expect(combatIntensity(MUSIC_COMBAT_FULL_TIME, 0)).toBeCloseTo(0.2);
  });

  it("战斗层按近身敌人密度分段：6 只以下 0，12 只 0.7，30 只 1.0", () => {
    const t = 60;
    expect(combatIntensity(t, 0)).toBeCloseTo(0.2);
    expect(combatIntensity(t, 6)).toBeCloseTo(0.2);
    expect(combatIntensity(t, 7)).toBeCloseTo(0.2);
    expect(combatIntensity(t, 9)).toBeCloseTo(0.35);
    expect(combatIntensity(t, 12)).toBeCloseTo(0.7);
    expect(combatIntensity(t, 21)).toBeCloseTo(0.85);
    expect(combatIntensity(t, 30)).toBeCloseTo(1);
    expect(combatIntensity(t, 500)).toBeCloseTo(1);
  });

  it("精英层：精英在场至少 0.85，25 连杀起逐渐升到 1", () => {
    expect(eliteIntensity(0, false)).toBe(0);
    expect(eliteIntensity(0, true)).toBeCloseTo(0.85);
    expect(eliteIntensity(COMBO_ELITE_THRESHOLD - 1, false)).toBe(0);
    expect(eliteIntensity(COMBO_ELITE_THRESHOLD, false)).toBeCloseTo(0.5);
    expect(eliteIntensity(COMBO_ELITE_THRESHOLD + 25, false)).toBeCloseTo(0.75);
    expect(eliteIntensity(200, false)).toBeCloseTo(1);
  });

  it("musicIntensity 只在 playing 时输出强度，Boss 阶段直接拉满", () => {
    expect(
      musicIntensity({
        mode: "start",
        time: 999,
        nearEnemies: 999,
        combo: 999,
        eliteAlive: true,
      }),
    ).toEqual({ combat: 0, elite: 0, boss: false, calm: 0 });

    const run = musicIntensity({
      mode: "playing",
      time: 60,
      nearEnemies: 12,
      combo: 0,
      eliteAlive: false,
    });
    expect(run.combat).toBeCloseTo(0.7);
    expect(run.elite).toBe(0);
    expect(run.boss).toBe(false);

    const boss = musicIntensity({
      mode: "playing",
      time: 180,
      nearEnemies: 0,
      combo: 0,
      eliteAlive: false,
      boss: true,
    });
    expect(boss).toEqual({ combat: 1, elite: 1, boss: true, calm: 0 });
  });

  it("后期平和段：5 分钟起渐入，7 分钟完全平和", () => {
    expect(calmLevel(0)).toBe(0);
    expect(calmLevel(MUSIC_CALM_START_TIME - 1)).toBe(0);
    expect(calmLevel(MUSIC_CALM_START_TIME)).toBe(0);
    expect(
      calmLevel((MUSIC_CALM_START_TIME + MUSIC_CALM_FULL_TIME) / 2),
    ).toBeCloseTo(0.5);
    expect(calmLevel(MUSIC_CALM_FULL_TIME)).toBe(1);
    expect(calmLevel(9999)).toBe(1);
    const late = musicIntensity({
      mode: "playing",
      time: 500,
      nearEnemies: 999,
      combo: 999,
      eliteAlive: true,
    });
    expect(late.calm).toBe(1);
    // 后期即使强度拉满，仍保持平和编配
    expect(combatPercussion(late.calm).hatSteps).toEqual([]);
    expect(combatPercussion(late.calm).snareSteps).toEqual([]);
    expect(elitePercussion(late.calm).hatSteps).toEqual([]);
  });

  it("后期打击乐：鼓点不密不赶，音高不变", () => {
    const earlyCombat = combatPercussion(0);
    expect(earlyCombat.kickSteps).toEqual([0, 8]);
    expect(earlyCombat.ghostKick).toBe(true);
    expect(earlyCombat.snareSteps).toEqual([4, 12]);
    expect(earlyCombat.hatSteps).toEqual([2, 6, 10, 14]);
    expect(earlyCombat.tomFill).toBe(true);
    expect(earlyCombat.bassSteps.length).toBe(8);

    const calmCombat = combatPercussion(1);
    expect(calmCombat.kickSteps).toEqual([0]);
    expect(calmCombat.ghostKick).toBe(false);
    expect(calmCombat.snareSteps).toEqual([]);
    expect(calmCombat.hatSteps).toEqual([]);
    expect(calmCombat.tomFill).toBe(false);
    expect(calmCombat.bassSteps).toEqual([0, 8]);
    expect(calmCombat.kickGain).toBeLessThan(earlyCombat.kickGain);
    expect(calmCombat.bassGain).toBeLessThan(earlyCombat.bassGain);

    const earlyElite = elitePercussion(0);
    expect(earlyElite.hatSteps.length).toBe(8);
    expect(earlyElite.tomSteps).toEqual([2, 10]);

    const calmElite = elitePercussion(1);
    expect(calmElite.hatSteps).toEqual([]);
    expect(calmElite.tomSteps).toEqual([0]);
    expect(calmElite.tomGain).toBeLessThan(earlyElite.tomGain);
    expect(calmElite.stabGain).toBeLessThan(earlyElite.stabGain);
  });

  it("musicDuck：选卡 < 暂停 < 死亡 < 正常", () => {
    expect(musicDuck("playing")).toBe(1);
    expect(musicDuck("start")).toBe(1);
    expect(musicDuck("levelup")).toBeLessThan(1);
    expect(musicDuck("paused")).toBeLessThan(musicDuck("levelup"));
    expect(musicDuck("dead")).toBeLessThan(1);
    expect(musicDuck("dead")).toBeGreaterThan(musicDuck("paused"));
  });

  it("每个职业都有初始技能音色；可学习技能音色按词条归类", () => {
    for (const c of CLASSES) {
      expect(classStartSfx(c.id).length).toBeGreaterThan(0);
    }
    expect(learnableSfx({ kind: "shield" })).toBe("shield");
    expect(learnableSfx({ kind: "dash" })).toBe("dash");
    expect(learnableSfx({ kind: "projectile", slow: 0.4 })).toBe("ice");
    expect(learnableSfx({ kind: "projectile", dotDps: 10 })).toBe("shadow");
    expect(learnableSfx({ kind: "projectile", count: 7 })).toBe("arrow");
    expect(learnableSfx({ kind: "projectile", classId: "mage" })).toBe("fire");
    expect(learnableSfx({ kind: "nova", classId: "priest" })).toBe("holy");
    expect(
      learnableSfx({ kind: "projectile", id: "storm-orb", classId: "general" }),
    ).toBe("lightning");
    expect(
      learnableSfx({ kind: "projectile", id: "meteor", classId: "general" }),
    ).toBe("fire");
    expect(
      learnableSfx({ kind: "nova", id: "holy-surge", classId: "priest" }),
    ).toBe("holy");
    expect(
      learnableSfx({ kind: "nova", id: "smoke-bomb", classId: "rogue" }),
    ).toBe("shadow");
    expect(
      learnableSfx({
        kind: "projectile",
        id: "flame-volley",
        classId: "mage",
        count: 5,
      }),
    ).toBe("fire");
    expect(
      learnableSfx({
        kind: "projectile",
        id: "sword-wave",
        classId: "warrior",
        count: 5,
      }),
    ).toBe("melee");
    expect(
      learnableSfx({
        kind: "nova",
        id: "thunderclap",
        classId: "warrior",
        slow: 0.35,
      }),
    ).toBe("melee");
    expect(
      learnableSfx({ kind: "projectile", id: "multi-shot", classId: "hunter" }),
    ).toBe("arrow");
    expect(
      learnableSfx({ kind: "beam", id: "arcane-beam", classId: "mage" }),
    ).toBe("lightning");
    expect(
      learnableSfx({ kind: "beam", id: "shadow-cross", classId: "rogue" }),
    ).toBe("shadow");
    expect(
      learnableSfx({ kind: "beam", id: "shadow-word-pain", classId: "priest" }),
    ).toBe("shadow");
    expect(
      learnableSfx({ kind: "beam", id: "holy-lance", classId: "paladin" }),
    ).toBe("holy");
    expect(
      learnableSfx({ kind: "dash", id: "shield-bash", classId: "paladin" }),
    ).toBe("shield");
  });
});

describe("回归：音频强度非有限输入保护", () => {
  it("NaN / Infinity 时间或密度不产生 NaN 强度或增益", () => {
    expect(calmLevel(Number.NaN)).toBe(0);
    expect(combatPercussion(Number.NaN).kickGain).toBeCloseTo(
      combatPercussion(0).kickGain,
    );
    expect(Number.isFinite(combatIntensity(Number.NaN, 20))).toBe(true);
    expect(Number.isFinite(combatIntensity(20, Number.NaN))).toBe(true);
    expect(eliteIntensity(Number.NaN, false)).toBe(0);
    const m = musicIntensity({
      mode: "playing",
      time: Number.NaN,
      nearEnemies: 10,
      combo: 0,
      eliteAlive: false,
    });
    expect(Number.isFinite(m.combat)).toBe(true);
    expect(Number.isFinite(m.calm)).toBe(true);
  });
});
