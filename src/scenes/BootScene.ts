/**
 * 启动场景：加载外部开放许可素材 + 用 Graphics 程序化生成其余贴图。
 * - 敌人立牌（enemy-*.png）与英雄立牌（hero-*.png）来自 0x72 · DungeonTileset II（CC0）
 *   均为 8 帧横向序列（0-3 待机 / 4-7 奔跑），署名见 README.md「第三方素材与许可声明」
 * - 石柱道具（prop-pillar.png）来自 0x72 · DungeonTileset II（CC0）
 * - 地砖、特效与兜底立牌由 Graphics 程序化生成
 * 单位贴图统一 64×72 画布，脚底（阴影中心）在 y=62，精灵原点取 (0.5, 62/72)；
 * 石柱道具贴图为 64×120，脚底（阴影中心）在 y=104。
 */
import Phaser from "phaser";
import { CLASSES, type ClassDef } from "../core/classes";
import { ENEMIES, type EnemyDef } from "../core/enemies";
import type { TileKind } from "../core/terrain";
import enemyBruteUrl from "../assets/sprites/enemy-brute.png";
import enemyRunnerUrl from "../assets/sprites/enemy-runner.png";
import enemySlimeUrl from "../assets/sprites/enemy-slime.png";
import enemySpitterUrl from "../assets/sprites/enemy-spitter.png";
import enemyChargerUrl from "../assets/sprites/enemy-charger.png";
import enemyBulwarkUrl from "../assets/sprites/enemy-bulwark.png";
import enemyBomberUrl from "../assets/sprites/enemy-bomber.png";
import enemyWeaverUrl from "../assets/sprites/enemy-weaver.png";
import enemyFrostcasterUrl from "../assets/sprites/enemy-frostcaster.png";
import enemyMedicUrl from "../assets/sprites/enemy-medic.png";
import enemyNecroUrl from "../assets/sprites/enemy-necro.png";
import enemyNightwingUrl from "../assets/sprites/enemy-nightwing.png";
import enemyGargoyleUrl from "../assets/sprites/enemy-gargoyle.png";
import enemyHurlerUrl from "../assets/sprites/enemy-hurler.png";
import enemyButcherUrl from "../assets/sprites/enemy-butcher.png";
import enemyArcherUrl from "../assets/sprites/enemy-archer.png";
import heroHunterUrl from "../assets/sprites/hero-hunter.png";
import heroMageUrl from "../assets/sprites/hero-mage.png";
import heroPaladinUrl from "../assets/sprites/hero-paladin.png";
import heroPriestUrl from "../assets/sprites/hero-priest.png";
import heroRogueUrl from "../assets/sprites/hero-rogue.png";
import heroWarriorUrl from "../assets/sprites/hero-warrior.png";
import heroShamanUrl from "../assets/sprites/hero-shaman.png";
import heroDemonHunterUrl from "../assets/sprites/hero-demon-hunter.png";
import heroMonkUrl from "../assets/sprites/hero-monk.png";
import propPillarUrl from "../assets/sprites/prop-pillar.png";
import fxCoinUrl from "../assets/sprites/fx-coin.png";
import propBannerUrl from "../assets/sprites/prop-banner.png";
import decorItemsUrl from "../assets/sprites/decor-items.png";

import {
  AUTOTILE_FRAME_H,
  AUTOTILE_FRAME_W,
  AUTOTILE_VARIANTS,
  autotileSheetKey,
  GROUND_DECAL_TEXTURES,
  GROUND_MATERIAL_TEXTURES,
  parseArtStyle,
  type ArtStyleSpec,
} from "../core/artStyle";
import heroWarriorV2 from "../assets/sprites/v2/hero-warrior.webp";
import heroPaladinV2 from "../assets/sprites/v2/hero-paladin.webp";
import heroMageV2 from "../assets/sprites/v2/hero-mage.webp";
import heroPriestV2 from "../assets/sprites/v2/hero-priest.webp";
import heroHunterV2 from "../assets/sprites/v2/hero-hunter.webp";
import heroRogueV2 from "../assets/sprites/v2/hero-rogue.webp";
import heroShamanV2 from "../assets/sprites/v2/hero-shaman.webp";
import heroDemonHunterV2 from "../assets/sprites/v2/hero-demon-hunter.webp";
import heroMonkV2 from "../assets/sprites/v2/hero-monk.webp";
import enemySlimeV2 from "../assets/sprites/v2/enemy-slime.webp";
import enemyRunnerV2 from "../assets/sprites/v2/enemy-runner.webp";
import enemyBruteV2 from "../assets/sprites/v2/enemy-brute.webp";
import enemySpitterV2 from "../assets/sprites/v2/enemy-spitter.webp";
import enemyChargerV2 from "../assets/sprites/v2/enemy-charger.webp";
import enemyBulwarkV2 from "../assets/sprites/v2/enemy-bulwark.webp";
import enemyBomberV2 from "../assets/sprites/v2/enemy-bomber.webp";
import enemyWeaverV2 from "../assets/sprites/v2/enemy-weaver.webp";
import enemyFrostcasterV2 from "../assets/sprites/v2/enemy-frostcaster.webp";
import enemyMedicV2 from "../assets/sprites/v2/enemy-medic.webp";
import enemyNecroV2 from "../assets/sprites/v2/enemy-necro.webp";
import enemyNightwingV2 from "../assets/sprites/v2/enemy-nightwing.webp";
import enemyGargoyleV2 from "../assets/sprites/v2/enemy-gargoyle.webp";
import enemyHurlerV2 from "../assets/sprites/v2/enemy-hurler.webp";
import enemyButcherV2 from "../assets/sprites/v2/enemy-butcher.webp";
import enemyArcherV2 from "../assets/sprites/v2/enemy-archer.webp";
import bossWardenV2 from "../assets/sprites/v2/boss-warden.webp";
import bossMagmaLordV2 from "../assets/sprites/v2/boss-magma-lord.webp";
import bossFrostLichV2 from "../assets/sprites/v2/boss-frost-lich.webp";
import propWallV2 from "../assets/sprites/v2/prop-wall.webp";
import propWall1V2 from "../assets/sprites/v2/prop-wall-1.webp";
import propWall2V2 from "../assets/sprites/v2/prop-wall-2.webp";
import propPillarV2 from "../assets/sprites/v2/prop-pillar.webp";
import tileFloorV2 from "../assets/sprites/v2/tile-floor.webp";
import tileFloor1V2 from "../assets/sprites/v2/tile-floor-v1.webp";
import tileFloor2V2 from "../assets/sprites/v2/tile-floor-v2.webp";
import tileFloor3V2 from "../assets/sprites/v2/tile-floor-v3.webp";
import tileLavaV2 from "../assets/sprites/v2/tile-lava.webp";
import tileLava1V2 from "../assets/sprites/v2/tile-lava-v1.webp";
import tileIceV2 from "../assets/sprites/v2/tile-ice.webp";
import tileIce1V2 from "../assets/sprites/v2/tile-ice-v1.webp";
import tileSwampV2 from "../assets/sprites/v2/tile-swamp.webp";
import tileSwamp1V2 from "../assets/sprites/v2/tile-swamp-v1.webp";
import tileGrassV2 from "../assets/sprites/v2/tile-grass.webp";
import tileGrass1V2 from "../assets/sprites/v2/tile-grass-v1.webp";
import tileRuneV2 from "../assets/sprites/v2/tile-rune.webp";
import propTreeAV2 from "../assets/sprites/v2/prop-tree-a.webp";
import propTreeBV2 from "../assets/sprites/v2/prop-tree-b.webp";
import propTreeCV2 from "../assets/sprites/v2/prop-tree-c.webp";
import propCliffV2 from "../assets/sprites/v2/prop-cliff.webp";
import propRockV2 from "../assets/sprites/v2/prop-rock.webp";
import tileTurfV2 from "../assets/sprites/v2/tile-turf.webp";
import tileTurf1V2 from "../assets/sprites/v2/tile-turf-v1.webp";
import tileTurf2V2 from "../assets/sprites/v2/tile-turf-v2.webp";
import patchGrassV2 from "../assets/sprites/v2/patch-grass.webp";
import patchGrass1V2 from "../assets/sprites/v2/patch-grass-v1.webp";
import patchMudV2 from "../assets/sprites/v2/patch-mud.webp";
import patchMud1V2 from "../assets/sprites/v2/patch-mud-v1.webp";
import patchWaterV2 from "../assets/sprites/v2/patch-water.webp";
import patchWater1V2 from "../assets/sprites/v2/patch-water-v1.webp";
import fxVfxGlow from "../assets/vfx/fx-vfx-glow.webp";
import fxVfxFlame from "../assets/vfx/fx-vfx-flame.webp";
import fxVfxSpark from "../assets/vfx/fx-vfx-spark.webp";
import fxVfxShard from "../assets/vfx/fx-vfx-shard.webp";
import fxVfxSmoke from "../assets/vfx/fx-vfx-smoke.webp";
import fxVfxStar from "../assets/vfx/fx-vfx-star.webp";
import fxVfxSlash from "../assets/vfx/fx-vfx-slash.webp";
import fxVfxTwirl from "../assets/vfx/fx-vfx-twirl.webp";
import fxVfxScorch from "../assets/vfx/fx-vfx-scorch.webp";
import explosionSheetUrl from "../assets/vfx/explosion-sheet.webp";
import burstSheetUrl from "../assets/vfx/burst-sheet.webp";
import { bakeSkillSignatureTextures } from "./skillSignatureTextures";
import { allHeroAttackSheetKeys } from "../core/attackAnim";

