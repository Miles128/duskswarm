/**
 * 可学习技能的单轮施放纯几何/伤害评估器（不依赖 Phaser / DOM）。
 * - 与 GameScene 的场景结算规则逐项对齐：真实弹体碰撞半径、弹体寿命结束不爆炸、
 *   爆炸溅射与弹射、穿透去重、光束并集去重、坠落打击落点与 splashMul、DoT 独立实例槽叠加（含同来源）、
 *   环绕武器环带刀体命中、留场区域跳伤、暗言术·痛溅射上限、打击溅射等。
 * - 供 mastery.ts 的觉醒 damageMul / dotMul 归一与 estimate* 模型直接复用，避免模型与实战两套公式。
 */
import { BALANCE } from "./balance";
import type { SkillKind } from "./classes";
import {
  computeBloodEdgeBuff,
  computeSliceBuff,
  splashDamageRatio,
  MAX_DOT_SOURCES,
  zoneFirstTickDelay,
} from "./combat";
import { BOUNCE_RANGE, BOUNCE_DAMAGE_MUL, BOUNCE_LIFE } from "./mechanics";
import {
  beamFanHit,
  crossFanHit,
  callStrikeOffset,
  callStrikeDelay,
  orbitSweepHitsPoint,
  callStrikeSplashRule,
  pointInCone,
  rotateAngleToward,
  projectileFanAngle,
  SKILL_ACQUIRE_RANGE_BONUS,
} from "./skillPatterns";
import { Rng } from "./rng";

/** 觉醒环射弹参数（与 mastery.ts 重导出同源，供场景与模型共用） */
export const AWAKEN_NOVA_RING_BULLET_DAMAGE_MUL =
  BALANCE.skillModel.awakenNovaRingBulletDamageMul;
export const AWAKEN_NOVA_RING_BULLET_SPEED =
  BALANCE.skillModel.awakenNovaRingBulletSpeed;
export const AWAKEN_NOVA_RING_BULLET_LIFE =
  BALANCE.skillModel.awakenNovaRingBulletLife;

/** 模型仿真步长与时长（单轮完整生命周期；不读取技能 cooldown，保证冷却翻倍模型精确减半） */
const SIM_DT = 1 / 60;
const SIM_DURATION = BALANCE.skillModel.simDuration;
const MAX_ZONES_MODEL = BALANCE.skillModel.maxZonesModel;
const ORBIT_BLADE_HIT_RADIUS = BALANCE.skillModel.orbitBladeHitRadius;
const ORBIT_TICK_SUBSTEPS = BALANCE.skillModel.orbitTickSubsteps;
const ORBIT_PROBE_HALF_WIDTH = BALANCE.skillModel.orbitProbeHalfWidth;
const REF_TARGET_RADIUS = BALANCE.skillModel.refTargetRadius;
const REF_TARGET_HP = BALANCE.skillModel.refTargetHp;
const SLICE_MODEL_AUTO_DPS = BALANCE.skillModel.sliceModelAutoDps;
const BOOMERANG_TURN_RATE = BALANCE.combat.boomerangTurnRate;
const BOOMERANG_RETURN_LIFE = BALANCE.combat.boomerangReturnLife;
const BOOMERANG_CATCH_RADIUS = BALANCE.combat.boomerangCatchRadius;
const BOOMERANG_TRAVEL_MUL = BALANCE.combat.boomerangTravelMul;

/** 结构式输入：全部字段可选，兼容完整技能表与测试中的局部参数对象 */
export interface SkillModelDef {
  id?: string;
  classId?: string;
  kind?: SkillKind;
  role?: "burst" | "aoe";
  damage?: number;
  range?: number;
  halfAngle?: number;
  aoeRadius?: number;
  projSpeed?: number;
  projRadius?: number;
  dotDps?: number;
  dotDur?: number;
  count?: number;
  spread?: number;
  distance?: number;
  duration?: number;
  orbitSpeed?: number;
  tickInterval?: number;
  bounces?: number;
  splashDamageMul?: number;
  bounceDamageMul?: number;
  pierce?: number;
  beamWidth?: number;
  cross?: boolean;
  scatterRadius?: number;
  fallDelay?: number;
  comboConsume?: boolean;
  comboDmgPerPoint?: number;
  groundDuration?: number;
  groundRadiusMul?: number;
  groundDamageMul?: number;
  groundFollowPlayer?: boolean;
  zoneOnly?: boolean;
  splitGenerations?: number;
  splitRange?: number;
  followUpHits?: number;
  followUpRange?: number;
  followUpDamageMul?: number;
  moveBleedMul?: number;
  moveBleedDur?: number;
  atkSpeedPerPoint?: number;
  atkSpeedCap?: number;
  basicDmgPerPoint?: number;
  basicDmgCap?: number;
  basicDmgBonus?: number;
  basicHealPct?: number;
  healDamagePct?: number;
  durationPerCombo?: number;
  castHealPctPerCombo?: number;
  dotSplashRadius?: number;
  dotSplashMax?: number;
  dotSplashScale?: number;
  backSwing?: boolean;
  boomerang?: boolean;
}

/** 各 learnable*Spec 返回形状的公共结构视图（多出的专属字段不读取） */
export interface SkillModelShape {
  count?: number;
  spreadRad?: number;
  aoeRadius?: number;
  bounces?: number;
  pierce?: number;
  damageMul?: number;
  dotMul?: number;
  radiusMul?: number;
  rangeMul?: number;
  halfAngleMul?: number;
  distanceAdd?: number;
  secondWaveMul?: number;
  secondWaveRadiusMul?: number;
  lengthMul?: number;
  widthMul?: number;
  durationMul?: number;
  ringBullets?: number;
  zoneDuration?: number;
  zoneRadiusMul?: number;
  zoneDamageMul?: number;
  dotSplashRadiusMul?: number;
  dotSplashMaxAdd?: number;
  scatterMul?: number;
}

export interface CastParts {
  /** 孤立单目标每轮直伤（未乘 damageMul，已乘连击倍率；含余波、留场、移动流血） */
  singleDirect: number;
  /** 孤立单目标每轮 DoT（未乘 spec.dotMul，已乘对应形态自身的 dot 规则） */
  singleDot: number;
  /** 参考怪群每轮合计直伤（未乘 damageMul） */
  groupDirect: number;
  /** 参考怪群每轮合计 DoT（未乘 spec.dotMul） */
  groupDot: number;
  /** 参考怪群单轮被技能效果命中的去重目标数 */
  targets: number;
}

/** 场景里会把 spec.dotMul 乘到 DoT 上的形态（cone / dash / strike / orbit 场景不乘 spec.dotMul） */
export function kindUsesSpecDotMul(kind: SkillKind): boolean {
  return (
    kind === "projectile" ||
    kind === "nova" ||
    kind === "beam" ||
    kind === "call"
  );
}

