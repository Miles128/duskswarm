/**
 * 序列帧爆炸 / 刀光 / 旋风 / 焦痕与角色地面接触阴影（全部预分配槽位复用）。
 * 仅在 v2 美术模式下启用；每帧循环不新建对象、不建 tween。
 */
import Phaser from "phaser";
import { ISO_K, depthOf } from "../core/iso";
import { acquireRecyclableSlot, type PoolSlot } from "../core/pool";
import {
  corpseAlphaAt,
  corpseFrameAt,
  deathTextureKey,
  explosionVisualMode,
  flipbookFrameAt,
  type ArtStyleSpec,
} from "../core/artStyle";

interface CorpseSlot {
  active: boolean;
  sprite: Phaser.GameObjects.Image | null;
  t: number;
}

const CORPSE_FALL_DUR = 0.55;
const CORPSE_HOLD_DUR = 1.5;
const CORPSE_FADE_DUR = 0.85;
const CORPSE_TOTAL_DUR = CORPSE_HOLD_DUR + CORPSE_FADE_DUR;

interface SpriteFxSlot extends PoolSlot {
  sprite: Phaser.GameObjects.Image | null;
  kind: "explosion" | "slash" | "twirl" | "scorch";
  t: number;
  dur: number;
  baseScaleX: number;
  baseScaleY: number;
  startRot: number;
  spinRad: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

const FRAMES_PER_SHEET = 12;
const DEG_TO_RAD = Math.PI / 180;

export class SpriteFxPools {
  private readonly slots: SpriteFxSlot[] = [];
  private readonly enabled: boolean;
  private shadows: Phaser.GameObjects.Graphics | null = null;
  private readonly corpseSlots: CorpseSlot[] = [];
  private readonly art: ArtStyleSpec;
  private readonly originScreenX: number;
  private readonly originScreenY: number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly project: (x: number, y: number, z?: number) => ScreenPoint,
    art: ArtStyleSpec,
  ) {
    this.enabled = art.isV2;
    this.art = art;
    const p0 = this.project(0, 0, 0);
    this.originScreenX = p0.x;
    this.originScreenY = p0.y;
    const maxTotal = art.fxLow ? 30 : 48;
    for (let i = 0; i < maxTotal; i++) {
      this.slots.push({
        active: false,
        sprite: null,
        kind: "explosion",
        t: 0,
        dur: 0.4,
        baseScaleX: 1,
        baseScaleY: 1,
        startRot: 0,
        spinRad: 0,
      });
    }
    if (art.isV2) {
      this.shadows = scene.add.graphics().setDepth(-470);
      const maxCorpses = art.fxLow ? 22 : 42;
      for (let i = 0; i < maxCorpses; i++) {
        this.corpseSlots.push({ active: false, sprite: null, t: 0 });
      }
    }
  }

  private acquire(): SpriteFxSlot | null {
    const acq = acquireRecyclableSlot(
      this.slots,
      (s) => s.dur - Math.max(0, s.t),
    );
    return acq ? acq.slot : null;
  }

  private ensureSprite(
    slot: SpriteFxSlot,
    key: string,
  ): Phaser.GameObjects.Image {
    if (!slot.sprite) {
      slot.sprite = this.scene.add.image(0, 0, key);
    }
    slot.sprite.setTexture(key).setFrame(0);
    return slot.sprite;
  }

