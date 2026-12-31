import { describe, expect, it } from "vitest";
import {
  CLASSES,
  MELEE_AUTO_ATTACK_RANGE_LIMIT,
  WARRIOR_ATTACK_REACH_RATIO,
  attackReachOf,
  getClass,
} from "./classes";
import {
  LEARNABLE_SKILLS,
  MAX_AOE_SKILLS,
  MAX_GENERAL_SKILLS,
  MAX_LEARNED_SKILLS,
  getLearnableSkill,
  learnSkill,
  learnableSkillCandidates,
  learnableSkillsOf,
  skillCooldownTotal,
  pickBurstTarget,
  validateProjectilePierce,
} from "./skills";
import { createRun } from "./run";
import {
  BULLET_HIT_RECORD_CAPACITY,
  MAX_PROJECTILE_PIERCE,
} from "./skillPatterns";

describe("可学习技能数据", () => {
  it("技能 id 唯一、字段合法、描述含冷却/无冷却能量说明、觉醒文案齐全", () => {
    const ids = new Set(LEARNABLE_SKILLS.map((s) => s.id));
    expect(ids.size).toBe(LEARNABLE_SKILLS.length);
    for (const s of LEARNABLE_SKILLS) {
      expect(s.id.startsWith("skill-")).toBe(false);
      const isEnergySkill = (s.energyCost ?? 0) > 0;
      const isNoCdComboBuff =
        s.cooldown === 0 && (s.comboConsume ?? false) && s.kind === "buff";
      if (isEnergySkill) {
        expect(s.cooldown).toBe(0);
        expect(s.desc).toContain("无冷却");
        expect(s.desc).toContain(`消耗 ${s.energyCost} 能量`);
      } else if (isNoCdComboBuff) {
        expect(s.cooldown).toBe(0);
        expect(s.desc).toContain("无冷却");
      } else {
        expect(s.cooldown).toBeGreaterThanOrEqual(2);
        expect(s.desc).toContain(`${s.cooldown} 秒`);
      }
      expect(s.damage).toBeGreaterThanOrEqual(0);
      expect(s.awaken.name.length).toBeGreaterThan(0);
      expect(s.awaken.desc.length).toBeGreaterThan(0);
      expect(["burst", "aoe"]).toContain(s.role);
      expect(typeof s.inPool).toBe("boolean");
      if (s.inPool && s.role === "aoe") {
        expect(s.groupDpsFactor).toBeGreaterThanOrEqual(1.6);
        expect(s.groupDpsFactor).toBeLessThanOrEqual(3.0);
      }
      expect([
        "projectile",
        "nova",
        "dash",
        "shield",
        "beam",
        "call",
        "orbit",
        "cone",
        "strike",
        "buff",
      ]).toContain(s.kind);
      if (s.kind === "projectile") {
        expect(s.projSpeed).toBeGreaterThan(0);
        expect(s.projRadius).toBeGreaterThan(0);
      }
      if (s.slow !== undefined) {
        expect(s.slow).toBeGreaterThan(0);
        expect(s.slow).toBeLessThanOrEqual(1);
        expect(s.slowDur).toBeGreaterThan(0);
      }
      if (s.dotDps !== undefined) {
        expect(s.dotDps).toBeGreaterThan(0);
        expect(s.dotDur).toBeGreaterThan(0);
      }
      const manaClass =
        s.classId !== "general" && getClass(s.classId).resource.kind === "mana";
      if (s.inPool && manaClass) {
        expect(s.manaCost, `${s.id} 应消耗法力`).toBeGreaterThan(0);
        const resName =
          s.classId !== "general" ? getClass(s.classId).resource.name : "法力";
        expect(s.desc).toContain(`消耗 ${s.manaCost} ${resName}`);
      }
      if (s.inPool && !manaClass) {
        expect(s.manaCost ?? 0).toBe(0);
      }
      const rageClass =
        s.classId !== "general" && getClass(s.classId).resource.kind === "rage";
      if (s.inPool && rageClass) {
        expect([s.rageCost ?? 0, s.rageGain ?? 0].some((v) => v > 0)).toBe(
          true,
        );
        if ((s.rageCost ?? 0) > 0) {
          expect(s.desc).toContain(`消耗 ${s.rageCost} 怒气`);
        }
        if ((s.rageGain ?? 0) > 0) {
          if (s.classId === "warrior") {
            expect(s.desc).toContain(`${s.rageGain} 怒气`);
          } else {
            const rName =
              s.classId !== "general"
                ? getClass(s.classId).resource.name
                : "怒气";
            expect(s.desc).toContain(`${s.rageGain} 点${rName}`);
          }
        }
      }
      if (s.inPool && !rageClass) {
        expect(s.rageCost ?? 0).toBe(0);
        expect(s.rageGain ?? 0).toBe(0);
      }
    }
  });

  it("战士在池可学习技能怒气：冲锋不耗怒且积攒 10 怒气，其余技能消耗怒气", () => {
    const warriorSkills = LEARNABLE_SKILLS.filter(
      (s) => s.inPool && s.classId === "warrior",
    );
    expect(warriorSkills).toHaveLength(5);
    expect(getLearnableSkill("charge")!.rageCost ?? 0).toBe(0);
    expect(getLearnableSkill("charge")!.rageGain).toBe(10);
    expect(getLearnableSkill("thunderclap")!.rageCost).toBe(30);
    expect(getLearnableSkill("sword-wave")!.rageCost).toBe(25);
    expect(getLearnableSkill("seismic-rend")!.rageCost).toBe(25);
    expect(getLearnableSkill("sword-fall")!.rageCost).toBe(25);
  });

  it("猎人的在池射击技能全部达到 12 格及以上（非射击向后甩击除外），突出最长射程定位", () => {
    const hunter = getClass("hunter");
    expect(hunter.startSkill.kind).toBe("projectile");
    expect(hunter.startSkill.range).toBeGreaterThanOrEqual(12);
    const pool = LEARNABLE_SKILLS.filter(
      (s) => s.inPool && s.classId === "hunter",
    );
    for (const s of pool) {
      if (s.backSwing) continue;
      expect(s.range, `${s.id} 猎手射程不足 12 格`).toBeGreaterThanOrEqual(12);
    }
  });

  it("猎人射击技能形成快箭普攻、宽扇面多重箭、单支巨箭贯穿三种独立弹道", () => {
    const hunter = getClass("hunter");
    const multi = getLearnableSkill("multi-shot")!;
    const wind = getLearnableSkill("piercing-shot")!;
    expect(hunter.startSkill.name).toBe("迅捷射击");
    expect(hunter.startSkill.visual).toBe("swift-arrow");
    expect(hunter.startSkill.range).toBeGreaterThanOrEqual(12);

    expect(multi.name).toBe("多重射击");
    expect(multi.visual).toBe("arrow");
    expect(multi.count).toBe(7);
    expect(multi.spread).toBe(72);
    expect(multi.pierce ?? 0).toBe(0);
    expect(multi.aoeRadius).toBe(0);

    expect(wind.name).toBe("穿透射击");
    expect(wind.visual).toBe("gale-lance");
    expect(wind.count ?? 1).toBe(1);
    expect(wind.spread ?? 0).toBe(0);
    expect(wind.pierce).toBe(8);
    expect(wind.dotDps).toBe(30);
    expect(wind.dotDur).toBe(3);
    expect(wind.range).toBeGreaterThanOrEqual(12);
    expect(wind.projSpeed).toBeGreaterThan(multi.projSpeed * 1.5);
    expect(wind.projRadius).toBeGreaterThan(multi.projRadius * 2);
    expect(wind.color).not.toBe(multi.color);
    expect(wind.color).not.toBe(hunter.startSkill.color);
    expect(multi.awaken.desc).toContain("108°");
    expect(wind.awaken.desc).toContain("13 个目标");
    expect(getLearnableSkill("wind-piercer")!.inPool).toBe(false);
  });

  it("穿透参数校验：限制为非负整数、上限留出命中记录余量且禁配爆炸半径", () => {
    expect(MAX_PROJECTILE_PIERCE + 1).toBeLessThanOrEqual(
      BULLET_HIT_RECORD_CAPACITY,
    );
    expect(
      validateProjectilePierce({ id: "ok", pierce: 0, aoeRadius: 2 }),
    ).toBe(true);
    expect(
      validateProjectilePierce({
        id: "ok-max",
        pierce: MAX_PROJECTILE_PIERCE,
        aoeRadius: 0,
      }),
    ).toBe(true);
    expect(() =>
      validateProjectilePierce({ id: "neg", pierce: -1, aoeRadius: 0 }),
    ).toThrow("pierce");
    expect(() =>
      validateProjectilePierce({ id: "frac", pierce: 1.5, aoeRadius: 0 }),
    ).toThrow("pierce");
    expect(() =>
      validateProjectilePierce({
        id: "overflow",
        pierce: MAX_PROJECTILE_PIERCE + 1,
        aoeRadius: 0,
      }),
    ).toThrow("pierce");
    expect(() =>
      validateProjectilePierce({ id: "splash", pierce: 2, aoeRadius: 1.5 }),
    ).toThrow("aoeRadius=0");
  });

  it("向后甩击：猎人远程窄扇风筝保留；潜行者回身甩刃改为向后甩出的回旋飞刃 AOE", () => {
    expect(getLearnableSkill("hunter-net")!.inPool).toBe(false);
    expect(getLearnableSkill("venom-spray")!.inPool).toBe(false);
    const h = getLearnableSkill("hunter-backlash")!;
    expect(h.inPool).toBe(true);
    expect(h.role).toBe("aoe");
    expect(h.kind).toBe("cone");
    expect(h.backSwing).toBe(true);
    expect(h.knockback).toBeUndefined();
    expect(h.cooldown).toBeGreaterThanOrEqual(4);
    expect(h.damage).toBeLessThan(200);
    expect(h.range).toBe(10);
    expect(h.halfAngle).toBeLessThan(0.5);
    expect(h.classId).toBe("hunter");
    expect(h.manaCost).toBeGreaterThan(0);
    expect(h.desc).toContain(`消耗 ${h.manaCost} 法力`);

    const r = getLearnableSkill("rogue-backlash")!;
    expect(r.inPool).toBe(true);
    expect(r.role).toBe("aoe");
    expect(r.kind).toBe("projectile");
    expect(r.boomerang).toBe(true);
    expect(r.backSwing).toBeUndefined();
    expect(r.cooldown).toBe(6);
    expect(r.damage).toBe(170);
    expect(r.slow).toBeCloseTo(0.3, 6);
    expect(r.slowDur).toBeCloseTo(2, 6);
    expect(r.range).toBe(7.5);
    expect(r.projSpeed).toBeGreaterThan(0);
    expect(r.projRadius).toBeGreaterThan(0);
    expect(r.aoeRadius).toBe(0);
    expect(r.count).toBe(1);
    expect(r.classId).toBe("rogue");
    expect(r.comboConsume).toBeFalsy();
    expect(r.manaCost ?? 0).toBe(0);
    expect(r.desc).toContain("6 秒");
    expect(r.desc).toContain("身后");
    expect(r.desc).toContain("回旋");
    expect(r.desc).toContain("170");
    expect(r.desc).toContain("减速 30%");
    expect(r.awaken.desc).toContain("2 枚");
  });

  it("噬灵瘟疫转为牧师大招后保留退池数据：9 格、35 DPS、8 秒、不致死、5% 回血；光轮回默认池", () => {
    const p = getLearnableSkill("devouring-plague");
    expect(p).toBeDefined();
    expect(p!.name).toBe("噬灵瘟疫");
    expect(p!.inPool).toBe(false);
    expect(p!.aoeRadius).toBe(9);
    expect(p!.damage).toBe(0);
    expect(p!.dotDps).toBe(35);
    expect(p!.dotDur).toBe(8);
    expect(p!.nonLethalDot).toBe(true);
    expect(p!.lifestealPct).toBeCloseTo(0.05, 8);
    expect(getLearnableSkill("sacred-halo")!.inPool).toBe(true);
    expect(LEARNABLE_SKILLS.filter((s) => s.inPool)).toHaveLength(46);
  });

  it("圣骑士与牧师拥有圣光续航（回复生命）技能，其它职业无回复技能", () => {
    const healClasses = new Set(["paladin", "priest"]);
    for (const s of LEARNABLE_SKILLS.filter((x) => x.inPool)) {
      if (s.healPct !== undefined) {
        expect(healClasses.has(s.classId), `${s.id} 不应有回复`).toBe(true);
        expect(s.healPct).toBeGreaterThan(0);
        expect(s.healPct).toBeLessThanOrEqual(0.2);
        expect(s.desc).toContain("最大生命");
      }
    }
    expect(
      LEARNABLE_SKILLS.some(
        (s) => s.inPool && s.classId === "paladin" && s.healPct !== undefined,
      ),
    ).toBe(true);
    expect(
      LEARNABLE_SKILLS.some(
        (s) => s.inPool && s.classId === "priest" && s.healPct !== undefined,
      ),
    ).toBe(true);
    for (const cid of [
      "warrior",
      "rogue",
      "mage",
      "hunter",
      "shaman",
      "demon-hunter",
      "monk",
    ] as const) {
      expect(
        LEARNABLE_SKILLS.some(
          (s) => s.inPool && s.classId === cid && s.healPct !== undefined,
        ),
      ).toBe(false);
    }
  });

  it("战士非冲锋攻击距离按形态分档：剑气 9 格、直线劈刺 7 格、其余 75% 上限 6.75 格", () => {
    const fireball = getClass("mage").startSkill.range;
    const limit = fireball * WARRIOR_ATTACK_REACH_RATIO;
    expect(limit).toBeCloseTo(6.75, 6);
    const warrior = getClass("warrior");
    expect(attackReachOf(warrior.startSkill)).toBeLessThanOrEqual(limit);
    const pool = LEARNABLE_SKILLS.filter(
      (s) => s.inPool && s.classId === "warrior",
    );
    for (const s of pool) {
      if (s.kind === "dash") {
        expect(attackReachOf(s)).toBeGreaterThan(limit);
        continue;
      }
      const cap =
        s.kind === "cone" && s.id === "sword-wave"
          ? 9
          : s.kind === "beam"
            ? 7
            : limit;
      expect(attackReachOf(s), `${s.id} 超过上限`).toBeLessThanOrEqual(cap);
    }
    expect(attackReachOf(getLearnableSkill("sword-wave")!)).toBe(9);
    expect(attackReachOf(getLearnableSkill("seismic-rend")!)).toBe(7);
  });

  it("近战职业在池技能以近战范围为主，远程职业以远距离为主", () => {
    for (const cid of ["warrior", "rogue", "paladin"] as const) {
      const cls = getClass(cid);
      expect(cls.startSkill.range).toBeGreaterThan(0);
      expect(cls.startSkill.range).toBeLessThan(MELEE_AUTO_ATTACK_RANGE_LIMIT);
      const pool = LEARNABLE_SKILLS.filter(
        (s) => s.inPool && s.classId === cid,
      );
      const reachLimit =
        cid === "warrior"
          ? getClass("mage").startSkill.range * WARRIOR_ATTACK_REACH_RATIO
          : 4.5;
      for (const s of pool) {
        // 突进类（冲锋 / 暗影步）允许作为远距起手位移；圣骑士改用投掷盾后不再有突进
        if (s.kind === "dash") continue;
        // 审判 / 复仇者之盾 / 圣光道标为圣骑士远程落点与投掷特例，烟幕弹为潜行者近身投掷特例
        if (
          cid === "paladin" &&
          (s.id === "judgement" ||
            s.id === "avengers-shield" ||
            s.id === "holy-beacon")
        ) {
          if (s.id === "avengers-shield" || s.id === "holy-beacon") {
            expect(s.range).toBeGreaterThan(reachLimit);
          }
          continue;
        }
        if (cid === "rogue" && s.id === "smoke-bomb") {
          expect(s.range).toBeLessThanOrEqual(reachLimit);
          continue;
        }
        if (cid === "rogue" && s.id === "rogue-backlash") {
          expect(s.range).toBe(7.5);
          continue;
        }
        const skillLimit =
          cid === "warrior" && s.kind === "cone" && s.id === "sword-wave"
            ? 9
            : cid === "warrior" && s.kind === "beam"
              ? 7
              : reachLimit;
        expect(s.range, `${s.id} 近战技能射程过远`).toBeLessThanOrEqual(
          skillLimit,
        );
        expect(
          ["nova", "beam", "orbit", "cone", "strike", "buff"],
          `${s.id} 近战形态`,
        ).toContain(s.kind);
        expect(s.kind === "beam" ? s.range : 0).toBeLessThanOrEqual(skillLimit);
      }
      if (cid !== "paladin" && cid !== "rogue")
        expect(pool.some((s) => s.kind === "dash")).toBe(true);
      if (cid === "rogue") {
        expect(pool.some((s) => s.id === "blood-edge")).toBe(true);
        expect(pool.some((s) => s.id === "vanish")).toBe(false);
      }
      if (cid === "warrior") {
        expect(pool.some((s) => s.kind === "projectile")).toBe(false);
        expect(pool.some((s) => s.kind === "call")).toBe(false);
        // 战士以近战挥砍 / 震地 / 地缝为核心形态
        expect(
          pool.filter((s) => s.kind === "cone").length,
        ).toBeGreaterThanOrEqual(2);
      }
    }
    for (const cid of ["mage", "hunter", "priest"] as const) {
      const cls = getClass(cid);
      expect(cls.startSkill.kind).toBe("projectile");
      expect(cls.startSkill.range).toBeGreaterThanOrEqual(9);
      const pool = LEARNABLE_SKILLS.filter(
        (s) => s.inPool && s.classId === cid,
      );
      expect(
        pool.filter((s) => s.range >= 8).length,
        `${cid} 远程技能数量`,
      ).toBeGreaterThanOrEqual(3);
      if (cid === "hunter") {
        // 猎人保留远程箭矢为主，同时必须有明确群伤范围（箭雨 call）+ 至少一个投射物射击
        expect(pool.some((s) => s.kind === "projectile")).toBe(true);
        expect(pool.some((s) => s.kind === "call")).toBe(true);
      }
    }
  });

  it("默认在池技能不含纯护盾技能，且覆盖多种效果类型", () => {
    const pool = LEARNABLE_SKILLS.filter((s) => s.inPool);
    expect(pool.every((s) => s.kind !== "shield")).toBe(true);
    const kinds = new Set(pool.map((s) => s.kind));
    expect(kinds.size).toBe(9);
    expect(kinds.has("projectile")).toBe(true);
    expect(kinds.has("nova")).toBe(true);
    expect(kinds.has("dash")).toBe(true);
    expect(kinds.has("beam")).toBe(true);
    expect(kinds.has("call")).toBe(true);
    expect(kinds.has("orbit")).toBe(true);
    expect(kinds.has("cone")).toBe(true);
    expect(kinds.has("strike")).toBe(true);
    expect(kinds.has("buff")).toBe(true);
  });

  it("初始技能保留职业攻击间隔差异（最短 >= 1.1 秒）", () => {
    for (const c of CLASSES) {
      expect(c.startSkill.cooldown).toBeGreaterThanOrEqual(1.1);
    }
    expect(CLASSES.find((c) => c.id === "mage")?.startSkill.cooldown).toBe(2.2);
    expect(CLASSES.find((c) => c.id === "rogue")?.startSkill.cooldown).toBe(
      1.1,
    );
  });
});

