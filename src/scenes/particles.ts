/**
 * 技能粒子特效（基于 Phaser 内置粒子系统，零额外依赖）。
 * - 每种预设（spark / ember / shard / smoke / ice / heal / trail）复用一个 ParticleEmitter
 * - 发射前通过 setParticleTint 改颜色、直接改 ops.angle 的区间端点改方向；已发射的粒子各自保留颜色与速度
 * - 世界坐标经 project 投影到与场景精灵一致的屏幕坐标；粒子统一深度 2500（单位之上、飘字之下）
 */
import Phaser from "phaser";

export type ParticlePreset =
  "spark" | "ember" | "shard" | "smoke" | "ice" | "heal" | "trail";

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

const PRESETS: Record<ParticlePreset, PresetConfig> = {
  // 快速飞溅的亮火星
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
    blend: Phaser.BlendModes.ADD,
    maxParticles: 160,
  },
  // 缓慢上升的光点 / 余烬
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
    blend: Phaser.BlendModes.ADD,
    maxParticles: 110,
  },
  // 带旋转的碎片 / 火花块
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
    blend: Phaser.BlendModes.NORMAL,
    maxParticles: 90,
    rotate: { min: 140, max: 420 },
  },
  // 尘土 / 旋风 / 冲刺残烟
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
    blend: Phaser.BlendModes.NORMAL,
    maxParticles: 60,
  },
  // 冰晶碎片（下落较慢）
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
    blend: Phaser.BlendModes.ADD,
    maxParticles: 110,
    rotate: { min: 30, max: 130 },
  },
  // 治疗 / 圣光上升粒子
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
    blend: Phaser.BlendModes.ADD,
    maxParticles: 80,
  },
  // 弹道拖尾（短命小光点）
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
    blend: Phaser.BlendModes.ADD,
    maxParticles: 160,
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

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly project: ParticleProjector,
  ) {}

  private get(
    preset: ParticlePreset,
  ): Phaser.GameObjects.Particles.ParticleEmitter {
    let emitter = this.emitters.get(preset);
    if (!emitter) {
      const cfg = PRESETS[preset];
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
    // setEmitterAngle 只更新 current，对 { min, max } 区间无效。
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
