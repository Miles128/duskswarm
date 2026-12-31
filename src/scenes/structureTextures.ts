/**
 * 程序化低模坡屋顶贴图（场景层，纯 Canvas 2D 绘制，不依赖外部素材）。
 * 贴图为灰度明暗稿，运行时用主题色 setTint 染色，每种屋顶尺寸只烘焙一次。
 */
import Phaser from "phaser";
import { ISO_K } from "../core/iso";

export const ROOF_SIZES: readonly (readonly [number, number])[] = [
  [4, 4],
  [5, 4],
  [6, 4],
  [5, 5],
  [6, 5],
  [7, 5],
  [8, 5],
  [8, 6],
  [9, 6],
  [10, 7],
];

export interface RoofLayout {
  key: string;
  width: number;
  height: number;
  originX: number;
  originY: number;
}

type Pt = readonly [number, number];

interface RoofModel {
  polys: { pts: Pt[]; fill: string }[];
  lines: { pts: Pt[]; width: number; stroke: string }[];
  ridge: [Pt, Pt];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const ROOF_OVERHANG = 0.34;
const PAD = 6;
/** 屋顶抬升量（像素）：让檐口落在墙片顶部，露出下方石墙立面 */
const ROOF_LIFT = 42;

function proj(x: number, y: number, z: number): Pt {
  return [(x - y) * ISO_K, (x + y) * 0.5 * ISO_K - z - ROOF_LIFT];
}

function lerp(a: Pt, b: Pt, t: number): Pt {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function buildRoofModel(w: number, h: number): RoofModel {
  const ov = ROOF_OVERHANG;
  const rise = 18 + Math.min(w, h) * 2.1;
  const A = proj(-ov, -ov, 0);
  const B = proj(w + ov, -ov, 0);
  const C = proj(w + ov, h + ov, 0);
  const D = proj(-ov, h + ov, 0);
  const polys: { pts: Pt[]; fill: string }[] = [];
  const lines: { pts: Pt[]; width: number; stroke: string }[] = [];
  let ridge: [Pt, Pt];
  const addCourses = (eaveA: Pt, eaveB: Pt, ridgeA: Pt, ridgeB: Pt) => {
    // 5 道横向瓦垄：每道主缝 + 受光侧细高光，形成屋面瓦片节奏
    for (let k = 1; k <= 5; k++) {
      const t = k / 6;
      lines.push({
        pts: [lerp(eaveA, ridgeA, t), lerp(eaveB, ridgeB, t)],
        width: 1.1,
        stroke: "rgba(24,22,20,0.25)",
      });
      const th = Math.min(0.96, t + 0.035);
      lines.push({
        pts: [lerp(eaveA, ridgeA, th), lerp(eaveB, ridgeB, th)],
        width: 0.9,
        stroke: "rgba(252,250,244,0.16)",
      });
    }
    // 错缝瓦缝：每层 2 条短竖缝，随层左右错开
    for (let k = 0; k < 5; k++) {
      const t = (k + 0.5) / 6.1;
      const offs = [0.22 + (k % 2) * 0.09, 0.66 - (k % 3) * 0.05];
      for (const off of offs) {
        const p0 = lerp(lerp(eaveA, ridgeA, t), lerp(eaveB, ridgeB, t), off);
        const p1 = lerp(
          lerp(eaveA, ridgeA, t + 0.1),
          lerp(eaveB, ridgeB, t + 0.1),
          off + 0.012,
        );
        lines.push({
          pts: [p0, p1],
          width: 1,
          stroke: "rgba(24,22,20,0.17)",
        });
      }
    }
    // 檐口内侧落影：屋檐下方压一道柔和暗带
    const tShadow = 0.11;
    lines.push({
      pts: [lerp(eaveA, ridgeA, tShadow), lerp(eaveB, ridgeB, tShadow)],
      width: 3.4,
      stroke: "rgba(20,18,16,0.14)",
    });
  };

  if (w >= h) {
    const ry = h / 2;
    const R1 = proj(-ov + 0.12, ry, rise);
    const R2 = proj(w + ov - 0.12, ry, rise);
    ridge = [R1, R2];
    // 山墙
    polys.push({ pts: [A, D, R1], fill: "rgb(122,116,108)" });
    polys.push({ pts: [B, C, R2], fill: "rgb(98,93,87)" });
    // 南坡（背光）与北坡（受光）
    polys.push({ pts: [D, C, R2, R1], fill: "rgb(176,176,176)" });
    polys.push({ pts: [A, B, R2, R1], fill: "rgb(238,238,238)" });
    addCourses(A, B, R1, R2);
    addCourses(D, C, R1, R2);
    // 屋檐厚度
    lines.push({ pts: [A, B], width: 4, stroke: "rgba(30,26,22,0.5)" });
    lines.push({ pts: [B, C], width: 4.5, stroke: "rgba(22,20,18,0.55)" });
    lines.push({ pts: [C, D], width: 4.5, stroke: "rgba(22,20,18,0.55)" });
    lines.push({ pts: [D, A], width: 4, stroke: "rgba(30,26,22,0.5)" });
    // 烟囱
    const cxm = w * 0.66;
    const cym = ry + 0.75;
    const cb = proj(cxm, cym, rise * 0.42);
    const ct = proj(cxm, cym, rise + 13);
    const cw = 7;
    polys.push({
      pts: [
        [cb[0] - cw, cb[1] - 20],
        [cb[0] + cw, cb[1] - 20],
        [ct[0] + cw, ct[1] - 20],
        [ct[0] - cw, ct[1] - 20],
      ],
      fill: "rgb(146,141,134)",
    });
    polys.push({
      pts: [
        [ct[0] - cw, ct[1] - 20],
        [ct[0] + cw, ct[1] - 20],
        [ct[0] + cw, ct[1] - 10],
        [ct[0] - cw, ct[1] - 10],
      ],
      fill: "rgb(188,182,174)",
    });
  } else {
    const rx = w / 2;
    const R1 = proj(rx, -ov + 0.12, rise);
    const R2 = proj(rx, h + ov - 0.12, rise);
    ridge = [R1, R2];
    polys.push({ pts: [A, B, R1], fill: "rgb(112,107,100)" });
    polys.push({ pts: [D, C, R2], fill: "rgb(92,88,82)" });
    // 东坡背光、西坡受光
    polys.push({ pts: [R1, R2, C, B], fill: "rgb(164,164,164)" });
    polys.push({ pts: [A, D, R2, R1], fill: "rgb(228,228,228)" });
    addCourses(A, D, R1, R2);
    addCourses(B, C, R1, R2);
    lines.push({ pts: [A, B], width: 4, stroke: "rgba(30,26,22,0.5)" });
    lines.push({ pts: [B, C], width: 4.5, stroke: "rgba(22,20,18,0.55)" });
    lines.push({ pts: [C, D], width: 4.5, stroke: "rgba(22,20,18,0.55)" });
    lines.push({ pts: [D, A], width: 4, stroke: "rgba(30,26,22,0.5)" });
    const cym = h * 0.65;
    const cxm = rx + 0.8;
    const cb = proj(cxm, cym, rise * 0.42);
    const ct = proj(cxm, cym, rise + 13);
    polys.push({
      pts: [
        [cb[0] + 10, cb[1] - 24],
        [cb[0] + 10, cb[1] - 36],
        [ct[0] + 10, ct[1] - 36],
        [ct[0] + 10, ct[1] - 24],
      ],
      fill: "rgb(146,141,134)",
    });
    polys.push({
      pts: [
        [ct[0] + 4, ct[1] - 36],
        [ct[0] + 16, ct[1] - 36],
        [ct[0] + 16, ct[1] - 29],
        [ct[0] + 4, ct[1] - 29],
      ],
      fill: "rgb(188,182,174)",
    });
  }
  // 屋脊压顶
  lines.push({ pts: ridge, width: 3.2, stroke: "rgba(40,36,32,0.35)" });
  lines.push({
    pts: ridge,
    width: 1.6,
    stroke: "rgba(248,246,240,0.75)",
  });

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of polys) {
    for (const [x, y] of p.pts) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return { polys, lines, ridge, minX, minY, maxX, maxY };
}

const LAYOUT_CACHE = new Map<string, RoofLayout>();

export function roofLayout(w: number, h: number): RoofLayout {
  const key = `roof-${w}x${h}`;
  const hit = LAYOUT_CACHE.get(key);
  if (hit) return hit;
  const m = buildRoofModel(w, h);
  const width = Math.ceil(m.maxX - m.minX + PAD * 2);
  const height = Math.ceil(m.maxY - m.minY + PAD * 2);
  const originX = (-m.minX + PAD) / width;
  const originY = (-m.minY + PAD) / height;
  const layout = { key, width, height, originX, originY };
  LAYOUT_CACHE.set(key, layout);
  return layout;
}

/** 确保指定尺寸的屋顶纹理已烘焙（场景内缓存，重复调用无操作） */
export function ensureRoofTexture(
  scene: Phaser.Scene,
  w: number,
  h: number,
): RoofLayout {
  const layout = roofLayout(w, h);
  if (scene.textures.exists(layout.key)) return layout;
  const model = buildRoofModel(w, h);
  const canvasTex = scene.textures.createCanvas(
    layout.key,
    layout.width,
    layout.height,
  );
  if (!canvasTex) return layout;
  const ctx = canvasTex.getContext();
  ctx.clearRect(0, 0, layout.width, layout.height);
  const ox = -model.minX + PAD;
  const oy = -model.minY + PAD;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const p of model.polys) {
    ctx.beginPath();
    ctx.moveTo(p.pts[0]![0], p.pts[0]![1]);
    for (let i = 1; i < p.pts.length; i++)
      ctx.lineTo(p.pts[i]![0], p.pts[i]![1]);
    ctx.closePath();
    ctx.fillStyle = p.fill;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(22,20,18,0.35)";
    ctx.stroke();
  }
  for (const l of model.lines) {
    ctx.beginPath();
    ctx.moveTo(l.pts[0]![0], l.pts[0]![1]);
    ctx.lineTo(l.pts[1]![0], l.pts[1]![1]);
    ctx.lineWidth = l.width;
    ctx.strokeStyle = l.stroke;
    ctx.stroke();
  }
  ctx.restore();
  canvasTex.refresh();
  canvasTex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return layout;
}
