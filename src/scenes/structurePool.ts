/**
 * 建筑结构渲染池（场景层，v2）：把片区蓝图里的建筑元数据渲染为
 * 外围墙片 + 封闭体坡屋顶，并按 depthOf 与角色/怪物/树木同场排序。
 * 所有墙片与屋顶均为固定槽位复用；屋顶在玩家走近/被遮挡时平滑淡出。
 */
import Phaser from "phaser";
import { BALANCE } from "../core/balance";
import { depthOf, ISO_K } from "../core/iso";
import {
  tileAt,
  type GameMap,
  type MapStructure,
  type MapTheme,
} from "../core/terrain";
import { wallTextureKey, type ArtStyleSpec } from "../core/artStyle";
import { ensureRoofTexture, type RoofLayout } from "./structureTextures";

const MAX_STRUCTURE_WALLS = BALANCE.scene.maxStructureWalls;
const MAX_ROOFS = BALANCE.scene.maxRoofs;
const SCAN_RADIUS = 30;
const WALL_Y_OFFSET = 20;

interface WallSlot {
  sprite: Phaser.GameObjects.Image | null;
  active: boolean;
  key: string;
  alpha: number;
  sx: number;
  sy: number;
}

interface RoofSlot {
  sprite: Phaser.GameObjects.Image | null;
  active: boolean;
  alpha: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** 屋顶绘制深度：玩家在其后方（深度更小）时才需要淡出 */
  depth: number;
  /** 可进入小屋：玩家走到屋内时屋顶大幅淡出，露出室内与宝箱 */
  enterable: boolean;
  /** 建筑世界格包围盒（用于判断玩家是否进入可进入小屋） */
  wx: number;
  wy: number;
  ww: number;
  wh: number;
}

interface StructureVisual {
  key: string;
  tint: number;
}

const ROOF_TINTS: Record<MapTheme, readonly number[]> = {
  wilds: [0xe0a070, 0xc98560, 0xe6b47a, 0xbd8261],
  dungeon: [0x93a9c8, 0x9b8bb4, 0x7fa6b0, 0xb09d86],
  forge: [0xc77a5e, 0xa96a58, 0xd48f62, 0x9b7468],
  frost: [0xbfe0ef, 0xa6c6dc, 0xd2e8f0, 0x96b9cf],
};

