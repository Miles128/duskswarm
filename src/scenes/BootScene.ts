/**
 * 启动场景：加载外部开放许可素材 + 用 Graphics 程序化生成其余贴图。
 * - 敌人立牌（enemy-*.png）来自 Dungeon Crawl Stone Soup tiles（CC0，见 THIRD_PARTY_NOTICES.md）
 * - 英雄立牌（hero-*.png）与石柱道具（prop-pillar.png）来自 0x72 · DungeonTileset II（CC0）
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
import heroHunterUrl from "../assets/sprites/hero-hunter.png";
import heroMageUrl from "../assets/sprites/hero-mage.png";
import heroPaladinUrl from "../assets/sprites/hero-paladin.png";
import heroPriestUrl from "../assets/sprites/hero-priest.png";
import heroRogueUrl from "../assets/sprites/hero-rogue.png";
import heroWarriorUrl from "../assets/sprites/hero-warrior.png";
import propPillarUrl from "../assets/sprites/prop-pillar.png";

/** 石柱道具（64×120）脚底原点 */
export const PROP_PILLAR_ORIGIN_Y = 104 / 120;

const UNIT_TEXTURES: ReadonlyArray<readonly [string, string]> = [
  ["enemy-slime", enemySlimeUrl],
  ["enemy-runner", enemyRunnerUrl],
  ["enemy-brute", enemyBruteUrl],
  ["hero-warrior", heroWarriorUrl],
  ["hero-mage", heroMageUrl],
  ["hero-hunter", heroHunterUrl],
  ["hero-rogue", heroRogueUrl],
  ["hero-priest", heroPriestUrl],
  ["hero-paladin", heroPaladinUrl],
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

const TILE_PALETTE: Record<TileKind, TilePalette> = {
  floor: { base: 0x3b3d4b, edge: 0x242531 },
  wall: { base: 0x16171f, edge: 0x0a0b10 },
  pillar: { base: 0x5a5570, edge: 0x2b2839 },
  lava: { base: 0xc2461f, edge: 0x7d2610, accent: 0xffc25e },
  ice: { base: 0x6da6c6, edge: 0x3d6f8c, accent: 0xcdeeff },
  swamp: { base: 0x3c5a34, edge: 0x20341c, accent: 0x8bbf5a },
  grass: { base: 0x3d5e3b, edge: 0x223821, accent: 0x7aa35c },
  rune: { base: 0x4c452e, edge: 0x272314, accent: 0xf4ce62 },
};

const DIAMOND: Array<{ x: number; y: number }> = [
  { x: 40, y: 0 },
  { x: 80, y: 20 },
  { x: 40, y: 40 },
  { x: 0, y: 20 },
];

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

function drawTile(scene: Phaser.Scene, kind: TileKind): void {
  const p = TILE_PALETTE[kind];
  bake(scene, `tile-${kind}`, TILE_TEX_W, TILE_TEX_H, (g) => {
    g.fillStyle(p.base, 1);
    g.fillPoints(DIAMOND, true);
    g.lineStyle(1.5, p.edge, 0.9);
    g.strokePoints(DIAMOND, true);

    switch (kind) {
      case "floor": {
        // 内部斜向纹理，避免大片纯色
        g.lineStyle(1, p.edge, 0.45);
        g.lineBetween(26, 13, 54, 27);
        g.lineStyle(1, p.edge, 0.3);
        g.lineBetween(40, 8, 70, 23);
        break;
      }
      case "lava": {
        g.fillStyle(p.accent ?? 0xffc25e, 0.85);
        g.fillCircle(30, 21, 3.5);
        g.fillCircle(48, 25, 2.5);
        g.fillStyle(0xfff0b0, 0.7);
        g.fillCircle(42, 17, 1.8);
        break;
      }
      case "ice": {
        g.lineStyle(2, p.accent ?? 0xcdeeff, 0.75);
        g.lineBetween(28, 22, 42, 17);
        g.lineBetween(42, 17, 52, 26);
        g.lineBetween(36, 26, 48, 31);
        break;
      }
      case "swamp": {
        g.fillStyle(p.edge, 0.6);
        g.fillEllipse(34, 24, 16, 6);
        g.fillEllipse(50, 19, 10, 4);
        g.fillStyle(p.accent ?? 0x8bbf5a, 0.8);
        g.fillCircle(28, 21, 2);
        g.fillCircle(47, 25, 1.6);
        break;
      }
      case "grass": {
        g.lineStyle(2, p.accent ?? 0x7aa35c, 0.8);
        g.lineBetween(30, 25, 28, 19);
        g.lineBetween(34, 25, 35, 17);
        g.lineBetween(38, 25, 41, 20);
        g.lineBetween(48, 24, 50, 19);
        break;
      }
      case "rune": {
        g.lineStyle(2, p.accent ?? 0xf4ce62, 0.9);
        g.strokePoints(
          [
            { x: 40, y: 7 },
            { x: 66, y: 20 },
            { x: 40, y: 33 },
            { x: 14, y: 20 },
          ],
          true,
        );
        g.fillStyle(p.accent ?? 0xf4ce62, 0.95);
        g.fillCircle(40, 20, 3);
        break;
      }
      case "pillar": {
        g.lineStyle(2, p.edge, 0.9);
        g.strokePoints(
          [
            { x: 40, y: 6 },
            { x: 68, y: 20 },
            { x: 40, y: 34 },
            { x: 12, y: 20 },
          ],
          true,
        );
        break;
      }
      case "wall": {
        g.lineStyle(1, 0x2b2d3a, 0.8);
        g.lineBetween(20, 16, 60, 24);
        g.lineBetween(40, 6, 40, 34);
        break;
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

  bake(scene, "fx-shard", 18, 10, (g) => {
    g.fillStyle(0xffffff, 1);
    g.fillPoints(
      [
        { x: 9, y: 0 },
        { x: 18, y: 5 },
        { x: 9, y: 10 },
        { x: 0, y: 5 },
      ],
      true,
    );
    g.fillStyle(0xffffff, 0.45);
    g.fillPoints(
      [
        { x: 9, y: 2 },
        { x: 12, y: 5 },
        { x: 9, y: 8 },
        { x: 6, y: 5 },
      ],
      true,
    );
  });

  bake(scene, "fx-bullet", 24, 24, (g) => {
    g.fillStyle(0xffffff, 0.22);
    g.fillCircle(12, 12, 11);
    g.fillStyle(0xffffff, 0.55);
    g.fillCircle(12, 12, 7.5);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(12, 12, 4.5);
  });

  bake(scene, "fx-coin", 18, 18, (g) => {
    g.fillStyle(0x7a5512, 0.9);
    g.fillPoints(
      [
        { x: 9, y: 1 },
        { x: 17, y: 9 },
        { x: 9, y: 17 },
        { x: 1, y: 9 },
      ],
      true,
    );
    g.fillStyle(0xf6cf5c, 1);
    g.fillPoints(
      [
        { x: 9, y: 3.5 },
        { x: 14.5, y: 9 },
        { x: 9, y: 14.5 },
        { x: 3.5, y: 9 },
      ],
      true,
    );
    g.fillStyle(0xfff3c2, 0.9);
    g.fillCircle(7.5, 7.5, 1.6);
  });

  bake(scene, "fx-ring", 128, 128, (g) => {
    g.lineStyle(9, 0xffffff, 1);
    g.strokeCircle(64, 64, 54);
    g.lineStyle(3, 0xffffff, 0.5);
    g.strokeCircle(64, 64, 46);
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
}

export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  preload(): void {
    for (const [key, url] of UNIT_TEXTURES) this.load.image(key, url);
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
    ];
    for (const kind of kinds) drawTile(this, kind);
    for (const def of CLASSES) drawHero(this, def);
    for (const def of ENEMIES) drawEnemy(this, def);
    drawFx(this);
    this.scene.start("Game");
  }
}
