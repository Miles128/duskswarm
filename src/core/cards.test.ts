import { describe, expect, it } from "vitest";
import cardsJson from "../data/cards.json";
import {
  CARDS,
  CHEST_CARD_IDS,
  CHEST_CARD_MAX_STACKS,
  OVERFLOW_CARD_ID,
  SKILL_UNLOCK_LEVELS,
  cardCategoryLabel,
  eligibleCards,
  isSkillUnlockLevel,
  masteryCardsFor,
  pickCard,
  pickChestCard,
  rollCards,
  skillCardsFor,
} from "./cards";
import { Rng } from "./rng";
import { createRun } from "./run";

describe("升级卡牌基础规则", () => {
  it("卡池 id 唯一，权重与上限有效", () => {
    const ids = new Set(CARDS.map((c) => c.id));
    expect(ids.size).toBe(CARDS.length);
    for (const c of CARDS) {
      expect(c.weight).toBeGreaterThan(0);
      expect(c.maxStacks).toBeGreaterThan(0);
      expect(c.name.length).toBeGreaterThan(0);
    }
  });

  it("rollCards 不放回抽卡，同种子结果一致且不重复", () => {
    const run = createRun("warrior");
    const a = rollCards(run, new Rng(11), 3).map((c) => c.id);
    const b = rollCards(run, new Rng(11), 3).map((c) => c.id);
    expect(a).toEqual(b);
    expect(a.length).toBe(3);
    expect(new Set(a).size).toBe(3);
    for (let seed = 1; seed <= 30; seed++) {
      const rolled = rollCards(run, new Rng(seed), 4);
      expect(new Set(rolled.map((c) => c.id)).size).toBe(rolled.length);
    }
  });

  it("默认在池卡满层后移出 eligibleCards", () => {
    const run = createRun("rogue");
    for (let i = 0; i < 6; i++) pickCard(run, "blade");
    const ids = new Set<string>();
    for (let seed = 1; seed < 60; seed++) {
      for (const c of rollCards(run, new Rng(seed), 3)) ids.add(c.id);
    }
    expect(ids.has("blade")).toBe(false);
    expect(eligibleCards(run).some((c) => c.id === "blade")).toBe(false);
  });

  it("达到上限后再选会抛错，未知卡牌抛错", () => {
    const run = createRun("rogue");
    for (let i = 0; i < 4; i++) pickCard(run, "magnet");
    expect(() => pickCard(run, "magnet")).toThrow(/上限/);
    expect(() => pickCard(run, "nope")).toThrow(/未知/);
  });

  it("旧非默认卡保留实现：体质以外旧功能卡手动选取仍生效", () => {
    const run = createRun("warrior");
    pickCard(run, "swift");
    expect(run.modifiers.moveSpeedMul).toBeCloseTo(1.08);
    pickCard(run, "lethal");
    expect(run.modifiers.critDmgMul).toBeCloseTo(2.25);
    pickCard(run, "wind");
    expect(run.modifiers.cooldownMul).toBeCloseTo(0.88);
    pickCard(run, "regen");
    expect(run.modifiers.regen).toBeCloseTo(0.5);
  });

  it("默认属性卡效果符合新预算标尺", () => {
    const run = createRun("warrior");
    pickCard(run, "blade");
    expect(run.modifiers.damageMul).toBeCloseTo(1.08);
    pickCard(run, "haste");
    expect(run.modifiers.attackSpeedMul).toBeCloseTo(1.08);
    expect(run.modifiers.cooldownMul).toBeCloseTo(1 / 1.08);
    pickCard(run, "precise");
    expect(run.modifiers.critChance).toBeCloseTo(0.11);
    expect(run.modifiers.critDmgMul).toBeCloseTo(2.08);
  });

  it("体质卡每层最大生命乘 1.1 并额外回复 15% 最大生命", () => {
    const run = createRun("mage"); // baseHp 90
    run.hp = 50;
    pickCard(run, "vitality");
    expect(run.maxHp).toBe(Math.round(90 * 1.1));
    expect(run.hp).toBeCloseTo(50 + (run.maxHp - 90) + run.maxHp * 0.15);
  });

  it("6 张宝箱属性卡不进升级池，效果与 10 层上限符合设计", () => {
    expect(CHEST_CARD_IDS).toHaveLength(6);
    expect(CHEST_CARD_MAX_STACKS).toBe(10);
    const run = createRun("warrior");
    const baseHp = run.baseHp;
    for (const id of CHEST_CARD_IDS) {
      const def = CARDS.find((c) => c.id === id);
      expect(def?.inDefaultPool).toBe(false);
      expect(def?.maxStacks).toBe(10);
      expect(eligibleCards(run).some((c) => c.id === id)).toBe(false);
    }
    for (let seed = 1; seed <= 30; seed++) {
      const rolled = rollCards(run, new Rng(seed), 4);
      expect(rolled.some((c) => c.id.startsWith("chest-"))).toBe(false);
    }

    pickChestCard(run, "chest-hp");
    expect(run.maxHp).toBe(Math.round(baseHp * 1.1));
    pickChestCard(run, "chest-speed");
    expect(run.modifiers.moveSpeedMul).toBeCloseTo(1.02);
    pickChestCard(run, "chest-attack-speed");
    expect(run.modifiers.attackSpeedMul).toBeCloseTo(1.05);
    pickChestCard(run, "chest-damage");
    expect(run.modifiers.damageMul).toBeCloseTo(1.08);
    pickChestCard(run, "chest-regen");
    expect(run.modifiers.regen).toBeCloseTo(0.5);
    pickChestCard(run, "chest-mana-orb");
    expect(run.modifiers.manaRegenAdd).toBeCloseTo(1);
    expect(run.modifiers.rageRegenAdd).toBeCloseTo(1);
    expect(run.modifiers.energyRegenAdd).toBeCloseTo(1);

    // 血量卡按基础值线性叠加 10 层：基础生命 × 2.0，不滚雪球
    for (let i = 1; i < 10; i++) pickChestCard(run, "chest-hp");
    expect(run.modifiers.maxHpMul).toBeCloseTo(2);
    expect(run.maxHp).toBe(Math.round(baseHp * 2));
  });

  it("疗伤卡即时回血且满血不入池", () => {
    const run = createRun("warrior");
    run.hp = 10;
    expect(eligibleCards(run).some((c) => c.id === "heal")).toBe(true);
    pickCard(run, "heal");
    expect(run.hp).toBeCloseTo(10 + 130 * 0.35);
  });

  it("池子抽干到只剩疗伤时返回疗伤，不会死循环", () => {
    const run = createRun("warrior");
    let guard = 0;
    while (eligibleCards(run).some((c) => c.id !== "heal") && guard++ < 500) {
      const next = eligibleCards(run).find((c) => c.id !== "heal");
      if (!next) break;
      pickCard(run, next.id);
    }
    run.hp = run.maxHp * 0.5;
    const cards = rollCards(run, new Rng(1), 4);
    expect(cards.map((c) => c.id)).toEqual(["heal"]);
  });

  it("满血且全部常规卡满层抽空卡池时返回余烬精华兜底，可重复选取不死锁", () => {
    const run = createRun("mage");
    let guard = 0;
    while (
      eligibleCards(run).some(
        (c) => c.id !== "heal" && c.id !== OVERFLOW_CARD_ID,
      ) &&
      guard++ < 2000
    ) {
      const next = eligibleCards(run).find(
        (c) => c.id !== "heal" && c.id !== OVERFLOW_CARD_ID,
      );
      if (!next) break;
      pickCard(run, next.id);
    }
    run.hp = run.maxHp;
    expect(eligibleCards(run).map((c) => c.id)).toEqual([OVERFLOW_CARD_ID]);
    for (const lv of [3, 4, 22]) {
      const rolled = rollCards(run, new Rng(7), 4, lv);
      expect(rolled.map((c) => c.id)).toEqual([OVERFLOW_CARD_ID]);
      const beforeDmg = run.modifiers.damageMul;
      pickCard(run, OVERFLOW_CARD_ID);
      expect(run.modifiers.damageMul).toBeCloseTo(beforeDmg * 1.03, 8);
    }
  });

  it("尸爆、弹射、连锁闪电移出默认卡池但保留实现", () => {
    const run = createRun("warrior");
    for (const id of ["corpse-blast", "ricochet", "chain-lightning"]) {
      const def = CARDS.find((c) => c.id === id);
      expect(def?.inDefaultPool).toBe(false);
      expect(eligibleCards(run).some((c) => c.id === id)).toBe(false);
    }
    const legacy = createRun("warrior");
    pickCard(legacy, "corpse-blast");
    expect(legacy.modifiers.corpseExplosionChance).toBeCloseTo(0.25);
    pickCard(legacy, "ricochet");
    expect(legacy.modifiers.bounceCount).toBe(1);
    pickCard(legacy, "chain-lightning");
    expect(legacy.modifiers.chainLightningChance).toBeCloseTo(0.22);
  });
});