function wallHash(tx: number, ty: number, seed: number): number {
  let h =
    (Math.imul(tx | 0, 374761393) ^
      Math.imul(ty | 0, 668265263) ^
      (seed | 0)) >>>
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** 结构墙片贴图：封闭民居统一用干净墙皮，开放厅堂混入扶壁/铁栅/残墙变体 */
export function structureWallVisual(
  structure: MapStructure,
  tx: number,
  ty: number,
  theme: MapTheme,
  seed: number,
  art: ArtStyleSpec,
): StructureVisual {
  const h = wallHash(tx, ty, seed ^ (structure.variant * 0x9e37 + 17));
  if (theme === "wilds") {
    const keys = [
      "prop-wall",
      "prop-wall-1",
      "prop-wall-2",
      "prop-wall-buttress",
    ] as const;
    return {
      key: keys[h % keys.length] as string,
      tint: h % 5 === 0 ? 0xffd7a3 : 0xf4e2c4,
    };
  }
  if (structure.role === "sealed" || structure.roofed) {
    if (theme === "forge") {
      return {
        key: h % 3 === 1 ? "prop-wall-forge-1" : "prop-wall-forge",
        tint: 0xffffff,
      };
    }
    if (theme === "frost") {
      return {
        key: h % 3 === 2 ? "prop-wall-frost-1" : "prop-wall-frost",
        tint: 0xffffff,
      };
    }
    const bucket = h % 3;
    return {
      key:
        bucket === 0
          ? "prop-wall"
          : bucket === 1
            ? "prop-wall-1"
            : "prop-wall-2",
      tint: 0xffffff,
    };
  }
  // 开放厅堂/遗迹：沿用现有主题桶（含扶壁、铁栅、残墙），每栋变体错开
  if (structure.role === "vault" && theme === "dungeon" && h % 4 === 0) {
    return { key: "prop-wall-gate", tint: 0xffffff };
  }
  return {
    key: wallTextureKey(h ^ (structure.variant * 131), art, theme),
    tint: 0xffffff,
  };
}

export class StructurePool {
  private readonly walls: WallSlot[] = [];
  private readonly roofs: RoofSlot[] = [];
  private readonly enabled: boolean;
  private map: GameMap | null = null;
  private prevWalls = new Map<number, number>();
  private nextWalls = new Map<number, number>();
  private prevRoofs = new Map<string, number>();
  private nextRoofs = new Map<string, number>();
  private wallSeen: Uint32Array;
  private roofSeen: Uint32Array;
  private seq = 0;
  private lastTx = -999999;
  private lastTy = -999999;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtStyleSpec,
  ) {
    this.enabled = art.isV2;
    for (let i = 0; i < MAX_STRUCTURE_WALLS; i++) {
      this.walls.push({
        sprite: null,
        active: false,
        key: "",
        alpha: 1,
        sx: 0,
        sy: 0,
      });
    }
    for (let i = 0; i < MAX_ROOFS; i++) {
      this.roofs.push({
        sprite: null,
        active: false,
        alpha: 1,
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        depth: 0,
        enterable: false,
        wx: 0,
        wy: 0,
        ww: 0,
        wh: 0,
      });
    }
    this.wallSeen = new Uint32Array(MAX_STRUCTURE_WALLS);
    this.roofSeen = new Uint32Array(MAX_ROOFS);
  }

  setMap(map: GameMap): void {
    this.clear();
    this.map = map;
  }

  clear(): void {
    for (let i = 0; i < this.walls.length; i++) {
      const s = this.walls[i] as WallSlot;
      if (s.sprite) s.sprite.setVisible(false).setActive(false);
      s.active = false;
      s.alpha = 1;
    }
    for (let i = 0; i < this.roofs.length; i++) {
      const r = this.roofs[i] as RoofSlot;
      if (r.sprite) r.sprite.setVisible(false).setActive(false);
      r.active = false;
      r.alpha = 1;
    }
    this.prevWalls.clear();
    this.nextWalls.clear();
    this.prevRoofs.clear();
    this.nextRoofs.clear();
    this.lastTx = -999999;
    this.lastTy = -999999;
  }

  refresh(px: number, py: number, force = false): void {
    if (!this.enabled) return;
    const map = this.map;
    const source = map?.source;
    if (!map || !source?.listStructures) return;
    const ptx = Math.floor(px);
    const pty = Math.floor(py);
    if (
      !force &&
      Math.abs(ptx - this.lastTx) < 2 &&
      Math.abs(pty - this.lastTy) < 2
    ) {
      return;
    }
    this.lastTx = ptx;
    this.lastTy = pty;

    this.seq++;
    if (this.seq >= 0xfffffff0) this.seq = 1;
    const seq = this.seq;
    const nextWalls = this.nextWalls;
    const prevWalls = this.prevWalls;
    const nextRoofs = this.nextRoofs;
    const prevRoofs = this.prevRoofs;
    nextWalls.clear();
    nextRoofs.clear();
    this.prevWalls = nextWalls;
    this.nextWalls = prevWalls;
    this.prevRoofs = nextRoofs;
    this.nextRoofs = prevRoofs;

    const structures = source.listStructures(
      ptx - SCAN_RADIUS,
      pty - SCAN_RADIUS,
      ptx + SCAN_RADIUS,
      pty + SCAN_RADIUS,
    );

    for (const s of structures) {
      const sdx = s.cx - px;
      const sdy = s.cy - py;
      if (Math.abs(sdx) > SCAN_RADIUS + 14 || Math.abs(sdy) > SCAN_RADIUS + 14)
        continue;
      if (s.roofed) this.applyRoof(s, map, seq);
      // 只渲染与同建筑外部相邻的墙格，避免封闭建筑内部墙格浪费槽位
      for (let ty = s.y; ty < s.y + s.h; ty++) {
        for (let tx = s.x; tx < s.x + s.w; tx++) {
          if (tileAt(map, tx, ty) !== "wall") continue;
          let boundary = false;
          for (const [ox, oy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            const st = source.structureAt?.(tx + ox, ty + oy) ?? null;
            if (
              !st ||
              st.id !== s.id ||
              tileAt(map, tx + ox, ty + oy) !== "wall"
            ) {
              boundary = true;
              break;
            }
          }
          if (!boundary) continue;
          this.applyWall(s, map, tx, ty, seq);
        }
      }
    }

    for (let i = 0; i < this.walls.length; i++) {
      const w = this.walls[i] as WallSlot;
      if (w.active && this.wallSeen[i] !== seq) {
        w.sprite?.setVisible(false).setActive(false);
        w.active = false;
      }
    }
    for (let i = 0; i < this.roofs.length; i++) {
      const r = this.roofs[i] as RoofSlot;
      if (r.active && this.roofSeen[i] !== seq) {
        r.sprite?.setVisible(false).setActive(false);
        r.active = false;
      }
    }
  }

  private acquireWallSlot(seq: number): number {
    for (let i = 0; i < this.walls.length; i++) {
      if (!(this.walls[i] as WallSlot).active) return i;
    }
    for (let i = 0; i < this.walls.length; i++) {
      if (this.wallSeen[i] !== seq) {
        const old = this.walls[i] as WallSlot;
        old.sprite?.setVisible(false).setActive(false);
        old.active = false;
        return i;
      }
    }
    return -1;
  }

  private acquireRoofSlot(seq: number): number {
    for (let i = 0; i < this.roofs.length; i++) {
      if (!(this.roofs[i] as RoofSlot).active) return i;
    }
    for (let i = 0; i < this.roofs.length; i++) {
      if (this.roofSeen[i] !== seq) {
        const old = this.roofs[i] as RoofSlot;
        old.sprite?.setVisible(false).setActive(false);
        old.active = false;
        return i;
      }
    }
    return -1;
  }

  private applyWall(
    s: MapStructure,
    map: GameMap,
    tx: number,
    ty: number,
    seq: number,
  ): void {
    const key = (tx + (1 << 20)) * (1 << 21) + (ty + (1 << 20));
    let idx = this.prevWalls.get(key);
    if (idx !== undefined && this.wallSeen[idx] === seq) return;
    if (idx === undefined) {
      idx = this.acquireWallSlot(seq);
      if (idx < 0) return;
    }
    const slot = this.walls[idx] as WallSlot;
    this.wallSeen[idx] = seq;
    this.nextWalls.set(key, idx);
    slot.active = true;
    if (!slot.sprite) {
      slot.sprite = this.scene.add.image(0, 0, "prop-wall").setOrigin(0.5, 1);
    }
    const visual = structureWallVisual(
      s,
      tx,
      ty,
      map.theme,
      map.mapSeed >>> 0,
      this.art,
    );
    const cx = tx + 0.5;
    const cy = ty + 0.5;
    const sx = (cx - cy) * ISO_K;
    const sy = (cx + cy) * 0.5 * ISO_K;
    slot.sx = sx;
    slot.sy = sy + WALL_Y_OFFSET;
    slot.alpha = 1;
    const sprite = slot.sprite;
    if (slot.key !== visual.key) {
      sprite.setTexture(visual.key);
      slot.key = visual.key;
    }
    sprite
      .setOrigin(0.5, 1)
      .setScale(this.art.propScale)
      .setPosition(slot.sx, slot.sy)
      .setDepth(depthOf(cx, cy))
      .setTint(visual.tint)
      .setAlpha(1)
      .setVisible(true)
      .setActive(true);
  }

  private applyRoof(s: MapStructure, map: GameMap, seq: number): void {
    let idx = this.prevRoofs.get(s.id);
    if (idx !== undefined && this.roofSeen[idx] === seq) return;
    if (idx === undefined) {
      idx = this.acquireRoofSlot(seq);
      if (idx < 0) return;
    }
    const slot = this.roofs[idx] as RoofSlot;
    this.roofSeen[idx] = seq;
    this.nextRoofs.set(s.id, idx);
    slot.active = true;
    const layout: RoofLayout = ensureRoofTexture(this.scene, s.w, s.h);
    if (!slot.sprite) {
      slot.sprite = this.scene.add
        .image(0, 0, layout.key)
        .setOrigin(layout.originX, layout.originY);
    } else {
      slot.sprite
        .setTexture(layout.key)
        .setOrigin(layout.originX, layout.originY);
    }
    // 贴图坐标以建筑左上角（世界 x,y 格）为锚点
    const ax = (s.x - s.y) * ISO_K;
    const ay = (s.x + s.y) * 0.5 * ISO_K;
    slot.left = ax - layout.originX * layout.width;
    slot.top = ay - layout.originY * layout.height;
    slot.right = slot.left + layout.width;
    slot.bottom = slot.top + layout.height;
    const tints = ROOF_TINTS[map.theme] ?? ROOF_TINTS.dungeon;
    const tint = tints[s.variant % tints.length] as number;
    slot.alpha = 1;
    slot.enterable = s.roofed && s.role !== "sealed";
    slot.wx = s.x;
    slot.wy = s.y;
    slot.ww = s.w;
    slot.wh = s.h;
    slot.depth = depthOf(s.x + s.w - 0.4, s.y + s.h - 0.4) + 0.02;
    slot.sprite
      .setPosition(ax, ay)
      .setDepth(slot.depth)
      .setTint(tint)
      .setAlpha(1)
      .setVisible(true)
      .setActive(true);
  }

  /** 每帧平滑更新屋顶与墙片的遮挡淡出（玩家走到建筑后方/内部时不挡视野） */
  updateOcclusion(px: number, py: number, dt: number): void {
    if (!this.enabled) return;
    const psx = (px - py) * ISO_K;
    const psy = (px + py) * 0.5 * ISO_K - 18;
    const k = Math.min(1, Math.max(0.08, dt * 8));
    for (const r of this.roofs) {
      if (!r.active || !r.sprite) continue;
      const insideHouse =
        r.enterable &&
        px >= r.wx - 0.25 &&
        py >= r.wy - 0.25 &&
        px <= r.wx + r.ww + 0.25 &&
        py <= r.wy + r.wh + 0.25;
      const inside =
        insideHouse ||
        (px + py < r.depth - 0.5 &&
          psx > r.left - 8 &&
          psx < r.right + 8 &&
          psy > r.top - 8 &&
          psy < r.bottom + 8);
      const target = inside ? (r.enterable ? 0.1 : 0.55) : 1;
      if (Math.abs(r.alpha - target) > 0.01) {
        r.alpha += (target - r.alpha) * k;
        r.sprite.setAlpha(r.alpha);
      } else if (r.alpha !== target) {
        r.alpha = target;
        r.sprite.setAlpha(target);
      }
    }
    for (const w of this.walls) {
      if (!w.active || !w.sprite) continue;
      const rx = w.sx - psx;
      const ry = w.sy - psy;
      const target = rx > -58 && rx < 58 && ry > -24 && ry < 68 ? 0.45 : 1;
      if (Math.abs(w.alpha - target) > 0.01) {
        w.alpha += (target - w.alpha) * k;
        w.sprite.setAlpha(w.alpha);
      } else if (w.alpha !== target) {
        w.alpha = target;
        w.sprite.setAlpha(target);
      }
    }
  }

  destroy(): void {
    for (const w of this.walls) {
      w.sprite?.destroy();
      w.sprite = null;
    }
    for (const r of this.roofs) {
      r.sprite?.destroy();
      r.sprite = null;
    }
  }
}
