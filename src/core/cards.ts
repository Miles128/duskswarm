/**
 * 升级三选一卡池（纯逻辑）。
 */
import type { RunState } from "./run";
import { heal, recalcMaxHp } from "./run";
import type { Rng } from "./rng";
import { learnSkill, learnableSkillsOf, skillCardId } from "./skills";

export type CardRarity = "common" | "rare" | "heal" | "skill";

export interface CardDef {
  id: string;
  name: string;
  desc: string;
  weight: number;
  maxStacks: number;
  rarity: CardRarity;
  apply(run: RunState): void;
}

export const CARDS: readonly CardDef[] = [
  {
    id: "blade",
    name: "锋刃",
    desc: "所有伤害 +12%",
    weight: 10,
    maxStacks: 6,
    rarity: "common",
    apply: (run) => {
      run.modifiers.damageMul += 0.12;
    },
  },
  {
    id: "haste",
    name: "急速",
    desc: "攻击速度 +10%",
    weight: 10,
    maxStacks: 6,
    rarity: "common",
    apply: (run) => {
      run.modifiers.attackSpeedMul += 0.1;
    },
  },
  {
    id: "focus",
    name: "技能精进",
    desc: "初始技能伤害 +20%，范围 +8%",
    weight: 10,
    maxStacks: 6,
    rarity: "common",
    apply: (run) => {
      run.modifiers.skillDmgMul += 0.2;
      run.modifiers.areaMul += 0.08;
    },
  },
  {
    id: "vitality",
    name: "体质",
    desc: "最大生命 +15%，立刻回复 10% 生命",
    weight: 9,
    maxStacks: 6,
    rarity: "common",
    apply: (run) => {
      run.modifiers.maxHpMul += 0.15;
      recalcMaxHp(run);
      heal(run, run.maxHp * 0.1);
    },
  },
  {
    id: "swift",
    name: "疾行",
    desc: "移动速度 +8%",
    weight: 8,
    maxStacks: 5,
    rarity: "common",
    apply: (run) => {
      run.modifiers.moveSpeedMul += 0.08;
    },
  },
  {
    id: "precise",
    name: "精准",
    desc: "暴击率 +6%",
    weight: 8,
    maxStacks: 5,
    rarity: "common",
    apply: (run) => {
      run.modifiers.critChance += 0.06;
    },
  },
  {
    id: "lethal",
    name: "致命",
    desc: "暴击伤害 +25%",
    weight: 8,
    maxStacks: 5,
    rarity: "common",
    apply: (run) => {
      run.modifiers.critDmgMul += 0.25;
    },
  },
  {
    id: "expanse",
    name: "扩张",
    desc: "技能范围 +10%",
    weight: 8,
    maxStacks: 5,
    rarity: "common",
    apply: (run) => {
      run.modifiers.areaMul += 0.1;
    },
  },
  {
    id: "magnet",
    name: "磁力",
    desc: "拾取范围 +30%",
    weight: 7,
    maxStacks: 4,
    rarity: "common",
    apply: (run) => {
      run.modifiers.pickupMul += 0.3;
    },
  },
  {
    id: "scholar",
    name: "学识",
    desc: "经验获取 +15%",
    weight: 7,
    maxStacks: 4,
    rarity: "rare",
    apply: (run) => {
      run.modifiers.xpMul += 0.15;
    },
  },
  {
    id: "wind",
    name: "疾风",
    desc: "冲刺、大招与新技能冷却 -12%",
    weight: 6,
    maxStacks: 4,
    rarity: "common",
    apply: (run) => {
      run.modifiers.cooldownMul *= 0.88;
    },
  },
  {
    id: "regen",
    name: "再生",
    desc: "每秒回复 0.5 生命",
    weight: 6,
    maxStacks: 4,
    rarity: "common",
    apply: (run) => {
      run.modifiers.regen += 0.5;
    },
  },
  {
    id: "heal",
    name: "疗伤",
    desc: "立刻回复 35% 生命",
    weight: 5,
    maxStacks: 99,
    rarity: "heal",
    apply: (run) => {
      heal(run, run.maxHp * 0.35);
    },
  },
];

const BY_ID = new Map<string, CardDef>(CARDS.map((c) => [c.id, c]));

/** 当前职业尚未学习的可学习技能卡（每学会一个就从池中移除） */
export function skillCardsFor(run: RunState): CardDef[] {
  return learnableSkillsOf(run.classDef.id)
    .filter((s) => !run.learnedSkills.includes(s.id))
    .map((s) => ({
      id: skillCardId(s.id),
      name: s.name,
      desc: s.desc,
      weight: 11,
      maxStacks: 1,
      rarity: "skill" as const,
      apply: (r: RunState) => learnSkill(r, s.id),
    }));
}

export function eligibleCards(run: RunState): CardDef[] {
  return [
    ...CARDS.filter((c) => (run.cardStacks[c.id] ?? 0) < c.maxStacks),
    ...skillCardsFor(run),
  ];
}

/** 按权重不放回抽取 count 张卡 */
export function rollCards(run: RunState, rng: Rng, count = 3): CardDef[] {
  const pool = eligibleCards(run);
  const picked: CardDef[] = [];
  while (picked.length < count && pool.length > 0) {
    let total = 0;
    for (const c of pool) total += c.weight;
    let r = rng.next() * total;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= (pool[i] as CardDef).weight;
      if (r < 0) {
        idx = i;
        break;
      }
    }
    picked.push(pool[idx] as CardDef);
    pool.splice(idx, 1);
  }
  return picked;
}

/** 选取一张卡并应用；非法 / 已满层时抛错 */
export function pickCard(run: RunState, cardId: string): CardDef {
  const def =
    BY_ID.get(cardId) ?? skillCardsFor(run).find((c) => c.id === cardId);
  if (!def) throw new Error(`未知卡牌：${cardId}`);
  const stacks = run.cardStacks[cardId] ?? 0;
  if (stacks >= def.maxStacks) throw new Error(`卡牌已达上限：${cardId}`);
  def.apply(run);
  run.cardStacks[cardId] = stacks + 1;
  return def;
}
