/**
 * 技能粒子特效（基于 Phaser 内置粒子系统，零额外依赖）。
 * - 每种预设复用一个 ParticleEmitter，通过 setParticleTint 改颜色
 * - v2 使用 Kenney Particle Pack（CC0）的白色剪影贴图染色 + 柔和烟雾/刀星/火舌；legacy 沿用旧程序化贴图
 */

import Phaser from "phaser";

export type ParticlePreset =
  | "spark"
  | "ember"
  | "shard"
  | "smoke"
  | "ice"
  | "heal"
  | "trail"
  | "flame"
  | "pollen"
  | "dust";

export interface ParticleProjector {
  (x: number, y: number, z?: number): { x: number; y: number };
}

interface PresetConfig {
  texture: string;
  speedMin: number;
  speedMax: number;
  lifeMin: number;
  lifeMax: number;
  scaleStart: number;
  scaleEnd: number;
  alphaStart: number;
  alphaEnd: number;
  gravityY: number;
  blend: Phaser.BlendModes;
  maxParticles: number;
  rotate?: { min: number; max: number };
}

const NORMAL_BLEND = Phaser.BlendModes.NORMAL;
const ADD_BLEND = Phaser.BlendModes.ADD;

const PRESETS_LEGACY: Record<ParticlePreset, PresetConfig> = {
  spark: {
    texture: "fx-particle",
    speedMin: 80,
    speedMax: 240,
    lifeMin: 180,
    lifeMax: 340,
    scaleStart: 0.72,
    scaleEnd: 0,
    alphaStart: 0.95,
    alphaEnd: 0,
    gravityY: 140,
    blend: ADD_BLEND,
    maxParticles: 160,
  },
  ember: {
    texture: "fx-particle",
    speedMin: 16,
    speedMax: 70,
    lifeMin: 420,
    lifeMax: 820,
    scaleStart: 0.55,
    scaleEnd: 0,
    alphaStart: 0.85,
    alphaEnd: 0,
    gravityY: -60,
    blend: ADD_BLEND,
    maxParticles: 110,
  },
  shard: {
    texture: "fx-shard",
    speedMin: 90,
    speedMax: 270,
    lifeMin: 280,
    lifeMax: 520,
    scaleStart: 0.85,
    scaleEnd: 0.2,
    alphaStart: 1,
    alphaEnd: 0,
    gravityY: 420,
    blend: NORMAL_BLEND,
    maxParticles: 90,
    rotate: { min: 140, max: 420 },
  },
  smoke: {
    texture: "fx-particle",
    speedMin: 22,
    speedMax: 85,
    lifeMin: 380,
    lifeMax: 700,
    scaleStart: 1.7,
    scaleEnd: 0.35,
    alphaStart: 0.42,
    alphaEnd: 0,
    gravityY: -12,
    blend: NORMAL_BLEND,
    maxParticles: 60,
  },
  ice: {
    texture: "fx-shard",
    speedMin: 30,
    speedMax: 120,
    lifeMin: 520,
    lifeMax: 900,
    scaleStart: 0.72,
    scaleEnd: 0.2,
    alphaStart: 0.95,
    alphaEnd: 0,
    gravityY: 70,
    blend: ADD_BLEND,
    maxParticles: 110,
    rotate: { min: 30, max: 130 },
  },
  heal: {
    texture: "fx-particle",
    speedMin: 14,
    speedMax: 46,
    lifeMin: 520,
    lifeMax: 900,
    scaleStart: 0.62,
    scaleEnd: 0,
    alphaStart: 0.9,
    alphaEnd: 0,
    gravityY: -95,
    blend: ADD_BLEND,
    maxParticles: 80,
  },
  trail: {
    texture: "fx-particle",
    speedMin: 3,
    speedMax: 18,
    lifeMin: 140,
    lifeMax: 260,
    scaleStart: 0.55,
    scaleEnd: 0,
    alphaStart: 0.8,
    alphaEnd: 0,
    gravityY: 0,
    blend: ADD_BLEND,
    maxParticles: 160,
  },
  flame: {
    texture: "fx-particle",
    speedMin: 20,
    speedMax: 60,
    lifeMin: 220,
    lifeMax: 400,
    scaleStart: 0.6,
    scaleEnd: 0,
    alphaStart: 0.9,
    alphaEnd: 0,
    gravityY: -40,
    blend: ADD_BLEND,
    maxParticles: 80,
  },
  pollen: {
    texture: "fx-particle",
    speedMin: 6,
    speedMax: 26,
    lifeMin: 760,
    lifeMax: 1400,
    scaleStart: 0.42,
    scaleEnd: 0.08,
    alphaStart: 0.55,
    alphaEnd: 0,
    gravityY: -10,
    blend: ADD_BLEND,
    maxParticles: 60,
  },
  dust: {
    texture: "fx-particle",
    speedMin: 8,
    speedMax: 34,
    lifeMin: 620,
    lifeMax: 1100,
    scaleStart: 0.5,
    scaleEnd: 1.15,
    alphaStart: 0.22,
    alphaEnd: 0,
    gravityY: -6,
    blend: NORMAL_BLEND,
    maxParticles: 48,
  },
};

