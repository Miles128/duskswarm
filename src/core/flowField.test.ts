import { describe, expect, it } from "vitest";
import { FLOW_UNVISITED, FLOW_WINDOW_SIZE, FlowField } from "./flowField";
import { isBlockedPoint } from "./collision";
import { isBlockedKind, parseMap, tileAt, type GameMap } from "./terrain";
import type { Vec2 } from "./iso";

/** 竖墙 x=4，第 1~5 行挡住，留第 6 行绕行 */
const ROWS = [
  "########",
  "#...#..#",
  "#...#..#",
  "#...#..#",
  "#...#..#",
  "#...#..#",
  "#......#",
  "########",
];

function testMap(): GameMap {
  return parseMap({ id: "flow", name: "流场测试", rows: ROWS, spawn: [2, 2] });
}

/** 独立参考 Dijkstra（测试专用，允许分配与排序）验证桶队列代价 */
function referenceDistances(
  map: GameMap,
  sx: number,
  sy: number,
): Map<number, number> {
  const out = new Map<number, number>();
  const costOf = (ch: string): number => {
    switch (ch) {
      case "water":
        return 6;
      case "swamp":
        return 8;
      case "lava":
        return 28;
      case "rune":
      case "path":
      case "bridge":
        return 3;
      default:
        return 4;
    }
  };
  const key = (x: number, y: number): number => y * 100000 + x;
  const open: [number, number, number][] = [[0, sx, sy]];
  out.set(key(sx, sy), 0);
  while (open.length > 0) {
    open.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = open.shift() as [number, number, number];
    if (out.get(key(x, y)) !== d) continue;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      const k = tileAt(map, nx, ny);
      if (isBlockedKind(k)) continue;
      const nd = d + costOf(k);
      const prev = out.get(key(nx, ny));
      if (prev === undefined || nd < prev) {
        out.set(key(nx, ny), nd);
        open.push([nd, nx, ny]);
      }
    }
  }
  return out;
}

describe("流场寻路", () => {
  it("加权距离场绕过墙体", () => {
    const map = testMap();
    const ff = new FlowField(32);
    expect(ff.update(map, 6, 3, 6.5, 3.5)).toBe(true);
    expect(ff.targetTileX).toBe(6);
    expect(ff.targetTileY).toBe(3);
    expect(ff.distanceAt(6, 3)).toBe(0);
    expect(ff.distanceAt(1, 3)).toBeGreaterThan(8);
    expect(ff.distanceAt(4, 3)).toBe(FLOW_UNVISITED);
    expect(ff.isReachable(6, 3)).toBe(true);
    expect(ff.isReachable(4, 3)).toBe(false);
  });

  it("目标格是阻挡时不更新并返回 false", () => {
    const map = testMap();
    const ff = new FlowField(32);
    expect(ff.update(map, 1, 1, 1.5, 1.5)).toBe(true);
    const before = ff.distanceAt(1, 1);
    expect(ff.update(map, 4, 3, 4.5, 3.5)).toBe(false);
    expect(ff.targetTileX).toBe(1);
    expect(ff.distanceAt(1, 1)).toBe(before);
  });

  it("敌人沿梯度绕墙抵达玩家附近且不穿墙", () => {
    const map = testMap();
    const ff = new FlowField(32);
    ff.update(map, 6, 3, 6.5, 3.5);
    let x = 2.5;
    let y = 3.5;
    const out: Vec2 = { x: 0, y: 0 };
    let reached = false;
    for (let i = 0; i < 600; i++) {
      ff.directionAt(x, y, out);
      x += out.x * 0.05;
      y += out.y * 0.05;
      expect(isBlockedPoint(map, x, y)).toBe(false);
      if (Math.hypot(x - 6.5, y - 3.5) < 0.35) {
        reached = true;
        break;
      }
    }
    expect(reached).toBe(true);
  });

  it("与目标同格时直接朝目标坐标靠近", () => {
    const map = testMap();
    const ff = new FlowField(32);
    ff.update(map, 6, 3, 6.8, 3.2);
    const out: Vec2 = { x: 0, y: 0 };
    expect(ff.directionAt(6.2, 3.7, out)).toBe(true);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1);
    expect(out.x).toBeGreaterThan(0);
    expect(out.y).toBeLessThan(0);
  });

  it("默认窗口大小固定，支持远距离负坐标中心与窗口外回退", () => {
    expect(FLOW_WINDOW_SIZE).toBe(80);
    const ff = new FlowField(20);
    const map: GameMap = {
      id: "inffloor",
      name: "全空地",
      theme: "wilds",
      mode: "infinite",
      w: 0,
      h: 0,
      tiles: [],
      spawn: { x: 0.5, y: 0.5 },
      source: { tileAt: () => "floor" },
      mapSeed: 1,
    };
    expect(ff.update(map, 1000, -1000, 1000.5, -999.5)).toBe(true);
    expect(ff.distanceAt(1000, -1000)).toBe(0);
    // 偶数窗口 [-10, +10) 偏移：originY = -1010
    expect(ff.distanceAt(1000, -1010)).toBe(40);
    expect(ff.distanceAt(1000, -1011)).toBe(FLOW_UNVISITED);
    expect(ff.isReachable(1000, -1011)).toBe(false);
    const out: Vec2 = { x: 0, y: 0 };
    expect(ff.directionAt(1000.5, -1020.5, out)).toBe(true);
    expect(out.y).toBeGreaterThan(0);
  });

  it("地形代价与参考 Dijkstra 完全一致（深水阻挡/泥沼/岩浆绕行）", () => {
    const rows = [
      "################",
      "#......W.......#",
      "#..WWWWWWWWWW..#",
      "#..WSSSSSSSWW..#",
      "#..WS~~~~~~SW..#",
      "#..WS~~~~~~SW..#",
      "#..WWWWWWWWWW..#",
      "#..............#",
      "#.....RRR......#",
      "#..............#",
      "#..............#",
      "#..............#",
      "#..............#",
      "#..............#",
      "#..............#",
      "################",
    ];
    const map = parseMap({
      id: "weighted",
      name: "加权测试",
      rows,
      spawn: [2, 8],
    });
    const ff = new FlowField(40);
    ff.update(map, 2, 2, 2.5, 2.5);
    const ref = referenceDistances(map, 2, 2);
    for (let ty = 0; ty < 16; ty++) {
      for (let tx = 0; tx < 16; tx++) {
        const expected = ref.get(ty * 100000 + tx) ?? FLOW_UNVISITED;
        expect(ff.distanceAt(tx, ty)).toBe(expected);
      }
    }
  });
});
