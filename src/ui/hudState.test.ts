import { describe, expect, it } from "vitest";
import { isRerollHotkey, levelUpHotkeyIndex, ultButtonState } from "./hudState";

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