const PRESETS_V2: Record<ParticlePreset, PresetConfig> = {
  spark: {
    texture: "fx-vfx-spark",
    speedMin: 90,
    speedMax: 260,
    lifeMin: 180,
    lifeMax: 340,
    scaleStart: 0.16,
    scaleEnd: 0.02,
    alphaStart: 0.95,
    alphaEnd: 0,
    gravityY: 140,
    blend: ADD_BLEND,
    maxParticles: 160,
  },
  ember: {
    texture: "fx-vfx-glow",
    speedMin: 16,
    speedMax: 70,
    lifeMin: 420,
    lifeMax: 820,
    scaleStart: 0.14,
    scaleEnd: 0.01,
    alphaStart: 0.85,
    alphaEnd: 0,
    gravityY: -60,
    blend: ADD_BLEND,
    maxParticles: 110,
  },
  shard: {
    texture: "fx-vfx-shard",
    speedMin: 90,
    speedMax: 270,
    lifeMin: 260,
    lifeMax: 480,
    scaleStart: 0.15,
    scaleEnd: 0.03,
    alphaStart: 1,
    alphaEnd: 0,
    gravityY: 380,
    blend: ADD_BLEND,
    maxParticles: 90,
    rotate: { min: 140, max: 420 },
  },
  smoke: {
    texture: "fx-vfx-smoke",
    speedMin: 20,
    speedMax: 75,
    lifeMin: 420,
    lifeMax: 760,
    scaleStart: 0.28,
    scaleEnd: 0.68,
    alphaStart: 0.36,
    alphaEnd: 0,
    gravityY: -14,
    blend: NORMAL_BLEND,
    maxParticles: 64,
    rotate: { min: -40, max: 40 },
  },
  ice: {
    texture: "fx-vfx-shard",
    speedMin: 30,
    speedMax: 120,
    lifeMin: 520,
    lifeMax: 900,
    scaleStart: 0.16,
    scaleEnd: 0.03,
    alphaStart: 0.95,
    alphaEnd: 0,
    gravityY: 70,
    blend: ADD_BLEND,
    maxParticles: 110,
    rotate: { min: 30, max: 130 },
  },
  heal: {
    texture: "fx-vfx-star",
    speedMin: 14,
    speedMax: 46,
    lifeMin: 520,
    lifeMax: 900,
    scaleStart: 0.22,
    scaleEnd: 0.03,
    alphaStart: 0.92,
    alphaEnd: 0,
    gravityY: -95,
    blend: ADD_BLEND,
    maxParticles: 80,
  },
  trail: {
    texture: "fx-vfx-glow",
    speedMin: 3,
    speedMax: 18,
    lifeMin: 150,
    lifeMax: 280,
    scaleStart: 0.11,
    scaleEnd: 0,
    alphaStart: 0.8,
    alphaEnd: 0,
    gravityY: 0,
    blend: ADD_BLEND,
    maxParticles: 160,
  },
  flame: {
    texture: "fx-vfx-flame",
    speedMin: 25,
    speedMax: 85,
    lifeMin: 220,
    lifeMax: 420,
    scaleStart: 0.3,
    scaleEnd: 0.05,
    alphaStart: 0.9,
    alphaEnd: 0,
    gravityY: -40,
    blend: ADD_BLEND,
    maxParticles: 110,
    rotate: { min: -25, max: 25 },
  },
  pollen: {
    texture: "fx-vfx-glow",
    speedMin: 6,
    speedMax: 28,
    lifeMin: 900,
    lifeMax: 1700,
    scaleStart: 0.1,
    scaleEnd: 0.015,
    alphaStart: 0.5,
    alphaEnd: 0,
    gravityY: -12,
    blend: ADD_BLEND,
    maxParticles: 64,
  },
  dust: {
    texture: "fx-vfx-smoke",
    speedMin: 8,
    speedMax: 36,
    lifeMin: 700,
    lifeMax: 1250,
    scaleStart: 0.13,
    scaleEnd: 0.32,
    alphaStart: 0.2,
    alphaEnd: 0,
    gravityY: -8,
    blend: NORMAL_BLEND,
    maxParticles: 48,
    rotate: { min: -24, max: 24 },
  },
};