describe("本批改造的技能数据与机制字段", () => {
  it("战士 / 法师 / 猎人 / 牧师 / 圣骑士改造与新增技能字段齐全", () => {
    const s = (id: string) => getLearnableSkill(id)!;
    const sweep = s("sword-wave");
    expect(sweep.range).toBe(9);
    expect(sweep.halfAngle).toBeCloseTo(Math.PI / 4, 5);
    expect(sweep.knockback).toBeCloseTo(1.5, 6);
    expect(sweep.slow).toBeCloseTo(0.2, 6);
    expect(sweep.slowDur).toBeCloseTo(1.5, 6);
    const whirl = s("thunderclap");
    expect(whirl.name).toBe("旋风斩");
    expect(whirl.aoeRadius).toBeCloseTo(4.5, 6);
    expect(whirl.slow).toBeUndefined();
    expect(whirl.knockback).toBeUndefined();
    expect(s("meteor").name).toBe("烈焰风暴");
    expect(s("meteor").count).toBe(1);
    expect(s("meteor").fallDelay).toBeLessThanOrEqual(0.1);
    expect(s("meteor").groundDuration).toBeUndefined();
    expect(s("meteor").damage).toBe(300);
    expect(s("meteor").dotDps).toBe(25);
    expect(s("meteor").dotDur).toBe(4);
    expect(s("meteor").groupDpsFactor).toBeCloseTo(2.8, 6);
    expect(s("volley").name).toBe("箭雨");
    expect(s("volley").duration).toBe(4);
    expect(s("volley").scatterRadius).toBeGreaterThan(0);
    expect(s("volley").aoeRadius).toBeGreaterThanOrEqual(3.5);
    expect(s("holy-surge").name).toBe("神圣新星");
    expect(s("holy-surge").kind).toBe("nova");
    expect(s("holy-surge").range).toBe(0);
    expect(s("holy-surge").aoeRadius).toBeGreaterThanOrEqual(6);
    expect(s("holy-surge").healPct).toBeCloseTo(0.05, 8);
    expect(s("holy-surge").knockback).toBeUndefined();
    expect(s("holy-surge").scatterRadius).toBeUndefined();
    expect(s("judgement").range).toBeGreaterThanOrEqual(10);
    expect(s("judgement").aoeRadius).toBeLessThan(2);
    expect(s("judgement").scatterRadius).toBe(0);
    expect(s("vanish").inPool).toBe(false);
    expect(s("vanish").role).toBe("burst");
    expect(s("vanish").stealthDuration).toBeGreaterThan(0);
    expect(s("vanish").nextCrit).toBe(true);
    expect(s("vanish").decoyDuration).toBeGreaterThan(0);
    expect(s("blood-edge").inPool).toBe(true);
    expect(s("blood-edge").role).toBe("burst");
    expect(s("blood-edge").kind).toBe("buff");
    expect(s("blood-edge").comboConsume).toBe(true);
    expect(s("shadowstep").inPool).toBe(false);
    expect(s("shadow-whip").inPool).toBe(true);
    expect(s("shadow-whip").kind).toBe("beam");
    expect(s("shadow-whip").range).toBeGreaterThanOrEqual(8);
    expect(s("shadow-whip").duration).toBe(4);
    expect(s("shadow-whip").tickInterval).toBe(0.5);
    expect(s("shadow-whip").manaCost).toBeGreaterThan(0);
    expect(s("seraph-orbit").inPool).toBe(false);
    expect(s("serpent-sting").dotSpreadRadius).toBeGreaterThan(0);
    expect(s("explosive-shot").inPool).toBe(false);
    expect(s("multi-shot").inPool).toBe(true);
    expect(s("multi-shot").classId).toBe("hunter");
    expect(s("volley").moveBleedDur).toBeGreaterThan(0);
    expect(s("volley").moveBleedMul).toBeGreaterThan(0);
    expect(s("shadow-word-pain").damage).toBe(0);
    expect(s("shadow-word-pain").dotDps).toBeGreaterThan(0);
    expect(s("shadow-word-pain").vulnAmp).toBeGreaterThan(0);
    expect(s("shadow-word-pain").dotSpreadRadius).toBeUndefined();
    expect(s("shadow-word-pain").dotSplashRadius).toBe(3);
    expect(s("shadow-word-pain").dotSplashMax).toBe(3);
    expect(s("frost-nova").freezeDur).toBeCloseTo(1, 6);
    expect(s("frost-nova").slow).toBeCloseTo(0.4, 6);
    expect(s("frost-nova").slowDur).toBeCloseTo(2.5, 6);
    expect(s("frost-nova").vulnAmp).toBeCloseTo(0.1, 6);
    expect(s("frost-nova").vulnDur).toBeCloseTo(1.5, 6);
    expect(s("frost-nova").aoeRadius).toBeCloseTo(4.2, 6);
    expect(s("frost-nova").manaCost).toBe(18);
    expect(s("frost-nova").damage).toBe(120);
    expect(s("flame-volley").count ?? 1).toBe(1);
    expect(s("flame-volley").bounces).toBe(3);
    expect(s("flame-volley").bounceDamageMul).toBeCloseTo(0.75, 6);
    expect(s("flame-volley").aoeRadius).toBeCloseTo(2.2, 6);
    expect(s("hammer-toss").kind).toBe("cone");
    expect(s("hammer-toss").range).toBeCloseTo(4.5, 6);
    expect(s("consecration-wave").name).toBe("奉献");
    expect(s("consecration-wave").groundDuration).toBe(8);
    expect(s("consecration-wave").groundDamageMul).toBeGreaterThan(0);
    expect(s("consecration-wave").dotDur).toBeUndefined();
    expect(s("consecration-wave").slow).toBeUndefined();
    expect(s("seraph-orbit").name).toBe("圣光射线");
    expect(s("judgement").executeThreshold).toBeCloseTo(0.35);
    expect(s("judgement").executeBonusMul).toBeGreaterThan(0);
    expect(s("shield-bash").inPool).toBe(false);
    expect(s("avengers-shield").inPool).toBe(true);
    expect(s("avengers-shield").kind).toBe("projectile");
    expect(s("avengers-shield").bounces).toBeGreaterThan(0);
    expect(s("avengers-shield").slow).toBeGreaterThan(0);
    expect(s("sacred-halo").damage).toBeLessThan(68);
    expect(s("sacred-halo").inPool).toBe(true);
    expect(s("smoke-bomb").slow).toBeUndefined();
    expect(s("fan-of-knives").kind).toBe("nova");
    expect(s("fan-of-knives").aoeRadius).toBe(7);
    expect(s("fan-of-knives").damage).toBeCloseTo(80, 6);
    expect(s("fan-of-knives").desc).toContain("7 格");
    expect(s("fan-of-knives").energyCost).toBe(80);
    expect(s("eviscerate").kind).toBe("strike");
    expect(s("eviscerate").aoeRadius).toBeGreaterThan(0);
  });

  it("本轮重做技能数据字段：吸掌引导光束反射旋风图腾分裂火球锤扫等", () => {
    const s = (id: string) => getLearnableSkill(id)!;
    const palm = s("palm-wave");
    expect(palm.kind).toBe("cone");
    expect(palm.range).toBe(8);
    expect(palm.halfAngle * 2).toBeCloseTo((135 * Math.PI) / 180, 6);
    expect(palm.pullTo).toBeCloseTo(1.6, 6);
    expect(palm.beamWidth).toBeUndefined();

    const arcane = s("arcane-beam");
    expect(arcane.kind).toBe("beam");
    expect(arcane.duration).toBe(5);
    expect(arcane.tickInterval).toBeCloseTo(0.5, 6);
    expect(arcane.range).toBe(8);
    expect(arcane.damage).toBe(28);
    expect(arcane.slow).toBeGreaterThan(0);

    const reflect = s("sword-fall");
    expect(reflect.reflectPct).toBe(1);
    expect(reflect.duration).toBeCloseTo(1.5, 6);
    expect(reflect.shieldPct).toBeUndefined();
    expect(reflect.slow).toBeUndefined();

    const spin = s("thunderclap");
    expect(spin.groundFollowPlayer).toBe(true);
    expect(spin.groundDuration).toBe(3);
    expect(spin.groundDamageMul).toBeCloseTo(0.5, 6);
    expect(spin.damage).toBe(110);

    const totem = s("magma-totem");
    expect(totem.zoneOnly).toBe(true);
    expect(totem.groundDuration).toBe(10);
    expect(totem.aoeRadius).toBe(7);
    expect(totem.damage).toBe(30);
    expect(totem.groundDamageMul).toBeCloseTo(0.5, 6);
    expect(totem.groundFollowPlayer).toBeUndefined();

    const glaive = s("glaive-toss");
    expect(glaive.splitGenerations).toBe(3);
    expect(glaive.splitRange).toBe(4);
    expect(glaive.bounces).toBeUndefined();

    const backlash = s("rogue-backlash");
    expect(backlash.damage).toBe(170);
    expect(backlash.slow).toBeCloseTo(0.3, 6);
    expect(backlash.slowDur).toBeCloseTo(2, 6);

    const rush = s("fel-rush");
    expect(rush.desc).toContain("战刃横扫");
    expect(rush.desc).toContain("4 秒");
    const kick = s("flying-kick");
    expect(kick.followUpHits).toBe(2);
    expect(kick.followUpRange).toBeCloseTo(4.5, 6);
    expect(kick.followUpDamageMul).toBeCloseTo(0.5, 6);
    expect(kick.comboGain).toBe(1);

    const fire = s("flame-volley");
    expect(fire.count ?? 1).toBe(1);
    expect(fire.bounces).toBe(3);
    expect(fire.bounceDamageMul).toBeCloseTo(0.75, 6);

    const hammer = s("hammer-toss");
    expect(hammer.kind).toBe("cone");
    expect(hammer.range).toBeCloseTo(4.5, 6);
    expect(hammer.healPct).toBeCloseTo(0.04, 6);

    const pierce = s("piercing-shot");
    expect(pierce.name).toBe("穿透射击");
    expect(pierce.inPool).toBe(true);
    expect(pierce.pierce).toBe(8);
    expect(pierce.dotDps).toBe(30);
    expect(s("wind-piercer").inPool).toBe(false);

    expect(s("shadow-blast").desc).toContain("吸附拉拢");
    expect(s("immolation-aura").groundFollowPlayer).toBe(true);
    expect(s("consecration-wave").groundFollowPlayer).toBeUndefined();
  });

  it("自疗职业执行治疗税：保留 healPct 自疗，技能伤害下调至牧师约15%/圣骑约12%档位", () => {
    const s = (id: string) => getLearnableSkill(id)!;
    expect(s("holy-surge").healPct).toBeCloseTo(0.05, 8);
    expect(s("hammer-toss").healPct).toBeCloseTo(0.04, 8);
    expect(s("shadow-word-pain").dotDps).toBeCloseTo(217, 8);
    expect(s("holy-surge").damage).toBe(212);
    expect(s("shadow-blast").damage).toBe(272);
    expect(s("sacred-halo").damage).toBe(20);
    expect(s("shadow-whip").damage).toBe(83);
    expect(s("judgement").damage).toBe(550);
    expect(s("hammer-toss").damage).toBe(150);
    expect(s("consecration-wave").damage).toBe(14);
    expect(s("holy-lance").damage).toBe(290);
    expect(s("avengers-shield").damage).toBe(185);
    expect(s("avengers-shield").groupDpsFactor).toBe(1.7);
  });

  it("恶魔猎手：战刃斩命中回复 1 点邪能，眼棱伤害与邪能冲锋冷却已补强", () => {
    const dh = getClass("demon-hunter");
    expect(dh.passive.desc).toContain("1 点邪能");
    expect(dh.startSkill.desc).toContain("1 点邪能");
    const s = (id: string) => getLearnableSkill(id)!;
    expect(s("eye-beam").damage).toBe(1056);
    expect(s("fel-rush").cooldown).toBe(10);
    expect(s("fel-rush").desc).toContain("冷却 10 秒");
  });

  it("潜行者：10 点连击点上限、4 个终结技与移除诡刃回旋", () => {
    const rogue = getClass("rogue");
    expect(rogue.resource.max).toBe(10);
    const s = (id: string) => getLearnableSkill(id)!;
    expect(s("fan-of-knives").comboGain).toBe(1);
    expect(s("shadowstep").comboGain).toBe(1);
    expect(s("shadowstep").nextCrit).toBe(true);
    expect(s("shadowstep").decoyDuration).toBe(2);
    expect(s("blade-dance").inPool).toBe(false);
    expect(s("smoke-bomb").comboConsume).toBe(true);
    expect(s("smoke-bomb").stealthDuration).toBeGreaterThan(0);
    expect(s("smoke-bomb").evasionBonus).toBeUndefined();
    expect(s("smoke-bomb").postStealthEvasionBonus).toBeCloseTo(0.5);
    expect(s("smoke-bomb").postStealthEvasionDuration).toBe(4);
    expect(s("smoke-bomb").postStealthEvasionMeleeOnly).toBe(true);
    expect(s("venom-spray").comboConsume).toBe(true);
    expect(s("eviscerate").comboConsume).toBe(true);
    expect(s("slice-and-dice").kind).toBe("buff");
    expect(s("slice-and-dice").comboConsume).toBe(true);
    expect(s("slice-and-dice").atkSpeedPerPoint).toBeCloseTo(0.1);
    expect(s("slice-and-dice").atkSpeedCap).toBe(2);
    expect(s("slice-and-dice").cooldown).toBe(0);
    expect(s("slice-and-dice").durationPerCombo).toBe(2);
    expect(s("blood-edge").basicDmgBonus).toBeCloseTo(0.1);
    expect(s("blood-edge").basicDmgPerPoint).toBeUndefined();
    expect(s("blood-edge").basicDmgCap).toBeUndefined();
    expect(s("blood-edge").basicHealPct).toBeCloseTo(0.1);
    expect(s("blood-edge").healDamagePct).toBeCloseTo(0.1);
    expect(s("blood-edge").cooldown).toBe(0);
    expect(s("blood-edge").durationPerCombo).toBe(1);
    expect(s("blood-edge").castHealPctPerCombo).toBeCloseTo(0.008);
    expect(s("blood-edge").desc).toContain("固定提高 10%");
    expect(s("blood-edge").desc).toContain("额外对敌人造成伤害");
    expect(s("blood-edge").castHealPct).toBeUndefined();
    expect(s("blood-edge").duration).toBeUndefined();
    expect(s("slice-and-dice").duration).toBeUndefined();
    expect(getClass("rogue").startSkill.desc).toContain("1 点连击点");
  });

  it("盗贼技能伤害整体 +10%，刀扇半径 +1.5 且伤害改为 80（含退池技能）", () => {
    const s = (id: string) => getLearnableSkill(id)!;
    expect(getClass("rogue").startSkill.damage).toBeCloseTo(48.4, 6);
    expect(s("smoke-bomb").damage).toBeCloseTo(176, 6);
    expect(s("smoke-bomb").dotDps).toBeCloseTo(6.6, 6);
    expect(s("rogue-backlash").damage).toBe(170);
    expect(s("eviscerate").damage).toBeCloseTo(253, 6);
    expect(s("vanish").damage).toBeCloseTo(616, 6);
    expect(s("shadowstep").damage).toBeCloseTo(633.6, 6);
    expect(s("venom-spray").damage).toBeCloseTo(112.2, 6);
    expect(s("venom-spray").dotDps).toBeCloseTo(7.7, 6);
    expect(s("shadow-cross").damage).toBeCloseTo(305.8, 6);
    expect(s("blade-dance").damage).toBeCloseTo(49.5, 6);
    const fan = s("fan-of-knives");
    expect(fan.aoeRadius).toBeCloseTo(5.5 + 1.5, 6);
    expect(fan.damage).toBe(80);
  });
});

