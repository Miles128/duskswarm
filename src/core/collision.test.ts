import { describe, expect, it } from "vitest";
import {
  isBlockedAt,
  isBlockedPoint,
  segmentCircleFirstHit,
  firstProjectileBlockPoint,
  hasProjectileLineOfSight,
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

  it("深水阻挡移动与碰撞，但弹道可以越过水面", () => {
    const map = parseMap({
      id: "water",
      name: "水域测试",
      rows: [
        "########",
        "#......#",
        "#..WW..#",
        "#..WW..#",
        "#......#",
        "#......#",
        "#......#",
        "########",
      ],
      spawn: [2, 5],
    });
    expect(isBlockedAt(map, 3.5, 2.5, 0.2)).toBe(true);
    expect(isBlockedAt(map, 2.5, 2.5, 0.2)).toBe(false);
    expect(isBlockedPoint(map, 3.5, 2.5)).toBe(false);
    const body: Body = { x: 2.5, y: 2.5, radius: 0.3 };
    const res = moveWithCollision(map, body, 0.6, 0);
    expect(res.hitX).toBe(true);
    expect(body.x).toBeCloseTo(2.5);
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

describe("回归：线段扫掠碰撞与弹体视线", () => {
  it("segmentCircleFirstHit 返回最早交点参数，起点在圆内返回 0，不相交返回 -1", () => {
    expect(segmentCircleFirstHit(0, 0, 10, 0, 5, 0, 1)).toBeCloseTo(0.4);
    expect(segmentCircleFirstHit(5, 0, 10, 0, 5, 0, 1)).toBe(0);
    expect(segmentCircleFirstHit(0, 0, 10, 0, 5, 5, 1)).toBe(-1);
  });

  it("firstProjectileBlockPoint 拦截跨过薄墙的整段位移，停在墙前而非墙后", () => {
    const map = testMap();
    const out = { x: 0, y: 0 };
    // (3,2) 是石柱 P，终点 (5.5,2.5) 在墙后且本身不是阻挡格
    expect(isBlockedPoint(map, 5.5, 2.5)).toBe(false);
    expect(firstProjectileBlockPoint(map, 1.5, 2.5, 5.5, 2.5, out)).toBe(true);
    expect(out.x).toBeLessThan(3);
    expect(out.x).toBeGreaterThan(2.9);
    expect(isBlockedPoint(map, out.x, out.y)).toBe(false);
    expect(hasProjectileLineOfSight(map, 1.5, 2.5, 5.5, 2.5)).toBe(false);
    expect(hasProjectileLineOfSight(map, 1.5, 2.5, 2.5, 2.5)).toBe(true);
  });

  it("深水不挡弹道视线，且支持反向与负方向扫掠", () => {
    const waterMap = parseMap({
      id: "water-los",
      name: "水面视线",
      rows: [
        "########",
        "#......#",
        "#..WW..#",
        "#......#",
        "#......#",
        "#......#",
        "#......#",
        "########",
      ],
      spawn: [2, 5],
    });
    expect(hasProjectileLineOfSight(waterMap, 1.5, 2.5, 5.5, 2.5)).toBe(true);
    const map = testMap();
    const out = { x: 0, y: 0 };
    expect(firstProjectileBlockPoint(map, 5.5, 2.5, 1.5, 2.5, out)).toBe(true);
    expect(out.x).toBeGreaterThan(4);
    expect(out.x).toBeLessThan(4.1);
  });
});
