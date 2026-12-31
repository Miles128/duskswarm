/**
 * 音乐动态强度与音效映射（纯逻辑，不依赖 DOM / WebAudio，可被 Vitest 直接覆盖）。
 * 音乐分层（探索 / 战斗 / 精英）的目标强度完全由这里根据局内状态推导。
 */
import { BALANCE } from "./balance";
import type { ClassId, SkillKind } from "./classes";

export type AudioMode = "start" | "playing" | "levelup" | "paused" | "dead";

export interface MusicIntensityInput {
  mode: AudioMode;
  /** 局内时间（秒） */
  time: number;
  /** 玩家 8 格内活跃敌人数 */
  nearEnemies: number;
  /** 当前连杀数 */
  combo: number;
  /** 场上是否有存活精英 */
  eliteAlive: boolean;
  /** Boss 阶段（预留；当前没有 Boss 系统） */
  boss?: boolean;
}

export interface MusicIntensity {
  /** 战斗层目标强度 0..1 */
  combat: number;
  /** 精英层目标强度 0..1 */
  elite: number;
  /** 是否处于 Boss 阶段 */
  boss: boolean;
  /** 后期平和度 0..1（开局后段线性升高，用于收敛鼓点密度与音高） */
  calm: number;
}

export const MUSIC_COMBAT_START_TIME = BALANCE.audio.musicCombatStartTime;
export const MUSIC_COMBAT_FULL_TIME = BALANCE.audio.musicCombatFullTime;
export const COMBO_ELITE_THRESHOLD = BALANCE.audio.comboEliteThreshold;
/** 后期平和段起始（秒）：此前保持原编曲 */
export const MUSIC_CALM_START_TIME = BALANCE.audio.musicCalmStartTime;
/** 后期平和段完全生效（秒） */
export const MUSIC_CALM_FULL_TIME = BALANCE.audio.musicCalmFullTime;

const KICK_STEPS = [0, 8] as const;
const KICK_CALM_STEPS = [0] as const;
const SNARE_STEPS = [4, 12] as const;
const SHAKER_STEPS = [2, 6, 10, 14] as const;
const RUN_BASS_STEPS = [0, 2, 4, 6, 8, 10, 12, 14] as const;
const CALM_BASS_STEPS = [0, 8] as const;
const ELITE_TOM_STEPS = [2, 10] as const;
const ELITE_TOM_CALM_STEPS = [0] as const;
// 精英层十六分踩镲：落在所有奇数步
const ELITE_HAT_STEPS = [1, 3, 5, 7, 9, 11, 13, 15] as const;

export interface CombatPercussion {
  kickSteps: readonly number[];
  kickGain: number;
  ghostKick: boolean;
  snareSteps: readonly number[];
  snareGain: number;
  hatSteps: readonly number[];
  hatGain: number;
  tomFill: boolean;
  bassSteps: readonly number[];
  bassGain: number;
}