/** 场景里对直伤与对应 DoT 乘连击伤害倍率的形态 */
function kindUsesComboMul(kind: SkillKind): boolean {
  return (
    kind === "projectile" ||
    kind === "cone" ||
    kind === "strike" ||
    kind === "nova"
  );
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export { segmentCircleFirstHit } from "./collision";
import { segmentCircleFirstHit } from "./collision";

interface LayoutTarget {
  x: number;
  y: number;
  radius: number;
}

/** 孤立单目标参考位置（与场景索敌范围对齐；orbit 取当前形状环半径，模拟玩家站位随环调整） */
export function referenceSingleTarget(
  def: SkillModelDef,
  kind: SkillKind,
  shape: SkillModelShape,
  area = 1,
): LayoutTarget {
  switch (kind) {
    case "nova": {
      const r = (def.aoeRadius ?? 1) * area * (shape.radiusMul ?? 1);
      return { x: Math.min(1.5, r * 0.5), y: 0, radius: REF_TARGET_RADIUS };
    }
    case "orbit": {
      const r = (def.aoeRadius ?? 1) * area * (shape.radiusMul ?? 1);
      return { x: r, y: 0, radius: REF_TARGET_RADIUS };
    }
    case "cone":
    case "strike": {
      const d = Math.min((def.range ?? 3) * area * 0.65, 5);
      return { x: Math.max(0.8, d), y: 0, radius: REF_TARGET_RADIUS };
    }
    case "dash":
      return {
        x: Math.min(def.range ?? 6, 6),
        y: 0,
        radius: REF_TARGET_RADIUS,
      };
    case "projectile": {
      const maxD = Math.max(1.5, (def.range ?? 8) * area * 0.92);
      return { x: Math.min(4.8, maxD), y: 0, radius: REF_TARGET_RADIUS };
    }
    default:
      return {
        x: Math.min((def.range ?? 8) * area * 0.7, 8),
        y: 0,
        radius: REF_TARGET_RADIUS,
      };
  }
}

/** 参考怪群：8 个确定性均匀分布目标围绕交战焦点，模拟多目标片伤场景（无随机漂移） */
export function referenceGroupTargets(
  def: SkillModelDef,
  kind: SkillKind,
  area = 1,
): LayoutTarget[] {
  let fx = Math.min((def.range ?? 8) * area * 0.8, 7.5);
  let spreadR = 2.6;
  switch (kind) {
    case "nova":
    case "orbit":
      fx = 0;
      spreadR = 5.2;
      break;
    case "cone":
      fx = Math.min((def.range ?? 4) * area * 0.7, 6);
      spreadR = 2.3;
      break;
    case "strike":
      fx = Math.min((def.range ?? 3) * area * 0.7, 3);
      spreadR = 2.2;
      break;
    default:
      break;
  }
  const n = 8;
  const out: LayoutTarget[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const r = spreadR * Math.sqrt((i + 0.5) / n);
    const a = i * golden + 0.4;
    out.push({
      x: fx + Math.cos(a) * r,
      y: Math.sin(a) * r,
      radius: REF_TARGET_RADIUS,
    });
  }
  return out;
}

function nearestIdx(
  list: readonly LayoutTarget[],
  x: number,
  y: number,
  maxDist: number,
): number {
  let best = -1;
  let bestD = maxDist * maxDist;
  for (let i = 0; i < list.length; i++) {
    const dx = list[i]!.x - x;
    const dy = list[i]!.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD) {
      bestD = d2;
      best = i;
    }
  }
  return best;
}

