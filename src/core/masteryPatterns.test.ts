import { describe, expect, it } from "vitest";
import { LEARNABLE_SKILLS, getLearnableSkill } from "./skills";
import {
  estimateLearnableSingleTargetDps,
  estimateLearnableSkillDps,
  learnableBeamSpec,
  learnableCallSpec,
  learnableConeSpec,
  learnableOrbitSpec,
  learnableStrikeSpec,
} from "./mastery";

describe("beam / call / orbit / cone 精研形态模型", () => {
  it("四种新形态基础参数直通，觉醒改变形态且不触伤害归一夹紧", () => {
    const arc = getLearnableSkill("arcane-beam")!;
    expect(learnableBeamSpec(arc, false).count).toBe(1);
    const arcAw = learnableBeamSpec(arc, true);
    expect(arcAw.count).toBe(3);
    expect(arcAw.damageMul).toBeGreaterThan(0.13);
    expect(arcAw.damageMul).toBeLessThanOrEqual(1);

    const cross = getLearnableSkill("shadow-cross")!;
    expect(learnableBeamSpec(cross, true).count).toBe(2);

    const meteor = getLearnableSkill("meteor")!;
    expect(learnableCallSpec(meteor, false).count).toBe(1);
    expect(learnableCallSpec(meteor, true).count).toBe(1);
    expect(learnableCallSpec(meteor, true).radiusMul).toBeGreaterThan(1);

    const judge = getLearnableSkill("judgement")!;
    expect(learnableCallSpec(judge, true).count).toBe(1);

    const volley = getLearnableSkill("volley")!;
    expect(volley.kind).toBe("call");
    expect(learnableCallSpec(volley, false).count).toBe(14);
    expect(learnableCallSpec(volley, true).count).toBe(18);

    const dance = getLearnableSkill("blade-dance")!;
    expect(learnableOrbitSpec(dance, false).count).toBe(7);
    expect(learnableOrbitSpec(dance, true).count).toBe(10);

    const halo = getLearnableSkill("sacred-halo")!;
    expect(learnableOrbitSpec(halo, false).count).toBe(4);
    expect(learnableOrbitSpec(halo, true).count).toBe(7);

    const hammer = getLearnableSkill("hammer-toss")!;
    expect(hammer.kind).toBe("cone");
    expect(learnableConeSpec(hammer, false).rangeMul).toBe(1);
    expect(learnableConeSpec(hammer, true).rangeMul).toBeGreaterThan(1);

    const sweep = getLearnableSkill("sword-wave")!;
    expect(learnableConeSpec(sweep, false).halfAngleMul).toBe(1);
    const sweepAw = learnableConeSpec(sweep, true);
    expect(sweepAw.halfAngleMul).toBeGreaterThan(1);
    expect(sweepAw.damageMul).toBeGreaterThan(0.13);
    expect(sweepAw.damageMul).toBeLessThanOrEqual(1);

    const evis = getLearnableSkill("eviscerate")!;
    expect(evis.kind).toBe("strike");
    expect(learnableStrikeSpec(evis, false).damageMul).toBe(1);
    const evisAw = learnableStrikeSpec(evis, true);
    expect(evisAw.radiusMul).toBeGreaterThan(1);
    expect(evisAw.damageMul).toBeGreaterThan(0.13);
    expect(evisAw.damageMul).toBeLessThanOrEqual(1);
  });

  it("所有新形态默认池技能计入真实冷却：Lv1/Lv2 精确 +25%，Lv3 正增长且不暴涨", () => {
    const pool = LEARNABLE_SKILLS.filter(
      (s) =>
        s.inPool &&
        (s.kind === "beam" ||
          s.kind === "call" ||
          s.kind === "orbit" ||
          s.kind === "cone" ||
          s.kind === "strike" ||
          s.boomerang === true),
    );
    expect(pool.length).toBeGreaterThanOrEqual(15);
    for (const s of pool) {
      const d = [0, 1, 2, 3].map((lv) => estimateLearnableSkillDps(s, lv));
      expect(d[1]! / d[0]!, s.id).toBeCloseTo(1.25, 6);
      expect(d[2]! / d[1]!, s.id).toBeCloseTo(1.25, 6);
      expect(d[3]! / d[2]!, s.id).toBeGreaterThan(1.02);
      expect(d[3]! / d[2]!, s.id).toBeLessThan(2.4);
      expect(
        estimateLearnableSkillDps(
          s.cooldown > 0
            ? { ...s, cooldown: s.cooldown * 2 }
            : { ...s, energyCost: (s.energyCost ?? 0) * 2 },
          0,
        ),
      ).toBeCloseTo(d[0]! / 2, 8);
      const single = estimateLearnableSingleTargetDps(s, 0);
      expect(single).toBeGreaterThan(0);
      if (s.role === "aoe") expect(d[0]!).toBeGreaterThan(single);
    }
  });

  it("穿透弹穿透收益计入群伤模型、但不虚增孤立单体模型", () => {
    const frost = getLearnableSkill("frostbolt")!;
    const noPierce = { ...frost, pierce: 0 };
    expect(estimateLearnableSkillDps(frost)).toBeGreaterThan(
      estimateLearnableSkillDps(noPierce),
    );
    expect(estimateLearnableSingleTargetDps(frost)).toBeCloseTo(
      estimateLearnableSingleTargetDps(noPierce),
      6,
    );
    expect(estimateLearnableSingleTargetDps(frost)).toBeGreaterThan(
      estimateLearnableSingleTargetDps(getLearnableSkill("flame-volley")!),
    );
  });

  it("所有默认池技能觉醒 damageMul 均不触及下限夹紧", () => {
    for (const s of LEARNABLE_SKILLS.filter((x) => x.inPool)) {
      if (s.kind === "beam")
        expect(learnableBeamSpec(s, true).damageMul, s.id).toBeGreaterThan(
          0.13,
        );
      if (s.kind === "call")
        expect(learnableCallSpec(s, true).damageMul, s.id).toBeGreaterThan(
          0.13,
        );
      if (s.kind === "orbit")
        expect(learnableOrbitSpec(s, true).damageMul, s.id).toBeGreaterThan(
          0.13,
        );
      if (s.kind === "cone")
        expect(learnableConeSpec(s, true).damageMul, s.id).toBeGreaterThan(
          0.13,
        );
      if (s.kind === "strike")
        expect(learnableStrikeSpec(s, true).damageMul, s.id).toBeGreaterThan(
          0.13,
        );
    }
  });
});
