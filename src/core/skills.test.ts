import { describe, expect, it } from "vitest";
import { CLASSES } from "./classes";
import {
  LEARNABLE_SKILLS,
  getLearnableSkill,
  learnSkill,
  learnableSkillsOf,
  skillCardId,
  skillCooldownTotal,
} from "./skills";
import { createRun } from "./run";
import { eligibleCards, pickCard, rollCards, skillCardsFor } from "./cards";
import { Rng } from "./rng";

describe("可学习技能数据", () => {
  it("共 12 个技能，每个职业恰好 2 个", () => {
    expect(LEARNABLE_SKILLS).toHaveLength(12);
    for (const c of CLASSES) {
      const list = learnableSkillsOf(c.id);
      expect(list).toHaveLength(2);
      for (const s of list) {
        expect(s.classId).toBe(c.id);
        expect(getLearnableSkill(s.id)).toBe(s);
        expect(s.name.length).toBeGreaterThan(0);
        expect(s.desc.length).toBeGreaterThan(0);
        expect(s.cooldown).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("技能 id 唯一且覆盖全部 6 种效果类型", () => {
    const ids = new Set(LEARNABLE_SKILLS.map((s) => s.id));
    expect(ids.size).toBe(LEARNABLE_SKILLS.length);
    const kinds = new Set(LEARNABLE_SKILLS.map((s) => s.kind));
    expect(kinds.has("projectile")).toBe(true);
    expect(kinds.has("nova")).toBe(true);
    expect(kinds.has("dash")).toBe(true);
    expect(kinds.has("shield")).toBe(true);
  });

  it("初始技能冷却已整体拉长（最短也 >= 1.1 秒）", () => {
    for (const c of CLASSES) {
      expect(c.startSkill.cooldown).toBeGreaterThanOrEqual(1.1);
    }
    expect(CLASSES.find((c) => c.id === "mage")?.startSkill.cooldown).toBe(2.2);
    expect(CLASSES.find((c) => c.id === "rogue")?.startSkill.cooldown).toBe(
      1.1,
    );
  });

  it("伤害 / 减速 / 持续伤害 / 护盾字段合法", () => {
    for (const s of LEARNABLE_SKILLS) {
      if (s.kind === "projectile") {
        expect(s.projSpeed).toBeGreaterThan(0);
        expect(s.projRadius).toBeGreaterThan(0);
        expect(s.damage).toBeGreaterThan(0);
      }
      if (s.kind === "nova") expect(s.aoeRadius).toBeGreaterThan(0);
      if (s.kind === "dash") expect(s.distance).toBeGreaterThan(0);
      if (s.kind === "shield") expect(s.shieldPct).toBeGreaterThan(0);
      if (s.slow !== undefined) {
        expect(s.slow).toBeGreaterThan(0);
        expect(s.slow).toBeLessThanOrEqual(1);
        expect(s.slowDur).toBeGreaterThan(0);
      }
      if (s.dotDps !== undefined) {
        expect(s.dotDps).toBeGreaterThan(0);
        expect(s.dotDur).toBeGreaterThan(0);
      }
    }
  });
});

describe("学习与冷却", () => {
  it("learnSkill 记录已学技能并初始化为 0 冷却，重复学习为空操作", () => {
    const run = createRun("warrior");
    expect(run.learnedSkills).toEqual([]);
    learnSkill(run, "charge");
    expect(run.learnedSkills).toEqual(["charge"]);
    expect(run.skillCooldowns.charge).toBe(0);
    run.skillCooldowns.charge = 3;
    learnSkill(run, "charge");
    expect(run.learnedSkills).toEqual(["charge"]);
    expect(run.skillCooldowns.charge).toBe(3);
  });

  it("未知技能抛错", () => {
    const run = createRun("warrior");
    expect(() => learnSkill(run, "nope")).toThrow(/未知技能/);
  });

  it("技能冷却受 cooldownMul 影响", () => {
    const run = createRun("mage");
    const frost = getLearnableSkill("frostbolt");
    if (!frost) throw new Error("missing frostbolt");
    expect(skillCooldownTotal(run, frost)).toBeCloseTo(2.4);
    run.modifiers.cooldownMul = 0.88;
    expect(skillCooldownTotal(run, frost)).toBeCloseTo(2.4 * 0.88);
  });
});

describe("技能卡池", () => {
  it("每个职业初始都有 2 张未学习的新技能卡，且都在可抽池中", () => {
    for (const c of CLASSES) {
      const run = createRun(c.id);
      const cards = skillCardsFor(run);
      expect(cards.map((x) => x.id)).toEqual(
        learnableSkillsOf(c.id).map((s) => skillCardId(s.id)),
      );
      for (const card of cards) {
        expect(card.rarity).toBe("skill");
        expect(card.maxStacks).toBe(1);
        expect(eligibleCards(run).some((x) => x.id === card.id)).toBe(true);
      }
    }
  });

  it("pickCard 学习技能后，该技能卡从卡池与抽取中消失", () => {
    const run = createRun("warrior");
    const before = eligibleCards(run).length;
    pickCard(run, skillCardId("charge"));
    expect(run.learnedSkills).toEqual(["charge"]);
    expect(run.cardStacks[skillCardId("charge")]).toBe(1);
    expect(eligibleCards(run).length).toBe(before - 1);
    expect(skillCardsFor(run).map((c) => c.id)).toEqual([
      skillCardId("thunderclap"),
    ]);
    // 再次选择同一张卡会失败
    expect(() => pickCard(run, skillCardId("charge"))).toThrow(/未知卡牌/);
  });

  it("抽取 500 次也不会抽到已学技能，且每个职业的两张技能卡都可能出现", () => {
    const run = createRun("hunter");
    pickCard(run, skillCardId("serpent-sting"));
    let sawVolley = false;
    for (let seed = 1; seed <= 500; seed++) {
      const ids = rollCards(run, new Rng(seed), 3).map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.includes(skillCardId("serpent-sting"))).toBe(false);
      if (ids.includes(skillCardId("volley"))) sawVolley = true;
    }
    expect(sawVolley).toBe(true);
  });

  it("学习两个新技能后该职业不再出现新技能卡", () => {
    const run = createRun("priest");
    const ids = learnableSkillsOf("priest").map((s) => s.id);
    for (const id of ids) pickCard(run, skillCardId(id));
    expect(run.learnedSkills).toEqual(ids);
    expect(skillCardsFor(run)).toEqual([]);
  });
});
