import { describe, expect, it } from "vitest";
import { ENEMIES } from "./enemies";
import {
  animFrameDurationOf,
  bossSpriteKey,
  bossVisualSpec,
  createArtStyle,
  enemyActionPose,
  enemyShotVisualSpec,
  enemySpriteKey,
  explosionVisualMode,
  heroAttackTextureKey,
  hitSparkColor,
  flipbookFrameAt,
  parseArtStyle,
  slashRotationRad,
  unitAnimFrameIndex,
  unitDisplayScale,
  unitFlipX,
  wallTextureKey,
  pillarTextureKey,
  treeTextureKey,
} from "./artStyle";

describe("artStyle 美术风格与特效纯逻辑", () => {
  it("默认使用 v2 美术，?art=legacy 与 ?fx=low 生效", () => {
    expect(parseArtStyle("").isV2).toBe(true);
    expect(parseArtStyle("?fx=low").fxLow).toBe(true);
    const legacy = parseArtStyle("?art=legacy");
    expect(legacy.isV2).toBe(false);
    expect(legacy.runOffset).toBe(4);
    expect(legacy.runFrames).toBe(4);
  });

  it("立牌缩放、锚点与帧区间：v2 为 8 待机 + 8 奔跑，legacy 保持 4+4", () => {
    const v2 = createArtStyle(true, false);
    expect(unitAnimFrameIndex(v2, false, 0)).toBe(0);
    expect(unitAnimFrameIndex(v2, true, 0)).toBe(8);
    expect(unitAnimFrameIndex(v2, true, 9)).toBe(9);
    expect(unitAnimFrameIndex(v2, false, -1)).toBe(7);
    expect(unitDisplayScale(v2, "hero-warrior")).toBeGreaterThan(0.4);
    expect(unitDisplayScale(v2, "enemy-brute")).toBeGreaterThan(
      unitDisplayScale(v2, "enemy-slime"),
    );
    expect(unitDisplayScale(v2, "未知key")).toBe(1);
    // 16 种怪物在 v2 下都有专属显示缩放（立绘/碰撞/视觉大小一致）
    for (const e of ENEMIES) {
      const s = unitDisplayScale(v2, `enemy-${e.id}`);
      expect(s, e.id).toBeGreaterThan(0.4);
      expect(s, e.id).toBeLessThan(0.9);
    }
    expect(animFrameDurationOf(v2, true)).toBeLessThan(
      animFrameDurationOf(v2, false),
    );

    const legacy = createArtStyle(false, false);
    expect(unitAnimFrameIndex(legacy, true, 1)).toBe(5);
    expect(unitDisplayScale(legacy, "hero-warrior")).toBe(1);
    expect(legacy.unitOriginY).toBeCloseTo(62 / 72, 10);
    expect(v2.unitOriginY).toBeCloseTo(legacy.unitOriginY, 6);
  });

  it("翻转方向在水平死区外切换、死区内保持", () => {
    const v2 = createArtStyle(true, false);
    expect(unitFlipX(v2, 0.9)).toBe(true);
    expect(unitFlipX(v2, -0.9)).toBe(false);
    expect(unitFlipX(v2, 0.1)).toBeNull();
  });

  it("墙体贴图分桶与旧版回退", () => {
    const v2 = createArtStyle(true, false);
    expect(wallTextureKey(0, v2)).toBe("prop-wall");
    expect(wallTextureKey(1, v2)).toBe("prop-wall-1");
    expect(wallTextureKey(3, v2)).toBe("prop-wall-2");
    expect(wallTextureKey(5, v2)).toBe("prop-wall");
    expect(wallTextureKey(1, createArtStyle(false, false))).toBe("prop-wall");
  });

  it("户外主题选择岩壁、立石与树木变体贴图", () => {
    const v2 = createArtStyle(true, false);
    expect(wallTextureKey(2, v2, "wilds")).toBe("prop-cliff");
    expect(wallTextureKey(2, createArtStyle(false, false), "wilds")).toBe(
      "prop-cliff",
    );
    expect(wallTextureKey(2, v2)).toBe("prop-wall");
    expect(pillarTextureKey("wilds")).toBe("prop-rock");
    expect(pillarTextureKey("dungeon")).toBe("prop-pillar");
    const keys = new Set([0, 1, 2, 3, 4].map((h) => treeTextureKey(h, v2)));
    expect(keys.size).toBe(3);
    for (const k of keys) expect(k.startsWith("prop-tree-")).toBe(true);
    // 非荒野主题 v2 使用主题换肤树；legacy 回退基础三棵
    expect(treeTextureKey(0, v2, "frost")).toBe("prop-tree-frost-a");
    expect(treeTextureKey(1, v2, "forge")).toBe("prop-tree-forge-b");
    expect(treeTextureKey(2, v2, "dungeon")).toBe("prop-tree-dungeon-c");
    expect(treeTextureKey(0, v2, "wilds")).toBe("prop-tree-a");
    expect(treeTextureKey(0, createArtStyle(false, false), "frost")).toBe(
      "prop-tree-a",
    );
  });

  it("爆炸视觉模式区分暖色火焰与冷色/冰系染色爆闪", () => {
    expect(explosionVisualMode(0xff7722, 0).texture).toBe("fx-explosion-sheet");
    expect(explosionVisualMode(0xff7722, 0).additive).toBe(false);
    const ice = explosionVisualMode(0x77ccff, 35);
    expect(ice.texture).toBe("fx-burst-sheet");
    expect(ice.additive).toBe(true);
    expect(ice.tint).toBe(0x77ccff);
    expect(ice.decalKey).toBe("fx-decal-ice-crack-a");
    expect(ice.decalAdditive).toBe(true);
    const fire = explosionVisualMode(0xff7722, 0);
    expect(fire.decalKey).toBe("fx-vfx-scorch");
    const shadow = explosionVisualMode(0x8b5cf6, 0);
    expect(shadow.decalKey).toBe("fx-decal-crack-a");
    expect(shadow.decalAdditive).toBe(false);
  });

  it("flipbookFrameAt 覆盖首尾边界且不越界", () => {
    expect(flipbookFrameAt(-1, 0.5, 12)).toBe(0);
    expect(flipbookFrameAt(0.5 - 1e-6, 0.5, 12)).toBe(11);
    expect(flipbookFrameAt(0.5, 0.5, 12)).toBeNull();
    expect(flipbookFrameAt(0.1, 0.5, 0)).toBeNull();
  });

  it("刀光角度以攻击方向为中点扫掠", () => {
    expect(slashRotationRad(90, 0.5)).toBeCloseTo(0, 6);
    const start = slashRotationRad(0, 0);
    const end = slashRotationRad(0, 1);
    expect(end - start).toBeCloseTo((56 * Math.PI) / 180, 6);
  });
});