const V2_SHEETS: ReadonlyArray<readonly [string, string]> = [
  ["hero-warrior", heroWarriorV2],
  ["hero-paladin", heroPaladinV2],
  ["hero-mage", heroMageV2],
  ["hero-priest", heroPriestV2],
  ["hero-hunter", heroHunterV2],
  ["hero-rogue", heroRogueV2],
  ["hero-shaman", heroShamanV2],
  ["hero-demon-hunter", heroDemonHunterV2],
  ["hero-monk", heroMonkV2],
  ["enemy-slime", enemySlimeV2],
  ["enemy-runner", enemyRunnerV2],
  ["enemy-brute", enemyBruteV2],
  ["enemy-spitter", enemySpitterV2],
  ["enemy-charger", enemyChargerV2],
  ["enemy-bulwark", enemyBulwarkV2],
  ["enemy-bomber", enemyBomberV2],
  ["enemy-weaver", enemyWeaverV2],
  ["enemy-frostcaster", enemyFrostcasterV2],
  ["enemy-medic", enemyMedicV2],
  ["enemy-necro", enemyNecroV2],
  ["enemy-nightwing", enemyNightwingV2],
  ["enemy-gargoyle", enemyGargoyleV2],
  ["enemy-hurler", enemyHurlerV2],
  ["enemy-butcher", enemyButcherV2],
  ["enemy-archer", enemyArcherV2],
  ["boss-warden", bossWardenV2],
  ["boss-magma-lord", bossMagmaLordV2],
  ["boss-frost-lich", bossFrostLichV2],
];

const V2_TILES: ReadonlyArray<readonly [string, string]> = [
  ["tile-floor", tileFloorV2],
  ["tile-floor-v1", tileFloor1V2],
  ["tile-floor-v2", tileFloor2V2],
  ["tile-floor-v3", tileFloor3V2],
];

const V2_SPECIAL_TILES: ReadonlyArray<readonly [string, string]> = [
  ["tile-lava", tileLavaV2],
  ["tile-lava-v1", tileLava1V2],
  ["tile-ice", tileIceV2],
  ["tile-ice-v1", tileIce1V2],
  ["tile-swamp", tileSwampV2],
  ["tile-swamp-v1", tileSwamp1V2],
  ["tile-grass", tileGrassV2],
  ["tile-grass-v1", tileGrass1V2],
  ["tile-rune", tileRuneV2],
];

const V2_NATURE_PROPS: ReadonlyArray<readonly [string, string]> = [
  ["prop-tree-a", propTreeAV2],
  ["prop-tree-b", propTreeBV2],
  ["prop-tree-c", propTreeCV2],
  ["prop-cliff", propCliffV2],
  ["prop-rock", propRockV2],
];

const V2_WILDS_TILES: ReadonlyArray<readonly [string, string]> = [
  ["tile-turf", tileTurfV2],
  ["tile-turf-v1", tileTurf1V2],
  ["tile-turf-v2", tileTurf2V2],
  ["patch-grass", patchGrassV2],
  ["patch-grass-v1", patchGrass1V2],
  ["patch-mud", patchMudV2],
  ["patch-mud-v1", patchMud1V2],
  ["patch-water", patchWaterV2],
  ["patch-water-v1", patchWater1V2],
];

export const NATURE_PROP_ORIGIN_Y = 214 / 256;
export const NATURE_PROP_SCALE = 0.5;

const V2_LINEAR_KEYS: readonly string[] = [
  ...V2_SHEETS.map(([key]) => key),
  ...V2_TILES.map(([key]) => key),
  ...V2_SPECIAL_TILES.map(([key]) => key),
  "prop-wall",
  "prop-wall-1",
  "prop-wall-2",
  "prop-pillar",
  ...V2_NATURE_PROPS.map(([key]) => key),
  ...V2_WILDS_TILES.map(([key]) => key),
];

const EXTRA_SPRITE_URLS = import.meta.glob("../assets/sprites/v2/*.webp", {
  eager: true,
  import: "default",
}) as Record<string, string>;
const EXTRA_VFX_URLS = import.meta.glob("../assets/vfx/*.webp", {
  eager: true,
  import: "default",
}) as Record<string, string>;

function extraSpriteUrl(name: string): string {
  const url = EXTRA_SPRITE_URLS[`../assets/sprites/v2/${name}`];
  if (!url) throw new Error(`缺少 v2 扩展贴图资源: ${name}`);
  return url;
}

function extraVfxUrl(name: string): string {
  const url = EXTRA_VFX_URLS[`../assets/vfx/${name}`];
  if (!url) throw new Error(`缺少 v2 特效贴图资源: ${name}`);
  return url;
}

const EXTRA_UNIT_KEYS: readonly string[] = [
  "hero-warrior",
  "hero-paladin",
  "hero-mage",
  "hero-priest",
  "hero-hunter",
  "hero-rogue",
  "hero-shaman",
  "hero-demon-hunter",
  "hero-monk",
  "enemy-slime",
  "enemy-runner",
  "enemy-brute",
  "enemy-spitter",
  "enemy-charger",
  "enemy-bulwark",
  "enemy-bomber",
  "enemy-weaver",
  "enemy-frostcaster",
  "enemy-medic",
  "enemy-necro",
  "enemy-nightwing",
  "enemy-gargoyle",
  "enemy-hurler",
  "enemy-butcher",
  "enemy-archer",
  "boss-warden",
  "boss-magma-lord",
  "boss-frost-lich",
];

const EXTRA_BULLET_KEYS: readonly string[] = [
  "fx-v2-orb",
  "fx-v2-fireball",
  "fx-v2-arrow",
  "fx-v2-knife",
  "fx-v2-hook",
  "fx-v2-holy",
  "fx-enemy-shadow",
  "fx-enemy-frost",
  "fx-enemy-warden",
  "fx-enemy-magma",
  "fx-enemy-frost-lich",
];

const EXTRA_LINEAR_KEYS: readonly string[] = [
  ...EXTRA_UNIT_KEYS.map((k) => `${k}-back`),
  ...EXTRA_UNIT_KEYS.map((k) => `${k}-death`),
  ...EXTRA_BULLET_KEYS,
  "prop-torch",
  "fx-cast-shadow",
];

const EXTRA_HERO_ATTACK_KEYS: readonly string[] = allHeroAttackSheetKeys();

const EXTRA_ENEMY_ATTACK_KEYS: readonly string[] = [
  "enemy-charger",
  "enemy-bulwark",
  "enemy-bomber",
  "enemy-spitter",
  "enemy-frostcaster",
  "enemy-medic",
  "enemy-necro",
  "enemy-hurler",
  "enemy-butcher",
  "enemy-archer",
  "enemy-weaver",
  "boss-warden",
  "boss-magma-lord",
  "boss-frost-lich",
].map((k) => `${k}-attack`);

const EXTRA_PROP_FILES: readonly string[] = [
  "prop-wall-buttress",
  "prop-wall-gate",
  "prop-wall-broken",
  "prop-wall-forge",
  "prop-wall-forge-1",
  "prop-wall-frost",
  "prop-wall-frost-1",
  "prop-pillar-forge",
  "prop-pillar-frost",
  "prop-tree-dungeon-a",
  "prop-tree-dungeon-b",
  "prop-tree-dungeon-c",
  "prop-tree-forge-a",
  "prop-tree-forge-b",
  "prop-tree-forge-c",
  "prop-tree-frost-a",
  "prop-tree-frost-b",
  "prop-tree-frost-c",
];

const GROUND_AUTOTILE_SHEETS: readonly string[] = [
  "ground-wilds-grass",
  "ground-wilds-mud",
  "ground-wilds-water",
  "ground-wilds-path",
  "ground-wilds-bridge",
  "ground-wilds-rune",
  "ground-dungeon-lava",
  "ground-dungeon-ice",
  "ground-dungeon-swamp",
  "ground-dungeon-grass",
  "ground-dungeon-rune",
  "ground-forge-lava",
  "ground-forge-rune",
  "ground-frost-ice",
  "ground-frost-rune",
];

const GROUND_BASE_TEXTURES: readonly string[] = [
  "ground-wilds-base",
  "ground-dungeon-base",
  "ground-forge-base",
  "ground-frost-base",
];

const WILDS_DECAL_FILES: readonly string[] = [
  "fx-decal-tuft-a",
  "fx-decal-tuft-b",
  "fx-decal-tuft-c",
  "fx-decal-flower-a",
  "fx-decal-flower-b",
  "fx-decal-pebble-a",
  "fx-decal-pebble-b",
  "fx-decal-leaves",
  "fx-decal-reeds",
  "fx-decal-ripple-a",
  "fx-decal-ripple-b",
  "fx-decal-bubble",
  "fx-decal-pool-a",
  "fx-decal-pool-b",
  "fx-decal-ice-crack-a",
  "fx-decal-ice-crack-b",
  "fx-decal-lava-crack-a",
  "fx-decal-lava-crack-b",
];

