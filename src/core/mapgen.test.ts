import { describe, expect, it } from "vitest";
import {
  MAP_CHUNK_CACHE_MAX,
  MAP_DISTRICT_SIZE,
  MAP_SELECTIONS,
  buildMapForSelection,
  createInfiniteSource,
  listLandmarks,
  parseMapSelectionParam,
  type MapSelectionId,
} from "./mapgen";
import {
  blocksProjectile,
  isBlockedKind,
  listStructuresInRect,
  structureAt,
  tileAt,
  validateSpawnSafe,
  type GameMap,
  type MapTheme,
  type TileKind,
} from "./terrain";
import { FLOW_UNVISITED, FlowField } from "./flowField";
import { Rng } from "./rng";

const THEME_OF: Record<MapSelectionId, MapTheme> = {
  "wilds-infinite": "wilds",
  "dungeon-infinite": "dungeon",
  "forge-infinite": "forge",
  "frost-infinite": "frost",
};

const ALL_SELECTIONS = Object.keys(THEME_OF) as MapSelectionId[];
const HAZARD_KINDS: ReadonlySet<TileKind> = new Set([
  "lava",
  "ice",
  "swamp",
  "grass",
  "water",
]);

function probeMap(map: GameMap): TileKind[] {
  const out: TileKind[] = [];
  for (const [bx, by] of [
    [0, 0],
    [3, -2],
    [-4, 5],
    [-1, -1],
  ] as const) {
    for (let dy = 0; dy < 32; dy += 7) {
      for (let dx = 0; dx < 32; dx += 7) {
        out.push(tileAt(map, bx * 32 + dx, by * 32 + dy));
      }
    }
  }
  return out;
}

interface Audit {
  map: GameMap;
  walkRatio: number;
  blockedRatio: number;
  hazardRatio: number;
  patch9Ratio: number;
  patch3Kinds: number;
  densityStd: number;
  archetypeCount: number;
  adjacentSameRatio: number;
  structures: ReturnType<typeof listStructuresInRect>;
  roofedCount: number;
  openCount: number;
  footprintSignatures: number;
  centralReachablePct: number;
  centralWalkable: number;
}

const auditCache = new Map<string, Audit>();

/**
 * 5×5 片区窗口（±2 片区）审计：
 * - 中央 3×3 片区所有可走格必须能经由窗口内路径从出生点到达；
 * - 9×9 局部格局在 4 格步长上采样，比较二值阻挡图案去重率；
 * - 建筑/格局统计取中央 3×3 片区。
 */