import {
  cameraCenterForScreenPoint,
  collectTorchSpotsNear,
  isBrazierNeighborGround,
  pickTorchSpots,
  FACING_BACK_CHANGED,
  bulletVisualSpec,
  corpseAlphaAt,
  corpseFrameAt,
  deathTextureKey,
  showcaseScreenAnchor,
  stepUnitFacing,
  torchFlicker,
  unitTextureKey,
  type UnitFacingState,
} from "./artStyle";

describe("朝向迟滞、尸体曲线与 v2 外观映射", () => {
  const spec = createArtStyle(true, false);

  it("向上移动迟滞切背面、回到下半屏切回正面且斜向边界不抖动", () => {
    const st: UnitFacingState = { back: false, flip: false };
    expect(stepUnitFacing(st, 0.4, -0.5, spec) & FACING_BACK_CHANGED).toBe(1);
    expect(st.back).toBe(true);
    expect(st.flip).toBe(false); // 背面底图朝右上，右移不翻转
    // 边界抖动区间（-0.34..0.08）保持原状态
    stepUnitFacing(st, 0.4, -0.15, spec);
    expect(st.back).toBe(true);
    stepUnitFacing(st, -0.4, -0.15, spec);
    expect(st.back).toBe(true);
    expect(st.flip).toBe(true); // 背面左移要水平镜像成左上
    // 明显向下才切回正面
    stepUnitFacing(st, -0.4, 0.3, spec);
    expect(st.back).toBe(false);
    expect(st.flip).toBe(false); // 正面底图朝左下，左移不翻转
  });

  it("legacy 强制正面且贴图 key 规则正确", () => {
    const legacy = createArtStyle(false, false);
    const st: UnitFacingState = { back: true, flip: true };
    expect(stepUnitFacing(st, 0.5, -0.8, legacy)).toBe(FACING_BACK_CHANGED);
    expect(st.back).toBe(false);
    expect(unitTextureKey("hero-mage", true, spec)).toBe("hero-mage-back");
    expect(unitTextureKey("hero-mage", true, legacy)).toBe("hero-mage");
    expect(deathTextureKey("enemy-slime", spec)).toBe("enemy-slime-death");
  });

  it("尸体帧与透明度曲线首尾闭合", () => {
    expect(corpseFrameAt(0, 0.5)).toBe(0);
    expect(corpseFrameAt(0.25, 0.5)).toBe(4);
    expect(corpseFrameAt(1.2, 0.5)).toBe(7);
    expect(corpseAlphaAt(0, 1.5, 0.8)).toBe(1);
    expect(corpseAlphaAt(1.5, 1.5, 0.8)).toBe(1);
    expect(corpseAlphaAt(1.9, 1.5, 0.8)).toBeCloseTo(0.5, 6);
    expect(corpseAlphaAt(2.4, 1.5, 0.8)).toBe(0);
  });

  it("v2 弹体分流与 legacy 弹体原公式保持", () => {
    const mage = bulletVisualSpec(
      "orb",
      { isMage: true, radius: 0.3, color: 0xff8833 },
      true,
    );
    expect(mage.key).toBe("fx-v2-fireball");
    expect(mage.tint).toBe(0xffffff);
    expect(mage.blendAdd).toBe(true);
    const arrow = bulletVisualSpec(
      "arrow",
      { isMage: false, radius: 0.25, color: 0xddaa55 },
      true,
    );
    expect(arrow.key).toBe("fx-v2-arrow");
    expect(arrow.blendAdd).toBe(false);
    const swift = bulletVisualSpec(
      "swift-arrow",
      { isMage: false, radius: 0.18, color: 0x8ff5cf },
      true,
    );
    const gale = bulletVisualSpec(
      "gale-lance",
      { isMage: false, radius: 0.48, color: 0x5ce1e6 },
      true,
    );
    expect(new Set([arrow.key, swift.key, gale.key]).size).toBe(3);
    expect(gale.scale * 256).toBeGreaterThan(arrow.scale * 128 * 3.5);
    expect(
      bulletVisualSpec(
        "gale-lance",
        { isMage: false, radius: 0.48, color: 0x5ce1e6 },
        false,
      ).key,
    ).toBe("fx-sig-bullet-gale-lance");
    const legacy = bulletVisualSpec(
      "knife",
      { isMage: false, radius: 0.3, color: 0xffffff },
      false,
    );
    expect(legacy.key).toBe("fx-bullet-knife");
    expect(legacy.blendAdd).toBe(false);

    const crescent = bulletVisualSpec(
      "crescent",
      { isMage: false, radius: 0.5, color: 0xffb067 },
      true,
    );
    const lance = bulletVisualSpec(
      "ice-lance",
      { isMage: true, radius: 0.34, color: 0x4cc3ff },
      true,
    );
    const fang = bulletVisualSpec(
      "fang",
      { isMage: false, radius: 0.32, color: 0x65e85a },
      true,
    );
    const hammer = bulletVisualSpec(
      "hammer",
      { isMage: false, radius: 0.4, color: 0xffd75e },
      true,
    );
    const shadow = bulletVisualSpec(
      "shadow-orb",
      { isMage: false, radius: 0.38, color: 0xa855f7 },
      true,
    );
    const fireball = bulletVisualSpec(
      "fireball",
      { isMage: true, radius: 0.3, color: 0xff7b29 },
      true,
    );
    const keys = [crescent.key, lance.key, fang.key, hammer.key, shadow.key];
    expect(new Set(keys).size).toBe(5);
    expect(lance.scale).toBeGreaterThan(hammer.scale * 1.4);
    expect(fireball.key).toBe("fx-v2-fireball");
    expect(
      bulletVisualSpec(
        "ice-lance",
        { isMage: true, radius: 0.34, color: 0x4cc3ff },
        false,
      ).key,
    ).not.toBe("fx-bullet");
  });

  it("火光闪烁有界确定，展示台锚点区分宽窄屏", () => {
    for (const t of [0, 1.3, 9.7, 33.3]) {
      const f = torchFlicker(t, 2.1);
      expect(f).toBeGreaterThan(0.84);
      expect(f).toBeLessThan(1.16);
      expect(torchFlicker(t, 2.1)).toBe(f);
    }
    expect(showcaseScreenAnchor(1440, 900).x).toBeGreaterThan(1100);
    expect(showcaseScreenAnchor(390, 844).x).toBe(195);
  });
});