const V2_FLOOR_DECAL_FILES: ReadonlyArray<readonly [string, string]> = [
  ["fx-decal-crack-a", "fx-decal-floor-crack-a"],
  ["fx-decal-crack-b", "fx-decal-floor-crack-b"],
  ["fx-decal-moss-a", "fx-decal-floor-moss-a"],
  ["fx-decal-moss-b", "fx-decal-floor-moss-b"],
  ["fx-decal-puddle", "fx-decal-floor-puddle"],
  ["fx-decal-rubble", "fx-decal-floor-rubble"],
  ["fx-decal-stain", "fx-decal-floor-stain"],
];

const GROUND_AUTOTILE_KEYS: readonly string[] = GROUND_AUTOTILE_SHEETS.flatMap(
  (base) =>
    Array.from({ length: AUTOTILE_VARIANTS }, (_, v) =>
      autotileSheetKey(base, v),
    ),
);

const EXTRA_THEME_TILE_FILES: readonly string[] = [
  "tile-forge-floor",
  "tile-forge-floor-v1",
  "tile-forge-floor-v2",
  "tile-forge-floor-v3",
  "tile-forge-lava",
  "tile-forge-lava-v1",
  "tile-forge-rune",
  "tile-frost-floor",
  "tile-frost-floor-v1",
  "tile-frost-floor-v2",
  "tile-frost-floor-v3",
  "tile-frost-ice",
  "tile-frost-ice-v1",
  "tile-frost-rune",
];

const MORE_LINEAR_FILES_KEYS: readonly string[] = [
  ...EXTRA_HERO_ATTACK_KEYS,
  ...EXTRA_ENEMY_ATTACK_KEYS,
  ...EXTRA_PROP_FILES,
  ...EXTRA_THEME_TILE_FILES,
  ...GROUND_AUTOTILE_KEYS,
  ...GROUND_BASE_TEXTURES,
  ...WILDS_DECAL_FILES,
  ...V2_FLOOR_DECAL_FILES.map(([key]) => key),
  ...GROUND_MATERIAL_TEXTURES,
  ...GROUND_DECAL_TEXTURES,
];

const V2_FX_IMAGES: ReadonlyArray<readonly [string, string]> = [
  ["fx-vfx-glow", fxVfxGlow],
  ["fx-vfx-flame", fxVfxFlame],
  ["fx-vfx-spark", fxVfxSpark],
  ["fx-vfx-shard", fxVfxShard],
  ["fx-vfx-smoke", fxVfxSmoke],
  ["fx-vfx-star", fxVfxStar],
  ["fx-vfx-slash", fxVfxSlash],
  ["fx-vfx-twirl", fxVfxTwirl],
  ["fx-vfx-scorch", fxVfxScorch],
];

/** 石柱道具（64×120）脚底原点 */
export const PROP_PILLAR_ORIGIN_Y = 104 / 120;

/** 立牌序列帧（每帧 64×72，8 帧横向排列：0-3 待机 / 4-7 行走） */
const SHEET_TEXTURES: ReadonlyArray<readonly [string, string]> = [
  ["enemy-slime", enemySlimeUrl],
  ["enemy-runner", enemyRunnerUrl],
  ["enemy-brute", enemyBruteUrl],
  ["enemy-spitter", enemySpitterUrl],
  ["enemy-charger", enemyChargerUrl],
  ["enemy-bulwark", enemyBulwarkUrl],
  ["enemy-bomber", enemyBomberUrl],
  ["enemy-weaver", enemyWeaverUrl],
  ["enemy-frostcaster", enemyFrostcasterUrl],
  ["enemy-medic", enemyMedicUrl],
  ["enemy-necro", enemyNecroUrl],
  ["enemy-nightwing", enemyNightwingUrl],
  ["enemy-gargoyle", enemyGargoyleUrl],
  ["enemy-hurler", enemyHurlerUrl],
  ["enemy-butcher", enemyButcherUrl],
  ["enemy-archer", enemyArcherUrl],
  ["hero-warrior", heroWarriorUrl],
  ["hero-mage", heroMageUrl],
  ["hero-hunter", heroHunterUrl],
  ["hero-rogue", heroRogueUrl],
  ["hero-priest", heroPriestUrl],
  ["hero-paladin", heroPaladinUrl],
  ["hero-shaman", heroShamanUrl],
  ["hero-demon-hunter", heroDemonHunterUrl],
  ["hero-monk", heroMonkUrl],
];

/** 站立 / 行走动画帧数（前 4 帧待机，后 4 帧奔跑） */
export const UNIT_ANIM_FRAMES = 4;

const UNIT_TEXTURES: ReadonlyArray<readonly [string, string]> = [
  ...SHEET_TEXTURES,
  ["prop-pillar", propPillarUrl],
];

export const TILE_TEX_W = 80;
export const TILE_TEX_H = 40;
export const UNIT_TEX_W = 64;
export const UNIT_TEX_H = 72;
export const UNIT_FEET_Y = 62;
export const UNIT_ORIGIN_Y = UNIT_FEET_Y / UNIT_TEX_H;

interface TilePalette {
  base: number;
  edge: number;
  accent?: number;
}

export const TILE_PALETTE: Record<TileKind, TilePalette> = {
  floor: { base: 0x343747, edge: 0x232532 },
  wall: { base: 0x181a23, edge: 0x101119 },
  pillar: { base: 0x2f3040, edge: 0x222331 },
  lava: { base: 0xbd431f, edge: 0x7d2610, accent: 0xffc25e },
  ice: { base: 0x6aa3c4, edge: 0x3d6f8c, accent: 0xcdeeff },
  swamp: { base: 0x37522f, edge: 0x21351c, accent: 0x8bbf5a },
  grass: { base: 0x375134, edge: 0x243a21, accent: 0x7aa35c },
  rune: { base: 0x49442f, edge: 0x2a2718, accent: 0xf4ce62 },
  tree: { base: 0x3e4f30, edge: 0x28361e, accent: 0x6f9450 },
  water: { base: 0x2f6478, edge: 0x1d4554, accent: 0x9adbe8 },
  path: { base: 0x6b5a3e, edge: 0x4a3d29, accent: 0x8f7a55 },
  bridge: { base: 0x6e4f2e, edge: 0x3f2c18, accent: 0x9a7444 },
};

/** 地砖变体数量：地面 / 草丛 / 特殊地形使用多套贴图打散重复感 */
export const TILE_VARIANTS: Partial<Record<TileKind, number>> = {
  floor: 4,
  grass: 2,
  lava: 2,
  ice: 2,
  swamp: 2,
};

/** 墙脚 AO 遮罩朝向（分别为左上 / 右上 / 左下 / 右下四条菱形边） */
const AO_DIRS = ["tl", "tr", "bl", "br"] as const;

type Pt = { x: number; y: number };

function newGraphics(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  return scene.make.graphics({ x: 0, y: 0 }, false);
}

function bake(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (g: Phaser.GameObjects.Graphics) => void,
): void {
  if (scene.textures.exists(key)) return;
  const g = newGraphics(scene);
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}

