import { describe, expect, it } from "vitest";
import {
  isBlockedAt,
  isBlockedPoint,
  moveWithCollision,
  type Body,
} from "./collision";
import { parseMap, type GameMap } from "./terrain";

const ROWS = [
  "########",
  "#......#",
  "#..P...#",
  "#......#",
  "#......#",
  "#......#",
  "#......#",
  "########",
];

function testMap(): GameMap {
  return parseMap({ id: "test", name: "碰撞测试", rows: ROWS, spawn: [4, 5] });
}

describe("地形碰撞", () => {
  it("识别阻挡格", () => {
    const map = testMap();
    expect(isBlockedAt(map, 3.5, 2.5, 0.2)).toBe(true);
    expect(isBlockedAt(map, 2.5, 2.5, 0.2)).toBe(false);
    expect(isBlockedAt(map, 0.2, 0.2, 0.2)).toBe(true);
    expect(isBlockedPoint(map, 3.9, 2.1)).toBe(true);
    expect(isBlockedPoint(map, 2.9, 2.1)).toBe(false);
  });

  it("X 方向撞墙时停在原地，但 Y 方向可继续滑动", () => {
    const map = testMap();
    const body: Body = { x: 2.4, y: 2.4, radius: 0.3 };
    const r1 = moveWithCollision(map, body, 0.6, 0);
    expect(r1.hitX).toBe(true);
    expect(r1.hitY).toBe(false);
    expect(body.x).toBeCloseTo(2.4);
    // 沿墙向下滑动
    const r2 = moveWithCollision(map, body, 0.6, 0.4);
    expect(r2.hitX).toBe(true);
    expect(r2.hitY).toBe(false);
    expect(body.x).toBeCloseTo(2.4);
    expect(body.y).toBeCloseTo(2.8);
  });

  it("无障碍时正常移动", () => {
    const map = testMap();
    const body: Body = { x: 1.5, y: 1.5, radius: 0.3 };
    const res = moveWithCollision(map, body, 0.5, 0.25);
    expect(res).toEqual({ hitX: false, hitY: false });
    expect(body.x).toBeCloseTo(2.0);
    expect(body.y).toBeCloseTo(1.75);
  });

  it("地图边界外的移动会被拦截", () => {
    const map = testMap();
    const body: Body = { x: 1.4, y: 1.4, radius: 0.3 };
    const res = moveWithCollision(map, body, -2, -2);
    expect(res.hitX).toBe(true);
    expect(res.hitY).toBe(true);
    expect(body.x).toBeCloseTo(1.4);
    expect(body.y).toBeCloseTo(1.4);
  });
});
