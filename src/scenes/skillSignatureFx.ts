/**
 * 技能专属视觉签名池：地面法印、一次性贴图动作、光束/闪电/地缝，以及带预警法印的天降轰炸池。
 * 所有槽位固定预分配、Image 懒创建复用、共享 Graphics 重绘；不新建 tween 或粒子发射器。
 */
import Phaser from "phaser";
import { ISO_K, depthOf } from "../core/iso";
import { acquireRecyclableSlot, type PoolSlot } from "../core/pool";
import { groundTextureScale } from "../core/skillPatterns";
import {
  callBodyTextureKey,
  skillSigilTextureKey,
  type SkillCallBody,
  type SkillSigilKind,
} from "../core/skillVisuals";
import type { ArtStyleSpec } from "../core/artStyle";
import type { ParticleFx } from "./particles";

export type ProjectFn = (
  x: number,
  y: number,
  z?: number,
) => { x: number; y: number };

export type BeamRenderStyle =
  "fissure" | "arcane" | "shadow" | "holy" | "lightning" | "slash" | "flame";

const FALL_OFFSETS: Readonly<Record<SkillCallBody, readonly [number, number]>> =
  {
    meteor: [135, -300],
    arrow: [-85, -270],
    hammer: [-45, -320],
    greatsword: [0, -360],
    net: [0, -240],
    "light-pillar": [0, -320],
  };

interface SigilSlot extends PoolSlot {
  sprite: Phaser.GameObjects.Image | null;
  x: number;
  y: number;
  followPlayer: boolean;
  t: number;
  dur: number;
  radius: number;
  color: number;
  alpha: number;
  blendAdd: boolean;
}

interface EffectImageSlot extends PoolSlot {
  sprite: Phaser.GameObjects.Image | null;
  t: number;
  dur: number;
  sx: number;
  sy: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  scaleX: number;
  scaleY: number;
  endMul: number;
  alpha: number;
  fadeIn: number;
}

interface BeamSlot extends PoolSlot {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  widthPx: number;
  color: number;
  t: number;
  dur: number;
  style: BeamRenderStyle;
  seed: number;
}

export interface SkillStrikeSlot extends PoolSlot {
  skillId: string;
  motif: string;
  role: "burst" | "aoe";
  callBody: SkillCallBody;
  impact: string;
  x: number;
  y: number;
  radius: number;
  damage: number;
  critBonus: number;
  slowPct: number;
  slowDur: number;
  dotDps: number;
  dotDur: number;
  splashMul: number;
  primaryId: number;
  color: number;
  sigilTexture: string;
  t: number;
  fallDelay: number;
  fallDuration: number;
  lingerDur: number;
  impacted: boolean;
  trailAccum: number;
  seed: number;
  marker: Phaser.GameObjects.Image | null;
  body: Phaser.GameObjects.Image | null;
  groundSx: number;
  groundSy: number;
  bodyBaseScale: number;
}

export interface StrikeSpawnInput {
  skillId: string;
  motif: string;
  role: "burst" | "aoe";
  callBody: SkillCallBody;
  impact: string;
  x: number;
  y: number;
  radius: number;
  damage: number;
  critBonus: number;
  slowPct: number;
  slowDur: number;
  dotDps: number;
  dotDur: number;
  splashMul: number;
  primaryId: number;
  color: number;
  sigil: SkillSigilKind;
  /** 自施放起的绝对落地时间（含排波错峰） */
  fallDelay: number;
  /** 物体在空中可见下落的时长（≤ fallDelay） */
  fallDuration: number;
  seed: number;
}

export interface EffectImageOptions {
  frame?: number;
  tint?: number;
  clearTint?: boolean;
  blendAdd?: boolean;
  scaleX: number;
  scaleY: number;
  dur: number;
  rotation?: number;
  spinRad?: number;
  vx?: number;
  vy?: number;
  alpha?: number;
  originX?: number;
  originY?: number;
  depthBias?: number;
  groundLayer?: boolean;
  fadeIn?: number;
  endMul?: number;
}

