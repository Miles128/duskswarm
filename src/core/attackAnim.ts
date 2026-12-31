/**
 * 我方攻击动作阶段模型与武器锚点轨迹（纯逻辑，不依赖 Phaser / DOM）。
 * - 把 8 帧攻击序列映射为「前摇 → 出手/命中 → 收势」非线性时间轴；
 * - 按职业与技能形态选择动作剪辑，缺省回落到基础攻击序列；
 * - 为武器锚点拖尾提供每职业的挥砍半径/扫掠角/双持等参数。
 */

export type AttackClip =
  | "basic"
  | "heavy"
  | "spin"
  | "kick"
  | "throw"
  | "cast"
  | "channel"
  | "melee"
  | "ranged";

export type AttackPhase = "windup" | "active" | "recover";

export interface AttackClipTiming {
  /** 三段归一化时长（相加为 1） */
  windup: number;
  active: number;
  recover: number;
  /** 默认动作时长（秒）；用户传入的 duration 会作为覆盖 */
  duration: number;
  /** 命中发生在 active 段内的进度（0..1） */
  hitProgress: number;
  /** 引导/持续类动作：在动作时长内循环播放出手帧 2..5 */
  loop?: boolean;
}

const CLIP_TIMING: Readonly<Record<AttackClip, AttackClipTiming>> = {
  basic: {
    windup: 0.22,
    active: 0.28,
    recover: 0.5,
    duration: 0.32,
    hitProgress: 0.55,
  },
  heavy: {
    windup: 0.34,
    active: 0.24,
    recover: 0.42,
    duration: 0.46,
    hitProgress: 0.6,
  },
  spin: {
    windup: 0.14,
    active: 0.56,
    recover: 0.3,
    duration: 0.42,
    hitProgress: 0.35,
  },
  kick: {
    windup: 0.2,
    active: 0.28,
    recover: 0.52,
    duration: 0.34,
    hitProgress: 0.55,
  },
  throw: {
    windup: 0.3,
    active: 0.28,
    recover: 0.42,
    duration: 0.38,
    hitProgress: 0.62,
  },
  cast: {
    windup: 0.36,
    active: 0.24,
    recover: 0.4,
    duration: 0.48,
    hitProgress: 0.55,
  },
  channel: {
    windup: 0.1,
    active: 0.8,
    recover: 0.1,
    duration: 0.6,
    hitProgress: 0.3,
    loop: true,
  },
  melee: {
    windup: 0.2,
    active: 0.28,
    recover: 0.52,
    duration: 0.32,
    hitProgress: 0.55,
  },
  ranged: {
    windup: 0.22,
    active: 0.26,
    recover: 0.52,
    duration: 0.34,
    hitProgress: 0.55,
  },
};

/** 每个职业额外观测的剪辑（与 hero-<class>-attack-<clip>.webp 对应） */
const EXTRA_CLIPS_BY_CLASS: Readonly<Record<string, readonly AttackClip[]>> = {
  warrior: ["heavy", "spin"],
  paladin: ["throw", "cast"],
  rogue: ["throw", "spin"],
  hunter: ["melee", "cast"],
  mage: ["cast"],
  priest: ["cast"],
  shaman: ["heavy", "cast"],
  "demon-hunter": ["throw", "cast"],
  monk: ["kick", "cast"],
};

export function extraAttackClipsFor(classId: string): readonly AttackClip[] {
  return EXTRA_CLIPS_BY_CLASS[classId] ?? [];
}

export function hasAttackClip(classId: string, clip: AttackClip): boolean {
  return clip === "basic" || extraAttackClipsFor(classId).includes(clip);
}

const CLIP_FALLBACK: Readonly<Record<AttackClip, readonly AttackClip[]>> = {
  basic: [],
  heavy: ["basic"],
  spin: ["heavy", "basic"],
  kick: ["heavy", "basic"],
  throw: ["cast", "ranged", "basic"],
  cast: ["ranged", "basic"],
  channel: ["cast", "basic"],
  melee: ["heavy", "basic"],
  ranged: ["cast", "basic"],
};

/** 回落到本职业实际存在的最接近剪辑 */
export function resolveAttackClip(
  classId: string,
  clip: AttackClip,
): AttackClip {
  if (hasAttackClip(classId, clip)) return clip;
  for (const alt of CLIP_FALLBACK[clip] ?? ["basic"]) {
    if (hasAttackClip(classId, alt)) return alt;
  }
  return "basic";
}

