import { describe, expect, it } from "vitest";
import {
  activeStatusEffects,
  isRerollHotkey,
  levelUpHotkeyIndex,
  resourceBars,
  ultButtonState,
} from "./hudState";
import { createRun, startClassSkill } from "../core/run";
import { pickCard } from "../core/cards";

describe("大招按钮展示状态", () => {
  it("增益持续期间即使大招冷却未结束，也显示生效状态与剩余秒数", () => {
    const s = ultButtonState({
      cooldown: 21,
      cooldownMax: 24,
      activeRemaining: 4.2,
    });
    expect(s.active).toBe(true);
    expect(s.cooling).toBe(false);
    expect(s.ready).toBe(false);
    expect(s.progressPct).toBe(0);
    expect(s.text).toBe("5s");
  });

  it("冷却中显示冷却比例与秒数，冷却结束显示可释放", () => {
    const cooling = ultButtonState({
      cooldown: 5,
      cooldownMax: 20,
      activeRemaining: 0,
    });
    expect(cooling.cooling).toBe(true);
    expect(cooling.active).toBe(false);
    expect(cooling.progressPct).toBeCloseTo(25);
    expect(cooling.text).toBe("5");

    const ready = ultButtonState({
      cooldown: 0,
      cooldownMax: 20,
      activeRemaining: 0,
    });
    expect(ready).toEqual({
      active: false,
      ready: true,
      cooling: false,
      progressPct: 0,
      text: "",
    });
  });
});

describe("升级数字快捷键", () => {
  it("正常数字返回 0 基索引", () => {
    expect(levelUpHotkeyIndex("1", 3, false, false)).toBe(0);
    expect(levelUpHotkeyIndex("3", 3, false, false)).toBe(2);
  });

  it("按住连发、输入法合成、越界与非数字键均不触发", () => {
    expect(levelUpHotkeyIndex("1", 3, true, false)).toBeNull();
    expect(levelUpHotkeyIndex("1", 3, false, true)).toBeNull();
    expect(levelUpHotkeyIndex("4", 3, false, false)).toBeNull();
    expect(levelUpHotkeyIndex("0", 3, false, false)).toBeNull();
    expect(levelUpHotkeyIndex("a", 3, false, false)).toBeNull();
    expect(levelUpHotkeyIndex(" ", 3, false, false)).toBeNull();
  });

  it("4 选 1 时数字 4 可选第四张", () => {
    expect(levelUpHotkeyIndex("4", 4, false, false)).toBe(3);
    expect(levelUpHotkeyIndex("5", 4, false, false)).toBeNull();
  });
});

describe("重抽快捷键", () => {
  it("剩余次数大于 0 时 R/r 触发，连发、输入法或无次数时不触发", () => {
    expect(isRerollHotkey("r", 2, false, false)).toBe(true);
    expect(isRerollHotkey("R", 1, false, false)).toBe(true);
    expect(isRerollHotkey("r", 0, false, false)).toBe(false);
    expect(isRerollHotkey("r", 2, true, false)).toBe(false);
    expect(isRerollHotkey("r", 2, false, true)).toBe(false);
  });
});

describe("HUD 资源条", () => {
  it("潜行者显示连击点主条与能量条，不生成蓝色法力条", () => {
    const bars = resourceBars({
      resourceKind: "combo",
      resourceName: "连击点",
      resource: 7,
      resourceMax: 10,
      energyName: "能量",
      energy: 80,
      energyMax: 100,
    });
    expect(bars.map((b) => [b.id, b.kind, b.name])).toEqual([
      ["primary", "combo", "连击点"],
      ["energy", "energy", "能量"],
    ]);
    expect(bars.some((b) => b.kind === "mana")).toBe(false);
    expect(bars[0].pct).toBeCloseTo(70);
    expect(bars[0].text).toBe("7 / 10");
    expect(bars[1].pct).toBeCloseTo(80);
    expect(bars[1].text).toBe("80 / 100");
  });

  it("战士怒气单条、法师法力单条、满值标记与数值夹紧", () => {
    const warrior = resourceBars({
      resourceKind: "rage",
      resourceName: "怒气",
      resource: 120,
      resourceMax: 100,
      energyName: "能量",
      energy: 0,
      energyMax: 0,
    });
    expect(warrior).toHaveLength(1);
    expect(warrior[0]).toMatchObject({
      id: "primary",
      kind: "rage",
      pct: 100,
      full: true,
      text: "120 / 100",
    });

    const mage = resourceBars({
      resourceKind: "mana",
      resourceName: "法力",
      resource: 40,
      resourceMax: 120,
      energyName: "能量",
      energy: 0,
      energyMax: 0,
    });
    expect(mage).toHaveLength(1);
    expect(mage[0].kind).toBe("mana");
    expect(mage[0].pct).toBeCloseTo(100 / 3);
    expect(mage[0].full).toBe(false);
  });
});

