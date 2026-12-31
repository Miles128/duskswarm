import { BALANCE } from "./balance";
/**
 * 地形网格：图块类型、地图解析与校验、地形效果查询。
 * 纯逻辑，不依赖 Phaser。
 */
export type TileKind =
  | "floor"
  | "wall"
  | "pillar"
  | "lava"
  | "ice"
  | "swamp"
  | "grass"
  | "rune"
  | "tree"
  | "water"
  | "path"
  | "bridge";

export type MapTheme = "dungeon" | "wilds" | "forge" | "frost";
export type MapMode = "bounded" | "infinite";

/** 建筑用途：封闭体（保留兼容）/ 可进入开放建筑 / 可进入小屋 / 单口宝库 / 地标建筑 / 纯装饰 */
export type StructureRole =
  "sealed" | "open" | "house" | "vault" | "landmark" | "decor";

/** 单个建筑/结构的多格元数据（同一建筑所有格共享同一对象） */
export interface MapStructure {
  id: string;
  kind: string;
  role: StructureRole;
  /** 是否绘制屋顶（封闭体与可进入小屋为 true，开放建筑/残垣为 false） */
  roofed: boolean;
  /** 世界格包围盒（左下角为最小坐标） */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 世界中心（格坐标） */
  cx: number;
  cy: number;
  /** 外观变体（0..3，用于墙皮/屋顶染色） */
  variant: number;
  /** 可进入建筑的门格（世界格坐标，门宽 2 格） */
  doors: readonly { readonly x: number; readonly y: number }[];
  /** 可进入小屋的室内宝箱落点（世界格中心坐标） */
  chestSpot?: { readonly x: number; readonly y: number };
}

export interface InfiniteTileSource {
  tileAt(tx: number, ty: number): TileKind;
  /** 建筑元数据侧通道：非建筑格返回 null */
  structureAt?(tx: number, ty: number): MapStructure | null;
  /** 返回与矩形相交的建筑（去重） */
  listStructures?(
    minTx: number,
    minTy: number,
    maxTx: number,
    maxTy: number,
  ): MapStructure[];
}

const CHAR_TO_KIND: Record<string, TileKind> = {
  ".": "floor",
  "#": "wall",
  P: "pillar",
  "~": "lava",
  I: "ice",
  S: "swamp",
  G: "grass",
  R: "rune",
  T: "tree",
  W: "water",
  D: "path",
  B: "bridge",
};

export interface RawMap {
  id: string;
  name: string;
  rows: string[];
  spawn: [number, number];
  theme?: MapTheme;
  mode?: MapMode;
  mapSeed?: number;
}

export interface GameMap {
  id: string;
  name: string;
  w: number;
  h: number;
  tiles: TileKind[];
  /** 玩家出生点（世界坐标，格中心） */
  spawn: { x: number; y: number };
  theme: MapTheme;
  mode: MapMode;
  /** 无限模式的数据块源；有限模式为 null */
  source: InfiniteTileSource | null;
  /** 地表变体与摆件视觉哈希种子（不影响玩法 RNG） */
  mapSeed: number;
}

const MAP_THEMES: readonly MapTheme[] = ["dungeon", "wilds", "forge", "frost"];