/** 动作序列文件名（不含 .webp）：基础动作为 hero-<class>-attack，额外剪辑追加 -<clip> */
export function heroAttackSheetName(classId: string, clip: AttackClip): string {
  const base = `hero-${classId}-attack`;
  const resolved = resolveAttackClip(classId, clip);
  return resolved === "basic" ? base : `${base}-${resolved}`;
}

/** 运行时贴图 key（正面/背面分别带 -back） */
export function heroAttackSheetKey(
  classId: string,
  clip: AttackClip,
  backFacing: boolean,
  isV2: boolean,
): string {
  if (!isV2) return `hero-${classId}`;
  const name = heroAttackSheetName(classId, clip);
  return backFacing ? `${name}-back` : name;
}

/** 启动预载用的全部攻击序列表 key（9 职业基础正背 + 所有额外剪辑正背） */
export function allHeroAttackSheetKeys(): string[] {
  const ids = [
    "warrior",
    "paladin",
    "rogue",
    "hunter",
    "mage",
    "priest",
    "shaman",
    "demon-hunter",
    "monk",
  ];
  const keys: string[] = [];
  for (const id of ids) {
    keys.push(`${heroAttackSheetName(id, "basic")}`);
    keys.push(`${heroAttackSheetName(id, "basic")}-back`);
    for (const clip of extraAttackClipsFor(id)) {
      const name = heroAttackSheetName(id, clip);
      keys.push(name, `${name}-back`);
    }
  }
  return keys;
}

export interface AttackClipOptions {
  /** 可覆盖默认时长（秒），会限制在 0.12..0.8 */
  duration?: number;
  classId?: string;
}

export function attackClipDuration(
  clip: AttackClip,
  opts?: AttackClipOptions,
): number {
  const base = CLIP_TIMING[clip]?.duration ?? 0.32;
  const scaled =
    opts?.classId === "monk"
      ? base * 0.9
      : opts?.classId === "warrior"
        ? base * 1.05
        : base;
  if (opts?.duration === undefined) return scaled;
  return Math.max(0.12, Math.min(0.8, opts.duration));
}

export function attackClipTiming(clip: AttackClip): AttackClipTiming {
  return CLIP_TIMING[clip] ?? CLIP_TIMING.basic;
}

/** 命中时刻占整段动作的比例（0..1） */
export function attackHitRatio(clip: AttackClip): number {
  const t = attackClipTiming(clip);
  return Math.max(0, Math.min(1, t.windup + t.active * t.hitProgress));
}

export interface AttackFrameState {
  /** 0..7 的序列帧号 */
  frame: number;
  phase: AttackPhase;
  /** 归一化总进度 0..1 */
  progress: number;
  /** 是否已进入命中判定点（用于命中帧停帧/同步反馈） */
  impact: boolean;
}

/** 将动作时间映射到阶段化帧号并写入复用对象（每帧零分配）：前摇帧 0–1、出手帧 2–5、收势帧 5–7 */
export function attackFrameStateInto(
  elapsed: number,
  duration: number,
  clip: AttackClip,
  out: AttackFrameState,
): AttackFrameState {
  const t = attackClipTiming(clip);
  const dur = Math.max(0.05, duration);
  const raw = Math.max(0, elapsed) / dur;
  if (t.loop) {
    const p = raw % 1;
    out.frame = 2 + Math.min(3, Math.floor(p * 4));
    out.phase = "active";
    out.progress = p;
    out.impact = p >= t.hitProgress;
    return out;
  }
  const p = Math.min(1, raw);
  out.progress = p;
  if (p < t.windup) {
    const local = t.windup > 0 ? p / t.windup : 1;
    out.frame = Math.min(1, Math.floor(local * 2));
    out.phase = "windup";
    out.impact = false;
    return out;
  }
  const activeEnd = Math.min(0.999, t.windup + t.active);
  if (p < activeEnd) {
    const local =
      t.active > 0 ? (p - t.windup) / Math.max(1e-4, activeEnd - t.windup) : 1;
    out.frame = 2 + Math.min(3, Math.floor(local * 4));
    out.phase = "active";
    out.impact = p >= attackHitRatio(clip);
    return out;
  }
  const local =
    t.recover > 0 ? (p - activeEnd) / Math.max(1e-4, 1 - activeEnd) : 1;
  out.frame = 5 + Math.min(2, Math.floor(local * 3));
  out.phase = "recover";
  out.impact = true;
  return out;
}

export function attackFrameState(
  elapsed: number,
  duration: number,
  clip: AttackClip = "basic",
): AttackFrameState {
  return attackFrameStateInto(elapsed, duration, clip, {
    frame: 0,
    phase: "windup",
    progress: 0,
    impact: false,
  });
}