describe("技能解锁等级与类别角标", () => {
  it("技能解锁等级节点只出新技能卡，其他等级不出；所有职业在节点内学满在池技能", () => {
    expect(SKILL_UNLOCK_LEVELS).toEqual([2, 4, 6, 8, 10, 12]);
    expect(isSkillUnlockLevel(2)).toBe(true);
    expect(isSkillUnlockLevel(12)).toBe(true);
    expect(isSkillUnlockLevel(1)).toBe(false);
    expect(isSkillUnlockLevel(3)).toBe(false);

    for (const classId of [
      "warrior",
      "mage",
      "hunter",
      "rogue",
      "priest",
      "paladin",
      "shaman",
      "demon-hunter",
      "monk",
    ] as const) {
      const run = createRun(classId, 7);
      const totalPoolSkills = skillCardsFor(run).length;
      expect(totalPoolSkills).toBeGreaterThan(0);
      for (const level of SKILL_UNLOCK_LEVELS) {
        if (skillCardsFor(run).length === 0) continue;
        const rolled = rollCards(run, new Rng(level * 31), 4, level);
        expect(rolled.length).toBeGreaterThan(0);
        expect(rolled.every((c) => c.category === "skill")).toBe(true);
        expect(new Set(rolled.map((c) => c.id)).size).toBe(rolled.length);
        pickCard(run, rolled[0]!.id);
      }
      expect(skillCardsFor(run)).toEqual([]);
      expect(run.learnedSkills).toHaveLength(totalPoolSkills);
      for (let i = 0; i < 30; i++) {
        const rolled = rollCards(run, new Rng(i + 1), 4, 3);
        expect(rolled.some((c) => c.category === "skill")).toBe(false);
      }
    }
  });

  it("类别标签正确且默认新技能卡均带 skill 类别", () => {
    expect(cardCategoryLabel("skill")).toBe("新技能");
    expect(cardCategoryLabel("mastery")).toBe("精研");
    expect(cardCategoryLabel("awaken")).toBe("觉醒");
    expect(cardCategoryLabel("attribute")).toBe("属性");
    expect(cardCategoryLabel("heal")).toBe("恢复");
    expect(cardCategoryLabel("mechanic")).toBe("特效");

    const run = createRun("warrior");
    for (const card of skillCardsFor(run)) expect(card.category).toBe("skill");
    const startMastery = masteryCardsFor(run).find((c) =>
      c.id.startsWith("mastery-start-"),
    );
    expect(startMastery?.category).toBe("mastery");
    expect(startMastery?.desc).toContain("25%");
  });
});