import { isBlockedKind, parseMap, tileAt, type RawMap } from "./terrain";
import rawMap from "../data/maps/dungeon-hall.json";

describe("火盆选点与展示台相机公式", () => {
  it("火盆全部落在非阻挡 floor 上且确定性、不超上限", () => {
    const map = parseMap(rawMap as RawMap);
    const a = pickTorchSpots(map, 24);
    const b = pickTorchSpots(map, 24);
    expect(a.length).toBeGreaterThan(8);
    expect(a.length).toBeLessThanOrEqual(24);
    expect(a).toEqual(b);
    for (const s of a) {
      const tx = Math.floor(s.x);
      const ty = Math.floor(s.y);
      expect(tileAt(map, tx, ty)).toBe("floor");
      expect(s.phase).toBeGreaterThanOrEqual(0);
      expect(s.phase).toBeLessThanOrEqual(6.28);
    }
  });

  it("cameraCenterForScreenPoint 使目标场景点正好落在指定视口位置", () => {
    const viewW = 1440;
    const viewH = 900;
    const zoom = 0.85;
    const targetSX = 1200;
    const targetSY = 560;
    const sceneX = 1800;
    const sceneY = 700;
    const c = cameraCenterForScreenPoint(
      sceneX,
      sceneY,
      targetSX,
      targetSY,
      viewW,
      viewH,
      zoom,
    );
    const actualScreenX = (sceneX - c.x) * zoom + viewW / 2;
    const actualScreenY = (sceneY - c.y) * zoom + viewH / 2;
    expect(actualScreenX).toBeCloseTo(targetSX, 6);
    expect(actualScreenY).toBeCloseTo(targetSY, 6);
  });
});

