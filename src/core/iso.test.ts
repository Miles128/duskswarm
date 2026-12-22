import { describe, expect, it } from "vitest";
import {
  ISO_K,
  depthOf,
  project,
  screenDirToWorld,
  worldDirToScreen,
} from "./iso";

describe("等距投影", () => {
  it("世界原点投影到屏幕原点", () => {
    expect(project(0, 0)).toEqual({ sx: 0, sy: 0 });
  });

  it("X 轴与 Y 轴分别指向右下与左下", () => {
    expect(project(1, 0)).toEqual({ sx: ISO_K, sy: ISO_K * 0.5 });
    expect(project(0, 1)).toEqual({ sx: -ISO_K, sy: ISO_K * 0.5 });
  });

  it("Z 轴抬高屏幕位置并影响深度", () => {
    const ground = project(2, 2, 0);
    const raised = project(2, 2, 1);
    expect(ground.sx).toBe(raised.sx);
    expect(ground.sy - raised.sy).toBe(ISO_K);
    expect(depthOf(2, 3)).toBeGreaterThan(depthOf(2, 2));
    expect(depthOf(2, 2, 1)).toBeGreaterThan(depthOf(2, 2, 0));
  });

  it("屏幕方向映射：上/右/下/左", () => {
    const up = screenDirToWorld(0, -1);
    expect(up.x).toBeCloseTo(-Math.SQRT1_2);
    expect(up.y).toBeCloseTo(-Math.SQRT1_2);

    const right = screenDirToWorld(1, 0);
    expect(right.x).toBeCloseTo(Math.SQRT1_2);
    expect(right.y).toBeCloseTo(-Math.SQRT1_2);

    const down = screenDirToWorld(0, 1);
    expect(down.x).toBeCloseTo(Math.SQRT1_2);
    expect(down.y).toBeCloseTo(Math.SQRT1_2);

    const left = screenDirToWorld(-1, 0);
    expect(left.x).toBeCloseTo(-Math.SQRT1_2);
    expect(left.y).toBeCloseTo(Math.SQRT1_2);
  });

  it("屏幕方向向量与投影后的世界方向一致", () => {
    const dir = screenDirToWorld(1, 0);
    const screen = worldDirToScreen(dir.x, dir.y);
    expect(screen.x).toBeCloseTo(1);
    expect(screen.y).toBeCloseTo(0);
  });

  it("零输入返回零向量", () => {
    expect(screenDirToWorld(0, 0)).toEqual({ x: 0, y: 0 });
  });
});