describe("职业被动天赋卡", () => {
  const CLASS_IDS = [
    "warrior",
    "mage",
    "hunter",
    "rogue",
    "priest",
    "paladin",
    "shaman",
    "demon-hunter",
    "monk",
  ] as const;

  it("每职业恰好 4 张天赋卡，类别/权重/层数合法，且只进本职业卡池", () => {
    const talents = CARDS.filter((c) => c.category === "talent");
    expect(talents).toHaveLength(36);
    for (const classId of CLASS_IDS) {
      const own = talents.filter((c) => c.classId === classId);
      expect(own).toHaveLength(4);
      for (const card of own) {
        expect(card.inDefaultPool).toBe(true);
        expect(card.maxStacks).toBe(1);
        expect(card.weight).toBe(9);
        expect(card.rarity).toBe("rare");
        expect(card.desc.length).toBeGreaterThan(0);
      }
      const run = createRun(classId);
      const eligible = new Set(eligibleCards(run).map((c) => c.id));
      for (const card of own) expect(eligible.has(card.id)).toBe(true);
      for (const other of talents) {
        if (other.classId === classId) continue;
        expect(eligible.has(other.id)).toBe(false);
      }
    }
  });

  it("天赋卡在非技能解锁等级可被抽到，抽到后从本职业池移除；技能解锁等级不出天赋", () => {
    const run = createRun("warrior", 9);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 120; seed++) {
      const rolled = rollCards(run, new Rng(seed), 4, 3);
      for (const c of rolled) {
        if (c.category === "talent") seen.add(c.id);
      }
    }
    expect(seen.size).toBe(4);
    pickCard(run, "talent-warrior-flurry");
    expect(
      eligibleCards(run).some((c) => c.id === "talent-warrior-flurry"),
    ).toBe(false);
    const skillLevelRolled = rollCards(run, new Rng(3), 4, 2);
    expect(skillLevelRolled.every((c) => c.category === "skill")).toBe(true);
  });

  it("36 张天赋卡逐张选取后写入对应机制参数", () => {
    const cases: Array<{
      classId: (typeof CLASS_IDS)[number];
      id: string;
      check: (run: ReturnType<typeof createRun>) => void;
    }> = [
      {
        classId: "warrior",
        id: "talent-warrior-flurry",
        check: (r) => {
          expect(r.modifiers.flurryPerStack).toBeCloseTo(0.15);
          expect(r.modifiers.flurryMaxStacks).toBe(3);
          expect(r.modifiers.flurryDuration).toBe(4);
        },
      },
      {
        classId: "warrior",
        id: "talent-warrior-titans-grip",
        check: (r) => {
          expect(r.modifiers.titanGripRadius).toBeCloseTo(1.8);
          expect(r.modifiers.titanGripMaxTargets).toBe(2);
          expect(r.modifiers.titanGripDamagePct).toBeCloseTo(0.45);
        },
      },
      {
        classId: "warrior",
        id: "talent-warrior-blood-craze",
        check: (r) => {
          expect(r.modifiers.bloodCrazeHealPctPerSec).toBeCloseTo(0.012);
          expect(r.modifiers.bloodCrazeDuration).toBe(4);
        },
      },
      {
        classId: "warrior",
        id: "talent-warrior-second-wind",
        check: (r) => {
          expect(r.modifiers.secondWindThreshold).toBeCloseTo(0.35);
          expect(r.modifiers.secondWindHealPct).toBeCloseTo(0.2);
          expect(r.modifiers.secondWindDuration).toBe(5);
          expect(r.modifiers.secondWindCooldown).toBe(25);
          expect(r.modifiers.secondWindSlowRadius).toBe(3);
          expect(r.modifiers.secondWindSlowPct).toBeCloseTo(0.3);
          expect(r.modifiers.secondWindSlowDuration).toBe(3);
        },
      },
      {
        classId: "mage",
        id: "talent-mage-ignite",
        check: (r) => {
          expect(r.modifiers.critDotPct).toBeCloseTo(0.25);
          expect(r.modifiers.critDotDur).toBe(4);
        },
      },
      {
        classId: "mage",
        id: "talent-mage-shatter",
        check: (r) => {
          expect(r.modifiers.shatterRadius).toBeCloseTo(1.8);
          expect(r.modifiers.shatterDamagePct).toBeCloseTo(0.45);
          expect(r.modifiers.shatterSlowPct).toBeCloseTo(0.3);
          expect(r.modifiers.shatterSlowDuration).toBeCloseTo(1.5);
          expect(r.modifiers.shatterCooldown).toBeCloseTo(1.5);
        },
      },
      {
        classId: "mage",
        id: "talent-mage-clearcasting",
        check: (r) => {
          expect(r.modifiers.clearcastingChance).toBeCloseTo(0.2);
          expect(r.modifiers.clearcastingCooldownCut).toBeCloseTo(1.5);
          expect(r.modifiers.clearcastingDuration).toBe(6);
        },
      },
      {
        classId: "mage",
        id: "talent-mage-hot-streak",
        check: (r) => {
          expect(r.modifiers.hotStreakThreshold).toBe(2);
          expect(r.modifiers.hotStreakExplosionRadius).toBe(2);
          expect(r.modifiers.hotStreakExplosionPct).toBeCloseTo(0.5);
        },
      },
      {
        classId: "hunter",
        id: "talent-hunter-piercing-shots",
        check: (r) => {
          expect(r.modifiers.critDotPct).toBeCloseTo(0.3);
          expect(r.modifiers.critDotDur).toBe(4);
        },
      },
      {
        classId: "hunter",
        id: "talent-hunter-lone-wolf",
        check: (r) => {
          expect(r.modifiers.loneWolfSplitCount).toBe(2);
          expect(r.modifiers.loneWolfSplitDamagePct).toBeCloseTo(0.35);
        },
      },
      {
        classId: "hunter",
        id: "talent-hunter-lock-and-load",
        check: (r) => {
          expect(r.modifiers.lockAndLoadInterval).toBe(6);
          expect(r.modifiers.lockAndLoadKillRefreshChance).toBeCloseTo(0.2);
          expect(r.lockAndLoadTimer).toBe(0);
        },
      },
      {
        classId: "hunter",
        id: "talent-hunter-sniper-training",
        check: (r) => {
          expect(r.modifiers.sniperRequiredTime).toBe(2);
          expect(r.modifiers.sniperPierce).toBe(5);
        },
      },
      {
        classId: "rogue",
        id: "talent-rogue-seal-fate",
        check: (r) => expect(r.modifiers.sealFateComboBonus).toBe(1),
      },
      {
        classId: "rogue",
        id: "talent-rogue-lethality",
        check: (r) => {
          expect(r.modifiers.lethalityThreshold).toBeCloseTo(0.4);
          expect(r.modifiers.lethalityDamagePct).toBeCloseTo(0.6);
        },
      },
      {
        classId: "rogue",
        id: "talent-rogue-deadly-poison",
        check: (r) => {
          expect(r.modifiers.startPoisonPct).toBeCloseTo(0.3);
          expect(r.modifiers.startPoisonDur).toBe(4);
        },
      },
      {
        classId: "rogue",
        id: "talent-rogue-nightstalker",
        check: (r) => {
          expect(r.modifiers.nightstalkerComboBonus).toBe(2);
          expect(r.modifiers.nightstalkerSplashRadius).toBeCloseTo(1.5);
          expect(r.modifiers.nightstalkerSplashPct).toBeCloseTo(0.4);
        },
      },
      {
        classId: "priest",
        id: "talent-priest-surge-of-light",
        check: (r) => {
          expect(r.modifiers.surgeOfLightChance).toBeCloseTo(0.25);
          expect(r.modifiers.surgeOfLightHealPct).toBeCloseTo(0.02);
          expect(r.modifiers.surgeOfLightMana).toBe(4);
        },
      },
      {
        classId: "priest",
        id: "talent-priest-vampiric-embrace",
        check: (r) => expect(r.modifiers.lifestealPct).toBeCloseTo(0.04),
      },
      {
        classId: "priest",
        id: "talent-priest-spirit-tap",
        check: (r) => {
          expect(r.modifiers.spiritTapDuration).toBe(6);
          expect(r.modifiers.spiritTapManaPerSec).toBe(2);
          expect(r.modifiers.spiritTapBounceTargets).toBe(1);
          expect(r.modifiers.spiritTapBounceDamagePct).toBeCloseTo(0.5);
          expect(r.modifiers.spiritTapBounceRange).toBe(5);
        },
      },
      {
        classId: "priest",
        id: "talent-priest-spirit-of-redemption",
        check: (r) => {
          expect(r.modifiers.spiritOfRedemptionHealPct).toBeCloseTo(0.35);
          expect(r.modifiers.spiritOfRedemptionInvuln).toBeCloseTo(2.5);
        },
      },
      {
        classId: "paladin",
        id: "talent-paladin-seal-of-command",
        check: (r) => {
          expect(r.modifiers.sealOfCommandChance).toBeCloseTo(0.25);
          expect(r.modifiers.sealOfCommandRadius).toBeCloseTo(2.2);
          expect(r.modifiers.sealOfCommandDamagePct).toBeCloseTo(0.6);
        },
      },
      {
        classId: "paladin",
        id: "talent-paladin-vengeance",
        check: (r) => {
          expect(r.modifiers.vengeanceMaxStacks).toBe(3);
          expect(r.modifiers.vengeanceShockRadius).toBeCloseTo(2.4);
          expect(r.modifiers.vengeanceShockDamagePct).toBeCloseTo(0.8);
        },
      },
      {
        classId: "paladin",
        id: "talent-paladin-ardent-defender",
        check: (r) => {
          expect(r.modifiers.ardentDefenderThreshold).toBeCloseTo(0.35);
          expect(r.modifiers.ardentDefenderLowHpDr).toBeCloseTo(0.2);
          expect(r.modifiers.ardentDefenderSaveHealPct).toBeCloseTo(0.2);
          expect(r.modifiers.ardentDefenderCooldown).toBe(60);
        },
      },
      {
        classId: "paladin",
        id: "talent-paladin-reckoning",
        check: (r) => {
          expect(r.modifiers.reckoningChance).toBeCloseTo(0.25);
          expect(r.modifiers.reckoningDamageMul).toBeCloseTo(1.5);
        },
      },
      {
        classId: "demon-hunter",
        id: "talent-demon-hunter-fel-carapace",
        check: (r) => {
          expect(r.modifiers.dhTransformExtraDr).toBeCloseTo(0.2);
          expect(r.modifiers.dhTransformHealPct).toBeCloseTo(0.15);
        },
      },
      {
        classId: "demon-hunter",
        id: "talent-demon-hunter-soul-harvest",
        check: (r) => {
          expect(r.modifiers.dhKillHealPct).toBeCloseTo(0.02);
        },
      },
      {
        classId: "demon-hunter",
        id: "talent-demon-hunter-evasive-leap",
        check: (r) => {
          expect(r.modifiers.dhDashShieldPct).toBeCloseTo(0.08);
          expect(r.modifiers.dhDashShieldDur).toBe(4);
        },
      },
      {
        classId: "demon-hunter",
        id: "talent-demon-hunter-relentless-hunt",
        check: (r) => {
          expect(r.modifiers.dhKillUltCdCut).toBeCloseTo(1.5);
        },
      },
      {
        classId: "shaman",
        id: "talent-shaman-earth-ward",
        check: (r) => {
          expect(r.modifiers.shamanEarthExtraDr).toBeCloseTo(0.1);
          expect(r.modifiers.shamanEarthHealBonusPct).toBeCloseTo(0.015);
        },
      },
      {
        classId: "shaman",
        id: "talent-shaman-storm-renewal",
        check: (r) => {
          expect(r.modifiers.shamanFinisherHealPct).toBeCloseTo(0.06);
        },
      },
      {
        classId: "shaman",
        id: "talent-shaman-conduction",
        check: (r) => {
          expect(r.modifiers.critDotPct).toBeCloseTo(0.25);
          expect(r.modifiers.critDotDur).toBe(4);
        },
      },
      {
        classId: "shaman",
        id: "talent-shaman-earth-resonance",
        check: (r) => {
          expect(r.modifiers.shamanEarthDamageBonus).toBeCloseTo(0.12);
        },
      },
      {
        classId: "monk",
        id: "talent-monk-drunk-guard",
        check: (r) => {
          expect(r.modifiers.monkShieldDr).toBeCloseTo(0.12);
        },
      },
      {
        classId: "monk",
        id: "talent-monk-breath",
        check: (r) => {
          expect(r.modifiers.monkComboHealPct).toBeCloseTo(0.01);
        },
      },
      {
        classId: "monk",
        id: "talent-monk-iron-step",
        check: (r) => {
          expect(r.modifiers.dashGuardDuration).toBe(2);
          expect(r.modifiers.dashGuardDr).toBeCloseTo(0.2);
        },
      },
      {
        classId: "monk",
        id: "talent-monk-flowing-dodge",
        check: (r) => {
          expect(r.modifiers.perfectDodgeExtraHealPct).toBeCloseTo(0.05);
          expect(r.modifiers.perfectDodgeExtraResource).toBe(1);
        },
      },
    ];
    expect(cases).toHaveLength(36);
    for (const item of cases) {
      const run = createRun(item.classId);
      const def = CARDS.find((c) => c.id === item.id);
      expect(def, item.id).toBeTruthy();
      expect(def?.category).toBe("talent");
      pickCard(run, item.id);
      item.check(run);
    }
  });

  it("天赋卡类别标签为「天赋」", () => {
    expect(cardCategoryLabel("talent")).toBe("天赋");
  });
});

describe("卡牌数据文件驱动", () => {
  it("CARDS 元数据逐项与 data/cards.json 一致", () => {
    expect(CARDS).toHaveLength(cardsJson.length);
    for (const raw of cardsJson) {
      const def = CARDS.find((c) => c.id === raw.id);
      expect(def).toBeTruthy();
      expect(def?.name).toBe(raw.name);
      expect(def?.desc).toBe(raw.desc);
      expect(def?.weight).toBe(raw.weight);
      expect(def?.maxStacks).toBe(raw.maxStacks);
      expect(def?.rarity).toBe(raw.rarity);
      expect(def?.category).toBe(raw.category);
      expect(def?.inDefaultPool).toBe(raw.inDefaultPool);
    }
  });
});
