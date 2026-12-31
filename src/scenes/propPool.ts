/**
 * 阻挡立牌池（场景层）：固定槽位复用墙体/岩壁、石柱/立石与树木立牌。
 * 平铺在场景显示列表并参与 depthOf 排序（不放进 Container），按玩家周围邻域刷新。
 */
import type Phaser from "phaser";
import { BALANCE } from "../core/balance";
import { depthOf, ISO_K } from "../core/iso";
import {
  blocksProjectile,
  structureAt,
  tileAt,
  type GameMap,
  type TileKind,
} from "../core/terrain";
import {
  pillarTextureKey,
  treeTextureKey,
  wallTextureKey,
  type ArtStyleSpec,
} from "../core/artStyle";
import {
  NATURE_PROP_ORIGIN_Y,
  NATURE_PROP_SCALE,
  PROP_PILLAR_ORIGIN_Y,
} from "./BootScene";

const MAX_MAP_PROPS = BALANCE.scene.maxMapProps;
const PROP_SCAN_RADIUS = 26;
const REFRESH_CELL_STRIDE = 2;

interface PropSlot {
  sprite: Phaser.GameObjects.Image | null;
  active: boolean;
  tx: number;
  ty: number;
  /** 带随机偏移后的实际世界中心（树木错位摆放，打破格点对齐） */
  cx: number;
  cy: number;
  isTree: boolean;
  alpha: number;
}

function coordKey(tx: number, ty: number): number {
  const OFFSET = 1 << 20;
  const SPAN = 1 << 21;
  return (tx + OFFSET) * SPAN + (ty + OFFSET);
}

