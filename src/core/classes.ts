import classesJson from "../data/classes.json";

export type ClassId =
  "warrior" | "mage" | "hunter" | "rogue" | "priest" | "paladin";
export type SkillKind =
  "cone" | "strike" | "projectile" | "nova" | "dash" | "shield";

export interface SkillDef {
  kind: SkillKind;
  name: string;
  desc: string;
  cooldown: number;
  damage: number;
  range: number;
  halfAngle: number;
  projSpeed: number;
  projRadius: number;
  aoeRadius: number;
  critBonus?: number;
  /** 减速倍率（0.4 = 移速降 40%），0 / 省略表示不减速 */
  slow?: number;
  /** 减速持续时间（秒） */
  slowDur?: number;
  /** 持续伤害：每秒伤害（基础值，受增伤修饰器影响） */
  dotDps?: number;
  /** 持续伤害持续时间（秒） */
  dotDur?: number;
  /** 弹道数量（乱射等扇形齐射） */
  count?: number;
  /** 扇形总角度（度） */
  spread?: number;
  /** 冲锋 / 瞬步最大距离（格） */
  distance?: number;
  /** 护盾 / 增益持续时间（秒） */
  duration?: number;
  /** 护盾量：最大生命百分比（0.15 = 15%） */
  shieldPct?: number;
}

export interface ResourceDef {
  name: string;
  max: number;
  finisherName: string;
  finisherDesc: string;
}

export interface UltimateDef {
  name: string;
  desc: string;
  cooldown: number;
  duration: number;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  role: string;
  color: string;
  colorDark: string;
  glyph: string;
  baseHp: number;
  moveSpeed: number;
  passive: { name: string; desc: string };
  startSkill: SkillDef;
  resource: ResourceDef;
  ultimate: UltimateDef;
}

const CLASS_IDS: readonly ClassId[] = [
  "warrior",
  "mage",
  "hunter",
  "rogue",
  "priest",
  "paladin",
];

export const CLASSES: readonly ClassDef[] = (
  classesJson as unknown as ClassDef[]
).filter((c) => {
  if (!CLASS_IDS.includes(c.id))
    throw new Error(`未知职业 id: ${String(c.id)}`);
  if (!(c.startSkill.cooldown > 0))
    throw new Error(`职业 ${c.id}: 冷却必须大于 0`);
  if (!(c.resource.max > 0))
    throw new Error(`职业 ${c.id}: 资源上限必须大于 0`);
  return true;
});

if (CLASSES.length !== CLASS_IDS.length) {
  throw new Error(
    `职业数量不符：期望 ${CLASS_IDS.length}，实际 ${CLASSES.length}`,
  );
}

export function getClass(id: ClassId): ClassDef {
  const def = CLASSES.find((c) => c.id === id);
  if (!def) throw new Error(`未找到职业：${id}`);
  return def;
}

/* ------------------------------------------------------------------ */
/* 职业资源                                                             */
/* ------------------------------------------------------------------ */

export interface MageChargeResult {
  resource: number;
  /** 本次施放是否为强化后的炎爆术 */
  empowered: boolean;
}

/**
 * 法师：施放前判定。充能已满则本次施放强化并清零，否则充能 +1。
 * 例：上限 4，第 1~4 次施放后为 1,2,3,4，第 5 次为强化炎爆并回到 0。
 */
export function consumeMageCharge(
  resource: number,
  max: number,
): MageChargeResult {
  if (resource >= max) return { resource: 0, empowered: true };
  return { resource: Math.min(max, resource + 1), empowered: false };
}

/** 通用资源增长（战士 / 猎人 / 潜行者 / 牧师 / 圣骑士），返回是否已满可放终结技 */
export function gainResource(
  resource: number,
  max: number,
  amount: number,
): { resource: number; full: boolean } {
  const next = Math.min(max, Math.max(0, resource) + Math.max(0, amount));
  return { resource: next, full: next >= max };
}

/** 终结技释放后清零 */
export function resetResource(): number {
  return 0;
}
