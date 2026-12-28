/**
 * 美术风格与表现参数（纯逻辑，不依赖 Phaser / DOM）。
 * - 默认 v2：Blender 预渲染低模立牌 + 模块地牢贴图 + Kenney / Unity CC0 特效
 * - URL 参数 ?art=legacy 切回旧版 0x72 像素立牌与程序化墙砖；?fx=low 关闭 Bloom 并缩减特效池
 */
import { BALANCE } from "./balance";
import { isBlockedKind, tileAt, type GameMap, type TileKind } from "./terrain";

import type { MapTheme } from "./terrain";

export interface ArtStyleSpec {
  isV2: boolean;
  fxLow: boolean;
  unitOriginY: number;
  idleFrames: number;
  runOffset: number;
  runFrames: number;
  animDurRun: number;
  animDurIdle: number;
  propScale: number;
  scales: Readonly<Record<string, number>>;
  flipWhenMovingRight: boolean;
}

const V2_UNIT_SCALES: Readonly<Record<string, number>> = {
  "hero-warrior": 0.63,
  "hero-paladin": 0.62,
  "hero-mage": 0.64,
  "hero-priest": 0.63,
  "hero-hunter": 0.9,
  "hero-rogue": 0.62,
  "enemy-slime": 0.52,
  "enemy-runner": 0.58,
  "enemy-brute": 0.8,
  "enemy-spitter": 0.52,
  "enemy-charger": 0.5,
  "enemy-bulwark": 0.52,
  "enemy-bomber": 0.5,
  "enemy-weaver": 0.52,
  "enemy-frostcaster": 0.56,
  "enemy-medic": 0.54,
  "enemy-necro": 0.55,
  "enemy-nightwing": 0.58,
  "enemy-gargoyle": 0.78,
  "enemy-hurler": 0.65,
  "enemy-butcher": 0.68,
};

export function createArtStyle(isV2: boolean, fxLow: boolean): ArtStyleSpec {
  if (!isV2) {
    return {
      isV2: false,
      fxLow,
      unitOriginY: 62 / 72,
      idleFrames: 4,
      runOffset: 4,
      runFrames: 4,
      animDurRun: 0.09,
      animDurIdle: 0.28,
      propScale: 1,
      scales: {},
      flipWhenMovingRight: true,
    };
  }
  return {
    isV2: true,
    fxLow,
    unitOriginY: 124 / 144,
    idleFrames: 8,
    runOffset: 8,
    runFrames: 8,
    animDurRun: 0.062,
    animDurIdle: 0.15,
    propScale: 0.5,
    scales: V2_UNIT_SCALES,
    flipWhenMovingRight: true,
  };
}

/** 从 location.search 解析美术与特效档位 */
export function parseArtStyle(search: string): ArtStyleSpec {
  const params = new URLSearchParams(search);
  const isV2 = params.get("art") !== "legacy";
  const fxLow = params.get("fx") === "low";
  return createArtStyle(isV2, fxLow);
}

/** 单位贴图显示缩放倍数（与敌人 opts.scale 相乘） */
export function unitDisplayScale(
  spec: ArtStyleSpec,
  textureKey: string,
): number {
  return spec.scales[textureKey] ?? 1;
}

/** 立牌帧序号：行 0 为待机、行 1 为奔跑 */
export function unitAnimFrameIndex(
  spec: ArtStyleSpec,
  moving: boolean,
  frameInAnim: number,
): number {
  const count = moving ? spec.runFrames : spec.idleFrames;
  const safe = ((frameInAnim % count) + count) % count;
  return (moving ? spec.runOffset : 0) + safe;
}

export function animFrameDurationOf(
  spec: ArtStyleSpec,
  moving: boolean,
): number {
  return moving ? spec.animDurRun : spec.animDurIdle;
}

/** 屏幕水平方向 → setFlipX 值；方向接近竖直时返回 null 保持原翻转 */
export function unitFlipX(
  spec: ArtStyleSpec,
  screenDirX: number,
): boolean | null {
  if (Math.abs(screenDirX) <= 0.2) return null;
  return screenDirX > 0 ? spec.flipWhenMovingRight : !spec.flipWhenMovingRight;
}