describe("火盆邻域流式选点", () => {
  it("原地填充预分配数组、不超上限、位置均在允许地面", () => {
    const map = parseMap(rawMap as RawMap);
    const out = Array.from({ length: 12 }, () => ({ x: 0, y: 0, phase: 0 }));
    const n = collectTorchSpotsNear(map, map.spawn.x, map.spawn.y, 22, 12, out);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(12);
    for (let i = 0; i < n; i++) {
      const tx = Math.floor(out[i]!.x);
      const ty = Math.floor(out[i]!.y);
      const kind = tileAt(map, tx, ty);
      expect(isBrazierNeighborGround(kind)).toBe(true);
      expect(isBlockedKind(kind)).toBe(false);
    }
    expect(isBrazierNeighborGround("lava")).toBe(false);
    expect(isBrazierNeighborGround("swamp")).toBe(false);
  });
});

import {
  attackFrameAt,
  attackTextureKey,
  ambientThemeMoteKind,
  colorGradeForFx,
  DOPAMINE_COLOR_GRADE,
  GROUND_DECAL_ORIGIN_Y,
  GROUND_DECAL_TEXTURES,
  GROUND_MATERIAL_TEXTURES,
  groundDecalPick,
  groundFloorMaterialKey,
  groundMacroFlip,
  groundPaletteFor,
  AUTOTILE_FRAME_H,
  AUTOTILE_FRAME_W,
  AUTOTILE_VARIANTS,
  autotileMask,
  autotileSheetKey,
  autotileVariantIndex,
  groundAutotileSheetKey,
  groundBaseTextureKey,
  cameraBgColorForTheme,
  cardIconAccentColor,
  enemyStatusRingKind,
  pillarTextureKey as pillarTexKey2,
  skillElementAccent,
  statusRingPulse,
  themeGroundTextureKey,
  wallTextureKey as wallTexKey2,
} from "./artStyle";

