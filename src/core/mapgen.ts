/**
 * 流式无限地图入口：
 * - 每个 32×32 数据块由 (seed, 主题, 所属 96×96 片区) 决定，读取顺序无关、支持负坐标；
 * - 片区由 districtMapgen 的蓝图生成：原型化路网、主建筑/民居/掩体、危险地形贴片、
 *   全主题交互地标与闭合自然边界；
 * - 2×2 片区组成超级块，块内互通、块间按确定性桥接，形成有主次、环路与死路的宏观拓扑。
 */
import { BALANCE } from "./balance";
import type { LandmarkKind } from "./landmarks";
import {
  DISTRICT_SIZE,
  DISTRICT_SPAWN,
  DISTRICT_TILE_CODES,
  DistrictPlanner,
  type DistrictLandmarkRef,
} from "./districtMapgen";
import type {
  GameMap,
  InfiniteTileSource,
  MapStructure,
  MapTheme,
  TileKind,
} from "./terrain";

export type MapSelectionId =
  "wilds-infinite" | "dungeon-infinite" | "forge-infinite" | "frost-infinite";

export interface MapSelectionMeta {
  id: MapSelectionId;
  name: string;
  sizeLabel: string;
  desc: string;
  theme: MapTheme;
  w: number;
  h: number;
  mode: "infinite";
}

export const MAP_SELECTIONS: readonly MapSelectionMeta[] = [
  {
    id: "wilds-infinite",
    name: "无尽荒野",
    sizeLabel: "无限",
    desc: "林边村落、破败庄园与磨坊池塘：沿土路穿过草甸、溪流与古石环，灵泉与藏宝点散落各片区",
    theme: "wilds",
    w: 0,
    h: 0,
    mode: "infinite",
  },
  {
    id: "dungeon-infinite",
    name: "无尽地牢",
    sizeLabel: "无限",
    desc: "兵营长厅、柱厅墓穴、藏书侧殿与蓄水回廊：石室、廊道与暗河交错，灵泉与宝库藏于片区深处",
    theme: "dungeon",
    w: 0,
    h: 0,
    mode: "infinite",
  },
  {
    id: "forge-infinite",
    name: "无尽熔岩工坊",
    sizeLabel: "无限",
    desc: "铸造大厅、熔炉院落与熔岩栈道：岩浆渠环绕厂房，走位读地形并争夺灵泉与宝库",
    theme: "forge",
    w: 0,
    h: 0,
    mode: "infinite",
  },
  {
    id: "frost-infinite",
    name: "无尽冰霜墓穴",
    sizeLabel: "无限",
    desc: "冰封礼拜堂、寒霜墓室与冰湖庭院：成片冰面与石道交错，在冻湖与墓室间博弈",
    theme: "frost",
    w: 0,
    h: 0,
    mode: "infinite",
  },
];

export const MAP_CHUNK_SIZE = BALANCE.mapgen.mapChunkSize;
export const MACRO_SIZE = BALANCE.mapgen.macroSize;
export const MAP_CHUNK_CACHE_MAX = BALANCE.mapgen.mapChunkCacheMax;
export const MAP_DISTRICT_SIZE = DISTRICT_SIZE;

export function getMapSelectionMeta(id: MapSelectionId): MapSelectionMeta {
  const meta = MAP_SELECTIONS.find((m) => m.id === id);
  if (!meta) throw new Error(`未知地图选项：${id}`);
  return meta;
}

export function parseMapSelectionParam(
  raw: string | null,
): MapSelectionId | null {
  if (!raw) return null;
  const found = MAP_SELECTIONS.find((m) => m.id === raw.trim());
  return found ? found.id : null;
}

export interface InfiniteTileSourceWithStats extends InfiniteTileSource {
  structureAt(tx: number, ty: number): MapStructure | null;
  listStructures(
    minTx: number,
    minTy: number,
    maxTx: number,
    maxTy: number,
  ): MapStructure[];
  cachedChunkCount(): number;
  /** 查询 (tx,ty) 所属片区原型 id（测试/调试用） */
  archetypeAt(tx: number, ty: number): string;
  landmarksNear(
    centerX: number,
    centerY: number,
    radius: number,
  ): DistrictLandmarkRef[];
}

function sourceKey(cx: number, cy: number): number {
  const OFFSET = 1 << 20;
  const SPAN = 1 << 21;
  return (cx + OFFSET) * SPAN + (cy + OFFSET);
}

