import { describe, expect, it } from "vitest";
import {
  isBlockedKind,
  parseMap,
  terrainEffectAt,
  tileAt,
  tileAtWorld,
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

  it("地形效果：岩浆 / 冰面 / 毒沼 / 草丛 / 符文", () => {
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
    expect(grass.speedMul).toBe(1.1);

    const rune = terrainEffectAt(map, 3.5, 3.5);
    expect(rune.speedMul).toBe(1.25);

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

  it("真实地图 dungeon-hall 可解析且出生点安全", () => {
    // 静态导入校验真实数据
    const rows = [
      "################################",
      "#..............................#",
      "#..............................#",
      "#..............................#",
      "#..............................#",
      "#...............#..............#",
      "#...........GGG.#..GG..........#",
      "#...........GGGG#..GG..........#",
      "#.......P....GGG#......P.......#",
      "#..............................#",
      "#.........P..........P.........#",
      "#..............................#",
      "#...........####R..............#",
      "#...IIII.........####.~~~......#",
      "#...IIIII.............~~~~.....#",
      "#...IIIII..............~~~.....#",
      "#....III....R.......R...~~~....#",
      "#.....I..................~.....#",
      "#..............................#",
      "#..............................#",
      "#...............R..............#",
      "#.........P.SSS..S...P.........#",
      "#...........SSSS..S............#",
      "#.......P..S.SSSS......P.......#",
      "#.............SS#..............#",
      "#...............#..............#",
      "#...............#..............#",
      "#..............................#",
      "#..............................#",
      "#..............................#",
      "#..............................#",
      "################################",
    ];
    const map = parseMap({
      id: "dungeon-hall",
      name: "地牢大厅",
      rows,
      spawn: [16, 16],
    });
    expect(map.spawn).toEqual({ x: 16.5, y: 16.5 });
    expect(tileAt(map, 16, 16)).toBe("floor");
  });
});