function audit(sel: MapSelectionId, seed: number): Audit {
  const key = `${sel}:${seed}`;
  const hit = auditCache.get(key);
  if (hit) return hit;
  const map = buildMapForSelection(sel, seed);
  const D = MAP_DISTRICT_SIZE;
  const R = 2;
  const size = (2 * R + 1) * D;
  const minX = -R * D;
  const minY = -R * D;
  const grid = new Uint8Array(size * size);
  let walkable = 0;
  let blocked = 0;
  let hazard = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = tileAt(map, minX + x, minY + y);
      if (isBlockedKind(k)) blocked++;
      else {
        grid[y * size + x] = 1;
        walkable++;
      }
      if (k === "lava" || k === "ice" || k === "swamp" || k === "water") {
        hazard++;
      }
    }
  }
  // 连通性：从出生点 BFS，中央 3×3 片区（本地偏移 D..4D）内可走格全部可达
  const seen = new Uint8Array(size * size);
  const queue = new Int32Array(size * size);
  let head = 0;
  let tail = 0;
  const sx = Math.floor(map.spawn.x) - minX;
  const sy = Math.floor(map.spawn.y) - minY;
  seen[sy * size + sx] = 1;
  queue[tail++] = sy * size + sx;
  while (head < tail) {
    const cur = queue[head++] as number;
    const cx = cur % size;
    const cy = (cur / size) | 0;
    for (const [ox, oy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = cx + ox;
      const ny = cy + oy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const ni = ny * size + nx;
      if (grid[ni] && !seen[ni]) {
        seen[ni] = 1;
        queue[tail++] = ni;
      }
    }
  }
  let centralWalkable = 0;
  let centralReached = 0;
  for (let y = D; y < 4 * D; y++) {
    for (let x = D; x < 4 * D; x++) {
      const i = y * size + x;
      if (!grid[i]) continue;
      centralWalkable++;
      if (seen[i]) centralReached++;
    }
  }

  // 局部格局多样性：9×9 二值图案去重率与 3×3 图案种类
  const P = 9;
  const stride = 4;
  const patch9 = new Set<string>();
  let patch9Samples = 0;
  for (let y = 12; y + P + 12 < size; y += stride) {
    for (let x = 12; x + P + 12 < size; x += stride) {
      let sig = "";
      for (let dy = 0; dy < P; dy++) {
        for (let dx = 0; dx < P; dx++) {
          sig += grid[(y + dy) * size + x + dx];
        }
      }
      patch9.add(sig);
      patch9Samples++;
    }
  }
  const patch3 = new Set<string>();
  for (let y = 8; y < size - 8; y += 2) {
    for (let x = 8; x < size - 8; x += 2) {
      let sig = "";
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          sig += grid[(y + dy) * size + x + dx];
        }
      }
      patch3.add(sig);
    }
  }
  // 32×32 数据块阻挡率标准差（宏观密度起伏）
  const densities: number[] = [];
  for (let by = 0; by < 8; by++) {
    for (let bx = 0; bx < 8; bx++) {
      let b = 0;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const gx = bx * 32 + x;
          const gy = by * 32 + y;
          if (gx < size && gy < size && !grid[gy * size + gx]) b++;
        }
      }
      densities.push(b / 1024);
    }
  }
  const mean = densities.reduce((a, b) => a + b, 0) / densities.length;
  const densityStd = Math.sqrt(
    densities.reduce((a, b) => a + (b - mean) ** 2, 0) / densities.length,
  );

  // 片区原型多样性（5×5 片区窗口）与相邻同型率
  const source = map.source as ReturnType<typeof createInfiniteSource>;
  const archAt = (dx: number, dy: number) =>
    source.archetypeAt(dx * D + 1, dy * D + 1);
  const archSet = new Set<string>();
  let samePairs = 0;
  let totalPairs = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const a = archAt(dx, dy);
      archSet.add(a);
      if (dx < 2) {
        totalPairs++;
        if (a === archAt(dx + 1, dy)) samePairs++;
      }
      if (dy < 2) {
        totalPairs++;
        if (a === archAt(dx, dy + 1)) samePairs++;
      }
    }
  }

  // 中央 3×3 片区建筑
  const structures = listStructuresInRect(map, -D, -D, 2 * D - 1, 2 * D - 1);
  const signatures = new Set<string>();
  let roofedCount = 0;
  let openCount = 0;
  for (const s of structures) {
    if (s.roofed) roofedCount++;
    else openCount++;
    let sig = "";
    for (let yy = 0; yy < s.h; yy++) {
      for (let xx = 0; xx < s.w; xx++) {
        sig += tileAt(map, s.x + xx, s.y + yy) === "wall" ? "#" : ".";
      }
    }
    signatures.add(sig);
  }

  const result: Audit = {
    map,
    walkRatio: walkable / (size * size),
    blockedRatio: blocked / (size * size),
    hazardRatio: hazard / (size * size),
    patch9Ratio: patch9.size / patch9Samples,
    patch3Kinds: patch3.size,
    densityStd,
    archetypeCount: archSet.size,
    adjacentSameRatio: totalPairs > 0 ? samePairs / totalPairs : 0,
    structures,
    roofedCount,
    openCount,
    footprintSignatures: signatures.size,
    centralReachablePct: centralReached / Math.max(1, centralWalkable),
    centralWalkable,
  };
  auditCache.set(key, result);
  return result;
}