export interface BurstOptions {
  /** 高度（世界 z），默认 0.3 */
  z?: number;
  /** 屏幕方向角（度，0 = 向右，顺时针）；省略则全向爆发 */
  angle?: number;
  /** 方向角两侧扩散范围（度），默认 45 */
  spread?: number;
}

export class ParticleFx {
  private readonly emitters = new Map<
    ParticlePreset,
    Phaser.GameObjects.Particles.ParticleEmitter
  >();
  private readonly presets: Record<ParticlePreset, PresetConfig>;

  constructor(
    scene: Phaser.Scene,
    private readonly project: ParticleProjector,
    useV2Textures = true,
  ) {
    this.scene = scene;
    this.presets = useV2Textures ? PRESETS_V2 : PRESETS_LEGACY;
  }

  private readonly scene: Phaser.Scene;

  private get(
    preset: ParticlePreset,
  ): Phaser.GameObjects.Particles.ParticleEmitter {
    let emitter = this.emitters.get(preset);
    if (!emitter) {
      const cfg = this.presets[preset];
      emitter = this.scene.add.particles(0, 0, cfg.texture, {
        emitting: false,
        quantity: 1,
        speed: { min: cfg.speedMin, max: cfg.speedMax },
        angle: { min: 0, max: 360 },
        lifespan: { min: cfg.lifeMin, max: cfg.lifeMax },
        scale: { start: cfg.scaleStart, end: cfg.scaleEnd },
        alpha: { start: cfg.alphaStart, end: cfg.alphaEnd },
        gravityY: cfg.gravityY,
        rotate: cfg.rotate,
        blendMode: cfg.blend,
        maxParticles: cfg.maxParticles,
      });
      emitter.setDepth(2500);
      this.emitters.set(preset, emitter);
    }
    return emitter;
  }

  /** 在世界坐标 (wx, wy) 处爆发 count 个粒子；可选方向角用于扇形喷射 */
  burst(
    preset: ParticlePreset,
    color: number,
    wx: number,
    wy: number,
    count: number,
    opts: BurstOptions = {},
  ): void {
    if (count <= 0) return;
    const p = this.project(wx, wy, opts.z ?? 0.3);
    const emitter = this.get(preset);
    emitter.setParticleTint(color);
    // angle 以 { min, max } 初始化（EmitterOp 随机区间方法）：直接改端点。
    const angleOp = emitter.ops.angle;
    if (opts.angle !== undefined) {
      const spread = opts.spread ?? 45;
      angleOp.start = opts.angle - spread / 2;
      angleOp.end = opts.angle + spread / 2;
    } else {
      angleOp.start = 0;
      angleOp.end = 360;
    }
    emitter.explode(count, p.x, p.y);
  }

  /** 在世界坐标处发射单个粒子（用于弹道拖尾、持续光环） */
  emit(
    preset: ParticlePreset,
    color: number,
    wx: number,
    wy: number,
    wz = 0.55,
  ): void {
    const p = this.project(wx, wy, wz);
    const emitter = this.get(preset);
    emitter.setParticleTint(color);
    emitter.ops.angle.start = 0;
    emitter.ops.angle.end = 360;
    emitter.emitParticleAt(p.x, p.y, 1);
  }

  destroy(): void {
    for (const emitter of this.emitters.values()) emitter.destroy();
    this.emitters.clear();
  }
}
