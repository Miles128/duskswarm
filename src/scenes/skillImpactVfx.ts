/**
 * 技能形态与命中表现协调器：纯表现层，不修改战斗数值与实体状态（顿帧经宿主回调申请）。
 */
import type Phaser from "phaser";
import { ISO_K, worldDirToScreen } from "../core/iso";
import type { ArtStyleSpec } from "../core/artStyle";
import type { SkillSigilKind } from "../core/skillVisuals";
import { groundTextureScale } from "../core/skillPatterns";
import type { ParticleFx } from "./particles";
import type { SpriteFxPools } from "./spriteFxPools";
import type { SkillSignatureFx } from "./skillSignatureFx";
import { FX_COLOR } from "./fxPalette";

export interface SkillImpactEnemyLike {
  active: boolean;
  x: number;
  y: number;
  radius: number;
}

export interface SkillImpactVfxHost {
  readonly art: ArtStyleSpec;
  readonly skillFx: SkillSignatureFx;
  readonly fxSprites: SpriteFxPools;
  readonly pf: ParticleFx;
  readonly enemies: readonly SkillImpactEnemyLike[];
  readonly player: { readonly x: number; readonly y: number };
  readonly playerSprite: Phaser.GameObjects.Image;
  spawnRing(
    x: number,
    y: number,
    color: number,
    radius: number,
    dur: number,
    alpha: number,
  ): void;
  spawnBurst(
    x: number,
    y: number,
    color: number,
    fromRadius: number,
    radius: number,
    dur: number,
    alpha: number,
  ): void;
  shake(duration: number, intensity: number): void;
  requestHitStop(seconds: number): void;
}

function toScreen(x: number, y: number, z = 0): { x: number; y: number } {
  return { x: (x - y) * ISO_K, y: (x + y) * 0.5 * ISO_K - z * ISO_K };
}

function screenAngle(dx: number, dy: number): number {
  const s = worldDirToScreen(dx, dy);
  return (Math.atan2(s.y, s.x) * 180) / Math.PI;
}

export class SkillImpactVfx {
  constructor(private readonly host: SkillImpactVfxHost) {}

