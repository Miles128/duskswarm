/**
 * 可学习技能（每个职业 2 个，通过升级卡牌学习），纯数据与状态操作。
 */
import skillsJson from "../data/skills.json";
import type { ClassId, SkillDef } from "./classes";
import type { RunState } from "./run";

export interface LearnableSkillDef extends SkillDef {
  id: string;
  classId: ClassId;
}

const CLASS_IDS: readonly ClassId[] = [
  "warrior",
  "mage",
  "hunter",
  "rogue",
  "priest",
  "paladin",
];
export const LEARNABLE_SKILLS_PER_CLASS = 2;

export const LEARNABLE_SKILLS: readonly LearnableSkillDef[] = (
  skillsJson as unknown as LearnableSkillDef[]
).filter((s) => {
  if (!CLASS_IDS.includes(s.classId))
    throw new Error(`技能 ${s.id}: 未知职业 ${String(s.classId)}`);
  if (!s.id || s.id.startsWith("skill-"))
    throw new Error(`技能 id 非法: ${String(s.id)}`);
  if (!(s.cooldown >= 2)) throw new Error(`技能 ${s.id}: 冷却应 >= 2 秒`);
  if (!(s.damage >= 0)) throw new Error(`技能 ${s.id}: 伤害非法`);
  return true;
});

const BY_ID = new Map<string, LearnableSkillDef>(
  LEARNABLE_SKILLS.map((s) => [s.id, s]),
);
if (BY_ID.size !== LEARNABLE_SKILLS.length)
  throw new Error("可学习技能 id 重复");

for (const cid of CLASS_IDS) {
  const count = LEARNABLE_SKILLS.filter((s) => s.classId === cid).length;
  if (count !== LEARNABLE_SKILLS_PER_CLASS) {
    throw new Error(
      `职业 ${cid} 的可学习技能数量应为 ${LEARNABLE_SKILLS_PER_CLASS}，实际 ${count}`,
    );
  }
}

export function getLearnableSkill(id: string): LearnableSkillDef | undefined {
  return BY_ID.get(id);
}

export function learnableSkillsOf(classId: ClassId): LearnableSkillDef[] {
  return LEARNABLE_SKILLS.filter((s) => s.classId === classId);
}

export function skillCardId(skillId: string): string {
  return `skill-${skillId}`;
}

/** 学会一个新技能；重复学习是空操作（不重置冷却） */
export function learnSkill(run: RunState, skillId: string): void {
  if (!BY_ID.has(skillId)) throw new Error(`未知技能：${skillId}`);
  if (run.learnedSkills.includes(skillId)) return;
  run.learnedSkills.push(skillId);
  run.skillCooldowns[skillId] = 0;
}

/** 可学习技能的实际冷却（受「疾风」卡牌的冷却缩减影响） */
export function skillCooldownTotal(run: RunState, def: SkillDef): number {
  return def.cooldown * run.modifiers.cooldownMul;
}