describe("学习与职能冷却规则", () => {
  it("learnSkill 记录已学技能并初始化冷却为 0，重复学习为空操作", () => {
    const run = createRun("warrior");
    expect(run.learnedSkills).toEqual([]);
    learnSkill(run, "charge");
    expect(run.learnedSkills).toEqual(["charge"]);
    expect(run.skillCooldowns.charge).toBe(0);
    run.skillCooldowns.charge = 3;
    learnSkill(run, "charge");
    expect(run.skillCooldowns.charge).toBe(3);
  });

  it("不能跨职业学习专属技能，未知技能抛错", () => {
    const run = createRun("mage");
    expect(() => learnSkill(run, "charge")).toThrow(/不属于职业/);
    expect(() => learnSkill(run, "nope")).toThrow(/未知技能/);
    expect(run.learnedSkills).toEqual([]);
  });

  it("片伤技能最多学 5 个，超过职能上限抛错；全部候选只来自本职业", () => {
    const run = createRun("rogue");
    expect(
      learnableSkillCandidates(run).every((s) => s.classId === "rogue"),
    ).toBe(true);
    const allAoes = learnableSkillsOf("rogue").filter((s) => s.role === "aoe");
    const poolAoes = allAoes.filter((s) => s.inPool);
    expect(poolAoes.length).toBe(MAX_AOE_SKILLS);
    for (const aoe of poolAoes) learnSkill(run, aoe.id);
    expect(run.learnedSkills).toHaveLength(MAX_AOE_SKILLS);
    const extraAoe = allAoes.find((s) => !s.inPool)!;
    expect(() => learnSkill(run, extraAoe.id)).toThrow(/已满/);
    const rogueBurst = learnableSkillsOf("rogue").find(
      (s) => s.inPool && s.role === "burst",
    )!;
    learnSkill(run, rogueBurst.id);
    expect(run.learnedSkills).toHaveLength(MAX_LEARNED_SKILLS);
    expect(learnableSkillCandidates(run)).toEqual([]);

    for (const classId of [
      "warrior",
      "mage",
      "hunter",
      "priest",
      "paladin",
      "shaman",
      "demon-hunter",
      "monk",
    ] as const) {
      const other = createRun(classId);
      const pool = learnableSkillsOf(classId).filter((s) => s.inPool);
      expect(pool.length).toBeLessThanOrEqual(MAX_LEARNED_SKILLS);
      for (const s of pool) learnSkill(other, s.id);
      expect(other.learnedSkills).toHaveLength(pool.length);
      expect(learnableSkillCandidates(other)).toEqual([]);
    }
  });

  it("技能冷却受 cooldownMul 影响，精研不再缩短冷却（精研收益集中在伤害）", () => {
    const run = createRun("mage");
    const frost = getLearnableSkill("frostbolt")!;
    expect(skillCooldownTotal(run, frost)).toBeCloseTo(frost.cooldown);
    run.modifiers.cooldownMul = 0.9;
    expect(skillCooldownTotal(run, frost)).toBeCloseTo(frost.cooldown * 0.9);
    run.cardStacks[`mastery-${frost.id}`] = 2;
    expect(skillCooldownTotal(run, frost)).toBeCloseTo(frost.cooldown * 0.9);
  });
});