describe("HUD Buff / Debuff 状态栏", () => {
  it("无状态时为空；减速显示为 Debuff，冰冻/减速倍率取实际移速", () => {
    const run = createRun("warrior");
    expect(activeStatusEffects(run)).toEqual([]);
    run.slowTimer = 2.4;
    run.slowMul = 0.7;
    run.slowZoneTimer = 1.2;
    run.slowZoneMul = 0.85;
    const effects = activeStatusEffects(run);
    expect(effects.map((e) => [e.id, e.kind, e.name])).toEqual([
      ["slow", "debuff", "减速"],
      ["slow-zone", "debuff", "区域减速"],
    ]);
    expect(effects[0]?.detail).toContain("30%");
    expect(effects[0]?.timeText).toBe("3s");
    expect(effects[1]?.detail).toContain("15%");
  });

  it("萨满大地护盾按层数显示减伤与受击回血，天赋加成同步到详情", () => {
    const run = createRun("shaman");
    startClassSkill(run);
    const base = activeStatusEffects(run).find((e) => e.id === "earth-shield");
    expect(base?.kind).toBe("buff");
    expect(base?.name).toBe("大地护盾");
    expect(base?.timeText).toBe("6层");
    expect(base?.detail).toContain("20%");
    expect(base?.detail).toContain("5%");

    pickCard(run, "talent-shaman-earth-ward");
    const upgraded = activeStatusEffects(run).find(
      (e) => e.id === "earth-shield",
    );
    expect(upgraded?.detail).toContain("28%");
    expect(upgraded?.detail).toContain("6.5%");
  });

  it("武僧烈酒豪饮、护盾、冲刺减伤与刺客增益/减益同时列出", () => {
    const run = createRun("monk");
    run.ultTimer = 5;
    run.shield = 30;
    run.shieldTimer = 4;
    run.dashGuardTimer = 1.5;
    run.modifiers.dashGuardDr = 0.2;
    run.modifiers.monkShieldDr = 0.12;
    run.slowTimer = 3;
    run.slowMul = 0.8;
    const effects = activeStatusEffects(run);
    const ids = effects.map((e) => e.id);
    expect(ids).toContain("ult");
    expect(ids).toContain("shield");
    expect(ids).toContain("dash-guard");
    expect(ids).toContain("slow");
    const ult = effects.find((e) => e.id === "ult");
    expect(ult?.name).toBe("烈酒豪饮");
    expect(ult?.detail).toContain("原地引导");
    expect(ult?.detail).toContain("减伤 50%");
    expect(ult?.detail).toContain("反弹 50% 承伤");
    expect(ult?.detail).toContain("15%");
    expect(ult?.timeText).toBe("5s");
    const guard = effects.find((e) => e.id === "dash-guard");
    expect(guard?.detail).toContain("20%");
  });

  it("地形增益与危险地形可附带显示，并保留时间", () => {
    const run = createRun("mage");
    const effects = activeStatusEffects(run, {
      terrainBoon: {
        label: "霜草庇护",
        speedMul: 1,
        cooldownMul: 1.15,
        damageTakenMul: 0.8,
        regenPctPerSec: 0,
        remaining: 9,
      },
      terrainHazard: { name: "岩浆", detail: "每跳 -4" },
    });
    const boon = effects.find((e) => e.id === "terrain-boon");
    const hazard = effects.find((e) => e.id === "terrain-hazard");
    expect(boon?.kind).toBe("buff");
    expect(boon?.detail).toContain("减伤 20%");
    expect(boon?.timeText).toBe("9s");
    expect(hazard?.kind).toBe("debuff");
    expect(hazard?.name).toBe("岩浆");
  });
});
