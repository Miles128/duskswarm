/**
 * 职业技能专属视觉签名贴图：全部由 Phaser Graphics 程序化烘焙（白色/灰阶供染色，部分武器保留金属/岩石本色）。
 * 不依赖外部图片素材，legacy 与 v2 模式均可用。
 */
import Phaser from "phaser";
import type { SkillSigilKind } from "../core/skillVisuals";

function bake(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (g: Phaser.GameObjects.Graphics) => void,
): void {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g);
  g.generateTexture(key, w, h);
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
  g.destroy();
}

function ringTicks(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  count: number,
  tickLen: number,
  width: number,
): void {
  g.lineStyle(width, 0xffffff, 0.95);
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count;
    g.beginPath();
    g.moveTo(
      cx + Math.cos(a) * (radius - tickLen),
      cy + Math.sin(a) * (radius - tickLen),
    );
    g.lineTo(
      cx + Math.cos(a) * (radius + tickLen),
      cy + Math.sin(a) * (radius + tickLen),
    );
    g.strokePath();
  }
}

function drawSigil(g: Phaser.GameObjects.Graphics, kind: SkillSigilKind): void {
  const c = 128;
  g.clear();
  switch (kind) {
    case "fissure": {
      const cracks = [
        [0, 1.0],
        [0.85, 0.85],
        [1.8, 0.72],
        [2.7, 0.9],
        [3.6, 0.8],
        [4.6, 0.7],
        [5.5, 0.95],
      ];
      for (const [ang, len] of cracks) {
        g.lineStyle(11, 0xffffff, 0.35);
        let px = c;
        let py = c;
        for (let s = 1; s <= 6; s++) {
          const r = (s / 6) * 108 * (len ?? 1);
          const wobble = s === 6 ? 0 : (s % 2 === 0 ? 1 : -1) * 0.22;
          const nx = c + Math.cos(ang + wobble) * r;
          const ny = c + Math.sin(ang + wobble) * r;
          g.beginPath();
          g.moveTo(px, py);
          g.lineTo(nx, ny);
          g.strokePath();
          px = nx;
          py = ny;
        }
        g.lineStyle(4, 0xffffff, 1);
        g.strokeCircle(c, c, 34);
      }
      break;
    }
    case "slash": {
      for (const off of [-34, 30]) {
        g.lineStyle(18, 0xffffff, 0.28);
        g.beginPath();
        g.moveTo(42, 200 + off * 0.4);
        g.lineTo(214, 54 + off * 0.4);
        g.strokePath();
        g.lineStyle(7, 0xffffff, 1);
        g.beginPath();
        g.moveTo(48, 196 + off * 0.4);
        g.lineTo(210, 58 + off * 0.4);
        g.strokePath();
      }
      g.lineStyle(3, 0xffffff, 0.55);
      g.strokeCircle(c, c, 112);
      break;
    }
    case "rune": {
      g.lineStyle(5, 0xffffff, 0.95);
      g.strokeCircle(c, c, 112);
      g.lineStyle(3, 0xffffff, 0.8);
      g.strokeCircle(c, c, 88);
      g.strokeCircle(c, c, 52);
      for (const rot of [0, Math.PI / 3]) {
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = rot + (Math.PI * 2 * i) / 6;
          const x = c + Math.cos(a) * 86;
          const y = c + Math.sin(a) * 86;
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
        g.strokePath();
      }
      ringTicks(g, c, c, 101, 24, 6, 4);
      break;
    }
    case "snowflake": {
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * i) / 3;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        g.lineStyle(8, 0xffffff, 0.95);
        g.beginPath();
        g.moveTo(c, c);
        g.lineTo(c + dx * 114, c + dy * 114);
        g.strokePath();
        g.lineStyle(5, 0xffffff, 0.95);
        for (const r of [46, 74]) {
          for (const side of [-1, 1]) {
            const ba = a + side * (Math.PI / 4);
            g.beginPath();
            g.moveTo(c + dx * r, c + dy * r);
            g.lineTo(
              c + dx * r + Math.cos(ba) * 30,
              c + dy * r + Math.sin(ba) * 30,
            );
            g.strokePath();
          }
        }
      }
      g.lineStyle(4, 0xffffff, 0.7);
      g.strokeCircle(c, c, 118);
      break;
    }
    case "crosshair": {
      g.lineStyle(7, 0xffffff, 0.95);
      g.beginPath();
      for (let q = 0; q < 4; q++) {
        const start = (Math.PI / 2) * q + 0.22;
        const end = (Math.PI / 2) * (q + 1) - 0.22;
        g.arc(c, c, 92, start, end, false);
      }
      g.strokePath();
      g.lineStyle(4, 0xffffff, 0.85);
      g.strokeCircle(c, c, 42);
      g.lineStyle(8, 0xffffff, 1);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        g.beginPath();
        g.moveTo(c + dx * 68, c + dy * 68);
        g.lineTo(c + dx * 120, c + dy * 120);
        g.strokePath();
      }
      g.fillStyle(0xffffff, 1);
      g.fillCircle(c, c, 8);
      break;
    }
    case "venom": {
      g.lineStyle(5, 0xffffff, 0.85);
      g.strokeCircle(c, c, 110);
      for (let i = 0; i < 3; i++) {
        const a = (Math.PI * 2 * i) / 3 - Math.PI / 2;
        const x = c + Math.cos(a) * 54;
        const y = c + Math.sin(a) * 54;
        g.fillStyle(0xffffff, 0.95);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a + 0.7) * 62, y + Math.sin(a + 0.7) * 62);
        g.lineTo(x + Math.cos(a + 0.15) * 48, y + Math.sin(a + 0.15) * 48);
        g.closePath();
        g.fillPath();
      }
      g.lineStyle(4, 0xffffff, 0.9);
      g.strokeCircle(c, c, 24);
      break;
    }
    case "shadow-cross": {
      g.lineStyle(36, 0xffffff, 0.28);
      for (const a of [Math.PI / 4, -Math.PI / 4]) {
        g.beginPath();
        g.moveTo(c - Math.cos(a) * 102, c - Math.sin(a) * 102);
        g.lineTo(c + Math.cos(a) * 102, c + Math.sin(a) * 102);
        g.strokePath();
      }
      g.lineStyle(15, 0xffffff, 0.95);
      for (const a of [Math.PI / 4, -Math.PI / 4]) {
        g.beginPath();
        g.moveTo(c - Math.cos(a) * 104, c - Math.sin(a) * 104);
        g.lineTo(c + Math.cos(a) * 104, c + Math.sin(a) * 104);
        g.strokePath();
      }
      g.lineStyle(4, 0xffffff, 0.7);
      g.strokeCircle(c, c, 116);
      break;
    }
    case "holy-seal": {
      g.lineStyle(5, 0xffffff, 0.95);
      g.strokeCircle(c, c, 112);
      g.lineStyle(3, 0xffffff, 0.8);
      g.strokeCircle(c, c, 90);
      g.fillStyle(0xffffff, 0.95);
      g.fillRect(c - 11, c - 72, 22, 144);
      g.fillRect(c - 48, c - 34, 96, 22);
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8;
        g.lineStyle(5, 0xffffff, 0.8);
        g.beginPath();
        g.moveTo(c + Math.cos(a) * 94, c + Math.sin(a) * 94);
        g.lineTo(c + Math.cos(a) * 122, c + Math.sin(a) * 122);
        g.strokePath();
      }
      break;
    }
    case "dark-eye": {
      g.fillStyle(0xffffff, 0.35);
      g.fillCircle(c, c, 112);
      g.lineStyle(8, 0xffffff, 1);
      g.beginPath();
      g.moveTo(28, c);
      g.lineTo(c, 58);
      g.lineTo(228, c);
      g.lineTo(c, 198);
      g.closePath();
      g.strokePath();
      g.fillStyle(0xffffff, 1);
      g.fillCircle(c, c, 34);
      g.fillStyle(0x222222, 1);
      g.fillRect(c - 7, c - 32, 14, 64);
      ringTicks(g, c, c, 112, 12, 5, 4);
      break;
    }
    case "net": {
      g.lineStyle(4, 0xffffff, 0.9);
      for (let k = -4; k <= 4; k++) {
        const off = k * 24;
        const span = Math.sqrt(Math.max(0, 108 * 108 - off * off));
        g.beginPath();
        g.moveTo(c + off - span * 0.4, c + off + span * 0.4 - span * 0.8);
        g.lineTo(c + off + span * 0.6, c - off + span * 0.2);
        g.strokePath();
        g.beginPath();
        g.moveTo(c - span + off * 0.2, c + off * 0.6);
        g.lineTo(c + span + off * 0.2, c - off * 0.6);
        g.strokePath();
      }
      g.lineStyle(9, 0xffffff, 1);
      g.strokeCircle(c, c, 110);
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8;
        g.fillStyle(0xffffff, 1);
        g.fillCircle(c + Math.cos(a) * 112, c + Math.sin(a) * 112, 8);
      }
      break;
    }
    case "smoke": {
      const blobs = [
        [128, 128, 96, 0.28],
        [86, 112, 56, 0.34],
        [168, 106, 60, 0.32],
        [96, 166, 62, 0.3],
        [164, 164, 54, 0.32],
        [130, 88, 50, 0.3],
      ];
      for (const [x, y, r, a] of blobs) {
        g.fillStyle(0xffffff, a ?? 0.3);
        g.fillCircle(x ?? 128, y ?? 128, r ?? 40);
      }
      g.lineStyle(5, 0xffffff, 0.45);
      g.strokeCircle(c, c, 104);
      break;
    }
    case "shield": {
      g.fillStyle(0xffffff, 0.24);
      g.lineStyle(10, 0xffffff, 1);
      g.beginPath();
      g.moveTo(c, 32);
      g.lineTo(212, 66);
      g.lineTo(204, 158);
      g.lineTo(c, 226);
      g.lineTo(52, 158);
      g.lineTo(44, 66);
      g.closePath();
      g.fillPath();
      g.strokePath();
      g.lineStyle(6, 0xffffff, 0.95);
      g.beginPath();
      g.moveTo(c, 58);
      g.lineTo(c, 194);
      g.moveTo(78, 102);
      g.lineTo(178, 102);
      g.strokePath();
      break;
    }
    case "halo": {
      g.lineStyle(12, 0xffffff, 0.45);
      g.strokeCircle(c, c, 104);
      g.lineStyle(5, 0xffffff, 1);
      g.strokeCircle(c, c, 104);
      g.strokeCircle(c, c, 78);
      for (let i = 0; i < 12; i++) {
        const a = (Math.PI * 2 * i) / 12;
        const x = c + Math.cos(a) * 114;
        const y = c + Math.sin(a) * 114;
        g.fillStyle(0xffffff, 1);
        g.fillCircle(x, y, 5);
      }
      break;
    }
    case "star": {
      g.fillStyle(0xffffff, 0.9);
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * i) / 4;
        const len = i % 2 === 0 ? 116 : 74;
        g.beginPath();
        g.moveTo(c + Math.cos(a) * len, c + Math.sin(a) * len);
        g.lineTo(c + Math.cos(a + 0.28) * 28, c + Math.sin(a + 0.28) * 28);
        g.lineTo(c + Math.cos(a - 0.28) * 28, c + Math.sin(a - 0.28) * 28);
        g.closePath();
        g.fillPath();
      }
      g.lineStyle(3, 0xffffff, 0.75);
      g.strokeCircle(c, c, 64);
      break;
    }
  }
}