describe("单伤爆发技能优先索敌", () => {
  it("锁定距离内当前血量最高的目标（不被精英标签或近处小怪干扰），无人返回 null", () => {
    const trashNear = {
      active: true,
      hp: 20,
      maxHp: 20,
      x: 1,
      y: 0,
      elite: false,
    };
    const bruteMid = {
      active: true,
      hp: 120,
      maxHp: 150,
      x: 3,
      y: 0,
      elite: false,
    };
    const eliteLowHp = {
      active: true,
      hp: 80,
      maxHp: 300,
      x: 4,
      y: 0,
      elite: true,
    };
    const tankFar = {
      active: true,
      hp: 500,
      maxHp: 500,
      x: 8,
      y: 0,
      elite: false,
    };
    expect(pickBurstTarget(0, 0, 10, [trashNear, bruteMid, eliteLowHp])).toBe(
      bruteMid,
    );
    expect(pickBurstTarget(0, 0, 10, [trashNear, bruteMid, tankFar])).toBe(
      tankFar,
    );
    expect(pickBurstTarget(0, 0, 5, [trashNear, tankFar])).toBe(trashNear);
    expect(pickBurstTarget(0, 0, 10, [])).toBeNull();
    expect(
      pickBurstTarget(0, 0, 10, [{ ...trashNear, active: false }]),
    ).toBeNull();
  });
});

