/**
 * 环境装饰与光影池（场景层，v2 模式启用）：
 * - 石柱/荒野立石旁的火盆立牌与地面暖光池（呼吸闪烁）
 * - 墙块与石柱脚下的方向性软投影（NORMAL 柔和黑影，独立于地面分块烘焙，支持无限地图流式刷新）
 * 全部固定槽位懒创建复用，每帧循环不新建对象、不建 tween。
 */
import Phaser from "phaser";
import { depthOf, ISO_K } from "../core/iso";
import { isBlockedKind, tileAt, type GameMap } from "../core/terrain";
import {
  collectTorchSpotsNear,
  torchFlicker,
  type ArtStyleSpec,
  type TorchSpot,
} from "../core/artStyle";

interface BrazierSlot {
  active: boolean;
  sprite: Phaser.GameObjects.Image | null;
  poolGlow: Phaser.GameObjects.Image | null;
  airGlow: Phaser.GameObjects.Image | null;
  x: number;
  y: number;
  phase: number;
  baseAirScale: number;
}

interface GroundSpriteSlot {
  active: boolean;
  sprite: Phaser.GameObjects.Image | null;
}

const TORCH_ORIGIN_Y = 184 / 192;

export class WorldDressingPool {
  private readonly braziers: BrazierSlot[] = [];
  private readonly castShadows: GroundSpriteSlot[] = [];
  private readonly spotsBuf: TorchSpot[] = [];
  private readonly enabled: boolean;
  private map: GameMap | null = null;
  private lastScanTx = -999999;
  private lastScanTy = -999999;
  private lightTimer = 0;
  private readonly originScreenX: number;
  private readonly originScreenY: number;

  constructor(
    private readonly scene: Phaser.Scene,
    project: (x: number, y: number) => { x: number; y: number },
    private readonly art: ArtStyleSpec,
  ) {
    this.enabled = art.isV2;
    const p0 = project(0, 0);
    this.originScreenX = p0.x;
    this.originScreenY = p0.y;
    const maxBraziers = art.fxLow ? 14 : 26;
    const maxShadows = art.fxLow ? 90 : 210;
    for (let i = 0; i < maxBraziers; i++) {
      this.braziers.push({
        active: false,
        sprite: null,
        poolGlow: null,
        airGlow: null,
        x: 0,
        y: 0,
        phase: 0,
        baseAirScale: 0.26,
      });
      this.spotsBuf.push({ x: 0, y: 0, phase: 0 });
    }
    for (let i = 0; i < maxShadows; i++) {
      this.castShadows.push({ active: false, sprite: null });
    }
  }

  setMap(map: GameMap): void {
    this.map = map;
    this.clear();
    this.lastScanTx = -999999;
    this.lastScanTy = -999999;
  }

  private sx(wx: number, wy: number): number {
    return this.originScreenX + (wx - wy) * ISO_K;
  }

  private sy(wx: number, wy: number): number {
    return this.originScreenY + (wx + wy) * 0.5 * ISO_K;
  }