export function createInfiniteSource(
  seed: number,
  theme: MapTheme = "wilds",
): InfiniteTileSourceWithStats {
  const planner = new DistrictPlanner(seed, theme);
  const cache = new Map<number, Uint8Array>();

  const loadChunk = (cx: number, cy: number): Uint8Array => {
    const key = sourceKey(cx, cy);
    const hit = cache.get(key);
    if (hit) return hit;
    const arr = new Uint8Array(MAP_CHUNK_SIZE * MAP_CHUNK_SIZE);
    for (let ly = 0; ly < MAP_CHUNK_SIZE; ly++) {
      const ty = cy * MAP_CHUNK_SIZE + ly;
      for (let lx = 0; lx < MAP_CHUNK_SIZE; lx++) {
        const tx = cx * MAP_CHUNK_SIZE + lx;
        arr[ly * MAP_CHUNK_SIZE + lx] = planner.tileCodeAt(tx, ty) as number;
      }
    }
    cache.set(key, arr);
    while (cache.size > MAP_CHUNK_CACHE_MAX) {
      const oldest = cache.keys().next();
      if (oldest.done) break;
      cache.delete(oldest.value);
    }
    return arr;
  };

  return {
    tileAt(tx: number, ty: number): TileKind {
      const x = Math.floor(tx);
      const y = Math.floor(ty);
      const cx = Math.floor(x / MAP_CHUNK_SIZE);
      const cy = Math.floor(y / MAP_CHUNK_SIZE);
      const lx = x - cx * MAP_CHUNK_SIZE;
      const ly = y - cy * MAP_CHUNK_SIZE;
      const chunk = loadChunk(cx, cy);
      return DISTRICT_TILE_CODES[
        chunk[ly * MAP_CHUNK_SIZE + lx] as number
      ] as TileKind;
    },
    structureAt(tx: number, ty: number): MapStructure | null {
      return planner.structureAt(Math.floor(tx), Math.floor(ty));
    },
    listStructures(
      minTx: number,
      minTy: number,
      maxTx: number,
      maxTy: number,
    ): MapStructure[] {
      return planner.listStructures(minTx, minTy, maxTx, maxTy);
    },
    landmarksNear(
      centerX: number,
      centerY: number,
      radius: number,
    ): DistrictLandmarkRef[] {
      return planner.landmarksNear(centerX, centerY, radius);
    },
    archetypeAt(tx: number, ty: number): string {
      return planner.archetypeAt(
        Math.floor(tx / DISTRICT_SIZE),
        Math.floor(ty / DISTRICT_SIZE),
      );
    },
    cachedChunkCount(): number {
      return cache.size;
    },
  };
}

/** 每个片区固定出生在 (0,0) 片区广场中心；各主题共用同一安全营地逻辑 */
export function spawnForInfinite(): { x: number; y: number } {
  return { x: DISTRICT_SPAWN.x, y: DISTRICT_SPAWN.y };
}

export function buildMapForSelection(
  id: MapSelectionId,
  seed: number,
): GameMap {
  const meta = getMapSelectionMeta(id);
  return {
    id: meta.id,
    name: meta.name,
    w: 0,
    h: 0,
    tiles: [],
    spawn: spawnForInfinite(),
    theme: meta.theme,
    mode: "infinite",
    source: createInfiniteSource(seed, meta.theme),
    mapSeed: seed >>> 0,
  };
}

export interface LandmarkInfo {
  id: string;
  kind: LandmarkKind;
  x: number;
  y: number;
}

/** 查询范围内交互地标（全主题），按距离升序、同距离按 id 稳定排序 */
export function listLandmarks(
  map: GameMap,
  centerX: number,
  centerY: number,
  radius: number,
): LandmarkInfo[] {
  if (map.mode !== "infinite" || !map.source) return [];
  const source = map.source as Partial<InfiniteTileSourceWithStats>;
  if (!source.landmarksNear) return [];
  const raw = source.landmarksNear(centerX, centerY, radius);
  const r2 = radius * radius;
  const out: LandmarkInfo[] = [];
  for (const lm of raw) {
    const dx = lm.x - centerX;
    const dy = lm.y - centerY;
    if (dx * dx + dy * dy > r2) continue;
    out.push({ id: lm.id, kind: lm.kind, x: lm.x, y: lm.y });
  }
  out.sort((a, b) => {
    const da = Math.hypot(a.x - centerX, a.y - centerY);
    const db = Math.hypot(b.x - centerX, b.y - centerY);
    if (Math.abs(da - db) > 1e-9) return da - db;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return out;
}
