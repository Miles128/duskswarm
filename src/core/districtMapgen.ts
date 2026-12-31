/**
 * 96×96 片区蓝图生成器（纯逻辑，无 Phaser / DOM）：
 * - 2×2 片区组成超级块：块内全连通，块间只保留东/南确定性桥接，让宏观拓扑有度数与死路变化；
 * - 每个片区由片区原型决定路网（十字/环路/大道/巷道）、主建筑、中型建筑、小掩体与危险地形；
 * - 建筑由“外形掩码 + 房间图”生成：封闭体带屋顶，开放建筑带 2 格门洞、内柱与可进入室内；
 * - 交互地标（灵泉/藏宝）在蓝图内预留空地，四个主题均可用；
 * - 所有随机均由 (seed, 片区坐标, 主题) 哈希决定，不消费战斗 RNG，读取顺序无关。
 */
import { BALANCE } from "./balance";
import type { LandmarkKind } from "./landmarks";
import {
  type MapStructure,
  type MapTheme,
  type StructureRole,
  type TileKind,
} from "./terrain";

export const DISTRICT_SIZE = BALANCE.mapgen.districtSize;
const D = DISTRICT_SIZE;
const BOUNDARY_BAND = BALANCE.mapgen.districtBoundaryBand;
const BUILDING_GAP = BALANCE.mapgen.buildingGap;
const LANDMARK_CLEAR_RADIUS = BALANCE.mapgen.landmarkClearRadius;
const PLAZA_RADIUS_MIN = BALANCE.mapgen.plazaRadiusMin;
const PLAZA_RADIUS_VAR = BALANCE.mapgen.plazaRadiusVar;
const SPAWN_CLEAR_RADIUS = BALANCE.mapgen.spawnClearRadius;
const SCATTER_TREE_BASE = BALANCE.mapgen.scatterTreeBase;
const SCATTER_TREE_VARIANCE = BALANCE.mapgen.scatterTreeVariance;
const SCATTER_TREE_PAIR_CHANCE = BALANCE.mapgen.scatterTreePairChance;
const SCATTER_PILLAR_GROUPS_BASE = BALANCE.mapgen.scatterPillarGroupsBase;
const SCATTER_PILLAR_GROUPS_VARIANCE =
  BALANCE.mapgen.scatterPillarGroupsVariance;
const SCATTER_PILLAR_SINGLES_BASE = BALANCE.mapgen.scatterPillarSinglesBase;
const SCATTER_PILLAR_SINGLES_VARIANCE =
  BALANCE.mapgen.scatterPillarSinglesVariance;
const SCATTER_BLOCKED_AROUND_LIMIT = BALANCE.mapgen.scatterBlockedAroundLimit;
const HAZARD_PATCH_EXTRA_WILDS = BALANCE.mapgen.hazardPatchExtraWilds;
const HAZARD_PATCH_EXTRA_OTHER = BALANCE.mapgen.hazardPatchExtraOther;
const OPEN_WALL_BASE_WILDS = BALANCE.mapgen.openWallCountBaseWilds;
const OPEN_WALL_VAR_WILDS = BALANCE.mapgen.openWallCountVarWilds;
const OPEN_WALL_BASE_OTHER = BALANCE.mapgen.openWallCountBaseOther;
const OPEN_WALL_VAR_OTHER = BALANCE.mapgen.openWallCountVarOther;
const ALLEY_BRANCH_BASE = BALANCE.mapgen.alleyBranchBase;
const ALLEY_BRANCH_VAR = BALANCE.mapgen.alleyBranchVariance;
const NARROW_LANE_BASE = BALANCE.mapgen.narrowLaneBase;
const NARROW_LANE_VAR = BALANCE.mapgen.narrowLaneVariance;
const CROSS_CONNECTOR_BASE = BALANCE.mapgen.crossConnectorBase;
const CROSS_CONNECTOR_VAR = BALANCE.mapgen.crossConnectorVariance;
const ROCK_CLUSTER_BASE_WILDS = BALANCE.mapgen.rockClusterBaseWilds;
const ROCK_CLUSTER_VAR_WILDS = BALANCE.mapgen.rockClusterVarWilds;
const ROCK_CLUSTER_BASE_OTHER = BALANCE.mapgen.rockClusterBaseOther;
const ROCK_CLUSTER_VAR_OTHER = BALANCE.mapgen.rockClusterVarOther;

/**
 * 判断一组墙格是否围出封闭区域（纯几何洪泛）：
 * 从外扩 1 格包围盒的边界出发，若盒内仍有非墙格无法到达则说明被墙围住。
 * 用于地图开放残墙生成，硬性拒绝任何包围形状的墙。
 */
export function wallCellsEncloseRegion(
  cells: readonly { readonly x: number; readonly y: number }[],
): boolean {
  if (cells.length < 4) return false;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of cells) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
  }
  const x0 = minX - 1;
  const y0 = minY - 1;
  const w = maxX - minX + 3;
  const h = maxY - minY + 3;
  if (w > 128 || h > 128) return false;
  const grid = new Uint8Array(w * h);
  for (const c of cells) {
    const gx = c.x - x0;
    const gy = c.y - y0;
    if (gx > 0 && gy > 0 && gx < w - 1 && gy < h - 1) {
      grid[gy * w + gx] = 1;
    }
  }
  const seen = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  seen[0] = 1;
  queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++] as number;
    const x = cur % w;
    const y = (cur / w) | 0;
    for (const [ox, oy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + ox;
      const ny = y + oy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (seen[ni] || grid[ni]) continue;
      seen[ni] = 1;
      queue[tail++] = ni;
    }
  }
  for (let gy = 1; gy < h - 1; gy++) {
    for (let gx = 1; gx < w - 1; gx++) {
      const i = gy * w + gx;
      if (!grid[i] && !seen[i]) return true;
    }
  }
  return false;
}

export const DISTRICT_SPAWN = { x: D * 0.5 + 0.5, y: D * 0.5 + 0.5 };

export const DISTRICT_TILE_CODES: readonly TileKind[] = [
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

const C_FLOOR = 0;
const C_WALL = 1;
const C_PILLAR = 2;
const C_LAVA = 3;
const C_ICE = 4;
const C_SWAMP = 5;
const C_GRASS = 6;
const C_RUNE = 7;
const C_TREE = 8;
const C_WATER = 9;
const C_PATH = 10;
const C_BRIDGE = 11;

/** 规划标记位（仅生成期使用） */
const F_ROAD = 1;
const F_PLAZA = 2;
const F_BOUNDARY = 4;
const F_LANDMARK = 8;
const F_BUILDING = 16;
const F_FEATURE = 32;
const F_RIVER = 64;
const F_RESERVED =
  F_ROAD | F_PLAZA | F_BOUNDARY | F_LANDMARK | F_BUILDING | F_RIVER;

const BLOCK_CODES = new Set<number>([C_WALL, C_PILLAR, C_TREE, C_WATER]);

/* ------------------------- 哈希与确定性随机 ------------------------- */

function hashInt(x: number, y: number, seed: number): number {
  let h =
    (Math.imul(x | 0, 0x27d4eb2d) ^
      Math.imul(y | 0, 0x165667b1) ^
      (seed | 0)) >>>
    0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function distSqToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t =
    len2 > 1e-9
      ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
      : 0;
  const qx = ax + dx * t;
  const qy = ay + dy * t;
  const ex = px - qx;
  const ey = py - qy;
  return ex * ex + ey * ey;
}

class SmallRng {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9;
  }
  next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 4294967296;
  }
  int(maxExclusive: number): number {
    return Math.floor(this.next() * Math.max(1, maxExclusive));
  }
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }
  pick<T>(list: readonly T[]): T {
    return list[this.int(list.length)] as T;
  }
}

/* ------------------------- 片区原型定义 ------------------------- */

type RoadPattern = "cross" | "loop" | "avenue" | "alley";
type HazardMix =
  "pond" | "swamp" | "meadow" | "lava" | "ice" | "mixed" | "none";
type ShapeId =
  "rect" | "L" | "U" | "cross" | "chapel" | "chamfer" | "wedge" | "diamond";

interface ArchetypeDef {
  id: string;
  label: string;
  road: RoadPattern;
  setpieceKind: string;
  setpieceShape: ShapeId;
  setpieceW: number;
  setpieceH: number;
  medium: readonly [number, number];
  small: readonly [number, number];
  hazard: HazardMix;
  hazardPatches: readonly [number, number];
  /** 荒野额外树丛数（其他主题留 0） */
  treeClusters: readonly [number, number];
  /** 荒野：中型建筑中封闭带屋顶的比例 */
  sealedChance: number;
}

const ARCHETYPES: Readonly<Record<MapTheme, readonly ArchetypeDef[]>> = {
  wilds: [
    {
      id: "hamlet",
      label: "林边村落",
      road: "cross",
      setpieceKind: "chapel",
      setpieceShape: "chapel",
      setpieceW: 13,
      setpieceH: 10,
      medium: [3, 5],
      small: [2, 4],
      hazard: "pond",
      hazardPatches: [2, 3],
      treeClusters: [5, 8],
      sealedChance: 0.8,
    },
    {
      id: "ruined-manor",
      label: "破败庄园",
      road: "loop",
      setpieceKind: "manor",
      setpieceShape: "U",
      setpieceW: 17,
      setpieceH: 13,
      medium: [2, 3],
      small: [3, 5],
      hazard: "swamp",
      hazardPatches: [2, 3],
      treeClusters: [6, 9],
      sealedChance: 0.55,
    },
    {
      id: "camp",
      label: "林间营地",
      road: "alley",
      setpieceKind: "longhouse",
      setpieceShape: "rect",
      setpieceW: 12,
      setpieceH: 8,
      medium: [2, 4],
      small: [4, 6],
      hazard: "pond",
      hazardPatches: [1, 2],
      treeClusters: [7, 10],
      sealedChance: 0.72,
    },
    {
      id: "stone-circle",
      label: "古石环遗迹",
      road: "alley",
      setpieceKind: "stone-hall",
      setpieceShape: "cross",
      setpieceW: 12,
      setpieceH: 10,
      medium: [1, 2],
      small: [2, 4],
      hazard: "meadow",
      hazardPatches: [1, 2],
      treeClusters: [5, 8],
      sealedChance: 0.45,
    },
    {
      id: "mill-pond",
      label: "磨坊池塘",
      road: "loop",
      setpieceKind: "mill-house",
      setpieceShape: "L",
      setpieceW: 11,
      setpieceH: 9,
      medium: [2, 3],
      small: [2, 4],
      hazard: "pond",
      hazardPatches: [2, 3],
      treeClusters: [5, 8],
      sealedChance: 0.7,
    },
    {
      id: "crossroads",
      label: "十字路口",
      road: "avenue",
      setpieceKind: "inn",
      setpieceShape: "U",
      setpieceW: 14,
      setpieceH: 10,
      medium: [3, 5],
      small: [4, 6],
      hazard: "swamp",
      hazardPatches: [2, 3],
      treeClusters: [4, 7],
      sealedChance: 0.75,
    },
  ],
  dungeon: [
    {
      id: "barracks",
      label: "兵营长厅",
      road: "avenue",
      setpieceKind: "barracks-hall",
      setpieceShape: "rect",
      setpieceW: 20,
      setpieceH: 11,
      medium: [3, 4],
      small: [3, 5],
      hazard: "mixed",
      hazardPatches: [2, 3],
      treeClusters: [0, 0],
      sealedChance: 0.35,
    },
    {
      id: "crypt",
      label: "柱厅墓穴",
      road: "loop",
      setpieceKind: "mausoleum",
      setpieceShape: "chapel",
      setpieceW: 18,
      setpieceH: 12,
      medium: [3, 4],
      small: [4, 6],
      hazard: "ice",
      hazardPatches: [2, 3],
      treeClusters: [0, 0],
      sealedChance: 0.45,
    },
    {
      id: "chapel",
      label: "古礼拜堂",
      road: "cross",
      setpieceKind: "chapel-hall",
      setpieceShape: "chapel",
      setpieceW: 19,
      setpieceH: 12,
      medium: [2, 3],
      small: [3, 4],
      hazard: "mixed",
      hazardPatches: [2, 3],
      treeClusters: [0, 0],
      sealedChance: 0.35,
    },
    {
      id: "cistern",
      label: "蓄水回廊",
      road: "loop",
      setpieceKind: "cistern-hall",
      setpieceShape: "U",
      setpieceW: 18,
      setpieceH: 14,
      medium: [2, 3],
      small: [3, 5],
      hazard: "mixed",
      hazardPatches: [3, 4],
      treeClusters: [0, 0],
      sealedChance: 0.3,
    },
    {
      id: "library",
      label: "藏书侧殿",
      road: "alley",
      setpieceKind: "library-hall",
      setpieceShape: "L",
      setpieceW: 16,
      setpieceH: 12,
      medium: [4, 5],
      small: [4, 6],
      hazard: "mixed",
      hazardPatches: [2, 3],
      treeClusters: [0, 0],
      sealedChance: 0.4,
    },
    {
      id: "great-hall",
      label: "大厅院落",
      road: "avenue",
      setpieceKind: "great-hall",
      setpieceShape: "U",
      setpieceW: 20,
      setpieceH: 15,
      medium: [3, 5],
      small: [4, 6],
      hazard: "mixed",
      hazardPatches: [2, 3],
      treeClusters: [0, 0],
      sealedChance: 0.35,
    },
  ],
  forge: [
    {
      id: "foundry",
      label: "铸造大厅",
      road: "avenue",
      setpieceKind: "foundry-hall",
      setpieceShape: "rect",
      setpieceW: 21,
      setpieceH: 12,
      medium: [2, 4],
      small: [3, 5],
      hazard: "lava",
      hazardPatches: [3, 4],
      treeClusters: [0, 0],
      sealedChance: 0.35,
    },
    {
      id: "warehouse",
      label: "熔炉仓区",
      road: "loop",
      setpieceKind: "warehouse",
      setpieceShape: "U",
      setpieceW: 16,
      setpieceH: 12,
      medium: [3, 5],
      small: [4, 6],
      hazard: "lava",
      hazardPatches: [2, 3],
      treeClusters: [0, 0],
      sealedChance: 0.6,
    },
    {
      id: "furnace-yard",
      label: "熔炉院落",
      road: "cross",
      setpieceKind: "furnace-hall",
      setpieceShape: "L",
      setpieceW: 18,
      setpieceH: 14,
      medium: [3, 4],
      small: [3, 5],
      hazard: "lava",
      hazardPatches: [3, 4],
      treeClusters: [0, 0],
      sealedChance: 0.4,
    },
    {
      id: "catwalk",
      label: "熔岩栈道",
      road: "loop",
      setpieceKind: "catwalk-hall",
      setpieceShape: "U",
      setpieceW: 18,
      setpieceH: 14,
      medium: [2, 4],
      small: [3, 5],
      hazard: "lava",
      hazardPatches: [4, 5],
      treeClusters: [0, 0],
      sealedChance: 0.3,
    },
    {
      id: "machine-hall",
      label: "机械柱厅",
      road: "avenue",
      setpieceKind: "engine-hall",
      setpieceShape: "cross",
      setpieceW: 19,
      setpieceH: 14,
      medium: [3, 4],
      small: [3, 5],
      hazard: "lava",
      hazardPatches: [3, 4],
      treeClusters: [0, 0],
      sealedChance: 0.35,
    },
    {
      id: "quarter",
      label: "工坊街巷",
      road: "alley",
      setpieceKind: "workshop",
      setpieceShape: "rect",
      setpieceW: 14,
      setpieceH: 10,
      medium: [4, 5],
      small: [4, 6],
      hazard: "lava",
      hazardPatches: [2, 3],
      treeClusters: [0, 0],
      sealedChance: 0.55,
    },
  ],
  frost: [
    {
      id: "frozen-chapel",
      label: "冰封礼拜堂",
      road: "cross",
      setpieceKind: "frozen-chapel",
      setpieceShape: "chapel",
      setpieceW: 19,
      setpieceH: 12,
      medium: [2, 3],
      small: [3, 5],
      hazard: "ice",
      hazardPatches: [3, 4],
      treeClusters: [0, 0],
      sealedChance: 0.3,
    },
    {
      id: "mausoleum",
      label: "寒霜墓室",
      road: "loop",
      setpieceKind: "mausoleum",
      setpieceShape: "chapel",
      setpieceW: 18,
      setpieceH: 12,
      medium: [3, 4],
      small: [4, 6],
      hazard: "ice",
      hazardPatches: [3, 4],
      treeClusters: [0, 0],
      sealedChance: 0.45,
    },
    {
      id: "ice-court",
      label: "冰湖庭院",
      road: "loop",
      setpieceKind: "ice-court",
      setpieceShape: "U",
      setpieceW: 18,
      setpieceH: 14,
      medium: [2, 4],
      small: [3, 5],
      hazard: "ice",
      hazardPatches: [4, 5],
      treeClusters: [0, 0],
      sealedChance: 0.35,
    },
    {
      id: "frozen-lake",
      label: "冰封湖畔",
      road: "alley",
      setpieceKind: "lodge",
      setpieceShape: "L",
      setpieceW: 13,
      setpieceH: 10,
      medium: [2, 3],
      small: [3, 5],
      hazard: "ice",
      hazardPatches: [4, 5],
      treeClusters: [0, 0],
      sealedChance: 0.65,
    },
    {
      id: "watchtower",
      label: "残破哨塔",
      road: "cross",
      setpieceKind: "watch-hall",
      setpieceShape: "U",
      setpieceW: 16,
      setpieceH: 13,
      medium: [3, 4],
      small: [3, 5],
      hazard: "ice",
      hazardPatches: [2, 3],
      treeClusters: [0, 0],
      sealedChance: 0.5,
    },
    {
      id: "snow-vault",
      label: "雪葬地窖",
      road: "alley",
      setpieceKind: "vault-hall",
      setpieceShape: "rect",
      setpieceW: 16,
      setpieceH: 11,
      medium: [2, 4],
      small: [3, 5],
      hazard: "ice",
      hazardPatches: [3, 4],
      treeClusters: [0, 0],
      sealedChance: 0.4,
    },
  ],
};