  /** 体积爆炸序列 + 地面焦痕残留（冷色/冰系自动切换为染色加色爆闪） */
  spawnExplosion(
    wx: number,
    wy: number,
    radiusTiles: number,
    color: number,
    slowPct = 0,
  ): void {
    if (!this.enabled) return;
    const mode = explosionVisualMode(color, slowPct);
    const slot = this.acquire();
    if (slot) {
      slot.kind = "explosion";
      slot.active = true;
      slot.t = 0;
      slot.dur = 0.44;
      const targetPx = radiusTiles * 2 * ISO_K * (mode.additive ? 1.35 : 1.2);
      slot.baseScaleX = targetPx / 192;
      slot.baseScaleY = slot.baseScaleX * 0.9;
      slot.startRot = 0;
      slot.spinRad = 0;
      const spr = this.ensureSprite(slot, mode.texture);
      const sx = this.originScreenX + (wx - wy) * ISO_K;
      const sy = this.originScreenY + (wx + wy) * 0.5 * ISO_K - 0.22 * ISO_K;
      spr
        .setPosition(sx, sy)
        .setOrigin(0.5, 0.5)
        .setDepth(depthOf(wx, wy) + 0.55)
        .setBlendMode(
          mode.additive ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL,
        )
        .setTint(mode.tint)
        .setAlpha(1)
        .setScale(slot.baseScaleX, slot.baseScaleY)
        .setRotation(0)
        .setFrame(0)
        .setVisible(true)
        .setActive(true);
    }

    // 元素化地面残留：暖色留烧焦、冰霜留冰裂、暗影留紫痕、圣光留柔光余晖（不再统一留黑焦痕）
    const scorch = this.acquire();
    if (scorch) {
      scorch.kind = "scorch";
      scorch.active = true;
      scorch.t = -0.16;
      scorch.dur = mode.decalDuration;
      const scorchPx = radiusTiles * 2 * ISO_K * 0.95;
      scorch.baseScaleX = scorchPx / 128;
      scorch.baseScaleY = scorch.baseScaleX * 0.5;
      scorch.startRot = Math.abs(wx * 17 + wy * 31) % 6.28;
      scorch.spinRad = 0;
      const spr = this.ensureSprite(scorch, mode.decalKey);
      const sx = this.originScreenX + (wx - wy) * ISO_K;
      const sy = this.originScreenY + (wx + wy) * 0.5 * ISO_K - 0.03 * ISO_K;
      spr
        .setPosition(sx, sy)
        .setOrigin(0.5, 0.5)
        .setDepth(-480)
        .setBlendMode(
          mode.decalAdditive ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL,
        )
        .setTint(mode.decalTint)
        .setAlpha(0)
        .setScale(scorch.baseScaleX, scorch.baseScaleY)
        .setRotation(scorch.startRot)
        .setFrame(0)
        .setVisible(true)
        .setActive(true);
    }
  }

  /** 近战扇形刀光弧线 */
  spawnSlash(
    wx: number,
    wy: number,
    dirScreenDeg: number,
    color: number,
    spanTiles: number,
    opts?: { key?: string; duration?: number; spinDeg?: number },
  ): void {
    if (!this.enabled) return;
    const slot = this.acquire();
    if (!slot) return;
    slot.kind = "slash";
    slot.active = true;
    slot.t = 0;
    slot.dur = opts?.duration ?? 0.17;
    const px = spanTiles * 2 * ISO_K * 1.15;
    slot.baseScaleX = px / 256;
    slot.baseScaleY = slot.baseScaleX * 0.78;
    const spinDeg = opts?.spinDeg ?? 52;
    slot.startRot = (dirScreenDeg - 90 - spinDeg * 0.46) * DEG_TO_RAD;
    slot.spinRad = spinDeg * DEG_TO_RAD;
    const spr = this.ensureSprite(slot, opts?.key ?? "fx-vfx-slash");
    const sx = this.originScreenX + (wx - wy) * ISO_K;
    const sy = this.originScreenY + (wx + wy) * 0.5 * ISO_K - 0.32 * ISO_K;
    spr
      .setPosition(sx, sy)
      .setOrigin(0.5, 0.5)
      .setDepth(depthOf(wx, wy) + 0.6)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(color)
      .setAlpha(0.95)
      .setScale(slot.baseScaleX, slot.baseScaleY)
      .setRotation(slot.startRot)
      .setFrame(0)
      .setVisible(true)
      .setActive(true);
  }

