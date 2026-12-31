import { describe, expect, it } from "vitest";
import {
  groundStepFxFor,
  terrainGlowAlpha,
  terrainGlowSampleFor,
} from "./terrainFx";
import type { MapTheme, TileKind } from "./terrain";

const THEMES: readonly MapTheme[] = ["dungeon", "wilds", "forge", "frost"];

describe("terrainFx 地形动态光斑与踩踏反馈", () => {
  it("符文台每格必出光斑且随主题换色", () => {
    for (const theme of THEMES) {
      let hits = 0;
      for (let h = 0; h < 32; h++) {
        const s = terrainGlowSampleFor(theme, "rune", h * 2654435761);
        expect(s).not.toBeNull();
        expect(s?.texture).toBe("fx-burst");
        expect(s?.additive).toBe(true);
        if (s) {
          expect(s.phase).toBeGreaterThanOrEqual(0);
          expect(s.phase).toBeLessThan(6.28);
          expect(s.scaleMul).toBeGreaterThanOrEqual(0.85);
          expect(s.scaleMul).toBeLessThanOrEqual(1.13);
          hits++;
        }
      }
      expect(hits).toBe(32);
    }
    expect(terrainGlowSampleFor("forge", "rune", 1)?.color).toBe(0xffb056);
    expect(terrainGlowSampleFor("frost", "rune", 1)?.color).toBe(0xa8e4ff);
  });

  it("水/岩浆/毒沼/冰面按哈希低概率撒布对应贴图，非目标地形返回 null", () => {
    const expected: Partial<Record<TileKind, string>> = {
      water: "fx-ground-ripple",
      lava: "fx-ground-glow",
      swamp: "fx-ground-bubble",
      ice: "fx-ground-sparkle",
    };
    for (const [kind, tex] of Object.entries(expected) as [
      TileKind,
      string,
    ][]) {
      let hits = 0;
      for (let i = 0; i < 400; i++) {
        const s = terrainGlowSampleFor("dungeon", kind, i * 2654435761);
        if (s) {
          hits++;
          expect(s.texture).toBe(tex);
          expect(s.baseAlpha).toBeGreaterThan(0);
          expect(s.baseAlpha).toBeLessThanOrEqual(0.6);
          expect(s.speed).toBeGreaterThan(0);
          expect(s.radius).toBeGreaterThan(0);
        }
      }
      expect(hits).toBeGreaterThan(15);
      expect(hits).toBeLessThan(130);
    }
    for (const kind of ["floor", "wall", "path", "grass"] as TileKind[]) {
      for (let i = 0; i < 50; i++) {
        expect(terrainGlowSampleFor("wilds", kind, i * 7919)).toBeNull();
      }
    }
    // 确定性：同一 hash 两次一致
    expect(terrainGlowSampleFor("wilds", "water", 123456)).toEqual(
      terrainGlowSampleFor("wilds", "water", 123456),
    );
  });

  it("光斑脉动与事件增强曲线保持有界", () => {
    expect(terrainGlowAlpha(0.3, 1, false)).toBeCloseTo(0.3, 6);
    expect(terrainGlowAlpha(0.3, -1, false)).toBeCloseTo(0.09, 6);
    expect(terrainGlowAlpha(0.4, 1, true)).toBeCloseTo(0.62, 6);
    expect(terrainGlowAlpha(0.9, 1, true)).toBeLessThanOrEqual(0.95);
    expect(terrainGlowAlpha(0.9, -1, true)).toBeGreaterThanOrEqual(0);
  });

  it("踩踏反馈覆盖主要地形并区分主题，墙/符文无反馈", () => {
    expect(groundStepFxFor("wilds", "water")).toEqual({
      preset: "trail",
      color: 0x9adcf0,
      count: 2,
    });
    expect(groundStepFxFor("forge", "lava")?.preset).toBe("ember");
    expect(groundStepFxFor("frost", "ice")?.preset).toBe("spark");
    expect(groundStepFxFor("dungeon", "swamp")?.preset).toBe("smoke");
    expect(groundStepFxFor("wilds", "path")?.color).not.toBe(
      groundStepFxFor("frost", "path")?.color,
    );
    expect(groundStepFxFor("wilds", "grass")?.count).toBe(1);
    expect(groundStepFxFor("dungeon", "floor")?.preset).toBe("smoke");
    expect(groundStepFxFor("dungeon", "wall")).toBeNull();
    expect(groundStepFxFor("dungeon", "rune")).toBeNull();
  });
});