function pickArchetype(
  theme: MapTheme,
  seed: number,
  dx: number,
  dy: number,
): ArchetypeDef {
  const list = ARCHETYPES[theme];
  let idx = hashInt(dx, dy, seed ^ 0x7a3c19) % list.length;
  // 与西/北相邻片区的原始哈希错开，降低相邻同型概率
  for (let tries = 0; tries < list.length; tries++) {
    const cur = list[idx] as ArchetypeDef;
    const westRaw = list[
      hashInt(dx - 1, dy, seed ^ 0x7a3c19) % list.length
    ] as ArchetypeDef;
    const northRaw = list[
      hashInt(dx, dy - 1, seed ^ 0x7a3c19) % list.length
    ] as ArchetypeDef;
    if (cur.id !== westRaw.id && cur.id !== northRaw.id) break;
    idx = (idx + 1) % list.length;
  }
  return list[idx] as ArchetypeDef;
}

/* ------------------------- 片区连接规则 ------------------------- */

/** 东西向片区边界是否开通（dx 为边界左侧片区 x 坐标） */
function horizontalEdgeOpen(seed: number, dx: number, dy: number): boolean {
  if ((dx & 1) === 0) return true;
  const sx = Math.floor(dx / 2);
  const sy = Math.floor(dy / 2);
  const localRow = dy - sy * 2;
  return localRow === (hashInt(sx, sy, seed ^ 0x51a7e1) & 1);
}

/** 南北向片区边界是否开通（dy 为边界上方片区 y 坐标） */
function verticalEdgeOpen(seed: number, dx: number, dy: number): boolean {
  if ((dy & 1) === 0) return true;
  const sx = Math.floor(dx / 2);
  const sy = Math.floor(dy / 2);
  const localCol = dx - sx * 2;
  return localCol === (hashInt(sx, sy, seed ^ 0x9e3779) & 1);
}

/* ------------------------- 片区蓝图结构 ------------------------- */

export interface DistrictLandmark {
  id: string;
  kind: LandmarkKind;
  x: number;
  y: number;
}

export interface DistrictPlan {
  dx: number;
  dy: number;
  theme: MapTheme;
  archetype: ArchetypeDef;
  tiles: Uint8Array;
  structIdx: Uint16Array;
  structures: MapStructure[];
  landmarks: DistrictLandmark[];
}

interface Gate {
  side: "W" | "E" | "N" | "S";
  /** 走廊中心（片区本地坐标，沿边方向） */
  center: number;
  /** 片区内侧入口格（本地坐标） */
  innerX: number;
  innerY: number;
}

const ROOF_SIZES_SMALL: readonly (readonly [number, number])[] = [
  [5, 4],
  [6, 4],
];
/** 可进入小屋统一使用更紧凑的尺寸，内部保留 1–2 圈地板与宝箱位 */
const HOUSE_SIZES: readonly (readonly [number, number])[] = [
  [5, 4],
  [6, 4],
  [5, 5],
  [6, 5],
  [7, 5],
];

const THEME_KINDS: Readonly<
  Record<MapTheme, { medium: readonly string[]; small: readonly string[] }>
> = {
  wilds: {
    medium: ["house", "cottage", "barn", "manor-wing", "ruin-hall"],
    small: ["shed", "hut", "tent", "outbuilding"],
  },
  dungeon: {
    medium: ["barracks", "crypt", "study", "dining-hall", "guard-post"],
    small: ["tomb-niche", "cell", "shed", "armory"],
  },
  forge: {
    medium: ["workshop", "smelter", "storehouse", "forge-wing", "gear-hall"],
    small: ["shed", "coal-store", "shed", "annex"],
  },
  frost: {
    medium: ["tomb", "crypt", "chapel-wing", "ice-house", "keep"],
    small: ["shed", "sarcophagus-house", "annex", "outbuilding"],
  },
};

/* ------------------------- 片区生成器 ------------------------- */

class DistrictBuilder {
  readonly plan: DistrictPlan;
  private readonly tiles: Uint8Array;
  private readonly flags: Uint8Array;
  private readonly structIdx: Uint16Array;
  private readonly rng: SmallRng;
  private readonly archetype: ArchetypeDef;
  private readonly spawnDistrict: boolean;
  private readonly landmarkCenters: { x: number; y: number }[] = [];
  private plazaCx = D / 2;
  private plazaCy = D / 2;
  private plazaRx = 10;
  private plazaRy = 10;
  private readonly gates: Gate[] = [];
  private guardDist = new Uint8Array(D * D);
  private requiredPoints: { x: number; y: number }[] = [];

  constructor(
    private readonly seed: number,
    private readonly dx: number,
    private readonly dy: number,
    private readonly theme: MapTheme,
  ) {
    this.spawnDistrict = dx === 0 && dy === 0;
    this.archetype = pickArchetype(theme, seed, dx, dy);
    this.rng = new SmallRng(
      hashInt(dx * 131 + 17, dy * 173 + 29, seed ^ 0x4d2a91),
    );
    this.tiles = new Uint8Array(D * D);
    this.flags = new Uint8Array(D * D);
    this.structIdx = new Uint16Array(D * D);
    this.plan = {
      dx,
      dy,
      theme,
      archetype: this.archetype,
      tiles: this.tiles,
      structIdx: this.structIdx,
      structures: [],
      landmarks: [],
    };
  }

  private i(x: number, y: number): number {
    return y * D + x;
  }

