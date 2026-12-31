import { describe, expect, it } from "vitest";
import { CLASSES } from "./classes";
import { LEARNABLE_SKILLS } from "./skills";
import { POOL_AOE_BY_CLASS } from "./skills";
import {
  basicAttackVisualFor,
  callBodyTextureKey,
  orbitBodyTextureKey,
  skillSigilTextureKey,
} from "./skillVisuals";
import {
  SKILL_SIGNATURES,
  skillSignatureAccent,
  skillSignatureFor,
} from "./skillVisuals";

describe("技能专属视觉签名", () => {
  it("每个可学习技能都有与归属一致的视觉签名，默认池 46 个 motif 与签名标签全唯一", () => {
    const motifs = new Set<string>();
    const tags = new Set<string>();
    for (const skill of LEARNABLE_SKILLS) {
      const sig = SKILL_SIGNATURES[skill.id];
      expect(sig, `缺少视觉签名 ${skill.id}`).toBeDefined();
      expect(sig!.skillId).toBe(skill.id);
      expect(sig!.owner).toBe(skill.classId);
      expect(sig!.motif.length).toBeGreaterThan(3);
      expect(sig!.signatureTag.length).toBeGreaterThan(3);
      expect(sig!.accent).toMatch(/^#[0-9a-f]{6}$/i);
      expect(sig!.sigil.length).toBeGreaterThan(2);
      if (skill.inPool) {
        expect(sig!.owner).toBe(skill.classId);
        expect(motifs.has(sig!.motif), `重复 motif ${sig!.motif}`).toBe(false);
        expect(
          tags.has(sig!.signatureTag),
          `重复标签 ${sig!.signatureTag}`,
        ).toBe(false);
        motifs.add(sig!.motif);
        tags.add(sig!.signatureTag);
      }
    }
    expect(motifs.size).toBe(46);
  });

  it("默认池全部为本职业专属，每职业 1 单伤 + 4 片伤（潜行者 5 片伤）且通用池为 0", () => {
    const pool = LEARNABLE_SKILLS.filter((s) => s.inPool);
    expect(pool).toHaveLength(46);
    expect(pool.filter((s) => s.classId === "general")).toHaveLength(0);
    for (const c of CLASSES) {
      const own = pool.filter((s) => s.classId === c.id);
      const expectedAoe = POOL_AOE_BY_CLASS[c.id];
      expect(own).toHaveLength(1 + expectedAoe);
      expect(own.filter((s) => s.role === "burst")).toHaveLength(1);
      expect(own.filter((s) => s.role === "aoe")).toHaveLength(expectedAoe);
    }
  });

  it("关键技能的弹体、坠落物与光束贴图直接对应技能名称与职业特色意象", () => {
    expect(skillSignatureFor("frostbolt").bulletVisual).toBe("ice-lance");
    expect(skillSignatureFor("serpent-sting").bulletVisual).toBe("fang");
    expect(skillSignatureFor("multi-shot").bulletVisual).toBe("arrow");
    expect(skillSignatureFor("piercing-shot").bulletVisual).toBe("gale-lance");
    expect(skillSignatureFor("piercing-shot").impact).toBe("wind");
    expect(skillSignatureFor("wind-piercer").bulletVisual).toBe("gale-lance");
    expect(skillSignatureFor("hunter-net").bulletVisual).toBe("net");
    expect(skillSignatureFor("smoke-bomb").bulletVisual).toBe("bomb");
    expect(skillSignatureFor("volley").callBody).toBe("arrow");
    expect(skillSignatureFor("sword-wave").impact).toBe("sweep-cone");
    expect(skillSignatureFor("sword-fall").impact).toBe("shield-wave");
    expect(skillSignatureFor("fan-of-knives").impact).toBe("knife-fan");
    expect(skillSignatureFor("venom-spray").impact).toBe("venom-fan");
    expect(skillSignatureFor("meteor").callBody).toBe("meteor");
    expect(skillSignatureFor("holy-surge").impact).toBe("halo");
    expect(skillSignatureFor("shadow-whip").beamStyle).toBe("shadow");
    expect(skillSignatureFor("vanish").impact).toBe("smoke");
    expect(skillSignatureFor("judgement").callBody).toBe("hammer");
    expect(skillSignatureFor("seismic-rend").beamStyle).toBe("fissure");
    expect(skillSignatureFor("arcane-beam").beamStyle).toBe("arcane");
    expect(skillSignatureFor("shadow-word-pain").beamStyle).toBe("shadow");
    expect(skillSignatureFor("holy-lance").beamStyle).toBe("holy");
    expect(skillSignatureFor("seraph-orbit").beamStyle).toBe("holy");
    expect(skillSignatureFor("shadow-cross").impact).toBe("shadow-cross");
    expect(skillSignatureFor("blade-dance").orbitBody).toBe("knife");
    expect(skillSignatureFor("sacred-halo").orbitBody).toBe("holy-cross");
    expect(skillSignatureFor("hammer-toss").orbitBody).toBeUndefined();
    expect(skillSignatureFor("hammer-toss").impact).toBe("sweep-cone");
  });

  it("各形态默认池技能都配齐对应专属贴图映射字段", () => {
    for (const s of LEARNABLE_SKILLS.filter((x) => x.inPool)) {
      const sig = skillSignatureFor(s.id);
      expect(skillSigilTextureKey(sig.sigil)).toMatch(/^fx-sig-/);
      if (s.kind === "projectile") expect(sig.bulletVisual).toBeDefined();
      if (s.kind === "call") {
        expect(sig.callBody).toBeDefined();
        expect(callBodyTextureKey(sig.callBody!)).toMatch(/^fx-sig-body-/);
      }
      if (s.kind === "orbit") {
        expect(sig.orbitBody).toBeDefined();
        expect(orbitBodyTextureKey(sig.orbitBody!)).toMatch(/^fx-sig-body-/);
      }
      if (s.kind === "beam") expect(sig.beamStyle).toBeDefined();
      if (s.kind === "buff") expect(sig.sigil).toBeDefined();
    }
  });

  it("图标与色板强调色一致，未知技能回退颜色稳定", () => {
    for (const s of LEARNABLE_SKILLS) {
      expect(skillSignatureAccent(s.id)).toBe(SKILL_SIGNATURES[s.id]!.accent);
    }
    expect(skillSignatureAccent("不存在的技能")).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe("职业技能化普攻刀光映射", () => {
  it("每个职业都有独立刀光贴图与扫掠参数，且贴图 key 非空不重复", () => {
    const ids = [
      "warrior",
      "paladin",
      "rogue",
      "hunter",
      "demon-hunter",
      "monk",
      "shaman",
      "mage",
      "priest",
    ];
    const keys = new Set<string>();
    for (const id of ids) {
      const v = basicAttackVisualFor(id);
      expect(
        v.slashKey.startsWith("fx-slash-") || v.slashKey === "fx-vfx-slash",
      ).toBe(true);
      expect(v.duration).toBeGreaterThan(0.1);
      expect(v.duration).toBeLessThan(0.3);
      expect(v.spanMul).toBeGreaterThan(0.8);
      expect(v.spanMul).toBeLessThanOrEqual(1.05);
      keys.add(v.slashKey);
    }
    expect(keys.size).toBeGreaterThanOrEqual(7);
    expect(basicAttackVisualFor("未知职业").slashKey).toBe("fx-vfx-slash");
  });
});