/** 墙体贴图 key：v2 地牢混入扶壁/铁栅窗/残破墙建筑变体；新主题用各自色调墙皮 */
export function wallTextureKey(
  hash: number,
  spec: ArtStyleSpec,
  theme: MapTheme = "dungeon",
): string {
  if (theme === "wilds") return "prop-cliff";
  if (!spec.isV2) return "prop-wall";
  if (theme === "forge") {
    return ((hash % 3) + 3) % 3 === 1 ? "prop-wall-forge-1" : "prop-wall-forge";
  }
  if (theme === "frost") {
    return ((hash % 3) + 3) % 3 === 2 ? "prop-wall-frost-1" : "prop-wall-frost";
  }
  const bucket = ((hash % 5) + 5) % 5;
  if (bucket === 1) return "prop-wall-1";
  if (bucket === 3) return "prop-wall-2";
  const mix = ((hash % 19) + 19) % 19;
  if (mix === 7) return "prop-wall-buttress";
  if (mix === 9) return "prop-wall-gate";
  if (mix === 12) return "prop-wall-broken";
  return "prop-wall";
}

export function pillarTextureKey(theme: MapTheme, isV2 = true): string {
  if (theme === "wilds") return "prop-rock";
  if (!isV2 || theme === "dungeon") return "prop-pillar";
  return theme === "forge" ? "prop-pillar-forge" : "prop-pillar-frost";
}

export function treeTextureKey(hash: number, _spec?: ArtStyleSpec): string {
  const bucket = ((hash % 3) + 3) % 3;
  return bucket === 0
    ? "prop-tree-a"
    : bucket === 1
      ? "prop-tree-b"
      : "prop-tree-c";
}

export interface ExplosionVisualMode {
  texture: "fx-explosion-sheet" | "fx-burst-sheet";
  additive: boolean;
  tint: number;
}

/** 爆炸视觉分流：暖色/非冰系用原色体积火焰序列；冷色与紫色魔法用可染色加色爆闪 */
export function explosionVisualMode(
  color: number,
  slowPct: number,
): ExplosionVisualMode {
  const r = (color >> 16) & 0xff;
  const b = color & 0xff;
  if (slowPct > 0 || r < b) {
    return { texture: "fx-burst-sheet", additive: true, tint: color };
  }
  return { texture: "fx-explosion-sheet", additive: false, tint: 0xffffff };
}

/** 序列帧推进：返回当前帧号，播完返回 null */
export function flipbookFrameAt(
  elapsed: number,
  duration: number,
  frameCount: number,
): number | null {
  if (frameCount <= 0 || duration <= 0 || elapsed >= duration) return null;
  const t = Math.max(0, elapsed);
  const idx = Math.floor((t / duration) * frameCount);
  return Math.min(frameCount - 1, Math.max(0, idx));
}

/** 刀光角度（弧度）：Kenney slash_01 为下凸弧形，未旋转时凸面朝下（屏幕角 +90°） */
export function slashRotationRad(
  dirScreenDeg: number,
  progress: number,
): number {
  const p = Math.min(1, Math.max(0, progress));
  const deg = dirScreenDeg - 90 + (p - 0.5) * 56;
  return (deg * Math.PI) / 180;
}

/* ------------------------------------------------------------------ */
/* 朝向状态机、死亡倒地曲线、弹体外观与场景灯光（纯逻辑）                     */
/* ------------------------------------------------------------------ */

export const FACING_BACK_CHANGED = 1;
export const FACING_FLIP_CHANGED = 2;

export interface UnitFacingState {
  back: boolean;
  flip: boolean;
}

/**
 * 屏幕方向驱动角色朝向（带迟滞防抖动）：正面底图朝左下、背面底图朝右上。
 * 原地修改 state，返回变更位掩码（FACING_BACK_CHANGED / FACING_FLIP_CHANGED），每帧零对象分配。
 */