  private inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < D && y < D;
  }

  private get(x: number, y: number): number {
    return this.inBounds(x, y) ? (this.tiles[this.i(x, y)] as number) : C_WALL;
  }

  private flagAt(x: number, y: number): number {
    return this.inBounds(x, y) ? (this.flags[this.i(x, y)] as number) : 0;
  }

  private addFlag(x: number, y: number, f: number): void {
    if (this.inBounds(x, y)) this.flags[this.i(x, y)] = this.flagAt(x, y) | f;
  }

  build(): DistrictPlan {
    this.applyBoundary();
    this.sealBoundaryPockets();
    this.applyRiver();
    this.carvePlaza();
    this.placeLandmarks();
    this.buildRoads();
    this.ensureRiverBridges();
    this.pruneIsolatedRiverWater();
    this.placeBuildings();
    this.computeGuardDist();
    if (this.theme === "wilds") this.applyMeadowPatches();
    this.applyHazards();
    if (this.theme === "wilds") this.applyTreeClusters();
    this.applyRockClusters();
    this.applyOpenWalls();
    this.applyScatterDots();
    this.stampRuneDais();
    this.finalizeConnectivity();
    return this.plan;
  }

  /* ---------- 1) 边界屏障与片区门 ---------- */

  private boundaryNoise(
    alongWorld: number,
    edgeId: number,
    seedSalt: number,
  ): number {
    const step = 4;
    const f = alongWorld / step;
    const i = Math.floor(f);
    const frac = f - i;
    const a = hashInt(i, edgeId, this.seed ^ seedSalt) / 4294967296;
    const b = hashInt(i + 1, edgeId, this.seed ^ seedSalt) / 4294967296;
    const sm = frac * frac * (3 - 2 * frac);
    return a + (b - a) * sm;
  }

  /**
   * 相邻片区共享的封闭边界屏障区间：以接缝为原点（左/上片区的贴边格 rel=-1，
   * 右/下片区的贴边格 rel=0），返回连续的 1–3 格屏障带，屏障带会左右上下摆动，
   * 且两侧片区算出的区间完全一致，保证封闭边始终无缝但不呈直线方框。
   */
  private boundaryBarrierInterval(
    orient: "V" | "H",
    edgeIndex: number,
    alongWorld: number,
  ): { start: number; total: number } {
    const orientSalt = orient === "V" ? 0x3c6ef3 : 0x9e3779;
    const coarse = this.boundaryNoise(alongWorld, edgeIndex, orientSalt);
    const fine =
      this.boundaryNoise(
        alongWorld + 11.5,
        edgeIndex * 3 + 1,
        orientSalt ^ 0x45d9f3,
      ) *
        0.5 +
      (hashInt(edgeIndex * 5 + 3, alongWorld * 7 + 1, this.seed ^ orientSalt) /
        4294967296) *
        0.5;
    const v = coarse * 0.62 + fine * 0.38;
    const total = Math.min(3, 1 + Math.floor(v * 2.75));
    const h = hashInt(
      edgeIndex * 131 + 9,
      alongWorld * 17 + 5,
      this.seed ^ (orient === "V" ? 0x5a1e2b : 0x6b2f3c),
    );
    const start = (h % (total + 1)) - total;
    return { start, total };
  }

  private closedBoundaryAt(
    orient: "V" | "H",
    edgeIndex: number,
    alongWorld: number,
    rel: number,
  ): boolean {
    const iv = this.boundaryBarrierInterval(orient, edgeIndex, alongWorld);
    return rel >= iv.start && rel <= iv.start + iv.total - 1;
  }

  private applyBoundary(): void {
    const { seed, dx, dy } = this;
    const barrier = this.theme === "wilds" ? C_TREE : C_WALL;
    this.tiles.fill(C_FLOOR);
    const openW = horizontalEdgeOpen(seed, dx - 1, dy);
    const openE = horizontalEdgeOpen(seed, dx, dy);
    const openN = verticalEdgeOpen(seed, dx, dy - 1);
    const openS = verticalEdgeOpen(seed, dx, dy);
    const span = D - 40;
    const gateCenterAlongY = (edgeDx: number) =>
      20 + (hashInt(edgeDx, dy, seed ^ 0x2f6e2b) % span);
    const gateCenterAlongX = (edgeDy: number) =>
      20 + (hashInt(dx, edgeDy, seed ^ 0x6a09e6) % span);
    const westCenter = openW ? gateCenterAlongY(dx - 1) : -99;
    const eastCenter = openE ? gateCenterAlongY(dx) : -99;
    const northCenter = openN ? gateCenterAlongX(dy - 1) : -99;
    const southCenter = openS ? gateCenterAlongX(dy) : -99;

    const inGateCorridor = (x: number, y: number): boolean => {
      if (openW && x < BOUNDARY_BAND + 4 && Math.abs(y - westCenter) <= 1)
        return true;
      if (openE && x >= D - BOUNDARY_BAND - 4 && Math.abs(y - eastCenter) <= 1)
        return true;
      if (openN && y < BOUNDARY_BAND + 4 && Math.abs(x - northCenter) <= 1)
        return true;
      if (openS && y >= D - BOUNDARY_BAND - 4 && Math.abs(x - southCenter) <= 1)
        return true;
      return false;
    };

    // 只在“封闭边”（超级块未桥接方向）保留 1–2 格自然岩脊/树篱；
    // 开放边除门廊外不再砌墙，片区之间以开阔地貌自然衔接，减少石墙与方形盒子感。
    for (let y = 0; y < D; y++) {
      for (let x = 0; x < D; x++) {
        const corridor = inGateCorridor(x, y);
        if (corridor) {
          this.tiles[this.i(x, y)] = C_PATH;
          this.flags[this.i(x, y)] = F_ROAD;
          continue;
        }
        const dl = x;
        const dr = D - 1 - x;
        const dt = y;
        const db = D - 1 - y;
        const nearEdge =
          dl < BOUNDARY_BAND ||
          dr < BOUNDARY_BAND ||
          dt < BOUNDARY_BAND ||
          db < BOUNDARY_BAND;
        if (!nearEdge) continue;
        let solid = false;
        const alongWorldY = dy * D + y;
        const alongWorldX = dx * D + x;
        if (
          !openW &&
          dl < BOUNDARY_BAND &&
          this.closedBoundaryAt("V", dx, alongWorldY, x)
        )
          solid = true;
        if (
          !openE &&
          dr < BOUNDARY_BAND &&
          this.closedBoundaryAt("V", dx + 1, alongWorldY, x - D)
        )
          solid = true;
        if (
          !openN &&
          dt < BOUNDARY_BAND &&
          this.closedBoundaryAt("H", dy, alongWorldX, y)
        )
          solid = true;
        if (
          !openS &&
          db < BOUNDARY_BAND &&
          this.closedBoundaryAt("H", dy + 1, alongWorldX, y - D)
        )
          solid = true;
        if (solid) {
          this.tiles[this.i(x, y)] = barrier;
          this.flags[this.i(x, y)] = F_BOUNDARY;
        }
      }
    }

    // 封闭边向内侧伸出 1–2 条斜向断续岩脊/树篱支脉（宽窄渐变、带偏移），
    // 让边界屏障不再是一条笔直贴边的方形走廊；开放边不放支脉以免分割片区。
    const carveSpur = (side: "W" | "E" | "N" | "S", salt: number): void => {
      const count =
        1 + (hashInt(dx * 13 + salt, dy * 17 - salt, this.seed) % 2);
      for (let s = 0; s < count; s++) {
        const r = new SmallRng(
          hashInt(
            dx * 37 + s * 11 + salt,
            dy * 53 - s * 7 + salt,
            this.seed ^ 0x6d2b79f5,
          ),
        );
        const anchor = 12 + r.int(D - 24);
        const depth = 4 + r.int(5);
        const drift = r.int(15) - 7;
        for (let k = 0; k < depth; k++) {
          const t = anchor + Math.round((drift * k) / Math.max(1, depth - 1));
          const step = k;
          const thick = k < Math.ceil(depth * 0.45) ? 2 : 1;
          for (let w = 0; w < thick; w++) {
            let x = 0;
            let y = 0;
            if (side === "W") {
              x = step;
              y = t + w * (drift >= 0 ? 1 : -1);
            } else if (side === "E") {
              x = D - 1 - step;
              y = t + w * (drift >= 0 ? 1 : -1);
            } else if (side === "N") {
              y = step;
              x = t + w * (drift >= 0 ? 1 : -1);
            } else {
              y = D - 1 - step;
              x = t + w * (drift >= 0 ? 1 : -1);
            }
            if (!this.inBounds(x, y)) continue;
            if (inGateCorridor(x, y)) continue;
            const idx = this.i(x, y);
            const f = this.flags[idx] as number;
            if (f & (F_ROAD | F_PLAZA | F_LANDMARK | F_RIVER)) continue;
            if (this.tiles[idx] === C_WATER) continue;
            this.tiles[idx] = barrier;
            this.flags[idx] = f | F_BOUNDARY;
          }
        }
      }
    };
    if (!openW) carveSpur("W", 1);
    if (!openE) carveSpur("E", 2);
    if (!openN) carveSpur("N", 3);
    if (!openS) carveSpur("S", 4);

    if (openW) {
      this.gates.push({
        side: "W",
        center: westCenter,
        innerX: BOUNDARY_BAND + 4,
        innerY: westCenter,
      });
    }
    if (openE) {
      this.gates.push({
        side: "E",
        center: eastCenter,
        innerX: D - BOUNDARY_BAND - 5,
        innerY: eastCenter,
      });
    }
    if (openN) {
      this.gates.push({
        side: "N",
        center: northCenter,
        innerX: northCenter,
        innerY: BOUNDARY_BAND + 4,
      });
    }
    if (openS) {
      this.gates.push({
        side: "S",
        center: southCenter,
        innerX: southCenter,
        innerY: D - BOUNDARY_BAND - 5,
      });
    }
  }

  /** 波浪屏障与地图外沿/邻区屏障围出的死胡同小坑直接并入屏障，避免后续连通性回滚 */
  private sealBoundaryPockets(): void {
    const barrier = this.theme === "wilds" ? C_TREE : C_WALL;
    const start = this.i(Math.floor(D / 2), Math.floor(D / 2));
    const seen = new Uint8Array(D * D);
    const queue = new Int32Array(D * D);
    if (BLOCK_CODES.has(this.tiles[start] as number)) return;
    let head = 0;
    let tail = 0;
    seen[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const cur = queue[head++] as number;
      const x = cur % D;
      const y = (cur / D) | 0;
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= D || ny >= D) continue;
        const ni = ny * D + nx;
        if (seen[ni] || BLOCK_CODES.has(this.tiles[ni] as number)) continue;
        seen[ni] = 1;
        queue[tail++] = ni;
      }
    }
    for (let i = 0; i < D * D; i++) {
      if (seen[i] || BLOCK_CODES.has(this.tiles[i] as number)) continue;
      this.tiles[i] = barrier;
      this.flags[i] = (this.flags[i] as number) | F_BOUNDARY;
    }
  }

  /* ---------- 1.5) 荒野河流：跨片区连续河道 + 桥 ---------- */

  private applyRiver(): void {
    if (this.theme !== "wilds") return;
    const spacing = BALANCE.mapgen.riverSpacing;
    const baseHalf = BALANCE.mapgen.riverHalfWidth;
    const amp = BALANCE.mapgen.riverFlowAmp;
    const spawnR = 17;
    for (let y = 0; y < D; y++) {
      const gy = this.dy * D + y + 0.5;
      for (let x = 0; x < D; x++) {
        const gx = this.dx * D + x + 0.5;
        const band = Math.round(gx / spacing);
        // 少数河带干涸，让“哪片有河”本身成为随机探索信息
        if (hashInt(band, 0, this.seed ^ 0x51f15) % 100 >= 82) continue;
        const phase =
          (hashInt(band, 1, this.seed ^ 0x71a3c) / 4294967296) * Math.PI * 2;
        const phase2 =
          (hashInt(band, 2, this.seed ^ 0x1937a) / 4294967296) * Math.PI * 2;
        const center =
          band * spacing +
          Math.sin(gy * 0.031 + phase) * amp +
          Math.sin(gy * 0.083 + phase2) * amp * 0.28 +
          Math.sin(gy * 0.013 + phase * 0.7) * amp * 0.4;
        const half = baseHalf + Math.sin(gy * 0.043 + phase * 1.6) * 0.65;
        const d = Math.abs(gx - center);
        if (d > half + 1.15) continue;
        const idx = this.i(x, y);
        const f = this.flags[idx] as number;
        if (f & (F_BOUNDARY | F_ROAD | F_BUILDING | F_PLAZA | F_LANDMARK)) {
          continue;
        }
        // 出生营地中心保留开阔地，河道从营地外围绕流
        if (
          this.spawnDistrict &&
          Math.hypot(x + 0.5 - D / 2, y + 0.5 - D / 2) < spawnR
        ) {
          continue;
        }
        if (d <= Math.max(1.4, half)) {
          this.tiles[idx] = C_WATER;
          this.flags[idx] = f | F_RIVER;
        } else if (
          this.tiles[idx] === C_FLOOR &&
          hashInt(x + 131, y + 17, this.seed ^ 0x4b1d) % 100 < 72
        ) {
          this.tiles[idx] = C_GRASS;
          this.flags[idx] = f | F_RIVER;
        }
      }
    }
  }

  /** 在河段上架 2 格宽木桥：道路跨河自动成桥，另补步行桥保证两岸连通 */
  private ensureRiverBridges(): void {
    if (this.theme !== "wilds") return;
    let riverTiles = 0;
    for (let i = 0; i < D * D; i++) {
      if (
        this.tiles[i] === C_WATER &&
        ((this.flags[i] as number) & F_RIVER) !== 0
      ) {
        riverTiles++;
      }
    }
    if (riverTiles === 0) return;
    const usedRows: number[] = [];
    const placeAtRow = (row: number): boolean => {
      if (row < BOUNDARY_BAND + 4 || row + 1 >= D - BOUNDARY_BAND - 4) {
        return false;
      }
      const spans: [number, number][] = [];
      for (let y = row; y <= row + 1; y++) {
        let lo = D;
        let hi = -1;
        for (let x = BOUNDARY_BAND + 3; x < D - BOUNDARY_BAND - 3; x++) {
          const idx = this.i(x, y);
          if (
            this.tiles[idx] === C_WATER &&
            ((this.flags[idx] as number) & F_RIVER) !== 0
          ) {
            if (x < lo) lo = x;
            if (x > hi) hi = x;
          }
        }
        if (hi < 0 || hi - lo + 1 > 9) return false;
        // 水面必须连续，且不能被已有桥/路切断
        for (let x = lo; x <= hi; x++) {
          const idx = this.i(x, y);
          if (
            this.tiles[idx] !== C_WATER ||
            ((this.flags[idx] as number) & F_RIVER) === 0
          ) {
            return false;
          }
        }
        spans.push([lo - 1, hi + 1]);
      }
      const minLo = Math.min(spans[0]![0], spans[1]![0]);
      const maxHi = Math.max(spans[0]![1], spans[1]![1]);
      if (minLo < BOUNDARY_BAND + 2 || maxHi >= D - BOUNDARY_BAND - 2) {
        return false;
      }
      if (maxHi - minLo + 1 > 12) return false;
      const cells: number[] = [];
      for (let y = row; y <= row + 1; y++) {
        const span = spans[y - row]!;
        for (let x = span[0]; x <= span[1]; x++) {
          const idx = this.i(x, y);
          const f = this.flags[idx] as number;
          const tile = this.tiles[idx] as number;
          if (f & (F_PLAZA | F_LANDMARK | F_BUILDING | F_BOUNDARY | F_ROAD)) {
            return false;
          }
          if (tile !== C_WATER && tile !== C_FLOOR && tile !== C_GRASS) {
            return false;
          }
          cells.push(idx);
        }
      }
      for (const idx of cells) {
        this.tiles[idx] = C_BRIDGE;
        this.flags[idx] = (this.flags[idx] as number) | F_ROAD;
      }
      this.requiredPoints.push({
        x: Math.floor((spans[0]![0] + spans[0]![1]) / 2),
        y: row,
      });
      return true;
    };
    const tryAround = (target: number, minGap: number): boolean => {
      for (let offset = 0; offset <= 26; offset++) {
        const dir = offset % 2 === 0 ? 1 : -1;
        const row = target + dir * Math.ceil(offset / 2);
        if (row < BOUNDARY_BAND + 4 || row + 1 >= D - BOUNDARY_BAND - 4) {
          continue;
        }
        if (usedRows.some((u) => Math.abs(u - row) < minGap)) continue;
        if (placeAtRow(row)) {
          usedRows.push(row);
          return true;
        }
      }
      return false;
    };
    tryAround(Math.round(D * 0.34), 18);
    tryAround(Math.round(D * 0.66), 18);
    // 若仍有对岸未连通，继续在剩余河段加步行桥；极端兜底把残余河道填成浅滩
    let guard = 0;
    while (!this.allWalkableReachable() && guard < 6) {
      let placed = false;
      for (let row = BOUNDARY_BAND + 5; row < D - BOUNDARY_BAND - 6; row += 3) {
        if (usedRows.some((u) => Math.abs(u - row) < 7)) continue;
        if (placeAtRow(row)) {
          usedRows.push(row);
          placed = true;
          break;
        }
      }
      if (!placed) break;
      guard++;
    }
    if (!this.allWalkableReachable()) {
      for (let i = 0; i < D * D; i++) {
        if (
          this.tiles[i] === C_WATER &&
          ((this.flags[i] as number) & F_RIVER) !== 0
        ) {
          this.tiles[i] = C_FLOOR;
          this.flags[i] = (this.flags[i] as number) & ~F_RIVER;
        }
      }
    }
  }

  /** 弯曲道路跨河后可能把河面切成孤立水珠，填成河岸草格避免碎斑 */
  private pruneIsolatedRiverWater(): void {
    if (this.theme !== "wilds") return;
    for (let pass = 0; pass < 12; pass++) {
      let changed = false;
      for (let y = 1; y < D - 1; y++) {
        for (let x = 1; x < D - 1; x++) {
          const idx = this.i(x, y);
          if (
            this.tiles[idx] !== C_WATER ||
            ((this.flags[idx] as number) & F_RIVER) === 0
          ) {
            continue;
          }
          let same = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              if (this.tiles[this.i(x + dx, y + dy)] === C_WATER) same++;
            }
          }
          if (same < 2) {
            this.tiles[idx] = C_GRASS;
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
  }

  /* ---------- 2) 中央广场 ---------- */

  private carvePlaza(): void {
    if (this.spawnDistrict) {
      this.plazaCx = D / 2;
      this.plazaCy = D / 2;
      this.plazaRx = PLAZA_RADIUS_MIN + 1;
      this.plazaRy = PLAZA_RADIUS_MIN + 1;
    } else {
      const baseJx = Math.floor(this.rng.range(-6, 7));
      const baseJy = Math.floor(this.rng.range(-6, 7));
      const r = PLAZA_RADIUS_MIN + this.rng.int(PLAZA_RADIUS_VAR);
      const rx = r + this.rng.int(2);
      const ry = r;
      let cx = D / 2 + baseJx;
      let cy = D / 2 + baseJy;
      // 广场选址避开河流（含河岸缓冲），实在避不开才在河岸边贴邻而建
      let found = false;
      for (let attempt = 0; attempt < 14; attempt++) {
        const tx =
          attempt === 0 ? cx : D / 2 + Math.floor(this.rng.range(-10, 11));
        const ty =
          attempt === 0 ? cy : D / 2 + Math.floor(this.rng.range(-10, 11));
        let conflict = false;
        const reachX = rx + 3;
        const reachY = ry + 3;
        for (
          let yy = Math.max(0, Math.floor(ty - reachY));
          yy <= Math.min(D - 1, ty + reachY) && !conflict;
          yy++
        ) {
          for (
            let xx = Math.max(0, Math.floor(tx - reachX));
            xx <= Math.min(D - 1, tx + reachX);
            xx++
          ) {
            if (!(this.flagAt(xx, yy) & F_RIVER)) continue;
            const nx = (xx + 0.5 - tx) / reachX;
            const ny = (yy + 0.5 - ty) / reachY;
            if (nx * nx + ny * ny <= 1) {
              conflict = true;
              break;
            }
          }
        }
        if (!conflict) {
          cx = tx;
          cy = ty;
          found = true;
          break;
        }
      }
      if (!found) {
        cx = D / 2 + baseJx;
        cy = D / 2 + baseJy;
      }
      this.plazaCx = cx;
      this.plazaCy = cy;
      this.plazaRx = rx;
      this.plazaRy = ry;
    }
    const reach = Math.ceil(
      Math.max(this.plazaRx, this.plazaRy, SPAWN_CLEAR_RADIUS) + 2,
    );
    for (
      let y = Math.max(0, Math.floor(this.plazaCy - reach));
      y <= Math.min(D - 1, this.plazaCy + reach);
      y++
    ) {
      for (
        let x = Math.max(0, Math.floor(this.plazaCx - reach));
        x <= Math.min(D - 1, this.plazaCx + reach);
        x++
      ) {
        const nx = (x + 0.5 - this.plazaCx) / this.plazaRx;
        const ny = (y + 0.5 - this.plazaCy) / this.plazaRy;
        const inEllipse = nx * nx + ny * ny <= 1;
        const inSpawnClear =
          this.spawnDistrict &&
          Math.hypot(x + 0.5 - this.plazaCx, y + 0.5 - this.plazaCy) <=
            SPAWN_CLEAR_RADIUS;
        if (!inEllipse && !inSpawnClear) continue;
        // 广场不覆盖边界屏障、门廊与河流
        if (this.flagAt(x, y) & (F_BOUNDARY | F_RIVER)) continue;
        this.tiles[this.i(x, y)] = C_FLOOR;
        this.addFlag(x, y, F_PLAZA);
      }
    }
    if (this.spawnDistrict) this.requiredPoints.push({ x: D / 2, y: D / 2 });
    else
      this.requiredPoints.push({
        x: Math.floor(this.plazaCx),
        y: Math.floor(this.plazaCy),
      });
  }

  /* ---------- 3) 交互地标空地 ---------- */

  private placeLandmarks(): void {
    if (this.spawnDistrict) {
      // 出生片区灵泉绕营地随机取一个方位，避免每局开始都朝同一个方向
      const ang = this.rng.range(0, Math.PI * 2);
      const dist = 24 + this.rng.range(-1.5, 2.5);
      this.findLandmarkSpot(
        "shrine",
        D / 2 + Math.cos(ang) * dist,
        D / 2 + Math.sin(ang) * dist,
      );
      return;
    }
    // 四个方向随机旋转相位与半径：2 灵泉 + 1 祭坛 + 1 藏宝，不再固定落在地图四角
    const kinds: LandmarkKind[] = ["altar", "shrine", "shrine", "ruin"];
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = this.rng.int(i + 1);
      const tmp = kinds[i] as LandmarkKind;
      kinds[i] = kinds[j] as LandmarkKind;
      kinds[j] = tmp;
    }
    const phase = this.rng.range(0, Math.PI * 2);
    for (let k = 0; k < kinds.length; k++) {
      const ang =
        phase + (k / kinds.length) * Math.PI * 2 + this.rng.range(-0.32, 0.32);
      const rad = 24 + this.rng.range(0, 7);
      this.findLandmarkSpot(
        kinds[k] as LandmarkKind,
        D / 2 + Math.cos(ang) * rad,
        D / 2 + Math.sin(ang) * rad,
      );
    }
  }

  private landmarkRadius(kind: LandmarkKind): number {
    return kind === "shrine"
      ? Math.max(5, LANDMARK_CLEAR_RADIUS - 2)
      : LANDMARK_CLEAR_RADIUS;
  }

  private findLandmarkSpot(
    kind: LandmarkKind,
    baseX: number,
    baseY: number,
  ): void {
    const clearR = this.landmarkRadius(kind);
    const bx = Math.round(baseX);
    const by = Math.round(baseY);
    // 以首选象限点为中心、按距离由近到远系统搜索，避开河道/地标/广场/门廊
    const offsets: { dx: number; dy: number; d2: number }[] = [];
    const maxShift = 30;
    for (let dy = -maxShift; dy <= maxShift; dy++) {
      for (let dx = -maxShift; dx <= maxShift; dx++) {
        offsets.push({ dx, dy, d2: dx * dx + dy * dy });
      }
    }
    offsets.sort((a, b) => a.d2 - b.d2 || a.dy - b.dy || a.dx - b.dx);
    for (const off of offsets) {
      const cx = bx + off.dx;
      const cy = by + off.dy;
      if (
        cx < clearR + 5 ||
        cy < clearR + 5 ||
        cx >= D - clearR - 5 ||
        cy >= D - clearR - 5
      ) {
        continue;
      }
      if (
        Math.hypot(cx - this.plazaCx, cy - this.plazaCy) <
        Math.max(this.plazaRx, this.plazaRy) + clearR + 2
      ) {
        continue;
      }
      let ok = true;
      for (const lc of this.landmarkCenters) {
        if (
          Math.hypot(cx - lc.x, cy - lc.y) <
          clearR + LANDMARK_CLEAR_RADIUS + 3
        ) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      // 与边界屏障/门廊/河流保持净空，保证交互半径与石环都能落地
      for (let yy = cy - clearR; yy <= cy + clearR && ok; yy++) {
        for (let xx = cx - clearR; xx <= cx + clearR; xx++) {
          if (!this.inBounds(xx, yy)) continue;
          if (Math.hypot(xx - cx, yy - cy) > clearR) continue;
          const f = this.flagAt(xx, yy);
          if (f & (F_BOUNDARY | F_ROAD | F_PLAZA | F_RIVER)) {
            ok = false;
            break;
          }
        }
      }
      if (!ok) continue;
      this.addLandmark(kind, cx, cy);
      return;
    }
    // 理论兜底：仍用整数中心，不产生半格偏移
    this.addLandmark(kind, bx, by);
  }

  private addLandmark(kind: LandmarkKind, cx: number, cy: number): boolean {
    const R = this.landmarkRadius(kind);
    for (let yy = Math.max(0, cy - R); yy <= Math.min(D - 1, cy + R); yy++) {
      for (let xx = Math.max(0, cx - R); xx <= Math.min(D - 1, cx + R); xx++) {
        if (Math.hypot(xx - cx, yy - cy) > R) continue;
        // 只清掉非建筑/非地标格，广场保持原样
        const f = this.flagAt(xx, yy);
        if (f & F_PLAZA) continue;
        this.tiles[this.i(xx, yy)] = C_FLOOR;
        this.flags[this.i(xx, yy)] = F_LANDMARK;
      }
    }
    // 地标石环：灵泉 / 祭坛外圈 6 根石柱、藏宝遗迹外圈 8 根石柱（藏宝守卫刷在石环内圈）
    const ringCount = kind === "ruin" ? 8 : 6;
    const ringRadius = kind === "shrine" ? 5.2 : kind === "altar" ? 5.8 : 7.6;
    const phase = (hashInt(cx, cy, this.seed ^ 0x5a1e) % 628) / 100;
    for (let k = 0; k < ringCount; k++) {
      const ang = phase + (k / ringCount) * Math.PI * 2;
      const px = Math.round(cx + Math.cos(ang) * ringRadius - 0.5);
      const py = Math.round(cy + Math.sin(ang) * ringRadius - 0.5);
      if (!this.inBounds(px, py)) continue;
      const idx = this.i(px, py);
      const f = this.flags[idx] as number;
      if (f & (F_PLAZA | F_BUILDING | F_BOUNDARY)) continue;
      if (this.tiles[idx] !== C_FLOOR) continue;
      this.tiles[idx] = C_PILLAR;
    }
    this.landmarkCenters.push({ x: cx, y: cy });
    this.requiredPoints.push({ x: cx, y: cy });
    this.plan.landmarks.push({
      id: `${this.dx},${this.dy}:${this.plan.landmarks.length}`,
      kind,
      x: this.dx * D + cx + 0.5,
      y: this.dy * D + cy + 0.5,
    });
    return true;
  }

  /* ---------- 4) 路网 ---------- */

  private stampSegment(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    half: number,
  ): void {
    if (x0 === x1) {
      const lo = Math.min(y0, y1);
      const hi = Math.max(y0, y1);
      for (let y = lo; y <= hi; y++) {
        for (let dx = -half; dx <= half; dx++) this.stampRoad(x0 + dx, y);
      }
    } else {
      const lo = Math.min(x0, x1);
      const hi = Math.max(x0, x1);
      for (let x = lo; x <= hi; x++) {
        for (let dy = -half; dy <= half; dy++) this.stampRoad(x, y0 + dy);
      }
    }
  }

  /** 任意方向粗线段（格坐标为线段端点，半径按格数计） */
  private stampThickSegment(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    const r2 = radius * radius + 1e-6;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - radius - 1));
    const maxX = Math.min(D - 1, Math.ceil(Math.max(x0, x1) + radius + 1));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - radius - 1));
    const maxY = Math.min(D - 1, Math.ceil(Math.max(y0, y1) + radius + 1));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const t =
          len2 > 1e-9
            ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / len2))
            : 0;
        const qx = x0 + dx * t;
        const qy = y0 + dy * t;
        const ex = x - qx;
        const ey = y - qy;
        if (ex * ex + ey * ey <= r2) this.stampRoad(x, y);
      }
    }
  }

  private stampPolyline(
    points: readonly (readonly [number, number])[],
    radius: number,
  ): void {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i] as readonly [number, number];
      const b = points[i + 1] as readonly [number, number];
      this.stampThickSegment(a[0], a[1], b[0], b[1], radius);
    }
  }

  private thickCells(
    points: readonly (readonly [number, number])[],
    radius: number,
  ): { x: number; y: number }[] {
    const seen = new Set<number>();
    const out: { x: number; y: number }[] = [];
    const r2 = radius * radius + 1e-6;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i] as readonly [number, number];
      const b = points[i + 1] as readonly [number, number];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const minX = Math.max(0, Math.floor(Math.min(a[0], b[0]) - radius - 1));
      const maxX = Math.min(
        D - 1,
        Math.ceil(Math.max(a[0], b[0]) + radius + 1),
      );
      const minY = Math.max(0, Math.floor(Math.min(a[1], b[1]) - radius - 1));
      const maxY = Math.min(
        D - 1,
        Math.ceil(Math.max(a[1], b[1]) + radius + 1),
      );
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const key = y * D + x;
          if (seen.has(key)) continue;
          const t =
            len2 > 1e-9
              ? Math.max(
                  0,
                  Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2),
                )
              : 0;
          const qx = a[0] + dx * t;
          const qy = a[1] + dy * t;
          const ex = x - qx;
          const ey = y - qy;
          if (ex * ex + ey * ey <= r2) {
            seen.add(key);
            out.push({ x, y });
          }
        }
      }
    }
    return out;
  }

  /** 每个片区保证一条 5 格宽主街：随机斜向/弧形穿过片区，避开地标与封闭边 */
  private stampMainStreet(horizontal: boolean): void {
    const margin = BOUNDARY_BAND + 7;
    const boxMax = D - 1 - margin;
    const baseAngle = horizontal ? 0 : Math.PI / 2;
    for (let attempt = 0; attempt < 22; attempt++) {
      const angle = baseAngle + this.rng.range(-0.62, 0.62);
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);
      const nx = -dirY;
      const ny = dirX;
      const cxp = Math.max(
        margin,
        Math.min(boxMax, this.plazaCx + this.rng.range(-9, 9)),
      );
      const cyp = Math.max(
        margin,
        Math.min(boxMax, this.plazaCy + this.rng.range(-9, 9)),
      );
      const clip = (ux: number, uy: number): number => {
        let t = 1e9;
        if (ux > 1e-6) t = Math.min(t, (boxMax - cxp) / ux);
        else if (ux < -1e-6) t = Math.min(t, (margin - cxp) / ux);
        if (uy > 1e-6) t = Math.min(t, (boxMax - cyp) / uy);
        else if (uy < -1e-6) t = Math.min(t, (margin - cyp) / uy);
        return Math.max(0, t);
      };
      const tPos = clip(dirX, dirY);
      const tNeg = clip(-dirX, -dirY);
      if (tPos < 18 || tNeg < 18) continue;
      const ax = cxp - dirX * tNeg;
      const ay = cyp - dirY * tNeg;
      const bx = cxp + dirX * tPos;
      const by = cyp + dirY * tPos;
      const b1 = this.rng.range(-8, 8);
      const b2 = this.rng.range(-8, 8);
      const clampBox = (v: number): number =>
        Math.max(margin, Math.min(boxMax, v));
      const m1x = clampBox(ax + (bx - ax) * 0.34 + nx * b1);
      const m1y = clampBox(ay + (by - ay) * 0.34 + ny * b1);
      const m2x = clampBox(ax + (bx - ax) * 0.67 + nx * b2);
      const m2y = clampBox(ay + (by - ay) * 0.67 + ny * b2);
      const pts: [number, number][] = [
        [ax, ay],
        [m1x, m1y],
        [m2x, m2y],
        [bx, by],
      ];
      const cells = this.thickCells(pts, 2);
      let clear = true;
      for (const c of cells) {
        const f = this.flagAt(c.x, c.y);
        if (f & (F_LANDMARK | F_BOUNDARY)) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      this.stampPolyline(pts, 2);
      return;
    }
    // 兜底：走廊式直线主街（避开地标净空）
    const offsets = [0, -6, 6, -10, 10, -3, 3, -13, 13, -17, 17];
    const shift = this.rng.int(offsets.length);
    for (let s = 0; s < offsets.length; s++) {
      const delta = offsets[(shift + s) % offsets.length] as number;
      const cx = Math.round(this.plazaCx + (horizontal ? 0 : delta));
      const cy = Math.round(this.plazaCy + (horizontal ? delta : 0));
      if (
        cx < BOUNDARY_BAND + 8 ||
        cx > D - BOUNDARY_BAND - 8 ||
        cy < BOUNDARY_BAND + 8 ||
        cy > D - BOUNDARY_BAND - 8
      )
        continue;
      let clear = true;
      for (let k = -2; k <= 2 && clear; k++) {
        if (horizontal) {
          for (let x = BOUNDARY_BAND + 2; x < D - BOUNDARY_BAND - 2; x++) {
            if (this.flagAt(x, cy + k) & (F_LANDMARK | F_BOUNDARY)) {
              clear = false;
              break;
            }
          }
        } else {
          for (let y = BOUNDARY_BAND + 2; y < D - BOUNDARY_BAND - 2; y++) {
            if (this.flagAt(cx + k, y) & (F_LANDMARK | F_BOUNDARY)) {
              clear = false;
              break;
            }
          }
        }
      }
      if (!clear) continue;
      if (horizontal) {
        this.stampSegment(BOUNDARY_BAND + 2, cy, D - BOUNDARY_BAND - 3, cy, 2);
      } else {
        this.stampSegment(cx, BOUNDARY_BAND + 2, cx, D - BOUNDARY_BAND - 3, 2);
      }
      return;
    }
  }

  /** 环路：绕广场的不规则多边形（随机旋转、边数、径向起伏），边线为 3 格宽 */
  private stampLoopRoad(): void {
    const margin = 10;
    const boxMax = D - 11;
    const n = 5 + this.rng.int(4);
    const phase = this.rng.range(0, Math.PI * 2);
    const rx = this.plazaRx + 7 + this.rng.range(0, 4);
    const ry = this.plazaRy + 7 + this.rng.range(0, 4);
    const pts: [number, number][] = [];
    for (let k = 0; k < n; k++) {
      const ang = phase + (k / n) * Math.PI * 2 + this.rng.range(-0.2, 0.2);
      const rr = this.rng.range(0.94, 1.16);
      pts.push([
        Math.max(
          margin,
          Math.min(boxMax, this.plazaCx + Math.cos(ang) * rx * rr),
        ),
        Math.max(
          margin,
          Math.min(boxMax, this.plazaCy + Math.sin(ang) * ry * rr),
        ),
      ]);
    }
    this.stampPolyline([...pts, pts[0] as [number, number]], 1);
  }

  /** 巷道：从广场边缘伸出的多条 3 格宽斜向弯曲支路 */
  private stampAlleyBranches(): void {
    const branches = ALLEY_BRANCH_BASE + this.rng.int(ALLEY_BRANCH_VAR);
    const phase = this.rng.range(0, Math.PI * 2);
    for (let k = 0; k < branches; k++) {
      const ang =
        phase + (k / branches) * Math.PI * 2 + this.rng.range(-0.45, 0.45);
      const len = 16 + this.rng.range(0, 18);
      const sx = this.plazaCx + Math.cos(ang) * (this.plazaRx + 1.5);
      const sy = this.plazaCy + Math.sin(ang) * (this.plazaRy + 1.5);
      const bend = this.rng.range(-0.35, 0.35);
      const mx = sx + Math.cos(ang + bend) * len * 0.55;
      const my = sy + Math.sin(ang + bend) * len * 0.55;
      const ex = sx + Math.cos(ang - bend * 0.5) * len;
      const ey = sy + Math.sin(ang - bend * 0.5) * len;
      const clampP = (v: number): number =>
        Math.max(BOUNDARY_BAND + 4, Math.min(D - BOUNDARY_BAND - 5, v));
      const pts: [number, number][] = [
        [sx, sy],
        [clampP(mx), clampP(my)],
        [clampP(ex), clampP(ey)],
      ];
      const cells = this.thickCells(pts, 1);
      if (cells.some((c) => this.flagAt(c.x, c.y) & F_LANDMARK)) continue;
      this.stampPolyline(pts, 1);
    }
  }

  /** 从广场边缘向地标/空地引出多条 2 格宽弯曲窄巷，打散均质路网 */
  private stampNarrowLanes(): void {
    const laneCount = this.spawnDistrict
      ? 2
      : NARROW_LANE_BASE + this.rng.int(NARROW_LANE_VAR);
    const landmarkPool = this.landmarkCenters.slice();
    for (let k = 0; k < laneCount; k++) {
      const useLandmark = landmarkPool.length > 0 && this.rng.next() < 0.85;
      let target: { x: number; y: number };
      if (useLandmark) {
        target = landmarkPool.splice(
          this.rng.int(landmarkPool.length),
          1,
        )[0] as { x: number; y: number };
      } else {
        const ang = this.rng.range(0, Math.PI * 2);
        const rad = 14 + this.rng.int(14);
        target = {
          x: Math.max(
            12,
            Math.min(D - 13, Math.round(this.plazaCx + Math.cos(ang) * rad)),
          ),
          y: Math.max(
            12,
            Math.min(D - 13, Math.round(this.plazaCy + Math.sin(ang) * rad)),
          ),
        };
      }
      const dx = target.x - this.plazaCx;
      const dy = target.y - this.plazaCy;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      const startR = Math.min(this.plazaRx, this.plazaRy) * 0.72 + 1;
      const sx = this.plazaCx + ux * startR;
      const sy = this.plazaCy + uy * startR;
      const j1 = this.rng.range(-3.5, 3.5);
      const j2 = this.rng.range(-2.5, 2.5);
      const p1x = sx + (target.x - sx) * 0.36 + nx * j1;
      const p1y = sy + (target.y - sy) * 0.36 + ny * j1;
      const p2x = sx + (target.x - sx) * 0.7 + nx * j2;
      const p2y = sy + (target.y - sy) * 0.7 + ny * j2;
      const pts: [number, number][] = [
        [sx + 0.5, sy + 0.5],
        [p1x + 0.5, p1y + 0.5],
        [p2x + 0.5, p2y + 0.5],
        [target.x + 0.5, target.y + 0.5],
      ];
      this.stampPolyline(pts, 0.68);
    }
  }

  /** 跨片区中部的弯曲连通巷道：在广场外围扯出若干条短捷斜向小路，丰富绕行与交叉选择 */
  private stampCrossConnectors(): void {
    const count = CROSS_CONNECTOR_BASE + this.rng.int(CROSS_CONNECTOR_VAR);
    const margin = BOUNDARY_BAND + 8;
    for (let k = 0; k < count; k++) {
      const baseAng = this.rng.range(0, Math.PI * 2);
      const r1 = 15 + this.rng.range(0, 13);
      const r2 = 15 + this.rng.range(0, 13);
      const a1 = baseAng + this.rng.range(-0.5, 0.5);
      const a2 = a1 + Math.PI + this.rng.range(-0.7, 0.7);
      const clampXY = (v: number): number =>
        Math.max(margin, Math.min(D - 1 - margin, v));
      const x0 = clampXY(this.plazaCx + Math.cos(a1) * r1);
      const y0 = clampXY(this.plazaCy + Math.sin(a1) * r1);
      const x1 = clampXY(this.plazaCx + Math.cos(a2) * r2);
      const y1 = clampXY(this.plazaCy + Math.sin(a2) * r2);
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) continue;
      const nx = -dy / dist;
      const ny = dx / dist;
      const bend = this.rng.range(-0.22, 0.22) * dist;
      const mx = clampXY(x0 + dx * 0.5 + nx * bend);
      const my = clampXY(y0 + dy * 0.5 + ny * bend);
      const pts: [number, number][] = [
        [x0, y0],
        [mx, my],
        [x1, y1],
      ];
      const cells = this.thickCells(pts, 1);
      if (cells.some((c) => this.flagAt(c.x, c.y) & F_LANDMARK)) continue;
      this.stampPolyline(pts, 1);
    }
  }

  private stampRoad(x: number, y: number): void {
    if (!this.inBounds(x, y)) return;
    if (
      x < BOUNDARY_BAND ||
      y < BOUNDARY_BAND ||
      x >= D - BOUNDARY_BAND ||
      y >= D - BOUNDARY_BAND
    )
      return;
    const idx = this.i(x, y);
    const f = this.flagAt(x, y);
    const tile = this.tiles[idx] as number;
    if (f & F_RIVER) {
      // 道路跨河自动变成同宽木桥；河岸带直接铺路
      if (tile === C_WATER) {
        this.tiles[idx] = C_BRIDGE;
        this.flags[idx] = f | F_ROAD;
        return;
      }
    } else if (f & (F_PLAZA | F_LANDMARK | F_BUILDING | F_BOUNDARY)) {
      return;
    }
    if (tile === C_WALL || tile === C_TREE) return;
    this.tiles[idx] = C_PATH;
    this.flags[idx] = (f & ~F_FEATURE) | F_ROAD;
  }

  private routeToPlaza(
    ax: number,
    ay: number,
    half: number,
    horizontalFirst: boolean,
  ): void {
    const tx = this.plazaCx;
    const ty = this.plazaCy;
    const dx = tx - ax;
    const dy = ty - ay;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const bias = horizontalFirst ? 1 : -1;
    const b1 = this.rng.range(-0.24, 0.24) * dist;
    const b2 = this.rng.range(-0.18, 0.18) * dist * bias;
    const p1x = ax + dx * 0.32 + nx * b1;
    const p1y = ay + dy * 0.32 + ny * b1;
    const p2x = ax + dx * 0.69 - nx * b2;
    const p2y = ay + dy * 0.69 - ny * b2;
    this.stampPolyline(
      [
        [ax, ay],
        [p1x, p1y],
        [p2x, p2y],
        [tx, ty],
      ],
      half,
    );
  }

  private buildRoads(): void {
    // 门廊内侧入口先并入路网
    for (const g of this.gates) {
      this.requiredPoints.push({ x: g.innerX, y: g.innerY });
      this.stampRoad(g.innerX, g.innerY);
    }
    const pattern = this.spawnDistrict ? "cross" : this.archetype.road;
    const ordered = this.gates
      .slice()
      .sort((a, b) => (a.side === b.side ? 0 : a.side < b.side ? -1 : 1));
    const horizontal = ordered.filter((g) => g.side === "W" || g.side === "E");
    const vertical = ordered.filter((g) => g.side === "N" || g.side === "S");

    const useHorizontal =
      horizontal.length >= 2 ||
      (horizontal.length === 1 && vertical.length === 0) ||
      (horizontal.length === vertical.length && this.rng.next() < 0.5);

    const mainHorizontal =
      pattern === "avenue"
        ? useHorizontal
        : horizontal.length > vertical.length
          ? true
          : vertical.length > horizontal.length
            ? false
            : this.rng.next() < 0.5;

    // 每条门廊都通过带弯折的斜向宽路接到广场；主街方向的门廊加宽到 5 格
    for (let idx = 0; idx < ordered.length; idx++) {
      const g = ordered[idx] as Gate;
      const horizontalFirst =
        g.side === "W" || g.side === "E" ? idx % 2 === 0 : idx % 2 === 1;
      const onMainAxis = mainHorizontal
        ? g.side === "W" || g.side === "E"
        : g.side === "N" || g.side === "S";
      const half = onMainAxis ? 2 : 1;
      this.routeToPlaza(g.innerX, g.innerY, half, horizontalFirst);
    }

    if (pattern === "loop") {
      this.stampLoopRoad();
    } else if (pattern === "alley") {
      this.stampAlleyBranches();
    }

    this.stampMainStreet(mainHorizontal);
    this.stampNarrowLanes();
    this.stampCrossConnectors();
  }

  /* ---------- 5) 建筑文法 ---------- */

  private shapeMask(
    shape: ShapeId,
    w: number,
    h: number,
    rng: SmallRng,
  ): Uint8Array {
    const mask = new Uint8Array(w * h);
    const fill = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) {
        for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) {
          mask[y * w + x] = 1;
        }
      }
    };
    if (shape === "rect") {
      fill(0, 0, w, h);
    } else if (shape === "L") {
      fill(0, 0, w, h);
      const cw = Math.max(2, Math.floor(w * 0.42));
      const ch = Math.max(2, Math.floor(h * 0.42));
      const corner = rng.int(4);
      if (corner === 0) this.clearRect(mask, w, 0, 0, w - cw, 0, ch);
      else if (corner === 1) this.clearRect(mask, w, 0, w - cw, w, 0, ch);
      else if (corner === 2) this.clearRect(mask, w, 0, 0, w - cw, h - ch, h);
      else this.clearRect(mask, w, 0, w - cw, w, h - ch, h);
    } else if (shape === "U") {
      fill(0, 0, w, h);
      const nw = Math.max(3, Math.floor(w * 0.42));
      const nd = Math.max(3, Math.floor(h * 0.58));
      const side = rng.int(4);
      const x0 = Math.max(
        0,
        Math.min(w - nw, Math.floor((w - nw) / 2) + rng.int(3) - 1),
      );
      const y0 = Math.max(
        0,
        Math.min(h - nd, Math.floor((h - nd) / 2) + rng.int(3) - 1),
      );
      if (side === 0) this.clearRect(mask, w, 0, x0, x0 + nw, 0, nd);
      else if (side === 1) this.clearRect(mask, w, 0, x0, x0 + nw, h - nd, h);
      else if (side === 2) this.clearRect(mask, w, 0, 0, nd, y0, y0 + nw);
      else this.clearRect(mask, w, 0, w - nd, w, y0, y0 + nw);
    } else if (shape === "cross") {
      const vw = Math.max(4, Math.floor(w * 0.46));
      const hh = Math.max(4, Math.floor(h * 0.42));
      const vx = Math.max(
        0,
        Math.min(w - vw, Math.floor((w - vw) / 2) + rng.int(3) - 1),
      );
      const hy = Math.max(
        0,
        Math.min(h - hh, Math.floor((h - hh) / 2) + rng.int(3) - 1),
      );
      fill(vx, 0, vx + vw, h);
      fill(0, hy, w, hy + hh);
    } else if (shape === "chapel") {
      // 中殿 + 较窄后殿，后殿朝向四选一
      const dir = rng.int(4);
      if (dir < 2) {
        const naveW = Math.max(4, w - 4);
        const apseW = Math.max(3, w - 7);
        const naveX = Math.floor((w - naveW) / 2);
        const apseX = Math.floor((w - apseW) / 2);
        const apseH = Math.max(3, Math.floor(h * 0.3));
        if (dir === 0) {
          fill(naveX, 0, naveX + naveW, h - apseH);
          fill(apseX, h - apseH, apseX + apseW, h);
        } else {
          fill(apseX, 0, apseX + apseW, apseH);
          fill(naveX, apseH, naveX + naveW, h);
        }
      } else {
        const naveH = Math.max(4, h - 4);
        const apseH = Math.max(3, h - 7);
        const naveY = Math.floor((h - naveH) / 2);
        const apseY = Math.floor((h - apseH) / 2);
        const apseW = Math.max(3, Math.floor(w * 0.3));
        if (dir === 2) {
          fill(0, naveY, w - apseW, naveY + naveH);
          fill(w - apseW, apseY, w, apseY + apseH);
        } else {
          fill(apseW, apseY, w, apseY + apseH);
          fill(apseW, naveY, w, naveY + naveH);
        }
      }
    } else if (shape === "chamfer") {
      fill(0, 0, w, h);
      const maxCut = Math.max(1, Math.floor(Math.min(w, h) * 0.3));
      const cuts = [0, 0, 0, 0];
      let totalCut = 0;
      for (let c = 0; c < 4; c++) {
        if (rng.next() < 0.72) {
          cuts[c] = 1 + rng.int(maxCut);
          totalCut += cuts[c]!;
        }
      }
      if (totalCut > 0) {
        const next = mask.slice();
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            for (let c = 0; c < 4; c++) {
              const cut = cuts[c] as number;
              if (cut <= 0) continue;
              const dx = c % 2 === 0 ? x : w - 1 - x;
              const dy = c < 2 ? y : h - 1 - y;
              if (dx + dy < cut) {
                next[y * w + x] = 0;
                break;
              }
            }
          }
        }
        let area = 0;
        for (let i = 0; i < next.length; i++) area += next[i] as number;
        if (area >= Math.ceil(w * h * 0.45)) mask.set(next);
      }
    } else if (shape === "wedge") {
      const maxInset = Math.max(1, Math.floor(w * 0.24));
      const topL = rng.int(maxInset + 1);
      const topR = rng.int(maxInset + 1);
      const botL = rng.int(maxInset + 1);
      const botR = rng.int(maxInset + 1);
      for (let y = 0; y < h; y++) {
        const t = h <= 1 ? 0 : y / (h - 1);
        const l = Math.round(topL + (botL - topL) * t);
        const r = Math.round(topR + (botR - topR) * t);
        const x0 = Math.min(w - 3, Math.max(0, l));
        const x1 = Math.max(x0 + 3, Math.min(w, w - r));
        fill(x0, y, x1, y + 1);
      }
    } else {
      // diamond：斜切菱形/近似八边形大厅，用超椭圆指数让内部空间够用
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const nx = Math.abs((x + 0.5 - w / 2) / (w / 2));
          const ny = Math.abs((y + 0.5 - h / 2) / (h / 2));
          if (Math.pow(nx, 1.3) + Math.pow(ny, 1.3) <= 1) {
            mask[y * w + x] = 1;
          }
        }
      }
    }
    let any = false;
    for (let i = 0; i < mask.length; i++) {
      if (mask[i]) {
        any = true;
        break;
      }
    }
    if (!any) fill(0, 0, w, h);
    return mask;
  }

  private clearRect(
    mask: Uint8Array,
    w: number,
    _h: number,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
  ): void {
    for (let y = Math.max(0, y0); y < y1; y++) {
      for (let x = Math.max(0, x0); x < x1; x++) mask[y * w + x] = 0;
    }
  }

  private canPlaceRect(
    x: number,
    y: number,
    w: number,
    h: number,
    gap: number,
  ): boolean {
    const x0 = x - gap;
    const y0 = y - gap;
    const x1 = x + w + gap;
    const y1 = y + h + gap;
    if (
      x0 < BOUNDARY_BAND + 1 ||
      y0 < BOUNDARY_BAND + 1 ||
      x1 > D - BOUNDARY_BAND - 1 ||
      y1 > D - BOUNDARY_BAND - 1
    )
      return false;
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        const f = this.flags[this.i(xx, yy)] as number;
        if (f & F_RESERVED) return false;
        // 也避免压在地标空地、危险地形或已有树/水等特殊地形上
        const code = this.tiles[this.i(xx, yy)] as number;
        if (code !== C_FLOOR && code !== C_GRASS) return false;
      }
    }
    return true;
  }

  private findSpot(
    w: number,
    h: number,
    nearPlaza: boolean,
  ): { x: number; y: number } | null {
    const maxX = D - BOUNDARY_BAND - 3 - w;
    const maxY = D - BOUNDARY_BAND - 3 - h;
    const minX = BOUNDARY_BAND + 2;
    const minY = BOUNDARY_BAND + 2;
    if (maxX < minX || maxY < minY) return null;
    if (nearPlaza) {
      const radiusBase =
        Math.max(this.plazaRx, this.plazaRy) + Math.max(w, h) * 0.5 + 2.2;
      for (let t = 0; t < 48; t++) {
        const ang = this.spawnDistrict
          ? ((t % 8) / 8) * Math.PI * 2 +
            Math.floor(t / 8) * 0.17 +
            this.rng.range(-0.12, 0.12)
          : this.rng.range(0, Math.PI * 2);
        const rad =
          radiusBase +
          (this.spawnDistrict ? Math.floor(t / 8) * 0.7 : t * 0.45);
        const cx = Math.round(this.plazaCx + Math.cos(ang) * rad);
        const cy = Math.round(this.plazaCy + Math.sin(ang) * rad);
        const x = cx - Math.floor(w / 2);
        const y = cy - Math.floor(h / 2);
        if (x < minX || y < minY || x > maxX || y > maxY) continue;
        if (this.canPlaceRect(x, y, w, h, BUILDING_GAP)) return { x, y };
      }
    }
    for (let t = 0; t < 260; t++) {
      const x = minX + this.rng.int(maxX - minX + 1);
      const y = minY + this.rng.int(maxY - minY + 1);
      if (this.canPlaceRect(x, y, w, h, BUILDING_GAP)) return { x, y };
    }
    return null;
  }

  private nearestAccessDistance(x: number, y: number): number {
    let best = 999;
    // 只扫描广场边界/道路/地标与边界门廊，计算一侧中点到最近可达格的曼哈顿距离
    const cx = x;
    const cy = y;
    for (let yy = Math.max(0, cy - 14); yy <= Math.min(D - 1, cy + 14); yy++) {
      for (
        let xx = Math.max(0, cx - 14);
        xx <= Math.min(D - 1, cx + 14);
        xx++
      ) {
        const f = this.flagAt(xx, yy);
        if (f & (F_ROAD | F_PLAZA | F_LANDMARK)) {
          const d = Math.abs(xx - cx) + Math.abs(yy - cy);
          if (d < best) best = d;
        }
      }
    }
    return best;
  }

  private placeBuilding(
    kind: string,
    role: StructureRole,
    shape: ShapeId,
    w: number,
    h: number,
    roofed: boolean,
    nearPlaza: boolean,
  ): MapStructure | null {
    const spot = this.findSpot(w, h, nearPlaza);
    if (!spot) return null;
    const { x, y } = spot;
    const infoIndex = this.plan.structures.length + 1;
    const variant = this.rng.int(4);
    const doors: { x: number; y: number }[] = [];
    const mask = this.shapeMask(shape, w, h, this.rng);
    const snapTiles = new Uint8Array(w * h);
    const snapFlags = new Uint8Array(w * h);
    const snapStruct = new Uint16Array(w * h);
    for (let ly = 0; ly < h; ly++) {
      for (let lx = 0; lx < w; lx++) {
        const idx = this.i(x + lx, y + ly);
        snapTiles[ly * w + lx] = this.tiles[idx] as number;
        snapFlags[ly * w + lx] = this.flags[idx] as number;
        snapStruct[ly * w + lx] = this.structIdx[idx] as number;
      }
    }
    // 清除门廊/内部可能残留的草/树并登记占地
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        const idx = this.i(xx, yy);
        if (!mask[(yy - y) * w + (xx - x)]) continue;
        this.flags[idx] = (this.flags[idx] as number) | F_BUILDING;
      }
    }
    let chestSpotLocal: { x: number; y: number } | null = null;
    if (roofed && role === "sealed") {
      // 保留兼容的完全封闭体：整块占地都是墙，瓦片由结构元数据驱动屋顶
      for (let yy = y; yy < y + h; yy++) {
        for (let xx = x; xx < x + w; xx++) {
          const idx = this.i(xx, yy);
          if (!mask[(yy - y) * w + (xx - x)]) continue;
          this.tiles[idx] = C_WALL;
          this.structIdx[idx] = infoIndex;
          this.flags[idx] = (this.flags[idx] as number) | F_BUILDING;
        }
      }
    } else {
      // 开放建筑：边界为墙，内部为地板
      const isBoundary = new Uint8Array(w * h);
      for (let ly = 0; ly < h; ly++) {
        for (let lx = 0; lx < w; lx++) {
          if (!mask[ly * w + lx]) continue;
          let boundary = false;
          for (const [ox, oy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            const nx = lx + ox;
            const ny = ly + oy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
              boundary = true;
              break;
            }
            if (!mask[ny * w + nx]) {
              boundary = true;
              break;
            }
          }
          if (boundary) isBoundary[ly * w + lx] = 1;
          const idx = this.i(x + lx, y + ly);
          this.structIdx[idx] = infoIndex;
          this.tiles[idx] = boundary ? C_WALL : C_FLOOR;
          this.flags[idx] = (this.flags[idx] as number) | F_BUILDING;
        }
      }
      // 室内断墙/隔断：随机方向短墙段，打断空旷的方盒子厅堂，同时保持室内连通
      const innerSolid = new Uint8Array(w * h);
      let baseInteriorTotal = 0;
      for (let ly = 0; ly < h; ly++) {
        for (let lx = 0; lx < w; lx++) {
          if (mask[ly * w + lx] && !isBoundary[ly * w + lx]) {
            baseInteriorTotal++;
          }
        }
      }
      const interiorConnected = (): boolean => {
        let first = -1;
        let total = 0;
        for (let i = 0; i < w * h; i++) {
          if (mask[i] && !isBoundary[i] && !innerSolid[i]) {
            total++;
            if (first < 0) first = i;
          }
        }
        if (first < 0) return false;
        const seen = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let head = 0;
        let tail = 0;
        seen[first] = 1;
        queue[tail++] = first;
        while (head < tail) {
          const cur = queue[head++] as number;
          const lx = cur % w;
          const ly = (cur / w) | 0;
          for (const [ox, oy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            const nx = lx + ox;
            const ny = ly + oy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const ni = ny * w + nx;
            if (seen[ni]) continue;
            if (!mask[ni] || isBoundary[ni] || innerSolid[ni]) continue;
            seen[ni] = 1;
            queue[tail++] = ni;
          }
        }
        return tail === total;
      };
      const innerWallTries =
        role === "house"
          ? 0
          : baseInteriorTotal >= 74
            ? 2
            : baseInteriorTotal >= 30
              ? 1
              : 0;
      for (let s = 0; s < innerWallTries; s++) {
        for (let attempt = 0; attempt < 7; attempt++) {
          const dirs: readonly (readonly [number, number])[] = [
            [1, 0],
            [0, 1],
            [1, 1],
            [1, -1],
          ];
          const dir = this.rng.pick(dirs);
          const maxLen = Math.max(
            2,
            Math.min(4, Math.floor(Math.min(w, h) * 0.36)),
          );
          const len = 2 + this.rng.int(maxLen - 1);
          const sx = this.rng.int(w);
          const sy = this.rng.int(h);
          const cells: [number, number][] = [];
          let ok = true;
          for (let k = 0; k < len; k++) {
            const nx = sx + dir[0] * k;
            const ny = sy + dir[1] * k;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
              ok = false;
              break;
            }
            const ni = ny * w + nx;
            if (!mask[ni] || isBoundary[ni] || innerSolid[ni]) {
              ok = false;
              break;
            }
            cells.push([nx, ny]);
          }
          if (!ok) continue;
          for (const [cx, cy] of cells) innerSolid[cy * w + cx] = 1;
          if (interiorConnected()) {
            for (const [cx, cy] of cells) {
              this.tiles[this.i(x + cx, y + cy)] = C_WALL;
            }
            break;
          }
          for (const [cx, cy] of cells) innerSolid[cy * w + cx] = 0;
        }
      }

      // 门洞：在任意朝向的边界上枚举 2 格宽相邻墙格，按到路网/广场的距离排序，贪心选门直到室内全连通
      interface DoorRun {
        side: "N" | "S" | "W" | "E";
        cells: [number, number][];
        score: number;
        key: string;
      }
      const candidates: DoorRun[] = [];
      const hasMaskAt = (lx: number, ly: number): boolean =>
        lx >= 0 && ly >= 0 && lx < w && ly < h && mask[ly * w + lx] === 1;
      const pairSide = (
        a: [number, number],
        b: [number, number],
      ): "N" | "S" | "W" | "E" => {
        if (a[1] === b[1]) {
          const row = a[1];
          const lo = Math.min(a[0], b[0]);
          const hi = Math.max(a[0], b[0]);
          let extN = 0;
          let extS = 0;
          for (let cx = lo; cx <= hi; cx++) {
            if (!hasMaskAt(cx, row - 1)) extN++;
            if (!hasMaskAt(cx, row + 1)) extS++;
          }
          if (extN > 0 && extN >= extS) return "N";
          if (extS > 0) return "S";
        } else {
          const col = a[0];
          const lo = Math.min(a[1], b[1]);
          const hi = Math.max(a[1], b[1]);
          let extW = 0;
          let extE = 0;
          for (let cy = lo; cy <= hi; cy++) {
            if (!hasMaskAt(col - 1, cy)) extW++;
            if (!hasMaskAt(col + 1, cy)) extE++;
          }
          if (extW > 0 && extW >= extE) return "W";
          if (extE > 0) return "E";
        }
        const mx = (a[0] + b[0]) / 2 - (w - 1) / 2;
        const my = (a[1] + b[1]) / 2 - (h - 1) / 2;
        if (Math.abs(mx) > Math.abs(my)) return mx < 0 ? "W" : "E";
        return my < 0 ? "N" : "S";
      };
      for (let ly = 0; ly < h; ly++) {
        for (let lx = 0; lx < w; lx++) {
          if (!isBoundary[ly * w + lx]) continue;
          const a: [number, number] = [lx, ly];
          for (const [ox, oy] of [
            [1, 0],
            [0, 1],
          ] as const) {
            const nx = lx + ox;
            const ny = ly + oy;
            if (nx >= w || ny >= h || !isBoundary[ny * w + nx]) continue;
            const b: [number, number] = [nx, ny];
            const side = pairSide(a, b);
            const ex = side === "W" ? -1 : side === "E" ? 1 : 0;
            const ey = side === "N" ? -1 : side === "S" ? 1 : 0;
            const midX = x + (a[0] + b[0]) / 2;
            const midY = y + (a[1] + b[1]) / 2;
            candidates.push({
              side,
              cells: [a, b],
              score: this.nearestAccessDistance(
                Math.round(midX + ex),
                Math.round(midY + ey),
              ),
              key: `${a[0]},${a[1]}:${b[0]},${b[1]}`,
            });
          }
        }
      }
      candidates.sort((a, b) => a.score - b.score);

      const interiorMask = new Uint8Array(w * h);
      let interiorTotal = 0;
      for (let ly = 0; ly < h; ly++) {
        for (let lx = 0; lx < w; lx++) {
          if (
            mask[ly * w + lx] &&
            !isBoundary[ly * w + lx] &&
            !innerSolid[ly * w + lx]
          ) {
            interiorMask[ly * w + lx] = 1;
            interiorTotal++;
          }
        }
      }
      const rollbackOpen = (): void => {
        for (let ly = 0; ly < h; ly++) {
          for (let lx = 0; lx < w; lx++) {
            const idx = this.i(x + lx, y + ly);
            this.tiles[idx] = snapTiles[ly * w + lx] as number;
            this.flags[idx] = snapFlags[ly * w + lx] as number;
            this.structIdx[idx] = snapStruct[ly * w + lx] as number;
          }
        }
      };
      if (interiorTotal === 0 || candidates.length === 0) {
        rollbackOpen();
        return null;
      }
      const doorCoverage = (selected: DoorRun[]): number => {
        if (selected.length === 0) return 0;
        const allowed = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let head = 0;
        let tail = 0;
        for (const run of selected) {
          for (const [lx, ly] of run.cells) {
            const i = ly * w + lx;
            if (!allowed[i]) {
              allowed[i] = 1;
              queue[tail++] = i;
            }
          }
        }
        // 门格作为入口，向内连通可走地板
        let covered = 0;
        while (head < tail) {
          const cur = queue[head++] as number;
          const lx = cur % w;
          const ly = (cur / w) | 0;
          for (const [ox, oy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            const nx = lx + ox;
            const ny = ly + oy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const ni = ny * w + nx;
            if (allowed[ni] || !interiorMask[ni]) continue;
            allowed[ni] = 1;
            covered++;
            queue[tail++] = ni;
          }
        }
        return covered;
      };

      const selected: DoorRun[] = [];
      const overlaps = (run: DoorRun): boolean =>
        selected.some((s) =>
          s.cells.some(([ax, ay]) =>
            run.cells.some(([bx, by]) => ax === bx && ay === by),
          ),
        );
      let covered = 0;
      while (covered < interiorTotal && selected.length < 4) {
        let picked: DoorRun | null = null;
        for (const cand of candidates) {
          if (overlaps(cand)) continue;
          const cov = doorCoverage([...selected, cand]);
          if (cov > covered) {
            picked = cand;
            covered = cov;
            break;
          }
        }
        if (!picked) break;
        selected.push(picked);
      }
      if (covered < interiorTotal) {
        rollbackOpen();
        return null;
      }
      // 大型厅堂 / 地标 / 主建筑再补第二扇不同朝向的门，形成穿堂动线；小屋保持单门更紧凑
      if (
        role !== "house" &&
        (interiorTotal > 60 ||
          role === "landmark" ||
          (this.archetype.setpieceShape === shape && nearPlaza))
      ) {
        const first = selected[0];
        if (first) {
          const extra = candidates.find(
            (cand) =>
              cand.side !== first.side &&
              !overlaps(cand) &&
              doorCoverage([cand]) > 0,
          );
          if (extra && selected.length < 3) selected.push(extra);
        }
      }
      const openDoor = (run: DoorRun) => {
        for (const [lx, ly] of run.cells) {
          const gx = x + lx;
          const gy = y + ly;
          const idx = this.i(gx, gy);
          this.tiles[idx] = C_FLOOR;
          this.flags[idx] = (this.flags[idx] as number) | F_BUILDING;
          doors.push({ x: gx + 0.5, y: gy + 0.5 });
          // 外侧门前小径使用片区本地坐标
          const ox = run.side === "W" ? -1 : run.side === "E" ? 1 : 0;
          const oy = run.side === "N" ? -1 : run.side === "S" ? 1 : 0;
          for (let step = 1; step <= 4; step++) {
            if (ox === 0) this.apronCell(gx, gy + oy * step);
            else this.apronCell(gx + ox * step, gy);
          }
        }
      };
      for (const run of selected) openDoor(run);
      // 内柱：大中型开放厅堂在内部四角/两侧加柱，中心留空放符文台；小屋不摆柱与符文台
      if (role !== "house" && mask.reduce((a, b) => a + b, 0) >= 56) {
        const cols = new Set<number>();
        for (let ly = 2; ly < h - 2; ly += Math.max(2, Math.floor(h / 3))) {
          for (let lx = 2; lx < w - 2; lx += Math.max(2, Math.floor(w / 3))) {
            if (
              !mask[ly * w + lx] ||
              isBoundary[ly * w + lx] ||
              innerSolid[ly * w + lx]
            )
              continue;
            const gx = x + lx;
            const gy = y + ly;
            if (
              Math.abs(gx + 0.5 - (x + w / 2)) < 2 &&
              Math.abs(gy + 0.5 - (y + h / 2)) < 2
            )
              continue;
            const key = gy * D + gx;
            if (cols.has(key)) continue;
            cols.add(key);
            if (cols.size > 4) break;
            const idx = this.i(gx, gy);
            if ((this.flags[idx] as number) & F_ROAD) continue;
            this.tiles[idx] = C_PILLAR;
          }
        }
        // 主厅中心 3×3 符文台
        const ccx = x + Math.floor(w / 2);
        const ccy = y + Math.floor(h / 2);
        let canRune = true;
        for (let dy2 = -1; dy2 <= 1 && canRune; dy2++) {
          for (let dx2 = -1; dx2 <= 1; dx2++) {
            const gx = ccx + dx2;
            const gy = ccy + dy2;
            if (
              gx < x + 1 ||
              gy < y + 1 ||
              gx >= x + w - 1 ||
              gy >= y + h - 1
            ) {
              canRune = false;
              break;
            }
            const lx = gx - x;
            const ly = gy - y;
            if (
              !mask[ly * w + lx] ||
              isBoundary[ly * w + lx] ||
              innerSolid[ly * w + lx]
            ) {
              canRune = false;
              break;
            }
          }
        }
        if (canRune) {
          for (let dy2 = -1; dy2 <= 1; dy2++) {
            for (let dx2 = -1; dx2 <= 1; dx2++) {
              this.tiles[this.i(ccx + dx2, ccy + dy2)] = C_RUNE;
            }
          }
        }
      }
      if (role === "house") {
        // 小屋宝箱位：在所有室内地板格中选离门最远且更靠近屋内中心的一格
        const doorLocal: [number, number][] = [];
        for (const run of selected) {
          for (const [lx, ly] of run.cells) doorLocal.push([lx, ly]);
        }
        let bestScore = -Infinity;
        for (let ly = 0; ly < h; ly++) {
          for (let lx = 0; lx < w; lx++) {
            if (!interiorMask[ly * w + lx]) continue;
            if (this.tiles[this.i(x + lx, y + ly)] !== C_FLOOR) continue;
            let minDoor = Infinity;
            for (const [dx2, dy2] of doorLocal) {
              const d = Math.abs(lx - dx2) + Math.abs(ly - dy2);
              if (d < minDoor) minDoor = d;
            }
            const centerDist =
              Math.abs(lx + 0.5 - w / 2) + Math.abs(ly + 0.5 - h / 2);
            const score = Math.min(minDoor, 4) * 10 - centerDist;
            if (score > bestScore) {
              bestScore = score;
              chestSpotLocal = { x: lx, y: ly };
            }
          }
        }
      }
    }
    // 对开放建筑，外围一圈是否在门边留出可走空间？由入口门前小径完成
    const worldX = this.dx * D + x;
    const worldY = this.dy * D + y;
    const worldDoors = doors.map((d) => ({
      x: this.dx * D + d.x,
      y: this.dy * D + d.y,
    }));
    const structure: MapStructure = {
      id: `${this.dx},${this.dy}:${kind}:${this.plan.structures.length}`,
      kind,
      role,
      roofed,
      x: worldX,
      y: worldY,
      w,
      h,
      cx: worldX + w * 0.5,
      cy: worldY + h * 0.5,
      variant,
      doors: worldDoors,
      ...(chestSpotLocal
        ? {
            chestSpot: {
              x: worldX + chestSpotLocal.x + 0.5,
              y: worldY + chestSpotLocal.y + 0.5,
            },
          }
        : {}),
    };
    this.plan.structures.push(structure);
    for (const d of doors) {
      this.requiredPoints.push({
        x: Math.floor(d.x),
        y: Math.floor(d.y),
      });
    }
    // 清除门廊/前置小径可能压到的预留位（仅非建筑格）
    return structure;
  }

  private apronCell(x: number, y: number): void {
    if (!this.inBounds(x, y)) return;
    if (
      x < BOUNDARY_BAND ||
      y < BOUNDARY_BAND ||
      x >= D - BOUNDARY_BAND ||
      y >= D - BOUNDARY_BAND
    )
      return;
    const idx = this.i(x, y);
    const f = this.flags[idx] as number;
    if (f & (F_BUILDING | F_PLAZA | F_LANDMARK | F_BOUNDARY | F_RIVER)) return;
    if (this.tiles[idx] === C_WALL) return;
    this.tiles[idx] = C_PATH;
    this.flags[idx] = (f & ~F_FEATURE) | F_ROAD;
  }

  private placeBuildings(): void {
    const a = this.archetype;
    const sealedMediumChance = this.spawnDistrict
      ? Math.max(0.45, a.sealedChance)
      : a.sealedChance;
    // 主建筑：开放可进入，优先贴近广场；空间紧张时退化为 14×10 矩形大厅确保落成
    const setpieceKind = this.spawnDistrict ? "guild-hall" : a.setpieceKind;
    const rotateSetpiece = this.rng.next() < 0.34;
    const setpieceW = rotateSetpiece ? a.setpieceH : a.setpieceW;
    const setpieceH = rotateSetpiece ? a.setpieceW : a.setpieceH;
    let setpiece = this.placeBuilding(
      setpieceKind,
      "open",
      a.setpieceShape,
      setpieceW,
      setpieceH,
      false,
      true,
    );
    if (!setpiece) {
      setpiece = this.placeBuilding(
        setpieceKind,
        "open",
        "rect",
        14,
        10,
        false,
        true,
      );
    }
    const kinds = THEME_KINDS[this.theme];
    if (this.theme === "wilds") {
      // 荒野：保留 1–4 座中型建筑与 1–4 座小建筑（约半数为带屋顶的民居/棚屋）
      const mediumCount = Math.max(
        1,
        this.rng.int(a.medium[1] - a.medium[0] + 1) + a.medium[0] - 1,
      );
      for (let k = 0; k < mediumCount; k++) {
        const makeHouse = this.rng.next() < sealedMediumChance;
        if (makeHouse) {
          let [w, h] = this.rng.pick(HOUSE_SIZES);
          if (this.rng.next() < 0.5) [w, h] = [h, w];
          this.placeBuilding(
            this.rng.pick(kinds.medium),
            "house",
            "rect",
            w,
            h,
            true,
            k < 2,
          );
        } else {
          const w = 7 + this.rng.int(4);
          const h = 6 + this.rng.int(4);
          const shape = this.rng.pick([
            "rect",
            "L",
            "U",
            "chapel",
            "chamfer",
            "wedge",
            "diamond",
          ] as const);
          const role: StructureRole =
            this.rng.next() < 0.18
              ? "vault"
              : this.rng.next() < 0.25
                ? "landmark"
                : "open";
          this.placeBuilding(
            this.rng.pick(kinds.medium),
            role,
            shape,
            w,
            h,
            false,
            k < 2,
          );
        }
      }
      const smallCount = Math.max(
        1,
        this.rng.int(a.small[1] - a.small[0] + 1) + a.small[0] - 1,
      );
      for (let k = 0; k < smallCount; k++) {
        const makeHouse = this.rng.next() < 0.68;
        if (makeHouse) {
          let [w, h] = this.rng.pick(ROOF_SIZES_SMALL);
          if (this.rng.next() < 0.5) [w, h] = [h, w];
          this.placeBuilding(
            this.rng.pick(kinds.small),
            "house",
            "rect",
            w,
            h,
            true,
            this.spawnDistrict && k < 4,
          );
        } else {
          const w = 5 + this.rng.int(3);
          const h = 4 + this.rng.int(3);
          this.placeBuilding(
            this.rng.pick(kinds.small),
            "open",
            this.rng.pick(["rect", "L", "chamfer", "wedge"] as const),
            w,
            h,
            false,
            this.spawnDistrict && k < 4,
          );
        }
      }
      return;
    }

    // 地牢 / 工坊 / 冰霜：明确分成可进入屋顶小屋、中型厅室、小型房室、微型石室四档
    // 1) 1–2 座紧凑带屋顶小屋（可推门进入，屋内藏有宝箱）
    const houseCount =
      1 + (this.rng.next() < Math.max(0.55, a.sealedChance) ? 1 : 0);
    for (let k = 0; k < houseCount; k++) {
      let [w, h] = this.rng.pick(HOUSE_SIZES);
      if (this.rng.next() < 0.5) [w, h] = [h, w];
      let placed = this.placeBuilding(
        this.rng.pick(kinds.small),
        "house",
        "rect",
        w,
        h,
        true,
        k === 0,
      );
      if (!placed)
        placed = this.placeBuilding(
          this.rng.pick(kinds.small),
          "house",
          "rect",
          5,
          4,
          true,
          k === 0,
        );
      if (!placed)
        placed = this.placeBuilding(
          this.rng.pick(kinds.small),
          "house",
          "rect",
          5,
          4,
          true,
          false,
        );
    }
    // 2) 中型厅室：1–2 间，9–12 × 7–9，L / U / 十字 / 礼拜堂等大中平面
    const mediumRooms = 1 + this.rng.int(2);
    for (let k = 0; k < mediumRooms; k++) {
      let placed: MapStructure | null = null;
      for (let attempt = 0; attempt < 2 && !placed; attempt++) {
        const w = 9 + this.rng.int(4);
        const h = 7 + this.rng.int(3);
        const shape = this.rng.pick([
          "rect",
          "L",
          "U",
          "chapel",
          "cross",
          "chamfer",
          "wedge",
          "diamond",
        ] as const);
        const role: StructureRole =
          this.rng.next() < 0.15
            ? "vault"
            : this.rng.next() < 0.12
              ? "landmark"
              : "open";
        placed = this.placeBuilding(
          this.rng.pick(kinds.medium),
          role,
          shape,
          w,
          h,
          false,
          true,
        );
      }
      if (!placed) {
        this.placeBuilding(
          this.rng.pick(kinds.medium),
          "open",
          "rect",
          9,
          7,
          false,
          true,
        );
      }
    }
    // 3) 小型房室：1–2 间，6–7 × 5–6
    const smallRooms = 1 + this.rng.int(2);
    for (let k = 0; k < smallRooms; k++) {
      const w = 6 + this.rng.int(2);
      const h = 5 + this.rng.int(2);
      let placed = this.placeBuilding(
        this.rng.pick(kinds.small),
        "open",
        this.rng.pick(["rect", "L", "chamfer", "wedge"] as const),
        w,
        h,
        false,
        k === 0,
      );
      if (!placed)
        placed = this.placeBuilding(
          this.rng.pick(kinds.small),
          "open",
          "rect",
          6,
          5,
          false,
          k === 0,
        );
    }
    // 4) 微型石室 / 囚室 / 壁龛：2–3 间，4–5 × 4–5 矩形小间
    const tinySizes: readonly (readonly [number, number])[] = [
      [4, 4],
      [4, 5],
      [5, 4],
      [5, 5],
    ];
    const tinyCount = 2 + this.rng.int(2);
    for (let k = 0; k < tinyCount; k++) {
      const [w, h] = this.rng.pick(tinySizes);
      let placed = this.placeBuilding(
        this.rng.pick(kinds.small),
        "open",
        "rect",
        w,
        h,
        false,
        k === 0,
      );
      if (!placed)
        placed = this.placeBuilding(
          this.rng.pick(kinds.small),
          "open",
          "rect",
          4,
          4,
          false,
          k === 0,
        );
    }
  }

  /* ---------- 6) 可达距离场与地形贴片 ---------- */

  private computeGuardDist(): void {
    const D8 = new Uint8Array(D * D).fill(255);
    const queue = new Int32Array(D * D);
    let head = 0;
    let tail = 0;
    for (let y = 0; y < D; y++) {
      for (let x = 0; x < D; x++) {
        const f = this.flagAt(x, y);
        if (f & (F_ROAD | F_PLAZA | F_LANDMARK | F_BUILDING | F_BOUNDARY)) {
          const idx = this.i(x, y);
          D8[idx] = 0;
          queue[tail++] = idx;
        }
      }
    }
    while (head < tail) {
      const cur = queue[head++] as number;
      const d = D8[cur] as number;
      if (d >= 8) continue;
      const x = cur % D;
      const y = (cur / D) | 0;
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= D || ny >= D) continue;
        const ni = ny * D + nx;
        if ((D8[ni] as number) > d + 1) {
          D8[ni] = d + 1;
          queue[tail++] = ni;
        }
      }
    }
    this.guardDist = D8;
  }

  private cellFreeForFeature(x: number, y: number, minGuard: number): boolean {
    if (
      x < BOUNDARY_BAND + 1 ||
      y < BOUNDARY_BAND + 1 ||
      x >= D - BOUNDARY_BAND - 1 ||
      y >= D - BOUNDARY_BAND - 1
    )
      return false;
    const idx = this.i(x, y);
    const f = this.flags[idx] as number;
    if (f & F_RESERVED) return false;
    if ((this.guardDist[idx] as number) < minGuard) return false;
    const code = this.tiles[idx] as number;
    return code === C_FLOOR || code === C_GRASS;
  }

  private snapshotTiles(): Uint8Array {
    return this.tiles.slice();
  }

  private allWalkableReachable(): boolean {
    const sx = Math.floor(this.plazaCx);
    const sy = Math.floor(this.plazaCy);
    const seen = new Uint8Array(D * D);
    const queue = new Int32Array(D * D);
    let head = 0;
    let tail = 0;
    let totalWalkable = 0;
    for (let i = 0; i < D * D; i++) {
      if (!BLOCK_CODES.has(this.tiles[i] as number)) totalWalkable++;
    }
    if (BLOCK_CODES.has(this.tiles[this.i(sx, sy)] as number)) return false;
    seen[this.i(sx, sy)] = 1;
    queue[tail++] = this.i(sx, sy);
    while (head < tail) {
      const cur = queue[head++] as number;
      const x = cur % D;
      const y = (cur / D) | 0;
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= D || ny >= D) continue;
        const ni = ny * D + nx;
        if (seen[ni] || BLOCK_CODES.has(this.tiles[ni] as number)) continue;
        seen[ni] = 1;
        queue[tail++] = ni;
      }
    }
    return tail === totalWalkable;
  }

  private stampWithConnectivity(
    cells: { x: number; y: number; code: number }[],
    flag: number,
  ): boolean {
    const blocking = cells.some((c) => BLOCK_CODES.has(c.code));
    const snap = blocking ? this.snapshotTiles() : null;
    for (const c of cells) {
      const idx = this.i(c.x, c.y);
      this.tiles[idx] = c.code;
      this.flags[idx] = (this.flags[idx] as number) | flag;
    }
    if (blocking && snap && !this.allWalkableReachable()) {
      // 回退本次写入的全部格（含水桥/配套桥面），保留之前已提交的地形
      for (const c of cells) {
        const idx = this.i(c.x, c.y);
        this.tiles[idx] = snap[idx] as number;
        this.flags[idx] = (this.flags[idx] as number) & ~flag;
      }
      return false;
    }
    return true;
  }

  private forEachRotatedEllipseCell(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    angle: number,
    wobble: number,
    phase: number,
    fn: (x: number, y: number) => void,
  ): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const extent = Math.ceil(Math.max(rx, ry) + 1);
    for (let y = Math.floor(cy - extent); y <= Math.ceil(cy + extent); y++) {
      for (let x = Math.floor(cx - extent); x <= Math.ceil(cx + extent); x++) {
        if (!this.inBounds(x, y)) continue;
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const ux = dx * cos + dy * sin;
        const uy = -dx * sin + dy * cos;
        const nx = ux / rx;
        const ny = uy / ry;
        const norm = Math.hypot(nx, ny);
        if (norm > 1.35) continue;
        if (wobble > 0 && norm > 1e-4) {
          const th = Math.atan2(ny, nx);
          const scale =
            1 +
            wobble *
              (0.62 * Math.sin(th * 3 + phase) +
                0.38 * Math.sin(th * 5 - phase * 1.7));
          if (norm > scale) continue;
        } else if (norm > 1) {
          continue;
        }
        fn(x, y);
      }
    }
  }

  private applyMeadowPatches(): void {
    // 荒野先在空地上铺几块高草草甸，给草地加速和瘴气回血留出可读区域
    const patches = 5 + this.rng.int(4);
    for (let p = 0; p < patches; p++) {
      const rx = 3 + this.rng.range(0, 4);
      const ry = 2.5 + this.rng.range(0, 3);
      const cx = 12 + this.rng.range(0, D - 24);
      const cy = 12 + this.rng.range(0, D - 24);
      const cells: { x: number; y: number; code: number }[] = [];
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const nx = (x + 0.5 - cx) / rx;
          const ny = (y + 0.5 - cy) / ry;
          if (nx * nx + ny * ny > 1) continue;
          const idx = this.i(x, y);
          if (!this.cellFreeForFeature(x, y, 1)) continue;
          if (this.tiles[idx] !== C_FLOOR) continue;
          cells.push({ x, y, code: C_GRASS });
        }
      }
      if (cells.length >= 12) {
        for (const c of cells) {
          this.tiles[this.i(c.x, c.y)] = c.code;
          this.flags[this.i(c.x, c.y)] =
            (this.flags[this.i(c.x, c.y)] as number) | F_FEATURE;
        }
      }
    }
  }

  private hazardCodesForMix(): number[] {
    switch (this.archetype.hazard) {
      case "pond":
        return [C_WATER, C_WATER, C_SWAMP];
      case "swamp":
        return [C_SWAMP, C_SWAMP, C_WATER];
      case "meadow":
        return [C_GRASS, C_SWAMP];
      case "lava":
        return this.theme === "forge" ? [C_LAVA] : [C_LAVA, C_LAVA, C_ICE];
      case "ice":
        return this.theme === "frost" ? [C_ICE] : [C_ICE, C_ICE, C_LAVA];
      case "mixed":
        return [C_LAVA, C_ICE, C_SWAMP, C_WATER, C_WATER, C_GRASS];
      default:
        return [C_GRASS];
    }
  }

  private applyHazards(): void {
    const mix = this.archetype.hazard;
    const [lo, hi] = this.archetype.hazardPatches;
    if (mix === "none") return;
    const wildsLike = mix === "pond" || mix === "swamp" || mix === "meadow";
    const patchCount = this.spawnDistrict
      ? Math.max(1, lo - 1)
      : lo +
        this.rng.int(hi - lo + 1) +
        (wildsLike ? HAZARD_PATCH_EXTRA_WILDS : HAZARD_PATCH_EXTRA_OTHER);
    const codes = this.hazardCodesForMix();
    for (let p = 0; p < patchCount; p++) {
      let code = this.rng.pick(codes);
      // 每个片区至少保留一块主危险地形；荒野保证有水域（由水桥连通两岸）
      if (p === 0) {
        if (this.theme === "wilds") code = C_WATER;
        else if (mix === "lava") code = C_LAVA;
        else if (mix === "ice") code = C_ICE;
        else if (mix === "pond") code = C_WATER;
        else if (mix === "swamp") code = C_SWAMP;
        else if (mix === "mixed")
          code = this.rng.pick([C_LAVA, C_ICE, C_SWAMP]);
      }
      // 地牢蓄水回廊固定配一片带桥水域，避免水域/木桥只存在于荒野
      if (
        this.theme === "dungeon" &&
        this.archetype.id === "cistern" &&
        p === 1
      ) {
        code = C_WATER;
      }
      const useChannel =
        (this.theme === "forge" || this.theme === "dungeon") &&
        (code === C_LAVA || code === C_ICE) &&
        this.rng.next() < 0.5;
      for (let attempt = 0; attempt < 56; attempt++) {
        const cells: { x: number; y: number; code: number }[] = [];
        const originX = 14 + this.rng.range(0, D - 28);
        const originY = 14 + this.rng.range(0, D - 28);
        if (useChannel) {
          const ang = this.rng.range(0, Math.PI * 2);
          const halfLen = 13 + this.rng.range(0, 8);
          const width = 2.7 + this.rng.range(0, 1.4);
          const ax = originX - Math.cos(ang) * halfLen;
          const ay = originY - Math.sin(ang) * halfLen;
          const bx = originX + Math.cos(ang) * halfLen;
          const by = originY + Math.sin(ang) * halfLen;
          const bend = this.rng.range(-0.32, 0.32) * halfLen;
          const mx = originX - Math.sin(ang) * bend;
          const my = originY + Math.cos(ang) * bend;
          const minX = Math.max(
            0,
            Math.floor(Math.min(ax, mx, bx) - width - 1),
          );
          const maxX = Math.min(
            D - 1,
            Math.ceil(Math.max(ax, mx, bx) + width + 1),
          );
          const minY = Math.max(
            0,
            Math.floor(Math.min(ay, my, by) - width - 1),
          );
          const maxY = Math.min(
            D - 1,
            Math.ceil(Math.max(ay, my, by) + width + 1),
          );
          const w2 = width * width;
          for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              const ccx = x + 0.5;
              const ccy = y + 0.5;
              const d2 = Math.min(
                distSqToSegment(ccx, ccy, ax, ay, mx, my),
                distSqToSegment(ccx, ccy, mx, my, bx, by),
              );
              if (d2 > w2) continue;
              if (!this.cellFreeForFeature(x, y, 1)) continue;
              const existing = this.tiles[this.i(x, y)] as number;
              if (existing !== C_FLOOR && existing !== C_GRASS) continue;
              cells.push({ x, y, code });
            }
          }
        } else {
          const rx =
            code === C_WATER || code === C_ICE
              ? 8.8 + this.rng.range(0, 5.5)
              : 7.6 + this.rng.range(0, 5);
          const ry =
            code === C_WATER || code === C_ICE
              ? 5.5 + this.rng.range(0, 4)
              : 4.8 + this.rng.range(0, 3.6);
          const angle = this.rng.range(0, Math.PI);
          const phase = this.rng.range(0, Math.PI * 2);
          this.forEachRotatedEllipseCell(
            originX,
            originY,
            rx,
            ry,
            angle,
            0.14,
            phase,
            (x, y) => {
              if (!this.cellFreeForFeature(x, y, 1)) return;
              const idx = this.i(x, y);
              const existing = this.tiles[idx] as number;
              // 允许覆盖草甸；同类/异类危险地形不重叠，保持可读
              if (existing !== C_FLOOR && existing !== C_GRASS) return;
              cells.push({ x, y, code });
            },
          );
        }
        if (cells.length < 16) continue;
        // 去掉孤立单格：只保留 8 邻域中至少有 2 个同批格的单元
        const cellKeys = new Set<number>();
        for (const c of cells) cellKeys.add(c.y * D + c.x);
        let keep = cells.filter((c) => {
          let same = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              if (cellKeys.has((c.y + dy) * D + c.x + dx)) same++;
            }
          }
          return same >= 2;
        });
        // 反复剪枝到收敛，保证不存在只剩 1 个同邻格的毛刺/孤立单格
        for (let pass = 0; pass < 32; pass++) {
          const keepKeys = new Set<number>();
          for (const c of keep) keepKeys.add(c.y * D + c.x);
          const next = keep.filter((c) => {
            let same = 0;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                if (keepKeys.has((c.y + dy) * D + c.x + dx)) same++;
              }
            }
            return same >= 2;
          });
          if (next.length === keep.length) break;
          keep = next;
        }
        if (keep.length < 14) continue;
        let patchCells = keep;
        if (code === C_WATER) {
          // 每片水域强制架一座 2 格宽木桥横跨最窄方向，保证两岸始终可通行
          let minX = D;
          let maxX = -1;
          let minY = D;
          let maxY = -1;
          for (const c of keep) {
            if (c.x < minX) minX = c.x;
            if (c.x > maxX) maxX = c.x;
            if (c.y < minY) minY = c.y;
            if (c.y > maxY) maxY = c.y;
          }
          const bridgeMap = new Map<
            number,
            { x: number; y: number; code: number }
          >();
          const tryBridge = (x: number, y: number): void => {
            if (!this.inBounds(x, y)) return;
            if (
              x < BOUNDARY_BAND + 1 ||
              y < BOUNDARY_BAND + 1 ||
              x >= D - BOUNDARY_BAND - 1 ||
              y >= D - BOUNDARY_BAND - 1
            )
              return;
            const idx = this.i(x, y);
            const f = this.flags[idx] as number;
            if (f & (F_ROAD | F_PLAZA | F_LANDMARK | F_BUILDING | F_BOUNDARY))
              return;
            const existing = this.tiles[idx] as number;
            // 只允许压当前贴片（尚未落盘，仍为地面/草地）与岸边，不能横切旧水域
            if (existing !== C_FLOOR && existing !== C_GRASS) return;
            bridgeMap.set(idx, { x, y, code: C_BRIDGE });
          };
          if (maxX - minX >= maxY - minY) {
            // 东西向宽的水塘：南北向架桥
            const bx = Math.round((minX + maxX) / 2) + (this.rng.int(3) - 1);
            for (let y = minY - 1; y <= maxY + 1; y++) {
              tryBridge(bx, y);
              tryBridge(bx + 1, y);
            }
          } else {
            // 南北向长的水域：东西向架桥
            const by = Math.round((minY + maxY) / 2) + (this.rng.int(3) - 1);
            for (let x = minX - 1; x <= maxX + 1; x++) {
              tryBridge(x, by);
              tryBridge(x, by + 1);
            }
          }
          // 桥必须真正跨过水面（至少压住 2 格水），否则重掷该贴片位置
          const rawWaterKeys = new Set<number>();
          for (const c of keep) rawWaterKeys.add(c.y * D + c.x);
          let bridgeOverWater = 0;
          for (const idx of bridgeMap.keys()) {
            if (rawWaterKeys.has(idx)) bridgeOverWater++;
          }
          if (bridgeMap.size < 2 || bridgeOverWater < 2) continue;
          // 被桥面替换后的残余水面再次剪枝，避免桥边出现孤立水格
          let water = keep.filter((c) => !bridgeMap.has(c.y * D + c.x));
          for (let pass = 0; pass < 32; pass++) {
            const waterKeys = new Set<number>();
            for (const c of water) waterKeys.add(c.y * D + c.x);
            const next = water.filter((c) => {
              let same = 0;
              for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                  if (dx === 0 && dy === 0) continue;
                  if (waterKeys.has((c.y + dy) * D + c.x + dx)) same++;
                }
              }
              return same >= 2;
            });
            if (next.length === water.length) break;
            water = next;
          }
          patchCells = [...water, ...bridgeMap.values()];
          if (patchCells.length < 14) continue;
        }
        if (this.stampWithConnectivity(patchCells, F_FEATURE)) break;
      }
    }
  }

  private applyTreeClusters(): void {
    const [lo, hi] = this.archetype.treeClusters;
    if (hi <= 0) return;
    const count = this.spawnDistrict
      ? Math.max(2, lo - 1)
      : lo + this.rng.int(hi - lo + 1) + 1;
    for (let t = 0; t < count; t++) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const rx = 2.2 + this.rng.range(0, 3);
        const ry = 1.9 + this.rng.range(0, 2.4);
        const angle = this.rng.range(0, Math.PI);
        const phase = this.rng.range(0, Math.PI * 2);
        const cx = 10 + this.rng.range(0, D - 20);
        const cy = 10 + this.rng.range(0, D - 20);
        const cells: { x: number; y: number; code: number }[] = [];
        this.forEachRotatedEllipseCell(
          cx,
          cy,
          rx,
          ry,
          angle,
          0.16,
          phase,
          (x, y) => {
            if (!this.cellFreeForFeature(x, y, 2)) return;
            const idx = this.i(x, y);
            if ((this.flags[idx] as number) & F_FEATURE) return;
            cells.push({ x, y, code: C_TREE });
          },
        );
        if (cells.length < 8) continue;
        if (this.stampWithConnectivity(cells, F_FEATURE)) break;
      }
    }
  }

  private applyRockClusters(): void {
    // 各主题都加入自然岩壁/石丘：随机朝向的断续岩脊或椭圆形岩块，
    // 打破正交直线并形成天然掩体与视线遮挡。
    const count = this.spawnDistrict
      ? 2
      : (this.theme === "wilds"
          ? ROCK_CLUSTER_BASE_WILDS
          : ROCK_CLUSTER_BASE_OTHER) +
        this.rng.int(
          this.theme === "wilds"
            ? ROCK_CLUSTER_VAR_WILDS
            : ROCK_CLUSTER_VAR_OTHER,
        );
    for (let t = 0; t < count; t++) {
      for (let attempt = 0; attempt < 26; attempt++) {
        const cells: { x: number; y: number; code: number }[] = [];
        const cx = 12 + this.rng.range(0, D - 24);
        const cy = 12 + this.rng.range(0, D - 24);
        if (this.rng.next() < 0.64) {
          // 断续岩脊：任意角度折线，宽 1–2 格，长度约 5–14 格
          const ang = this.rng.range(0, Math.PI);
          const dirX = Math.cos(ang);
          const dirY = Math.sin(ang);
          const halfLen = 2.4 + this.rng.range(0, 4.4);
          const bend = this.rng.range(-0.38, 0.38) * halfLen;
          const ax = cx - dirX * halfLen;
          const ay = cy - dirY * halfLen;
          const bx = cx + dirX * halfLen;
          const by = cy + dirY * halfLen;
          const mx = cx - dirY * bend;
          const my = cy + dirX * bend;
          const width = 0.55 + this.rng.range(0, 0.36);
          const width2 = width * width;
          const minX = Math.max(
            0,
            Math.floor(Math.min(ax, mx, bx) - width - 1),
          );
          const maxX = Math.min(
            D - 1,
            Math.ceil(Math.max(ax, mx, bx) + width + 1),
          );
          const minY = Math.max(
            0,
            Math.floor(Math.min(ay, my, by) - width - 1),
          );
          const maxY = Math.min(
            D - 1,
            Math.ceil(Math.max(ay, my, by) + width + 1),
          );
          for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              const ccx = x + 0.5;
              const ccy = y + 0.5;
              const d2 = Math.min(
                distSqToSegment(ccx, ccy, ax, ay, mx, my),
                distSqToSegment(ccx, ccy, mx, my, bx, by),
              );
              if (d2 > width2) continue;
              if (!this.cellFreeForFeature(x, y, 2)) continue;
              const idx = this.i(x, y);
              if ((this.flags[idx] as number) & F_FEATURE) continue;
              cells.push({ x, y, code: C_WALL });
            }
          }
        } else {
          const rx =
            1.25 + this.rng.range(0, this.theme === "wilds" ? 1.0 : 1.4);
          const ry =
            1.1 + this.rng.range(0, this.theme === "wilds" ? 0.9 : 1.2);
          const angle = this.rng.range(0, Math.PI);
          const phase = this.rng.range(0, Math.PI * 2);
          this.forEachRotatedEllipseCell(
            cx,
            cy,
            rx,
            ry,
            angle,
            0.18,
            phase,
            (x, y) => {
              if (!this.cellFreeForFeature(x, y, 2)) return;
              const idx = this.i(x, y);
              if ((this.flags[idx] as number) & F_FEATURE) return;
              cells.push({ x, y, code: C_WALL });
            },
          );
        }
        if (cells.length < 5) continue;
        if (this.stampWithConnectivity(cells, F_FEATURE)) break;
      }
    }
  }

  /** 把若干折线采样成宽度约 1 格、4 邻接连通的墙格轨迹 */
  private openWallTrail(
    polylines: readonly (readonly (readonly [number, number])[])[],
  ): { x: number; y: number }[] {
    const map = new Map<number, { x: number; y: number }>();
    const add = (x: number, y: number): void => {
      if (x < 0 || y < 0 || x >= D || y >= D) return;
      map.set(y * D + x, { x, y });
    };
    for (const points of polylines) {
      let prevX = -999;
      let prevY = -999;
      let has = false;
      for (let i = 0; i + 1 < points.length; i++) {
        const a = points[i] as readonly [number, number];
        const b = points[i + 1] as readonly [number, number];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / 0.2));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const px = a[0] + (b[0] - a[0]) * t;
          const py = a[1] + (b[1] - a[1]) * t;
          const nx = Math.round(px);
          const ny = Math.round(py);
          if (has && nx !== prevX && ny !== prevY) {
            // 斜向台阶补一个拐角格，保持 4 邻接的连续墙线
            if (((nx + ny) & 1) === 0) add(nx, prevY);
            else add(prevX, ny);
          }
          add(nx, ny);
          prevX = nx;
          prevY = ny;
          has = true;
        }
      }
    }
    return [...map.values()];
  }

  /**
   * 开放墙：不围合任何房间的独立墙段（单条直墙、弯曲弧墙、折角墙、之字墙、
   * 带支墙的残墙与断墙），作为场景里可绕行的残垣/矮墙障碍，打破“墙一定成圈”的观感。
   */
  private applyOpenWalls(): void {
    const isWilds = this.theme === "wilds";
    const count = this.spawnDistrict
      ? isWilds
        ? 2
        : 3
      : isWilds
        ? OPEN_WALL_BASE_WILDS + this.rng.int(OPEN_WALL_VAR_WILDS)
        : OPEN_WALL_BASE_OTHER + this.rng.int(OPEN_WALL_VAR_OTHER);
    for (let w = 0; w < count; w++) {
      for (let attempt = 0; attempt < 36; attempt++) {
        const kind = this.rng.int(8);
        const cx = 18 + this.rng.range(0, D - 36);
        const cy = 18 + this.rng.range(0, D - 36);
        const polylines: [number, number][][] = [];
        if (kind === 0) {
          // 单条直墙
          const ang = this.rng.range(0, Math.PI);
          const half = (4 + this.rng.range(0, 6)) / 2;
          const dx = Math.cos(ang) * half;
          const dy = Math.sin(ang) * half;
          polylines.push([
            [cx - dx, cy - dy],
            [cx + dx, cy + dy],
          ]);
        } else if (kind === 1) {
          // 弯曲但没有闭合的弧墙（约 40°–115°）
          const radius = 5 + this.rng.range(0, 7);
          const start = this.rng.range(0, Math.PI * 2);
          const sweep =
            this.rng.range(0.7, 2.0) * (this.rng.next() < 0.5 ? 1 : -1);
          const pts: [number, number][] = [];
          const segs = 6;
          for (let k = 0; k <= segs; k++) {
            const ang = start + (sweep * k) / segs;
            pts.push([
              cx + Math.cos(ang) * radius,
              cy + Math.sin(ang) * radius,
            ]);
          }
          polylines.push(pts);
        } else if (kind === 2) {
          // 折角 / L 形开口墙
          const a1 = this.rng.range(0, Math.PI * 2);
          const a2 =
            a1 + this.rng.range(0.6, 1.8) * (this.rng.next() < 0.5 ? 1 : -1);
          const l1 = 3 + this.rng.range(0, 5);
          const l2 = 3 + this.rng.range(0, 5);
          polylines.push([
            [cx - Math.cos(a1) * l1, cy - Math.sin(a1) * l1],
            [cx, cy],
            [cx + Math.cos(a2) * l2, cy + Math.sin(a2) * l2],
          ]);
        } else if (kind === 3) {
          // 之字 / 蛇形开放墙
          const base = this.rng.range(0, Math.PI * 2);
          const bx = Math.cos(base);
          const by = Math.sin(base);
          const nx = -by;
          const ny = bx;
          const pts: [number, number][] = [];
          for (let k = 0; k < 4; k++) {
            const along = k * 3.1;
            const offset = k % 2 === 0 ? 1.6 : -1.6;
            pts.push([
              cx + bx * along + nx * offset,
              cy + by * along + ny * offset,
            ]);
          }
          polylines.push(pts);
        } else if (kind === 4) {
          // 残墙带一条支墙（Y / T 形），仍完全不闭合
          const ang = this.rng.range(0, Math.PI * 2);
          const half = (6 + this.rng.range(0, 6)) / 2;
          const bx = Math.cos(ang) * half;
          const by = Math.sin(ang) * half;
          polylines.push([
            [cx - bx, cy - by],
            [cx + bx, cy + by],
          ]);
          const bAng =
            ang + (this.rng.next() < 0.5 ? 1 : -1) * this.rng.range(0.55, 1.15);
          const bLen = 2.5 + this.rng.range(0, 3);
          polylines.push([
            [cx, cy],
            [cx + Math.cos(bAng) * bLen, cy + Math.sin(bAng) * bLen],
          ]);
        } else if (kind === 5) {
          // 断续墙：中间留 1–2 格缺口的开放残段
          const ang = this.rng.range(0, Math.PI * 2);
          const total = 7 + this.rng.range(0, 5);
          const gap = 1 + this.rng.int(2);
          const segA = 2 + this.rng.range(0, total * 0.35);
          const dx = Math.cos(ang);
          const dy = Math.sin(ang);
          const x0 = cx - dx * (total / 2);
          const y0 = cy - dy * (total / 2);
          polylines.push([
            [x0, y0],
            [x0 + dx * segA, y0 + dy * segA],
          ]);
          const startB = segA + gap;
          if (total - startB >= 1.5) {
            const bend = ang + this.rng.range(-0.3, 0.3);
            const bx2 = x0 + dx * startB;
            const by2 = y0 + dy * startB;
            polylines.push([
              [bx2, by2],
              [
                bx2 + Math.cos(bend) * (total - startB),
                by2 + Math.sin(bend) * (total - startB),
              ],
            ]);
          }
        } else if (kind === 6) {
          // 人字 / V 形开放残墙：两臂张开但不闭合
          const ang = this.rng.range(0, Math.PI * 2);
          const spread = this.rng.range(0.7, 1.35);
          const l1 = 3.5 + this.rng.range(0, 4);
          const l2 = 3.5 + this.rng.range(0, 4);
          polylines.push([
            [
              cx - Math.cos(ang - spread) * l1,
              cy - Math.sin(ang - spread) * l1,
            ],
            [cx, cy],
            [
              cx - Math.cos(ang + spread) * l2,
              cy - Math.sin(ang + spread) * l2,
            ],
          ]);
        } else {
          // 双段错位短墙：中间留出宽阔通道，永不围合
          const ang = this.rng.range(0, Math.PI * 2);
          const dx = Math.cos(ang);
          const dy = Math.sin(ang);
          const nx = -dy;
          const ny = dx;
          const shift = 2.2 + this.rng.range(0, 1.8);
          const len = 3 + this.rng.range(0, 3.5);
          polylines.push([
            [cx - dx * 4.5 + nx * shift, cy - dy * 4.5 + ny * shift],
            [
              cx - dx * 4.5 + dx * len + nx * shift,
              cy - dy * 4.5 + dy * len + ny * shift,
            ],
          ]);
          polylines.push([
            [
              cx + dx * 4.5 - dx * len - nx * shift,
              cy + dy * 4.5 - dy * len - ny * shift,
            ],
            [cx + dx * 4.5 - nx * shift, cy + dy * 4.5 - ny * shift],
          ]);
        }
        const raw = this.openWallTrail(polylines);
        if (raw.length < 4) continue;
        // 硬性约束：开放残墙不得围出封闭区域（不做包围形状的墙）
        if (wallCellsEncloseRegion(raw)) continue;
        const cells: { x: number; y: number; code: number }[] = [];
        let ok = true;
        for (const c of raw) {
          if (
            !this.inBounds(c.x, c.y) ||
            !this.cellFreeForFeature(c.x, c.y, 2)
          ) {
            ok = false;
            break;
          }
          const idx = this.i(c.x, c.y);
          if ((this.flags[idx] as number) & (F_FEATURE | F_RESERVED)) {
            ok = false;
            break;
          }
          cells.push({ x: c.x, y: c.y, code: C_WALL });
        }
        if (!ok) continue;
        if (this.stampWithConnectivity(cells, F_FEATURE)) break;
      }
    }
  }

  private applyScatterDots(): void {
    // 自然点缀：荒野散树 + 其他主题残柱/断柱列，打散大片空地并提升局部格局多样性
    const isWilds = this.theme === "wilds";
    const placed: { idx: number; code: number }[] = [];
    const tryPlace = (x: number, y: number, code: number): boolean => {
      if (!this.inBounds(x, y)) return false;
      if (!this.cellFreeForFeature(x, y, 2)) return false;
      const idx = this.i(x, y);
      if ((this.flags[idx] as number) & F_FEATURE) return false;
      if (this.tiles[idx] !== C_FLOOR) return false;
      // 不塞进已有障碍围成的窄缝，避免单格点缀把通路堵死
      let blockedAround = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const k = this.get(x + dx, y + dy);
          if (BLOCK_CODES.has(k)) blockedAround++;
        }
      }
      if (blockedAround >= SCATTER_BLOCKED_AROUND_LIMIT) return false;
      this.tiles[idx] = code;
      this.flags[idx] = (this.flags[idx] as number) | F_FEATURE;
      placed.push({ idx, code });
      return true;
    };
    if (isWilds) {
      const count = SCATTER_TREE_BASE + this.rng.int(SCATTER_TREE_VARIANCE);
      const dirs8: readonly (readonly [number, number])[] = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ];
      for (let k = 0; k < count; k++) {
        for (let attempt = 0; attempt < 8; attempt++) {
          const x =
            BOUNDARY_BAND + 2 + this.rng.int(D - (BOUNDARY_BAND + 2) * 2);
          const y =
            BOUNDARY_BAND + 2 + this.rng.int(D - (BOUNDARY_BAND + 2) * 2);
          if (!tryPlace(x, y, C_TREE)) continue;
          // 成对散树：一定概率紧邻补种第二棵（含斜角），提高两棵树与地形
          // 形成狭口/掩体、阻挡走位与弹道的可能性；连通性仍由下方回退兜底。
          if (this.rng.next() < SCATTER_TREE_PAIR_CHANCE) {
            const start = this.rng.int(dirs8.length);
            for (let p = 0; p < 3; p++) {
              const d = dirs8[(start + p) % dirs8.length] as readonly [
                number,
                number,
              ];
              if (tryPlace(x + d[0], y + d[1], C_TREE)) break;
            }
          }
          break;
        }
      }
    } else {
      // 断柱列：2–4 根柱子成行/成斜线，像废弃柱廊或矿道支架
      const dirs: readonly (readonly [number, number])[] = [
        [1, 0],
        [0, 1],
        [1, 1],
        [1, -1],
      ];
      const groups =
        SCATTER_PILLAR_GROUPS_BASE +
        this.rng.int(SCATTER_PILLAR_GROUPS_VARIANCE);
      for (let g = 0; g < groups; g++) {
        const dir = this.rng.pick(dirs);
        const len = 2 + this.rng.int(3);
        const gap = this.rng.next() < 0.45 ? 2 : 1;
        for (let attempt = 0; attempt < 10; attempt++) {
          const sx =
            BOUNDARY_BAND + 5 + this.rng.int(D - (BOUNDARY_BAND + 5) * 2);
          const sy =
            BOUNDARY_BAND + 5 + this.rng.int(D - (BOUNDARY_BAND + 5) * 2);
          let ok = true;
          for (let k = 0; k < len; k++) {
            const x = sx + dir[0] * k * gap;
            const y = sy + dir[1] * k * gap;
            if (
              x < BOUNDARY_BAND + 2 ||
              y < BOUNDARY_BAND + 2 ||
              x >= D - BOUNDARY_BAND - 2 ||
              y >= D - BOUNDARY_BAND - 2 ||
              !this.cellFreeForFeature(x, y, 2)
            ) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
          for (let k = 0; k < len; k++) {
            tryPlace(sx + dir[0] * k * gap, sy + dir[1] * k * gap, C_PILLAR);
          }
          break;
        }
      }
      // 少量单柱/落石
      const singles =
        SCATTER_PILLAR_SINGLES_BASE +
        this.rng.int(SCATTER_PILLAR_SINGLES_VARIANCE);
      for (let k = 0; k < singles; k++) {
        for (let attempt = 0; attempt < 6; attempt++) {
          const x =
            BOUNDARY_BAND + 2 + this.rng.int(D - (BOUNDARY_BAND + 2) * 2);
          const y =
            BOUNDARY_BAND + 2 + this.rng.int(D - (BOUNDARY_BAND + 2) * 2);
          if (tryPlace(x, y, C_PILLAR)) break;
        }
      }
    }
    // 若极端情况下单格点缀切断通路，用二分找最长仍连通的前缀并回退其后格子，
    // 避免逐格回退时对同一张地图反复执行 O(D²) BFS。
    if (placed.length > 0 && !this.allWalkableReachable()) {
      const setPrefix = (count: number): void => {
        for (let i = 0; i < placed.length; i++) {
          const p = placed[i] as { idx: number; code: number };
          if (i < count) {
            this.tiles[p.idx] = p.code;
            this.flags[p.idx] = (this.flags[p.idx] as number) | F_FEATURE;
          } else {
            this.tiles[p.idx] = C_FLOOR;
            this.flags[p.idx] = (this.flags[p.idx] as number) & ~F_FEATURE;
          }
        }
      };
      let lo = 0;
      let hi = placed.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        setPrefix(mid);
        if (this.allWalkableReachable()) lo = mid;
        else hi = mid - 1;
      }
      setPrefix(lo);
    }
  }

  /* ---------- 7) 符文台与最终连通性兜底 ---------- */

  private stampRuneDais(): void {
    // 广场中心：若未放主建筑/未被占，铺 3×3 符文台；否则跳过
    const cx = Math.floor(this.plazaCx);
    const cy = Math.floor(this.plazaCy);
    let ok = true;
    for (let dy = -1; dy <= 1 && ok; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (!this.inBounds(x, y)) {
          ok = false;
          break;
        }
        const f = this.flagAt(x, y);
        const code = this.get(x, y);
        if (
          f & (F_BUILDING | F_ROAD | F_LANDMARK) ||
          (code !== C_FLOOR && code !== C_GRASS && code !== C_RUNE)
        ) {
          ok = false;
          break;
        }
      }
    }
    if (ok) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const idx = this.i(cx + dx, cy + dy);
          this.tiles[idx] = C_RUNE;
        }
      }
    }
    // 地标中心 3×3 符文小阵
    for (const lc of this.landmarkCenters) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = lc.x + dx;
          const y = lc.y + dy;
          if (!this.inBounds(x, y)) continue;
          const idx = this.i(x, y);
          const f = this.flags[idx] as number;
          if (f & (F_BUILDING | F_BOUNDARY)) continue;
          if (BLOCK_CODES.has(this.tiles[idx] as number)) continue;
          this.tiles[idx] = C_RUNE;
          this.flags[idx] = f & ~F_FEATURE;
        }
      }
    }
  }

  private finalizeConnectivity(): void {
    if (this.allWalkableReachable()) return;
    // 极端情况：把阻挡性野外贴片（非建筑/非屏障）清成地板，直到全连通
    for (let y = 0; y < D; y++) {
      for (let x = 0; x < D; x++) {
        const idx = this.i(x, y);
        const f = this.flags[idx] as number;
        const code = this.tiles[idx] as number;
        if (BLOCK_CODES.has(code) && f & F_FEATURE && !(f & F_BUILDING)) {
          this.tiles[idx] = C_FLOOR;
          this.flags[idx] = f & ~F_FEATURE;
        }
      }
    }
    if (this.allWalkableReachable()) return;
    // 仍不连通则打通野外阻挡贴片（不碰边界屏障与建筑）作为兜底
    for (let i = 0; i < D * D; i++) {
      const code = this.tiles[i] as number;
      const f = this.flags[i] as number;
      if (
        BLOCK_CODES.has(code) &&
        !(f & (F_BUILDING | F_BOUNDARY)) &&
        f & F_FEATURE
      ) {
        this.tiles[i] = C_FLOOR;
      }
    }
    if (this.allWalkableReachable()) return;
    // 最终兜底：把被起伏边界/支脉围死的孤立可走小坑填成屏障，保证片区内无不可达孤岛
    const sx = Math.floor(this.plazaCx);
    const sy = Math.floor(this.plazaCy);
    const seen = new Uint8Array(D * D);
    const queue = new Int32Array(D * D);
    const start = this.i(sx, sy);
    if (BLOCK_CODES.has(this.tiles[start] as number)) return;
    let head = 0;
    let tail = 0;
    seen[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const cur = queue[head++] as number;
      const x = cur % D;
      const y = (cur / D) | 0;
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= D || ny >= D) continue;
        const ni = ny * D + nx;
        if (seen[ni] || BLOCK_CODES.has(this.tiles[ni] as number)) continue;
        seen[ni] = 1;
        queue[tail++] = ni;
      }
    }
    const barrier = this.theme === "wilds" ? C_TREE : C_WALL;
    for (let i = 0; i < D * D; i++) {
      if (seen[i] || BLOCK_CODES.has(this.tiles[i] as number)) continue;
      const f = this.flags[i] as number;
      if (f & F_ROAD) continue;
      this.tiles[i] = barrier;
      this.flags[i] = f | F_BOUNDARY;
    }
  }
}