function drawTile(scene: Phaser.Scene, kind: TileKind, variant = 0): void {
  const p = TILE_PALETTE[kind];
  const key = variant === 0 ? `tile-${kind}` : `tile-${kind}-v${variant}`;
  // 逻辑像素 40×20 → 2×2 物理像素（80×40），与等距格完整对齐
  const S = 2;
  bake(scene, key, TILE_TEX_W, TILE_TEX_H, (g) => {
    const rect = (
      x: number,
      y: number,
      w: number,
      h: number,
      color: number,
      alpha = 1,
    ): void => {
      g.fillStyle(color, alpha);
      g.fillRect(Math.round(x * S), Math.round(y * S), w * S, h * S);
    };
    const dot = (x: number, y: number, color: number, alpha = 1): void =>
      rect(x, y, 1, 1, color, alpha);
    // 逻辑第 y 行的菱形半宽（0..20；y=9/10 时铺满 40 逻辑像素宽）
    const rowHalf = (y: number): number => (y < 10 ? y + 1 : 20 - y) * 2;
    const inside = (x: number, y: number): boolean => {
      if (x < 0 || x >= 40 || y < 0 || y >= 20) return false;
      const half = rowHalf(y);
      return x >= 20 - half && x < 20 + half;
    };
    const pd = (x: number, y: number, color: number, alpha = 1): void => {
      if (inside(x, y)) dot(x, y, color, alpha);
    };
    const diamond = (inset: number, color: number, alpha = 1): void => {
      g.fillStyle(color, alpha);
      for (let y = inset; y < 20 - inset; y++) {
        const half = rowHalf(y) - inset * 2;
        if (half <= 0) continue;
        g.fillRect((20 - half) * S, y * S, half * 2 * S, S);
      }
    };
    // 像素阶梯线（从 (x0,y0) 走到 (x1,y1)），只落在菱形内部
    const stairs = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      color: number,
      alpha: number,
    ): void => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= steps; i++) {
        const t = steps === 0 ? 0 : i / steps;
        pd(
          Math.round(x0 + (x1 - x0) * t),
          Math.round(y0 + (y1 - y0) * t),
          color,
          alpha,
        );
      }
    };

    // 无外框整格铺底色：相邻同底色地砖无缝连成整片地面
    diamond(0, p.base, 1);
    // 细碎像素噪点（不沿格线分布），只做极轻微的颗粒感
    for (let i = 0; i < 22; i++) {
      const h = (i * 37 + variant * 53 + kind.length * 17) % 97;
      const x = (h * 7) % 40;
      const y = (h * 11 + i) % 20;
      if (i % 3 === 0) pd(x, y, 0xffffff, 0.035);
      else pd(x, y, 0x000000, 0.06);
    }

    // 非地面地形：花纹统一向同一方向偏移一点做第二套变体
    const ox = variant === 1 ? 4 : 0;
    switch (kind) {
      case "floor": {
        // 地面不画沿格裂纹：大尺度石板接缝与贴片由 bakeGround 统一叠加
        for (let i = 0; i < 10; i++) {
          const h = (i * 29 + variant * 19 + 7) % 101;
          const x = 4 + ((h * 3) % 32);
          const y = 4 + ((h * 7) % 12);
          if (!inside(x, y)) continue;
          if (i % 2 === 0) pd(x, y, 0x4a4e63, 0.28);
          else pd(x, y, 0x2a2c3a, 0.35);
        }
        break;
      }
      case "lava": {
        const hot = p.accent ?? 0xffc25e;
        rect(12 + ox, 9, 5, 2, hot, 0.85);
        rect(14 + ox, 8, 2, 1, 0xfff0b0, 0.75);
        rect(24 + ox, 11, 3, 2, hot, 0.8);
        rect(20 + ox, 7, 2, 1, 0xfff0b0, 0.7);
        rect(16 + ox, 13, 2, 1, 0xfff0b0, 0.5);
        break;
      }
      case "ice": {
        const acc = p.accent ?? 0xcdeeff;
        stairs(11 + ox, 9, 17 + ox, 7, acc, 0.8);
        stairs(17 + ox, 7, 22 + ox, 11, acc, 0.8);
        stairs(22 + ox, 11, 28 + ox, 9, acc, 0.6);
        stairs(15 + ox, 13, 21 + ox, 15, acc, 0.55);
        break;
      }
      case "swamp": {
        rect(12 + ox, 10, 8, 3, p.edge, 0.55);
        rect(14 + ox, 9, 4, 1, p.edge, 0.55);
        rect(25 + ox, 8, 5, 2, p.edge, 0.5);
        pd(14 + ox, 11, p.accent ?? 0x8bbf5a, 0.85);
        pd(24 + ox, 12, p.accent ?? 0x8bbf5a, 0.8);
        pd(13 + ox, 8, p.accent ?? 0x8bbf5a, 0.7);
        break;
      }
      case "grass": {
        const acc = p.accent ?? 0x7aa35c;
        if (variant === 1) {
          rect(11, 8, 1, 3, acc, 0.8);
          rect(16, 10, 1, 3, acc, 0.8);
          rect(22, 8, 1, 3, acc, 0.7);
          rect(27, 10, 1, 3, acc, 0.8);
          rect(18, 14, 3, 1, p.edge, 0.5);
          rect(25, 6, 2, 1, acc, 0.55);
        } else {
          rect(14, 9, 1, 3, acc, 0.8);
          rect(17, 9, 1, 4, acc, 0.85);
          rect(20, 9, 1, 3, acc, 0.8);
          rect(25, 10, 1, 3, acc, 0.75);
          rect(28, 9, 1, 2, acc, 0.65);
          rect(12, 12, 1, 2, acc, 0.6);
        }
        break;
      }
      case "rune": {
        const acc = p.accent ?? 0xf4ce62;
        // 符文阵只保留内圈纹路（不画整格外框）
        diamond(7, acc, 0.5);
        diamond(8, p.base, 0.92);
        rect(19, 8, 2, 2, acc, 0.95);
        rect(18, 10, 4, 1, acc, 0.8);
        rect(19, 11, 2, 1, 0xfff3c2, 0.8);
        break;
      }
      case "tree": {
        rect(17 + ox, 9, 6, 3, p.edge, 0.6);
        pd(14 + ox, 8, p.accent ?? 0x6f9450, 0.6);
        pd(24 + ox, 11, p.accent ?? 0x6f9450, 0.6);
        break;
      }
      case "water": {
        const acc = p.accent ?? 0x9adbe8;
        stairs(11 + ox, 10, 17 + ox, 8, acc, 0.7);
        stairs(19 + ox, 12, 27 + ox, 10, acc, 0.6);
        break;
      }
      case "path": {
        const acc = p.accent ?? 0x8f7a55;
        rect(12 + ox, 9, 4, 1, acc, 0.45);
        rect(22 + ox, 11, 5, 1, p.edge, 0.45);
        pd(18 + ox, 12, acc, 0.6);
        pd(27 + ox, 8, acc, 0.5);
        break;
      }
      case "bridge": {
        const acc = p.accent ?? 0x9a7444;
        for (let i = 0; i < 4; i++) {
          stairs(10 + i * 5, 8, 14 + i * 5, 12, p.edge, 0.55);
        }
        rect(9, 9, 22, 1, acc, 0.45);
        rect(9, 11, 22, 1, acc, 0.35);
        break;
      }
      case "pillar": {
        diamond(5, p.edge, 0.7);
        diamond(6, p.base, 0.9);
        break;
      }
      case "wall": {
        rect(8, 8, 24, 1, 0x252836, 0.85);
        rect(13, 5, 1, 3, 0x252836, 0.7);
        rect(26, 5, 1, 3, 0x252836, 0.7);
        rect(20, 9, 1, 4, 0x252836, 0.7);
        rect(10, 10, 8, 1, 0x252836, 0.45);
        rect(23, 10, 8, 1, 0x252836, 0.45);
        break;
      }
    }
  });
}

interface LogicalBrush {
  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    color: number,
    alpha?: number,
  ): void;
  dot(x: number, y: number, color: number, alpha?: number): void;
  inside(x: number, y: number): boolean;
}

/** 在 80×40 逻辑画布上绘制地面细节贴图（接缝 / 地形切角 / 贴片） */
function groundTexture(
  scene: Phaser.Scene,
  key: string,
  draw: (b: LogicalBrush) => void,
): void {
  const S = 2;
  bake(scene, key, TILE_TEX_W, TILE_TEX_H, (g) => {
    const rect: LogicalBrush["rect"] = (x, y, w, h, color, alpha = 1) => {
      g.fillStyle(color, alpha);
      g.fillRect(Math.round(x * S), Math.round(y * S), w * S, h * S);
    };
    const dot: LogicalBrush["dot"] = (x, y, color, alpha = 1) =>
      rect(x, y, 1, 1, color, alpha);
    const inside: LogicalBrush["inside"] = (x, y) => {
      if (x < 0 || x >= 40 || y < 0 || y >= 20) return false;
      const half = (y < 10 ? y + 1 : 20 - y) * 2;
      return x >= 20 - half && x < 20 + half;
    };
    draw({ rect, dot, inside });
  });
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
}

