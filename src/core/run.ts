/**
 * 单局状态与派生数值（纯逻辑）。
 */
import {
  getClass,
  type ClassDef,
  type ClassId,
  type SkillDef,
} from "./classes";
import { Rng } from "./rng";

export interface Modifiers {
  damageMul: number;
  attackSpeedMul: number;
  moveSpeedMul: number;
  maxHpMul: number;
  critChance: number;
  critDmgMul: number;
  pickupMul: number;
  xpMul: number;
  areaMul: number;
  cooldownMul: number;
  regen: number;
  skillDmgMul: number;
  /** 受到伤害倍率（越低越肉） */
  damageTakenMul: number;
}

export function createModifiers(): Modifiers {
  return {
    damageMul: 1,
    attackSpeedMul: 1,
    moveSpeedMul: 1,
    maxHpMul: 1,
    critChance: 0.05,
    critDmgMul: 2,
    pickupMul: 1,
    xpMul: 1,
    areaMul: 1,
    cooldownMul: 1,
    regen: 0,
    skillDmgMul: 1,
    damageTakenMul: 1,
  };
}

export interface RunState {
  seed: number;
  rng: Rng;
  classDef: ClassDef;
  time: number;
  level: number;
  xp: number;
  xpToNext: number;
  gold: number;
  kills: number;
  baseHp: number;
  maxHp: number;
  hp: number;
  shield: number;
  /** 护盾剩余秒数 */
  shieldTimer: number;
  resource: number;
  modifiers: Modifiers;
  cardStacks: Record<string, number>;
  pendingLevelUps: number;
  /** 已学会的可学习技能 id（每职业最多 2 个） */
  learnedSkills: string[];
  /** 可学习技能的剩余冷却（秒），键为技能 id */
  skillCooldowns: Record<string, number>;
  /** 冲刺冷却（秒）；dashCdMax 由 modifiers.cooldownMul 推导 */
  dashCooldown: number;
  /** 冲刺无敌 / 受击保护剩余秒数 */
  invuln: number;
  /** 大招冷却（秒） */
  ultCooldown: number;
  /** 大招增益剩余时间（秒） */
  ultTimer: number;
}

/** 从 level 升到 level+1 所需经验 */
export function xpForLevel(level: number): number {
  const n = Math.max(0, level - 1);
  return Math.floor(8 + 6 * n + 1.6 * n * n);
}

export const DASH_COOLDOWN = 2.2;
/** 牧师神圣能量的自动积累间隔（秒） */
export const PRIEST_RESOURCE_INTERVAL = 1.5;

export function createRun(classId: ClassId, seed = 20261223): RunState {
  const classDef = getClass(classId);
  const modifiers = createModifiers();
  applyClassPassive(classDef, modifiers);
  const baseHp = classDef.baseHp;
  const maxHp = Math.round(baseHp * modifiers.maxHpMul);
  return {
    seed,
    rng: new Rng(seed),
    classDef,
    time: 0,
    level: 1,
    xp: 0,
    xpToNext: xpForLevel(1),
    gold: 0,
    kills: 0,
    baseHp,
    maxHp,
    hp: maxHp,
    shield: 0,
    shieldTimer: 0,
    resource: 0,
    modifiers,
    cardStacks: {},
    pendingLevelUps: 0,
    learnedSkills: [],
    skillCooldowns: {},
    dashCooldown: 0,
    invuln: 0,
    ultCooldown: 0,
    ultTimer: 0,
  };
}

/** 职业被动（写进 Modifiers） */
export function applyClassPassive(def: ClassDef, mods: Modifiers): void {
  switch (def.id) {
    case "warrior":
      mods.damageTakenMul *= 0.85;
      break;
    case "paladin":
      mods.damageTakenMul *= 0.92;
      break;
    case "mage":
      mods.areaMul *= 1.1;
      break;
    case "hunter":
      mods.critChance += 0.08;
      break;
    case "rogue":
      mods.critDmgMul += 0.25;
      break;
    case "priest":
      mods.regen += 0.6;
      break;
  }
}