export function parseMap(raw: RawMap): GameMap {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.rows)) {
    throw new Error("地图数据缺少有效 rows");
  }
  const h = raw.rows.length;
  if (h < 8) throw new Error(`地图 ${raw.id}: 高度不足`);
  if (typeof raw.rows[0] !== "string") {
    throw new Error(`地图 ${raw.id}: 第 0 行必须是字符串`);
  }
  const w = raw.rows[0].length;
  if (w < 8) throw new Error(`地图 ${raw.id}: 宽度不足`);
  const tiles: TileKind[] = [];
  for (let ty = 0; ty < h; ty++) {
    const row = raw.rows[ty] as unknown;
    if (typeof row !== "string") {
      throw new Error(`地图 ${raw.id}: 第 ${ty} 行不是字符串`);
    }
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
  const sx: unknown = Array.isArray(raw.spawn) ? raw.spawn[0] : undefined;
  const sy: unknown = Array.isArray(raw.spawn) ? raw.spawn[1] : undefined;
  if (
    typeof sx !== "number" ||
    typeof sy !== "number" ||
    !Number.isInteger(sx) ||
    !Number.isInteger(sy) ||
    sx < 0 ||
    sy < 0 ||
    sx >= w ||
    sy >= h
  )
    throw new Error(`地图 ${raw.id}: 出生点越界`);
  if (raw.theme !== undefined && !MAP_THEMES.includes(raw.theme)) {
    throw new Error(`地图 ${raw.id}: 未知主题 ${String(raw.theme)}`);
  }
  if (
    raw.mode !== undefined &&
    raw.mode !== "bounded" &&
    raw.mode !== "infinite"
  ) {
    throw new Error(`地图 ${raw.id}: 未知地图模式 ${String(raw.mode)}`);
  }
  const map: GameMap = {
    id: raw.id,
    name: raw.name,
    w,
    h,
    tiles,
    spawn: { x: sx + 0.5, y: sy + 0.5 },
    theme: raw.theme ?? "dungeon",
    mode: raw.mode ?? "bounded",
    source: null,
    mapSeed: raw.mapSeed ?? 0,
  };
  validateSpawnSafe(map);
  return map;
}

/** 阻挡移动的图块：墙体 / 石柱 / 树木 / 深水 */
export function isBlockedKind(kind: TileKind): boolean {
  return (
    kind === "wall" || kind === "pillar" || kind === "tree" || kind === "water"
  );
}

/** 阻挡弹道的图块：墙体 / 石柱 / 树木（弹道可越过水面） */
export function blocksProjectile(kind: TileKind): boolean {
  return kind === "wall" || kind === "pillar" || kind === "tree";
}

export function isInfiniteMap(map: GameMap): boolean {
  return map.mode === "infinite" && map.source !== null;
}

export function tileAt(map: GameMap, tx: number, ty: number): TileKind {
  if (isInfiniteMap(map) && map.source) {
    return map.source.tileAt(Math.floor(tx), Math.floor(ty));
  }
  if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return "wall";
  return map.tiles[ty * map.w + tx] as TileKind;
}

/** 查询 (tx,ty) 所属建筑；有限地图或非建筑格返回 null */
export function structureAt(
  map: GameMap,
  tx: number,
  ty: number,
): MapStructure | null {
  if (!isInfiniteMap(map) || !map.source?.structureAt) return null;
  return map.source.structureAt(Math.floor(tx), Math.floor(ty));
}

/** 查询与矩形相交的建筑列表（无则返回空数组） */
export function listStructuresInRect(
  map: GameMap,
  minTx: number,
  minTy: number,
  maxTx: number,
  maxTy: number,
): MapStructure[] {
  if (!isInfiniteMap(map) || !map.source?.listStructures) return [];
  return map.source.listStructures(
    Math.floor(minTx),
    Math.floor(minTy),
    Math.floor(maxTx),
    Math.floor(maxTy),
  );
}

/** 点（世界格坐标）是否位于建筑包围盒内部（用于判断玩家进入小屋） */
export function structureContainsPoint(
  structure: MapStructure,
  x: number,
  y: number,
): boolean {
  return (
    x >= structure.x &&
    y >= structure.y &&
    x < structure.x + structure.w &&
    y < structure.y + structure.h
  );
}

/** 小屋宝箱档次：大一点的小屋每 5 座有 1 座出黄金宝箱，其余为白银宝箱 */
export function houseChestTierFor(structure: MapStructure): "silver" | "gold" {
  return structure.role === "house" &&
    structure.w * structure.h >= 30 &&
    structure.variant % 5 === 0
    ? "gold"
    : "silver";
}

