import { describe, expect, it } from "vitest";
import {
  META_STORAGE_KEY,
  WALLET_GOLD_RATIO,
  applyRunResultToMeta,
  createDefaultMeta,
  loadMetaSave,
  parseMetaSaveJson,
  persistMetaSave,
  walletGoldForRun,
  type StorageLike,
} from "./meta";

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe("局外存档与钱包结算", () => {
  it("默认存档字段完整且互不共享引用", () => {
    const a = createDefaultMeta();
    const b = createDefaultMeta();
    expect(a.version).toBe(1);
    expect(a.walletGold).toBe(0);
    expect(a.totalRuns).toBe(0);
    a.bestByClass.warrior = { bestTime: 10, bestKills: 1, bestBossKills: 0 };
    expect(b.bestByClass.warrior).toBeUndefined();
  });

  it("坏 JSON、非对象与非法字段回退默认值并夹紧负数", () => {
    expect(parseMetaSaveJson(null)).toEqual(createDefaultMeta());
    expect(parseMetaSaveJson("{broken")).toEqual(createDefaultMeta());
    expect(parseMetaSaveJson("123")).toEqual(createDefaultMeta());
    const dirty = parseMetaSaveJson(
      JSON.stringify({
        version: 1,
        walletGold: -50,
        totalRuns: 3.9,
        victories: "x",
        totalKills: Number.NaN,
        bestByClass: {
          mage: { bestTime: 95.5, bestKills: -4, bestBossKills: 2 },
          bad: null,
        },
      }),
    );
    expect(dirty.walletGold).toBe(0);
    expect(dirty.totalRuns).toBe(3);
    expect(dirty.victories).toBe(0);
    expect(dirty.totalKills).toBe(0);
    expect(dirty.bestByClass.mage).toEqual({
      bestTime: 95.5,
      bestKills: 0,
      bestBossKills: 2,
    });
    expect(dirty.bestByClass.bad).toBeUndefined();
  });

  it("钱包入账 = 累计金币 25% + Boss 击杀奖励 + 通关奖励", () => {
    expect(WALLET_GOLD_RATIO).toBeCloseTo(0.25);
    expect(
      walletGoldForRun({
        classId: "warrior",
        goldEarned: 400,
        time: 200,
        kills: 100,
        bossKills: 2,
        victory: false,
      }),
    ).toBe(150);
    expect(
      walletGoldForRun({
        classId: "mage",
        goldEarned: 0,
        time: 600,
        kills: 0,
        bossKills: 3,
        victory: true,
      }),
    ).toBe(175);
  });

  it("结算更新钱包、累计场次/击杀/通关与职业最佳纪录且不修改原对象", () => {
    const base = createDefaultMeta();
    const first = applyRunResultToMeta(base, {
      classId: "hunter",
      goldEarned: 200,
      time: 180,
      kills: 300,
      bossKills: 1,
      victory: false,
    });
    expect(base.walletGold).toBe(0);
    expect(first.walletGold).toBe(75);
    expect(first.totalRuns).toBe(1);
    expect(first.totalKills).toBe(300);
    expect(first.victories).toBe(0);
    expect(first.bestByClass.hunter).toEqual({
      bestTime: 180,
      bestKills: 300,
      bestBossKills: 1,
    });

    const second = applyRunResultToMeta(first, {
      classId: "hunter",
      goldEarned: 0,
      time: 120,
      kills: 900,
      bossKills: 3,
      victory: true,
    });
    expect(second.bestByClass.hunter).toEqual({
      bestTime: 180,
      bestKills: 900,
      bestBossKills: 3,
    });
    expect(second.victories).toBe(1);
    expect(second.totalRuns).toBe(2);
  });

  it("未注入 StorageLike 时回退默认值，纯逻辑不依赖浏览器 localStorage", () => {
    const meta = createDefaultMeta();
    meta.walletGold = 88;
    expect(loadMetaSave()).toEqual(createDefaultMeta());
    expect(persistMetaSave(meta)).toBe(false);
  });

  it("localStorage 读写往返一致，损坏内容与抛错时安全回退", () => {
    const s = memoryStorage();
    const meta = applyRunResultToMeta(createDefaultMeta(), {
      classId: "rogue",
      goldEarned: 120,
      time: 66,
      kills: 88,
      bossKills: 0,
      victory: false,
    });
    expect(persistMetaSave(meta, s)).toBe(true);
    expect(s.data[META_STORAGE_KEY]).toBeDefined();
    expect(loadMetaSave(s)).toEqual(meta);

    const corrupt = memoryStorage({ [META_STORAGE_KEY]: "not-json" });
    expect(loadMetaSave(corrupt)).toEqual(createDefaultMeta());

    const throwing: StorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadMetaSave(throwing)).toEqual(createDefaultMeta());
    expect(persistMetaSave(meta, throwing)).toBe(false);
  });
});

import { formatMetaSummary } from "./meta";
describe("局外摘要文案", () => {
  it("formatMetaSummary 展示钱包、场次与历史最佳生存时间", () => {
    const m = createDefaultMeta();
    m.walletGold = 320;
    m.totalRuns = 4;
    m.victories = 1;
    m.bestByClass.warrior = { bestTime: 395, bestKills: 900, bestBossKills: 3 };
    expect(formatMetaSummary(m)).toBe(
      "秘境钱包 320 金 · 出战 4 次 · 通关 1 次 · 最佳存活 06:35",
    );
    expect(formatMetaSummary(createDefaultMeta())).toContain("最佳存活 --:--");
  });
});

describe("回归：存档职业键白名单与数值清洗", () => {
  it("忽略未知职业键与 __proto__ 键，避免伪造最佳记录或原型污染", () => {
    const dirty = parseMetaSaveJson(
      JSON.stringify({
        version: 1,
        bestByClass: {
          unknownClass: { bestTime: 9999, bestKills: 99, bestBossKills: 9 },
          ["__proto__"]: { bestTime: 5000, bestKills: 1, bestBossKills: 1 },
          warrior: { bestTime: 120, bestKills: 30, bestBossKills: 1 },
        },
      }),
    );
    expect(dirty.bestByClass.unknownClass).toBeUndefined();
    expect(dirty.bestByClass.warrior?.bestTime).toBe(120);
    expect(Object.getPrototypeOf(dirty.bestByClass)).toBe(Object.prototype);
  });
});

describe("回归：结算输入非有限保护", () => {
  it("Infinity 金币/NaN 时间不污染钱包与最佳纪录", () => {
    expect(
      walletGoldForRun({
        classId: "mage",
        goldEarned: Number.POSITIVE_INFINITY,
        time: Number.NaN,
        kills: Number.NaN,
        bossKills: 0,
        victory: false,
      }),
    ).toBe(0);
    const next = applyRunResultToMeta(createDefaultMeta(), {
      classId: "mage",
      goldEarned: 100,
      time: Number.NaN,
      kills: Number.POSITIVE_INFINITY,
      bossKills: 0,
      victory: false,
    });
    expect(next.bestByClass.mage?.bestTime).toBe(0);
    expect(next.bestByClass.mage?.bestKills).toBe(0);
    expect(Number.isFinite(next.walletGold)).toBe(true);
  });
});
