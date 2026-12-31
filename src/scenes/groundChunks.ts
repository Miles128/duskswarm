/**
 * 分块地面烘焙池（场景层）：16×16 世界格一块独占 CanvasTexture 槽位，按视口加载与回收。
 * v2 使用 Canvas 2D 合成真实材质纹理 + 有机遮罩边界 + 石台切边立面与檐口；legacy 保留旧版 RenderTexture 单格贴图。
 */
import Phaser from "phaser";
import { TILE_VARIANTS } from "./BootScene";
import { BALANCE } from "../core/balance";
import { ISO_K } from "../core/iso";
import {
  blocksProjectile,
  structureAt,
  tileAt,
  type GameMap,
  type TileKind,
} from "../core/terrain";
import {
  groundDecalPick,
  groundFloorMaterialKey,
  groundMacroFlip,
  groundPaletteFor,
  GROUND_MAT_PERIOD_H,
  GROUND_MAT_PERIOD_W,
  type ArtStyleSpec,
} from "../core/artStyle";

const CHUNK_TILES = 16;
const CHUNK_W = CHUNK_TILES * 2 * ISO_K; // 1280
const CHUNK_H = CHUNK_TILES * ISO_K; // 640
/** 地形覆盖权重场分辨率（4 倍平滑放大；材质本身保持 1280×640 全分辨率清晰） */
const OVERLAY_SCALE = 4;
const OV_W = CHUNK_W / OVERLAY_SCALE; // 320
const OV_H = CHUNK_H / OVERLAY_SCALE; // 160

const GRID_SPAN = 44;
/** 地面分块槽位上限（同时覆盖 4K/超宽屏预取所需的约 42 块，参数集中在 balance.json） */
const RT_POOL_MAX = BALANCE.scene.maxGroundChunks;
const CHUNK_TEX_PREFIX = "__ground_chunk_slot_";
const BAKE_BUDGET_PER_FRAME = 3;
const PREFETCH_MARGIN_PX = 220;

/** 覆盖地形类别：0 草丛 / 1 毒沼 / 2 深水 / 3 土路 / 4 熔岩 / 5 冰面 / 6 墙区权重 / 7 阻挡物（树/石柱/开放残墙）；-1 为基础地面 */
function paintCategory(kind: TileKind): number {
  if (kind === "grass") return 0;
  if (kind === "swamp") return 1;
  if (kind === "water") return 2;
  if (kind === "path") return 3;
  if (kind === "lava") return 4;
  if (kind === "ice") return 5;
  if (kind === "wall") return 6;
  if (kind === "tree" || kind === "pillar") return 7;
  return -1;
}

function smoothStep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 屏幕轴对齐分块矩形覆盖的世界格范围（外扩余量供跨块立面与贴花无缝拼接） */
function rectWorldTileBounds(
  left: number,
  top: number,
): {
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
  gx0: number;
  gy0: number;
} {
  const k2 = ISO_K * 2;
  const wxMin = (left + 2 * top) / k2;
  const wyMin = (2 * top - (left + CHUNK_W)) / k2;
  const gx0 = Math.floor(wxMin) - 4;
  const gy0 = Math.floor(wyMin) - 4;
  return {
    minTx: gx0 + 1,
    maxTx: gx0 + GRID_SPAN - 2,
    minTy: gy0 + 1,
    maxTy: gy0 + GRID_SPAN - 2,
    gx0,
    gy0,
  };
}

interface ActiveChunk {
  key: number;
  cx: number;
  cy: number;
  rt: Phaser.GameObjects.RenderTexture | null;
  view: Phaser.GameObjects.Image | null;
  slot: number;
}

interface ChunkSlot {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: Phaser.Textures.CanvasTexture;
  img: Phaser.GameObjects.Image;
  used: boolean;
}

function chunkKey(cx: number, cy: number): number {
  const OFFSET = 1 << 16;
  const SPAN = 1 << 17;
  return (cx + OFFSET) * SPAN + (cy + OFFSET);
}