/** 出手阶段进度（0..1）；不在出手段返回 -1（用于武器拖尾仅在挥砍/施法出手时取样） */
export function attackSwingProgress(
  elapsed: number,
  duration: number,
  clip: AttackClip = "basic",
): number {
  const t = attackClipTiming(clip);
  const dur = Math.max(0.05, duration);
  const p = Math.max(0, elapsed) / dur;
  if (t.loop) return p % 1;
  const activeStart = t.windup;
  const activeEnd = Math.min(0.999, t.windup + t.active);
  if (p < activeStart || p >= activeEnd) return -1;
  return (p - activeStart) / Math.max(1e-4, activeEnd - activeStart);
}

/** 基础自动普攻的默认剪辑（萨满近战改用 heavy，避免近战播施法动作） */
export function basicAttackClipFor(classId: string): AttackClip {
  if (classId === "shaman") return "heavy";
  return "basic";
}

const SKILL_CLIP_OVERRIDES: Readonly<Record<string, AttackClip>> = {
  // 战士
  charge: "heavy",
  "seismic-rend": "heavy",
  "sword-wave": "heavy",
  "sword-fall": "heavy",
  thunderclap: "spin",
  // 圣骑士
  judgement: "throw",
  "avengers-shield": "throw",
  "hammer-toss": "heavy",
  consecration: "cast",
  "consecration-wave": "cast",
  "holy-surge": "cast",
  "holy-beacon": "cast",
  "holy-lance": "cast",
  "sacred-halo": "cast",
  // 潜行者
  "fan-of-knives": "throw",
  "smoke-bomb": "throw",
  "rogue-backlash": "throw",
  "blade-dance": "spin",
  "shadow-cross": "throw",
  "slice-and-dice": "basic",
  "blood-edge": "basic",
  eviscerate: "basic",
  // 猎人
  "hunter-backlash": "melee",
  "multi-shot": "ranged",
  "explosive-shot": "ranged",
  "serpent-sting": "ranged",
  "wind-piercer": "ranged",
  "piercing-shot": "ranged",
  "hunter-net": "throw",
  volley: "cast",
  // 法师
  meteor: "cast",
  "arcane-beam": "cast",
  "frost-nova": "cast",
  frostbolt: "ranged",
  "flame-volley": "ranged",
  // 牧师
  "shadow-word-pain": "cast",
  "shadow-whip": "channel",
  // 萨满
  "lightning-bolt": "heavy",
  "thunder-chain": "cast",
  "thunder-beam": "cast",
  "magma-totem": "cast",
  earthquake: "cast",
  "arc-chain": "cast",
  // 恶魔猎手
  "glaive-toss": "throw",
  "eye-beam": "cast",
  "immolation-aura": "cast",
  "fel-rush": "heavy",
  "warglaive-sweep": "heavy",
  // 武僧
  "flying-kick": "kick",
  "whirl-kick": "kick",
  "palm-wave": "cast",
  "chi-burst": "cast",
  "crushing-blow": "heavy",
};

/** 根据职业 + 技能选择动作剪辑，并回落到该职业已渲染的剪辑 */
export function attackClipForSkill(
  classId: string,
  skillId: string,
  kind: string,
  role?: string,
): AttackClip {
  const override = SKILL_CLIP_OVERRIDES[skillId];
  let want: AttackClip;
  if (override) {
    want = override;
  } else if (kind === "projectile") {
    want = classId === "hunter" ? "ranged" : "cast";
  } else if (kind === "beam") {
    want = "cast";
  } else if (kind === "call") {
    want = "cast";
  } else if (kind === "dash") {
    want = classId === "monk" ? "kick" : "heavy";
  } else if (kind === "cone" || kind === "strike") {
    want = classId === "monk" ? "basic" : "heavy";
  } else if (kind === "orbit" || kind === "buff") {
    want = classId === "rogue" ? "spin" : "cast";
  } else if (kind === "nova") {
    want = classId === "warrior" || classId === "rogue" ? "spin" : "cast";
  } else if (role === "burst") {
    want = "heavy";
  } else {
    want = "basic";
  }
  return resolveAttackClip(classId, want);
}

/** 职业大招/终结技的默认剪辑 */
export function ultimateAttackClipFor(classId: string): AttackClip {
  switch (classId) {
    case "warrior":
      return "spin";
    case "paladin":
      return "cast";
    case "rogue":
      return "spin";
    case "hunter":
      return "cast";
    case "mage":
    case "priest":
    case "shaman":
    case "demon-hunter":
    case "monk":
      return "cast";
    default:
      return "basic";
  }
}