/** 与 skills.ts pickBurstTarget 同规则（同 HP 时取更近者） */
function burstIdx(
  list: readonly LayoutTarget[],
  x: number,
  y: number,
  maxDist: number,
): number {
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < list.length; i++) {
    const d = Math.hypot(list[i]!.x - x, list[i]!.y - y);
    if (d > maxDist) continue;
    const score = REF_TARGET_HP * 1000 - d;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

interface SimBullet {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  life: number;
  radius: number;
  aoeRadius: number;
  damage: number;
  dotDps: number;
  dotDur: number;
  splashMul: number;
  bounceMul: number;
  bouncesLeft: number;
  pierceLeft: number;
  hitIds: number[];
  lastHitIdx: number;
  splitLeft?: number;
  splitRange?: number;
  boomerang?: boolean;
  boomPhase?: number;
  boomTravel?: number;
  boomMaxTravel?: number;
}

interface SimZone {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  timeLeft: number;
  tickInterval: number;
  tickTimer: number;
  damage: number;
}

interface SimStrike {
  x: number;
  y: number;
  radius: number;
  damage: number;
  dotDps: number;
  dotDur: number;
  splashMul: number;
  primaryIdx: number;
  fallDelay: number;
  t: number;
  impacted: boolean;
}

const CALL_RAND: readonly (readonly [number, number])[] = (() => {
  const rng = new Rng(20261227);
  const arr: [number, number][] = [];
  for (let i = 0; i < 12; i++) arr.push([rng.next(), rng.next()]);
  return arr;
})();

interface SimResult {
  direct: number;
  dot: number;
  targets: number;
}

function simulateOneCast(
  def: SkillModelDef,
  kind: SkillKind,
  shape: SkillModelShape,
  layout: readonly LayoutTarget[],
  area: number,
  comboPoints: number,
  randSampleOffset: number,
  critMultiplier = 1,
): SimResult {
  const px = 0;
  const py = 0;
  const directOf = new Float64Array(layout.length);
  const dotOf = new Float64Array(layout.length);
  const touched = new Uint8Array(layout.length);
  const dotTimer = new Float64Array(layout.length * MAX_DOT_SOURCES);
  const dotRate = new Float64Array(layout.length * MAX_DOT_SOURCES);

  const addDot = (idx: number, dps: number, dur: number): void => {
    if (dps <= 0 || dur <= 0) return;
    const base = idx * MAX_DOT_SOURCES;
    let slotIdx = -1;
    let minTimerIdx = base;
    for (let k = 0; k < MAX_DOT_SOURCES; k++) {
      const t = dotTimer[base + k]!;
      if (t <= 0) {
        slotIdx = k;
        break;
      }
      if (t < dotTimer[minTimerIdx]!) minTimerIdx = base + k;
    }
    const dst = slotIdx >= 0 ? base + slotIdx : minTimerIdx;
    dotRate[dst] = dps;
    dotTimer[dst] = dur;
    touched[idx] = 1;
  };
  const addDirect = (idx: number, amount: number): void => {
    directOf[idx] += amount * critMultiplier;
    touched[idx] = 1;
  };
  const damageBulletToEnemy = (
    b: SimBullet,
    idx: number,
    x: number,
    y: number,
  ): void => {
    if (b.aoeRadius > 0) {
      for (let i = 0; i < layout.length; i++) {
        if (
          Math.hypot(layout[i]!.x - x, layout[i]!.y - y) >
          b.aoeRadius + layout[i]!.radius
        )
          continue;
        const ratio = splashDamageRatio(i === idx, b.splashMul);
        addDirect(i, b.damage * ratio);
        addDot(i, b.dotDps, b.dotDur);
      }
    } else {
      addDirect(idx, b.damage);
      addDot(idx, b.dotDps, b.dotDur);
    }
  };

  const bullets: SimBullet[] = [];
  const bleedTimer = new Float64Array(layout.length);
  const bleedPerUnit = new Float64Array(layout.length);
  const zones: SimZone[] = [];
  const strikes: SimStrike[] = [];

  const spawnZone = (
    x: number,
    y: number,
    radius: number,
    duration: number,
    tickInterval: number,
    damage: number,
  ): void => {
    let slot = zones.find((z) => !z.active);
    if (!slot) {
      if (zones.length < MAX_ZONES_MODEL) {
        slot = {
          active: false,
          x: 0,
          y: 0,
          radius: 1,
          timeLeft: 0,
          tickInterval: 0.5,
          tickTimer: 0,
          damage: 0,
        };
        zones.push(slot);
      } else {
        slot = zones[0]!;
        for (const z of zones) if (z.timeLeft < slot.timeLeft) slot = z;
      }
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.timeLeft = duration;
    slot.tickInterval = tickInterval;
    slot.tickTimer = zoneFirstTickDelay(tickInterval);
    slot.damage = damage;
  };

  const spawnBullet = (
    x: number,
    y: number,
    angle: number,
    speed: number,
    damage: number,
    radius: number,
    aoeRadius: number,
    life: number,
    dotDps: number,
    dotDur: number,
    bounces: number,
    splashMul: number,
    bounceMul: number,
    pierce: number,
    lastHitIdx: number,
    boomerang = false,
    boomMaxTravel = 0,
  ): void => {
    bullets.push({
      active: true,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      speed,
      life,
      radius: Math.max(0.14, radius),
      aoeRadius,
      damage,
      dotDps,
      dotDur,
      splashMul,
      bounceMul,
      bouncesLeft: Math.max(0, Math.floor(bounces)),
      pierceLeft: boomerang ? 999 : Math.max(0, Math.floor(pierce)),
      hitIds: [],
      lastHitIdx,
      splitLeft: 0,
      splitRange: 0,
      boomerang,
      boomPhase: 0,
      boomTravel: 0,
      boomMaxTravel,
    });
  };

  const damageBase = def.damage ?? 0;
  const dotDur = def.dotDur ?? 0;
  const comboMul =
    kindUsesComboMul(kind) && def.comboConsume
      ? 1 +
        comboPoints *
          (kind === "strike"
            ? (def.comboDmgPerPoint ?? 0.3)
            : (def.comboDmgPerPoint ?? 0.35))
      : 1;

  let channel: {
    duration: number;
    elapsed: number;
    ticksFired: number;
    tickInterval: number;
    range: number;
    damage: number;
  } | null = null;

  let orbit: {
    elapsed: number;
    lastTickElapsed: number;
    duration: number;
    radius: number;
    count: number;
    angularSpeed: number;
    phaseOffset: number;
    tickInterval: number;
    tickTimer: number;
    damage: number;
  } | null = null;

  switch (kind) {
    case "projectile": {
      const range = def.range ?? 8;
      const speed = Math.max(0.5, def.projSpeed ?? 10);
      const boomerang = def.boomerang === true;
      const maxD = range * area + SKILL_ACQUIRE_RANGE_BONUS;
      const targetIdx = boomerang
        ? nearestIdx(layout, px, py, maxD)
        : def.role === "burst"
          ? burstIdx(layout, px, py, maxD)
          : nearestIdx(layout, px, py, maxD);
      if (!boomerang && targetIdx < 0) break;
      const count = Math.max(1, Math.floor(shape.count ?? def.count ?? 1));
      const spreadRad =
        count === 1 ? 0 : (shape.spreadRad ?? degToRad(def.spread ?? 0));
      const aoeRadius = (shape.aoeRadius ?? def.aoeRadius ?? 0) * area;
      const boomMaxTravel = Math.max(1, range) * area * BOOMERANG_TRAVEL_MUL;
      const bulletLife = boomerang
        ? Math.max(0.5, Math.min(2.5, boomMaxTravel / speed))
        : Math.max(
            0.3,
            Math.min(2.2, (Math.max(1, range) * area * 1.25) / speed),
          );
      const target = targetIdx >= 0 ? layout[targetIdx]! : null;
      const baseAngle = boomerang
        ? Math.PI
        : Math.atan2(target!.y - py, target!.x - px);
      for (let i = 0; i < count; i++) {
        const ang = projectileFanAngle(baseAngle, spreadRad, count, i);
        spawnBullet(
          px + Math.cos(ang) * 0.45,
          py + Math.sin(ang) * 0.45,
          ang,
          speed,
          damageBase * comboMul,
          (def.projRadius ?? 0.2) * (shape.radiusMul ?? 1),
          aoeRadius,
          bulletLife,
          (def.dotDps ?? 0) * comboMul, // dotMul 在汇总时统一乘，弹体 dotDps 存未乘 spec.dotMul 的基础值
          dotDur,
          shape.bounces ?? def.bounces ?? 0,
          def.splashDamageMul ?? 1,
          def.bounceDamageMul ?? BOUNCE_DAMAGE_MUL,
          shape.pierce ?? def.pierce ?? 0,
          -1,
          boomerang,
          boomMaxTravel,
        );
        const last = bullets[bullets.length - 1]!;
        last.splitLeft = def.splitGenerations ?? 0;
        last.splitRange = def.splitRange ?? 0;
      }
      break;
    }
    case "nova": {
      const radius = (def.aoeRadius ?? 0) * area * (shape.radiusMul ?? 1);
      const comboDamageBase = damageBase * comboMul;
      const dot = (def.dotDps ?? 0) * comboMul;
      // 跟随光环/zoneOnly 只走持续留场区域，不造成瞬发直伤；
      // 模型里玩家固定在原点，跟随光环与原点留场区域等价。
      const followAura = def.groundFollowPlayer === true;
      const zoneOnly = followAura || def.zoneOnly === true;
      if (!zoneOnly) {
        for (let i = 0; i < layout.length; i++) {
          if (
            Math.hypot(layout[i]!.x - px, layout[i]!.y - py) >
            radius + layout[i]!.radius
          )
            continue;
          addDirect(i, comboDamageBase);
          addDot(i, dot, dotDur);
        }
      }
      const ring = zoneOnly ? 0 : (shape.ringBullets ?? 0);
      for (let i = 0; i < ring; i++) {
        const ang = (Math.PI * 2 * i) / ring;
        spawnBullet(
          px + Math.cos(ang) * 0.45,
          py + Math.sin(ang) * 0.45,
          ang,
          AWAKEN_NOVA_RING_BULLET_SPEED,
          comboDamageBase * AWAKEN_NOVA_RING_BULLET_DAMAGE_MUL,
          0.22,
          0,
          AWAKEN_NOVA_RING_BULLET_LIFE,
          0,
          0,
          0,
          1,
          BOUNCE_DAMAGE_MUL,
          0,
          -1,
        );
      }
      const groundDur = def.groundDuration ?? 0;
      if (groundDur > 0 && (def.groundDamageMul ?? 0) > 0) {
        spawnZone(
          px,
          py,
          radius * (def.groundRadiusMul ?? 1),
          groundDur + (shape.zoneDuration ?? 0),
          0.5,
          comboDamageBase * (def.groundDamageMul ?? 0),
        );
      } else if ((shape.zoneDuration ?? 0) > 0) {
        spawnZone(
          px,
          py,
          radius * (shape.zoneRadiusMul ?? 1),
          shape.zoneDuration ?? 0,
          0.5,
          comboDamageBase * (shape.zoneDamageMul ?? 0),
        );
      }
      break;
    }
    case "cone": {
      const acqRange = (def.range ?? 3) * area + SKILL_ACQUIRE_RANGE_BONUS;
      const targetIdx = nearestIdx(layout, px, py, acqRange);
      if (targetIdx < 0) break;
      const target = layout[targetIdx]!;
      const dx = target.x - px;
      const dy = target.y - py;
      const len = Math.hypot(dx, dy) || 1;
      // backSwing 在模型局部坐标系中以 +x 表示甩击轴向（身后方向），探针与怪群均布置在该半侧
      const nx = def.backSwing ? 1 : dx / len;
      const ny = def.backSwing ? 0 : dy / len;
      const range = (def.range ?? 3) * area * (shape.rangeMul ?? 1);
      const halfAngle = (def.halfAngle ?? 0) * (shape.halfAngleMul ?? 1);
      for (let i = 0; i < layout.length; i++) {
        const ex = layout[i]!.x - px;
        const ey = layout[i]!.y - py;
        if (!pointInCone(ex, ey, nx, ny, range, halfAngle, layout[i]!.radius))
          continue;
        addDirect(i, damageBase * comboMul);
        addDot(i, (def.dotDps ?? 0) * comboMul, dotDur);
      }
      break;
    }
    case "strike": {
      const acqRange =
        (def.range ?? 3) * area * (shape.rangeMul ?? 1) +
        SKILL_ACQUIRE_RANGE_BONUS;
      const targetIdx = burstIdx(layout, px, py, acqRange);
      if (targetIdx < 0) break;
      const target = layout[targetIdx]!;
      const amount = damageBase * comboMul;
      addDirect(targetIdx, amount);
      addDot(targetIdx, def.dotDps ?? 0, dotDur);
      const splashRadius = (def.aoeRadius ?? 0) * area * (shape.radiusMul ?? 1);
      if (splashRadius > 0) {
        for (let i = 0; i < layout.length; i++) {
          if (i === targetIdx) continue;
          if (
            Math.hypot(layout[i]!.x - target.x, layout[i]!.y - target.y) >
            splashRadius + layout[i]!.radius
          )
            continue;
          addDirect(i, amount * (def.splashDamageMul ?? 1));
          addDot(i, def.dotDps ?? 0, dotDur);
        }
      }
      break;
    }
    case "dash": {
      const maxD = (def.range ?? 5) + SKILL_ACQUIRE_RANGE_BONUS;
      const targetIdx =
        def.role === "burst"
          ? burstIdx(layout, px, py, maxD)
          : nearestIdx(layout, px, py, maxD);
      if (targetIdx < 0) break;
      const target = layout[targetIdx]!;
      const dx = target.x - px;
      const dy = target.y - py;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const distance = (def.distance ?? 4) + (shape.distanceAdd ?? 0);
      const maxDist = Math.min(distance, Math.max(0, len - 0.7));
      const lx = px + ux * maxDist;
      const ly = py + uy * maxDist;
      const radius = (def.aoeRadius ?? 0) * area * (shape.radiusMul ?? 1);
      if (radius > 0) {
        for (let i = 0; i < layout.length; i++) {
          if (
            Math.hypot(layout[i]!.x - lx, layout[i]!.y - ly) >
            radius + layout[i]!.radius
          )
            continue;
          addDirect(
            i,
            damageBase *
              splashDamageRatio(i === targetIdx, def.splashDamageMul ?? 1),
          );
          addDot(i, def.dotDps ?? 0, dotDur);
        }
      }
      if ((shape.secondWaveMul ?? 0) > 0) {
        const sr = radius * (shape.secondWaveRadiusMul ?? 1);
        for (let i = 0; i < layout.length; i++) {
          if (
            Math.hypot(layout[i]!.x - lx, layout[i]!.y - ly) >
            sr + layout[i]!.radius
          )
            continue;
          addDirect(
            i,
            damageBase *
              (shape.secondWaveMul ?? 0) *
              splashDamageRatio(i === targetIdx, def.splashDamageMul ?? 1),
          );
        }
      }
      if (
        (def.followUpHits ?? 0) > 0 &&
        (def.followUpRange ?? 0) > 0 &&
        (def.followUpDamageMul ?? 0) > 0
      ) {
        let lastIdx = targetIdx;
        let cx = target.x;
        let cy = target.y;
        for (let h = 0; h < (def.followUpHits ?? 0); h++) {
          const range = def.followUpRange ?? 0;
          let best = -1;
          let bestD = Number.POSITIVE_INFINITY;
          for (let i = 0; i < layout.length; i++) {
            if (i === lastIdx) continue;
            const d = Math.hypot(layout[i]!.x - cx, layout[i]!.y - cy);
            if (d <= range + layout[i]!.radius && d < bestD) {
              bestD = d;
              best = i;
            }
          }
          if (best < 0) best = lastIdx;
          addDirect(best, damageBase * (def.followUpDamageMul ?? 0.5));
          cx = layout[best]!.x;
          cy = layout[best]!.y;
          lastIdx = best;
        }
      }
      break;
    }
    case "beam": {
      if (def.id === "shadow-whip") {
        const dur = def.duration ?? 4;
        const interval = def.tickInterval ?? 0.5;
        channel = {
          duration: dur,
          elapsed: 0,
          ticksFired: 0,
          tickInterval: interval,
          range: (def.range ?? 10) * area * (shape.lengthMul ?? 1),
          damage: damageBase,
        };
        break;
      }
      const range = def.range ?? 10;
      if (
        def.id === "arcane-beam" &&
        (def.duration ?? 0) > 0 &&
        (def.tickInterval ?? 0) > 0
      ) {
        const targetIdx = nearestIdx(
          layout,
          px,
          py,
          range * area + SKILL_ACQUIRE_RANGE_BONUS,
        );
        if (targetIdx < 0) break;
        const target = layout[targetIdx]!;
        const baseAngle = Math.atan2(target.y - py, target.x - px);
        const halfW = (def.beamWidth ?? 0.8) * area * (shape.widthMul ?? 1);
        const length = range * area * (shape.lengthMul ?? 1);
        const ticks = Math.max(
          1,
          Math.floor(
            (def.duration ?? 0) / Math.max(0.05, def.tickInterval ?? 0.5) +
              1e-6,
          ),
        );
        for (let i = 0; i < layout.length; i++) {
          const e = layout[i]!;
          if (
            beamFanHit(
              e.x,
              e.y,
              px,
              py,
              baseAngle,
              shape.count ?? def.count ?? 1,
              shape.spreadRad ?? 0,
              length,
              halfW,
              e.radius,
            )
          ) {
            addDirect(i, damageBase * ticks);
            addDot(i, def.dotDps ?? 0, dotDur);
          }
        }
        break;
      }
      const targetIdx =
        def.role === "burst"
          ? burstIdx(layout, px, py, range * area + SKILL_ACQUIRE_RANGE_BONUS)
          : nearestIdx(
              layout,
              px,
              py,
              range * area + SKILL_ACQUIRE_RANGE_BONUS,
            );
      if (targetIdx < 0) break;
      const target = layout[targetIdx]!;
      const dot = def.dotDps ?? 0;
      if (def.id === "shadow-word-pain") {
        addDot(targetIdx, dot, dotDur);
        const splashRadius =
          (def.dotSplashRadius ?? 0) * (shape.dotSplashRadiusMul ?? 1);
        const splashMax = Math.max(
          1,
          Math.floor((def.dotSplashMax ?? 1) + (shape.dotSplashMaxAdd ?? 0)),
        );
        const splashScale = def.dotSplashScale ?? 0.5;
        if (splashRadius > 0 && splashMax > 1) {
          const cands: { idx: number; d: number }[] = [];
          for (let i = 0; i < layout.length; i++) {
            if (i === targetIdx) continue;
            const d = Math.hypot(
              layout[i]!.x - target.x,
              layout[i]!.y - target.y,
            );
            if (d <= splashRadius + layout[i]!.radius)
              cands.push({ idx: i, d });
          }
          cands.sort((a, b) => a.d - b.d);
          let count = 1;
          for (const { idx } of cands) {
            if (count >= splashMax) break;
            addDot(idx, dot * splashScale, dotDur);
            count++;
          }
        }
        break;
      }
      const cross = Boolean(def.cross);
      const halfW = (def.beamWidth ?? 0.8) * area * (shape.widthMul ?? 1);
      const length =
        (cross ? (def.aoeRadius ?? 0) : range) * area * (shape.lengthMul ?? 1);
      const baseAngle = Math.atan2(target.y - py, target.x - px);
      const cx = cross ? target.x : px;
      const cy = cross ? target.y : py;
      let hits = 0;
      for (let i = 0; i < layout.length; i++) {
        const e = layout[i]!;
        const ok = cross
          ? crossFanHit(
              e.x,
              e.y,
              cx,
              cy,
              baseAngle,
              shape.count ?? def.count ?? 1,
              shape.spreadRad ?? 0,
              length,
              halfW,
              e.radius,
            )
          : beamFanHit(
              e.x,
              e.y,
              px,
              py,
              baseAngle,
              shape.count ?? def.count ?? 1,
              shape.spreadRad ?? 0,
              length,
              halfW,
              e.radius,
            );
        if (!ok) continue;
        hits++;
        const ratio =
          def.role === "burst"
            ? splashDamageRatio(i === targetIdx, def.splashDamageMul ?? 0.28)
            : 1;
        addDirect(i, damageBase * ratio);
        addDot(i, dot, dotDur);
      }
      if (
        hits > 0 &&
        (def.groundDuration ?? 0) > 0 &&
        (def.groundDamageMul ?? 0) > 0
      ) {
        const gRadius =
          ((def.aoeRadius ?? 0) > 0 ? (def.aoeRadius ?? 0) : 1.6) *
          area *
          (def.groundRadiusMul ?? 1);
        const count = Math.max(1, shape.count ?? def.count ?? 1);
        const spread = shape.spreadRad ?? 0;
        const line = def.id === "seismic-rend";
        for (let bi = 0; bi < count; bi++) {
          const ang =
            count <= 1
              ? baseAngle
              : baseAngle + (bi - (count - 1) / 2) * (spread / (count - 1));
          const bx = Math.cos(ang);
          const by = Math.sin(ang);
          if (line) {
            for (let k = 0; k < 4; k++) {
              const f = 0.22 + (0.72 * k) / 3;
              spawnZone(
                px + bx * length * f,
                py + by * length * f,
                gRadius,
                def.groundDuration ?? 0,
                0.5,
                damageBase * (def.groundDamageMul ?? 0),
              );
            }
          } else {
            spawnZone(
              px + bx * length,
              py + by * length,
              gRadius,
              def.groundDuration ?? 0,
              0.5,
              damageBase * (def.groundDamageMul ?? 0),
            );
          }
        }
      }
      break;
    }
    case "call": {
      const range = def.range ?? 8;
      const targetIdx =
        def.role === "burst"
          ? burstIdx(layout, px, py, range * area + SKILL_ACQUIRE_RANGE_BONUS)
          : nearestIdx(
              layout,
              px,
              py,
              range * area + SKILL_ACQUIRE_RANGE_BONUS,
            );
      if (targetIdx < 0) break;
      const target = layout[targetIdx]!;
      const count = shape.count ?? def.count ?? 1;
      const radius = (def.aoeRadius ?? 0) * area * (shape.radiusMul ?? 1);
      const scatter = (def.scatterRadius ?? 0) * area * (shape.scatterMul ?? 1);
      const out = { x: 0, y: 0 };
      for (let i = 0; i < count; i++) {
        const splashRule = callStrikeSplashRule(
          def.role,
          def.splashDamageMul,
          i === 0,
        );
        const pair = CALL_RAND[(i + randSampleOffset) % CALL_RAND.length]!;
        callStrikeOffset(i, count, scatter, pair[0], pair[1], out);
        strikes.push({
          x: target.x + out.x,
          y: target.y + out.y,
          radius,
          damage: damageBase,
          dotDps: def.dotDps ?? 0,
          dotDur,
          splashMul: splashRule.splashMul,
          primaryIdx: splashRule.primaryScaled ? targetIdx : -1,
          fallDelay: Math.max(
            0.05,
            callStrikeDelay(i, count, def.fallDelay ?? 0.5, def.duration ?? 0),
          ),
          t: 0,
          impacted: false,
        });
      }
      break;
    }
    case "orbit": {
      const nearIdx = nearestIdx(layout, px, py, 11);
      if (nearIdx < 0) break;
      const near = layout[nearIdx]!;
      const tickInterval = def.tickInterval ?? 0.4;
      orbit = {
        elapsed: 0,
        lastTickElapsed: 0,
        duration: (def.duration ?? 4) * (shape.durationMul ?? 1),
        radius: (def.aoeRadius ?? 0) * area * (shape.radiusMul ?? 1),
        count: Math.min(
          12,
          Math.max(1, Math.floor(shape.count ?? def.count ?? 3)),
        ),
        angularSpeed: def.orbitSpeed ?? 4,
        phaseOffset: Math.atan2(near.y - py, near.x - px),
        tickInterval,
        tickTimer: tickInterval * 0.5,
        damage: damageBase,
      };
      break;
    }
    default:
      break;
  }

  const steps = Math.round(SIM_DURATION / SIM_DT);
  for (let step = 0; step < steps; step++) {
    // 1. DoT 连续跳伤（多实例独立计时，与场景 updateEnemies 一致）
    for (let i = 0; i < layout.length; i++) {
      const base = i * MAX_DOT_SOURCES;
      for (let k = 0; k < MAX_DOT_SOURCES; k++) {
        const sIdx = base + k;
        const timer = dotTimer[sIdx]!;
        if (timer <= 0) continue;
        const activeDt = Math.min(SIM_DT, timer);
        dotTimer[sIdx] = timer - SIM_DT;
        dotOf[i] = dotOf[i]! + dotRate[sIdx]! * activeDt;
      }
    }
    // 移动流血：参考目标按 1 格/秒参考位移结算（不读取技能冷却）
    for (let i = 0; i < layout.length; i++) {
      if (bleedTimer[i]! <= 0 || bleedPerUnit[i]! <= 0) continue;
      const activeDt = Math.min(SIM_DT, bleedTimer[i]!);
      bleedTimer[i] = bleedTimer[i]! - SIM_DT;
      directOf[i] = directOf[i]! + bleedPerUnit[i]! * 1.0 * activeDt;
    }

    // 2. 弹体推进与扫掠碰撞
    const bulletCountAtStart = bullets.length;
    for (let bi = 0; bi < bulletCountAtStart; bi++) {
      const b = bullets[bi]!;
      if (!b.active) continue;
      if (b.boomerang) {
        const angle = Math.atan2(b.vy, b.vx);
        let desired = angle;
        if ((b.boomPhase ?? 0) === 0) {
          let bestI = -1;
          let bestD = Number.POSITIVE_INFINITY;
          const seekRange = Math.max(1, (def.range ?? 8) * area + 1.5);
          const seekSq = seekRange * seekRange;
          for (let i = 0; i < layout.length; i++) {
            if (i === b.lastHitIdx || b.hitIds.includes(i)) continue;
            const lt = layout[i]!;
            if (lt.x * lt.x + lt.y * lt.y > seekSq) continue;
            const d2 = (lt.x - b.x) ** 2 + (lt.y - b.y) ** 2;
            if (d2 < bestD) {
              bestD = d2;
              bestI = i;
            }
          }
          if (bestI >= 0) {
            desired = Math.atan2(
              layout[bestI]!.y - b.y,
              layout[bestI]!.x - b.x,
            );
          }
        } else {
          const d0 = Math.hypot(b.x, b.y);
          if (d0 <= BOOMERANG_CATCH_RADIUS + b.speed * SIM_DT) {
            b.active = false;
            continue;
          }
          desired = Math.atan2(-b.y, -b.x);
        }
        const nextAngle = rotateAngleToward(
          angle,
          desired,
          BOOMERANG_TURN_RATE * SIM_DT,
        );
        b.vx = Math.cos(nextAngle) * b.speed;
        b.vy = Math.sin(nextAngle) * b.speed;
        if ((b.boomPhase ?? 0) === 0) {
          b.boomTravel = (b.boomTravel ?? 0) + b.speed * SIM_DT;
          if (b.boomTravel >= (b.boomMaxTravel ?? 0)) {
            b.boomPhase = 1;
            b.life = BOOMERANG_RETURN_LIFE;
            b.hitIds = [];
            b.lastHitIdx = -1;
          }
        }
      }
      const ox = b.x;
      const oy = b.y;
      b.x += b.vx * SIM_DT;
      b.y += b.vy * SIM_DT;
      b.life -= SIM_DT;
      if (b.life <= 0) {
        b.active = false; // 寿命耗尽直接消失，不爆炸（与场景一致）
        continue;
      }
      if (
        b.boomerang &&
        (b.boomPhase ?? 0) === 1 &&
        Math.hypot(b.x, b.y) <= BOOMERANG_CATCH_RADIUS
      ) {
        b.active = false;
        continue;
      }

      let hitIdx = -1;
      let bestT = 2;
      for (let i = 0; i < layout.length; i++) {
        if (i === b.lastHitIdx || b.hitIds.includes(i)) continue;
        const tHit = segmentCircleFirstHit(
          ox,
          oy,
          b.x,
          b.y,
          layout[i]!.x,
          layout[i]!.y,
          layout[i]!.radius + b.radius,
        );
        if (tHit >= 0 && tHit < bestT) {
          bestT = tHit;
          hitIdx = i;
        }
      }
      if (hitIdx < 0) continue;
      const bx = b.x;
      const by = b.y;
      if (b.pierceLeft > 0 && b.aoeRadius <= 0) {
        b.pierceLeft -= 1;
        b.hitIds.push(hitIdx);
        b.lastHitIdx = hitIdx;
        damageBulletToEnemy(b, hitIdx, bx, by);
        continue; // 穿透弹每帧最多命中 1 个（与场景一致），弹体保留
      }
      const nextBounces = b.bouncesLeft - 1;
      const nextDamage = b.damage * b.bounceMul;
      damageBulletToEnemy(b, hitIdx, bx, by);
      b.active = false;
      const splitLeft = b.splitLeft ?? 0;
      if (splitLeft > 0 && (b.splitRange ?? 0) > 0) {
        const range = b.splitRange ?? 0;
        const cands: { idx: number; d: number }[] = [];
        for (let i = 0; i < layout.length; i++) {
          if (i === hitIdx) continue;
          const d = Math.hypot(layout[i]!.x - bx, layout[i]!.y - by);
          if (d <= range + layout[i]!.radius) cands.push({ idx: i, d });
        }
        cands.sort((a, c) => a.d - c.d);
        for (const c of cands.slice(0, 2)) {
          const target = layout[c.idx]!;
          const ang = Math.atan2(target.y - by, target.x - bx);
          bullets.push({
            active: true,
            x: bx,
            y: by,
            vx: Math.cos(ang) * b.speed,
            vy: Math.sin(ang) * b.speed,
            speed: b.speed,
            life: Math.min(1.2, b.life + 0.6),
            radius: b.radius,
            aoeRadius: b.aoeRadius,
            damage: b.damage,
            dotDps: b.dotDps,
            dotDur: b.dotDur,
            splashMul: b.splashMul,
            bounceMul: b.bounceMul,
            bouncesLeft: 0,
            pierceLeft: 0,
            hitIds: [],
            lastHitIdx: hitIdx,
            splitLeft: splitLeft - 1,
            splitRange: b.splitRange,
          });
        }
      }
      if (nextBounces >= 0) {
        let bestNext = -1;
        let bestD = BOUNCE_RANGE * BOUNCE_RANGE;
        for (let i = 0; i < layout.length; i++) {
          if (i === hitIdx) continue;
          const d2 = (layout[i]!.x - bx) ** 2 + (layout[i]!.y - by) ** 2;
          if (d2 < bestD) {
            bestD = d2;
            bestNext = i;
          }
        }
        if (bestNext >= 0) {
          const ang = Math.atan2(
            layout[bestNext]!.y - by,
            layout[bestNext]!.x - bx,
          );
          bullets.push({
            active: true,
            x: bx,
            y: by,
            vx: Math.cos(ang) * b.speed,
            vy: Math.sin(ang) * b.speed,
            speed: b.speed,
            life: BOUNCE_LIFE,
            radius: b.radius,
            aoeRadius: b.aoeRadius,
            damage: nextDamage,
            dotDps: b.dotDps,
            dotDur: b.dotDur,
            splashMul: b.splashMul,
            bounceMul: b.bounceMul,
            bouncesLeft: nextBounces,
            pierceLeft: 0,
            hitIds: [],
            lastHitIdx: hitIdx,
          });
        }
      }
    }

    // 3. 地面区域跳伤
    for (const z of zones) {
      if (!z.active) continue;
      z.timeLeft -= SIM_DT;
      z.tickTimer -= SIM_DT;
      if (z.tickTimer <= 0) {
        z.tickTimer += z.tickInterval;
        if (z.damage > 0) {
          for (let i = 0; i < layout.length; i++) {
            if (
              Math.hypot(layout[i]!.x - z.x, layout[i]!.y - z.y) >
              z.radius + layout[i]!.radius
            )
              continue;
            addDirect(i, z.damage);
          }
        }
      }
      if (z.timeLeft <= 0) z.active = false;
    }

    // 4. 坠落打击与留场生成
    for (const s of strikes) {
      if (s.t > s.fallDelay + 2) continue;
      s.t += SIM_DT;
      if (!s.impacted && s.t >= s.fallDelay) {
        s.impacted = true;
        for (let i = 0; i < layout.length; i++) {
          if (
            Math.hypot(layout[i]!.x - s.x, layout[i]!.y - s.y) >
            s.radius + layout[i]!.radius
          )
            continue;
          const ratio =
            s.primaryIdx >= 0
              ? splashDamageRatio(i === s.primaryIdx, s.splashMul)
              : 1;
          addDirect(i, s.damage * ratio);
          addDot(i, s.dotDps, s.dotDur);
          if ((def.moveBleedMul ?? 0) > 0 && (def.moveBleedDur ?? 0) > 0) {
            bleedPerUnit[i] = Math.max(
              bleedPerUnit[i]!,
              s.damage * (def.moveBleedMul ?? 0),
            );
            bleedTimer[i] = Math.max(bleedTimer[i]!, def.moveBleedDur ?? 0);
          }
        }
        if ((def.groundDuration ?? 0) > 0) {
          const gRadius = s.radius * (def.groundRadiusMul ?? 1);
          if ((def.groundDamageMul ?? 0) > 0) {
            spawnZone(
              s.x,
              s.y,
              gRadius,
              def.groundDuration ?? 0,
              0.5,
              s.damage * (def.groundDamageMul ?? 0),
            );
          }
        }
      }
      if (s.t >= s.fallDelay + 0.8) s.t = s.fallDelay + 3; // 标记完成，后续帧跳过
    }

    // 5. 环绕武器 tick（环带刀体几何）
    if (orbit) {
      orbit.elapsed += SIM_DT;
      const timeLeft = orbit.duration - orbit.elapsed;
      if (timeLeft > 0) {
        orbit.tickTimer -= SIM_DT;
        if (orbit.tickTimer <= 0) {
          orbit.tickTimer += orbit.tickInterval;
          const prevElapsed = orbit.lastTickElapsed;
          const elapsedNow = orbit.elapsed;
          orbit.lastTickElapsed = elapsedNow;
          for (let i = 0; i < layout.length; i++) {
            const hit = orbitSweepHitsPoint(
              px,
              py,
              prevElapsed,
              elapsedNow,
              orbit.radius,
              orbit.count,
              orbit.angularSpeed,
              orbit.phaseOffset,
              layout[i]!.x,
              layout[i]!.y,
              ORBIT_BLADE_HIT_RADIUS + layout[i]!.radius,
              ORBIT_TICK_SUBSTEPS,
            );
            if (hit) addDirect(i, orbit.damage);
          }
        }
      }
    }

    // 6. 持续鞭笞通道：每半秒寻找附近最近敌人跳伤
    if (channel) {
      channel.elapsed += SIM_DT;
      const dueTicks = Math.min(
        Math.floor(channel.duration / channel.tickInterval + 1e-6),
        Math.floor((channel.elapsed + 1e-6) / channel.tickInterval),
      );
      while (channel.ticksFired < dueTicks) {
        channel.ticksFired++;
        const idx = nearestIdx(layout, px, py, channel.range);
        if (idx >= 0) addDirect(idx, channel.damage);
      }
    }

    // 全部伤害源、留场区域、未落地打击与 DoT/流血均结束后提前退出（结果与跑满 SIM_DURATION 完全一致）
    let busy = false;
    for (const b of bullets) {
      if (b.active) {
        busy = true;
        break;
      }
    }
    if (!busy) {
      for (const z of zones) {
        if (z.active) {
          busy = true;
          break;
        }
      }
    }
    if (!busy) {
      for (const st of strikes) {
        if (!st.impacted) {
          busy = true;
          break;
        }
      }
    }
    if (!busy && orbit && orbit.elapsed < orbit.duration) busy = true;
    if (!busy && channel && channel.elapsed < channel.duration) busy = true;
    if (!busy) {
      for (let i = 0; i < layout.length * MAX_DOT_SOURCES; i++) {
        if (dotTimer[i]! > 1e-9) {
          busy = true;
          break;
        }
      }
      for (let i = 0; !busy && i < layout.length; i++) {
        if (bleedTimer[i]! > 1e-9) {
          busy = true;
          break;
        }
      }
    }
    if (!busy) break;
  }

  let direct = 0;
  let dot = 0;
  let targets = 0;
  for (let i = 0; i < layout.length; i++) {
    direct += directOf[i]!;
    dot += dotOf[i]!;
    if (touched[i]) targets++;
  }
  return { direct, dot, targets };
}

export interface ComputeCastOptions {
  areaMul?: number;
  comboPoints?: number;
  /** 直伤期望暴击倍率（默认 1 不计暴击，移动流血不暴击；用于离线期望 DPS 标定） */
  critMultiplier?: number;
  /** 覆盖孤立单目标参考距离（供全射程命中测试/离线搜索） */
  singleDistance?: number;
  singleTargetRadius?: number;
}

/** 计算某形状在 damageMul=1 / dotMul=1 下对孤立单目标与参考怪群的一轮伤害分解（结果确定、可缓存） */
export interface SingleTargetProbe {
  x: number;
  y: number;
  radius: number;
}

/** 单点目标位置（任意坐标与碰撞半径）的一轮直伤 / DoT（未乘 damageMul / dotMul）；call 对固定 3 组落点取均值 */
export function computeSingleTargetPointParts(
  def: SkillModelDef,
  kind: SkillKind,
  shape: SkillModelShape,
  point: SingleTargetProbe,
  opts?: { areaMul?: number; comboPoints?: number; critMultiplier?: number },
): { direct: number; dot: number } {
  const area = opts?.areaMul ?? 1;
  const comboPoints = opts?.comboPoints ?? 3;
  const critMul = opts?.critMultiplier ?? 1;
  if (kind === "buff") {
    const c = computeCastParts(def, kind, shape, {
      comboPoints,
      areaMul: area,
    });
    return { direct: c.singleDirect, dot: c.singleDot };
  }
  const layout: LayoutTarget[] = [
    { x: point.x, y: point.y, radius: point.radius },
  ];
  if (kind === "call") {
    let d = 0;
    let dt = 0;
    const offsets = [0, 4, 8];
    for (const off of offsets) {
      const r = simulateOneCast(
        def,
        kind,
        shape,
        layout,
        area,
        comboPoints,
        off,
        critMul,
      );
      d += r.direct / offsets.length;
      dt += r.dot / offsets.length;
    }
    return { direct: d, dot: dt };
  }
  const r = simulateOneCast(
    def,
    kind,
    shape,
    layout,
    area,
    comboPoints,
    0,
    critMul,
  );
  return { direct: r.direct, dot: r.dot };
}

function linSpace(min: number, max: number, n: number): number[] {
  if (n <= 1) return [min];
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(min + ((max - min) * i) / (n - 1));
  return out;
}

/**
 * 对单保护探针网格：覆盖技能有效距离从近到远（含射程边缘）与常见体型半径。
 * 基准与觉醒在同一组探针上评估，防止归一只照顾单一参考点而在其它距离出现单伤塌陷。
 */
export function singleTargetProbePoints(
  def: SkillModelDef,
  kind: SkillKind,
  _shape?: SkillModelShape,
): SingleTargetProbe[] {
  const range = Math.max(1.5, def.range ?? 8);
  const aoe = Math.max(1, def.aoeRadius ?? 3);
  let distances: number[] = [];
  let radii: number[] = [0.28, 0.34, 0.45];
  switch (kind) {
    case "projectile":
      distances = linSpace(Math.max(0.9, range * 0.1), range + 0.4, 11);
      break;
    case "cone":
      distances = linSpace(0.5, range * 0.95, 8);
      break;
    case "nova":
      distances = linSpace(0.4, Math.max(aoe, 3), 9);
      radii = [0.28, 0.34];
      break;
    case "beam":
      distances = linSpace(0.8, range, 9);
      break;
    case "strike":
      distances = linSpace(0.5, range + 0.3, 8);
      radii = [0.28, 0.34];
      break;
    case "dash":
      distances = linSpace(0.8, Math.max(range, def.distance ?? range), 8);
      radii = [0.28, 0.34];
      break;
    case "orbit": {
      // 与形状解耦的共同刀环参考带：保证基础与觉醒在同一空间探针集上比较
      distances = linSpace(
        aoe - ORBIT_PROBE_HALF_WIDTH,
        aoe + ORBIT_PROBE_HALF_WIDTH,
        5,
      );
      radii = [0.28, 0.34];
      break;
    }
    case "call":
      distances = linSpace(Math.max(1, range * 0.2), range, 6);
      radii = [0.28, 0.45];
      break;
    default:
      distances = [1];
      radii = [0.34];
      break;
  }
  const out: SingleTargetProbe[] = [];
  for (const d of distances) {
    for (const radius of radii) out.push({ x: d, y: 0, radius });
  }
  return out;
}

export function computeCastParts(
  def: SkillModelDef,
  kind: SkillKind,
  shape: SkillModelShape,
  opts?: ComputeCastOptions,
): CastParts {
  const area = opts?.areaMul ?? 1;
  const comboPoints = opts?.comboPoints ?? 3;
  const critMul = opts?.critMultiplier ?? 1;

  if (kind === "buff") {
    let perWindow = 0;
    const durationPerCombo =
      (def.durationPerCombo ?? 0) > 0
        ? def.durationPerCombo!
        : (def.duration ?? 0) / Math.max(1, comboPoints);
    if ((def.basicDmgBonus ?? 0) > 0 || (def.basicDmgPerPoint ?? 0) > 0) {
      const decision = computeBloodEdgeBuff(
        comboPoints,
        def.basicDmgBonus ?? def.basicDmgPerPoint ?? 0.1,
        1,
        durationPerCombo,
        def.castHealPctPerCombo ?? 0,
      );
      const dmgBonus = decision.bloodDmgMul - 1;
      perWindow = SLICE_MODEL_AUTO_DPS * dmgBonus * decision.bloodTimer;
    } else {
      const decision = computeSliceBuff(
        comboPoints,
        def.atkSpeedPerPoint ?? 0.1,
        def.atkSpeedCap ?? 2,
        1,
        durationPerCombo,
      );
      const speedBonus = decision.sliceSpeedMul - 1;
      perWindow = SLICE_MODEL_AUTO_DPS * speedBonus * decision.sliceTimer;
    }
    return {
      singleDirect: perWindow,
      singleDot: 0,
      groupDirect: perWindow,
      groupDot: 0,
      targets: 1,
    };
  }

  const refSingle = referenceSingleTarget(def, kind, shape, area);
  const singleLayout = [
    opts?.singleDistance !== undefined
      ? {
          x: opts.singleDistance,
          y: 0,
          radius: opts.singleTargetRadius ?? refSingle.radius,
        }
      : refSingle,
  ];
  const groupLayout = referenceGroupTargets(def, kind, area);

  const s = simulateOneCast(
    def,
    kind,
    shape,
    singleLayout,
    area,
    comboPoints,
    0,
    critMul,
  );
  // call 多波散布对固定样本取多组均值，消除单次落点随机偏差
  const samples = kind === "call" ? 3 : 1;
  let gDirect = 0;
  let gDot = 0;
  let gTargets = 0;
  for (let k = 0; k < samples; k++) {
    const g = simulateOneCast(
      def,
      kind,
      shape,
      groupLayout,
      area,
      comboPoints,
      k * 4,
      critMul,
    );
    gDirect += g.direct / samples;
    gDot += g.dot / samples;
    gTargets += g.targets / samples;
  }
  return {
    singleDirect: s.direct,
    singleDot: s.dot,
    groupDirect: gDirect,
    groupDot: gDot,
    targets: gTargets,
  };
}
