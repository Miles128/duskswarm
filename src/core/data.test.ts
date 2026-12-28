import { describe, expect, it } from "vitest";
import rawMap from "../data/maps/dungeon-hall.json";
import {
  parseMap,
  isBlockedKind,
  tileAt,
  tileAtWorld,
  type RawMap,
  type TileKind,
} from "./terrain";
import { CLASSES, getClass } from "./classes";
import { ENEMIES, getEnemy } from "./enemies";
import { spawnTuning } from "./spawn";

describe("真实数据校验", () => {
  const map = parseMap(rawMap as unknown as RawMap);

  it("dungeon-hall 为 48×48，出生点安全且在地牢中心", () => {
    expect(map.w).toBe(48);
    expect(map.h).toBe(48);
    expect(map.spawn).toEqual({ x: 24.5, y: 24.5 });
    expect(tileAtWorld(map, map.spawn.x, map.spawn.y)).toBe("floor");
    // 出生点 3×3 内无阻挡与伤害地形
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const k = tileAt(map, 24 + dx, 24 + dy);
        expect(isBlockedKind(k)).toBe(false);
        expect(k).not.toBe("lava");
        expect(k).not.toBe("swamp");
      }
    }
  });

  it("四周边界全部是墙", () => {
    for (let i = 0; i < map.w; i++) {
      expect(isBlockedKind(tileAt(map, i, 0))).toBe(true);
      expect(isBlockedKind(tileAt(map, i, map.h - 1))).toBe(true);
      expect(isBlockedKind(tileAt(map, 0, i))).toBe(true);
      expect(isBlockedKind(tileAt(map, map.w - 1, i))).toBe(true);
    }
  });

  it("地图包含足够的墙体与石柱形成复杂布局", () => {
    const walls = map.tiles.filter((t) => t === "wall").length;
    const pillars = map.tiles.filter((t) => t === "pillar").length;
    expect(walls).toBeGreaterThan(150);
    expect(pillars).toBeGreaterThanOrEqual(40);
  });

  it("所有非阻挡格都能从出生点走到（不存在封闭区域）", () => {
    const start = Math.floor(map.spawn.y) * map.w + Math.floor(map.spawn.x);
    const seen = new Uint8Array(map.w * map.h);
    const queue = [start];
    seen[start] = 1;
    while (queue.length > 0) {
      const cur = queue.pop() as number;
      const cx = cur % map.w;
      const cy = Math.floor(cur / map.w);
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = cx + ox;
        const ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= map.w || ny >= map.h) continue;
        const ni = ny * map.w + nx;
        if (seen[ni]) continue;
        if (isBlockedKind(map.tiles[ni] as TileKind)) continue;
        seen[ni] = 1;
        queue.push(ni);
      }
    }
    let unreachable = 0;
    for (let i = 0; i < map.tiles.length; i++) {
      if (!isBlockedKind(map.tiles[i] as TileKind) && !seen[i]) unreachable++;
    }
    expect(unreachable).toBe(0);
  });

  it("地图包含全部 5 种特殊地形", () => {
    const kinds = new Set(map.tiles);
    for (const k of ["lava", "ice", "swamp", "grass", "rune"] as const) {
      expect(kinds.has(k)).toBe(true);
    }
  });

  it("六个职业与十五种敌人的数据完整", () => {
    expect(CLASSES).toHaveLength(6);
    expect(ENEMIES).toHaveLength(15);
    for (const c of CLASSES) {
      expect(getClass(c.id)).toBe(c);
      expect(c.startSkill.name.length).toBeGreaterThan(0);
      expect(c.startAwaken.name.length).toBeGreaterThan(0);
      expect(c.startAwaken.desc.length).toBeGreaterThan(0);
      if (c.resource.kind === "mana") {
        expect(c.resource.regen).toBeGreaterThan(0);
      } else {
        expect(c.resource.finisherName?.length).toBeGreaterThan(0);
      }
      expect(c.ultimate.desc.length).toBeGreaterThan(0);
    }
    for (const e of ENEMIES) {
      expect(getEnemy(e.id)).toBe(e);
      expect(e.xp).toBeGreaterThan(0);
    }
  });

  it("刷怪节奏在 10 分钟内保持有界", () => {
    for (let t = 0; t <= 600; t += 10) {
      const s = spawnTuning(t);
      expect(s.batch).toBeGreaterThanOrEqual(2);
      expect(s.batch).toBeLessThanOrEqual(5);
      expect(s.interval).toBeGreaterThanOrEqual(0.64);
      expect(s.interval).toBeLessThanOrEqual(2.5);
    }
    expect(spawnTuning(600).hpMul).toBeGreaterThan(spawnTuning(600).dmgMul);
  });
});