export function stepUnitFacing(
  state: UnitFacingState,
  screenDirX: number,
  screenDirY: number,
  spec: ArtStyleSpec,
): number {
  let changed = 0;
  if (!spec.isV2) {
    if (state.back) {
      state.back = false;
      changed |= FACING_BACK_CHANGED;
    }
  } else if (!state.back && screenDirY < -0.34) {
    state.back = true;
    changed |= FACING_BACK_CHANGED;
  } else if (state.back && screenDirY > 0.08) {
    state.back = false;
    changed |= FACING_BACK_CHANGED;
  }
  if (Math.abs(screenDirX) > 0.2) {
    const rawFlip = state.back ? screenDirX < 0 : screenDirX > 0;
    const wantFlip = spec.flipWhenMovingRight ? rawFlip : !rawFlip;
    if (state.flip !== wantFlip) {
      state.flip = wantFlip;
      changed |= FACING_FLIP_CHANGED;
    }
  }
  return changed;
}

/** 单位立牌贴图 key（v2 背面态拼 -back，legacy 或正面态用原 key） */
export function unitTextureKey(
  baseKey: string,
  backFacing: boolean,
  spec: ArtStyleSpec,
): string {
  return spec.isV2 && backFacing ? `${baseKey}-back` : baseKey;
}

/** 死亡倒地序列贴图 key（8 帧单行） */
export function deathTextureKey(baseKey: string, spec: ArtStyleSpec): string {
  return spec.isV2 ? `${baseKey}-death` : `${baseKey}`;
}

export const CORPSE_FRAMES = BALANCE.art.corpseFrames;

/** 倒地阶段帧号：fallDuration 秒后固定停在最后一帧躺地姿态 */
export function corpseFrameAt(t: number, fallDuration: number): number {
  if (fallDuration <= 0) return CORPSE_FRAMES - 1;
  const p = Math.min(1, Math.max(0, t / fallDuration));
  return Math.min(CORPSE_FRAMES - 1, Math.floor(p * CORPSE_FRAMES));
}

/** 尸体透明度：holdDuration 内保持不透明，随后 fadeDuration 内线性淡至 0 */
export function corpseAlphaAt(
  t: number,
  holdDuration: number,
  fadeDuration: number,
): number {
  if (t <= holdDuration) return 1;
  if (fadeDuration <= 0) return 0;
  return Math.max(0, 1 - (t - holdDuration) / fadeDuration);
}

export interface BulletVisualSpec {
  key: string;
  blendAdd: boolean;
  tint: number;
  scale: number;
}

