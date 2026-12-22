/**
 * 地形网格：图块类型、地图解析与校验、地形效果查询。
 * 纯逻辑，不依赖 Phaser。
 */
export type TileKind =
  "floor" | "wall" | "pillar" | "lava" | "ice" | "swamp" | "grass" | "rune";

const CHAR_TO_KIND: Record<string, TileKind> = {
  ".": "floor",
  "#": "wall",
  P: "pillar",
  "~": "lava",
  I: "ice",
  S: "swamp",
  G: "grass",
  R: "rune",
};

export interface RawMap {
  id: string;
  name: string;
  rows: string[];
  spawn: [number, number];
}

export interface GameMap {
  id: string;
  name: string;
  w: number;
  h: number;
  tiles: TileKind[];
  /** 玩家出生点（世界坐标，格中心） */
  spawn: { x: number; y: number };
}

export function parseMap(raw: RawMap): GameMap {
  const h = raw.rows.length;
  if (h < 8) throw new Error(`地图 ${raw.id}: 高度不足`);
  const w = raw.rows[0]?.length ?? 0;
  if (w < 8) throw new Error(`地图 ${raw.id}: 宽度不足`);
  const tiles: TileKind[] = [];
  for (let ty = 0; ty < h; ty++) {
    const row = raw.rows[ty] ?? "";
    if (row.length !== w)
      throw new Error(`地图 ${raw.id}: 第 ${ty} 行长度 ${row.length} ≠ ${w}`);
    for (let tx = 0; tx < w; tx++) {
      const ch = row[tx] as string;
      const kind = CHAR_TO_KIND[ch];
      if (!kind)
        throw new Error(`地图 ${raw.id}: 未知图块 "${ch}" (${tx},${ty})`);
      tiles.push(kind);
    }
  }
  const [sx, sy] = raw.spawn;
  if (sx < 0 || sy < 0 || sx >= w || sy >= h)
    throw new Error(`地图 ${raw.id}: 出生点越界`);
  const map: GameMap = {
    id: raw.id,
    name: raw.name,
    w,
    h,
    tiles,
    spawn: { x: sx + 0.5, y: sy + 0.5 },
  };
  validateSpawnSafe(map);
  return map;
}

export function isBlockedKind(kind: TileKind): boolean {
  return kind === "wall" || kind === "pillar";
}

export function tileAt(map: GameMap, tx: number, ty: number): TileKind {
  if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return "wall";
  return map.tiles[ty * map.w + tx] as TileKind;
}

export function tileAtWorld(map: GameMap, x: number, y: number): TileKind {
  return tileAt(map, Math.floor(x), Math.floor(y));
}

/** 出生点周围 3×3 必须没有阻挡 / 伤害地形 */
export function validateSpawnSafe(map: GameMap): void {
  const sx = Math.floor(map.spawn.x);
  const sy = Math.floor(map.spawn.y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const k = tileAt(map, sx + dx, sy + dy);
      if (isBlockedKind(k) || k === "lava" || k === "swamp") {
        throw new Error(
          `地图 ${map.id}: 出生点附近 (${sx + dx},${sy + dy}) 是 ${k}`,
        );
      }
    }
  }
}

export interface TerrainEffect {
  kind: TileKind;
  /** 移速倍率（1 = 不变） */
  speedMul: number;
  /** 每 0.25 秒结算的伤害 */
  dot: number;
  /** 名称，用于 HUD 提示或图鉴 */
  label: string;
}

const NO_EFFECT: Omit<TerrainEffect, "kind" | "label"> = {
  speedMul: 1,
  dot: 0,
};

const LABELS: Record<TileKind, string> = {
  floor: "石地",
  wall: "墙体",
  pillar: "石柱",
  lava: "岩浆",
  ice: "冰面",
  swamp: "毒沼",
  grass: "草丛",
  rune: "加速符文",
};

/**
 * 查询某坐标处的地形效果。
 * 玩家与普通敌人使用同一套规则；Boss 减免伤害地形并免疫减速。
 */
export function terrainEffectAt(
  map: GameMap,
  x: number,
  y: number,
  boss = false,
): TerrainEffect {
  const kind = tileAtWorld(map, x, y);
  const effect: TerrainEffect = { kind, ...NO_EFFECT, label: LABELS[kind] };
  switch (kind) {
    case "lava":
      effect.dot = boss ? 4 : 8;
      break;
    case "ice":
      effect.speedMul = boss ? 1 : 0.8;
      break;
    case "swamp":
      effect.speedMul = boss ? 1 : 0.7;
      effect.dot = boss ? 1 : 2;
      break;
    case "grass":
      effect.speedMul = 1.1;
      break;
    case "rune":
      effect.speedMul = 1.25;
      break;
    default:
      break;
  }
  return effect;
}