export function inPlayableBounds(
  map: GameMap,
  x: number,
  y: number,
  margin = 0,
): boolean {
  if (isInfiniteMap(map)) return true;
  return (
    x >= margin && y >= margin && x <= map.w - margin && y <= map.h - margin
  );
}

export function clampMapX(map: GameMap, x: number, margin = 1): number {
  if (isInfiniteMap(map)) return x;
  return Math.min(Math.max(x, margin), map.w - margin);
}

export function clampMapY(map: GameMap, y: number, margin = 1): number {
  if (isInfiniteMap(map)) return y;
  return Math.min(Math.max(y, margin), map.h - margin);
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
  /** 是否阻挡移动（深水 / 墙体 / 石柱 / 树木） */
  blocked: boolean;
  /** 名称，用于 HUD 提示或图鉴 */
  label: string;
}

/** 踩上加速符文获得的限时移速倍率与持续秒数 */
export const RUNE_SPEED_MUL = BALANCE.terrain.runeSpeedMul;
export const RUNE_SPEED_DURATION = BALANCE.terrain.runeSpeedDuration;

const LABELS: Record<TileKind, string> = {
  floor: "石地",
  wall: "墙体",
  pillar: "石柱",
  lava: "岩浆",
  ice: "冰面",
  swamp: "毒沼",
  grass: "草丛",
  rune: "加速符文",
  tree: "树木",
  water: "深水",
  path: "土路",
  bridge: "木桥",
};

/**
 * 查询某坐标处的地形效果。
 * 玩家与普通敌人使用同一套规则；Boss 减免伤害地形并免疫减速。
 */
const TERRAIN_KINDS: readonly TileKind[] = [
  "floor",
  "wall",
  "pillar",
  "lava",
  "ice",
  "swamp",
  "grass",
  "rune",
  "tree",
  "water",
  "path",
  "bridge",
];

function buildBaseEffect(kind: TileKind, boss: boolean): TerrainEffect {
  const effect: TerrainEffect = {
    kind,
    speedMul: 1,
    dot: 0,
    blocked: isBlockedKind(kind),
    label: LABELS[kind],
  };
  switch (kind) {
    case "lava":
      effect.dot = boss ? BALANCE.terrain.lavaDotBoss : BALANCE.terrain.lavaDot;
      break;
    case "ice":
      effect.speedMul = boss ? 1 : BALANCE.terrain.iceSpeedMul;
      break;
    case "swamp":
      effect.speedMul = boss ? 1 : BALANCE.terrain.swampSpeedMul;
      effect.dot = boss
        ? BALANCE.terrain.swampDotBoss
        : BALANCE.terrain.swampDot;
      break;
    // 草丛无基础移速效果；加速符文的移速改为踩上后由 RunState 限时增益承载
    case "path":
      effect.speedMul = BALANCE.terrain.pathSpeedMul;
      break;
    case "bridge":
      effect.speedMul = BALANCE.terrain.bridgeSpeedMul;
      break;
    default:
      break;
  }
  return Object.freeze(effect);
}

const BASE_EFFECTS: Readonly<
  Record<TileKind, readonly [TerrainEffect, TerrainEffect]>
> = (() => {
  const table = {} as Record<TileKind, readonly [TerrainEffect, TerrainEffect]>;
  for (const kind of TERRAIN_KINDS) {
    table[kind] = Object.freeze([
      buildBaseEffect(kind, false),
      buildBaseEffect(kind, true),
    ]);
  }
  return Object.freeze(table);
})();

/** 查询地形基础效果：返回预计算的只读共享对象，热路径零分配 */
export function terrainEffectAt(
  map: GameMap,
  x: number,
  y: number,
  boss = false,
): TerrainEffect {
  const pair = BASE_EFFECTS[tileAtWorld(map, x, y)];
  return pair[boss ? 1 : 0];
}