/** 弹体外观映射：legacy 严格保留旧公式；v2 用高清能量球 / 预混色火球 / 金属箭刃 / 圣光十字 */
export function bulletVisualSpec(
  visual: string,
  opts: { isMage: boolean; radius: number; color: number },
  isV2: boolean,
): BulletVisualSpec {
  const legacyScale = Math.min(2.6, Math.max(0.55, opts.radius * 3.4));
  if (!isV2) {
    if (visual === "orb") {
      return {
        key: "fx-bullet",
        blendAdd: false,
        tint: opts.color,
        scale: legacyScale,
      };
    }
    if (visual === "arrow" || visual === "knife" || visual === "holy") {
      return {
        key: `fx-bullet-${visual}`,
        blendAdd: false,
        tint: opts.color,
        scale: legacyScale,
      };
    }
  }
  switch (visual) {
    case "crescent":
      return {
        key: "fx-sig-bullet-crescent",
        blendAdd: true,
        tint: opts.color,
        scale: legacyScale * 0.62,
      };
    case "ice-lance":
      return {
        key: "fx-sig-bullet-ice-lance",
        blendAdd: true,
        tint: opts.color,
        scale: legacyScale * 1.25,
      };
    case "fang":
      return {
        key: "fx-sig-bullet-fang",
        blendAdd: false,
        tint: opts.color,
        scale: legacyScale * 0.62,
      };
    case "hammer":
      return {
        key: "fx-sig-body-hammer",
        blendAdd: false,
        tint: 0xffffff,
        scale: legacyScale * 0.58,
      };
    case "shadow-orb":
      return {
        key: "fx-sig-bullet-shadow-orb",
        blendAdd: false,
        tint: opts.color,
        scale: legacyScale * 0.85,
      };
    case "bomb":
      return {
        key: "fx-sig-bullet-bomb",
        blendAdd: false,
        tint: opts.color,
        scale: legacyScale * 0.85,
      };
    case "net":
      return {
        key: "fx-sig-body-net",
        blendAdd: false,
        tint: opts.color,
        scale: legacyScale * 0.42,
      };
    case "swift-arrow":
      return {
        key: "fx-sig-bullet-swift-arrow",
        blendAdd: true,
        tint: opts.color,
        scale: legacyScale * 0.5,
      };
    case "gale-lance":
      return {
        key: "fx-sig-bullet-gale-lance",
        blendAdd: true,
        tint: opts.color,
        scale: legacyScale * 0.34,
      };
    case "fireball":
      return isV2
        ? {
            key: "fx-v2-fireball",
            blendAdd: true,
            tint: 0xffffff,
            scale: legacyScale * 0.62,
          }
        : {
            key: "fx-sig-bullet-fireball",
            blendAdd: true,
            tint: opts.color,
            scale: legacyScale * 0.8,
          };
    case "sun-spear":
      return {
        key: "fx-sig-bullet-sun-spear",
        blendAdd: true,
        tint: opts.color,
        scale: legacyScale * 0.6,
      };
    case "shield":
      return {
        key: "fx-sig-shield",
        blendAdd: true,
        tint: opts.color,
        scale: legacyScale * 0.55,
      };
    case "holy-cross":
      return {
        key: "fx-sig-body-holy-cross",
        blendAdd: true,
        tint: opts.color,
        scale: legacyScale * 0.5,
      };
    default:
      break;
  }
  if (!isV2) {
    return {
      key: visual === "orb" ? "fx-bullet" : `fx-bullet-${visual}`,
      blendAdd: false,
      tint: opts.color,
      scale: legacyScale,
    };
  }
  if (visual === "arrow") {
    return {
      key: "fx-v2-arrow",
      blendAdd: false,
      tint: opts.color,
      scale: legacyScale * 0.27,
    };
  }
  if (visual === "knife") {
    return {
      key: "fx-v2-knife",
      blendAdd: false,
      tint: opts.color,
      scale: legacyScale * 0.29,
    };
  }
  if (visual === "holy") {
    return {
      key: "fx-v2-holy",
      blendAdd: true,
      tint: opts.color,
      scale: legacyScale * 0.5,
    };
  }
  if (opts.isMage) {
    return {
      key: "fx-v2-fireball",
      blendAdd: true,
      tint: 0xffffff,
      scale: legacyScale * 0.56,
    };
  }
  return {
    key: "fx-v2-orb",
    blendAdd: true,
    tint: opts.color,
    scale: legacyScale * 0.44,
  };
}

/** 火把暖光呼吸闪烁系数（约 0.86–1.14，确定性） */
export function torchFlicker(time: number, phase: number): number {
  return (
    1 +
    0.08 * Math.sin(time * 7.3 + phase) +
    0.06 * Math.sin(time * 13.1 + phase * 1.7)
  );
}

/** 开始页展示台锚点在视口中的屏幕坐标：宽屏放右侧空舞台，窄屏居中偏上 */
export function showcaseScreenAnchor(
  viewW: number,
  viewH: number,
): { x: number; y: number } {
  if (viewW >= 1100) {
    return { x: viewW * 0.8, y: viewH * 0.62 };
  }
  return { x: viewW * 0.5, y: viewH * 0.42 };
}

/* ------------------------------------------------------------------ */
/* 火盆选点与展示台镜头（纯逻辑，不依赖 Phaser）                             */
/* ------------------------------------------------------------------ */

export interface TorchSpot {
  x: number;
  y: number;
  phase: number;
}

