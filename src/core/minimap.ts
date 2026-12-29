/**
 * 小地图局部雷达与地标方向指引（纯逻辑，不访问 DOM）。
 * 像素缓冲由调用方复用，避免每次刷新分配内存。
 */
import { BALANCE } from "./balance";
import { worldDirToScreen } from "./iso";
import { listLandmarks } from "./mapgen";
import {
  inPlayableBounds,
  tileAt,
  type GameMap,
  type TileKind,
} from "./terrain";

export const MINIMAP_SIZE = BALANCE.minimap.minimapSize;
export const MINIMAP_RADIUS_TILES = BALANCE.minimap.minimapRadiusTiles;

type Rgb = readonly [number, number, number];

const SHARED_PALETTE: Partial<Record<TileKind, Rgb>> = {
  water: [62, 128, 168],
  swamp: [56, 94, 70],
  lava: [214, 82, 36],
  ice: [134, 194, 224],
  grass: [96, 132, 62],
  rune: [226, 192, 92],
  wall: [132, 128, 142],
  pillar: [156, 150, 164],
  tree: [30, 66, 40],
  path: [148, 122, 82],
  bridge: [168, 124, 72],
};

function buildPalette(theme: GameMap["theme"]): Record<TileKind, Rgb> {
  const floor: Rgb = theme === "wilds" ? [66, 88, 56] : [58, 60, 72];
  return Object.freeze({
    floor,
    water: SHARED_PALETTE.water as Rgb,
    swamp: SHARED_PALETTE.swamp as Rgb,
    lava: SHARED_PALETTE.lava as Rgb,
    ice: SHARED_PALETTE.ice as Rgb,
    grass: SHARED_PALETTE.grass as Rgb,
    rune: SHARED_PALETTE.rune as Rgb,
    wall: SHARED_PALETTE.wall as Rgb,
    pillar: SHARED_PALETTE.pillar as Rgb,
    tree: SHARED_PALETTE.tree as Rgb,
    path: SHARED_PALETTE.path as Rgb,
    bridge: SHARED_PALETTE.bridge as Rgb,
  });
}

const PALETTES: Readonly<Record<GameMap["theme"], Record<TileKind, Rgb>>> = {
  dungeon: buildPalette("dungeon"),
  wilds: buildPalette("wilds"),
  forge: buildPalette("forge"),
  frost: buildPalette("frost"),
};

/** 把以 (centerX, centerY) 为中心的局部区域写入 size×size 的 RGBA 像素缓冲 */
export function writeMinimapPixels(
  map: GameMap,
  centerX: number,
  centerY: number,
  radiusTiles: number,
  size: number,
  pixels: Uint8ClampedArray,
): void {
  if (!Number.isInteger(size) || size <= 0) {
    throw new Error(`小地图尺寸必须是正整数，实际 ${size}`);
  }
  if (!Number.isFinite(radiusTiles) || radiusTiles <= 0) {
    throw new Error(`小地图扫描半径必须大于 0，实际 ${radiusTiles}`);
  }
  if (pixels.length !== size * size * 4) {
    throw new Error(
      `小地图像素缓冲长度应为 ${size * size * 4}，实际 ${pixels.length}`,
    );
  }
  const palette = PALETTES[map.theme];
  const half = size >> 1;
  const scale = (radiusTiles * 2) / size;
  const cxTile = Math.floor(centerX);
  const cyTile = Math.floor(centerY);
  let idx = 0;
  for (let oy = 0; oy < size; oy++) {
    const wy = cyTile + Math.floor((oy - half) * scale);
    for (let ox = 0; ox < size; ox++) {
      const wx = cxTile + Math.floor((ox - half) * scale);
      if (!inPlayableBounds(map, wx, wy, 0)) {
        pixels[idx] = 14;
        pixels[idx + 1] = 18;
        pixels[idx + 2] = 18;
      } else {
        const rgb = palette[tileAt(map, wx, wy)];
        pixels[idx] = rgb[0];
        pixels[idx + 1] = rgb[1];
        pixels[idx + 2] = rgb[2];
      }
      pixels[idx + 3] = 255;
      idx += 4;
    }
  }
}

const ARROWS = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"] as const;

/** 屏幕角度（0=向右，90=向下，逆时针负值）→ 八方向箭头字符 */
export function compassArrow(angleDeg: number): string {
  const norm = ((angleDeg % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return ARROWS[idx] ?? "→";
}

export interface CompassMarker {
  id: string;
  distance: number;
  /** 屏幕方向角度（0=右，顺时针） */
  angleDeg: number;
  arrow: string;
  label: string;
}

export function compassMarkers(
  map: GameMap,
  x: number,
  y: number,
  count = 2,
): CompassMarker[] {
  const targetCount = Math.max(0, Math.floor(count));
  const out: CompassMarker[] = [];
  if (targetCount === 0 || !Number.isFinite(count)) return out;
  const nearby = listLandmarks(map, x, y, 160);
  for (const lm of nearby) {
    const distance = Math.hypot(lm.x - x, lm.y - y);
    if (distance < 3) continue;
    const screen = worldDirToScreen(lm.x - x, lm.y - y);
    const angleDeg = (Math.atan2(screen.y, screen.x) * 180) / Math.PI;
    out.push({
      id: lm.id,
      distance,
      angleDeg,
      arrow: compassArrow(angleDeg),
      label:
        lm.kind === "ruin"
          ? "古遗迹"
          : lm.kind === "altar"
            ? "古老祭坛"
            : "灵泉石环",
    });
    if (out.length >= targetCount) break;
  }
  return out;
}
