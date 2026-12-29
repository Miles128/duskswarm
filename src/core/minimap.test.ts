import { describe, expect, it } from "vitest";
import {
  MINIMAP_RADIUS_TILES,
  MINIMAP_SIZE,
  compassArrow,
  compassMarkers,
  writeMinimapPixels,
} from "./minimap";
import { parseMap, type GameMap } from "./terrain";
import { buildMapForSelection, listLandmarks } from "./mapgen";

describe("小地图纯逻辑", () => {
  it("导出默认尺寸常量", () => {
    expect(MINIMAP_SIZE).toBe(120);
    expect(MINIMAP_RADIUS_TILES).toBe(60);
  });

  it("按中心玩家位置写入地形 RGBA 像素并拒绝错误长度缓冲", () => {
    const rows = [
      "##########",
      "#........#",
      "#..W.....#",
      "#....G...#",
      "#........#",
      "#........#",
      "#........#",
      "##########",
    ];
    const map = parseMap({
      id: "mm",
      name: "小地图测试",
      rows,
      spawn: [4, 4],
    });
    expect(() =>
      writeMinimapPixels(map, 4.5, 4.5, 4, 16, new Uint8ClampedArray(10)),
    ).toThrow();

    const size = 32;
    const pixels = new Uint8ClampedArray(size * size * 4);
    writeMinimapPixels(map, 4.5, 4.5, 4, size, pixels);
    // 每格 4×4 像素：中心像素 (16,16) 对应玩家所在格 (4,4) = floor
    const centerIdx = (16 * size + 16) * 4;
    // 水在 (3,2)：像素偏移 (-4, -8) -> (12, 8)
    const waterIdx = (8 * size + 12) * 4;
    // 草在 (5,3)：像素偏移 (+4, -4) -> (20, 12)
    const grassIdx = (12 * size + 20) * 4;
    expect(pixels[centerIdx]).not.toBe(pixels[waterIdx]);
    expect(pixels[grassIdx]).not.toBe(pixels[centerIdx]);
    for (let i = 3; i < pixels.length; i += 4) expect(pixels[i]).toBe(255);
  });

  it("支持无限地图负坐标中心且不越界写入", () => {
    const map: GameMap = {
      id: "inf",
      name: "无尽",
      theme: "wilds",
      mode: "infinite",
      w: 0,
      h: 0,
      tiles: [],
      spawn: { x: 0.5, y: 0.5 },
      mapSeed: 5,
      source: {
        tileAt: (tx, ty) => (tx === -100 && ty === -100 ? "water" : "grass"),
      },
    };
    const pixels = new Uint8ClampedArray(32 * 32 * 4);
    writeMinimapPixels(map, -99.5, -99.5, 16, 32, pixels);
    expect(pixels.some((v) => v !== 0)).toBe(true);
  });

  it("compassArrow 覆盖八方向与负角度", () => {
    expect(compassArrow(0)).toBe("→");
    expect(compassArrow(22)).toBe("→");
    expect(compassArrow(23)).toBe("↘");
    expect(compassArrow(90)).toBe("↓");
    expect(compassArrow(-90)).toBe("↑");
    expect(compassArrow(180)).toBe("←");
  });

  it("compassMarkers 按距离升序且角度/标签有效", () => {
    const m = buildMapForSelection("wilds-infinite", 99);
    const list = compassMarkers(m, m.spawn.x, m.spawn.y, 2);
    expect(list.length).toBeLessThanOrEqual(2);
    expect(list.length).toBeGreaterThan(0);
    for (const item of list) {
      expect(item.distance).toBeGreaterThanOrEqual(3);
      expect(["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"]).toContain(item.arrow);
      expect(["古遗迹", "灵泉石环", "古老祭坛"]).toContain(item.label);
    }
    if (list.length === 2) {
      expect(list[1]!.distance).toBeGreaterThanOrEqual(list[0]!.distance);
    }
  });
});

describe("回归：小地图参数边界", () => {
  const testMap = buildMapForSelection("wilds-infinite", 12345);

  it("非法尺寸或半径抛错而非除零产生 NaN 坐标后崩溃", () => {
    expect(() =>
      writeMinimapPixels(testMap, 5, 5, 0, 8, new Uint8ClampedArray(8 * 8 * 4)),
    ).toThrow(/半径/);
    expect(() =>
      writeMinimapPixels(testMap, 5, 5, 4, 0, new Uint8ClampedArray(0)),
    ).toThrow(/尺寸/);
  });

  it("compassMarkers count<=0 返回空列表", () => {
    const lm = listLandmarks(testMap, 0, 0, 200)[0];
    expect(lm).toBeTruthy();
    if (!lm) return;
    const cx = lm.x + 10;
    const cy = lm.y;
    expect(compassMarkers(testMap, cx, cy, 1).length).toBeGreaterThan(0);
    expect(compassMarkers(testMap, cx, cy, 0)).toEqual([]);
    expect(compassMarkers(testMap, cx, cy, -1)).toEqual([]);
  });
});