export class SkillSignatureFx {
  private readonly sigils: SigilSlot[] = [];
  private readonly images: EffectImageSlot[] = [];
  private readonly beams: BeamSlot[] = [];
  private readonly strikes: SkillStrikeSlot[] = [];
  private readonly beamGraphics: Phaser.GameObjects.Graphics;
  private readonly groundGraphics: Phaser.GameObjects.Graphics;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly project: ProjectFn,
    art: ArtStyleSpec,
    private readonly pf: ParticleFx,
    private readonly onStrikeImpact: (slot: SkillStrikeSlot) => void,
  ) {
    const sigilCount = art.fxLow ? 36 : 64;
    for (let i = 0; i < sigilCount; i++) {
      this.sigils.push({
        active: false,
        sprite: null,
        x: 0,
        y: 0,
        followPlayer: false,
        t: 0,
        dur: 0.5,
        radius: 2,
        color: 0xffffff,
        alpha: 0.8,
        blendAdd: true,
      });
    }
    const imageCount = art.fxLow ? 56 : 112;
    for (let i = 0; i < imageCount; i++) {
      this.images.push({
        active: false,
        sprite: null,
        t: 0,
        dur: 0.5,
        sx: 0,
        sy: 0,
        vx: 0,
        vy: 0,
        rot: 0,
        spin: 0,
        scaleX: 1,
        scaleY: 1,
        endMul: 1,
        alpha: 1,
        fadeIn: 0,
      });
    }
    for (let i = 0; i < 32; i++) {
      this.beams.push({
        active: false,
        x1: 0,
        y1: 0,
        z1: 0,
        x2: 0,
        y2: 0,
        z2: 0,
        widthPx: 16,
        color: 0xffffff,
        t: 0,
        dur: 0.3,
        style: "arcane",
        seed: i * 17.31,
      });
    }
    const strikeCount = art.fxLow ? 40 : 72;
    for (let i = 0; i < strikeCount; i++) {
      this.strikes.push({
        active: false,
        skillId: "",
        motif: "",
        role: "aoe",
        callBody: "meteor",
        impact: "meteor",
        x: 0,
        y: 0,
        radius: 1,
        damage: 0,
        critBonus: 0,
        slowPct: 0,
        slowDur: 0,
        dotDps: 0,
        dotDur: 0,
        splashMul: 1,
        primaryId: 0,
        color: 0xffffff,
        sigilTexture: "fx-sig-rune",
        t: 0,
        fallDelay: 0.5,
        fallDuration: 0.4,
        lingerDur: 0.8,
        impacted: false,
        trailAccum: 0,
        seed: i * 3.7,
        marker: null,
        body: null,
        groundSx: 0,
        groundSy: 0,
        bodyBaseScale: 1,
      });
    }
    this.groundGraphics = scene.add.graphics().setDepth(-385);
    this.beamGraphics = scene.add.graphics().setDepth(2450);
  }

  spawnSigil(
    x: number,
    y: number,
    radiusTiles: number,
    sigil: SkillSigilKind,
    color: number,
    dur: number,
    opts?: {
      alpha?: number;
      followPlayer?: boolean;
      blendAdd?: boolean;
      startMul?: number;
    },
  ): void {
    const acq = acquireRecyclableSlot(this.sigils, (s) => s.dur - s.t);
    if (!acq) return;
    const slot = acq.slot;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.followPlayer = opts?.followPlayer ?? false;
    slot.t = 0;
    slot.dur = Math.max(0.05, dur);
    slot.radius = radiusTiles;
    slot.color = color;
    slot.alpha = opts?.alpha ?? 0.85;
    slot.blendAdd = opts?.blendAdd ?? true;
    const key = skillSigilTextureKey(sigil);
    if (!slot.sprite) slot.sprite = this.scene.add.image(0, 0, key);
    const spr = slot.sprite;
    const startMul = opts?.startMul ?? 0.75;
    const rs = groundTextureScale(radiusTiles * startMul, 256);
    const p = this.project(x, y, 0.04);
    spr
      .setTexture(key)
      .setPosition(p.x, p.y)
      .setOrigin(0.5, 0.5)
      .setDepth(depthOf(x, y) - 0.2)
      .setBlendMode(
        slot.blendAdd ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL,
      )
      .setTint(color)
      .setAlpha(slot.alpha)
      .setScale(rs.x, rs.y)
      .setRotation(0)
      .setVisible(true)
      .setActive(true);
  }

  spawnEffectImage(
    textureKey: string,
    x: number,
    y: number,
    z: number,
    opts: EffectImageOptions,
  ): void {
    const acq = acquireRecyclableSlot(this.images, (s) => s.dur - s.t);
    if (!acq) return;
    const slot = acq.slot;
    const p = this.project(x, y, z);
    slot.active = true;
    slot.t = 0;
    slot.dur = Math.max(0.05, opts.dur);
    slot.sx = p.x;
    slot.sy = p.y;
    slot.vx = opts.vx ?? 0;
    slot.vy = opts.vy ?? 0;
    slot.rot = opts.rotation ?? 0;
    slot.spin = opts.spinRad ?? 0;
    slot.scaleX = opts.scaleX;
    slot.scaleY = opts.scaleY;
    slot.endMul = opts.endMul ?? 1;
    slot.alpha = opts.alpha ?? 1;
    slot.fadeIn = opts.fadeIn ?? 0.08;
    if (!slot.sprite) slot.sprite = this.scene.add.image(0, 0, textureKey);
    const spr = slot.sprite;
    spr.setTexture(textureKey);
    if (opts.frame !== undefined) spr.setFrame(opts.frame);
    spr
      .setPosition(slot.sx, slot.sy)
      .setOrigin(opts.originX ?? 0.5, opts.originY ?? 0.5)
      .setDepth(
        opts.groundLayer ? -360 : depthOf(x, y) + (opts.depthBias ?? 0.6),
      )
      .setBlendMode(
        opts.blendAdd ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL,
      )
      .setAlpha(slot.alpha)
      .setScale(slot.scaleX, slot.scaleY)
      .setRotation(slot.rot)
      .setVisible(true)
      .setActive(true);
    if (opts.clearTint) spr.clearTint();
    else if (opts.tint !== undefined) spr.setTint(opts.tint);
  }

  spawnBeam(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    halfWidthWorld: number,
    color: number,
    dur: number,
    style: BeamRenderStyle,
  ): void {
    const acq = acquireRecyclableSlot(this.beams, (s) => s.dur - s.t);
    if (!acq) return;
    const s = acq.slot;
    s.active = true;
    s.x1 = x1;
    s.y1 = y1;
    s.z1 = z1;
    s.x2 = x2;
    s.y2 = y2;
    s.z2 = z2;
    s.widthPx = Math.max(5, halfWidthWorld * ISO_K * 1.5);
    s.color = color;
    s.t = 0;
    s.dur = Math.max(0.08, dur);
    s.style = style;
    s.seed += 1.37;
  }

  spawnVerticalPillar(
    x: number,
    y: number,
    radiusTiles: number,
    heightTiles: number,
    color: number,
    dur: number,
    style: BeamRenderStyle = "holy",
  ): void {
    this.spawnBeam(x, y, heightTiles, x, y, 0, radiusTiles, color, dur, style);
  }

  spawnStrike(opts: StrikeSpawnInput): void {
    const acq = acquireRecyclableSlot(this.strikes, (s) =>
      s.impacted
        ? Math.max(0, s.fallDelay + s.lingerDur - s.t)
        : 100 + Math.max(0, s.fallDelay - s.t),
    );
    if (!acq) return;
    const s = acq.slot;
    s.active = true;
    s.skillId = opts.skillId;
    s.motif = opts.motif;
    s.role = opts.role;
    s.callBody = opts.callBody;
    s.impact = opts.impact;
    s.x = opts.x;
    s.y = opts.y;
    s.radius = opts.radius;
    s.damage = opts.damage;
    s.critBonus = opts.critBonus;
    s.slowPct = opts.slowPct;
    s.slowDur = opts.slowDur;
    s.dotDps = opts.dotDps;
    s.dotDur = opts.dotDur;
    s.splashMul = opts.splashMul;
    s.primaryId = opts.primaryId;
    s.color = opts.color;
    s.sigilTexture = skillSigilTextureKey(opts.sigil);
    s.t = 0;
    s.fallDelay = Math.max(0.05, opts.fallDelay);
    s.fallDuration = Math.max(0.05, Math.min(s.fallDelay, opts.fallDuration));
    s.impacted = false;
    s.trailAccum = 0;
    s.seed = opts.seed;
    s.lingerDur =
      opts.callBody === "arrow"
        ? 1.2
        : opts.callBody === "greatsword"
          ? 1.35
          : opts.callBody === "net"
            ? 2.2
            : opts.callBody === "hammer"
              ? 0.65
              : 0.65;
    s.groundSx = (opts.x - opts.y) * ISO_K;
    s.groundSy = (opts.x + opts.y) * 0.5 * ISO_K;
    const rPx = opts.radius * ISO_K;
    s.bodyBaseScale =
      opts.callBody === "meteor"
        ? (rPx * 1.35) / 110
        : opts.callBody === "hammer"
          ? (rPx * 1.25) / 90
          : opts.callBody === "arrow"
            ? Math.max(0.55, opts.radius * 0.38)
            : opts.callBody === "greatsword"
              ? Math.max(0.65, opts.radius * 0.56)
              : opts.callBody === "net"
                ? groundTextureScale(opts.radius, 256).x
                : (opts.radius * ISO_K * 1.35) / 128;

    if (!s.marker) s.marker = this.scene.add.image(0, 0, s.sigilTexture);
    const m = s.marker;
    const rs = groundTextureScale(opts.radius, 256);
    m.setTexture(s.sigilTexture)
      .setPosition(s.groundSx, s.groundSy)
      .setOrigin(0.5, 0.5)
      .setDepth(-370)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(opts.color)
      .setAlpha(0.85)
      .setScale(rs.x, rs.y)
      .setRotation(0)
      .setVisible(true)
      .setActive(true);

    const bodyKey = callBodyTextureKey(opts.callBody);
    if (!s.body) s.body = this.scene.add.image(0, 0, bodyKey);
    const b = s.body;
    b.setTexture(bodyKey)
      .setOrigin(0.5, opts.callBody === "greatsword" ? 0.95 : 0.5)
      .setBlendMode(
        opts.callBody === "light-pillar"
          ? Phaser.BlendModes.ADD
          : Phaser.BlendModes.NORMAL,
      )
      .setAlpha(1)
      .setRotation(0)
      .setVisible(opts.callBody !== "light-pillar")
      .setActive(true);
    if (
      opts.callBody === "meteor" ||
      opts.callBody === "hammer" ||
      opts.callBody === "arrow" ||
      opts.callBody === "greatsword"
    ) {
      b.clearTint();
    } else {
      b.setTint(opts.color);
    }
    if (s.body) s.body.setVisible(false).setActive(false);
  }

  private positionFallingBody(s: SkillStrikeSlot, fpRaw: number): void {
    if (!s.body) return;
    const b = s.body;
    const fp = Math.max(0, Math.min(1, fpRaw));
    if (s.callBody === "light-pillar") {
      const hPx = ISO_K * 9;
      const wScale = s.bodyBaseScale;
      const hScale = hPx / 256;
      const drop = (1 - fp) * hPx * 1.5;
      b.setOrigin(0.5, 1)
        .setPosition(s.groundSx, s.groundSy - drop)
        .setScale(wScale, hScale)
        .setAlpha(Math.min(0.85, fp * 1.6))
        .setDepth(depthOf(s.x, s.y) + 2.5)
        .setVisible(true)
        .setActive(true);
      return;
    }
    const [dx, dy] = FALL_OFFSETS[s.callBody];
    const sx = s.groundSx + dx * (1 - fp);
    const sy = s.groundSy + dy * (1 - fp);
    const motionRot = Math.atan2(dy, dx);
    let rot = 0;
    if (s.callBody === "meteor") rot = motionRot - 2.25;
    else if (s.callBody === "arrow") rot = motionRot + 0.25;
    else if (s.callBody === "hammer") rot = motionRot + fp * 1.6;
    else if (s.callBody === "net") rot = 0;
    const openMul = s.callBody === "net" ? 0.45 + 0.55 * fp : 1;
    if (s.callBody === "net") {
      b.setScale(
        s.bodyBaseScale * openMul,
        s.bodyBaseScale * openMul * (0.55 + 0.45 * fp),
      );
    } else {
      b.setScale(s.bodyBaseScale, s.bodyBaseScale);
    }
    b.setPosition(sx, sy)
      .setRotation(rot)
      .setAlpha(1)
      .setDepth(depthOf(s.x, s.y) + 2.2)
      .setVisible(true)
      .setActive(true);
  }

  private updateStrike(s: SkillStrikeSlot, dt: number): void {
    s.t += dt;
    const total = s.fallDelay + s.lingerDur;
    if (s.t >= total) {
      s.active = false;
      if (s.marker) s.marker.setVisible(false).setActive(false);
      if (s.body) s.body.setVisible(false).setActive(false);
      return;
    }
    if (s.t < s.fallDelay) {
      const remain = s.fallDelay - s.t;
      const fp = Math.max(0, Math.min(1, 1 - remain / s.fallDuration));
      if (s.marker) {
        const rs = groundTextureScale(
          s.radius * (1.2 - 0.2 * Math.min(1, s.t / s.fallDelay)),
          256,
        );
        const pulse = 0.55 + 0.35 * Math.sin(s.t * 24);
        s.marker.setScale(rs.x, rs.y).setAlpha(pulse).setRotation(0);
      }
      if (s.t >= s.fallDelay - s.fallDuration) {
        if (s.body) s.body.setVisible(true).setActive(true);
        this.positionFallingBody(s, fp);
      }
      if (s.callBody === "meteor" && s.t >= s.fallDelay - s.fallDuration) {
        s.trailAccum += dt;
        if (s.trailAccum >= 0.06) {
          s.trailAccum = 0;
          this.pf.emit(
            "flame",
            0xff7b29,
            s.x + (1 - fp) * 1.5,
            s.y - (1 - fp) * 1.2,
            0.9,
          );
        }
      }
      return;
    }

    if (!s.impacted) {
      s.impacted = true;
      if (s.marker) s.marker.setVisible(false).setActive(false);
      this.onStrikeImpact(s);
      if (s.callBody === "meteor" && s.body) {
        s.body.setVisible(false).setActive(false);
        return;
      }
    }

    if (!s.body || !s.body.visible) return;
    const lp = Math.min(1, (s.t - s.fallDelay) / s.lingerDur);
    const b = s.body;
    b.setDepth(depthOf(s.x, s.y) + 0.45);
    if (s.callBody === "greatsword") {
      b.setOrigin(0.5, 0.95)
        .setPosition(s.groundSx, s.groundSy + 6)
        .setRotation(((Math.floor(s.seed) % 7) - 3) * 0.03)
        .setScale(s.bodyBaseScale, s.bodyBaseScale)
        .setAlpha(lp > 0.65 ? (1 - lp) / 0.35 : 1);
    } else if (s.callBody === "arrow") {
      b.setOrigin(0.5, 0.5)
        .setPosition(s.groundSx, s.groundSy - 8)
        .setRotation(1.25 + (s.seed % 0.4))
        .setScale(s.bodyBaseScale * 0.9, s.bodyBaseScale * 0.9)
        .setAlpha(lp > 0.55 ? (1 - lp) / 0.45 : 1);
    } else if (s.callBody === "hammer") {
      b.setOrigin(0.5, 0.5)
        .setPosition(s.groundSx, s.groundSy - 8 + lp * 4)
        .setRotation(0.3)
        .setScale(s.bodyBaseScale * 0.85, s.bodyBaseScale * 0.7)
        .setAlpha(1 - lp);
    } else if (s.callBody === "net") {
      b.setOrigin(0.5, 0.5)
        .setPosition(s.groundSx, s.groundSy)
        .setRotation(0)
        .setScale(s.bodyBaseScale, s.bodyBaseScale * 0.5)
        .setAlpha(0.92 * (1 - lp * lp));
    } else {
      // 圣光柱落地后向上散开并快速淡出
      const hPx = ISO_K * (8 + lp * 4);
      b.setOrigin(0.5, 1)
        .setPosition(s.groundSx, s.groundSy)
        .setScale(s.bodyBaseScale * (1 - lp * 0.4), hPx / 256)
        .setAlpha((1 - lp) * 0.9);
    }
  }

  private drawBeams(): void {
    const g = this.beamGraphics;
    const gg = this.groundGraphics;
    g.clear();
    gg.clear();
    g.setBlendMode(Phaser.BlendModes.ADD);
    for (const b of this.beams) {
      if (!b.active) continue;
      const p = b.t / b.dur;
      if (p >= 1) {
        b.active = false;
        continue;
      }
      const fade = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
      const alpha = Math.max(0, fade);
      const a = this.project(b.x1, b.y1, b.z1);
      const c = this.project(b.x2, b.y2, b.z2);
      const dx = c.x - a.x;
      const dy = c.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;

      if (b.style === "fissure") {
        const segs = 14;
        for (const layer of [
          { w: b.widthPx * 1.9, col: b.color, al: alpha * 0.38 },
          { w: b.widthPx * 0.7, col: b.color, al: alpha * 0.9 },
          { w: Math.max(2, b.widthPx * 0.25), col: 0xffffff, al: alpha },
        ]) {
          gg.lineStyle(layer.w, layer.col, layer.al);
          gg.beginPath();
          gg.moveTo(a.x, a.y);
          for (let i = 1; i <= segs; i++) {
            const f = i / segs;
            const jag =
              i === segs ? 0 : Math.sin(i * 7.13 + b.seed) * b.widthPx * 0.75;
            gg.lineTo(a.x + dx * f + nx * jag, a.y + dy * f + ny * jag);
          }
          gg.strokePath();
        }
        for (let k = 2; k < segs - 1; k += 3) {
          const f = k / segs;
          const bx =
            a.x + dx * f + nx * Math.sin(k * 7.13 + b.seed) * b.widthPx * 0.7;
          const by =
            a.y + dy * f + ny * Math.sin(k * 7.13 + b.seed) * b.widthPx * 0.7;
          const side = k % 2 === 0 ? 1 : -1;
          gg.lineStyle(4, b.color, alpha * 0.75);
          gg.beginPath();
          gg.moveTo(bx, by);
          gg.lineTo(
            bx + nx * side * b.widthPx * 1.4 + (dx / len) * 12,
            by + ny * side * b.widthPx * 1.4,
          );
          gg.strokePath();
        }
        continue;
      }

      if (b.style === "lightning") {
        const segs = 10;
        for (let pass = 0; pass < 2; pass++) {
          g.lineStyle(
            pass === 0 ? b.widthPx * 1.2 : b.widthPx * 0.35,
            pass === 0 ? b.color : 0xffffff,
            alpha * (pass === 0 ? 0.4 : 0.95),
          );
          g.beginPath();
          g.moveTo(a.x, a.y);
          for (let i = 1; i <= segs; i++) {
            const f = i / segs;
            const jag =
              i === segs
                ? 0
                : Math.sin(i * 19.7 + b.seed + pass * 3) * b.widthPx * 1.8;
            g.lineTo(a.x + dx * f + nx * jag, a.y + dy * f + ny * jag);
          }
          g.strokePath();
        }
        g.lineStyle(b.widthPx * 1.5, b.color, alpha * 0.45);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(c.x, c.y);
        g.strokePath();
        continue;
      }

      const drawTarget = g;
      drawTarget.lineStyle(b.widthPx * 2.4, b.color, alpha * 0.24);
      drawTarget.beginPath();
      drawTarget.moveTo(a.x, a.y);
      drawTarget.lineTo(c.x, c.y);
      drawTarget.strokePath();
      drawTarget.lineStyle(b.widthPx * 1.25, b.color, alpha * 0.75);
      drawTarget.beginPath();
      drawTarget.moveTo(a.x, a.y);
      drawTarget.lineTo(c.x, c.y);
      drawTarget.strokePath();
      drawTarget.lineStyle(Math.max(3, b.widthPx * 0.42), 0xffffff, alpha);
      drawTarget.beginPath();
      drawTarget.moveTo(a.x, a.y);
      drawTarget.lineTo(c.x, c.y);
      drawTarget.strokePath();

      if (b.style === "arcane") {
        for (const f of [0.2, 0.5, 0.8]) {
          drawTarget.lineStyle(3, b.color, alpha * 0.8);
          drawTarget.strokeCircle(
            a.x + dx * f,
            a.y + dy * f,
            b.widthPx * (0.8 + 0.3 * Math.sin(p * 20 + f * 9)),
          );
        }
      } else if (b.style === "shadow") {
        for (let i = 1; i < 6; i++) {
          const f = i / 6;
          const jx =
            a.x + dx * f + nx * Math.sin(i * 11 + b.seed) * b.widthPx * 1.6;
          const jy =
            a.y + dy * f + ny * Math.sin(i * 11 + b.seed) * b.widthPx * 1.6;
          g.lineStyle(3, b.color, alpha * 0.7);
          g.beginPath();
          g.moveTo(a.x + dx * (f - 0.08), a.y + dy * (f - 0.08));
          g.lineTo(jx, jy);
          g.lineTo(a.x + dx * (f + 0.07), a.y + dy * (f + 0.07));
          g.strokePath();
        }
      } else if (b.style === "holy") {
        for (const f of [0.25, 0.55, 0.85]) {
          const hx = a.x + dx * f;
          const hy = a.y + dy * f;
          drawTarget.lineStyle(3, 0xffffff, alpha * 0.7);
          drawTarget.beginPath();
          drawTarget.moveTo(hx - 16, hy);
          drawTarget.lineTo(hx + 16, hy);
          drawTarget.moveTo(hx, hy - 16);
          drawTarget.lineTo(hx, hy + 16);
          drawTarget.strokePath();
        }
      }
    }
  }

  update(dt: number, anchorX: number, anchorY: number): void {
    for (const s of this.sigils) {
      if (!s.active) continue;
      s.t += dt;
      if (s.t >= s.dur) {
        s.active = false;
        if (s.sprite) s.sprite.setVisible(false).setActive(false);
        continue;
      }
      const p = s.t / s.dur;
      const grow = 0.75 + 0.35 * (1 - (1 - p) * (1 - p));
      const rs = groundTextureScale(s.radius * grow, 256);
      const wx = s.followPlayer ? anchorX : s.x;
      const wy = s.followPlayer ? anchorY : s.y;
      if (s.sprite) {
        const pos = this.project(wx, wy, 0.05);
        s.sprite
          .setPosition(pos.x, pos.y)
          .setDepth(depthOf(wx, wy) - 0.2)
          .setScale(rs.x, rs.y)
          .setRotation(0)
          .setAlpha(s.alpha * (p > 0.65 ? (1 - p) / 0.35 : 1));
      }
    }

    for (const s of this.images) {
      if (!s.active) continue;
      s.t += dt;
      if (s.t >= s.dur) {
        s.active = false;
        if (s.sprite) s.sprite.setVisible(false).setActive(false);
        continue;
      }
      s.sx += s.vx * dt;
      s.sy += s.vy * dt;
      const p = s.t / s.dur;
      const mul = 1 + (s.endMul - 1) * p;
      const fadeIn = s.fadeIn > 0 && p < s.fadeIn ? p / s.fadeIn : 1;
      if (s.sprite) {
        s.sprite
          .setPosition(s.sx, s.sy)
          .setRotation(s.rot + s.spin * s.t)
          .setScale(s.scaleX * mul, s.scaleY * mul)
          .setAlpha(s.alpha * fadeIn * (p > 0.65 ? (1 - p) / 0.35 : 1));
      }
    }

    for (const b of this.beams) {
      if (b.active) b.t += dt;
    }
    this.drawBeams();

    for (const s of this.strikes) {
      if (s.active) this.updateStrike(s, dt);
    }
  }

  clear(): void {
    for (const s of this.sigils) {
      s.active = false;
      if (s.sprite) s.sprite.setVisible(false).setActive(false);
    }
    for (const s of this.images) {
      s.active = false;
      if (s.sprite) s.sprite.setVisible(false).setActive(false);
    }
    for (const b of this.beams) b.active = false;
    for (const s of this.strikes) {
      s.active = false;
      if (s.marker) s.marker.setVisible(false).setActive(false);
      if (s.body) s.body.setVisible(false).setActive(false);
    }
    this.beamGraphics.clear();
    this.groundGraphics.clear();
  }
}