/** 地面细节：大石板接缝、地形圆角与缺口遮罩、裂纹 / 苔藓 / 积水 / 碎石 / 污渍贴片 */
function drawGroundDetails(scene: Phaser.Scene): void {
  // 1) 大石板接缝（沿菱形边向内的 1 逻辑像素暗线）
  for (const dir of ["tl", "tr", "bl", "br"] as const) {
    groundTexture(scene, `fx-seam-${dir}`, (b) => {
      for (let y = 0; y < 20; y++) {
        const upper = y < 10;
        if ((dir === "tl" || dir === "tr") !== upper) continue;
        const half = (y < 10 ? y + 1 : 20 - y) * 2;
        const left = 20 - half;
        const right = 20 + half - 1;
        const x = dir === "tl" || dir === "bl" ? left + 1 : right - 1;
        b.dot(x, y, 0x1b1d29, 0.62);
        if (y % 4 === 0) b.dot(x, y, 0x2e3145, 0.45);
      }
    });
  }

  // 2) 地形切角 / 边缘缺口遮罩：用相邻地面底色把菱形尖角削圆
  const cutBases: ReadonlyArray<readonly [string, number]> = [
    ["floor", TILE_PALETTE.floor.base],
    ["grass", TILE_PALETTE.grass.base],
  ];
  const cornerMasks: ReadonlyArray<
    readonly [string, (x: number, y: number) => boolean]
  > = [
    ["top", (x, y) => Math.abs(x + 0.5 - 20) + (y + 0.5) <= 7],
    ["right", (x, y) => 40 - (x + 0.5) + Math.abs(y + 0.5 - 10) <= 7],
    ["bottom", (x, y) => Math.abs(x + 0.5 - 20) + (20 - (y + 0.5)) <= 7],
    ["left", (x, y) => x + 0.5 + Math.abs(y + 0.5 - 10) <= 7],
  ];
  const notchMasks: ReadonlyArray<
    readonly [string, (x: number, y: number) => boolean]
  > = [
    ["tl", (x, y) => Math.abs(x + 0.5 - 10) + Math.abs(y + 0.5 - 5) <= 3.6],
    ["tr", (x, y) => Math.abs(x + 0.5 - 30) + Math.abs(y + 0.5 - 5) <= 3.6],
    ["bl", (x, y) => Math.abs(x + 0.5 - 10) + Math.abs(y + 0.5 - 15) <= 3.6],
    ["br", (x, y) => Math.abs(x + 0.5 - 30) + Math.abs(y + 0.5 - 15) <= 3.6],
  ];
  for (const [baseName, color] of cutBases) {
    for (const [corner, test] of cornerMasks) {
      groundTexture(scene, `fx-cut-${baseName}-${corner}`, (b) => {
        for (let y = 0; y < 20; y++) {
          for (let x = 0; x < 40; x++) {
            if (b.inside(x, y) && test(x, y)) b.dot(x, y, color, 1);
          }
        }
      });
    }
    for (const [dir, test] of notchMasks) {
      groundTexture(scene, `fx-cut-${baseName}-notch-${dir}`, (b) => {
        for (let y = 0; y < 20; y++) {
          for (let x = 0; x < 40; x++) {
            if (b.inside(x, y) && test(x, y)) b.dot(x, y, color, 1);
          }
        }
      });
    }
  }

  // 3) 地面贴片：全部用确定性坐标，落在菱形内
  const stairPath = (
    b: LogicalBrush,
    pts: ReadonlyArray<readonly [number, number]>,
    color: number,
    alpha: number,
  ): void => {
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      if (b.inside(x, y)) b.dot(x, y, color, alpha);
      if (i < pts.length - 1) {
        const [nx, ny] = pts[i + 1];
        if (b.inside(nx, y)) b.dot(nx, y, color, alpha);
        if (b.inside(x, ny)) b.dot(x, ny, color, alpha * 0.8);
      }
    }
  };
  groundTexture(scene, "fx-decal-crack-a", (b) => {
    stairPath(
      b,
      [
        [12, 8],
        [15, 7],
        [18, 8],
        [21, 10],
        [25, 11],
        [28, 12],
      ],
      0x1b1d29,
      0.55,
    );
    stairPath(
      b,
      [
        [18, 8],
        [19, 11],
        [22, 13],
      ],
      0x1b1d29,
      0.45,
    );
    stairPath(
      b,
      [
        [21, 9],
        [24, 8],
        [26, 7],
      ],
      0x4d5166,
      0.4,
    );
  });
  groundTexture(scene, "fx-decal-crack-b", (b) => {
    stairPath(
      b,
      [
        [13, 11],
        [17, 12],
        [21, 12],
        [24, 13],
        [27, 12],
      ],
      0x1b1d29,
      0.5,
    );
    stairPath(
      b,
      [
        [17, 12],
        [16, 14],
      ],
      0x1b1d29,
      0.4,
    );
    stairPath(
      b,
      [
        [24, 13],
        [25, 10],
        [27, 8],
      ],
      0x4d5166,
      0.35,
    );
  });
  groundTexture(scene, "fx-decal-moss-a", (b) => {
    const pts: ReadonlyArray<readonly [number, number, number, number]> = [
      [11, 11, 0x4d6b40, 0.42],
      [12, 11, 0x4d6b40, 0.38],
      [13, 12, 0x6f8f51, 0.32],
      [12, 12, 0x3d5735, 0.4],
      [14, 11, 0x4d6b40, 0.34],
      [15, 10, 0x6f8f51, 0.28],
      [10, 12, 0x3d5735, 0.34],
      [16, 11, 0x4d6b40, 0.28],
      [13, 10, 0x4d6b40, 0.3],
      [9, 10, 0x6f8f51, 0.26],
    ];
    for (const [x, y, c, a] of pts) if (b.inside(x, y)) b.dot(x, y, c, a);
  });
  groundTexture(scene, "fx-decal-moss-b", (b) => {
    const pts: ReadonlyArray<readonly [number, number, number, number]> = [
      [23, 10, 0x4d6b40, 0.4],
      [24, 10, 0x6f8f51, 0.3],
      [25, 9, 0x3d5735, 0.38],
      [26, 9, 0x4d6b40, 0.34],
      [27, 10, 0x6f8f51, 0.28],
      [24, 11, 0x3d5735, 0.32],
      [26, 11, 0x4d6b40, 0.28],
      [28, 9, 0x4d6b40, 0.24],
      [22, 11, 0x6f8f51, 0.24],
    ];
    for (const [x, y, c, a] of pts) if (b.inside(x, y)) b.dot(x, y, c, a);
  });
  groundTexture(scene, "fx-decal-puddle", (b) => {
    for (let y = 7; y <= 13; y++) {
      for (let x = 9; x <= 31; x++) {
        const dx = (x - 20) / 11;
        const dy = (y - 10) / 3.6;
        const d = dx * dx + dy * dy;
        if (d <= 1 && b.inside(x, y)) {
          const edge = d > 0.72;
          b.dot(x, y, edge ? 0x3b5468 : 0x2a3d50, edge ? 0.3 : 0.4);
        }
      }
    }
    const hi: ReadonlyArray<readonly [number, number]> = [
      [15, 9],
      [16, 8],
      [17, 8],
      [18, 8],
      [21, 8],
    ];
    for (const [x, y] of hi) if (b.inside(x, y)) b.dot(x, y, 0x7d9db5, 0.35);
  });
  groundTexture(scene, "fx-decal-rubble", (b) => {
    const stones: ReadonlyArray<readonly [number, number, number]> = [
      [16, 10, 0x565b70],
      [17, 10, 0x565b70],
      [16, 11, 0x3a3d4d],
      [19, 12, 0x4a4e63],
      [20, 12, 0x5e6379],
      [23, 9, 0x4a4e63],
      [23, 10, 0x343747],
      [25, 12, 0x565b70],
      [26, 12, 0x3a3d4d],
      [25, 13, 0x2c2f3d],
    ];
    for (const [x, y, c] of stones) if (b.inside(x, y)) b.dot(x, y, c, 0.7);
  });
  groundTexture(scene, "fx-decal-stain", (b) => {
    for (let y = 6; y <= 14; y++) {
      for (let x = 11; x <= 30; x++) {
        const dx = (x - 20) / 9.5;
        const dy = (y - 10) / 4;
        const wobble = ((x * 13 + y * 7) % 5) / 20;
        if (dx * dx + dy * dy <= 0.85 - wobble && b.inside(x, y)) {
          b.dot(x, y, 0x1f2029, 0.24);
        }
      }
    }
  });
}

/* ------------------------------------------------------------------ */
/* 单位与特效贴图                                                       */
/* ------------------------------------------------------------------ */

function drawShadow(g: Phaser.GameObjects.Graphics, width = 34): void {
  g.fillStyle(0x000000, 0.4);
  g.fillEllipse(32, UNIT_FEET_Y, width, Math.max(8, width * 0.34));
}

function drawHero(scene: Phaser.Scene, def: ClassDef): void {
  const bodyColor = Phaser.Display.Color.HexStringToColor(def.color).color;
  const darkColor = Phaser.Display.Color.HexStringToColor(def.colorDark).color;
  bake(scene, `hero-${def.id}`, UNIT_TEX_W, UNIT_TEX_H, (g) => {
    drawShadow(g, 34);

    // 按职业做不同的抽象轮廓
    switch (def.id) {
      case "warrior": {
        g.fillStyle(darkColor, 1);
        g.fillRoundedRect(15, 27, 34, 33, 8);
        g.fillStyle(bodyColor, 1);
        g.fillRoundedRect(18, 30, 28, 27, 6);
        // 肩甲
        g.fillStyle(darkColor, 1);
        g.fillCircle(17, 36, 7);
        g.fillCircle(47, 36, 7);
        g.fillStyle(bodyColor, 1);
        g.fillCircle(17, 36, 5);
        g.fillCircle(47, 36, 5);
        break;
      }
      case "paladin": {
        g.fillStyle(darkColor, 1);
        g.fillRoundedRect(15, 27, 34, 33, 9);
        g.fillStyle(bodyColor, 1);
        g.fillRoundedRect(18, 30, 28, 27, 7);
        // 盾牌
        g.fillStyle(darkColor, 1);
        g.fillRoundedRect(39, 35, 15, 18, 4);
        g.fillStyle(0xf6f0e0, 0.95);
        g.fillRoundedRect(41, 37, 11, 14, 3);
        break;
      }
      case "mage": {
        // 长袍梯形
        g.fillStyle(darkColor, 1);
        g.fillPoints(
          [
            { x: 24, y: 27 },
            { x: 40, y: 27 },
            { x: 48, y: 60 },
            { x: 16, y: 60 },
          ],
          true,
        );
        g.fillStyle(bodyColor, 1);
        g.fillPoints(
          [
            { x: 26, y: 31 },
            { x: 38, y: 31 },
            { x: 44, y: 57 },
            { x: 20, y: 57 },
          ],
          true,
        );
        break;
      }
      case "hunter": {
        g.fillStyle(darkColor, 1);
        g.fillRoundedRect(19, 28, 26, 32, 8);
        g.fillStyle(bodyColor, 1);
        g.fillRoundedRect(22, 31, 20, 26, 6);
        // 兜帽
        g.fillStyle(darkColor, 1);
        g.fillTriangle(32, 8, 45, 27, 19, 27);
        g.fillStyle(bodyColor, 1);
        g.fillTriangle(32, 13, 41, 26, 23, 26);
        break;
      }
      case "rogue": {
        g.fillStyle(darkColor, 1);
        g.fillRoundedRect(21, 28, 22, 32, 6);
        g.fillStyle(bodyColor, 1);
        g.fillRoundedRect(24, 31, 16, 26, 4);
        // 披风一角
        g.fillStyle(darkColor, 0.95);
        g.fillTriangle(45, 30, 55, 58, 38, 56);
        break;
      }
      case "priest": {
        g.fillStyle(darkColor, 1);
        g.fillRoundedRect(17, 28, 30, 32, 10);
        g.fillStyle(bodyColor, 1);
        g.fillRoundedRect(20, 31, 24, 26, 8);
        // 光环
        g.lineStyle(2, 0xffe9a8, 0.9);
        g.strokeCircle(32, 12, 8);
        break;
      }
    }

    // 头部
    g.fillStyle(darkColor, 1);
    g.fillCircle(32, 21, 10);
    g.fillStyle(0xf0d6b8, 1);
    g.fillCircle(32, 21, 7.5);
    g.fillStyle(0x1a1520, 1);
    g.fillCircle(29, 20, 1.4);
    g.fillCircle(35, 20, 1.4);

    // 胸口职业纹章
    g.fillStyle(0xffffff, 0.92);
    switch (def.id) {
      case "warrior":
        g.fillRect(31, 36, 2, 14);
        g.fillRect(27, 40, 10, 2);
        break;
      case "mage":
        g.fillPoints(
          [
            { x: 32, y: 36 },
            { x: 37, y: 43 },
            { x: 32, y: 50 },
            { x: 27, y: 43 },
          ],
          true,
        );
        break;
      case "hunter":
        g.fillTriangle(32, 36, 38, 48, 26, 48);
        break;
      case "rogue":
        g.fillTriangle(26, 49, 38, 42, 34, 50);
        g.fillCircle(27, 47, 1.6);
        break;
      case "priest":
        g.fillRect(31, 36, 2, 14);
        g.fillRect(27, 40, 10, 2);
        break;
      case "paladin":
        g.fillPoints(
          [
            { x: 27, y: 38 },
            { x: 37, y: 38 },
            { x: 37, y: 46 },
            { x: 32, y: 51 },
            { x: 27, y: 46 },
          ],
          true,
        );
        break;
    }
  });
}