function torchHash(tx: number, ty: number): number {
  let h = (tx * 374761393 + ty * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * 石柱旁火盆选点（纯函数、确定性）：挑一部分石柱（哈希偶数）旁的非阻挡 floor 邻格落脚，
 * 火盆不占用新碰撞格，只作地面装饰立牌与暖光池中心。
 */
export function pickTorchSpots(map: GameMap, maxCount: number): TorchSpot[] {
  const spots: TorchSpot[] = [];
  if (maxCount <= 0) return spots;
  const dirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  for (let ty = 2; ty < map.h - 2 && spots.length < maxCount; ty++) {
    for (let tx = 2; tx < map.w - 2 && spots.length < maxCount; tx++) {
      if (tileAt(map, tx, ty) !== "pillar") continue;
      const h = torchHash(tx, ty);
      if (h % 2 !== 0) continue;
      for (const [dx, dy] of dirs) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (tileAt(map, nx, ny) !== "floor") continue;
        if (isBlockedKind(tileAt(map, nx, ny))) continue;
        spots.push({
          x: nx + 0.5 - dx * 0.22,
          y: ny + 0.5 - dy * 0.22,
          phase: ((h >>> 8) % 628) / 100,
        });
        break;
      }
    }
  }
  return spots;
}

/** 相机缩放 zoom 下，要让场景点 (sceneX, sceneY) 落在视口 (targetSX, targetSY) 时相机中心的世界坐标 */
export function cameraCenterForScreenPoint(
  sceneX: number,
  sceneY: number,
  targetSX: number,
  targetSY: number,
  viewW: number,
  viewH: number,
  zoom: number,
): { x: number; y: number } {
  const z = Math.max(zoom, 0.01);
  return {
    x: sceneX - (targetSX - viewW / 2) / z,
    y: sceneY - (targetSY - viewH / 2) / z,
  };
}

/** 火盆可放置的地面邻格：普通地面、草地、符文格（排除岩浆/毒沼/冰面/水面与阻挡格） */
export function isBrazierNeighborGround(kind: TileKind): boolean {
  return (
    kind === "floor" || kind === "grass" || kind === "rune" || kind === "path"
  );
}

/**
 * 玩家周围环扫选火盆点（原地写入预分配的 out，返回数量，零数组分配）：
 * 在石柱 / 荒野立石旁的非阻挡地面邻格放装饰火盆，兼容有限与无限地图流式邻域。
 */
export function collectTorchSpotsNear(
  map: GameMap,
  px: number,
  py: number,
  radius: number,
  maxCount: number,
  out: TorchSpot[],
): number {
  const ptx = Math.floor(px);
  const pty = Math.floor(py);
  const cap = Math.min(maxCount, out.length);
  let n = 0;
  const dirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  for (let ring = 0; ring <= radius && n < cap; ring++) {
    for (let dy = -ring; dy <= ring && n < cap; dy++) {
      for (let dx = -ring; dx <= ring && n < cap; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        if (dx * dx + dy * dy > radius * radius) continue;
        const tx = ptx + dx;
        const ty = pty + dy;
        if (tileAt(map, tx, ty) !== "pillar") continue;
        const h = torchHash(tx, ty);
        if (h % 3 !== 0) continue;
        for (const [odx, ody] of dirs) {
          const nx = tx + odx;
          const ny = ty + ody;
          const kind = tileAt(map, nx, ny);
          if (!isBrazierNeighborGround(kind) || isBlockedKind(kind)) continue;
          const slot = out[n];
          if (!slot) break;
          slot.x = nx + 0.5 - odx * 0.2;
          slot.y = ny + 0.5 - ody * 0.2;
          slot.phase = ((h >>> 8) % 628) / 100;
          n++;
          break;
        }
      }
    }
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* 主题皮肤、状态法阵、攻击动作与元素图标纯逻辑                            */
/* ------------------------------------------------------------------ */

const FORGE_GROUND_MAP: Readonly<Record<string, string>> = {
  "tile-floor": "tile-forge-floor",
  "tile-floor-v1": "tile-forge-floor-v1",
  "tile-floor-v2": "tile-forge-floor-v2",
  "tile-floor-v3": "tile-forge-floor-v3",
  "tile-lava": "tile-forge-lava",
  "tile-lava-v1": "tile-forge-lava-v1",
  "tile-rune": "tile-forge-rune",
};

const FROST_GROUND_MAP: Readonly<Record<string, string>> = {
  "tile-floor": "tile-frost-floor",
  "tile-floor-v1": "tile-frost-floor-v1",
  "tile-floor-v2": "tile-frost-floor-v2",
  "tile-floor-v3": "tile-frost-floor-v3",
  "tile-ice": "tile-frost-ice",
  "tile-ice-v1": "tile-frost-ice-v1",
  "tile-rune": "tile-frost-rune",
};

/** 地面分块贴图 key 按主题换肤（legacy 或非换肤地块原样返回 baseKey） */
export function themeGroundTextureKey(
  baseKey: string,
  theme: MapTheme,
  isV2: boolean,
): string {
  if (!isV2) return baseKey;
  if (theme === "forge") return FORGE_GROUND_MAP[baseKey] ?? baseKey;
  if (theme === "frost") return FROST_GROUND_MAP[baseKey] ?? baseKey;
  return baseKey;
}

/** v2 地面无缝底纹贴图 key（1280×640，与 16×16 格分块 1:1 对齐） */
export function groundBaseTextureKey(theme: MapTheme): string {
  return `ground-${theme}-base`;
}

/** 新生成地面材质的屏幕平铺周期（640×320，与 toScreen 的 2:1 周期严格对应） */
export const GROUND_MAT_PERIOD_W = BALANCE.art.groundMatPeriodW;
export const GROUND_MAT_PERIOD_H = BALANCE.art.groundMatPeriodH;

export function groundFloorMaterialKey(theme: MapTheme): string {
  if (theme === "wilds") return "mat-meadow-wilds";
  return `mat-floor-${theme}`;
}

export const GROUND_MATERIAL_TEXTURES: readonly string[] = [
  "mat-floor-dungeon",
  "mat-floor-forge",
  "mat-floor-frost",
  "mat-meadow-wilds",
  "mat-grass-wilds",
  "mat-path-wilds",
  "mat-mud-wilds",
  "mat-abyss",
  "mat-lava",
  "mat-ice",
  "mat-water",
  "mat-swamp",
  "rune-mandala",
  "bridge-plank",
];

export const GROUND_DECAL_ORIGIN_Y: Readonly<Record<string, number>> = {
  "gd-rubble-a": 0.9318,
  "gd-rubble-b": 0.9375,
  "gd-candle-a": 0.925,
  "gd-candle-b": 0.9375,
  "gd-tuft-a": 0.925,
  "gd-tuft-b": 0.9318,
  "gd-flower-a": 0.9286,
  "gd-fern": 0.9211,
  "gd-lily": 0.9,
};

export const GROUND_DECAL_TEXTURES: readonly string[] = Object.keys(
  GROUND_DECAL_ORIGIN_Y,
);

export interface GroundDecalPick {
  key: string;
  originY: number;
  scale: number;
}

/**
 * 地面低矮装饰贴花选择（纯函数）：装饰向墙根/草丛集中，房间中央保持干净便于战斗读图。
 * h 为确定性哈希（0..2^32-1），roll 取 h%1000、变体取 (h>>>10)%100。
 */
export function groundDecalPick(
  theme: MapTheme,
  kind: TileKind,
  nearWall: boolean,
  h: number,
): GroundDecalPick | null {
  const roll = ((h % 1000) + 1000) % 1000;
  const variant = (((h >>> 10) % 100) + 100) % 100;
  const scale = 0.88 + ((h >>> 18) & 7) * 0.04;
  const make = (key: string): GroundDecalPick => ({
    key,
    originY: GROUND_DECAL_ORIGIN_Y[key] ?? 0.93,
    scale,
  });

  if (kind === "grass") {
    if (roll < 245) return make(variant < 55 ? "gd-tuft-a" : "gd-tuft-b");
    if (theme === "wilds" && roll >= 245 && roll < 275)
      return make("gd-flower-a");
    return null;
  }
  if (kind === "water") {
    if (theme === "wilds" && roll < 45) return make("gd-lily");
    return null;
  }
  if (kind === "floor") {
    if (theme === "wilds") {
      if (roll < 30) return make("gd-flower-a");
      if (roll < 68) return make(variant < 50 ? "gd-tuft-a" : "gd-fern");
      if (roll >= 960) return make("gd-tuft-b");
      return null;
    }
    if (nearWall) {
      if (roll < 18) return make(variant < 52 ? "gd-candle-b" : "gd-candle-a");
      if (roll < 50) return make(variant < 50 ? "gd-rubble-a" : "gd-rubble-b");
      return null;
    }
    if (roll >= 992) return make("gd-rubble-a");
    return null;
  }
  return null;
}

/** v2 自动拼接图集单帧尺寸：中央 80×40 菱形 + 四周 16×8 溢出余量 */
export const AUTOTILE_FRAME_W = BALANCE.art.autotileFrameW;
export const AUTOTILE_FRAME_H = BALANCE.art.autotileFrameH;
/** 按 (tx&1, ty&1) 奇偶拆分的无缝变体数 */
export const AUTOTILE_VARIANTS = BALANCE.art.autotileVariants;

/** 地形格对应的无缝变体编号（与贴图生成脚本的 2×2 世界周期一致） */
export function autotileVariantIndex(tx: number, ty: number): number {
  return (tx & 1) | ((ty & 1) << 1);
}

/** 自动拼接图集变体 key（v0 为不带后缀的基础 key） */
export function autotileSheetKey(baseKey: string, variant: number): string {
  const v = Math.max(0, Math.floor(variant));
  return v === 0 ? baseKey : `${baseKey}-v${v}`;
}

const WILDS_AUTOTILE_KIND: Partial<Record<TileKind, string>> = {
  grass: "grass",
  swamp: "mud",
  water: "water",
  path: "path",
  bridge: "bridge",
  rune: "rune",
};

const DUNGEON_AUTOTILE_KINDS: ReadonlySet<TileKind> = new Set([
  "lava",
  "ice",
  "swamp",
  "grass",
  "rune",
]);

/**
 * v2 地形自动拼接贴图集 key（16 帧，每帧 80×40，帧号 = 四邻同地形掩码）。
 * 无对应图集时返回 null，由调用方回退到单格贴图。
 */
export function groundAutotileSheetKey(
  kind: TileKind,
  theme: MapTheme,
): string | null {
  if (theme === "wilds") {
    const sub = WILDS_AUTOTILE_KIND[kind];
    return sub ? `ground-wilds-${sub}` : null;
  }
  if (theme === "dungeon") {
    return DUNGEON_AUTOTILE_KINDS.has(kind) ? `ground-dungeon-${kind}` : null;
  }
  if (theme === "forge") {
    if (kind === "lava" || kind === "rune") return `ground-forge-${kind}`;
    return null;
  }
  if (theme === "frost") {
    if (kind === "ice" || kind === "rune") return `ground-frost-${kind}`;
    return null;
  }
  return null;
}

/** 四邻同地形掩码：N=1 / E=2 / S=4 / W=8（对应贴图集 16 帧） */
export function autotileMask(
  same: (dx: number, dy: number) => boolean,
): number {
  let mask = 0;
  if (same(0, -1)) mask |= 1;
  if (same(1, 0)) mask |= 2;
  if (same(0, 1)) mask |= 4;
  if (same(-1, 0)) mask |= 8;
  return mask;
}

/** 不同地图主题的镜头背景底色（深暗沉稳底色，衬托石台与地面材质，不外溢刺眼荧光） */
export function cameraBgColorForTheme(theme: MapTheme): string {
  if (theme === "forge") return "#241913";
  if (theme === "frost") return "#131d28";
  if (theme === "wilds") return "#17221a";
  return "#171b24";
}

/** 画面调色矩阵参数（Phaser ColorMatrix：brightness 倍数 / saturate 增量档位 / contrast 增量档位） */
export interface ColorGradeSpec {
  brightness: number;
  saturation: number;
  contrast: number;
}

/** 优雅低饱和调色：微提亮、克制饱和度与轻对比，保留材质笔触与技能高光（沿用原常量名兼容） */
export const DOPAMINE_COLOR_GRADE: Readonly<ColorGradeSpec> = {
  brightness: 1.03,
  saturation: 0.12,
  contrast: 0.08,
};

/** 是否启用画面调色（?fx=low 关闭后处理时返回 null，保持原生贴图观感） */
export function colorGradeForFx(fxLow: boolean): ColorGradeSpec | null {
  return fxLow ? null : DOPAMINE_COLOR_GRADE;
}

/** 主题常驻环境微粒预设（forge 飘火星余烬，frost 飘细碎冰晶） */
export function ambientThemeMoteKind(theme: MapTheme): "ember" | "ice" | null {
  if (theme === "forge") return "ember";
  if (theme === "frost") return "ice";
  return null;
}

export type StatusRingKind = "slow" | "windup" | "treasure" | "affix";

/** 脚下状态法阵环优先级（与旧整只染色优先级一致）：减速 > 蓄力 > 斥候金 > 词缀 */
export function enemyStatusRingKind(
  slowTimer: number,
  chargerWindup: boolean,
  treasure: boolean,
  hasAffix: boolean,
): StatusRingKind | null {
  if (slowTimer > 0) return "slow";
  if (chargerWindup) return "windup";
  if (treasure) return "treasure";
  if (hasAffix) return "affix";
  return null;
}

/** 状态法阵环呼吸/脉冲系数（蓄力脉冲更快更急） */
export function statusRingPulse(timeSec: number, kind: StatusRingKind): number {
  if (kind === "windup") {
    return 0.72 + 0.28 * Math.sin(timeSec * 18) ** 2;
  }
  return 0.72 + 0.22 * Math.sin(timeSec * 4.5) ** 2;
}

export const ATTACK_FRAMES = BALANCE.art.attackFrames;

/** 单次攻击序列帧号（8 帧单向播放，末帧保持到播完） */
export function attackFrameAt(elapsed: number, duration: number): number {
  if (duration <= 0) return ATTACK_FRAMES - 1;
  const p = Math.min(1, Math.max(0, elapsed / duration));
  return Math.min(ATTACK_FRAMES - 1, Math.floor(p * ATTACK_FRAMES));
}

/** 攻击序列贴图 key（仅 v2 启用独立 attack sheet） */
export function attackTextureKey(baseKey: string, isV2: boolean): string {
  return isV2 ? `${baseKey}-attack` : baseKey;
}

import { SKILL_SIGNATURES } from "./skillVisuals";

const SKILL_ACCENT_MAP: Readonly<Record<string, string>> = {
  charge: "#ff8a3d",
  thunderclap: "#38bdf8",
  frostbolt: "#4cc3ff",
  "frost-nova": "#22d3ee",
  "serpent-sting": "#4ade80",
  volley: "#f59e0b",
  "fan-of-knives": "#a78bfa",
  shadowstep: "#9333ea",
  "shadow-word-pain": "#c026d3",
  "power-word-shield": "#0ea5e9",
  judgement: "#eab308",
  "holy-shield": "#f59e0b",
  meteor: "#ff5a36",
  "storm-orb": "#06b6d4",
  "blade-ring": "#fb923c",
  "venom-nova": "#65d926",
  "holy-fan": "#eab308",
  "arcane-barrier": "#6366f1",
};

/** 可学习技能的专属元素强调色（用于升级卡与 HUD 技能栏图标染色） */
export function skillElementAccent(skillId: string): string {
  const fixed = SKILL_SIGNATURES[skillId]?.accent ?? SKILL_ACCENT_MAP[skillId];
  if (fixed) return fixed;
  if (skillId.includes("frost") || skillId.includes("ice")) return "#38bdf8";
  if (skillId.includes("fire") || skillId.includes("meteor")) return "#ff5a36";
  if (skillId.includes("holy")) return "#eab308";
  if (skillId.includes("shadow")) return "#9333ea";
  if (skillId.includes("venom") || skillId.includes("poison")) return "#65d926";
  return "#f59e0b";
}

/** 卡牌图标的元素染色（仅新技能卡染色；属性/精研卡返回 null 保留稀有度配色） */
export function cardIconAccentColor(cardId: string): string | null {
  if (!cardId.startsWith("skill-")) return null;
  return skillElementAccent(cardId.slice("skill-".length));
}