/** 重新计算最大生命；上限提高时当前生命同步增加相同数值 */
export function recalcMaxHp(run: RunState): void {
  const next = Math.round(run.baseHp * run.modifiers.maxHpMul);
  const delta = next - run.maxHp;
  run.maxHp = next;
  if (delta > 0) run.hp += delta;
  run.hp = Math.max(1, Math.min(run.hp, run.maxHp));
}

export function heal(run: RunState, amount: number): void {
  if (amount <= 0) return;
  run.hp = Math.min(run.maxHp, run.hp + amount);
}

/** 增加经验并结算连续升级；返回本次升了几级 */
export function addXp(run: RunState, rawAmount: number): number {
  if (rawAmount <= 0) return 0;
  run.xp += rawAmount * run.modifiers.xpMul;
  let gained = 0;
  while (run.xp >= run.xpToNext) {
    run.xp -= run.xpToNext;
    run.level += 1;
    run.xpToNext = xpForLevel(run.level);
    // 每次升级：基础生命 +3、回复 5% 最大生命
    run.baseHp += 3;
    recalcMaxHp(run);
    heal(run, run.maxHp * 0.05);
    run.pendingLevelUps += 1;
    gained += 1;
  }
  return gained;
}

export function moveSpeedOf(run: RunState): number {
  return run.classDef.moveSpeed * run.modifiers.moveSpeedMul;
}

/** 大招增益：攻速倍率 */
export function ultAttackSpeedMul(run: RunState): number {
  if (run.ultTimer <= 0) return 1;
  if (run.classDef.id === "hunter") return 1.8;
  if (run.classDef.id === "rogue") return 1.7;
  return 1;
}

/** 大招增益：暴击率加成 */
export function ultCritBonus(run: RunState): number {
  if (run.ultTimer <= 0) return 0;
  if (run.classDef.id === "hunter") return 0.15;
  if (run.classDef.id === "rogue") return 0.1;
  return 0;
}

/** 大招增益：伤害倍率 */
export function ultDamageMul(run: RunState): number {
  if (run.ultTimer <= 0) return 1;
  if (run.classDef.id === "paladin") return 1.5;
  return 1;
}

/** 大招增益：受伤倍率（盾墙） */
export function ultDamageTakenMul(run: RunState): number {
  if (run.ultTimer > 0 && run.classDef.id === "warrior") return 0.3;
  return 1;
}

/** 大招增益：每秒额外回复 */
export function ultRegenPerSec(run: RunState): number {
  if (run.ultTimer <= 0) return 0;
  if (run.classDef.id === "paladin") return run.maxHp * 0.02;
  return 0;
}

/** 初始技能实际攻击间隔（秒） */
export function attackIntervalOf(run: RunState, skill: SkillDef): number {
  return (
    skill.cooldown / (run.modifiers.attackSpeedMul * ultAttackSpeedMul(run))
  );
}

/** 初始技能的基础伤害（已计入伤害、技能伤害与大招增伤） */
export function skillBaseDamage(run: RunState, skill: SkillDef): number {
  return (
    skill.damage *
    run.modifiers.damageMul *
    run.modifiers.skillDmgMul *
    ultDamageMul(run)
  );
}

/** 受到伤害时的最终倍率 */
export function damageTakenMul(run: RunState): number {
  return run.modifiers.damageTakenMul * ultDamageTakenMul(run);
}

/** 应用一次攻击伤害；先扣护盾再扣血。返回实际扣血量 */
export function applyDamage(run: RunState, rawAmount: number): number {
  const amount = Math.max(0, rawAmount) * damageTakenMul(run);
  let remain = amount;
  if (run.shield > 0) {
    const absorbed = Math.min(run.shield, remain);
    run.shield -= absorbed;
    remain -= absorbed;
  }
  const before = run.hp;
  run.hp = Math.max(0, run.hp - remain);
  return before - run.hp;
}
