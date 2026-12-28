import { describe, expect, it } from "vitest";
import rawMap from "../data/maps/dungeon-hall.json";
import {
  blocksProjectile,
  clampMapX,
  clampMapY,
  inPlayableBounds,
  isBlockedKind,
  parseMap,
  terrainEffectAt,
  tileAt,
  tileAtWorld,
  type GameMap,
  type RawMap,
} from "./terrain";

function makeRows(): string[] {
  return [
    "########",
    "#......#",
    "#..GG..#",
    "#..RR..#",
    "#..II..#",
    "#..~~..#",
    "#..SS..#",
    "########",
  ];
}

const RAW: RawMap = {
  id: "test",
  name: "测试图",
  rows: makeRows(),
  spawn: [2, 2],
};

describe("地形网格", () => {
  it("解析图块与出生点（格中心）", () => {
    const map = parseMap(RAW);
    expect(map.w).toBe(8);
    expect(map.h).toBe(8);
    expect(map.spawn).toEqual({ x: 2.5, y: 2.5 });
    expect(tileAt(map, 0, 0)).toBe("wall");
    expect(tileAt(map, 3, 2)).toBe("grass");
    expect(tileAt(map, 3, 3)).toBe("rune");
    expect(tileAt(map, 3, 4)).toBe("ice");
    expect(tileAt(map, 3, 5)).toBe("lava");
    expect(tileAt(map, 3, 6)).toBe("swamp");
    expect(isBlockedKind("wall")).toBe(true);
    expect(isBlockedKind("pillar")).toBe(true);
    expect(isBlockedKind("lava")).toBe(false);
  });

  it("越界按墙处理", () => {
    const map = parseMap(RAW);
    expect(tileAt(map, -1, 3)).toBe("wall");
    expect(tileAt(map, 8, 3)).toBe("wall");
  });

  it("行长度不一致 / 未知字符 / 出生点不安全会抛错", () => {
    expect(() => parseMap({ ...RAW, rows: ["########", "#...#"] })).toThrow();
    expect(() =>
      parseMap({
        ...RAW,
        rows: makeRows().map((r, i) => (i === 1 ? "#..X...#".slice(0, 8) : r)),
      }),
    ).toThrow();
    expect(() => parseMap({ ...RAW, spawn: [3, 5] })).toThrow(/出生点/);
    expect(() => parseMap({ ...RAW, spawn: [0, 0] })).toThrow(/出生点/);
    expect(() => parseMap({ ...RAW, spawn: [99, 2] })).toThrow();
  });

  it("地形效果：岩浆 / 冰面 / 毒沼 / 草丛无移速加成 / 符文基础移速中性", () => {
    const map = parseMap(RAW);
    const lava = terrainEffectAt(map, 3.5, 5.5);
    expect(lava.kind).toBe("lava");
    expect(lava.dot).toBe(8);
    expect(lava.speedMul).toBe(1);

    const ice = terrainEffectAt(map, 3.5, 4.5);
    expect(ice.speedMul).toBe(0.8);
    expect(ice.dot).toBe(0);

    const swamp = terrainEffectAt(map, 3.5, 6.5);
    expect(swamp.speedMul).toBe(0.7);
    expect(swamp.dot).toBe(2);

    const grass = terrainEffectAt(map, 3.5, 2.5);
    expect(grass.speedMul).toBe(1);

    // 加速符文的移速由 RunState.runeSpeedTimer 的 6 秒限时增益承载，不常驻叠加
    const rune = terrainEffectAt(map, 3.5, 3.5);
    expect(rune.speedMul).toBe(1);

    const floor = terrainEffectAt(map, 1.5, 1.5);
    expect(floor.speedMul).toBe(1);
    expect(floor.dot).toBe(0);
    expect(tileAtWorld(map, 1.5, 1.5)).toBe("floor");
  });

  it("Boss 减免伤害地形并免疫减速", () => {
    const map = parseMap(RAW);
    expect(terrainEffectAt(map, 3.5, 5.5, true).dot).toBe(4);
    expect(terrainEffectAt(map, 3.5, 4.5, true).speedMul).toBe(1);
    expect(terrainEffectAt(map, 3.5, 6.5, true).speedMul).toBe(1);
    expect(terrainEffectAt(map, 3.5, 6.5, true).dot).toBe(1);
  });

  it("解析树木、深水、土路与木桥：深水阻挡移动但不挡弹道", () => {
    const rows = [
      "########",
      "#..T...#",
      "#..W...#",
      "#..B...#",
      "#..D...#",
      "#......#",
      "#......#",
      "########",
    ];
    const map = parseMap({
      id: "wild",
      name: "林地测试",
      theme: "wilds",
      rows,
      spawn: [2, 5],
    });
    expect(map.theme).toBe("wilds");
    expect(map.mode).toBe("bounded");
    expect(map.source).toBeNull();
    expect(tileAt(map, 3, 1)).toBe("tree");
    expect(tileAt(map, 3, 2)).toBe("water");
    expect(tileAt(map, 3, 3)).toBe("bridge");
    expect(tileAt(map, 3, 4)).toBe("path");
    expect(isBlockedKind("tree")).toBe(true);
    expect(isBlockedKind("water")).toBe(true);
    expect(isBlockedKind("bridge")).toBe(false);
    expect(isBlockedKind("path")).toBe(false);
    expect(blocksProjectile("water")).toBe(false);
    expect(blocksProjectile("tree")).toBe(true);
    expect(blocksProjectile("wall")).toBe(true);
    const water = terrainEffectAt(map, 3.5, 2.5);
    expect(water.speedMul).toBe(1);
    expect(water.dot).toBe(0);
    expect(water.blocked).toBe(true);
    expect(water.label).toBe("深水");
    const bridge = terrainEffectAt(map, 3.5, 3.5);
    expect(bridge.blocked).toBe(false);
    expect(bridge.speedMul).toBeCloseTo(1.05);
    expect(bridge.label).toBe("木桥");
    const path = terrainEffectAt(map, 3.5, 4.5);
    expect(path.blocked).toBe(false);
    expect(path.speedMul).toBeCloseTo(1.12);
    expect(path.label).toBe("土路");
    expect(terrainEffectAt(map, 3.5, 1.5).label).toBe("树木");
  });

  it("无限模式走 source 查询且支持负坐标与边界辅助", () => {
    const map: GameMap = {
      id: "inf",
      name: "无尽",
      theme: "wilds",
      mode: "infinite",
      w: 0,
      h: 0,
      tiles: [],
      spawn: { x: 0.5, y: 0.5 },
      mapSeed: 1,
      source: {
        tileAt: (tx, ty) => (tx === -5 && ty === -7 ? "tree" : "floor"),
      },
    };
    expect(tileAt(map, -5, -7)).toBe("tree");
    expect(tileAt(map, -4, -7)).toBe("floor");
    expect(inPlayableBounds(map, -9999, 9999, 2)).toBe(true);
    expect(clampMapX(map, -500, 1)).toBe(-500);
    expect(clampMapY(map, 800, 1)).toBe(800);
  });

  it("有限地图边界辅助函数按 margin 钳制", () => {
    const map = parseMap(RAW);
    expect(inPlayableBounds(map, 0.5, 3.5, 1.5)).toBe(false);
    expect(inPlayableBounds(map, 2, 3, 1.5)).toBe(true);
    expect(clampMapX(map, -4, 1)).toBe(1);
    expect(clampMapX(map, 99, 1)).toBe(map.w - 1);
    expect(clampMapY(map, -2, 1)).toBe(1);
    expect(clampMapY(map, 99, 1)).toBe(map.h - 1);
  });

  it("真实地图 dungeon-hall 可解析且出生点安全", () => {
    const map = parseMap(rawMap as unknown as RawMap);
    expect(map.w).toBe(48);
    expect(map.h).toBe(48);
    expect(map.spawn).toEqual({ x: 24.5, y: 24.5 });
    expect(tileAt(map, 24, 24)).toBe("floor");
  });
});

describe("回归：parseMap 原始输入运行时校验", () => {
  const baseRows = [
    "########",
    "#......#",
    "#......#",
    "#......#",
    "#......#",
    "#......#",
    "#......#",
    "########",
  ];
  it("NaN / 非整数出生点与非字符串行被拒绝", () => {
    expect(() =>
      parseMap({ id: "m", name: "m", rows: baseRows, spawn: [Number.NaN, 2] }),
    ).toThrow(/出生点/);
    expect(() =>
      parseMap({ id: "m", name: "m", rows: baseRows, spawn: [2.5, 2] }),
    ).toThrow(/出生点/);
    expect(() =>
      parseMap({
        id: "m",
        name: "m",
        rows: baseRows,
        spawn: [2, Number.POSITIVE_INFINITY],
      }),
    ).toThrow(/出生点/);
    expect(() =>
      parseMap({
        id: "m",
        name: "m",
        rows: [
          ...baseRows.slice(0, 2),
          123 as unknown as string,
          ...baseRows.slice(3),
        ],
        spawn: [2, 2],
      }),
    ).toThrow(/行/);
  });
});