export function bakeSkillSignatureTextures(scene: Phaser.Scene): void {
  const sigils: readonly SkillSigilKind[] = [
    "fissure",
    "slash",
    "rune",
    "snowflake",
    "crosshair",
    "venom",
    "shadow-cross",
    "holy-seal",
    "dark-eye",
    "net",
    "smoke",
    "shield",
    "halo",
    "star",
  ];
  for (const sigil of sigils) {
    bake(scene, `fx-sig-${sigil}`, 256, 256, (g) => drawSigil(g, sigil));
  }

  // 月牙剑气（朝右，外弧与内弧构成的真正弯月刃）
  bake(scene, "fx-sig-bullet-crescent", 128, 96, (g) => {
    const pts: Phaser.Geom.Point[] = [];
    const outerR = 58;
    const innerR = 50;
    for (let i = 0; i <= 28; i++) {
      const a = -0.88 + (1.76 * i) / 28;
      pts.push(
        new Phaser.Geom.Point(
          26 + Math.cos(a) * outerR,
          48 + Math.sin(a) * outerR,
        ),
      );
    }
    for (let i = 0; i <= 28; i++) {
      const a = 0.78 - (1.56 * i) / 28;
      pts.push(
        new Phaser.Geom.Point(
          52 + Math.cos(a) * innerR,
          48 + Math.sin(a) * innerR,
        ),
      );
    }
    g.fillStyle(0xffffff, 0.3);
    const halo = pts.map((p) => new Phaser.Geom.Point(p.x - 2, p.y));
    g.fillPoints(halo, true);
    g.fillStyle(0xffffff, 0.96);
    g.fillPoints(pts, true);
  });

  // 极冰晶枪（长晶体矛，朝右）
  bake(scene, "fx-sig-bullet-ice-lance", 192, 56, (g) => {
    g.fillStyle(0xffffff, 0.3);
    g.beginPath();
    g.moveTo(4, 28);
    g.lineTo(50, 8);
    g.lineTo(188, 28);
    g.lineTo(50, 48);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xffffff, 0.85);
    g.beginPath();
    g.moveTo(28, 28);
    g.lineTo(64, 12);
    g.lineTo(190, 28);
    g.lineTo(64, 44);
    g.closePath();
    g.fillPath();
    g.fillStyle(0x9adfff, 0.9);
    g.beginPath();
    g.moveTo(28, 28);
    g.lineTo(64, 20);
    g.lineTo(182, 28);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(40, 20);
    g.lineTo(34, 4);
    g.lineTo(62, 18);
    g.closePath();
    g.fillPath();
    g.beginPath();
    g.moveTo(40, 36);
    g.lineTo(34, 52);
    g.lineTo(62, 38);
    g.closePath();
    g.fillPath();
  });

  bake(scene, "fx-sig-bullet-swift-arrow", 160, 40, (g) => {
    g.fillStyle(0xffffff, 0.24);
    g.beginPath();
    g.moveTo(4, 20);
    g.lineTo(42, 10);
    g.lineTo(156, 20);
    g.lineTo(42, 30);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xffffff, 0.85);
    g.fillRect(18, 18, 120, 4);
    g.beginPath();
    g.moveTo(118, 12);
    g.lineTo(158, 20);
    g.lineTo(118, 28);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xffffff, 0.95);
    g.beginPath();
    g.moveTo(10, 20);
    g.lineTo(38, 5);
    g.lineTo(46, 18);
    g.closePath();
    g.fillPath();
    g.beginPath();
    g.moveTo(10, 20);
    g.lineTo(38, 35);
    g.lineTo(46, 22);
    g.closePath();
    g.fillPath();
  });

  bake(scene, "fx-sig-bullet-gale-lance", 256, 80, (g) => {
    g.fillStyle(0xffffff, 0.2);
    g.beginPath();
    g.moveTo(2, 40);
    g.lineTo(76, 12);
    g.lineTo(168, 4);
    g.lineTo(254, 40);
    g.lineTo(168, 76);
    g.lineTo(76, 68);
    g.closePath();
    g.fillPath();
    for (const x of [44, 88]) {
      g.lineStyle(5, 0xffffff, 0.45);
      g.strokeEllipse(x, 40, 18, 62);
    }
    g.fillStyle(0xffffff, 0.82);
    g.fillRect(28, 34, 158, 12);
    g.fillStyle(0xffffff, 0.92);
    g.beginPath();
    g.moveTo(72, 38);
    g.lineTo(112, 14);
    g.lineTo(132, 20);
    g.lineTo(106, 38);
    g.closePath();
    g.fillPath();
    g.beginPath();
    g.moveTo(72, 42);
    g.lineTo(112, 66);
    g.lineTo(132, 60);
    g.lineTo(106, 42);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(150, 16);
    g.lineTo(196, 6);
    g.lineTo(255, 40);
    g.lineTo(196, 74);
    g.lineTo(150, 64);
    g.lineTo(168, 40);
    g.closePath();
    g.fillPath();
    g.lineStyle(4, 0xffffff, 0.7);
    g.beginPath();
    g.moveTo(12, 32);
    g.lineTo(176, 32);
    g.strokePath();
  });

  // 毒蛇牙（弯钩毒刺，朝右）
  bake(scene, "fx-sig-bullet-fang", 112, 64, (g) => {
    g.fillStyle(0xffffff, 0.3);
    g.fillEllipse(52, 34, 96, 44);
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(10, 22);
    g.lineTo(52, 16);
    g.lineTo(104, 42);
    g.lineTo(72, 36);
    g.lineTo(36, 46);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xd8ffd0, 0.9);
    g.beginPath();
    g.moveTo(16, 24);
    g.lineTo(52, 20);
    g.lineTo(94, 38);
    g.closePath();
    g.fillPath();
  });

  // 日食暗影法球（黑核 + 亮冕环，不启用 ADD 保留黑核）
  bake(scene, "fx-sig-bullet-shadow-orb", 128, 128, (g) => {
    g.fillStyle(0xffffff, 0.22);
    g.fillCircle(64, 64, 60);
    g.fillStyle(0xffffff, 0.75);
    g.fillCircle(64, 64, 48);
    g.fillStyle(0x141018, 1);
    g.fillCircle(64, 64, 40);
    g.lineStyle(4, 0xffffff, 1);
    g.strokeCircle(64, 64, 43);
  });

  bake(scene, "fx-sig-bullet-fireball", 96, 96, (g) => {
    g.fillStyle(0xffffff, 0.3);
    g.fillCircle(52, 48, 44);
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(56, 48, 32);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(62, 48, 20);
    g.beginPath();
    g.moveTo(2, 30);
    g.lineTo(40, 34);
    g.lineTo(40, 62);
    g.lineTo(2, 68);
    g.closePath();
    g.fillPath();
  });

  // 烟幕弹（圆球 + 短引信，灰阶供技能染色）
  bake(scene, "fx-sig-bullet-bomb", 96, 96, (g) => {
    g.fillStyle(0xffffff, 0.28);
    g.fillCircle(42, 52, 38);
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(42, 52, 30);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(34, 44, 9);
    g.lineStyle(7, 0xffffff, 0.95);
    g.beginPath();
    g.moveTo(58, 26);
    g.lineTo(68, 14);
    g.lineTo(78, 16);
    g.strokePath();
    g.fillStyle(0xffffff, 1);
    g.fillCircle(80, 14, 7);
  });

  bake(scene, "fx-sig-bullet-sun-spear", 160, 48, (g) => {
    g.fillStyle(0xffffff, 0.4);
    g.fillRect(10, 18, 136, 12);
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(156, 24);
    g.lineTo(116, 6);
    g.lineTo(124, 20);
    g.lineTo(8, 20);
    g.lineTo(8, 28);
    g.lineTo(124, 28);
    g.lineTo(116, 42);
    g.closePath();
    g.fillPath();
    g.fillRect(92, 10, 8, 28);
  });

  // 圣光战锤（保留金属金与木柄本色，clearTint 使用）
  bake(scene, "fx-sig-body-hammer", 128, 128, (g) => {
    g.fillStyle(0x6d4323, 1);
    g.fillRect(14, 58, 80, 12);
    g.fillStyle(0xa86b38, 1);
    g.fillRect(16, 60, 76, 4);
    g.fillStyle(0x9a6a12, 1);
    g.fillPoints(
      [
        { x: 74, y: 30 },
        { x: 110, y: 24 },
        { x: 122, y: 36 },
        { x: 122, y: 92 },
        { x: 110, y: 104 },
        { x: 74, y: 98 },
      ],
      true,
    );
    g.fillStyle(0xffd24d, 1);
    g.fillRect(80, 34, 34, 60);
    g.fillStyle(0xfff0a8, 1);
    g.fillRect(82, 36, 12, 56);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(98, 64, 9);
  });

  // 天降箭矢束（3 支并排箭杆朝右，保留木杆与银镞本色）
  bake(scene, "fx-sig-body-arrow", 128, 96, (g) => {
    for (const y of [28, 48, 68]) {
      g.fillStyle(0x8c5a2b, 1);
      g.fillRect(16, y - 3, 84, 6);
      g.fillStyle(0xe8f0f8, 1);
      g.beginPath();
      g.moveTo(122, y);
      g.lineTo(96, y - 11);
      g.lineTo(100, y);
      g.lineTo(96, y + 11);
      g.closePath();
      g.fillPath();
      g.fillStyle(0xd94f4f, 1);
      g.beginPath();
      g.moveTo(16, y - 10);
      g.lineTo(34, y - 3);
      g.lineTo(16, y + 10);
      g.closePath();
      g.fillPath();
    }
  });

  // 燃烧陨石（岩石本色 + 熔岩裂纹与火焰尾，斜向左下坠落）
  bake(scene, "fx-sig-body-meteor", 160, 160, (g) => {
    g.fillStyle(0xff6b1a, 0.35);
    g.beginPath();
    g.moveTo(152, 8);
    g.lineTo(110, 96);
    g.lineTo(68, 58);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xff8c24, 0.85);
    g.beginPath();
    g.moveTo(148, 14);
    g.lineTo(106, 86);
    g.lineTo(76, 58);
    g.closePath();
    g.fillPath();
    g.fillStyle(0x4b2f2a, 1);
    g.fillPoints(
      [
        { x: 34, y: 62 },
        { x: 58, y: 40 },
        { x: 92, y: 44 },
        { x: 112, y: 72 },
        { x: 104, y: 110 },
        { x: 72, y: 128 },
        { x: 38, y: 112 },
        { x: 24, y: 86 },
      ],
      true,
    );
    g.fillStyle(0x7c4936, 1);
    g.fillPoints(
      [
        { x: 40, y: 64 },
        { x: 64, y: 48 },
        { x: 92, y: 52 },
        { x: 86, y: 82 },
        { x: 52, y: 88 },
      ],
      true,
    );
    g.lineStyle(5, 0xffc247, 1);
    g.beginPath();
    g.moveTo(52, 56);
    g.lineTo(68, 82);
    g.lineTo(58, 106);
    g.moveTo(68, 82);
    g.lineTo(98, 92);
    g.strokePath();
  });

  // 巨剑（垂直剑尖朝下，金属银剑身 + 金护手）
  bake(scene, "fx-sig-body-greatsword", 80, 200, (g) => {
    g.fillStyle(0xb8c7d9, 1);
    g.beginPath();
    g.moveTo(40, 194);
    g.lineTo(22, 160);
    g.lineTo(26, 44);
    g.lineTo(54, 44);
    g.lineTo(58, 160);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xf2f7ff, 1);
    g.beginPath();
    g.moveTo(40, 188);
    g.lineTo(30, 156);
    g.lineTo(33, 48);
    g.lineTo(41, 48);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xe6b23a, 1);
    g.fillRect(8, 34, 64, 12);
    g.fillCircle(10, 40, 8);
    g.fillCircle(70, 40, 8);
    g.fillStyle(0x5c3b22, 1);
    g.fillRect(34, 8, 12, 28);
    g.fillStyle(0xffd166, 1);
    g.fillCircle(40, 8, 9);
  });

  // 捕兽巨网（完整网格圆网，染色为猎手翠绿）
  bake(scene, "fx-sig-body-net", 256, 256, (g) => {
    g.lineStyle(4, 0xffffff, 0.85);
    for (let i = -5; i <= 5; i++) {
      const p = 128 + i * 20;
      const half = Math.sqrt(Math.max(0, 112 * 112 - (p - 128) * (p - 128)));
      g.beginPath();
      g.moveTo(p, 128 - half);
      g.lineTo(p, 128 + half);
      g.moveTo(128 - half, p);
      g.lineTo(128 + half, p);
      g.strokePath();
    }
    g.lineStyle(12, 0xffffff, 1);
    g.strokeCircle(128, 128, 112);
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      g.fillStyle(0xffffff, 1);
      g.fillCircle(128 + Math.cos(a) * 114, 128 + Math.sin(a) * 114, 9);
    }
  });

  // 圣光柱（垂直光柱加横向星芒）
  bake(scene, "fx-sig-body-light-pillar", 128, 256, (g) => {
    g.fillStyle(0xffffff, 0.18);
    g.fillRect(8, 0, 112, 256);
    g.fillStyle(0xffffff, 0.42);
    g.fillRect(28, 0, 72, 256);
    g.fillStyle(0xffffff, 0.95);
    g.fillRect(50, 0, 28, 256);
    g.fillStyle(0xffffff, 0.9);
    g.beginPath();
    g.moveTo(64, 70);
    g.lineTo(124, 128);
    g.lineTo(64, 186);
    g.lineTo(4, 128);
    g.closePath();
    g.fillPath();
  });

  // 环绕飞刀与圣光十字
  bake(scene, "fx-sig-body-knife", 80, 80, (g) => {
    g.fillStyle(0xffffff, 0.3);
    g.fillCircle(40, 40, 36);
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(74, 36);
    g.lineTo(32, 24);
    g.lineTo(18, 32);
    g.lineTo(34, 42);
    g.closePath();
    g.fillPath();
    g.fillStyle(0x444444, 1);
    g.fillRect(8, 33, 16, 12);
  });

  // 冰晶尖刺与地缝岩刺（用于放射状法阵表现）
  bake(scene, "fx-sig-body-ice-spike", 64, 128, (g) => {
    g.fillStyle(0xffffff, 0.3);
    g.fillTriangle(32, 4, 8, 120, 56, 120);
    g.fillStyle(0xffffff, 0.9);
    g.beginPath();
    g.moveTo(32, 6);
    g.lineTo(12, 112);
    g.lineTo(52, 112);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xb8f2ff, 0.85);
    g.beginPath();
    g.moveTo(32, 12);
    g.lineTo(32, 110);
    g.lineTo(50, 110);
    g.closePath();
    g.fillPath();
  });

  bake(scene, "fx-sig-body-rock-spike", 80, 120, (g) => {
    g.fillStyle(0x5c4638, 1);
    g.beginPath();
    g.moveTo(40, 6);
    g.lineTo(66, 108);
    g.lineTo(14, 108);
    g.closePath();
    g.fillPath();
    g.fillStyle(0x9a7860, 1);
    g.beginPath();
    g.moveTo(40, 6);
    g.lineTo(40, 108);
    g.lineTo(14, 108);
    g.closePath();
    g.fillPath();
    g.lineStyle(4, 0xff9b40, 0.9);
    g.beginPath();
    g.moveTo(38, 34);
    g.lineTo(32, 70);
    g.lineTo(44, 96);
    g.strokePath();
  });

  bake(scene, "fx-sig-body-holy-cross", 96, 96, (g) => {
    g.fillStyle(0xffffff, 0.25);
    g.fillCircle(48, 48, 44);
    g.fillStyle(0xffffff, 1);
    g.fillRect(39, 10, 18, 76);
    g.fillRect(12, 30, 72, 18);
    g.lineStyle(4, 0xffffff, 0.85);
    g.strokeCircle(48, 48, 38);
  });

  // 职业技能化普攻刀光（白色剪影 + alpha，场景按职业色 setTint；均 256×256 加色混合）
  bake(scene, "fx-slash-heavy", 256, 256, (g) => {
    // 重剑宽弧：外圈柔光 + 中段实刃 + 内圈高速残影
    for (const [wd, alpha, off] of [
      [46, 0.18, 0],
      [22, 0.55, 0],
      [8, 1, 0],
      [4, 0.75, 18],
    ] as const) {
      g.lineStyle(wd, 0xffffff, alpha);
      g.beginPath();
      g.arc(128, 150 + off, 150, Math.PI * 1.08, Math.PI * 1.82, false);
      g.strokePath();
    }
    g.fillStyle(0xffffff, 1);
    g.fillTriangle(20, 160, 40, 128, 54, 176);
    g.fillTriangle(234, 78, 250, 46, 206, 52);
  });

  bake(scene, "fx-slash-dual", 256, 256, (g) => {
    g.lineStyle(20, 0xffffff, 0.25);
    g.beginPath();
    g.moveTo(32, 200);
    g.lineTo(224, 56);
    g.strokePath();
    g.lineStyle(7, 0xffffff, 1);
    g.beginPath();
    g.moveTo(34, 196);
    g.lineTo(222, 58);
    g.strokePath();
    g.lineStyle(20, 0xffffff, 0.25);
    g.beginPath();
    g.moveTo(58, 42);
    g.lineTo(198, 214);
    g.strokePath();
    g.lineStyle(7, 0xffffff, 1);
    g.beginPath();
    g.moveTo(62, 44);
    g.lineTo(196, 212);
    g.strokePath();
    g.fillStyle(0xffffff, 0.95);
    g.fillTriangle(208, 68, 234, 40, 244, 74);
  });

  bake(scene, "fx-slash-feather", 256, 256, (g) => {
    for (let i = 0; i < 3; i++) {
      const y = 150 + i * 16;
      g.lineStyle(12 - i * 3, 0xffffff, 0.22 - i * 0.04);
      g.beginPath();
      g.moveTo(28, y + 40);
      g.lineTo(226, y - 36);
      g.strokePath();
      g.lineStyle(3, 0xffffff, 0.95 - i * 0.18);
      g.beginPath();
      g.moveTo(28, y + 40);
      g.lineTo(226, y - 36);
      g.strokePath();
    }
    for (let i = 0; i < 7; i++) {
      const t = 0.16 + i * 0.11;
      const x = 28 + (226 - 28) * t;
      const y = 190 - 76 * t;
      g.lineStyle(2, 0xffffff, 0.9);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 16, y - 18);
      g.strokePath();
    }
  });

  bake(scene, "fx-slash-crescent", 256, 256, (g) => {
    g.lineStyle(38, 0xffffff, 0.18);
    g.beginPath();
    g.arc(124, 168, 142, Math.PI * 1.16, Math.PI * 1.8, false);
    g.strokePath();
    g.lineStyle(18, 0xffffff, 0.95);
    g.beginPath();
    g.arc(124, 168, 130, Math.PI * 1.16, Math.PI * 1.8, false);
    g.strokePath();
    g.fillStyle(0xffffff, 1);
    g.fillTriangle(24, 138, 38, 98, 62, 132);
    g.fillTriangle(238, 66, 248, 28, 206, 42);
  });

  bake(scene, "fx-slash-fist", 256, 256, (g) => {
    // 拳击气劲：中心实心冲击点 + 两圈同心环 + 短放射线
    g.fillStyle(0xffffff, 0.2);
    g.fillCircle(128, 128, 56);
    g.fillStyle(0xffffff, 0.55);
    g.fillCircle(128, 128, 26);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(128, 128, 12);
    for (const [r, w, a] of [
      [74, 10, 0.55],
      [102, 5, 0.75],
    ] as const) {
      g.lineStyle(w, 0xffffff, a);
      g.strokeCircle(128, 128, r);
    }
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI * 2 * i) / 10 + 0.2;
      const r0 = 60 + (i % 3) * 6;
      const r1 = 112 + (i % 2) * 10;
      g.lineStyle(3, 0xffffff, 0.8);
      g.beginPath();
      g.moveTo(128 + Math.cos(ang) * r0, 128 + Math.sin(ang) * r0);
      g.lineTo(128 + Math.cos(ang) * r1, 128 + Math.sin(ang) * r1);
      g.strokePath();
    }
  });

  bake(scene, "fx-slash-bolt", 256, 256, (g) => {
    const pts: [number, number][] = [
      [22, 204],
      [66, 170],
      [98, 184],
      [126, 128],
      [158, 144],
      [188, 86],
      [236, 54],
    ];
    for (const [w, a] of [
      [18, 0.22],
      [7, 0.75],
      [2.5, 1],
    ] as const) {
      g.lineStyle(w, 0xffffff, a);
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.strokePath();
    }
    for (const [x, y] of pts) {
      g.fillStyle(0xffffff, 0.75);
      g.fillCircle(x, y, 5);
    }
  });

  bake(scene, "fx-slash-arcane", 256, 256, (g) => {
    g.lineStyle(20, 0xffffff, 0.18);
    g.strokeCircle(128, 128, 92);
    g.lineStyle(6, 0xffffff, 0.95);
    g.strokeCircle(128, 128, 88);
    g.lineStyle(2, 0xffffff, 0.7);
    g.strokeCircle(128, 128, 64);
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i + 0.78;
      const x = 128 + Math.cos(a) * 76;
      const y = 128 + Math.sin(a) * 76;
      g.fillStyle(0xffffff, 0.95);
      g.beginPath();
      g.moveTo(x, y - 14);
      g.lineTo(x + 11, y);
      g.lineTo(x, y + 14);
      g.lineTo(x - 11, y);
      g.closePath();
      g.fillPath();
    }
    g.lineStyle(8, 0xffffff, 0.75);
    g.beginPath();
    g.arc(128, 128, 108, Math.PI * 1.1, Math.PI * 1.62, false);
    g.strokePath();
  });

  bake(scene, "fx-slash-halo", 256, 256, (g) => {
    for (const [w, a] of [
      [28, 0.2],
      [12, 0.55],
      [4, 1],
    ] as const) {
      g.lineStyle(w, 0xffffff, a);
      g.strokeCircle(128, 128, 96);
    }
    for (let i = 0; i < 12; i++) {
      const ang = (Math.PI * 2 * i) / 12 + 0.26;
      const r1 = i % 2 === 0 ? 122 : 112;
      g.lineStyle(i % 2 === 0 ? 4 : 2, 0xffffff, 0.85);
      g.beginPath();
      g.moveTo(128 + Math.cos(ang) * 102, 128 + Math.sin(ang) * 102);
      g.lineTo(128 + Math.cos(ang) * r1, 128 + Math.sin(ang) * r1);
      g.strokePath();
    }
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(128, 128, 14);
  });

  // 九职业普攻地面纹章（白色剪影，由场景按职业色染色；与刀光共同构成职业普攻签名）
  const seal = (
    key: string,
    draw: (g: Phaser.GameObjects.Graphics) => void,
  ): void => bake(scene, key, 256, 256, draw);
  seal("fx-class-seal-warrior", (g) => {
    g.lineStyle(4, 0xffffff, 0.85);
    g.strokeCircle(128, 128, 108);
    g.lineStyle(12, 0xffffff, 0.9);
    g.beginPath();
    g.moveTo(48, 196);
    g.lineTo(196, 54);
    g.moveTo(60, 190);
    g.lineTo(204, 78);
    g.strokePath();
    g.fillStyle(0xffffff, 0.8);
    g.fillTriangle(128, 24, 108, 60, 148, 60);
  });
  seal("fx-class-seal-paladin", (g) => {
    g.lineStyle(5, 0xffffff, 0.85);
    g.strokeCircle(128, 128, 104);
    g.fillStyle(0xffffff, 0.9);
    g.fillRect(116, 56, 24, 144);
    g.fillRect(60, 100, 136, 24);
    g.lineStyle(4, 0xffffff, 0.55);
    g.strokeCircle(128, 128, 72);
  });
  seal("fx-class-seal-rogue", (g) => {
    g.lineStyle(5, 0xffffff, 0.7);
    g.strokeCircle(128, 128, 104);
    for (const s of [-1, 1]) {
      g.lineStyle(9, 0xffffff, 0.9);
      g.beginPath();
      g.moveTo(128 - s * 62, 66);
      g.lineTo(128 + s * 62, 190);
      g.strokePath();
      g.fillStyle(0xffffff, 0.85);
      g.fillTriangle(128 + s * 62, 190, 128 + s * 38, 182, 128 + s * 58, 162);
    }
  });
  seal("fx-class-seal-hunter", (g) => {
    g.lineStyle(5, 0xffffff, 0.85);
    g.strokeCircle(128, 128, 104);
    for (let i = 0; i < 3; i++) {
      g.lineStyle(8, 0xffffff, 0.85 - i * 0.2);
      g.beginPath();
      g.arc(128, 160, 76 - i * 18, Math.PI * 1.12, Math.PI * 1.88, false);
      g.strokePath();
    }
    g.fillStyle(0xffffff, 0.9);
    g.fillTriangle(128, 36, 108, 88, 148, 88);
  });
  seal("fx-class-seal-demon-hunter", (g) => {
    g.lineStyle(4, 0xffffff, 0.7);
    g.strokeCircle(128, 128, 108);
    for (const s of [-1, 1]) {
      g.lineStyle(10, 0xffffff, s === 1 ? 0.9 : 0.75);
      g.beginPath();
      g.arc(
        128 + s * 18,
        128,
        82,
        s === 1 ? -1.1 : 2.0,
        s === 1 ? 1.1 : 4.2,
        s === 1,
      );
      g.strokePath();
    }
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(128, 128, 10);
  });
  seal("fx-class-seal-monk", (g) => {
    for (const [r, w, a] of [
      [108, 6, 0.85],
      [82, 9, 0.7],
      [54, 14, 0.55],
    ] as const) {
      g.lineStyle(w, 0xffffff, a);
      g.strokeCircle(128, 128, r);
    }
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 * i) / 8 + Math.PI / 8;
      g.lineStyle(4, 0xffffff, 0.7);
      g.beginPath();
      g.moveTo(128 + Math.cos(ang) * 86, 128 + Math.sin(ang) * 86);
      g.lineTo(128 + Math.cos(ang) * 118, 128 + Math.sin(ang) * 118);
      g.strokePath();
    }
  });
  seal("fx-class-seal-shaman", (g) => {
    g.lineStyle(5, 0xffffff, 0.8);
    g.strokeCircle(128, 128, 106);
    g.lineStyle(10, 0xffffff, 0.9);
    g.beginPath();
    g.moveTo(150, 42);
    g.lineTo(104, 112);
    g.lineTo(152, 118);
    g.lineTo(100, 214);
    g.strokePath();
    g.lineStyle(4, 0xffffff, 0.65);
    g.strokeCircle(128, 128, 68);
  });
  seal("fx-class-seal-mage", (g) => {
    g.lineStyle(4, 0xffffff, 0.85);
    g.strokeCircle(128, 128, 106);
    for (const rot of [0, Math.PI / 3]) {
      g.lineStyle(6, 0xffffff, rot === 0 ? 0.9 : 0.6);
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = rot + (Math.PI * 2 * i) / 6 - Math.PI / 2;
        const x = 128 + Math.cos(a) * 84;
        const y = 128 + Math.sin(a) * 84;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.strokePath();
    }
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(128, 128, 12);
  });
  seal("fx-class-seal-priest", (g) => {
    g.lineStyle(5, 0xffffff, 0.85);
    g.strokeCircle(128, 128, 104);
    for (let i = 0; i < 12; i++) {
      const ang = (Math.PI * 2 * i) / 12;
      const r0 = i % 2 === 0 ? 58 : 66;
      const r1 = i % 2 === 0 ? 118 : 102;
      g.lineStyle(i % 2 === 0 ? 6 : 3, 0xffffff, 0.75);
      g.beginPath();
      g.moveTo(128 + Math.cos(ang) * r0, 128 + Math.sin(ang) * r0);
      g.lineTo(128 + Math.cos(ang) * r1, 128 + Math.sin(ang) * r1);
      g.strokePath();
    }
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(128, 128, 16);
  });
}
