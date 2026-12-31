import { describe, expect, it } from "vitest";
import {
  DESKTOP_MAX_RENDER_DPR,
  JOYSTICK_DEADZONE_PX,
  JOYSTICK_MAX_RADIUS_PX,
  MINIMAP_HIDDEN_MEDIA_QUERY,
  MOBILE_MAX_RENDER_DPR,
  PAGE_SCALE,
  baseCameraZoomFor,
  cameraZoomForViewport,
  resolveRenderDpr,
  resolveRenderViewport,
  writeJoystickInput,
  type JoystickInput,
} from "./viewport";

describe("移动端渲染清晰度纯逻辑", () => {
  it("移动端高分屏按 2.5 倍上限提升 backing store 分辨率", () => {
    expect(resolveRenderDpr(3, 390, 844, true)).toBeCloseTo(
      MOBILE_MAX_RENDER_DPR,
    );
    expect(resolveRenderDpr(2, 390, 844, true)).toBe(2);
    const vp = resolveRenderViewport(3, 390, 844, true);
    expect(vp.pixelWidth).toBe(975);
    expect(vp.pixelHeight).toBe(2110);
    expect(vp.dpr).toBeCloseTo(2.5);
  });

  it("桌面端最高 2 倍，低分屏不降级且异常 DPR 回退 1", () => {
    expect(resolveRenderDpr(2, 1440, 900, false)).toBe(DESKTOP_MAX_RENDER_DPR);
    expect(resolveRenderDpr(3, 1440, 900, false)).toBe(2);
    expect(resolveRenderDpr(1, 1440, 900, false)).toBe(1);
    expect(resolveRenderDpr(Number.NaN, 390, 844, true)).toBe(1);
    expect(resolveRenderDpr(0, 390, 844, true)).toBe(1);
  });

  it("大屏设备受总像素预算约束且下限保持 1", () => {
    const tablet = resolveRenderDpr(3, 1024, 1366, true);
    expect(tablet).toBeGreaterThan(1);
    expect(tablet).toBeLessThan(2);
    expect(1024 * 1366 * tablet * tablet).toBeLessThanOrEqual(2_400_000 + 1);
    const huge = resolveRenderDpr(2, 3840, 2160, false);
    expect(huge).toBe(1);
  });

  it("相机缩放乘以渲染 DPR 与页面放大倍率后保持 CSS 画面比例", () => {
    expect(PAGE_SCALE).toBeCloseTo(1.2);
    const base = baseCameraZoomFor(390, 844);
    expect(base).toBeCloseTo(0.58);
    expect(cameraZoomForViewport(390, 844, 2.5)).toBeCloseTo(
      0.58 * 2.5 * PAGE_SCALE,
    );
    expect(cameraZoomForViewport(1440, 900, 2)).toBeCloseTo(
      1.08 * 2 * PAGE_SCALE,
    );
    expect(cameraZoomForViewport(390, 844, 0)).toBeCloseTo(0.58 * PAGE_SCALE);
  });

  it("小地图隐藏媒体查询同时覆盖竖屏手机与触屏横屏", () => {
    expect(MINIMAP_HIDDEN_MEDIA_QUERY).toContain("max-width: 640px");
    expect(MINIMAP_HIDDEN_MEDIA_QUERY).toContain("pointer: coarse");
  });
});

describe("虚拟摇杆死区纯逻辑", () => {
  const makeOut = (): JoystickInput => ({
    x: 0,
    y: 0,
    knobX: 0,
    knobY: 0,
    active: false,
  });

  it("死区内归零，避免轻触与拇指抖动触发移动", () => {
    const out = makeOut();
    writeJoystickInput(
      6,
      -5,
      JOYSTICK_MAX_RADIUS_PX,
      JOYSTICK_DEADZONE_PX,
      out,
    );
    expect(out).toEqual({
      x: 0,
      y: 0,
      knobX: 0,
      knobY: 0,
      active: false,
    });
    expect(JOYSTICK_DEADZONE_PX).toBeGreaterThan(0);
  });

  it("超过死区后按方向归一化并在半径处钳制为 1", () => {
    const out = makeOut();
    writeJoystickInput(0, 100, 46, 10, out);
    expect(out.active).toBe(true);
    expect(out.x).toBeCloseTo(0);
    expect(out.y).toBeCloseTo(1);
    expect(out.knobY).toBeCloseTo(46);
    writeJoystickInput(0, 28, 46, 10, out);
    expect(out.y).toBeCloseTo(0.5);
    expect(out.knobY).toBeCloseTo(28);
  });

  it("斜向输入保持方向并限制摇杆帽半径", () => {
    const out = makeOut();
    writeJoystickInput(60, 80, 46, 10, out);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1);
    expect(out.x).toBeCloseTo(0.6);
    expect(out.y).toBeCloseTo(0.8);
    expect(Math.hypot(out.knobX, out.knobY)).toBeCloseTo(46);
  });
});