describe("后续 1-5 项新增纯逻辑", () => {
  it("墙建筑变体桶位不破坏旧桶位，熔岩/冰霜墙柱分主题", () => {
    const v2 = createArtStyle(true, false);
    expect(wallTexKey2(7, v2)).toBe("prop-wall-buttress");
    expect(wallTexKey2(9, v2)).toBe("prop-wall-gate");
    expect(wallTexKey2(12, v2)).toBe("prop-wall-broken");
    expect(wallTexKey2(1, v2, "forge")).toBe("prop-wall-forge-1");
    expect(wallTexKey2(2, v2, "forge")).toBe("prop-wall-forge");
    expect(wallTexKey2(2, v2, "frost")).toBe("prop-wall-frost-1");
    expect(pillarTexKey2("forge")).toBe("prop-pillar-forge");
    expect(pillarTexKey2("frost", false)).toBe("prop-pillar");
  });

  it("v2 地面底纹与自动拼接图集 key 映射", () => {
    expect(groundBaseTextureKey("wilds")).toBe("ground-wilds-base");
    expect(groundBaseTextureKey("forge")).toBe("ground-forge-base");
    expect(groundAutotileSheetKey("water", "wilds")).toBe("ground-wilds-water");
    expect(groundAutotileSheetKey("swamp", "wilds")).toBe("ground-wilds-mud");
    expect(groundAutotileSheetKey("path", "wilds")).toBe("ground-wilds-path");
    expect(groundAutotileSheetKey("bridge", "wilds")).toBe(
      "ground-wilds-bridge",
    );
    expect(groundAutotileSheetKey("lava", "dungeon")).toBe(
      "ground-dungeon-lava",
    );
    expect(groundAutotileSheetKey("lava", "forge")).toBe("ground-forge-lava");
    expect(groundAutotileSheetKey("ice", "frost")).toBe("ground-frost-ice");
    expect(groundAutotileSheetKey("grass", "forge")).toBeNull();
    expect(groundAutotileSheetKey("floor", "wilds")).toBeNull();
    expect(autotileMask(() => false)).toBe(0);
    expect(autotileMask((dx, dy) => dx === 0 && dy === -1)).toBe(1);
    expect(autotileMask((dx, dy) => dx === 1 && dy === 0)).toBe(2);
    expect(autotileMask((dx, dy) => dx === 0 && dy === 1)).toBe(4);
    expect(autotileMask((dx, dy) => dx === -1 && dy === 0)).toBe(8);
    expect(autotileMask(() => true)).toBe(15);
    expect(AUTOTILE_FRAME_W).toBe(112);
    expect(AUTOTILE_FRAME_H).toBe(56);
    expect(AUTOTILE_VARIANTS).toBe(4);
    expect(autotileVariantIndex(0, 0)).toBe(0);
    expect(autotileVariantIndex(1, 0)).toBe(1);
    expect(autotileVariantIndex(0, 1)).toBe(2);
    expect(autotileVariantIndex(1, 1)).toBe(3);
    expect(autotileVariantIndex(-1, -1)).toBe(3);
    expect(autotileSheetKey("ground-wilds-water", 0)).toBe(
      "ground-wilds-water",
    );
    expect(autotileSheetKey("ground-wilds-water", 3)).toBe(
      "ground-wilds-water-v3",
    );
  });

  it("主题地面贴图映射与背景色和环境微粒", () => {
    expect(themeGroundTextureKey("tile-floor", "forge", true)).toBe(
      "tile-forge-floor",
    );
    expect(themeGroundTextureKey("tile-ice", "frost", true)).toBe(
      "tile-frost-ice",
    );
    expect(themeGroundTextureKey("tile-floor", "forge", false)).toBe(
      "tile-floor",
    );
    expect(themeGroundTextureKey("tile-floor", "dungeon", true)).toBe(
      "tile-floor",
    );
    expect(cameraBgColorForTheme("forge")).toBe("#241913");
    expect(cameraBgColorForTheme("frost")).toBe("#131d28");
    expect(cameraBgColorForTheme("wilds")).toBe("#17221a");
    expect(cameraBgColorForTheme("dungeon")).toBe("#171b24");
    expect(ambientThemeMoteKind("forge")).toBe("ember");
    expect(ambientThemeMoteKind("frost")).toBe("ice");
    expect(ambientThemeMoteKind("wilds")).toBe("pollen");
    expect(ambientThemeMoteKind("dungeon")).toBe("dust");
  });

  it("优雅低饱和调色：轻提亮与克制饱和，?fx=low 不启用后处理", () => {
    const grade = colorGradeForFx(false);
    expect(grade).toBe(DOPAMINE_COLOR_GRADE);
    expect(grade?.brightness).toBeGreaterThan(1);
    expect(grade?.brightness).toBeLessThan(1.1);
    expect(grade?.saturation).toBeGreaterThan(0);
    expect(grade?.saturation).toBeLessThan(0.3);
    expect(colorGradeForFx(true)).toBeNull();
  });

  it("地面材质与贴花纯逻辑映射", () => {
    expect(groundFloorMaterialKey("wilds")).toBe("mat-meadow-wilds");
    expect(groundFloorMaterialKey("dungeon")).toBe("mat-floor-dungeon");
    for (const k of Object.values(GROUND_DECAL_ORIGIN_Y)) {
      expect(k).toBeGreaterThan(0.5);
      expect(k).toBeLessThanOrEqual(1);
    }
    for (let h = 0; h < 200; h++) {
      const pick = groundDecalPick("dungeon", "floor", h % 2 === 0, h * 7919);
      if (pick) {
        expect(GROUND_DECAL_TEXTURES).toContain(pick.key);
        expect(pick.originY).toBe(GROUND_DECAL_ORIGIN_Y[pick.key]);
        expect(pick.scale).toBeGreaterThan(0.5);
      }
      expect(groundDecalPick("wilds", "lava", false, h)).toBeNull();
      expect(groundDecalPick("wilds", "rune", true, h)).toBeNull();
    }
    // 固定哈希两次结果一致（确定性）
    expect(groundDecalPick("wilds", "grass", false, 12345)).toEqual(
      groundDecalPick("wilds", "grass", false, 12345),
    );
    // 新主题贴花：四个主题近墙/开阔地面都能抽到各自主题贴图
    for (const theme of ["dungeon", "wilds", "forge", "frost"] as const) {
      const keys = new Set<string>();
      for (let h = 0; h < 800; h++) {
        const p1 = groundDecalPick(theme, "floor", true, h * 2654435761);
        if (p1) keys.add(p1.key);
        const p2 = groundDecalPick(theme, "floor", false, h * 7919 + 13, {
          nearWater: true,
        });
        if (p2) keys.add(p2.key);
        const p3 = groundDecalPick(theme, "path", false, h * 104729);
        if (p3) keys.add(p3.key);
      }
      expect(keys.size).toBeGreaterThanOrEqual(5);
    }
    // 特定主题贴花只落到对应主题
    const dungeonWallKeys = new Set<string>();
    for (let h = 0; h < 400; h++) {
      const p = groundDecalPick("dungeon", "floor", true, h * 2654435761);
      if (p) dungeonWallKeys.add(p.key);
    }
    expect(
      dungeonWallKeys.has("gd-bone-a") || dungeonWallKeys.has("gd-bone-b"),
    ).toBe(true);
    expect(dungeonWallKeys.has("gd-snow-pile")).toBe(false);
    const wildGrassKeys = new Set<string>();
    for (let h = 0; h < 600; h++) {
      const p = groundDecalPick("wilds", "grass", false, h * 2654435761);
      if (p) wildGrassKeys.add(p.key);
    }
    expect(wildGrassKeys.has("gd-mushroom-a")).toBe(true);
    expect(wildGrassKeys.has("gd-leaves-a")).toBe(true);
  });

  it("主题地面调色板与分块宏遮罩相位完整且确定", () => {
    for (const theme of ["dungeon", "wilds", "forge", "frost"] as const) {
      const pal = groundPaletteFor(theme);
      for (const v of Object.values(pal)) {
        expect(v === null || v === undefined).toBe(false);
      }
      expect(pal.vignette.startsWith("rgba(")).toBe(true);
      expect(pal.moteColor).toBeGreaterThan(0);
    }
    expect(groundPaletteFor("forge").accent).not.toBe(
      groundPaletteFor("frost").accent,
    );
    for (let cy = -3; cy <= 3; cy++) {
      for (let cx = -3; cx <= 3; cx++) {
        const a = groundMacroFlip(cx, cy);
        expect(a).toEqual(groundMacroFlip(cx, cy));
      }
    }
    const variants = new Set<string>();
    for (let cy = 0; cy < 2; cy++) {
      for (let cx = 0; cx < 2; cx++) {
        const f = groundMacroFlip(cx, cy);
        variants.add(`${f.flipX ? 1 : 0}${f.flipY ? 1 : 0}`);
      }
    }
    expect(variants.size).toBeGreaterThanOrEqual(2);
    for (const key of [
      "mat-macro-overlay",
      "fx-ground-glow",
      "fx-ground-ripple",
      "fx-ground-bubble",
      "fx-ground-sparkle",
    ]) {
      expect(GROUND_MATERIAL_TEXTURES).toContain(key);
    }
    for (const key of ["gd-bone-a", "gd-snow-pile", "gd-slag-pile"]) {
      expect(GROUND_DECAL_TEXTURES).toContain(key);
    }
  });

  it("脚下状态法阵环优先级与脉冲曲线", () => {
    expect(enemyStatusRingKind(1, true, true, true)).toBe("slow");
    expect(enemyStatusRingKind(0, true, true, true)).toBe("windup");
    expect(enemyStatusRingKind(0, false, true, true)).toBe("treasure");
    expect(enemyStatusRingKind(0, false, false, true)).toBe("affix");
    expect(enemyStatusRingKind(0, false, false, false)).toBeNull();
    expect(enemyStatusRingKind(2, true, true, true, true)).toBe("freeze");
    expect(enemyStatusRingKind(0, true, false, false, true)).toBe("freeze");
    for (const k of ["slow", "windup", "affix"] as const) {
      const p = statusRingPulse(0.37, k);
      expect(p).toBeGreaterThanOrEqual(0.7);
      expect(p).toBeLessThanOrEqual(1.01);
    }
  });

  it("攻击动作帧与技能元素色映射", () => {
    expect(attackFrameAt(0, 0.32)).toBe(0);
    expect(attackFrameAt(0.32, 0.32)).toBe(7);
    expect(attackTextureKey("hero-mage", true)).toBe("hero-mage-attack");
    expect(attackTextureKey("hero-mage", false)).toBe("hero-mage");
    expect(skillElementAccent("frostbolt")).toBe("#4cc3ff");
    expect(skillElementAccent("未知新技能-id")).toMatch(/^#[0-9a-f]{6}$/i);
    expect(cardIconAccentColor("skill-meteor")).toBe("#ff5a36");
    expect(cardIconAccentColor("blade")).toBeNull();
  });
});

describe("Boss 专属外观、敌人动作姿态与敌方弹体分流", () => {
  it("Boss 使用独立立牌 key，与普通怪底模区分", () => {
    expect(bossSpriteKey("warden")).toBe("boss-warden");
    expect(enemySpriteKey("charger", "warden")).toBe("boss-warden");
    expect(enemySpriteKey("charger", null)).toBe("enemy-charger");
    const w = bossVisualSpec("warden");
    const m = bossVisualSpec("magma-lord");
    const f = bossVisualSpec("frost-lich");
    expect(w.shotKind).toBe("boss-warden");
    expect(m.shotKind).toBe("boss-magma");
    expect(f.shotKind).toBe("boss-frost");
    expect(new Set([w.sigil, m.sigil, f.sigil]).size).toBe(3);
  });

  it("敌人程序化姿态：蓄力后仰、冲锋前倾、受击压缩，静止恒等", () => {
    const idle = enemyActionPose({
      phase: "chase",
      timer: 0,
      windup: 0.5,
      recover: 0.4,
      hitFlash: 0,
      seed: 1,
    });
    expect(idle).toEqual({ scaleX: 1, scaleY: 1, offsetY: 0, rotation: 0 });
    const wind = enemyActionPose({
      phase: "windup",
      timer: 0.1,
      windup: 0.5,
      recover: 0.4,
      hitFlash: 0,
      seed: 2,
    });
    expect(wind.scaleY).toBeGreaterThan(1);
    expect(wind.offsetY).toBeLessThan(0);
    const hit = enemyActionPose({
      phase: "chase",
      timer: 0,
      windup: 0.5,
      recover: 0.4,
      hitFlash: 0.07,
      seed: 3,
    });
    expect(hit.scaleX).toBeGreaterThan(1);
    expect(hit.scaleY).toBeLessThan(1);
  });

  it("敌方弹体 v2 使用专属剪影与拖尾，不再全部复用 fx-v2-orb", () => {
    expect(enemyShotVisualSpec("shadow", 0xb47ce8, true).key).toBe(
      "fx-enemy-shadow",
    );
    expect(enemyShotVisualSpec("frost-mother", 0x7dd3fc, true).key).toBe(
      "fx-enemy-frost",
    );
    expect(enemyShotVisualSpec("boss-warden", 0xffffff, true).key).toBe(
      "fx-enemy-warden",
    );
    expect(enemyShotVisualSpec("boss-magma", 0xffffff, true).key).toBe(
      "fx-enemy-magma",
    );
    expect(enemyShotVisualSpec("boss-frost", 0xffffff, true).key).toBe(
      "fx-enemy-frost-lich",
    );
    for (const k of [
      "shadow",
      "frost-mother",
      "boss-warden",
      "boss-magma",
      "boss-frost",
      "arrow",
    ] as const) {
      expect(enemyShotVisualSpec(k, 0xffffff, true).trail).not.toBeNull();
    }
    expect(enemyShotVisualSpec("arrow", 0xffc15a, false).key).toBe(
      "fx-bullet-arrow",
    );
  });

  it("英雄背向攻击使用独立攻击序列 key，元素命中火花颜色有区分", () => {
    expect(heroAttackTextureKey("hero-mage", false, true)).toBe(
      "hero-mage-attack",
    );
    expect(heroAttackTextureKey("hero-mage", true, true)).toBe(
      "hero-mage-attack-back",
    );
    expect(heroAttackTextureKey("hero-mage", true, false)).toBe("hero-mage");
    expect(hitSparkColor("frostbolt")).not.toBe(hitSparkColor("fireball"));
    expect(hitSparkColor("shadow-whip")).toBe(0xc084fc);
  });
});