function drawEnemy(scene: Phaser.Scene, def: EnemyDef): void {
  const color = Phaser.Display.Color.HexStringToColor(def.color).color;
  const dark = Phaser.Display.Color.HexStringToColor(def.colorDark).color;
  bake(scene, `enemy-${def.id}`, UNIT_TEX_W, UNIT_TEX_H, (g) => {
    if (def.id === "slime") {
      drawShadow(g, 30);
      g.fillStyle(dark, 1);
      g.fillEllipse(32, 46, 32, 26);
      g.fillStyle(color, 1);
      g.fillEllipse(32, 45, 26, 20);
      // 骷髅头
      g.fillStyle(dark, 1);
      g.fillCircle(32, 34, 11);
      g.fillStyle(0xe8e3d0, 1);
      g.fillCircle(32, 34, 8.5);
      g.fillStyle(0x1a1520, 1);
      g.fillCircle(28.5, 33, 2);
      g.fillCircle(35.5, 33, 2);
      g.fillRect(31, 37, 2, 3);
      // 骨棒
      g.lineStyle(3, 0xe8e3d0, 0.9);
      g.lineBetween(46, 46, 54, 36);
      g.fillStyle(0xe8e3d0, 1);
      g.fillCircle(55, 35, 3);
    } else if (def.id === "runner") {
      drawShadow(g, 28);
      // 猎犬躯干
      g.fillStyle(dark, 1);
      g.fillEllipse(30, 46, 34, 16);
      g.fillStyle(color, 1);
      g.fillEllipse(30, 46, 28, 11);
      // 头
      g.fillStyle(dark, 1);
      g.fillCircle(44, 39, 9);
      g.fillStyle(color, 1);
      g.fillCircle(44, 39, 6.5);
      // 耳朵与尾巴
      g.fillStyle(dark, 1);
      g.fillTriangle(39, 33, 43, 25, 45, 34);
      g.fillTriangle(45, 33, 50, 27, 50, 36);
      g.fillTriangle(13, 44, 6, 34, 17, 40);
      g.fillStyle(0xffe08a, 1);
      g.fillCircle(47, 38, 1.6);
    } else {
      // 憎恶：大型方块怪
      drawShadow(g, 46);
      g.fillStyle(dark, 1);
      g.fillRoundedRect(10, 26, 44, 36, 9);
      g.fillStyle(color, 1);
      g.fillRoundedRect(14, 30, 36, 28, 7);
      // 角
      g.fillStyle(dark, 1);
      g.fillTriangle(18, 22, 12, 10, 26, 16);
      g.fillTriangle(46, 22, 52, 10, 38, 16);
      // 头
      g.fillStyle(dark, 1);
      g.fillCircle(32, 27, 12);
      g.fillStyle(color, 1);
      g.fillCircle(32, 27, 9);
      g.fillStyle(0xffe08a, 1);
      g.fillCircle(28, 26, 2);
      g.fillCircle(36, 26, 2);
      // 裂口
      g.lineStyle(2, dark, 1);
      g.lineBetween(27, 32, 37, 32);
      // 手臂
      g.fillStyle(dark, 1);
      g.fillCircle(10, 44, 8);
      g.fillCircle(54, 44, 8);
      g.fillStyle(color, 1);
      g.fillCircle(10, 44, 5.5);
      g.fillCircle(54, 44, 5.5);
    }
  });
}

function drawFx(scene: Phaser.Scene): void {
  // 粒子：柔光圆点与旋转碎片
  bake(scene, "fx-particle", 16, 16, (g) => {
    g.fillStyle(0xffffff, 0.2);
    g.fillCircle(8, 8, 8);
    g.fillStyle(0xffffff, 0.55);
    g.fillCircle(8, 8, 5);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(8, 8, 2.6);
  });

  // 像素碎片：9×5 逻辑像素块（每块 2×2）
  bake(scene, "fx-shard", 18, 10, (g) => {
    const rows: ReadonlyArray<readonly [number, number]> = [
      [4, 4],
      [3, 5],
      [2, 6],
      [3, 5],
      [4, 4],
    ];
    for (let y = 0; y < rows.length; y++) {
      const [x0, x1] = rows[y];
      for (let x = x0; x <= x1; x++) {
        g.fillStyle(0xffffff, y === 2 && x >= 4 && x <= 4 ? 0.55 : 1);
        g.fillRect(x * 2, y * 2, 2, 2);
      }
    }
  });

  // 普通法球：12×12 逻辑像素圆形柔光
  bake(scene, "fx-bullet", 24, 24, (g) => {
    const dot = (x: number, y: number, alpha: number): void => {
      g.fillStyle(0xffffff, alpha);
      g.fillRect(x * 2, y * 2, 2, 2);
    };
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 12; x++) {
        const d = Math.hypot(x + 0.5 - 6, y + 0.5 - 6);
        if (d <= 5.7) dot(x, y, 0.22);
        if (d <= 4.1) dot(x, y, 0.6);
        if (d <= 2.3) dot(x, y, 1);
      }
    }
  });

  // 箭矢：朝右（12×12 逻辑像素）
  bake(scene, "fx-bullet-arrow", 24, 24, (g) => {
    const dot = (x: number, y: number, alpha = 1): void => {
      g.fillStyle(0xffffff, alpha);
      g.fillRect(x * 2, y * 2, 2, 2);
    };
    for (let x = 3; x <= 8; x++) {
      dot(x, 5);
      dot(x, 6);
    }
    for (let y = 3; y <= 8; y++) {
      dot(8, y);
      if (y >= 4 && y <= 7) dot(9, y);
    }
    dot(10, 5);
    dot(10, 6);
    dot(11, 5, 0.9);
    dot(11, 6, 0.9);
    dot(1, 4, 0.85);
    dot(2, 3, 0.85);
    dot(2, 4, 0.85);
    dot(1, 7, 0.85);
    dot(2, 8, 0.85);
    dot(2, 7, 0.85);
  });

  // 飞刀：朝右（12×12 逻辑像素）
  bake(scene, "fx-bullet-knife", 24, 24, (g) => {
    const dot = (x: number, y: number, alpha = 1): void => {
      g.fillStyle(0xffffff, alpha);
      g.fillRect(x * 2, y * 2, 2, 2);
    };
    for (let x = 4; x <= 9; x++) {
      dot(x, 5);
      dot(x, 6);
    }
    dot(10, 5);
    dot(11, 5, 0.9);
    dot(3, 4, 0.8);
    dot(3, 7, 0.8);
    dot(4, 4, 0.8);
    dot(4, 7, 0.8);
    dot(2, 5, 0.75);
    dot(2, 6, 0.75);
    dot(1, 4, 0.6);
    dot(1, 7, 0.6);
  });

  // 圣光弹：十字星（12×12 逻辑像素）
  bake(scene, "fx-bullet-holy", 24, 24, (g) => {
    const dot = (x: number, y: number, alpha = 1): void => {
      g.fillStyle(0xffffff, alpha);
      g.fillRect(x * 2, y * 2, 2, 2);
    };
    for (let i = 1; i <= 10; i++) {
      dot(5, i, i >= 4 && i <= 7 ? 1 : 0.8);
      dot(6, i, i >= 4 && i <= 7 ? 1 : 0.8);
      dot(i, 5, i >= 4 && i <= 7 ? 1 : 0.8);
      dot(i, 6, i >= 4 && i <= 7 ? 1 : 0.8);
    }
    dot(5, 5, 1);
    dot(6, 5, 1);
    dot(5, 6, 1);
    dot(6, 6, 1);
    dot(2, 2, 0.55);
    dot(9, 2, 0.55);
    dot(2, 9, 0.55);
    dot(9, 9, 0.55);
  });

  // 像素金币（8×8 逻辑像素）
  bake(scene, "fx-coin", 16, 16, (g) => {
    const rows: ReadonlyArray<readonly [number, number]> = [
      [2, 5],
      [1, 6],
      [0, 7],
      [0, 7],
      [0, 7],
      [0, 7],
      [1, 6],
      [2, 5],
    ];
    for (let y = 0; y < 8; y++) {
      const [x0, x1] = rows[y];
      for (let x = x0; x <= x1; x++) {
        g.fillStyle(0x7a5512, 1);
        g.fillRect(x * 2, y * 2, 2, 2);
      }
    }
    for (let y = 1; y <= 6; y++) {
      const [x0, x1] = rows[y];
      for (let x = x0 + 1; x <= x1 - 1; x++) {
        g.fillStyle(0xf6cf5c, 1);
        g.fillRect(x * 2, y * 2, 2, 2);
      }
    }
    g.fillStyle(0xfff3c2, 1);
    g.fillRect(4, 2, 2, 2);
    g.fillRect(2, 4, 2, 2);
    g.fillStyle(0xc99a2e, 0.9);
    g.fillRect(8, 8, 2, 4);
    g.fillRect(6, 10, 2, 2);
  });

  // 像素圆环（64×64 逻辑像素，每块 2×2）
  bake(scene, "fx-ring", 128, 128, (g) => {
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const r = Math.hypot(x + 0.5 - 32, y + 0.5 - 32);
        let alpha = 0;
        if (r > 26.5 && r <= 29.5) alpha = 1;
        else if (r > 22.5 && r <= 23.5) alpha = 0.5;
        if (alpha <= 0) continue;
        g.fillStyle(0xffffff, alpha);
        g.fillRect(x * 2, y * 2, 2, 2);
      }
    }
  });

  bake(scene, "fx-burst", 128, 128, (g) => {
    g.fillStyle(0xffffff, 0.1);
    g.fillCircle(64, 64, 62);
    g.fillStyle(0xffffff, 0.2);
    g.fillCircle(64, 64, 46);
    g.fillStyle(0xffffff, 0.45);
    g.fillCircle(64, 64, 28);
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(64, 64, 13);
  });

  // 墙脚 AO：沿菱形四条边向内渐隐的暗色遮罩（每条边两层）
  const edges: Record<(typeof AO_DIRS)[number], [Pt, Pt]> = {
    tl: [
      { x: 40, y: 0 },
      { x: 0, y: 20 },
    ],
    tr: [
      { x: 40, y: 0 },
      { x: 80, y: 20 },
    ],
    bl: [
      { x: 0, y: 20 },
      { x: 40, y: 40 },
    ],
    br: [
      { x: 80, y: 20 },
      { x: 40, y: 40 },
    ],
  };
  const center: Pt = { x: 40, y: 20 };
  const lerp = (a: Pt, b: Pt, t: number): Pt => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  for (const dir of AO_DIRS) {
    const [a, b] = edges[dir];
    bake(scene, `fx-ao-${dir}`, TILE_TEX_W, TILE_TEX_H, (g) => {
      const band = (t: number, alpha: number): void => {
        g.fillStyle(0x05060a, alpha);
        g.fillPoints([a, b, lerp(b, center, t), lerp(a, center, t)], true);
      };
      band(0.34, 0.2);
      band(0.18, 0.24);
      band(0.07, 0.26);
    });
  }

  // 石柱脚底投影
  bake(scene, "fx-prop-shadow", 72, 36, (g) => {
    g.fillStyle(0x000000, 0.16);
    g.fillEllipse(36, 18, 68, 30);
    g.fillStyle(0x000000, 0.2);
    g.fillEllipse(36, 18, 52, 22);
    g.fillStyle(0x000000, 0.24);
    g.fillEllipse(36, 18, 34, 14);
  });
}