export interface ElitePercussion {
  hatSteps: readonly number[];
  hatGain: number;
  tomSteps: readonly number[];
  tomGain: number;
  stabGain: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 后期平和度：5 分钟起线性升高，7 分钟完全进入平和段 */
export function calmLevel(time: number): number {
  if (!Number.isFinite(time)) return 0;
  const t = Math.max(0, time);
  return clamp01(
    (t - MUSIC_CALM_START_TIME) /
      (MUSIC_CALM_FULL_TIME - MUSIC_CALM_START_TIME),
  );
}

/**
 * 战斗层打击乐编配（纯函数）：随 calm 降低鼓点密度——后期去掉军鼓、沙锤、
 * 十六分低鼓过门与密集贝斯，只留稀疏底鼓和半拍贝斯（音高不变）。
 */
export function combatPercussion(calm: number): CombatPercussion {
  const c = clamp01(calm);
  return {
    kickSteps: c >= 0.75 ? KICK_CALM_STEPS : KICK_STEPS,
    kickGain: lerp(0.55, 0.24, c),
    ghostKick: c < 0.5,
    snareSteps: c < 0.5 ? SNARE_STEPS : [],
    snareGain: lerp(0.15, 0, c),
    hatSteps: c < 0.5 ? SHAKER_STEPS : [],
    hatGain: lerp(0.045, 0.015, c),
    tomFill: c < 0.5,
    bassSteps: c < 0.5 ? RUN_BASS_STEPS : CALM_BASS_STEPS,
    bassGain: lerp(0.13, 0.07, c),
  };
}

/**
 * 精英层打击乐编配（纯函数）：后期移除十六分踩镲，
 * 低鼓改为每小节单拍（音高不变）。
 */
export function elitePercussion(calm: number): ElitePercussion {
  const c = clamp01(calm);
  return {
    hatSteps: c < 0.4 ? ELITE_HAT_STEPS : [],
    hatGain: lerp(0.065, 0.015, c),
    tomSteps: c >= 0.75 ? ELITE_TOM_CALM_STEPS : ELITE_TOM_STEPS,
    tomGain: lerp(0.2, 0.09, c),
    stabGain: lerp(0.075, 0.04, c),
  };
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

/**
 * 探索层之上的战斗强度：
 * - 10 秒前恒为 0；10–15 秒线性淡入
 * - 15 秒后才开始跟随近身敌人密度（保留 0.2 底噪脉冲）
 * - 6 格内无敌人为 0；12 只达到 0.7；30 只及以上为 1.0
 */
export function combatIntensity(time: number, nearEnemies: number): number {
  if (!Number.isFinite(time) || !Number.isFinite(nearEnemies)) return 0;
  const t = Math.max(0, time);
  const gate = clamp01(
    (t - MUSIC_COMBAT_START_TIME) /
      (MUSIC_COMBAT_FULL_TIME - MUSIC_COMBAT_START_TIME),
  );
  if (gate <= 0) return 0;
  const near = Math.max(0, nearEnemies);
  let density: number;
  if (near <= 6) density = 0;
  else if (near < 12) density = ((near - 6) / 6) * 0.7;
  else if (near < 30) density = 0.7 + ((near - 12) / 18) * 0.3;
  else density = 1;
  return clamp01(Math.max(0.2 * gate, density * gate));
}

/** 精英层目标强度：精英在场至少 0.85；25 连杀起从 0.5 逐渐升到 1.0 */
export function eliteIntensity(combo: number, eliteAlive: boolean): number {
  let v = eliteAlive ? 0.85 : 0;
  if (!Number.isFinite(combo)) return clamp01(v);
  if (combo >= COMBO_ELITE_THRESHOLD) {
    v = Math.max(v, Math.min(1, 0.5 + (combo - COMBO_ELITE_THRESHOLD) * 0.01));
  }
  return clamp01(v);
}

/** 根据局内状态计算三层音乐的混合目标 */
export function musicIntensity(input: MusicIntensityInput): MusicIntensity {
  if (input.mode !== "playing") {
    return { combat: 0, elite: 0, boss: false, calm: 0 };
  }
  const calm = calmLevel(input.time);
  if (input.boss) return { combat: 1, elite: 1, boss: true, calm };
  return {
    combat: combatIntensity(input.time, input.nearEnemies),
    elite: eliteIntensity(input.combo, input.eliteAlive),
    boss: false,
    calm,
  };
}

/** 各界面状态下局内音乐的整体压低系数（ducking） */
export function musicDuck(mode: AudioMode): number {
  switch (mode) {
    case "playing":
      return 1;
    case "levelup":
      return 0.55;
    case "paused":
      return 0.35;
    case "dead":
      return 0.45;
    case "start":
      return 1;
  }
}

/** 音效类型（程序化合成配方名） */
export type SkillSfxKind =
  | "melee"
  | "fire"
  | "ice"
  | "holy"
  | "shadow"
  | "arrow"
  | "shield"
  | "dash"
  | "lightning";

/** 初始技能 / 大招默认音色：按职业映射 */
export function classStartSfx(classId: ClassId): SkillSfxKind {
  switch (classId) {
    case "warrior":
      return "melee";
    case "mage":
      return "fire";
    case "hunter":
      return "arrow";
    case "rogue":
      return "melee";
    case "priest":
      return "holy";
    case "paladin":
      return "holy";
    case "shaman":
      return "lightning";
    case "demon-hunter":
      return "melee";
    case "monk":
      return "melee";
  }
}

/** 可学习技能音色：按效果类型与词条推导 */
export function learnableSfx(def: {
  kind: SkillKind;
  id?: string;
  classId?: string;
  slow?: number;
  dotDps?: number;
  count?: number;
}): SkillSfxKind {
  if (
    def.id === "thunder-chain" ||
    def.id === "arc-chain" ||
    def.id === "thunder-beam"
  )
    return "lightning";
  if (def.id === "magma-totem" || def.id === "immolation-aura") return "fire";
  if (def.id === "eye-beam") return "fire";
  if (
    def.id === "earthquake" ||
    def.id === "glaive-toss" ||
    def.id === "warglaive-sweep" ||
    def.id === "crushing-blow" ||
    def.id === "whirl-kick" ||
    def.id === "palm-wave" ||
    def.id === "chi-burst"
  )
    return "melee";
  if (def.id === "storm-orb") return "lightning";
  if (def.id === "meteor") return "fire";
  if (def.id === "blade-ring") return "melee";
  if (def.id === "holy-fan") return "holy";
  if (def.id === "holy-surge") return "holy";
  if (
    def.id === "smoke-bomb" ||
    def.id === "venom-spray" ||
    def.id === "vanish" ||
    def.id === "shadow-whip" ||
    def.id === "devouring-plague"
  )
    return "shadow";
  if (def.id === "flame-volley" || def.id === "explosive-shot") return "fire";
  if (
    def.id === "sword-wave" ||
    def.id === "thunderclap" ||
    def.id === "eviscerate" ||
    def.id === "slice-and-dice" ||
    def.id === "blood-edge" ||
    def.id === "hunter-backlash" ||
    def.id === "rogue-backlash"
  )
    return "melee";
  if (def.id === "shadow-blast") return "shadow";
  if (def.id === "consecration-wave") return "holy";
  if (def.id === "hammer-toss") return "holy";
  if (def.id === "arcane-beam" || def.id === "seismic-rend")
    return def.id === "seismic-rend" ? "melee" : "lightning";
  if (
    def.id === "shadow-cross" ||
    def.id === "shadow-word-pain" ||
    def.id === "serpent-sting"
  )
    return "shadow";
  if (
    def.id === "holy-beacon" ||
    def.id === "holy-lance" ||
    def.id === "sacred-halo" ||
    def.id === "seraph-orbit" ||
    def.id === "judgement"
  )
    return "holy";
  if (
    def.id === "sword-fall" ||
    def.id === "fan-of-knives" ||
    def.id === "blade-dance"
  )
    return "melee";
  if (def.id === "wind-piercer" || def.id === "piercing-shot") return "arrow";
  if (def.id === "volley" || def.id === "hunter-net" || def.id === "multi-shot")
    return "arrow";
  if (def.kind === "shield" || def.id === "shield-bash") return "shield";
  if (def.id === "avengers-shield") return "shield";
  if (def.kind === "dash") return "dash";
  if ((def.slow ?? 0) > 0) return "ice";
  if ((def.dotDps ?? 0) > 0) return "shadow";
  if ((def.count ?? 1) > 1) return "arrow";
  if (def.classId === "mage") return "fire";
  if (def.classId === "paladin" || def.classId === "priest") return "holy";
  if (def.kind === "nova") return "melee";
  return "arrow";
}
