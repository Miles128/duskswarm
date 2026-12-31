/**
 * 地形动态表现与踩踏反馈的纯逻辑推导（core 层，无 Phaser / DOM）：
 * - 特殊地形（水/岩浆/毒沼/冰面/符文）上确定性撒布缓脉动叠加光斑的规格；
 * - 玩家踩在不同地形上的脚步粒子预设与配色；
 * - 光斑脉冲透明度曲线（供场景层直接复用同一波形）。
 */
import type { MapTheme, TileKind } from "./terrain";

export type TerrainGlowTextureKey =
  | "fx-burst"
  | "fx-ground-glow"
  | "fx-ground-ripple"
  | "fx-ground-bubble"
  | "fx-ground-sparkle";

export interface TerrainGlowDef {
  texture: TerrainGlowTextureKey;
  color: number;
  additive: boolean;
  /** 世界圆半径（与场景 ringScale 对应，2:1 等距椭圆） */
  radius: number;
  baseAlpha: number;
  /** 脉动角速度（弧度/秒） */
  speed: number;
}

export interface TerrainGlowSample extends TerrainGlowDef {
  /** 0..2π 相位（由格坐标哈希决定，避免同屏同步闪烁） */
  phase: number;
  /** 0.85..1.12 的尺寸抖动 */
  scaleMul: number;
}

function unitFromHash(hash: number, shift: number, mod: number): number {
  const h = (hash >>> shift) >>> 0;
  return (h % mod) / mod;
}

/**
 * 某格是否生成动态地形光斑（纯函数、确定性）：
 * 返回 null 表示该格不放置；否则返回贴图/颜色/脉动规格。
 * rune 每格必出（中心符文台）；危险/特殊地形按哈希低概率撒布，避免波点网格感。
 */
export function terrainGlowSampleFor(
  theme: MapTheme,
  kind: TileKind,
  hash: number,
): TerrainGlowSample | null {
  const roll = unitFromHash(hash, 0, 1000);
  const phase = unitFromHash(hash, 10, 628) * 0.01;
  const scaleMul = 0.85 + unitFromHash(hash, 20, 28) * 0.01;
  const make = (
    def: TerrainGlowDef,
    threshold: number,
  ): TerrainGlowSample | null =>
    roll < threshold ? { ...def, phase, scaleMul } : null;

  if (kind === "rune") {
    return make(
      {
        texture: "fx-burst",
        color:
          theme === "forge"
            ? 0xffb056
            : theme === "frost"
              ? 0xa8e4ff
              : 0xf4ce62,
        additive: true,
        radius: 0.95,
        baseAlpha: 0.5,
        speed: 2.6,
      },
      1,
    );
  }
  if (kind === "water") {
    return make(
      {
        texture: "fx-ground-ripple",
        color: theme === "frost" ? 0xc2f0ff : 0x9adcf2,
        additive: true,
        radius: 0.72,
        baseAlpha: 0.3,
        speed: 1.25,
      },
      0.15,
    );
  }
  if (kind === "lava") {
    return make(
      {
        texture: "fx-ground-glow",
        color: theme === "forge" ? 0xff8a3a : 0xff6a24,
        additive: true,
        radius: 0.85,
        baseAlpha: 0.26,
        speed: 1.85,
      },
      0.16,
    );
  }
  if (kind === "swamp") {
    return make(
      {
        texture: "fx-ground-bubble",
        color: 0xa8e05a,
        additive: false,
        radius: 0.42,
        baseAlpha: 0.42,
        speed: 1.5,
      },
      0.12,
    );
  }
  if (kind === "ice") {
    return make(
      {
        texture: "fx-ground-sparkle",
        color: 0xd8f4ff,
        additive: true,
        radius: 0.36,
        baseAlpha: 0.5,
        speed: 1.15,
      },
      0.1,
    );
  }
  return null;
}

/** 光斑脉动透明度：boosted（地形事件激活对应地形）时更亮、缩放幅度更大 */
export function terrainGlowAlpha(
  baseAlpha: number,
  wave: number,
  boosted: boolean,
): number {
  const alphaMul = boosted ? 1.55 : 1;
  return Math.min(0.95, baseAlpha * alphaMul * (0.65 + 0.35 * wave));
}

export type GroundStepPreset =
  "smoke" | "trail" | "ember" | "ice" | "spark" | "heal";

export interface GroundStepFx {
  preset: GroundStepPreset;
  color: number;
  count: number;
}

/** 踩踏地面反馈：按主题与地形返回粒子预设、颜色与单次数量（无反馈返回 null） */
export function groundStepFxFor(
  theme: MapTheme,
  kind: TileKind,
): GroundStepFx | null {
  if (kind === "water") return { preset: "trail", color: 0x9adcf0, count: 2 };
  if (kind === "lava") return { preset: "ember", color: 0xff9c46, count: 2 };
  if (kind === "ice") return { preset: "spark", color: 0xcdeeff, count: 1 };
  if (kind === "swamp") return { preset: "smoke", color: 0x9ad86a, count: 1 };
  if (kind === "grass") return { preset: "smoke", color: 0x9ac07a, count: 1 };
  if (kind === "bridge") return { preset: "smoke", color: 0xc8b090, count: 1 };
  if (kind === "path")
    return {
      preset: "smoke",
      color:
        theme === "wilds"
          ? 0xc8a878
          : theme === "frost"
            ? 0xb8cce0
            : theme === "forge"
              ? 0xb09078
              : 0xb8b0a8,
      count: 1,
    };
  if (kind === "floor")
    return {
      preset: "smoke",
      color:
        theme === "wilds"
          ? 0xa8b080
          : theme === "frost"
            ? 0xa8c0d8
            : theme === "forge"
              ? 0xa88870
              : 0x9aa0b0,
      count: 1,
    };
  return null;
}