/** 墙体立面：逻辑像素 40×32（2×2 物理像素），顶面菱形 + 左右两个侧面 */
function drawWallBlock(scene: Phaser.Scene): void {
  bake(scene, "prop-wall", 80, 64, (g) => {
    const S = 2;
    type Face = "top" | "left" | "right" | null;
    const polys: Record<"top" | "left" | "right", readonly Pt[]> = {
      top: [
        { x: 20, y: 0 },
        { x: 40, y: 10 },
        { x: 20, y: 20 },
        { x: 0, y: 10 },
      ],
      left: [
        { x: 0, y: 10 },
        { x: 20, y: 20 },
        { x: 20, y: 32 },
        { x: 0, y: 22 },
      ],
      right: [
        { x: 20, y: 20 },
        { x: 40, y: 10 },
        { x: 40, y: 22 },
        { x: 20, y: 32 },
      ],
    };
    const inside = (px: number, py: number, poly: readonly Pt[]): boolean => {
      let hit = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if (
          a.y > py !== b.y > py &&
          px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x
        ) {
          hit = !hit;
        }
      }
      return hit;
    };
    const W = 40;
    const H = 32;
    const grid: Face[][] = [];
    for (let y = 0; y < H; y++) {
      const row: Face[] = [];
      for (let x = 0; x < W; x++) {
        const cx = x + 0.5;
        const cy = y + 0.5;
        if (inside(cx, cy, polys.top)) row.push("top");
        else if (inside(cx, cy, polys.left)) row.push("left");
        else if (inside(cx, cy, polys.right)) row.push("right");
        else row.push(null);
      }
      grid.push(row);
    }
    const base: Record<"top" | "left" | "right", number> = {
      top: 0x303444,
      left: 0x181a24,
      right: 0x222534,
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const f = grid[y][x];
        if (!f) continue;
        const up = y > 0 ? grid[y - 1][x] : null;
        const down = y < H - 1 ? grid[y + 1][x] : null;
        const left = x > 0 ? grid[y][x - 1] : null;
        const right = x < W - 1 ? grid[y][x + 1] : null;
        const border = up !== f || down !== f || left !== f || right !== f;
        let col = base[f];
        if (f === "top") {
          if (border) col = 0x12131b;
          else if (y === 8 && x >= 14 && x <= 25) col = 0x20222e;
          else if (y === 4 && x >= 18 && x <= 22) col = 0x262938;
          else if ((x === 11 || x === 29) && y >= 5 && y <= 7) col = 0x262938;
          else if (x + y * 2 === 34) col = 0x3a3f52;
        } else {
          // 侧面：靠近顶面的一行做受光高光，其余砖缝用暗线
          if (up === "top") col = f === "left" ? 0x3c4257 : 0x4c546e;
          else if (border) col = 0x0c0d14;
          else {
            const brickRow = y % 6;
            const phase = Math.floor(y / 6) % 2;
            const joint = (x + phase * 4) % 8 === 0;
            if (brickRow === 0) col = f === "left" ? 0x12131b : 0x1a1c28;
            else if (joint) col = f === "left" ? 0x12131b : 0x1a1c28;
          }
        }
        g.fillStyle(col, 1);
        g.fillRect(x * S, y * S, S, S);
      }
    }
  });
}

/** legacy 模式下与 v2 同名的荒野地表兜底贴图（保证场景层只按 key 取贴图） */
function drawWildsFallbackTiles(scene: Phaser.Scene): void {
  const diamond = (g: Phaser.GameObjects.Graphics, inset: number): void => {
    const hw = 40 - inset * 2;
    const hh = 20 - inset;
    const cy = 20;
    g.beginPath();
    g.moveTo(40 - hw, cy);
    g.lineTo(40, cy - hh);
    g.lineTo(40 + hw, cy);
    g.lineTo(40, cy + hh);
    g.closePath();
    g.fillPath();
  };
  for (let v = 0; v < 3; v++) {
    const key = v === 0 ? "tile-turf" : `tile-turf-v${v}`;
    bake(scene, key, TILE_TEX_W, TILE_TEX_H, (g) => {
      g.fillStyle(0x3e4e30, 1);
      diamond(g, 0);
      g.fillStyle(0x4b5d3a, 0.6);
      for (let i = 0; i < 18; i++) {
        const x = ((i * 17 + v * 11) % 36) + 2;
        const y = ((i * 7 + v * 5) % 16) + 2;
        g.fillRect(x * 2, y * 2, 3, 2);
      }
    });
  }
  const patches: ReadonlyArray<readonly [string, number, number]> = [
    ["patch-grass", 0x567c3e, 0.85],
    ["patch-grass-v1", 0x5c8442, 0.85],
    ["patch-mud", 0x3b4226, 0.9],
    ["patch-mud-v1", 0x40492b, 0.9],
    ["patch-water", 0x356878, 0.9],
    ["patch-water-v1", 0x3a6f80, 0.9],
  ];
  for (const [key, color, alpha] of patches) {
    bake(scene, key, TILE_TEX_W, TILE_TEX_H, (g) => {
      g.fillStyle(color, alpha);
      diamond(g, 1);
      if (key.startsWith("patch-water")) {
        g.lineStyle(1, 0x9adbe8, 0.7);
        g.lineBetween(26, 18, 38, 18);
        g.lineBetween(48, 22, 60, 22);
      }
    });
  }
}