  refresh(px: number, py: number, force = false): void {
    if (!this.enabled) return;
    const map = this.map;
    if (!map) return;
    const tx = Math.floor(px);
    const ty = Math.floor(py);
    if (!force && tx === this.lastScanTx && ty === this.lastScanTy) return;
    this.lastScanTx = tx;
    this.lastScanTy = ty;

    // 1) 火盆立牌槽位
    const count = collectTorchSpotsNear(
      map,
      px,
      py,
      22,
      this.braziers.length,
      this.spotsBuf,
    );
    for (let i = 0; i < this.braziers.length; i++) {
      const b = this.braziers[i] as BrazierSlot;
      if (i >= count) {
        b.active = false;
        b.sprite?.setVisible(false).setActive(false);
        b.poolGlow?.setVisible(false).setActive(false);
        b.airGlow?.setVisible(false).setActive(false);
        continue;
      }
      const spot = this.spotsBuf[i] as TorchSpot;
      b.active = true;
      b.x = spot.x;
      b.y = spot.y;
      b.phase = spot.phase;
      const sx = this.sx(spot.x, spot.y);
      const sy = this.sy(spot.x, spot.y);
      const depth = depthOf(spot.x, spot.y);
      b.baseAirScale = 0.26;

      if (!b.sprite) b.sprite = this.scene.add.image(0, 0, "prop-torch");
      b.sprite
        .setOrigin(0.5, TORCH_ORIGIN_Y)
        .setScale(this.art.propScale)
        .setPosition(sx, sy)
        .setDepth(depth)
        .setAlpha(1)
        .setVisible(true)
        .setActive(true);

      if (!b.poolGlow) {
        b.poolGlow = this.scene.add
          .image(0, 0, "fx-v2-orb")
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xff8c32);
      }
      b.poolGlow
        .setPosition(sx, sy - 0.04 * ISO_K)
        .setOrigin(0.5, 0.5)
        .setDepth(-485)
        .setScale(0.62, 0.36)
        .setAlpha(0.18)
        .setVisible(true)
        .setActive(true);

      if (!b.airGlow) {
        b.airGlow = this.scene.add
          .image(0, 0, "fx-v2-orb")
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xffb85c);
      }
      b.airGlow
        .setPosition(sx, sy - 0.55 * ISO_K)
        .setOrigin(0.5, 0.5)
        .setDepth(depth + 0.65)
        .setScale(b.baseAirScale, b.baseAirScale)
        .setAlpha(0.32)
        .setVisible(true)
        .setActive(true);
    }

    // 2) 墙块与石柱地面软投影（环扫靠近玩家的阻挡格，投到未阻挡的地面位置）
    let used = 0;
    const maxS = this.castShadows.length;
    const radius = 22;
    for (let ring = 0; ring <= radius && used < maxS; ring++) {
      for (let dy = -ring; dy <= ring && used < maxS; dy++) {
        for (let dx = -ring; dx <= ring && used < maxS; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          if (dx * dx + dy * dy > radius * radius) continue;
          const gx = tx + dx;
          const gy = ty + dy;
          const kind = tileAt(map, gx, gy);
          if (kind !== "wall" && kind !== "pillar") continue;
          // 投影落脚世界点（朝屏幕下方偏移一点），若落在相邻阻挡格内则跳过避免压暗墙面
          const wx = gx + 0.62;
          const wy = gy + 0.62;
          if (isBlockedKind(tileAt(map, Math.floor(wx), Math.floor(wy)))) {
            continue;
          }
          const slot = this.castShadows[used] as GroundSpriteSlot;
          used++;
          slot.active = true;
          if (!slot.sprite) {
            slot.sprite = this.scene.add
              .image(0, 0, "fx-cast-shadow")
              .setBlendMode(Phaser.BlendModes.NORMAL);
          }
          slot.sprite
            .setPosition(
              this.sx(gx + 0.5, gy + 0.5),
              this.sy(gx + 0.5, gy + 0.5) + 14,
            )
            .setOrigin(0.5, 0.5)
            .setDepth(-490)
            .setScale(0.95, 0.62)
            .setAlpha(0.42)
            .setVisible(true)
            .setActive(true);
        }
      }
    }
    for (let i = used; i < this.castShadows.length; i++) {
      const s = this.castShadows[i] as GroundSpriteSlot;
      if (s.active) {
        s.active = false;
        s.sprite?.setVisible(false).setActive(false);
      }
    }
  }

  /** 火光呼吸闪烁（每 0.05 秒节流更新 alpha 与极轻微尺度，不移动静态位置） */
  update(dt: number, elapsedSec: number): void {
    if (!this.enabled) return;
    this.lightTimer -= dt;
    if (this.lightTimer > 0) return;
    this.lightTimer = 0.05;
    for (const b of this.braziers) {
      if (!b.active) continue;
      const f = torchFlicker(elapsedSec, b.phase);
      b.poolGlow?.setAlpha(0.18 * f);
      if (b.airGlow) {
        b.airGlow.setAlpha(0.32 * f);
        const s = b.baseAirScale * (0.94 + (f - 1) * 0.8);
        b.airGlow.setScale(s, s);
      }
    }
  }

  clear(): void {
    for (const b of this.braziers) {
      b.active = false;
      b.sprite?.setVisible(false).setActive(false);
      b.poolGlow?.setVisible(false).setActive(false);
      b.airGlow?.setVisible(false).setActive(false);
    }
    for (const s of this.castShadows) {
      s.active = false;
      s.sprite?.setVisible(false).setActive(false);
    }
  }

  destroy(): void {
    for (const b of this.braziers) {
      b.sprite?.destroy();
      b.poolGlow?.destroy();
      b.airGlow?.destroy();
      b.sprite = b.poolGlow = b.airGlow = null;
    }
    for (const s of this.castShadows) {
      s.sprite?.destroy();
      s.sprite = null;
    }
  }
}