/* ------------------------- 片区规划缓存 ------------------------- */

export interface DistrictLandmarkRef {
  id: string;
  kind: LandmarkKind;
  x: number;
  y: number;
}

export class DistrictPlanner {
  private readonly cache = new Map<number, DistrictPlan>();
  private readonly maxPlans = BALANCE.mapgen.districtPlanCacheMax;
  private readonly seed: number;
  private readonly theme: MapTheme;

  constructor(seed: number, theme: MapTheme) {
    this.seed = seed >>> 0;
    this.theme = theme;
  }

  private key(dx: number, dy: number): number {
    const OFFSET = 1 << 20;
    const SPAN = 1 << 22;
    return (dx + OFFSET) * SPAN + (dy + OFFSET);
  }

  planAt(dx: number, dy: number): DistrictPlan {
    const k = this.key(dx, dy);
    const hit = this.cache.get(k);
    if (hit) {
      // LRU：命中后移到末尾
      this.cache.delete(k);
      this.cache.set(k, hit);
      return hit;
    }
    const plan = new DistrictBuilder(this.seed, dx, dy, this.theme).build();
    this.cache.set(k, plan);
    while (this.cache.size > this.maxPlans) {
      const oldest = this.cache.keys().next();
      if (oldest.done) break;
      this.cache.delete(oldest.value);
    }
    return plan;
  }

