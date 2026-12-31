/**
 * 移动端渲染清晰度、镜头缩放与虚拟摇杆输入的纯逻辑（不访问 DOM / Phaser）。
 * 画布按设备像素比放大 backing store 以消除 iOS/Android 高分屏的整屏放大发虚，
 * 同时用像素预算限制最高档位，避免中低端手机 GPU 被填满。
 */

export const MOBILE_MAX_RENDER_DPR = 2.5;
export const MOBILE_MAX_RENDER_PIXELS = 2_400_000;
export const DESKTOP_MAX_RENDER_DPR = 2;
export const DESKTOP_MAX_RENDER_PIXELS = 5_200_000;

/** 页面整体放大倍率：DOM 覆盖层与游戏世界镜头共用，所有页面元素统一放大 20% */
export const PAGE_SCALE = 1.2;

/** 手机竖屏（含窄屏）与触屏横屏隐藏小地图的媒体查询，CSS 与 ui.ts 共用 */
export const MINIMAP_HIDDEN_MEDIA_QUERY =
  "(max-width: 640px), (hover: none) and (pointer: coarse) and (max-height: 520px)";

/** 触屏设备（手机 / 平板）判定媒体查询 */
export const TOUCH_DEVICE_MEDIA_QUERY = "(pointer: coarse), (hover: none)";

export interface RenderViewport {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  pixelWidth: number;
  pixelHeight: number;
}

/** 计算实际使用的渲染像素比：上限受限且受总像素预算约束，最低 1 保证不降级到模糊 */
export function resolveRenderDpr(
  devicePixelRatio: number,
  cssWidth: number,
  cssHeight: number,
  mobile: boolean,
): number {
  const raw =
    Number.isFinite(devicePixelRatio) && devicePixelRatio > 0
      ? devicePixelRatio
      : 1;
  const maxDpr = mobile ? MOBILE_MAX_RENDER_DPR : DESKTOP_MAX_RENDER_DPR;
  const maxPixels = mobile
    ? MOBILE_MAX_RENDER_PIXELS
    : DESKTOP_MAX_RENDER_PIXELS;
  const area = Math.max(1, cssWidth * cssHeight);
  const budgetDpr = Math.sqrt(maxPixels / area);
  return Math.max(1, Math.min(raw, maxDpr, budgetDpr));
}

/** 由 CSS 视口与设备 DPR 推导画布 backing store 尺寸 */
export function resolveRenderViewport(
  devicePixelRatio: number,
  cssWidth: number,
  cssHeight: number,
  mobile: boolean,
): RenderViewport {
  const w = Math.max(1, cssWidth);
  const h = Math.max(1, cssHeight);
  const dpr = resolveRenderDpr(devicePixelRatio, w, h, mobile);
  return {
    cssWidth: Math.round(w),
    cssHeight: Math.round(h),
    dpr,
    pixelWidth: Math.max(1, Math.round(w * dpr)),
    pixelHeight: Math.max(1, Math.round(h * dpr)),
  };
}

/** 以 CSS 像素为基准的镜头缩放（与原桌面逻辑一致） */
export function baseCameraZoomFor(cssWidth: number, cssHeight: number): number {
  const w = Math.max(1, cssWidth);
  const h = Math.max(1, cssHeight);
  return Math.min(1.08, Math.max(0.58, Math.min(w / 1150, h / 700)));
}

/** 实际相机缩放需乘以渲染 DPR 与页面整体放大倍率，使世界在 CSS 画面中按 PAGE_SCALE 放大 */
export function cameraZoomForViewport(
  cssWidth: number,
  cssHeight: number,
  renderDpr: number,
): number {
  const dpr = Number.isFinite(renderDpr) && renderDpr > 0 ? renderDpr : 1;
  return baseCameraZoomFor(cssWidth, cssHeight) * dpr * PAGE_SCALE;
}

export const JOYSTICK_MAX_RADIUS_PX = 46;
export const JOYSTICK_DEADZONE_PX = 10;

export interface JoystickInput {
  /** 归一化移动向量（死区内为 0） */
  x: number;
  y: number;
  /** 摇杆帽视觉偏移（像素，已限制在最大半径内） */
  knobX: number;
  knobY: number;
  active: boolean;
}

/** 写入预分配的摇杆输出对象：死区内归零、超出半径钳制、径向死区后重新归一化 */
export function writeJoystickInput(
  dx: number,
  dy: number,
  maxRadius: number,
  deadzone: number,
  out: JoystickInput,
): void {
  const len = Math.hypot(dx, dy);
  if (
    !Number.isFinite(len) ||
    len <= deadzone ||
    maxRadius <= deadzone ||
    maxRadius <= 0
  ) {
    out.x = 0;
    out.y = 0;
    out.knobX = 0;
    out.knobY = 0;
    out.active = false;
    return;
  }
  const clamped = Math.min(len, maxRadius);
  const knobScale = clamped / len;
  out.knobX = dx * knobScale;
  out.knobY = dy * knobScale;
  const magnitude = (clamped - deadzone) / (maxRadius - deadzone);
  out.x = (dx / len) * magnitude;
  out.y = (dy / len) * magnitude;
  out.active = true;
}