function propHash(tx: number, ty: number, seed: number): number {
  let h =
    (Math.imul(tx | 0, 374761393) ^
      Math.imul(ty | 0, 668265263) ^
      (seed | 0)) >>>
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export class MapPropPool {
  private readonly scene: Phaser.Scene;
  private readonly art: ArtStyleSpec;
  private readonly slots: PropSlot[];
  private readonly seenStamp: Uint32Array;
  private prevMap: Map<number, number> = new Map();
  private nextMap: Map<number, number> = new Map();
  private seq = 0;
  private lastTx = -999999;
  private lastTy = -999999;
  private map: GameMap | null = null;

  constructor(scene: Phaser.Scene, art: ArtStyleSpec) {
    this.scene = scene;
    this.art = art;
    this.slots = Array.from({ length: MAX_MAP_PROPS }, () => ({
      sprite: null,
      active: false,
      tx: 0,
      ty: 0,
      cx: 0,
      cy: 0,
      isTree: false,
      alpha: 1,
    }));
    this.seenStamp = new Uint32Array(MAX_MAP_PROPS);
  }

  setMap(map: GameMap): void {
    this.clear();
    this.map = map;
    this.lastTx = -999999;
    this.lastTy = -999999;
  }

  clear(): void {
    for (const s of this.slots) {
      if (s.sprite) s.sprite.setVisible(false).setActive(false);
      s.active = false;
      s.alpha = 1;
    }
    this.prevMap.clear();
    this.nextMap.clear();
  }

  refresh(px: number, py: number, force = false): void {
    const map = this.map;
    if (!map) return;
    const ptx = Math.floor(px);
    const pty = Math.floor(py);
    if (
      !force &&
      Math.abs(ptx - this.lastTx) < REFRESH_CELL_STRIDE &&
      Math.abs(pty - this.lastTy) < REFRESH_CELL_STRIDE
    ) {
      return;
    }
    this.lastTx = ptx;
    this.lastTy = pty;

    this.seq++;
    if (this.seq >= 0xfffffff0) this.seq = 1;
    const seq = this.seq;
    const prevMap = this.prevMap;
    const nextMap = this.nextMap;
    nextMap.clear();
    this.prevMap = nextMap;
    this.nextMap = prevMap;

    let budgetUsed = 0;
    const maxR = PROP_SCAN_RADIUS;
    for (let ring = 0; ring <= maxR && budgetUsed < MAX_MAP_PROPS; ring++) {
      for (let dy = -ring; dy <= ring && budgetUsed < MAX_MAP_PROPS; dy++) {
        for (let dx = -ring; dx <= ring && budgetUsed < MAX_MAP_PROPS; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          if (dx * dx + dy * dy > maxR * maxR) continue;
          const tx = ptx + dx;
          const ty = pty + dy;
          const kind = tileAt(map, tx, ty);
          if (!blocksProjectile(kind)) continue;
          // 建筑墙格由 StructurePool 渲染（墙片+屋顶）；自然岩壁/树仍走本池
          if (kind === "wall" && structureAt(map, tx, ty)) continue;
          // v2 地牢系自然岩壁由 GroundChunkPool 深渊遮罩统一表现；legacy 保留原边缘墙盒立牌
          if (kind === "wall" && map.theme !== "wilds") {
            if (this.art.isV2) continue;
            let boundary = false;
            for (let oy = -1; oy <= 1 && !boundary; oy++) {
              for (let ox = -1; ox <= 1; ox++) {
                if (ox === 0 && oy === 0) continue;
                if (tileAt(map, tx + ox, ty + oy) !== "wall") {
                  boundary = true;
                  break;
                }
              }
            }
            if (!boundary) continue;
          }

          const key = coordKey(tx, ty);
          let slotIdx = prevMap.get(key);
          if (slotIdx !== undefined && this.seenStamp[slotIdx] === seq) {
            continue;
          }
          if (slotIdx === undefined) {
            slotIdx = this.findFreeSlot(seq);
            if (slotIdx < 0) continue;
          }
          const slot = this.slots[slotIdx] as PropSlot;
          this.seenStamp[slotIdx] = seq;
          this.applySlot(slot, map, tx, ty, kind);
          nextMap.set(key, slotIdx);
          budgetUsed++;
        }
      }
    }

    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i] as PropSlot;
      if (s.active && this.seenStamp[i] !== seq) {
        s.sprite?.setVisible(false).setActive(false);
        s.active = false;
      }
    }
  }

  private findFreeSlot(seq: number): number {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i] as PropSlot;
      if (!s.active) return i;
    }
    // 极端满载时复用本轮尚未占用的第一个槽位
    for (let i = 0; i < this.slots.length; i++) {
      if (this.seenStamp[i] !== seq) {
        const old = this.slots[i] as PropSlot;
        this.prevMap.delete(coordKey(old.tx, old.ty));
        return i;
      }
    }
    return -1;
  }

  private applySlot(
    slot: PropSlot,
    map: GameMap,
    tx: number,
    ty: number,
    kind: TileKind,
  ): void {
    const h = propHash(tx, ty, map.mapSeed >>> 0);
    let cx = tx + 0.5;
    let cy = ty + 0.5;
    if (kind === "tree") {
      cx += ((((h >>> 8) & 63) - 31) / 31) * 0.32;
      cy += ((((h >>> 14) & 63) - 31) / 31) * 0.32;
    } else if (kind === "pillar") {
      cx += ((((h >>> 8) & 15) - 7) / 7) * 0.08;
      cy += ((((h >>> 12) & 15) - 7) / 7) * 0.08;
    }
    const sx = (cx - cy) * ISO_K;
    const sy = (cx + cy) * 0.5 * ISO_K;
    const wilds = map.theme === "wilds";
    const treeTints = [0xffffff, 0xe9fff4, 0xf3ffe8, 0xe2f8ee] as const;

    const sprite =
      slot.sprite ??
      (slot.sprite = this.scene.add
        .image(sx, sy, "prop-wall")
        .setOrigin(0.5, 1));

    slot.tx = tx;
    slot.ty = ty;
    slot.cx = cx;
    slot.cy = cy;
    slot.active = true;
    slot.alpha = 1;

    if (kind === "tree") {
      // 约 6% 密林格改放巨岩，打断同款尖树成行排列；其余树木大小/位置/色调错开
      const isBoulder = (h >>> 21) % 17 === 0;
      if (isBoulder) {
        const rockScale = NATURE_PROP_SCALE * (0.82 + ((h >>> 4) % 5) * 0.07);
        slot.isTree = false;
        sprite
          .setTexture(pillarTextureKey("wilds"))
          .setOrigin(0.5, NATURE_PROP_ORIGIN_Y)
          .setScale(rockScale)
          .setFlipX((h & 0x80) !== 0)
          .clearTint()
          .setAlpha(1)
          .setPosition(sx, sy)
          .setDepth(depthOf(cx, cy))
          .setVisible(true)
          .setActive(true);
      } else {
        const key = treeTextureKey(h, this.art, map.theme);
        const sizeClass = (h >>> 4) % 10;
        const grow =
          sizeClass < 2
            ? 0.76 + sizeClass * 0.04
            : sizeClass < 7
              ? 0.9 + (sizeClass - 2) * 0.028
              : 1.04 + (sizeClass - 7) * 0.055;
        const scale = NATURE_PROP_SCALE * grow;
        slot.isTree = true;
        sprite
          .setTexture(key)
          .setOrigin(0.5, NATURE_PROP_ORIGIN_Y)
          .setScale(scale)
          .setFlipX((h & 0x100) !== 0)
          .setTint(
            wilds ? (treeTints[h % treeTints.length] ?? 0xffffff) : 0xffffff,
          )
          .setAlpha(1)
          .setPosition(sx, sy)
          .setDepth(depthOf(cx, cy))
          .setVisible(true)
          .setActive(true);
      }
    } else if (kind === "pillar") {
      slot.isTree = false;
      if (wilds) {
        const scale = NATURE_PROP_SCALE * (0.88 + (h % 5) * 0.06);
        sprite
          .setTexture(pillarTextureKey("wilds"))
          .setOrigin(0.5, NATURE_PROP_ORIGIN_Y)
          .setScale(scale)
          .setFlipX((h & 0x80) !== 0)
          .clearTint()
          .setAlpha(1)
          .setPosition(sx, sy)
          .setDepth(depthOf(cx, cy))
          .setVisible(true)
          .setActive(true);
      } else {
        sprite
          .setTexture(pillarTextureKey(map.theme, this.art.isV2))
          .setOrigin(0.5, PROP_PILLAR_ORIGIN_Y)
          .setScale(
            this.art.isV2 ? this.art.propScale * 1.22 : this.art.propScale,
            this.art.isV2 ? this.art.propScale * 0.85 : this.art.propScale,
          )
          .setFlipX(false)
          .clearTint()
          .setAlpha(1)
          .setPosition(sx, sy)
          .setDepth(depthOf(cx, cy))
          .setVisible(true)
          .setActive(true);
      }
    } else if (wilds) {
      slot.isTree = false;
      const scale = NATURE_PROP_SCALE * (0.94 + (h % 4) * 0.04);
      sprite
        .setTexture(wallTextureKey(h, this.art, "wilds"))
        .setOrigin(0.5, NATURE_PROP_ORIGIN_Y)
        .setScale(scale)
        .setFlipX((h & 0x40) !== 0)
        .setTint(0xd9d2c2)
        .setAlpha(1)
        .setPosition(sx, sy)
        .setDepth(depthOf(cx, cy))
        .setVisible(true)
        .setActive(true);
    } else {
      slot.isTree = false;
      sprite
        .setTexture(wallTextureKey(h, this.art, map.theme))
        .setOrigin(0.5, 1)
        .setScale(this.art.propScale)
        .setFlipX(false)
        .clearTint()
        .setAlpha(1)
        .setPosition(sx, sy + 20)
        .setDepth(depthOf(cx, cy))
        .setVisible(true)
        .setActive(true);
    }
  }

  /** 玩家前方树冠遮挡时淡出（只改变化的 alpha，不建 tween） */
  updateCanopyAlpha(px: number, py: number): void {
    const playerSx = (px - py) * ISO_K;
    const playerSy = (px + py) * 0.5 * ISO_K;
    for (const s of this.slots) {
      if (!s.active || !s.isTree || !s.sprite) continue;
      const cx = s.cx;
      const cy = s.cy;
      const sx = (cx - cy) * ISO_K - playerSx;
      const sy = (cx + cy) * 0.5 * ISO_K - playerSy;
      const target = sy > -12 && sy < 98 && Math.abs(sx) < 48 ? 0.55 : 1;
      if (s.alpha !== target) {
        s.alpha = target;
        s.sprite.setAlpha(target);
      }
    }
  }
}