  /** 旋风斩 / 环形斩击法阵 */
  spawnTwirl(wx: number, wy: number, radiusTiles: number, color: number): void {
    if (!this.enabled) return;
    const slot = this.acquire();
    if (!slot) return;
    slot.kind = "twirl";
    slot.active = true;
    slot.t = 0;
    slot.dur = 0.36;
    const px = radiusTiles * 2 * ISO_K * 1.35;
    slot.baseScaleX = px / 256;
    slot.baseScaleY = slot.baseScaleX * 0.52;
    slot.startRot = 0;
    slot.spinRad = Math.PI * 2.2;
    const spr = this.ensureSprite(slot, "fx-vfx-twirl");
    const sx = this.originScreenX + (wx - wy) * ISO_K;
    const sy = this.originScreenY + (wx + wy) * 0.5 * ISO_K - 0.12 * ISO_K;
    spr
      .setPosition(sx, sy)
      .setOrigin(0.5, 0.5)
      .setDepth(depthOf(wx, wy) + 0.3)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(color)
      .setAlpha(0.85)
      .setScale(slot.baseScaleX, slot.baseScaleY)
      .setRotation(0)
      .setFrame(0)
      .setVisible(true)
      .setActive(true);
  }

  /** 敌人死亡倒地：播放 8 帧倒地序列后短暂停留并淡出（固定槽位复用，不挤占爆炸/刀光池） */
  spawnCorpse(
    baseKey: string,
    wx: number,
    wy: number,
    flipX: boolean,
    displayScale: number,
  ): void {
    if (!this.enabled || this.corpseSlots.length === 0) return;
    let target: CorpseSlot | null = null;
    let minRemain = Number.POSITIVE_INFINITY;
    for (const c of this.corpseSlots) {
      if (!c.active) {
        target = c;
        break;
      }
      const remain = CORPSE_TOTAL_DUR - c.t;
      if (remain < minRemain) {
        minRemain = remain;
        target = c;
      }
    }
    if (!target) return;
    target.active = true;
    target.t = 0;
    const key = deathTextureKey(baseKey, this.art);
    if (!target.sprite) {
      target.sprite = this.scene.add.image(0, 0, key);
    }
    const spr = target.sprite;
    if (spr.texture.key !== key) spr.setTexture(key);
    const sx = this.originScreenX + (wx - wy) * ISO_K;
    const sy = this.originScreenY + (wx + wy) * 0.5 * ISO_K;
    spr
      .setPosition(sx, sy)
      .setOrigin(0.5, this.art.unitOriginY)
      .setFlipX(flipX)
      .setScale(displayScale)
      .clearTint()
      .setRotation(0)
      .setBlendMode(Phaser.BlendModes.NORMAL)
      .setAlpha(1)
      .setFrame(0)
      .setDepth(depthOf(wx, wy) - 0.15)
      .setVisible(true)
      .setActive(true);
  }

  private updateCorpses(dt: number): void {
    for (const c of this.corpseSlots) {
      if (!c.active) continue;
      c.t += dt;
      const spr = c.sprite;
      if (!spr || c.t >= CORPSE_TOTAL_DUR) {
        c.active = false;
        if (spr) spr.setVisible(false).setActive(false);
        continue;
      }
      spr
        .setFrame(corpseFrameAt(c.t, CORPSE_FALL_DUR))
        .setAlpha(corpseAlphaAt(c.t, CORPSE_HOLD_DUR, CORPSE_FADE_DUR));
    }
  }

