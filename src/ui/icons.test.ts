import { describe, expect, it } from "vitest";
import { CLASSES } from "../core/classes";
import { LEARNABLE_SKILLS } from "../core/skills";
import {
  CLASS_ICON,
  CLASS_PORTRAIT,
  FINISHER_ICON,
  SKILL_ICON,
  START_SKILL_ICON,
  ULT_ICON,
  cardIconSvg,
  icon,
} from "./icons";

describe("职业与技能图标注册", () => {
  it("全部 9 个职业在 CLASS_ICON / 初始技能 / 终结技 / 大招 / 胸像映射中齐全", () => {
    expect(CLASSES).toHaveLength(9);
    for (const c of CLASSES) {
      for (const raw of [
        CLASS_ICON[c.id],
        START_SKILL_ICON[c.id],
        FINISHER_ICON[c.id],
        ULT_ICON[c.id],
      ]) {
        expect(raw).toContain("<svg");
        expect(raw).toContain('fill="currentColor"');
        expect(raw).not.toContain("<rect");
      }
      expect(CLASS_PORTRAIT[c.id]).toBeTruthy();
    }
  });

  it("全部在池与保留可学习技能都能经 cardIconSvg 解析到非空图标", () => {
    for (const s of LEARNABLE_SKILLS) {
      expect(SKILL_ICON[s.id], s.id).toBeTruthy();
      expect(cardIconSvg(`skill-${s.id}`), s.id).toContain("<svg");
      expect(cardIconSvg(`mastery-${s.id}`), s.id).toContain("<svg");
    }
    for (const c of CLASSES) {
      expect(cardIconSvg(`mastery-start-${c.id}`), c.id).toContain("<svg");
    }
    expect(icon(SKILL_ICON["thunder-chain"]!)).toContain('class="icon"');
  });
});
