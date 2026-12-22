import { describe, expect, it } from "vitest";
import { FlowField } from "./flowField";
import { isBlockedPoint } from "./collision";
import { parseMap, type GameMap } from "./terrain";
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

describe("流场寻路", () => {
  it("BFS 距离场绕过墙体", () => {
    const map = testMap();
    const ff = new FlowField(map);
    expect(ff.update(map, 6, 3, 6.5, 3.5)).toBe(true);
    expect(ff.targetTileX).toBe(6);
    expect(ff.targetTileY).toBe(3);
    // 目标格距离 0，对侧同行为绕墙距离
    expect(ff.distanceAt(6, 3)).toBe(0);
    expect(ff.distanceAt(1, 3)).toBeGreaterThan(8);
    // 墙格不可达
    expect(ff.distanceAt(4, 3)).toBe(0x7fffffff);
  });

  it("目标格是阻挡时不更新并返回 false", () => {
    const map = testMap();
    const ff = new FlowField(map);
    expect(ff.update(map, 1, 1, 1.5, 1.5)).toBe(true);
    const before = ff.distanceAt(1, 1);
    expect(ff.update(map, 4, 3, 4.5, 3.5)).toBe(false);
    expect(ff.targetTileX).toBe(1);
    expect(ff.distanceAt(1, 1)).toBe(before);
  });

  it("敌人沿梯度绕墙抵达玩家附近且不穿墙", () => {
    const map = testMap();
    const ff = new FlowField(map);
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
    const ff = new FlowField(map);
    ff.update(map, 6, 3, 6.8, 3.2);
    const out: Vec2 = { x: 0, y: 0 };
    expect(ff.directionAt(6.2, 3.7, out)).toBe(true);
    const len = Math.hypot(out.x, out.y);
    expect(len).toBeCloseTo(1);
    // 方向指向目标 (6.8, 3.2)
    expect(out.x).toBeGreaterThan(0);
    expect(out.y).toBeLessThan(0);
  });
});