  /** 推进所有活跃槽位（纯数值更新） */
  update(dt: number): void {
    this.updateCorpses(dt);
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.t += dt;
      const spr = slot.sprite;
      if (!spr) {
        slot.active = false;
        continue;
      }
      if (slot.kind === "explosion") {
        const frame = flipbookFrameAt(slot.t, slot.dur, FRAMES_PER_SHEET);
        if (frame === null) {
          slot.active = false;
          spr.setVisible(false).setActive(false);
          continue;
        }
        const p = Math.min(1, Math.max(0, slot.t / slot.dur));
        const grow = 0.88 + 0.24 * p;
        spr
          .setFrame(frame)
          .setScale(slot.baseScaleX * grow, slot.baseScaleY * grow)
          .setAlpha(p > 0.82 ? (1 - p) / 0.18 : 1);
      } else if (slot.kind === "slash") {
        const p = slot.t / slot.dur;
        if (p >= 1) {
          slot.active = false;
          spr.setVisible(false).setActive(false);
          continue;
        }
        const grow = 0.86 + 0.26 * p;
        spr
          .setRotation(slot.startRot + slot.spinRad * p)
          .setScale(slot.baseScaleX * grow, slot.baseScaleY * grow)
          .setAlpha((1 - p) * 0.95);
      } else if (slot.kind === "twirl") {
        const p = slot.t / slot.dur;
        if (p >= 1) {
          slot.active = false;
          spr.setVisible(false).setActive(false);
          continue;
        }
        spr
          .setRotation(slot.startRot + slot.spinRad * p)
          .setScale(
            slot.baseScaleX * (0.85 + 0.25 * p),
            slot.baseScaleY * (0.85 + 0.25 * p),
          )
          .setAlpha(0.85 * (1 - p));
      } else {
        if (slot.t >= slot.dur) {
          slot.active = false;
          spr.setVisible(false).setActive(false);
          continue;
        }
        const fadeIn = slot.t < 0 ? 0 : Math.min(1, slot.t / 0.25);
        const fadeOut = Math.max(0, 1 - Math.max(0, slot.t) / slot.dur);
        spr.setAlpha(0.52 * fadeIn * fadeOut);
      }
    }
  }

  /** 地面接触阴影（玩家与敌人统一画在地面层的一个 Graphics，无临时对象分配） */
  drawGroundShadows(
    playerX: number,
    playerY: number,
    playerRadius: number,
    playerVisible: boolean,
    enemies: ReadonlyArray<{
      active: boolean;
      x: number;
      y: number;
      radius: number;
    }>,
  ): void {
    const g = this.shadows;
    if (!g) return;
    g.clear();
    g.fillStyle(0x05070d, 0.4);
    if (playerVisible) {
      const px = this.originScreenX + (playerX - playerY) * ISO_K;
      const py =
        this.originScreenY + (playerX + playerY) * 0.5 * ISO_K - 0.02 * ISO_K;
      const prx = playerRadius * ISO_K * 2.1;
      g.fillEllipse(px, py, prx, prx * 0.45);
    }
    for (const e of enemies) {
      if (!e.active) continue;
      const sx = this.originScreenX + (e.x - e.y) * ISO_K;
      const sy = this.originScreenY + (e.x + e.y) * 0.5 * ISO_K - 0.02 * ISO_K;
      const rx = e.radius * ISO_K * 2.0;
      g.fillEllipse(sx, sy, rx, rx * 0.45);
    }
  }

  clear(): void {
    for (const slot of this.slots) {
      slot.active = false;
      if (slot.sprite) slot.sprite.setVisible(false).setActive(false);
    }
    for (const c of this.corpseSlots) {
      c.active = false;
      c.t = 0;
      if (c.sprite) c.sprite.setVisible(false).setActive(false);
    }
    if (this.shadows) this.shadows.clear();
  }

  destroy(): void {
    this.clear();
    for (const slot of this.slots) {
      if (slot.sprite) slot.sprite.destroy();
      slot.sprite = null;
    }
    for (const c of this.corpseSlots) {
      if (c.sprite) c.sprite.destroy();
      c.sprite = null;
      c.active = false;
    }
    if (this.shadows) {
      this.shadows.destroy();
      this.shadows = null;
    }
  }
}