  playNova(
    impact: string,
    sigil: SkillSigilKind,
    x: number,
    y: number,
    radius: number,
    col: number,
    shielded: boolean,
  ): void {
    switch (impact) {
      case "cleave": {
        this.host.spawnRing(x, y, col, radius, 0.3, 0.85);
        this.host.skillFx.spawnSigil(x, y, radius * 0.9, "slash", col, 0.45, {
          alpha: 0.85,
        });
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI * 2 * i) / 4 + Math.PI / 4;
          this.host.fxSprites.spawnSlash(
            x + Math.cos(a) * radius * 0.52,
            y + Math.sin(a) * radius * 0.52,
            screenAngle(Math.cos(a), Math.sin(a)) + 70,
            col,
            radius * 0.78,
          );
        }
        this.host.pf.burst("spark", col, x, y, 18, { z: 0.4 });
        this.host.pf.burst("shard", FX_COLOR.steel, x, y, 6, { z: 0.3 });
        return;
      }
      case "thunder": {
        this.host.spawnRing(x, y, col, radius, 0.32, 0.9);
        this.host.fxSprites.spawnTwirl(x, y, radius * 0.85, col);
        this.host.skillFx.spawnSigil(x, y, radius * 0.95, "rune", col, 0.75, {
          alpha: 0.95,
        });
        this.host.skillFx.spawnVerticalPillar(
          x,
          y,
          radius * 0.35,
          12,
          col,
          0.4,
          "lightning",
        );
        let arcs = 0;
        for (const e of this.host.enemies) {
          if (!e.active || arcs >= 10) continue;
          if (Math.hypot(e.x - x, e.y - y) > radius + e.radius) continue;
          this.host.skillFx.spawnBeam(
            x,
            y,
            0.7,
            e.x,
            e.y,
            0.5,
            0.13,
            col,
            0.34,
            "lightning",
          );
          arcs++;
        }
        this.host.pf.burst("spark", col, x, y, 20, { z: 0.4 });
        this.host.pf.burst("shard", FX_COLOR.steel, x, y, 8, { z: 0.3 });
        return;
      }
      case "frost": {
        this.host.spawnRing(x, y, col, radius, 0.34, 0.9);
        this.host.skillFx.spawnSigil(x, y, radius, "snowflake", col, 0.9, {
          alpha: 0.95,
        });
        for (let i = 0; i < 16; i++) {
          const a = (Math.PI * 2 * i) / 16;
          const wx = x + Math.cos(a) * radius * 0.72;
          const wy = y + Math.sin(a) * radius * 0.72;
          this.host.skillFx.spawnEffectImage(
            "fx-sig-body-ice-spike",
            wx,
            wy,
            0.04,
            {
              tint: 0x8fe8ff,
              blendAdd: true,
              scaleX: Math.max(0.55, radius * 0.15),
              scaleY: Math.max(0.7, radius * 0.22),
              dur: 0.62,
              originY: 0.94,
              rotation: ((i % 3) - 1) * 0.18,
              fadeIn: 0.04,
            },
          );
        }
        this.host.pf.burst("ice", FX_COLOR.ice, x, y, 22, { z: 0.35 });
        this.host.pf.burst("shard", FX_COLOR.frost, x, y, 10, { z: 0.3 });
        return;
      }
      case "knife-fan":
      case "knives": {
        this.host.spawnRing(x, y, col, radius, 0.28, 0.85);
        this.host.skillFx.spawnSigil(x, y, radius * 0.9, "slash", col, 0.35, {
          alpha: 0.8,
        });
        const dur = 0.38;
        for (let i = 0; i < 16; i++) {
          const a = (Math.PI * 2 * i) / 16;
          const ex = x + Math.cos(a) * radius * 0.95;
          const ey = y + Math.sin(a) * radius * 0.95;
          const p0 = toScreen(x, y, 0.5);
          const p1 = toScreen(ex, ey, 0.5);
          this.host.skillFx.spawnEffectImage("fx-sig-body-knife", x, y, 0.5, {
            tint: col,
            blendAdd: true,
            scaleX: 1.05,
            scaleY: 1.05,
            dur,
            vx: (p1.x - p0.x) / dur,
            vy: (p1.y - p0.y) / dur,
            rotation: Math.atan2(p1.y - p0.y, p1.x - p0.x),
            spinRad: 14,
            fadeIn: 0.03,
          });
        }
        this.host.pf.burst("spark", col, x, y, 14, { z: 0.4 });
        return;
      }
      case "smoke": {
        this.host.spawnRing(x, y, col, radius, 0.4, 0.7);
        this.host.skillFx.spawnSigil(x, y, radius, "smoke", 0x4a2378, 2.2, {
          alpha: 0.78,
          blendAdd: false,
          startMul: 0.5,
        });
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8;
          const sx = x + Math.cos(a) * radius * 0.45;
          const sy = y + Math.sin(a) * radius * 0.45;
          this.host.pf.burst("smoke", 0x3c1d63, sx, sy, 8, { z: 0.22 });
          this.host.fxSprites.spawnSlash(
            sx,
            sy,
            screenAngle(Math.cos(a + 1), Math.sin(a + 1)),
            col,
            2.0,
          );
        }
        this.host.pf.burst("smoke", 0x2b1347, x, y, 18, { z: 0.25 });
        this.host.pf.burst("shard", col, x, y, 6, { z: 0.35 });
        return;
      }
      case "halo": {
        this.host.spawnRing(x, y, col, radius, 0.36, 0.85);
        this.host.skillFx.spawnSigil(x, y, radius, "halo", col, 0.95, {
          alpha: 0.95,
        });
        this.host.skillFx.spawnSigil(
          x,
          y,
          radius * 0.72,
          "holy-seal",
          col,
          0.85,
          {
            alpha: 0.85,
          },
        );
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI / 2) * i;
          this.host.skillFx.spawnBeam(
            x,
            y,
            0.45,
            x + Math.cos(a) * radius * 1.1,
            y + Math.sin(a) * radius * 1.1,
            0.45,
            0.28,
            col,
            0.42,
            "holy",
          );
        }
        this.host.pf.burst("heal", FX_COLOR.holy, x, y, 18, { z: 0.3 });
        this.host.pf.burst("spark", col, x, y, 12, { z: 0.4 });
        return;
      }
      case "consecration": {
        this.host.spawnRing(x, y, col, radius, 0.34, 0.85);
        this.host.skillFx.spawnSigil(x, y, radius, "holy-seal", col, 1.25, {
          alpha: 0.95,
        });
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8;
          this.host.skillFx.spawnVerticalPillar(
            x + Math.cos(a) * radius * 0.78,
            y + Math.sin(a) * radius * 0.78,
            0.38,
            4.5,
            col,
            0.5,
            "holy",
          );
        }
        this.host.pf.burst("spark", col, x, y, 20, { z: 0.4 });
        this.host.pf.burst("heal", FX_COLOR.holy, x, y, 12, { z: 0.3 });
        return;
      }
      case "fire": {
        this.host.spawnRing(x, y, col, radius, 0.32, 0.9);
        this.host.skillFx.spawnSigil(x, y, radius * 0.9, "rune", col, 0.7, {
          alpha: 0.85,
        });
        this.host.skillFx.spawnVerticalPillar(
          x,
          y,
          radius * 0.42,
          7,
          0xff7b29,
          0.42,
          "flame",
        );
        if (this.host.art.isV2)
          this.host.fxSprites.spawnExplosion(x, y, radius, col, 0);
        this.host.pf.burst("flame", FX_COLOR.fire, x, y, 14, { z: 0.35 });
        this.host.pf.burst("ember", col, x, y, 16, { z: 0.4 });
        return;
      }
      case "arcane": {
        this.host.spawnRing(x, y, col, radius, 0.34, 0.9);
        this.host.skillFx.spawnSigil(x, y, radius, "rune", col, 0.85, {
          alpha: 0.95,
        });
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI / 2) * i + Math.PI / 4;
          this.host.skillFx.spawnBeam(
            x,
            y,
            0.4,
            x + Math.cos(a) * radius * 1.05,
            y + Math.sin(a) * radius * 1.05,
            0.4,
            0.2,
            col,
            0.4,
            "arcane",
          );
        }
        this.host.pf.burst("spark", col, x, y, 18, { z: 0.4 });
        return;
      }
      case "curse": {
        this.host.spawnRing(x, y, col, radius, 0.34, 0.85);
        this.host.skillFx.spawnSigil(x, y, radius, "dark-eye", col, 0.95, {
          alpha: 0.95,
        });
        if (this.host.art.isV2)
          this.host.fxSprites.spawnExplosion(x, y, radius * 0.9, col, 25);
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6;
          this.host.skillFx.spawnBeam(
            x + Math.cos(a) * radius,
            y + Math.sin(a) * radius,
            0.45,
            x,
            y,
            0.45,
            0.16,
            col,
            0.34,
            "shadow",
          );
        }
        this.host.pf.burst("smoke", 0x3b1d5e, x, y, 12, { z: 0.25 });
        this.host.pf.burst("shard", col, x, y, 6, { z: 0.4 });
        return;
      }
      case "seraph": {
        this.host.spawnRing(x, y, col, radius, 0.36, 0.85);
        this.host.skillFx.spawnSigil(x, y, radius, "halo", col, 0.9, {
          alpha: 0.95,
        });
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6 + Math.PI / 6;
          this.host.skillFx.spawnBeam(
            x,
            y,
            0.4,
            x + Math.cos(a) * radius * 1.08,
            y + Math.sin(a) * radius * 1.08,
            0.4,
            0.22,
            col,
            0.42,
            "holy",
          );
        }
        this.host.pf.burst("heal", FX_COLOR.holy, x, y, 16, { z: 0.35 });
        this.host.pf.burst("heal", col, x, y, 10, { z: 0.4 });
        return;
      }
      case "holy-lance": {
        this.host.spawnRing(x, y, col, radius, 0.28, 0.8);
        this.host.skillFx.spawnSigil(x, y, radius * 0.85, "star", col, 0.6, {
          alpha: 0.9,
        });
        this.host.skillFx.spawnVerticalPillar(
          x,
          y,
          radius * 0.4,
          10,
          col,
          0.42,
          "holy",
        );
        this.host.pf.burst("spark", FX_COLOR.holy, x, y, 14, { z: 0.45 });
        return;
      }
      case "crescent": {
        this.host.spawnRing(x, y, col, radius, 0.28, 0.8);
        this.host.fxSprites.spawnTwirl(x, y, radius * 0.9, col);
        for (let i = 0; i < 3; i++) {
          const a = (Math.PI * 2 * i) / 3;
          this.host.fxSprites.spawnSlash(
            x + Math.cos(a) * radius * 0.35,
            y + Math.sin(a) * radius * 0.35,
            screenAngle(Math.cos(a), Math.sin(a)),
            col,
            radius * 0.95,
            { key: "fx-slash-crescent", duration: 0.2, spinDeg: 64 },
          );
        }
        this.host.pf.burst("spark", col, x, y, 14, { z: 0.4 });
        return;
      }
      case "blades": {
        this.host.spawnRing(x, y, col, radius, 0.28, 0.85);
        this.host.fxSprites.spawnTwirl(x, y, radius * 1.05, col);
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6;
          this.host.fxSprites.spawnSlash(
            x + Math.cos(a) * radius * 0.4,
            y + Math.sin(a) * radius * 0.4,
            screenAngle(Math.cos(a), Math.sin(a)) + 55,
            col,
            radius * 0.8,
            { key: "fx-slash-dual", duration: 0.15, spinDeg: 66 },
          );
        }
        this.host.pf.burst("spark", col, x, y, 14, { z: 0.4 });
        return;
      }
      case "wind": {
        this.host.spawnRing(x, y, col, radius, 0.3, 0.8);
        this.host.skillFx.spawnSigil(x, y, radius, "star", col, 0.7, {
          alpha: 0.85,
        });
        this.host.fxSprites.spawnTwirl(x, y, radius, col);
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI / 2) * i + Math.PI / 4;
          this.host.fxSprites.spawnSlash(
            x + Math.cos(a) * radius * 0.45,
            y + Math.sin(a) * radius * 0.45,
            screenAngle(Math.cos(a), Math.sin(a)),
            0xd8fff4,
            radius * 0.8,
            { key: "fx-slash-feather", duration: 0.18, spinDeg: 48 },
          );
        }
        this.host.pf.burst("spark", col, x, y, 12, { z: 0.4 });
        return;
      }
      case "fissure": {
        this.host.spawnRing(x, y, col, radius, 0.32, 0.9);
        this.host.skillFx.spawnSigil(x, y, radius, "fissure", col, 0.9, {
          alpha: 0.95,
        });
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8;
          this.host.skillFx.spawnEffectImage(
            "fx-sig-body-rock-spike",
            x + Math.cos(a) * radius * 0.62,
            y + Math.sin(a) * radius * 0.62,
            0.02,
            {
              tint: col,
              scaleX: Math.max(0.5, radius * 0.16),
              scaleY: Math.max(0.65, radius * 0.22),
              dur: 0.55,
              originY: 0.94,
              rotation: ((i % 3) - 1) * 0.16,
              fadeIn: 0.04,
            },
          );
        }
        this.host.pf.burst("smoke", FX_COLOR.dust, x, y, 10, { z: 0.2 });
        this.host.pf.burst("shard", 0xb08a72, x, y, 8, { z: 0.35 });
        return;
      }
      case "charge": {
        this.host.spawnRing(x, y, col, radius, 0.26, 0.85);
        this.host.spawnBurst(x, y, col, 0.35, radius, 0.24, 0.7);
        this.host.pf.burst("smoke", FX_COLOR.dust, x, y, 8, { z: 0.2 });
        this.host.pf.burst("spark", col, x, y, 14, { z: 0.4 });
        return;
      }
      case "ice-lance": {
        this.host.spawnRing(x, y, col, radius, 0.3, 0.85);
        this.host.skillFx.spawnSigil(x, y, radius, "snowflake", col, 0.8, {
          alpha: 0.9,
        });
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8;
          this.host.skillFx.spawnEffectImage(
            "fx-sig-body-ice-spike",
            x + Math.cos(a) * radius * 0.6,
            y + Math.sin(a) * radius * 0.6,
            0.04,
            {
              tint: 0x8fe8ff,
              blendAdd: true,
              scaleX: Math.max(0.5, radius * 0.16),
              scaleY: Math.max(0.65, radius * 0.22),
              dur: 0.55,
              originY: 0.94,
              rotation: ((i % 3) - 1) * 0.18,
              fadeIn: 0.04,
            },
          );
        }
        this.host.pf.burst("ice", FX_COLOR.ice, x, y, 16, { z: 0.35 });
        return;
      }
      default: {
        this.host.spawnRing(x, y, col, radius, 0.3, 0.8);
        this.host.skillFx.spawnSigil(x, y, radius * 0.9, sigil, col, 0.65, {
          alpha: 0.8,
        });
        this.host.spawnBurst(x, y, col, 0.35, radius, 0.24, 0.75);
        this.host.pf.burst("spark", col, x, y, 14, { z: 0.35 });
        if (shielded)
          this.host.pf.burst("heal", FX_COLOR.holy, x, y, 8, { z: 0.3 });
      }
    }
  }

  /** 近战扇形技能表现：顺着朝向前方扇区斩出，不铺满整圈地面法印 */
  playCone(
    impact: string,
    x: number,
    y: number,
    nx: number,
    ny: number,
    range: number,
    halfAngle: number,
    col: number,
    shielded: boolean,
  ): void {
    const baseAngle = Math.atan2(ny, nx);
    const dirScreen = screenAngle(nx, ny);
    switch (impact) {
      case "sweep-cone": {
        // 弧形重剑横扫：沿扇区排布多道方向性刀光
        for (const k of [-0.55, 0, 0.55]) {
          const a = baseAngle + halfAngle * k;
          const ax = x + Math.cos(a) * range * 0.52;
          const ay = y + Math.sin(a) * range * 0.52;
          this.host.fxSprites.spawnSlash(
            ax,
            ay,
            screenAngle(Math.cos(a), Math.sin(a)),
            k === 0 ? col : 0xffd8a8,
            range * (k === 0 ? 0.9 : 0.72),
          );
        }
        this.host.spawnBurst(
          x + nx * range * 0.5,
          y + ny * range * 0.5,
          col,
          0.45,
          range * 0.9,
          0.22,
          0.6,
        );
        this.host.pf.burst("spark", col, x + nx * 0.7, y + ny * 0.7, 12, {
          z: 0.35,
          angle: dirScreen,
          spread: 85,
        });
        this.host.pf.burst(
          "shard",
          FX_COLOR.steel,
          x + nx * 0.8,
          y + ny * 0.8,
          5,
          {
            z: 0.3,
            angle: dirScreen,
            spread: 75,
          },
        );
        return;
      }
      case "shield-wave": {
        // 举盾前顶：金色盾弧 + 三道向前圣光
        this.host.fxSprites.spawnSlash(
          x + nx * range * 0.45,
          y + ny * range * 0.45,
          dirScreen,
          col,
          range * 0.82,
        );
        this.host.fxSprites.spawnSlash(
          x + nx * range * 0.36,
          y + ny * range * 0.36,
          dirScreen + 90,
          0xffe9a8,
          range * 0.68,
        );
        for (let i = -1; i <= 1; i++) {
          const a = baseAngle + i * halfAngle * 0.55;
          this.host.skillFx.spawnBeam(
            x,
            y,
            0.45,
            x + Math.cos(a) * range * 1.04,
            y + Math.sin(a) * range * 1.04,
            0.45,
            0.18,
            col,
            0.34,
            "holy",
          );
        }
        this.host.spawnBurst(
          x + nx * range * 0.42,
          y + ny * range * 0.42,
          col,
          0.38,
          range * 0.85,
          0.2,
          0.65,
        );
        this.host.pf.burst(
          "spark",
          FX_COLOR.gold,
          x + nx * 0.7,
          y + ny * 0.7,
          14,
          {
            z: 0.35,
            angle: dirScreen,
            spread: 80,
          },
        );
        if (shielded) {
          this.host.pf.burst("heal", FX_COLOR.holy, x, y, 10, { z: 0.3 });
        }
        return;
      }
      case "knife-fan": {
        // 刀扇：飞刀沿前方扇面铺开飞出
        const count = 14;
        const dur = 0.36;
        const p0 = toScreen(x, y, 0.5);
        for (let i = 0; i < count; i++) {
          const a = baseAngle + ((i / (count - 1)) * 2 - 1) * halfAngle * 0.95;
          const ex = x + Math.cos(a) * range;
          const ey = y + Math.sin(a) * range;
          const p1 = toScreen(ex, ey, 0.5);
          this.host.skillFx.spawnEffectImage("fx-sig-body-knife", x, y, 0.5, {
            tint: col,
            blendAdd: true,
            scaleX: 0.95,
            scaleY: 0.95,
            dur,
            vx: (p1.x - p0.x) / dur,
            vy: (p1.y - p0.y) / dur,
            rotation: Math.atan2(p1.y - p0.y, p1.x - p0.x),
            spinRad: 12,
            fadeIn: 0.03,
          });
        }
        this.host.fxSprites.spawnSlash(
          x + nx * range * 0.45,
          y + ny * range * 0.45,
          dirScreen,
          col,
          range * 0.75,
        );
        this.host.pf.burst("spark", col, x + nx * 0.7, y + ny * 0.7, 12, {
          z: 0.35,
          angle: dirScreen,
          spread: 85,
        });
        return;
      }
      case "venom-fan": {
        // 喷毒：沿前方扇区喷出大片毒雾与毒液
        for (let i = 0; i < 5; i++) {
          const a = baseAngle + halfAngle * (i / 4 - 0.5) * 1.8;
          const dx = Math.cos(a);
          const dy = Math.sin(a);
          this.host.skillFx.spawnBeam(
            x,
            y,
            0.45,
            x + dx * range * 0.95,
            y + dy * range * 0.95,
            0.45,
            0.22,
            col,
            0.38,
            "slash",
          );
          for (let s = 1; s <= 3; s++) {
            const f = s / 3;
            this.host.pf.burst(
              "smoke",
              0x3f9a4a,
              x + dx * range * f,
              y + dy * range * f,
              5,
              { z: 0.25 },
            );
            this.host.pf.burst(
              "spark",
              col,
              x + dx * range * f,
              y + dy * range * f,
              2,
              { z: 0.35 },
            );
          }
        }
        this.host.spawnBurst(
          x + nx * range * 0.5,
          y + ny * range * 0.5,
          col,
          0.5,
          range * 0.95,
          0.28,
          0.68,
        );
        this.host.pf.burst("smoke", 0x2f7f4e, x + nx * 0.8, y + ny * 0.8, 12, {
          z: 0.25,
        });
        return;
      }
      default: {
        this.host.fxSprites.spawnSlash(
          x + nx * range * 0.45,
          y + ny * range * 0.45,
          dirScreen,
          col,
          range * 0.8,
        );
        this.host.pf.burst("spark", col, x + nx * 0.7, y + ny * 0.7, 10, {
          z: 0.35,
          angle: dirScreen,
          spread: 70,
        });
      }
    }
  }

  playDash(
    impact: string,
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    radius: number,
    col: number,
  ): void {
    if (impact === "shadow-blink") {
      this.host.pf.burst("smoke", 0x3c1958, sx, sy, 16, { z: 0.25 });
      this.host.pf.burst("spark", col, sx, sy, 8, { z: 0.4 });
      this.host.skillFx.spawnEffectImage(
        this.host.playerSprite.texture.key,
        sx,
        sy,
        0.15,
        {
          frame: 0,
          tint: col,
          blendAdd: true,
          scaleX: this.host.playerSprite.scaleX,
          scaleY: this.host.playerSprite.scaleY,
          dur: 0.42,
          originX: 0.5,
          originY: this.host.art.unitOriginY,
          alpha: 0.72,
        },
      );
      this.host.skillFx.spawnSigil(
        ex,
        ey,
        radius * 1.2,
        "shadow-cross",
        col,
        0.6,
        {
          alpha: 0.95,
        },
      );
      const baseAngle = Math.atan2(ey - sy, ex - sx);
      for (const off of [Math.PI / 4, -Math.PI / 4]) {
        const a = baseAngle + off;
        const dx = Math.cos(a) * radius * 1.25;
        const dy = Math.sin(a) * radius * 1.25;
        this.host.skillFx.spawnBeam(
          ex - dx,
          ey - dy,
          0.5,
          ex + dx,
          ey + dy,
          0.5,
          0.32,
          col,
          0.36,
          "slash",
        );
      }
      this.host.pf.burst("smoke", 0x3c1958, ex, ey, 12, { z: 0.25 });
      this.host.pf.burst("spark", col, ex, ey, 16, { z: 0.4 });
      this.host.shake(90, 0.006);
      return;
    }
    if (impact === "shield-bash") {
      this.host.skillFx.spawnSigil(ex, ey, radius * 0.85, "shield", col, 0.9, {
        alpha: 0.95,
      });
      const baseAngle = Math.atan2(ey - sy, ex - sx);
      for (let i = -2; i <= 2; i++) {
        const a = baseAngle + i * 0.28;
        this.host.skillFx.spawnBeam(
          ex,
          ey,
          0.45,
          ex + Math.cos(a) * radius * 1.25,
          ey + Math.sin(a) * radius * 1.25,
          0.45,
          0.2,
          col,
          0.38,
          "holy",
        );
      }
      this.host.pf.burst("spark", FX_COLOR.gold, ex, ey, 18, { z: 0.4 });
      this.host.pf.burst(
        "heal",
        col,
        this.host.player.x,
        this.host.player.y,
        8,
        { z: 0.3 },
      );
      this.host.shake(85, 0.005);
      return;
    }
    // 战士破阵冲锋：沿途踏出熔岩裂地纹、落点重击震波
    this.host.skillFx.spawnBeam(
      sx,
      sy,
      0.05,
      ex,
      ey,
      0.05,
      0.3,
      col,
      0.65,
      "fissure",
    );
    this.host.skillFx.spawnSigil(ex, ey, radius, "fissure", col, 1.2, {
      alpha: 0.9,
    });
    for (let i = 0; i < 4; i++) {
      const f = (i + 0.5) / 4;
      this.host.pf.burst(
        "smoke",
        FX_COLOR.dust,
        sx + (ex - sx) * f,
        sy + (ey - sy) * f,
        5,
        {
          z: 0.12,
        },
      );
    }
    this.host.pf.burst("spark", FX_COLOR.fireHot, ex, ey, 16, { z: 0.4 });
    this.host.pf.burst("shard", col, ex, ey, 8, { z: 0.3 });
    this.host.requestHitStop(0.04);
    this.host.shake(110, 0.007);
  }

  /** 鞭笞：开启持续 4 秒的暗影波线通道（初始无可索敌目标时返回 false 不扣蓝不进 CD） */
  playImpact(
    x: number,
    y: number,
    radius: number,
    color: number,
    slowPct: number,
    impactStyle: string,
  ): void {
    const r = Math.max(0.8, radius);
    const big = r > 2.4;
    switch (impactStyle) {
      case "meteor": {
        this.host.spawnRing(x, y, color, r, 0.32, 0.9);
        this.host.spawnBurst(x, y, color, 0.4, r * 1.2, 0.36, 0.85);
        this.host.skillFx.spawnSigil(x, y, r * 0.9, "fissure", 0xff8a3d, 2.8, {
          alpha: 0.85,
        });
        this.host.skillFx.spawnVerticalPillar(
          x,
          y,
          r * 0.5,
          9,
          0xff6b1a,
          0.4,
          "flame",
        );
        if (this.host.art.isV2)
          this.host.fxSprites.spawnExplosion(x, y, r, color, 0);
        this.host.pf.burst("flame", FX_COLOR.fire, x, y, 14, { z: 0.35 });
        this.host.pf.burst("ember", color, x, y, 18, { z: 0.4 });
        this.host.pf.burst("shard", 0x7a4a35, x, y, 10, { z: 0.4 });
        this.host.requestHitStop(0.045);
        this.host.shake(90, 0.007);
        return;
      }
      case "hammer": {
        this.host.spawnRing(x, y, color, r, 0.3, 0.85);
        this.host.skillFx.spawnSigil(x, y, r * 1.1, "holy-seal", color, 0.95, {
          alpha: 0.95,
          startMul: 0.5,
        });
        this.host.skillFx.spawnVerticalPillar(
          x,
          y,
          r * 0.65,
          13,
          color,
          0.48,
          "holy",
        );
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI / 2) * i + Math.PI / 4;
          this.host.skillFx.spawnBeam(
            x,
            y,
            0.4,
            x + Math.cos(a) * r * 1.6,
            y + Math.sin(a) * r * 1.6,
            0.4,
            0.22,
            color,
            0.38,
            "lightning",
          );
        }
        this.host.pf.burst("spark", FX_COLOR.gold, x, y, 20, { z: 0.4 });
        this.host.pf.burst("heal", FX_COLOR.holy, x, y, 12, { z: 0.3 });
        this.host.requestHitStop(0.055);
        this.host.shake(110, 0.008);
        return;
      }
      case "hammer-bounce": {
        this.host.spawnRing(x, y, color, r, 0.22, 0.8);
        this.host.skillFx.spawnSigil(x, y, r * 0.85, "star", color, 0.38, {
          alpha: 0.85,
        });
        this.host.pf.burst("spark", color, x, y, 12, { z: 0.45 });
        this.host.pf.burst("shard", color, x, y, 4, { z: 0.35 });
        if (this.host.art.isV2)
          this.host.fxSprites.spawnSlash(
            x,
            y,
            screenAngle(1, 1),
            color,
            r * 1.4,
          );
        return;
      }
      case "light-pillar": {
        this.host.spawnRing(x, y, color, r, 0.28, 0.75);
        this.host.skillFx.spawnSigil(x, y, r, "holy-seal", color, 0.85, {
          alpha: 0.9,
        });
        this.host.skillFx.spawnVerticalPillar(
          x,
          y,
          r * 0.62,
          12,
          color,
          0.5,
          "holy",
        );
        this.host.pf.burst("heal", FX_COLOR.holy, x, y, 10, { z: 0.35 });
        this.host.pf.burst("spark", color, x, y, 8, { z: 0.5 });
        return;
      }
      case "arrow-rain": {
        this.host.spawnRing(x, y, color, r, 0.24, 0.62);
        this.host.pf.burst("smoke", FX_COLOR.dust, x, y, 3, { z: 0.1 });
        this.host.pf.burst("shard", 0xd8c59a, x, y, 2, { z: 0.25 });
        // 插地箭簇加密，远景一眼看出是成簇箭雨
        this.host.skillFx.spawnEffectImage(
          "fx-sig-body-arrow",
          x + 0.35,
          y - 0.2,
          0.02,
          {
            clearTint: true,
            scaleX: 0.62,
            scaleY: 0.62,
            dur: 1.05,
            rotation: 1.4,
            alpha: 0.95,
            depthBias: 0.35,
          },
        );
        return;
      }
      case "sword-fall": {
        this.host.spawnRing(x, y, color, r * 0.75, 0.2, 0.55);
        this.host.skillFx.spawnSigil(x, y, r * 0.6, "slash", color, 0.45, {
          alpha: 0.7,
        });
        this.host.pf.burst("spark", FX_COLOR.steel, x, y, 10, { z: 0.35 });
        this.host.pf.burst("smoke", FX_COLOR.dust, x, y, 4, { z: 0.1 });
        return;
      }
      case "net": {
        this.host.spawnRing(x, y, color, r, 0.35, 0.75);
        const gs = groundTextureScale(r, 256);
        this.host.skillFx.spawnEffectImage("fx-sig-body-net", x, y, 0.06, {
          tint: color,
          blendAdd: false,
          scaleX: gs.x,
          scaleY: gs.y,
          dur: 0.85,
          alpha: 0.9,
          groundLayer: true,
        });
        this.host.skillFx.spawnSigil(x, y, r * 0.95, "net", color, 0.75, {
          alpha: 0.55,
        });
        this.host.pf.burst("smoke", color, x, y, 8, { z: 0.15 });
        this.host.pf.burst("spark", color, x, y, 8, { z: 0.3 });
        return;
      }
      case "smoke": {
        this.host.spawnRing(x, y, color, r, 0.4, 0.7);
        this.host.skillFx.spawnSigil(x, y, r, "smoke", 0x4a2378, 1.9, {
          alpha: 0.78,
          blendAdd: false,
          startMul: 0.5,
        });
        for (let i = 0; i < 7; i++) {
          const a = (Math.PI * 2 * i) / 7;
          const sx = x + Math.cos(a) * r * 0.5;
          const sy = y + Math.sin(a) * r * 0.5;
          this.host.pf.burst("smoke", 0x3c1d63, sx, sy, 7, { z: 0.22 });
          this.host.fxSprites.spawnSlash(
            sx,
            sy,
            screenAngle(Math.cos(a + 1), Math.sin(a + 1)),
            color,
            1.8,
          );
        }
        this.host.pf.burst("smoke", 0x2b1347, x, y, 14, { z: 0.25 });
        this.host.pf.burst("shard", color, x, y, 6, { z: 0.35 });
        return;
      }
      case "venom": {
        this.host.spawnRing(x, y, color, r, 0.28, 0.8);
        this.host.skillFx.spawnSigil(x, y, r * 0.85, "venom", color, 0.8, {
          alpha: 0.9,
        });
        this.host.spawnBurst(x, y, color, 0.3, r, 0.3, 0.7);
        this.host.pf.burst("smoke", 0x2f8f4e, x, y, 10, { z: 0.2 });
        this.host.pf.burst("spark", color, x, y, 12, { z: 0.45 });
        if (this.host.art.isV2)
          this.host.fxSprites.spawnExplosion(x, y, r * 0.8, color, 0);
        return;
      }
      case "void": {
        this.host.spawnRing(x, y, color, r, 0.34, 0.85);
        this.host.skillFx.spawnSigil(x, y, r, "dark-eye", color, 0.95, {
          alpha: 0.95,
        });
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6;
          this.host.skillFx.spawnBeam(
            x + Math.cos(a) * r,
            y + Math.sin(a) * r,
            0.5,
            x,
            y,
            0.5,
            0.16,
            color,
            0.36,
            "shadow",
          );
        }
        if (this.host.art.isV2)
          this.host.fxSprites.spawnExplosion(x, y, r, color, slowPct);
        this.host.pf.burst("smoke", 0x3b1d5e, x, y, 12, { z: 0.25 });
        this.host.pf.burst("shard", color, x, y, 8, { z: 0.4 });
        return;
      }
      case "explosive": {
        this.host.spawnRing(x, y, color, r, 0.26, 0.85);
        this.host.skillFx.spawnSigil(x, y, r * 0.8, "crosshair", color, 0.55, {
          alpha: 0.95,
        });
        if (this.host.art.isV2)
          this.host.fxSprites.spawnExplosion(x, y, r, color, slowPct);
        this.host.pf.burst("flame", color, x, y, 10, { z: 0.35 });
        this.host.pf.burst("spark", FX_COLOR.fireHot, x, y, 16, { z: 0.45 });
        this.host.pf.burst("shard", color, x, y, 10, { z: 0.35 });
        if (big) {
          this.host.requestHitStop(0.035);
          this.host.shake(70, 0.005);
        }
        return;
      }
      case "fire": {
        this.host.spawnRing(x, y, color, r, 0.32, 0.9);
        this.host.skillFx.spawnSigil(x, y, r * 0.85, "rune", color, 0.7, {
          alpha: 0.85,
        });
        this.host.skillFx.spawnVerticalPillar(
          x,
          y,
          r * 0.4,
          6,
          0xff7b29,
          0.4,
          "flame",
        );
        if (this.host.art.isV2)
          this.host.fxSprites.spawnExplosion(x, y, r, color, 0);
        this.host.pf.burst("flame", FX_COLOR.fire, x, y, 10, { z: 0.35 });
        this.host.pf.burst("ember", color, x, y, 14, { z: 0.4 });
        this.host.pf.burst("spark", FX_COLOR.fireHot, x, y, 10, { z: 0.4 });
        return;
      }
      case "arcane": {
        this.host.spawnRing(x, y, color, r, 0.3, 0.85);
        this.host.skillFx.spawnSigil(x, y, r, "rune", color, 0.8, {
          alpha: 0.95,
        });
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI / 2) * i + Math.PI / 4;
          this.host.skillFx.spawnBeam(
            x,
            y,
            0.4,
            x + Math.cos(a) * r * 1.05,
            y + Math.sin(a) * r * 1.05,
            0.4,
            0.2,
            color,
            0.4,
            "arcane",
          );
        }
        this.host.pf.burst("spark", color, x, y, 14, { z: 0.4 });
        return;
      }
      case "curse": {
        this.host.spawnRing(x, y, color, r, 0.34, 0.85);
        this.host.skillFx.spawnSigil(x, y, r, "dark-eye", color, 0.9, {
          alpha: 0.95,
        });
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6;
          this.host.skillFx.spawnBeam(
            x + Math.cos(a) * r,
            y + Math.sin(a) * r,
            0.45,
            x,
            y,
            0.45,
            0.16,
            color,
            0.34,
            "shadow",
          );
        }
        if (this.host.art.isV2)
          this.host.fxSprites.spawnExplosion(x, y, r * 0.85, color, 20);
        this.host.pf.burst("smoke", 0x3b1d5e, x, y, 10, { z: 0.25 });
        return;
      }
      case "fissure": {
        this.host.spawnRing(x, y, color, r, 0.3, 0.9);
        this.host.skillFx.spawnSigil(x, y, r, "fissure", color, 0.9, {
          alpha: 0.95,
        });
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6;
          this.host.skillFx.spawnBeam(
            x,
            y,
            0.05,
            x + Math.cos(a) * r,
            y + Math.sin(a) * r,
            0.05,
            Math.max(0.12, r * 0.07),
            color,
            0.32,
            "fissure",
          );
        }
        this.host.pf.burst("smoke", FX_COLOR.dust, x, y, 10, { z: 0.2 });
        this.host.pf.burst("shard", 0xb08a72, x, y, 8, { z: 0.35 });
        return;
      }
      case "wind": {
        this.host.spawnRing(x, y, color, r, 0.3, 0.8);
        this.host.fxSprites.spawnTwirl(x, y, r, color);
        this.host.skillFx.spawnSigil(x, y, r * 0.9, "star", color, 0.65, {
          alpha: 0.8,
        });
        this.host.pf.burst("spark", color, x, y, 12, { z: 0.4 });
        return;
      }
      case "crescent":
      case "blades": {
        this.host.spawnRing(x, y, color, r, 0.28, 0.85);
        this.host.fxSprites.spawnTwirl(x, y, r, color);
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI * 2 * i) / 4;
          this.host.fxSprites.spawnSlash(
            x + Math.cos(a) * r * 0.4,
            y + Math.sin(a) * r * 0.4,
            screenAngle(Math.cos(a), Math.sin(a)),
            color,
            r * 0.85,
            {
              key:
                impactStyle === "crescent"
                  ? "fx-slash-crescent"
                  : "fx-slash-dual",
              duration: 0.18,
              spinDeg: 64,
            },
          );
        }
        this.host.pf.burst("spark", color, x, y, 12, { z: 0.4 });
        return;
      }
      case "seraph": {
        this.host.spawnRing(x, y, color, r, 0.35, 0.85);
        this.host.skillFx.spawnSigil(x, y, r, "halo", color, 0.85, {
          alpha: 0.95,
        });
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6;
          this.host.skillFx.spawnBeam(
            x,
            y,
            0.4,
            x + Math.cos(a) * r * 1.06,
            y + Math.sin(a) * r * 1.06,
            0.4,
            0.22,
            color,
            0.4,
            "holy",
          );
        }
        this.host.pf.burst("heal", FX_COLOR.holy, x, y, 12, { z: 0.35 });
        return;
      }
      case "holy-lance": {
        this.host.spawnRing(x, y, color, r, 0.28, 0.8);
        this.host.skillFx.spawnVerticalPillar(
          x,
          y,
          r * 0.4,
          9,
          color,
          0.42,
          "holy",
        );
        this.host.skillFx.spawnSigil(x, y, r * 0.8, "star", color, 0.55, {
          alpha: 0.9,
        });
        this.host.pf.burst("spark", FX_COLOR.holy, x, y, 12, { z: 0.45 });
        return;
      }
      case "ice-lance": {
        this.host.spawnRing(x, y, color, r, 0.3, 0.85);
        this.host.skillFx.spawnSigil(x, y, r, "snowflake", color, 0.8, {
          alpha: 0.9,
        });
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8;
          this.host.skillFx.spawnEffectImage(
            "fx-sig-body-ice-spike",
            x + Math.cos(a) * r * 0.6,
            y + Math.sin(a) * r * 0.6,
            0.04,
            {
              tint: 0x8fe8ff,
              blendAdd: true,
              scaleX: Math.max(0.5, r * 0.16),
              scaleY: Math.max(0.65, r * 0.22),
              dur: 0.55,
              originY: 0.94,
              rotation: ((i % 3) - 1) * 0.18,
              fadeIn: 0.04,
            },
          );
        }
        this.host.pf.burst("ice", FX_COLOR.ice, x, y, 16, { z: 0.35 });
        return;
      }
      default: {
        this.host.spawnRing(x, y, color, r, 0.26, 0.75);
        this.host.spawnBurst(x, y, color, 0.3, r * 1.1, 0.32, 0.85);
        this.host.pf.burst("ember", color, x, y, big ? 14 : 8, { z: 0.4 });
        this.host.pf.burst("spark", FX_COLOR.fireHot, x, y, big ? 12 : 6, {
          z: 0.4,
        });
        this.host.pf.burst("shard", color, x, y, big ? 6 : 3, { z: 0.35 });
        if (this.host.art.isV2) {
          this.host.fxSprites.spawnExplosion(x, y, r, color, slowPct);
          if (slowPct <= 0) {
            this.host.pf.burst("flame", FX_COLOR.fire, x, y, big ? 5 : 3, {
              z: 0.35,
            });
          }
        }
        if (big) {
          this.host.requestHitStop(0.05);
          this.host.shake(80, 0.006);
        }
      }
    }
  }
}