/** legacy 模式的树 / 岩壁 / 岩石立牌：与 v2 同为 192×256 画布、地面锚点 (96,214) */
function drawNatureFallbackProps(scene: Phaser.Scene): void {
  const poly = (
    g: Phaser.GameObjects.Graphics,
    pts: readonly number[],
  ): void => {
    g.beginPath();
    g.moveTo(pts[0] as number, pts[1] as number);
    for (let i = 2; i < pts.length; i += 2) {
      g.lineTo(pts[i] as number, pts[i + 1] as number);
    }
    g.closePath();
    g.fillPath();
  };
  const treeBases = [
    { crown: 0x2c5434, dark: 0x1d3a24, style: 0 },
    { crown: 0x275238, dark: 0x183626, style: 1 },
    { crown: 0x35603a, dark: 0x204226, style: 2 },
  ];
  treeBases.forEach((t, idx) => {
    const key = `prop-tree-${String.fromCharCode(97 + idx)}`;
    bake(scene, key, 192, 256, (g) => {
      g.fillStyle(0x4a3322, 1);
      g.fillRect(86, 146, 20, 68);
      g.fillStyle(t.dark, 1);
      if (t.style === 1) {
        for (const [y, w] of [
          [34, 46],
          [68, 64],
          [104, 78],
        ] as const) {
          poly(g, [96 - w, y + 46, 96, y, 96 + w, y + 46]);
        }
      } else if (t.style === 0) {
        poly(
          g,
          [
            24, 118, 30, 54, 62, 22, 130, 22, 162, 54, 168, 118, 132, 154, 60,
            154,
          ],
        );
        g.fillStyle(t.crown, 1);
        poly(
          g,
          [
            34, 112, 42, 60, 68, 30, 126, 30, 152, 60, 156, 110, 124, 142, 66,
            142,
          ],
        );
      } else {
        g.fillStyle(t.crown, 1);
        g.fillRect(36, 64, 56, 56);
        g.fillRect(90, 30, 66, 62);
        g.fillRect(102, 92, 58, 50);
      }
    });
  });
  bake(scene, "prop-cliff", 192, 256, (g) => {
    g.fillStyle(0x4a4d52, 1);
    poly(g, [12, 206, 22, 148, 56, 126, 92, 140, 96, 214, 40, 222]);
    g.fillStyle(0x646870, 1);
    poly(g, [78, 214, 84, 132, 124, 112, 166, 140, 176, 202, 132, 226]);
    g.fillStyle(0x7d828a, 1);
    poly(g, [84, 132, 124, 112, 152, 126, 110, 146]);
  });
  bake(scene, "prop-rock", 192, 256, (g) => {
    g.fillStyle(0x55585e, 1);
    poly(g, [38, 208, 48, 158, 86, 134, 138, 146, 156, 200, 110, 224]);
    g.fillStyle(0x787c85, 1);
    poly(g, [48, 158, 86, 134, 128, 144, 92, 164]);
  });
}

export class BootScene extends Phaser.Scene {
  private art!: ArtStyleSpec;

  constructor() {
    super("Boot");
  }

  preload(): void {
    this.art = parseArtStyle(window.location.search);
    if (this.art.isV2) {
      for (const [key, url] of V2_SHEETS) {
        this.load.spritesheet(key, url, {
          frameWidth: 128,
          frameHeight: 144,
        });
      }
      for (const [key, url] of V2_TILES) {
        this.load.image(key, url);
      }
      for (const [key, url] of V2_SPECIAL_TILES) {
        this.load.image(key, url);
      }
      this.load.image("prop-wall", propWallV2);
      this.load.image("prop-wall-1", propWall1V2);
      this.load.image("prop-wall-2", propWall2V2);
      this.load.image("prop-pillar", propPillarV2);
      for (const [key, url] of V2_NATURE_PROPS) this.load.image(key, url);
      for (const [key, url] of V2_WILDS_TILES) this.load.image(key, url);
      for (const [key, url] of V2_FX_IMAGES) {
        this.load.image(key, url);
      }
      this.load.spritesheet("fx-explosion-sheet", explosionSheetUrl, {
        frameWidth: 192,
        frameHeight: 192,
      });
      this.load.spritesheet("fx-burst-sheet", burstSheetUrl, {
        frameWidth: 192,
        frameHeight: 192,
      });
      for (const k of EXTRA_UNIT_KEYS) {
        this.load.spritesheet(`${k}-back`, extraSpriteUrl(`${k}-back.webp`), {
          frameWidth: 128,
          frameHeight: 144,
        });
        this.load.spritesheet(`${k}-death`, extraSpriteUrl(`${k}-death.webp`), {
          frameWidth: 128,
          frameHeight: 144,
        });
      }
      this.load.image("prop-torch", extraSpriteUrl("prop-torch.webp"));
      for (const bk of EXTRA_BULLET_KEYS) {
        this.load.image(bk, extraVfxUrl(`${bk}.webp`));
      }
      this.load.image("fx-cast-shadow", extraVfxUrl("fx-cast-shadow.webp"));
      for (const hk of EXTRA_HERO_ATTACK_KEYS) {
        this.load.spritesheet(hk, extraSpriteUrl(`${hk}.webp`), {
          frameWidth: 128,
          frameHeight: 144,
        });
      }
      for (const ak of EXTRA_ENEMY_ATTACK_KEYS) {
        this.load.spritesheet(ak, extraSpriteUrl(`${ak}.webp`), {
          frameWidth: 128,
          frameHeight: 144,
        });
      }
      for (const name of EXTRA_PROP_FILES) {
        this.load.image(name, extraSpriteUrl(`${name}.webp`));
      }
      for (const name of EXTRA_THEME_TILE_FILES) {
        this.load.image(name, extraSpriteUrl(`${name}.webp`));
      }
      for (const key of GROUND_AUTOTILE_KEYS) {
        this.load.spritesheet(key, extraSpriteUrl(`${key}.webp`), {
          frameWidth: AUTOTILE_FRAME_W,
          frameHeight: AUTOTILE_FRAME_H,
        });
      }
      for (const name of GROUND_BASE_TEXTURES) {
        this.load.image(name, extraSpriteUrl(`${name}.webp`));
      }
      for (const name of WILDS_DECAL_FILES) {
        this.load.image(name, extraSpriteUrl(`${name}.webp`));
      }
      for (const [key, file] of V2_FLOOR_DECAL_FILES) {
        this.load.image(key, extraSpriteUrl(`${file}.webp`));
      }
      for (const key of GROUND_MATERIAL_TEXTURES) {
        this.load.image(key, extraSpriteUrl(`${key}.webp`));
      }
      for (const key of GROUND_DECAL_TEXTURES) {
        this.load.image(key, extraSpriteUrl(`${key}.webp`));
      }
    } else {
      for (const [key, url] of SHEET_TEXTURES) {
        this.load.spritesheet(key, url, {
          frameWidth: UNIT_TEX_W,
          frameHeight: UNIT_TEX_H,
        });
      }
      this.load.image("prop-pillar", propPillarUrl);
    }
    // 0x72 同包小件：旋转金币（4 帧）、墙面旗帜、地面小摆件（兜底与小金币沿用）
    this.load.spritesheet("fx-coin", fxCoinUrl, {
      frameWidth: 16,
      frameHeight: 16,
    });
    this.load.spritesheet("prop-banner", propBannerUrl, {
      frameWidth: 32,
      frameHeight: 32,
    });
    this.load.spritesheet("decor-items", decorItemsUrl, {
      frameWidth: 32,
      frameHeight: 32,
    });
  }

  create(): void {
    for (const [key] of UNIT_TEXTURES) {
      if (this.textures.exists(key)) {
        this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
    }
    const kinds: TileKind[] = [
      "floor",
      "wall",
      "pillar",
      "lava",
      "ice",
      "swamp",
      "grass",
      "rune",
      "tree",
      "water",
      "path",
      "bridge",
    ];
    for (const kind of kinds) {
      const variants = TILE_VARIANTS[kind] ?? 1;
      for (let v = 0; v < variants; v++) {
        drawTile(this, kind, v);
        const key = v === 0 ? `tile-${kind}` : `tile-${kind}-v${v}`;
        this.textures
          .get(key)
          .setFilter(
            this.art.isV2 && kind === "floor"
              ? Phaser.Textures.FilterMode.LINEAR
              : Phaser.Textures.FilterMode.NEAREST,
          );
      }
    }
    for (const def of CLASSES) drawHero(this, def);
    for (const def of ENEMIES) drawEnemy(this, def);
    drawFx(this);
    bakeSkillSignatureTextures(this);
    drawGroundDetails(this);
    drawWallBlock(this);
    if (!this.art.isV2) {
      drawWildsFallbackTiles(this);
      drawNatureFallbackProps(this);
    }
    // 像素风特效贴图统一最近邻过滤，避免缩放时糊边
    for (const key of [
      "prop-wall",
      "prop-banner",
      "decor-items",
      "fx-shard",
      "fx-bullet",
      "fx-bullet-arrow",
      "fx-bullet-knife",
      "fx-bullet-holy",
      "fx-coin",
      "fx-ring",
    ]) {
      if (this.textures.exists(key)) {
        this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
    }
    if (this.art.isV2) {
      // 预渲染 3D 立牌与材质贴图使用线性过滤，缩放镜头下边缘平滑
      for (const key of [
        ...V2_LINEAR_KEYS,
        ...EXTRA_LINEAR_KEYS,
        ...MORE_LINEAR_FILES_KEYS,
      ]) {
        if (this.textures.exists(key)) {
          this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
        }
      }
    }
    this.scene.start("Game");
  }
}