function seededTileHash(tx: number, ty: number, seed: number): number {
  let h =
    (Math.imul(tx | 0, 374761393) ^
      Math.imul(ty | 0, 668265263) ^
      (seed | 0)) >>>
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function overlayHashUnit(x: number, y: number, seed: number): number {
  let h =
    (Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ (seed | 0)) >>>
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function overlayNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const tx = x - ix;
  const ty = y - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = overlayHashUnit(ix, iy, seed);
  const b = overlayHashUnit(ix + 1, iy, seed);
  const c = overlayHashUnit(ix, iy + 1, seed);
  const d = overlayHashUnit(ix + 1, iy + 1, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

export class GroundChunkPool {
  private readonly scene: Phaser.Scene;
  private readonly art: ArtStyleSpec;
  private map: GameMap | null = null;
  private mapSeed = 0;
  private readonly freeRts: Phaser.GameObjects.RenderTexture[] = [];
  private readonly active = new Map<number, ActiveChunk>();
  private readonly slots: (ChunkSlot | null)[] = Array.from(
    { length: RT_POOL_MAX },
    () => null,
  );
  private readonly freeSlots: number[] = Array.from(
    { length: RT_POOL_MAX },
    (_, i) => RT_POOL_MAX - 1 - i,
  );
  private readonly scratch: Phaser.GameObjects.Image;
  private readonly batchList: Phaser.GameObjects.GameObject[];
  private readonly candidates: { cx: number; cy: number; d2: number }[] = [];
  private readonly wantedKeys = new Set<number>();
  private readonly layerCanvas: HTMLCanvasElement;
  private readonly layerCtx: CanvasRenderingContext2D;
  private readonly maskCanvas: HTMLCanvasElement;
  private readonly maskCtx: CanvasRenderingContext2D;
  private readonly maskImg: ImageData;
  private readonly maskPixels: Uint32Array;
  private readonly alphaLut: Uint32Array;
  private readonly gridBuf = new Int8Array(GRID_SPAN * GRID_SPAN);
  private readonly catCov: Float32Array[] = Array.from(
    { length: 8 },
    () => new Float32Array(OV_W * OV_H),
  );
  private readonly alphaWork = new Float32Array(OV_W * OV_H);

  constructor(scene: Phaser.Scene, art: ArtStyleSpec) {
    this.scene = scene;
    this.art = art;
    this.scratch = scene.make
      .image({ key: "tile-floor", add: false })
      .setOrigin(0.5, 0.5);
    this.batchList = [this.scratch];

    this.layerCanvas = document.createElement("canvas");
    this.layerCanvas.width = CHUNK_W;
    this.layerCanvas.height = CHUNK_H;
    const layerCtx = this.layerCanvas.getContext("2d");
    if (!layerCtx) throw new Error("无法创建地面材质合成上下文");
    this.layerCtx = layerCtx;

    this.maskCanvas = document.createElement("canvas");
    this.maskCanvas.width = OV_W;
    this.maskCanvas.height = OV_H;
    const maskCtx = this.maskCanvas.getContext("2d");
    if (!maskCtx) throw new Error("无法创建地面遮罩画布上下文");
    this.maskCtx = maskCtx;
    this.maskImg = maskCtx.createImageData(OV_W, OV_H);
    this.maskPixels = new Uint32Array(this.maskImg.data.buffer);
    this.alphaLut = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      this.alphaLut[i] = ((i << 24) | 0x00ffffff) >>> 0;
    }
  }

  setMap(map: GameMap): void {
    this.clear();
    this.map = map;
    this.mapSeed = map.mapSeed >>> 0;
  }

  clear(): void {
    for (const c of this.active.values()) {
      if (c.rt) {
        c.rt.setVisible(false).setActive(false);
        c.rt.clear();
        this.freeRts.push(c.rt);
      }
      if (c.view) c.view.setVisible(false).setActive(false);
      if (c.slot >= 0) {
        const slot = this.slots[c.slot];
        if (slot) slot.used = false;
        this.freeSlots.push(c.slot);
      }
    }
    this.active.clear();
    this.candidates.length = 0;
    this.wantedKeys.clear();
  }

  update(
    viewLeft: number,
    viewTop: number,
    viewRight: number,
    viewBottom: number,
    budgetOverride?: number,
  ): void {
    const map = this.map;
    if (!map) return;

    const l = viewLeft - PREFETCH_MARGIN_PX;
    const r = viewRight + PREFETCH_MARGIN_PX;
    const t = viewTop - PREFETCH_MARGIN_PX;
    const b = viewBottom + PREFETCH_MARGIN_PX;

    this.wantedKeys.clear();
    this.candidates.length = 0;
    const viewCenterX = (l + r) * 0.5;
    const viewCenterY = (t + b) * 0.5;

    if (this.art.isV2) {
      // 屏幕空间轴对齐矩形分块：相邻 RT 边贴边零重叠，地面/立面/贴花跨块天然无缝
      const minCx = Math.floor(l / CHUNK_W) - 1;
      const maxCx = Math.floor(r / CHUNK_W) + 1;
      const minCy = Math.floor(t / CHUNK_H) - 1;
      const maxCy = Math.floor(b / CHUNK_H) + 1;
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const left = cx * CHUNK_W;
          const top = cy * CHUNK_H;
          const key = chunkKey(cx, cy);
          this.wantedKeys.add(key);
          if (!this.active.has(key)) {
            const dx = left + CHUNK_W * 0.5 - viewCenterX;
            const dy = top + CHUNK_H * 0.5 - viewCenterY;
            this.candidates.push({ cx, cy, d2: dx * dx + dy * dy });
          }
        }
      }
    } else {
      let minTx = Infinity;
      let maxTx = -Infinity;
      let minTy = Infinity;
      let maxTy = -Infinity;
      for (const [sx, sy] of [
        [l, t],
        [r, t],
        [l, b],
        [r, b],
      ] as const) {
        const wx = (sx / ISO_K + sy / (ISO_K * 0.5)) * 0.5;
        const wy = (sy / (ISO_K * 0.5) - sx / ISO_K) * 0.5;
        if (wx < minTx) minTx = wx;
        if (wx > maxTx) maxTx = wx;
        if (wy < minTy) minTy = wy;
        if (wy > maxTy) maxTy = wy;
      }
      const minCx = Math.floor(minTx / CHUNK_TILES) - 1;
      const maxCx = Math.floor(maxTx / CHUNK_TILES) + 1;
      const minCy = Math.floor(minTy / CHUNK_TILES) - 1;
      const maxCy = Math.floor(maxTy / CHUNK_TILES) + 1;
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const left = (cx - cy - 1) * (CHUNK_W / 2);
          const top = (cx + cy) * (CHUNK_H / 2);
          if (left > r || left + CHUNK_W < l || top > b || top + CHUNK_H < t)
            continue;
          const key = chunkKey(cx, cy);
          this.wantedKeys.add(key);
          if (!this.active.has(key)) {
            const dx = left + CHUNK_W * 0.5 - viewCenterX;
            const dy = top + CHUNK_H * 0.5 - viewCenterY;
            this.candidates.push({ cx, cy, d2: dx * dx + dy * dy });
          }
        }
      }
    }

    for (const [key, entry] of this.active) {
      if (!this.wantedKeys.has(key)) {
        if (entry.rt) {
          entry.rt.setVisible(false).setActive(false);
          entry.rt.clear();
          this.freeRts.push(entry.rt);
        }
        if (entry.view) entry.view.setVisible(false).setActive(false);
        if (entry.slot >= 0) {
          const slot = this.slots[entry.slot];
          if (slot) slot.used = false;
          this.freeSlots.push(entry.slot);
        }
        this.active.delete(key);
      }
    }

    this.candidates.sort((a, b) => a.d2 - b.d2);
    let budget = budgetOverride ?? BAKE_BUDGET_PER_FRAME;
    for (const c of this.candidates) {
      if (budget <= 0) break;
      if (this.active.has(chunkKey(c.cx, c.cy))) continue;
      this.bakeChunk(c.cx, c.cy);
      budget--;
    }
  }

  private acquireV2Slot(): number {
    const pooled = this.freeSlots.pop();
    if (pooled !== undefined) {
      this.ensureV2Slot(pooled);
      return pooled;
    }
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s && !s.used) return i;
    }
    return -1;
  }

  private ensureV2Slot(index: number): ChunkSlot {
    let slot = this.slots[index];
    if (!slot) {
      const key = `${CHUNK_TEX_PREFIX}${index}`;
      if (!this.scene.textures.exists(key)) {
        this.scene.textures.createCanvas(key, CHUNK_W, CHUNK_H);
      }
      const tex = this.scene.textures.get(key) as Phaser.Textures.CanvasTexture;
      tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
      const canvas = tex.getCanvas();
      const ctx = tex.getContext();
      const img = this.scene.add
        .image(0, 0, key)
        .setOrigin(0, 0)
        .setDepth(-1000)
        .setVisible(false)
        .setActive(false);
      slot = { canvas, ctx, tex, img, used: false };
      this.slots[index] = slot;
    }
    return slot;
  }

  private acquireRt(
    left: number,
    top: number,
  ): Phaser.GameObjects.RenderTexture | null {
    if (this.freeRts.length === 0 && this.active.size >= RT_POOL_MAX) {
      return null;
    }
    const rt =
      this.freeRts.pop() ??
      this.scene.add
        .renderTexture(0, 0, CHUNK_W, CHUNK_H)
        .setOrigin(0, 0)
        .setDepth(-1000);
    rt.clear();
    rt.setPosition(left, top).setVisible(true).setActive(true);
    return rt;
  }

  /** 按世界屏幕坐标对齐平铺 640×320 等距无缝材质图 */
  private fillMaterial(
    ctx: CanvasRenderingContext2D,
    key: string,
    left: number,
    top: number,
  ): void {
    const img = this.scene.textures
      .get(key)
      .getSourceImage() as CanvasImageSource;
    const ox =
      (((-left % GROUND_MAT_PERIOD_W) + GROUND_MAT_PERIOD_W) %
        GROUND_MAT_PERIOD_W) -
      GROUND_MAT_PERIOD_W;
    const oy =
      (((-top % GROUND_MAT_PERIOD_H) + GROUND_MAT_PERIOD_H) %
        GROUND_MAT_PERIOD_H) -
      GROUND_MAT_PERIOD_H;
    for (let y = oy; y < CHUNK_H; y += GROUND_MAT_PERIOD_H) {
      for (let x = ox; x < CHUNK_W; x += GROUND_MAT_PERIOD_W) {
        ctx.drawImage(img, x, y);
      }
    }
  }

  /** 用 alphaWork（0..1）把材质或纯色裁成遮罩层画到主画布 */
  private applyMaskLayer(
    ctx: CanvasRenderingContext2D,
    source: string,
    isColor: boolean,
    left: number,
    top: number,
    smooth: boolean,
  ): void {
    const alpha = this.alphaWork;
    for (let i = 0, n = alpha.length; i < n; i++) {
      const v = (alpha[i]! * 255 + 0.5) | 0;
      this.maskPixels[i] = this.alphaLut[v < 0 ? 0 : v > 255 ? 255 : v]!;
    }
    this.maskCtx.putImageData(this.maskImg, 0, 0);

    const lctx = this.layerCtx;
    lctx.globalCompositeOperation = "source-over";
    lctx.clearRect(0, 0, CHUNK_W, CHUNK_H);
    if (isColor) {
      lctx.fillStyle = source;
      lctx.fillRect(0, 0, CHUNK_W, CHUNK_H);
    } else {
      this.fillMaterial(lctx, source, left, top);
    }
    lctx.globalCompositeOperation = "destination-in";
    lctx.imageSmoothingEnabled = smooth;
    lctx.drawImage(this.maskCanvas, 0, 0, OV_W, OV_H, 0, 0, CHUNK_W, CHUNK_H);
    lctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this.layerCanvas, 0, 0);
  }

  /** 计算 6 类覆盖地形的连续覆盖权重（保留噪声扭曲，内部共享一次邻域核计算） */
  private computeOverlayWeights(map: GameMap, left: number, top: number): void {
    const b = rectWorldTileBounds(left, top);
    const gx0 = b.gx0;
    const gy0 = b.gy0;
    const grid = this.gridBuf;
    for (let gy = 0; gy < GRID_SPAN; gy++) {
      for (let gx = 0; gx < GRID_SPAN; gx++) {
        const wx = gx0 + gx;
        const wy = gy0 + gy;
        const kind = tileAt(map, wx, wy);
        if (kind === "wall") {
          const st = structureAt(map, wx, wy);
          // 封闭建筑：整块占地按墙体权重渲染成深色基座，屋顶淡出时不露出“可走地板”的假象；
          // 开放建筑：墙格下面铺地板，由 StructurePool 画立面，并作为阻挡物投射柔和接触阴影。
          grid[gy * GRID_SPAN + gx] = st
            ? st.roofed
              ? 6
              : 7
            : paintCategory(kind);
        } else {
          grid[gy * GRID_SPAN + gx] = paintCategory(kind);
        }
      }
    }
    const seed = this.mapSeed;
    const K2 = ISO_K * 2;
    const seedA = (seed ^ 0x1a2b3c) >>> 0;
    const seedB = (seed ^ 0x2b3c4d) >>> 0;
    const seedC = (seed ^ 0x3c4d5e) >>> 0;
    const R = 1.0;
    const R2 = R * R;
    const c0 = this.catCov[0]!;
    const c1 = this.catCov[1]!;
    const c2 = this.catCov[2]!;
    const c3 = this.catCov[3]!;
    const c4 = this.catCov[4]!;
    const c5 = this.catCov[5]!;
    const c6 = this.catCov[6]!;
    const c7 = this.catCov[7]!;
    let idx = 0;
    for (let py = 0; py < OV_H; py++) {
      const sy = top + (py + 0.5) * OVERLAY_SCALE;
      for (let px = 0; px < OV_W; px++, idx++) {
        const sx = left + (px + 0.5) * OVERLAY_SCALE;
        const wx0 = (sx + 2 * sy) / K2;
        const wy0 = (2 * sy - sx) / K2;

        const wx =
          wx0 +
          (overlayNoise(wx0 * 0.55 + 3.1, wy0 * 0.55 - 1.7, seedA) - 0.5) *
            0.72 +
          (overlayNoise(wx0 * 1.35 - 5.3, wy0 * 1.35 + 2.9, seedB) - 0.5) *
            0.42 +
          (overlayNoise(wx0 * 2.8 + 1.4, wy0 * 2.8 - 4.9, seedC) - 0.5) * 0.18;
        const wy =
          wy0 +
          (overlayNoise(wx0 * 0.55 - 7.4, wy0 * 0.55 + 4.6, seedC) - 0.5) *
            0.72 +
          (overlayNoise(wx0 * 1.35 + 1.8, wy0 * 1.35 - 6.1, seedB) - 0.5) *
            0.42 +
          (overlayNoise(wx0 * 2.8 - 3.6, wy0 * 2.8 + 5.7, seedA) - 0.5) * 0.18;
        const ixMin = Math.max(gx0, Math.floor(wx - R - 0.5));
        const ixMax = Math.min(gx0 + GRID_SPAN - 1, Math.ceil(wx + R - 0.5));
        const iyMin = Math.max(gy0, Math.floor(wy - R - 0.5));
        const iyMax = Math.min(gy0 + GRID_SPAN - 1, Math.ceil(wy + R - 0.5));
        let base = 0;
        let w0 = 0;
        let w1 = 0;
        let w2 = 0;
        let w3 = 0;
        let w4 = 0;
        let w5 = 0;
        let w6 = 0;
        let w7 = 0;
        for (let iy = iyMin; iy <= iyMax; iy++) {
          const dy = wy - (iy + 0.5);
          for (let ix = ixMin; ix <= ixMax; ix++) {
            const dx = wx - (ix + 0.5);
            const d2 = dx * dx + dy * dy;
            if (d2 >= R2) continue;
            const d = Math.sqrt(d2);
            let w = 1 - d / R;
            w = w * w * (3 - 2 * w);
            const cat = grid[(iy - gy0) * GRID_SPAN + (ix - gx0)] as number;
            if (cat < 0) base += w;
            else if (cat === 0) w0 += w;
            else if (cat === 1) w1 += w;
            else if (cat === 2) w2 += w;
            else if (cat === 3) w3 += w;
            else if (cat === 4) w4 += w;
            else if (cat === 5) w5 += w;
            else if (cat === 6) w6 += w;
            else w7 += w;
          }
        }
        const total = base + w0 + w1 + w2 + w3 + w4 + w5 + w6 + w7;
        if (total <= 1e-6) continue;
        const inv = 1 / total;
        c0[idx] = w0 * inv;
        c1[idx] = w1 * inv;
        c2[idx] = w2 * inv;
        c3[idx] = w3 * inv;
        c4[idx] = w4 * inv;
        c5[idx] = w5 * inv;
        c6[idx] = w6 * inv;
        c7[idx] = w7 * inv;
      }
    }
  }

  private bakeV2Chunk(
    map: GameMap,
    left: number,
    top: number,
    slot: ChunkSlot,
  ): void {
    const wilds = map.theme === "wilds";
    const palette = groundPaletteFor(map.theme);
    const ctx = slot.ctx;
    const bounds = rectWorldTileBounds(left, top);
    const minTx = bounds.minTx;
    const maxTx = bounds.maxTx;
    const minTy = bounds.minTy;
    const maxTy = bounds.maxTy;
    const inMap = (x: number, y: number): boolean =>
      map.mode === "infinite" || (x >= 0 && y >= 0 && x < map.w && y < map.h);
    const kindAt = (x: number, y: number): TileKind =>
      inMap(x, y) ? tileAt(map, x, y) : "wall";

    this.computeOverlayWeights(map, left, top);

    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, CHUNK_W, CHUNK_H);

    if (!wilds) {
      // 石台 + 墙根柔和暗角：连续平滑权重场抹平一切格级阶梯锯齿，暗岩深渊衬托明亮战斗地面
      this.fillMaterial(ctx, "mat-abyss", left, top);
      const aw = this.alphaWork;
      const wc = this.catCov[6]!;
      for (let i = 0; i < aw.length; i++) {
        aw[i] = 1 - smoothStep(0.28, 0.58, wc[i]!);
      }
      this.applyMaskLayer(
        ctx,
        groundFloorMaterialKey(map.theme),
        false,
        left,
        top,
        true,
      );
      for (let i = 0; i < aw.length; i++) {
        const c = wc[i]!;
        aw[i] =
          smoothStep(0.08, 0.28, c) * (1 - smoothStep(0.4, 0.64, c)) * 0.32;
      }
      this.applyMaskLayer(ctx, palette.wallAO, true, left, top, true);
    } else {
      this.fillMaterial(ctx, groundFloorMaterialKey("wilds"), left, top);
    }

    // 世界低频宏变化（soft-light 中性灰）：拉长底材重复周期，打破 640×320 周期感；
    // 按分块坐标哈希做水平/垂直翻转相位，2×2 分块内各不相同。?fx=low 跳过以节省烘焙耗时。
    if (!this.art.fxLow) {
      const macroImg = this.scene.textures
        .get("mat-macro-overlay")
        .getSourceImage() as CanvasImageSource;
      const flip = groundMacroFlip(
        Math.round(left / CHUNK_W),
        Math.round(top / CHUNK_H),
      );
      ctx.save();
      ctx.globalCompositeOperation = "soft-light";
      ctx.globalAlpha = 0.72;
      ctx.imageSmoothingEnabled = true;
      if (flip.flipX || flip.flipY) {
        ctx.translate(flip.flipX ? CHUNK_W : 0, flip.flipY ? CHUNK_H : 0);
        ctx.scale(flip.flipX ? -1 : 1, flip.flipY ? -1 : 1);
      }
      ctx.drawImage(macroImg, 0, 0, CHUNK_W, CHUNK_H);
      ctx.restore();
    }

    const alpha = this.alphaWork;
    const paintSolid = (
      cat: number,
      lo: number,
      hi: number,
      source: string,
      isColor = false,
      opacity = 1,
    ): void => {
      const cov = this.catCov[cat]!;
      for (let i = 0; i < alpha.length; i++) {
        alpha[i] = smoothStep(lo, hi, cov[i]!) * opacity;
      }
      this.applyMaskLayer(ctx, source, isColor, left, top, true);
    };
    const paintBand = (
      cat: number,
      b0: number,
      b1: number,
      b2: number,
      b3: number,
      source: string,
      isColor: boolean,
      opacity: number,
    ): void => {
      const cov = this.catCov[cat]!;
      for (let i = 0; i < alpha.length; i++) {
        const c = cov[i]!;
        alpha[i] =
          smoothStep(b0, b1, c) * (1 - smoothStep(b2, b3, c)) * opacity;
      }
      this.applyMaskLayer(ctx, source, isColor, left, top, true);
    };

    // 1) 深水（仅荒野）与湿泥岸窄带、泡沫亮岸线
    if (wilds) {
      const w = this.catCov[2]!;
      for (let i = 0; i < alpha.length; i++) {
        const c = w[i]!;
        alpha[i] =
          smoothStep(0.03, 0.18, c) * (1 - smoothStep(0.34, 0.5, c)) * 0.95;
      }
      this.applyMaskLayer(ctx, "mat-mud-wilds", false, left, top, true);
      paintSolid(2, 0.46, 0.56, "mat-water");
      paintBand(2, 0.4, 0.46, 0.54, 0.6, palette.waterFoam, true, 0.85);
    }

    // 2) 毒沼：墨泥外缘 + 沼泥泡环主体
    paintBand(1, 0.28, 0.4, 0.44, 0.54, palette.swampRim, true, 0.72);
    paintSolid(1, 0.44, 0.58, "mat-swamp");

    // 3) 冰面：清透冰晶主体 + 白霜细边
    paintSolid(5, 0.47, 0.55, "mat-ice");
    paintBand(5, 0.43, 0.48, 0.53, 0.58, palette.iceEdge, true, 0.65);

    // 4) 熔岩：柔和暖色热晕 + 窄焦壳边 + 亮岩浆暗浮壳主体
    paintBand(4, 0.12, 0.34, 0.36, 0.48, palette.lavaHeat, true, 0.2);
    paintBand(4, 0.3, 0.42, 0.45, 0.52, palette.lavaCrust, true, 0.95);
    paintSolid(4, 0.45, 0.55, "mat-lava");

    // 5) 土路：柔和路缘 + 主题路面（荒野铺赭土，石殿/工坊/冰墓铺浅色石板大道）
    paintBand(
      3,
      0.32,
      0.42,
      0.45,
      0.53,
      palette.pathRim,
      true,
      wilds ? 0.38 : 0.16,
    );
    paintSolid(
      3,
      0.43,
      0.6,
      wilds ? "mat-path-wilds" : groundFloorMaterialKey(map.theme),
    );
    if (!wilds) {
      paintSolid(3, 0.4, 0.62, palette.pathLight, true, 0.1);
    }

    // 6) 高草丛（最上层）：浓绿草叶底 + 立体草簇贴花
    paintSolid(0, 0.4, 0.62, "mat-grass-wilds");

    // 6b) 覆盖地形边缘方向性浮雕（固定左上主光）：迎光边窄高光、背光边窄暗影，
    //     让水/岩浆/草/路/冰不再像平贴在地面上的色块。复用 320×160 覆盖度场求梯度。
    const applyEdgeRelief = (cat: number, strength: number): void => {
      const cov = this.catCov[cat]!;
      const aw = this.alphaWork;
      for (let py = 0; py < OV_H; py++) {
        const row = py * OV_W;
        for (let px = 0; px < OV_W; px++) {
          const i = row + px;
          const c = cov[i]!;
          if (c < 0.004) {
            aw[i] = 0;
            continue;
          }
          const l = px > 0 ? cov[i - 1]! : c;
          const r = px < OV_W - 1 ? cov[i + 1]! : c;
          const u = py > 0 ? cov[i - OV_W]! : c;
          const d = py < OV_H - 1 ? cov[i + OV_W]! : c;
          const gx = r - l;
          const gy = d - u;
          const g = gx + gy;
          const mag = Math.sqrt(gx * gx + gy * gy);
          const edge = Math.min(1, mag * 2.6);
          const lit = Math.max(0, g) * 2.4 * edge;
          aw[i] = Math.min(0.32, lit * strength);
        }
      }
      this.applyMaskLayer(ctx, palette.reliefHighlight, true, left, top, true);
      for (let py = 0; py < OV_H; py++) {
        const row = py * OV_W;
        for (let px = 0; px < OV_W; px++) {
          const i = row + px;
          const c = cov[i]!;
          if (c < 0.004) {
            aw[i] = 0;
            continue;
          }
          const l = px > 0 ? cov[i - 1]! : c;
          const r = px < OV_W - 1 ? cov[i + 1]! : c;
          const u = py > 0 ? cov[i - OV_W]! : c;
          const d = py < OV_H - 1 ? cov[i + OV_W]! : c;
          const gx = r - l;
          const gy = d - u;
          const g = gx + gy;
          const mag = Math.sqrt(gx * gx + gy * gy);
          const edge = Math.min(1, mag * 2.6);
          const dark = Math.max(0, -g) * 2.6 * edge;
          aw[i] = Math.min(0.4, dark * strength);
        }
      }
      this.applyMaskLayer(ctx, palette.reliefShadow, true, left, top, true);
    };
    applyEdgeRelief(0, 0.5);
    applyEdgeRelief(1, 0.85);
    applyEdgeRelief(2, 0.95);
    // 土路保持原版柔和路缘，不加边缘浮雕与路径贴花（避免路面显脏、显乱）
    applyEdgeRelief(4, 1.05);
    applyEdgeRelief(5, 0.95);

    // 6c) 统一接触阴影：所有主题墙根与阻挡物（树/石柱/开放残墙）外圈柔和压暗。
    const applyContactAO = (cat: number, peak: number): void => {
      const cov = this.catCov[cat]!;
      const aw = this.alphaWork;
      for (let i = 0; i < aw.length; i++) {
        const c = cov[i]!;
        aw[i] =
          smoothStep(0.04, 0.2, c) * (1 - smoothStep(0.36, 0.6, c)) * peak;
      }
      this.applyMaskLayer(ctx, palette.wallAO, true, left, top, true);
    };
    applyContactAO(6, 0.36);
    applyContactAO(7, 0.26);

    // 7) 木桥（平铺木板贴图 + 外缘深棕侧梁）与 3×3 符文法阵台（整块镶金石台 + 中央法阵大图）
    const plankImg = this.scene.textures
      .get("bridge-plank")
      .getSourceImage() as CanvasImageSource;
    const mandalaImg = this.scene.textures
      .get("rune-mandala")
      .getSourceImage() as CanvasImageSource;
    const bridgeRim: number[] = [];
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const kind = kindAt(tx, ty);
        const gx = (tx - ty) * ISO_K;
        const gy = (tx + ty + 1) * 0.5 * ISO_K;
        const st = structureAt(map, tx, ty);
        if (kind === "floor" && st && st.role !== "sealed") {
          // 开放建筑室内铺一层柔和暗色地板，增强“可进入室内”的可读性
          const cxp = gx - left;
          const cyp = gy - top;
          ctx.beginPath();
          ctx.moveTo(cxp, cyp - 20);
          ctx.lineTo(cxp + 40, cyp);
          ctx.lineTo(cxp, cyp + 20);
          ctx.lineTo(cxp - 40, cyp);
          ctx.closePath();
          ctx.fillStyle = wilds
            ? "rgba(30, 24, 14, 0.17)"
            : "rgba(16, 18, 30, 0.2)";
          ctx.fill();
        }
        if (kind === "bridge") {
          ctx.drawImage(plankImg, gx - left - 40, gy - top - 20, 80, 40);
          const nx = gx - left;
          const ny = (tx + ty) * 0.5 * ISO_K - top;
          if (kindAt(tx, ty - 1) !== "bridge")
            bridgeRim.push(nx, ny, nx + ISO_K, ny + 0.5 * ISO_K);
          if (kindAt(tx + 1, ty) !== "bridge")
            bridgeRim.push(nx + ISO_K, ny + 0.5 * ISO_K, nx, ny + ISO_K);
          if (kindAt(tx, ty + 1) !== "bridge")
            bridgeRim.push(nx, ny + ISO_K, nx - ISO_K, ny + 0.5 * ISO_K);
          if (kindAt(tx - 1, ty) !== "bridge")
            bridgeRim.push(nx, ny, nx - ISO_K, ny + 0.5 * ISO_K);
        } else if (
          kind === "rune" &&
          kindAt(tx - 1, ty) === "rune" &&
          kindAt(tx + 1, ty) === "rune" &&
          kindAt(tx, ty - 1) === "rune" &&
          kindAt(tx, ty + 1) === "rune"
        ) {
          const cxp = gx - left;
          const cyp = gy - top;
          const traceDiamond = (rx: number, ry: number): void => {
            ctx.beginPath();
            ctx.moveTo(cxp, cyp - ry);
            ctx.lineTo(cxp + rx, cyp);
            ctx.lineTo(cxp, cyp + ry);
            ctx.lineTo(cxp - rx, cyp);
            ctx.closePath();
          };
          traceDiamond(124, 62);
          ctx.fillStyle = "rgba(42, 60, 68, 0.94)";
          ctx.fill();
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = "rgba(216, 188, 112, 0.88)";
          ctx.stroke();
          traceDiamond(112, 56);
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = "rgba(216, 188, 112, 0.45)";
          ctx.stroke();
          ctx.drawImage(mandalaImg, cxp - 136, cyp - 68, 272, 136);
        }
      }
    }
    if (bridgeRim.length > 0) {
      ctx.strokeStyle = "rgba(78, 52, 30, 0.92)";
      ctx.lineWidth = 2.8;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = 0; i < bridgeRim.length; i += 4) {
        ctx.moveTo(bridgeRim[i]!, bridgeRim[i + 1]!);
        ctx.lineTo(bridgeRim[i + 2]!, bridgeRim[i + 3]!);
      }
      ctx.stroke();
    }

    // 9) 地面叙事贴花（烘焙进分块，运行时零池位零更新开销）
    const isBlocker = (n: TileKind): boolean =>
      n === "wall" || n === "tree" || n === "pillar";
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const kind = kindAt(tx, ty);
        if (kind === "bridge" || kind === "rune") continue;
        // 8 邻域判定近墙/近阻挡物（含对角，避免转角处贴花断层）
        let nearWall = false;
        let nearWater = false;
        let nearPath = false;
        for (
          let dy = -1;
          dy <= 1 && !(nearWall && nearWater && nearPath);
          dy++
        ) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const n = kindAt(tx + dx, ty + dy);
            if (!nearWall) {
              if (wilds) nearWall = isBlocker(n);
              else nearWall = n === "wall";
            }
            if (!nearWater && n === "water") nearWater = true;
            if (!nearPath && n === "path") nearPath = true;
          }
        }
        const h = seededTileHash(tx, ty, this.mapSeed);
        const pick = groundDecalPick(map.theme, kind, nearWall, h, {
          nearWater,
          nearPath,
        });
        if (!pick) continue;
        const img = this.scene.textures
          .get(pick.key)
          .getSourceImage() as HTMLImageElement;
        const dw = img.width * pick.scale;
        const dh = img.height * pick.scale;
        const spread = nearWall ? 5 : 10;
        const ox = ((h >>> 4) % (spread * 2 + 1)) - spread;
        const oy = ((h >>> 9) % 11) - 5;
        const px = (tx - ty) * ISO_K - left + ox;
        const py = (tx + ty + 1) * 0.5 * ISO_K - top + oy;
        ctx.save();
        ctx.translate(px, py);
        if (((h >>> 16) & 1) === 1) ctx.scale(-1, 1);
        ctx.drawImage(img, -dw / 2, -dh * pick.originY, dw, dh);
        ctx.restore();
      }
    }

    slot.tex.refresh();
  }

  /** 槽位满时回收距请求块最远的已烘焙分块，避免极端视口下静默丢失新块 */
  private evictFarthestV2(fromCx: number, fromCy: number): boolean {
    let bestKey = -1;
    let bestEntry: ActiveChunk | null = null;
    let bestD = -1;
    for (const [key, entry] of this.active) {
      const dx = entry.cx - fromCx;
      const dy = entry.cy - fromCy;
      const d = dx * dx + dy * dy;
      if (d > bestD) {
        bestD = d;
        bestKey = key;
        bestEntry = entry;
      }
    }
    if (!bestEntry || bestKey < 0) return false;
    if (bestEntry.rt) {
      bestEntry.rt.setVisible(false).setActive(false);
      bestEntry.rt.clear();
      this.freeRts.push(bestEntry.rt);
    }
    if (bestEntry.view) bestEntry.view.setVisible(false).setActive(false);
    if (bestEntry.slot >= 0) {
      const slot = this.slots[bestEntry.slot];
      if (slot) slot.used = false;
      this.freeSlots.push(bestEntry.slot);
    }
    this.active.delete(bestKey);
    return true;
  }

  private bakeChunk(cx: number, cy: number): void {
    const map = this.map;
    if (!map) return;
    if (this.art.isV2) {
      let slotIdx = this.acquireV2Slot();
      if (slotIdx < 0) {
        if (this.evictFarthestV2(cx, cy)) slotIdx = this.acquireV2Slot();
        if (slotIdx < 0) return;
      }
      const slot = this.slots[slotIdx]!;
      const left = cx * CHUNK_W;
      const top = cy * CHUNK_H;
      slot.used = true;
      slot.img
        .setPosition(left, top)
        .setVisible(true)
        .setActive(true)
        .setDepth(-1000);
      const key = chunkKey(cx, cy);
      this.active.set(key, {
        key,
        cx,
        cy,
        rt: null,
        view: slot.img,
        slot: slotIdx,
      });
      this.bakeV2Chunk(map, left, top, slot);
      return;
    }
    const x0 = cx * CHUNK_TILES;
    const y0 = cy * CHUNK_TILES;
    const left = (cx - cy - 1) * (CHUNK_W / 2);
    const top = (cx + cy) * (CHUNK_H / 2);
    const rt = this.acquireRt(left, top);
    if (!rt) return;
    const key = chunkKey(cx, cy);
    this.active.set(key, { key, cx, cy, rt, view: null, slot: -1 });
    this.bakeLegacyChunk(map, x0, y0, left, top, rt);
  }

  private bakeLegacyChunk(
    map: GameMap,
    x0: number,
    y0: number,
    left: number,
    top: number,
    rt: Phaser.GameObjects.RenderTexture,
  ): void {
    const wilds = map.theme === "wilds";
    const x1 = x0 + CHUNK_TILES - 1;
    const y1 = y0 + CHUNK_TILES - 1;
    const scratch = this.scratch;
    const inMap = (x: number, y: number): boolean =>
      map.mode === "infinite" || (x >= 0 && y >= 0 && x < map.w && y < map.h);
    const kindAt = (x: number, y: number): TileKind =>
      inMap(x, y) ? tileAt(map, x, y) : "wall";
    const drawTileImg = (texKey: string, tx: number, ty: number): void => {
      const gx = (tx - ty) * ISO_K;
      const gy = (tx + ty + 1) * 0.5 * ISO_K;
      scratch
        .setTexture(texKey)
        .setFlipX(false)
        .setAlpha(1)
        .setPosition(gx - left, gy - top);
      rt.batchDraw(this.batchList);
    };

    rt.beginDraw();
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const kind = tileAt(map, tx, ty);
        const h = seededTileHash(tx, ty, this.mapSeed);
        if (wilds) {
          const variant = h % 3;
          drawTileImg(
            variant === 0 ? "tile-turf" : `tile-turf-v${variant}`,
            tx,
            ty,
          );
        } else {
          const variants = TILE_VARIANTS[kind] ?? 1;
          const variant = variants > 1 ? h % variants : 0;
          drawTileImg(
            variant === 0 ? `tile-${kind}` : `tile-${kind}-v${variant}`,
            tx,
            ty,
          );
        }
      }
    }

    if (wilds) {
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const kind = tileAt(map, tx, ty);
          const h = seededTileHash(tx, ty, this.mapSeed);
          if (kind === "grass") {
            drawTileImg(h % 2 === 0 ? "patch-grass" : "patch-grass-v1", tx, ty);
          } else if (kind === "swamp") {
            drawTileImg(h % 2 === 0 ? "patch-mud" : "patch-mud-v1", tx, ty);
          } else if (kind === "water") {
            drawTileImg(h % 2 === 0 ? "patch-water" : "patch-water-v1", tx, ty);
          } else if (kind === "rune") {
            drawTileImg("tile-rune", tx, ty);
          } else if (kind === "path") {
            drawTileImg("tile-path", tx, ty);
          } else if (kind === "bridge") {
            drawTileImg("tile-bridge", tx, ty);
          } else if (kind === "floor" && h % 100 < 11) {
            drawTileImg(h % 2 === 0 ? "patch-grass" : "patch-grass-v1", tx, ty);
          }
        }
      }
    } else {
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          if (tileAt(map, tx, ty) !== "floor") continue;
          const band = Math.floor(ty / 4);
          if (
            (tx + (band % 2) * 2) % 4 === 0 &&
            kindAt(tx - 1, ty) === "floor"
          ) {
            drawTileImg("fx-seam-tl", tx, ty);
          }
          if (ty % 4 === 0 && kindAt(tx, ty - 1) === "floor") {
            drawTileImg("fx-seam-tr", tx, ty);
          }
          const roll = seededTileHash(tx, ty, this.mapSeed) % 100;
          if (roll < 9) {
            drawTileImg(
              roll % 2 === 0 ? "fx-decal-crack-a" : "fx-decal-crack-b",
              tx,
              ty,
            );
          } else if (roll < 16) {
            drawTileImg(
              roll % 2 === 0 ? "fx-decal-moss-a" : "fx-decal-moss-b",
              tx,
              ty,
            );
          } else if (roll < 20) {
            drawTileImg("fx-decal-puddle", tx, ty);
          } else if (roll < 24) {
            drawTileImg("fx-decal-rubble", tx, ty);
          } else if (roll < 28) {
            drawTileImg("fx-decal-stain", tx, ty);
          }
        }
      }

      // legacy 特殊地形削角
      const blendKinds: ReadonlySet<string> = new Set([
        "lava",
        "ice",
        "swamp",
        "grass",
        "rune",
      ]);
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const kind = tileAt(map, tx, ty);
          if (!blendKinds.has(kind)) continue;
          const up = kindAt(tx, ty - 1);
          const down = kindAt(tx, ty + 1);
          const leftN = kindAt(tx - 1, ty);
          const rightN = kindAt(tx + 1, ty);
          const cutBase = (a: TileKind, b: TileKind): string => {
            const hasFloor = a === "floor" || b === "floor";
            return !hasFloor && (a === "grass" || b === "grass")
              ? "grass"
              : "floor";
          };
          const cut = (corner: string, a: TileKind, b: TileKind): void => {
            if (a === kind || b === kind) return;
            drawTileImg(`fx-cut-${cutBase(a, b)}-${corner}`, tx, ty);
          };
          cut("top", leftN, up);
          cut("right", up, rightN);
          cut("bottom", rightN, down);
          cut("left", down, leftN);
          const hsh = seededTileHash(tx, ty, this.mapSeed);
          const notch = (dir: string, n: TileKind): void => {
            if (n === kind || blocksProjectile(n)) return;
            if (((hsh >>> 8) & 1) !== 0) return;
            drawTileImg(
              `fx-cut-${n === "grass" ? "grass" : "floor"}-notch-${dir}`,
              tx,
              ty,
            );
          };
          notch("tl", leftN);
          notch("tr", up);
          notch("bl", down);
          notch("br", rightN);
        }
      }
    }

    // 阻挡邻格 AO（深水不投射 AO，但可接收墙体/树木 AO）
    const aoDirs: ReadonlyArray<readonly [number, number, string]> = [
      [-1, 0, "tl"],
      [0, -1, "tr"],
      [1, 0, "br"],
      [0, 1, "bl"],
    ];
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (blocksProjectile(tileAt(map, tx, ty))) continue;
        for (const [dx, dy, dir] of aoDirs) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (!inMap(nx, ny)) continue;
          if (!blocksProjectile(tileAt(map, nx, ny))) continue;
          drawTileImg(`fx-ao-${dir}`, tx, ty);
        }
      }
    }

    rt.endDraw();
  }
}