  tileCodeAt(tx: number, ty: number): number {
    const dx = Math.floor(tx / D);
    const dy = Math.floor(ty / D);
    const lx = tx - dx * D;
    const ly = ty - dy * D;
    return this.planAt(dx, dy).tiles[ly * D + lx] as number;
  }

  tileAtWorld(tx: number, ty: number): TileKind {
    return DISTRICT_TILE_CODES[this.tileCodeAt(tx, ty)] as TileKind;
  }

  structureAt(tx: number, ty: number): MapStructure | null {
    const dx = Math.floor(tx / D);
    const dy = Math.floor(ty / D);
    const lx = tx - dx * D;
    const ly = ty - dy * D;
    const plan = this.planAt(dx, dy);
    const idx = plan.structIdx[ly * D + lx] as number;
    return idx > 0 ? (plan.structures[idx - 1] as MapStructure) : null;
  }

  listStructures(
    minTx: number,
    minTy: number,
    maxTx: number,
    maxTy: number,
  ): MapStructure[] {
    const minDx = Math.floor(minTx / D);
    const maxDx = Math.floor(maxTx / D);
    const minDy = Math.floor(minTy / D);
    const maxDy = Math.floor(maxTy / D);
    const out: MapStructure[] = [];
    const seen = new Set<string>();
    for (let dy = minDy; dy <= maxDy; dy++) {
      for (let dx = minDx; dx <= maxDx; dx++) {
        const plan = this.planAt(dx, dy);
        for (const s of plan.structures) {
          if (
            s.x > maxTx ||
            s.y > maxTy ||
            s.x + s.w - 1 < minTx ||
            s.y + s.h - 1 < minTy
          )
            continue;
          if (seen.has(s.id)) continue;
          seen.add(s.id);
          out.push(s);
        }
      }
    }
    return out;
  }

  landmarksNear(
    centerX: number,
    centerY: number,
    radius: number,
  ): DistrictLandmarkRef[] {
    const minDx = Math.floor((centerX - radius) / D);
    const maxDx = Math.floor((centerX + radius) / D);
    const minDy = Math.floor((centerY - radius) / D);
    const maxDy = Math.floor((centerY + radius) / D);
    const r2 = radius * radius;
    const out: DistrictLandmarkRef[] = [];
    for (let dy = minDy; dy <= maxDy; dy++) {
      for (let dx = minDx; dx <= maxDx; dx++) {
        const plan = this.planAt(dx, dy);
        for (const lm of plan.landmarks) {
          const ddx = lm.x - centerX;
          const ddy = lm.y - centerY;
          if (ddx * ddx + ddy * ddy > r2) continue;
          out.push(lm);
        }
      }
    }
    return out;
  }

  archetypeAt(dx: number, dy: number): string {
    return this.planAt(dx, dy).archetype.id;
  }

  labelAt(dx: number, dy: number): string {
    return this.planAt(dx, dy).archetype.label;
  }
}