/* ------------------------------------------------------------------ */
/* 武器锚点与拖尾参数                                                   */
/* ------------------------------------------------------------------ */

export interface WeaponTrailSpec {
  color: number;
  coreColor: number;
  width: number;
  radius: number;
  /** 扫掠总角度（弧度） */
  sweep: number;
  /** 肩部枢轴相对脚底的屏幕纵向偏移（px） */
  pivotY: number;
  dual: boolean;
  life: number;
}

const WEAPON_TRAIL_BY_CLASS: Readonly<Record<string, WeaponTrailSpec>> = {
  warrior: {
    color: 0xffb067,
    coreColor: 0xffffff,
    width: 12,
    radius: 46,
    sweep: 1.3,
    pivotY: 34,
    dual: false,
    life: 0.16,
  },
  paladin: {
    color: 0xffd166,
    coreColor: 0xfff6d8,
    width: 10,
    radius: 40,
    sweep: 1.1,
    pivotY: 34,
    dual: false,
    life: 0.16,
  },
  rogue: {
    color: 0xc4b5fd,
    coreColor: 0xffffff,
    width: 6,
    radius: 30,
    sweep: 1.05,
    pivotY: 32,
    dual: true,
    life: 0.13,
  },
  hunter: {
    color: 0x7ef0c8,
    coreColor: 0xeafff6,
    width: 5,
    radius: 30,
    sweep: 0.7,
    pivotY: 32,
    dual: false,
    life: 0.12,
  },
  "demon-hunter": {
    color: 0x8be84a,
    coreColor: 0xe8ffd0,
    width: 8,
    radius: 38,
    sweep: 1.4,
    pivotY: 33,
    dual: true,
    life: 0.14,
  },
  monk: {
    color: 0xffb347,
    coreColor: 0xfff0cf,
    width: 9,
    radius: 20,
    sweep: 0.7,
    pivotY: 28,
    dual: false,
    life: 0.12,
  },
  shaman: {
    color: 0x7be0ff,
    coreColor: 0xeaffff,
    width: 7,
    radius: 36,
    sweep: 0.95,
    pivotY: 33,
    dual: false,
    life: 0.14,
  },
  mage: {
    color: 0xb794ff,
    coreColor: 0xf1e8ff,
    width: 7,
    radius: 34,
    sweep: 1.0,
    pivotY: 34,
    dual: false,
    life: 0.14,
  },
  priest: {
    color: 0xffe9a8,
    coreColor: 0xffffff,
    width: 7,
    radius: 34,
    sweep: 0.9,
    pivotY: 34,
    dual: false,
    life: 0.14,
  },
};

export function weaponTrailSpecFor(classId: string): WeaponTrailSpec {
  return (
    WEAPON_TRAIL_BY_CLASS[classId] ?? {
      ...WEAPON_TRAIL_BY_CLASS.warrior,
      color: 0xffd0a0,
    }
  );
}

export interface WeaponAnchor {
  /** 相对角色脚底屏幕位置的偏移（px） */
  x: number;
  y: number;
}

/**
 * 武器锚点：k 为出手阶段进度 0..1，aimAngle 为屏幕角度（0=右、顺时针）。
 * 拖尾围绕肩部枢轴按职业半径/扫掠角旋转，并随锁定目标方向偏转。
 */
export function weaponAnchorAtInto(
  classId: string,
  clip: AttackClip,
  k: number,
  aimAngle: number,
  lane: number,
  out: WeaponAnchor,
): WeaponAnchor {
  const spec = weaponTrailSpecFor(classId);
  const clamped = Math.max(0, Math.min(1, k));
  const arc =
    clip === "spin"
      ? Math.PI * 2
      : clip === "cast"
        ? spec.sweep * 0.28
        : clip === "channel"
          ? spec.sweep * 0.5
          : spec.sweep;
  const dir = lane === 0 ? 1 : -1;
  const laneK = lane === 0 ? clamped : 1 - clamped;
  const theta = aimAngle + (laneK - 0.5) * arc * dir + (lane === 1 ? 0.35 : 0);
  const radius = lane === 0 ? spec.radius : spec.radius * 0.78;
  out.x = Math.cos(theta) * radius;
  out.y = -spec.pivotY + Math.sin(theta) * radius * 0.72;
  return out;
}

export function weaponAnchorAt(
  classId: string,
  clip: AttackClip,
  k: number,
  aimAngle: number,
  lane = 0,
): WeaponAnchor {
  return weaponAnchorAtInto(classId, clip, k, aimAngle, lane, { x: 0, y: 0 });
}
