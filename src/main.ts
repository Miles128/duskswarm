import Phaser from "phaser";
import "./style.css";
import { BootScene } from "./scenes/BootScene";
import { GameScene } from "./scenes/GameScene";
import {
  PAGE_SCALE,
  TOUCH_DEVICE_MEDIA_QUERY,
  resolveRenderViewport,
  type RenderViewport,
} from "./core/viewport";

function isTouchDevice(): boolean {
  const coarse =
    typeof window.matchMedia === "function" &&
    window.matchMedia(TOUCH_DEVICE_MEDIA_QUERY).matches;
  const touchPoints =
    typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || touchPoints;
}

function readViewport(): RenderViewport {
  const host = document.getElementById("game");
  const cssWidth =
    host?.clientWidth ||
    window.innerWidth ||
    document.documentElement.clientWidth ||
    1;
  const cssHeight =
    host?.clientHeight ||
    window.innerHeight ||
    document.documentElement.clientHeight ||
    1;
  return resolveRenderViewport(
    window.devicePixelRatio || 1,
    cssWidth,
    cssHeight,
    isTouchDevice(),
  );
}

// 取消移动端页面缩放（iOS Safari 会忽略 user-scalable=no，需显式拦截手势与多指触摸）
function lockPageZoom(): void {
  const prevent = (ev: Event): void => ev.preventDefault();
  document.addEventListener("gesturestart", prevent, { passive: false });
  document.addEventListener("gesturechange", prevent, { passive: false });
  document.addEventListener("gestureend", prevent, { passive: false });
  document.addEventListener(
    "touchstart",
    (ev) => {
      if (ev.touches.length > 1) ev.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener(
    "touchmove",
    (ev) => {
      if (ev.touches.length > 1) ev.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener("dblclick", prevent, { passive: false });
  window.addEventListener(
    "wheel",
    (ev) => {
      if (ev.ctrlKey) ev.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener("contextmenu", (ev) => {
    if (ev.target instanceof Element && ev.target.closest("#game, #hud")) {
      ev.preventDefault();
    }
  });
}

lockPageZoom();

// DOM 覆盖层与 CSS 视口单位共用同一页面放大倍率（#ui 以 1/PAGE_SCALE 布局后整体缩放）
document.documentElement.style.setProperty("--page-scale", String(PAGE_SCALE));
document.documentElement.style.setProperty(
  "--page-inv",
  String(1 / PAGE_SCALE),
);

const initialViewport = readViewport();

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#0a0a0f",
  scale: {
    // NONE + zoom：画布 backing store 按 DPR 放大，CSS 尺寸仍为视口像素，避免高分屏发虚
    mode: Phaser.Scale.NONE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: initialViewport.pixelWidth,
    height: initialViewport.pixelHeight,
    zoom: 1 / initialViewport.dpr,
  },
  render: {
    antialias: true,
    roundPixels: false,
  },
  scene: [BootScene, GameScene],
};

declare global {
  interface Window {
    __DUSKSWARM__?: Phaser.Game;
  }
}

const game = new Phaser.Game(config);
window.__DUSKSWARM__ = game;

let lastViewportKey = `${initialViewport.pixelWidth}x${initialViewport.pixelHeight}@${initialViewport.dpr}`;

function applyViewport(): void {
  const vp = readViewport();
  const key = `${vp.pixelWidth}x${vp.pixelHeight}@${vp.dpr}`;
  if (key === lastViewportKey) return;
  lastViewportKey = key;
  game.scale.zoom = 1 / vp.dpr;
  game.scale.resize(vp.pixelWidth, vp.pixelHeight);
}

window.addEventListener("resize", applyViewport);
window.addEventListener("orientationchange", () => {
  window.setTimeout(applyViewport, 80);
});
window.visualViewport?.addEventListener("resize", applyViewport);