describe("通用技能保留兼容", () => {
  it("默认通用在池为 0；手动学习保留通用技能仍限 1 个且不影响本职业技能", () => {
    expect(MAX_GENERAL_SKILLS).toBe(1);
    const run = createRun("mage");
    const legacyGeneral = LEARNABLE_SKILLS.filter(
      (s) => s.classId === "general" && !s.inPool,
    );
    expect(legacyGeneral.length).toBeGreaterThanOrEqual(2);
    learnSkill(run, legacyGeneral[0]!.id);
    expect(() => learnSkill(run, legacyGeneral[1]!.id)).toThrow(/已满/);
    expect(
      learnableSkillCandidates(run).every((s) => s.classId !== "general"),
    ).toBe(true);
    learnSkill(run, "flame-volley");
    learnSkill(run, "frostbolt");
    expect(run.learnedSkills.length).toBe(3);
  });
});

describe("回归：单伤索敌严格血量优先与视线过滤", () => {
  it("血量差小于距离刻度时仍优先血量最高者，不因 score 常数放大失真而选错", () => {
    const highHpFar = { active: true, hp: 100.00005, maxHp: 100, x: 5, y: 0 };
    const slightlyLowerNear = {
      active: true,
      hp: 100,
      maxHp: 100,
      x: 0.1,
      y: 0,
    };
    expect(pickBurstTarget(0, 0, 10, [slightlyLowerNear, highHpFar])).toBe(
      highHpFar,
    );
  });

  it("支持 canTarget 过滤墙后不可达目标", () => {
    const highHp = { active: true, hp: 500, maxHp: 500, x: 4, y: 0 };
    const visible = { active: true, hp: 50, maxHp: 50, x: 2, y: 0 };
    expect(
      pickBurstTarget(0, 0, 10, [highHp, visible], (t) => t !== highHp),
    ).toBe(visible);
  });
});