describe("流式无限地图生成器（片区蓝图版）", () => {
  it("地图选择只保留四种风格无限地图，且 URL 参数解析正确", () => {
    expect(MAP_SELECTIONS.map((m) => m.id)).toEqual([
      "wilds-infinite",
      "dungeon-infinite",
      "forge-infinite",
      "frost-infinite",
    ]);
    for (const m of MAP_SELECTIONS) {
      expect(m.mode).toBe("infinite");
      expect(m.w).toBe(0);
      expect(m.h).toBe(0);
      expect(m.sizeLabel).toBe("无限");
    }
    expect(parseMapSelectionParam("wilds-infinite")).toBe("wilds-infinite");
    expect(parseMapSelectionParam("forge-infinite")).toBe("forge-infinite");
    expect(parseMapSelectionParam("wilds-128")).toBeNull();
    expect(parseMapSelectionParam("unknown")).toBeNull();
    expect(parseMapSelectionParam(null)).toBeNull();
  });

  it.each(ALL_SELECTIONS)(
    "%s 为无限地图、同种子布局复现、异种子变化且出生点安全",
    (sel) => {
      const a = buildMapForSelection(sel, 777);
      const b = buildMapForSelection(sel, 777);
      const c = buildMapForSelection(sel, 778);
      expect(a.mode).toBe("infinite");
      expect(a.source).not.toBeNull();
      expect(a.theme).toBe(THEME_OF[sel]);
      expect(a.spawn).toEqual(b.spawn);
      expect(validateSpawnSafe(a)).toBeUndefined();
      expect(probeMap(a)).toEqual(probeMap(b));
      expect(probeMap(a)).not.toEqual(probeMap(c));
      // 出生营地至少 8 格半径内没有阻挡/伤害地形，避免开局被建筑与岩浆包夹
      for (let dy = -8; dy <= 8; dy++) {
        for (let dx = -8; dx <= 8; dx++) {
          if (Math.hypot(dx, dy) > 8) continue;
          const k = tileAt(
            a,
            Math.floor(a.spawn.x) + dx,
            Math.floor(a.spawn.y) + dy,
          );
          expect(isBlockedKind(k)).toBe(false);
          expect(["lava", "swamp", "water"]).not.toContain(k);
        }
      }
    },
  );

  it.each(["wilds", "dungeon", "forge", "frost"] as const)(
    "%s 无限块生成与读取顺序、缓存淘汰无关且支持负坐标",
    (theme) => {
      const s1 = createInfiniteSource(999, theme);
      const s2 = createInfiniteSource(999, theme);
      const probe = (s: { tileAt(x: number, y: number): TileKind }) => {
        const out: TileKind[] = [];
        for (const [bx, by] of [
          [3, -2],
          [-4, 5],
          [0, 0],
          [-1, -1],
        ] as const) {
          for (let dy = 0; dy < 32; dy += 5) {
            for (let dx = 0; dx < 32; dx += 5) {
              out.push(s.tileAt(bx * 32 + dx, by * 32 + dy));
            }
          }
        }
        return out;
      };
      s1.tileAt(999, 999);
      s1.tileAt(-999, 500);
      s2.tileAt(-40, -40);
      expect(probe(s1)).toEqual(probe(s2));

      const before = probe(s1);
      for (let i = 0; i < MAP_CHUNK_CACHE_MAX + 50; i++) {
        s1.tileAt(i * 37, -i * 29);
      }
      expect(s1.cachedChunkCount()).toBeLessThanOrEqual(MAP_CHUNK_CACHE_MAX);
      expect(probe(s1)).toEqual(before);
      // 建筑元数据与地块在负坐标/远坐标一致
      expect(s1.structureAt(-200, 300)).toBeNull();
      expect(s1.tileAt(-40, -40)).toBe(s2.tileAt(-40, -40));
    },
    20_000,
  );

  it.each(ALL_SELECTIONS)(
    "%s 中央 3×3 片区全连通、有广场/建筑/危险地形，且复杂度达到回归基线",
    (sel) => {
      const a = audit(sel, 777);
      expect(a.centralReachablePct).toBe(1);
      expect(a.centralWalkable).toBeGreaterThan(20000);
      // 可走地面与阻挡占比：告别大面积空洞深渊，同时保留走位掩体
      expect(a.walkRatio).toBeGreaterThan(0.68);
      expect(a.walkRatio).toBeLessThan(0.92);
      expect(a.blockedRatio).toBeGreaterThan(0.1);
      // 危险地形为成型贴片，占比受控
      expect(a.hazardRatio).toBeGreaterThan(0.025);
      expect(a.hazardRatio).toBeLessThan(0.1);
      // 局部格局与宏观密度均显著高于旧版单层生成器
      expect(a.patch9Ratio).toBeGreaterThan(0.42);
      expect(a.patch3Kinds).toBeGreaterThan(190);
      expect(a.densityStd).toBeGreaterThan(0.05);
      // 片区原型多样性：5×5 片区至少 5 种原型，相邻同型率不高于 20%
      expect(a.archetypeCount).toBeGreaterThanOrEqual(5);
      expect(a.adjacentSameRatio).toBeLessThanOrEqual(0.2);
      // 建筑内容：数量、屋顶/开放类型与平面种类
      expect(a.structures.length).toBeGreaterThan(70);
      expect(a.roofedCount).toBeGreaterThan(20);
      expect(a.openCount).toBeGreaterThan(20);
      expect(a.footprintSignatures).toBeGreaterThan(20);
      // 三个地牢系主题必须拥有各自的主题危险地形
      const kinds = new Set<TileKind>();
      for (let y = -96; y < 192; y += 3) {
        for (let x = -96; x < 192; x += 3) kinds.add(tileAt(a.map, x, y));
      }
      expect(kinds.has("rune")).toBe(true);
      if (THEME_OF[sel] === "forge") {
        expect(kinds.has("lava")).toBe(true);
      } else if (THEME_OF[sel] === "frost") {
        expect(kinds.has("ice")).toBe(true);
      } else if (THEME_OF[sel] === "dungeon") {
        expect(kinds.has("wall")).toBe(true);
      } else {
        expect(kinds.has("tree")).toBe(true);
        expect(kinds.has("path")).toBe(true);
      }
    },
  );

  it("建筑元数据与地块一致：封闭建筑全占地可碰撞，开放建筑有 2 格门洞", () => {
    const map = buildMapForSelection("dungeon-infinite", 777);
    const D = MAP_DISTRICT_SIZE;
    const structures = listStructuresInRect(map, -D, -D, 2 * D - 1, 2 * D - 1);
    let sealed = 0;
    let open = 0;
    for (const s of structures) {
      let tagged = 0;
      for (let yy = 0; yy < s.h; yy++) {
        for (let xx = 0; xx < s.w; xx++) {
          if (structureAt(map, s.x + xx, s.y + yy)?.id === s.id) tagged++;
        }
      }
      expect(tagged).toBeGreaterThan(0);
      if (s.roofed) {
        sealed++;
        expect(s.role).toBe("sealed");
        expect(s.doors.length).toBe(0);
        for (let yy = 0; yy < s.h; yy++) {
          for (let xx = 0; xx < s.w; xx++) {
            const tx = s.x + xx;
            const ty = s.y + yy;
            expect(structureAt(map, tx, ty)?.id).toBe(s.id);
            expect(tileAt(map, tx, ty)).toBe("wall");
            expect(blocksProjectile(tileAt(map, tx, ty))).toBe(true);
          }
        }
      } else {
        open++;
        expect(s.doors.length).toBeGreaterThanOrEqual(2);
        for (const d of s.doors) {
          expect(tileAt(map, Math.floor(d.x), Math.floor(d.y))).toBe("floor");
          expect(structureAt(map, Math.floor(d.x), Math.floor(d.y))?.id).toBe(
            s.id,
          );
        }
      }
    }
    expect(sealed).toBeGreaterThan(10);
    expect(open).toBeGreaterThan(10);
  });

  it.each(["wilds", "dungeon", "forge", "frost"] as const)(
    "%s 危险地形不出现孤立单格碎斑",
    (theme) => {
      const src = createInfiniteSource(4242, theme);
      let checked = 0;
      for (let ty = -96; ty < 96; ty += 2) {
        for (let tx = -96; tx < 96; tx += 2) {
          const k = src.tileAt(tx, ty);
          if (!HAZARD_KINDS.has(k) || k === "grass") continue;
          let same = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              if (src.tileAt(tx + dx, ty + dy) === k) same++;
            }
          }
          expect(same).toBeGreaterThanOrEqual(2);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(30);
    },
  );

  it.each(ALL_SELECTIONS)(
    "%s 全主题地标：按距离稳定排序、落点安全且附近无障碍",
    (sel) => {
      const m = buildMapForSelection(sel, 1234);
      const list = listLandmarks(m, m.spawn.x, m.spawn.y, 180);
      expect(list.length).toBeGreaterThan(8);
      expect(new Set(list.map((l) => l.id)).size).toBe(list.length);
      const kinds = new Set(list.map((l) => l.kind));
      expect(kinds.has("shrine")).toBe(true);
      expect(kinds.has("ruin")).toBe(true);
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1]!;
        const cur = list[i]!;
        const dp = Math.hypot(prev.x - m.spawn.x, prev.y - m.spawn.y);
        const dc = Math.hypot(cur.x - m.spawn.x, cur.y - m.spawn.y);
        expect(dc).toBeGreaterThanOrEqual(dp);
      }
      for (const lm of list) {
        expect(
          isBlockedKind(tileAt(m, Math.floor(lm.x), Math.floor(lm.y))),
        ).toBe(false);
        expect(lm.id.length).toBeGreaterThan(0);
        // 交互圈半径（灵泉 3.4 / 藏宝 4.2）内不能有阻挡与伤害地形
        const radius = lm.kind === "ruin" ? 4.2 : 3.4;
        for (let dy = -Math.floor(radius); dy <= Math.floor(radius); dy++) {
          for (let dx = -Math.floor(radius); dx <= Math.floor(radius); dx++) {
            if (Math.hypot(dx, dy) > radius) continue;
            const k = tileAt(m, Math.floor(lm.x) + dx, Math.floor(lm.y) + dy);
            expect(isBlockedKind(k)).toBe(false);
            expect(["lava", "swamp", "water"]).not.toContain(k);
          }
        }
      }
    },
  );

  it("出生点刷怪环全部流场可达，玩家附近不会因建筑阻隔而漏刷", () => {
    for (const sel of ALL_SELECTIONS) {
      for (const seed of [11, 777, 20261225]) {
        const m = buildMapForSelection(sel, seed);
        const flow = new FlowField();
        const sx = Math.floor(m.spawn.x);
        const sy = Math.floor(m.spawn.y);
        expect(flow.update(m, sx, sy, m.spawn.x, m.spawn.y)).toBe(true);
        // 24 个方向、11–14.5 格刷怪环上可站立点必须全部可达
        for (let k = 0; k < 24; k++) {
          const ang = (k / 24) * Math.PI * 2;
          const rad = 11.5 + (k % 4) * 0.9;
          const x = m.spawn.x + Math.cos(ang) * rad;
          const y = m.spawn.y + Math.sin(ang) * rad;
          if (isBlockedKind(tileAt(m, Math.floor(x), Math.floor(y)))) continue;
          expect(flow.distanceAt(Math.floor(x), Math.floor(y))).not.toBe(
            FLOW_UNVISITED,
          );
        }
        // 模拟 6 次首轮刷怪选点：都能在 24 次内找到流场绕路可接受的位置
        const rng = new Rng(seed ^ 0x51f15e);
        for (let trial = 0; trial < 6; trial++) {
          let found = false;
          for (let attempt = 0; attempt < 24; attempt++) {
            const ang = rng.range(0, Math.PI * 2);
            const rad = 11 + rng.range(0, 3.5);
            const x = m.spawn.x + Math.cos(ang) * rad;
            const y = m.spawn.y + Math.sin(ang) * rad;
            if (isBlockedKind(tileAt(m, Math.floor(x), Math.floor(y))))
              continue;
            const cost = flow.distanceAt(Math.floor(x), Math.floor(y));
            if (cost === FLOW_UNVISITED) continue;
            if (cost > rad * 2.6 * 4 + 24) continue;
            found = true;
            break;
          }
          expect(found).toBe(true);
        }
      }
    }
  });

  it("listLandmarks 仅对无限地图返回地标，半径过滤与排序稳定", () => {
    const m = buildMapForSelection("wilds-infinite", 99);
    const near = listLandmarks(m, m.spawn.x, m.spawn.y, 40);
    const all = listLandmarks(m, m.spawn.x, m.spawn.y, 180);
    expect(near.length).toBeGreaterThan(0);
    expect(near.length).toBeLessThan(all.length);
    for (const lm of near) {
      expect(
        Math.hypot(lm.x - m.spawn.x, lm.y - m.spawn.y),
      ).toBeLessThanOrEqual(40);
    }
    expect(listLandmarks(m, m.spawn.x, m.spawn.y, 0)).toEqual([]);
  });
});
