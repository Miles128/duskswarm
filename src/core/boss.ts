/**
 * 大关 Boss（3 / 6 / 9 分钟节点 + 无尽循环）数值表与技能循环状态机（纯逻辑）。
 * 场景层消费动作列表驱动弹幕、预警爆炸、召唤与冲锋，并负责碰撞与表现。
 */
import { BALANCE } from "./balance";
import { enemyDamageScale } from "./spawn";
import bossesJson from "../data/bosses.json";
export type BossKindId = "warden" | "magma-lord" | "frost-lich";
export type BossAbilityKind = "charge" | "ring" | "fan" | "blasts" | "summon";
export type BossPhaseState = "chase" | "windup" | "charge" | "recover" | "cast";

export type BossActionType =
  "charge-start" | "ring" | "fan" | "blast" | "summon";

export interface BossAction {
  type: BossActionType | "none";
  x: number;
  y: number;
  dx: number;
  dy: number;
  count: number;
  spread: number;
  speed: number;
  damage: number;
  radius: number;
  fuse: number;
  color: number;
}

export interface BossDef {
  id: BossKindId;
  name: string;
  subtitle: string;
  /** 复用的怪物立牌底模 */
  modelKind: "charger" | "brute" | "spitter";
  color: number;
  colorHex: string;
  speed: number;
  damage: number;
  radius: number;
  scale: number;
  xp: number;
  cycle: readonly BossAbilityKind[];
}

export interface BossBrain {
  kind: BossKindId;
  state: BossPhaseState;
  timer: number;
  cd: number;
  cyclePos: number;
  dirX: number;
  dirY: number;
  burstLeft: number;
  burstTimer: number;
  castDuration: number;
}

export interface BossStepContext {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  /** 场景已按时间成长计算的接触/技能基础伤害 */
  damage: number;
}

export const BOSS_FIRST_TIME = BALANCE.boss.bossFirstTime;
export const BOSS_INTERVAL = BALANCE.boss.bossInterval;
export const BOSS_ENDLESS_INTERVAL = BALANCE.boss.bossEndlessInterval;
export const VICTORY_BOSS_KILLS = BALANCE.boss.victoryBossKills;

const BASE_HP_AT_3MIN = BALANCE.boss.baseHpAt3Min;
export const BOSS_HP_MUL = BALANCE.boss.hpMul;

const BOSS_ABILITIES: readonly BossAbilityKind[] = [
  "charge",
  "ring",
  "fan",
  "blasts",
  "summon",
];

function parseBossDefs(
  raw: readonly BossDef[],
): Readonly<Record<BossKindId, BossDef>> {
  const out = {} as Record<BossKindId, BossDef>;
  for (const def of raw) {
    if (
      def.id !== "warden" &&
      def.id !== "magma-lord" &&
      def.id !== "frost-lich"
    ) {
      throw new Error(`未知 Boss id：${String(def?.id)}`);
    }
    if (out[def.id]) throw new Error(`Boss id 重复：${def.id}`);
    if (
      !Number.isFinite(def.speed) ||
      def.speed <= 0 ||
      !Number.isFinite(def.damage) ||
      def.damage <= 0 ||
      !Number.isFinite(def.radius) ||
      def.radius <= 0 ||
      !Number.isFinite(def.scale) ||
      def.scale <= 0 ||
      !Number.isFinite(def.xp) ||
      def.xp <= 0 ||
      !Array.isArray(def.cycle) ||
      def.cycle.length === 0 ||
      def.cycle.some((a) => !BOSS_ABILITIES.includes(a))
    ) {
      throw new Error(`Boss ${def.id} 数值或技能循环非法`);
    }
    out[def.id] = { ...def, cycle: [...def.cycle] };
  }
  if (!out.warden || !out["magma-lord"] || !out["frost-lich"]) {
    throw new Error("Boss 定义必须包含典狱长、熔岩领主与霜墓巫妖");
  }
  return Object.freeze(out);
}

export const BOSS_DEFS: Readonly<Record<BossKindId, BossDef>> = parseBossDefs(
  bossesJson as BossDef[],
);

const BOSS_ORDER: readonly BossKindId[] = [
  "warden",
  "magma-lord",
  "frost-lich",
];

export function bossKindForIndex(spawnIndex: number): BossKindId {
  const idx = Math.max(0, Math.floor(spawnIndex)) % BOSS_ORDER.length;
  return BOSS_ORDER[idx] ?? "warden";
}

export function getBossDef(kind: BossKindId): BossDef {
  return BOSS_DEFS[kind];
}

/** Boss 生命基数：随局内时间与第几轮无尽循环增长（纯公式） */
export function bossMaxHp(spawnIndex: number, time: number): number {
  const idxInCycle = Math.max(0, Math.floor(spawnIndex)) % BOSS_ORDER.length;
  const cycle = Math.floor(Math.max(0, spawnIndex) / BOSS_ORDER.length);
  const base =
    BASE_HP_AT_3MIN *
    BOSS_HP_MUL *
    (BALANCE.boss.hpCycleBase + BALANCE.boss.hpCycleStep * idxInCycle);
  const timeScale =
    1 + Math.max(0, time - BOSS_FIRST_TIME) * BALANCE.boss.hpTimeScalePerSec;
  return Math.round(
    base * timeScale * (1 + cycle * BALANCE.boss.hpEndlessCycleMul),
  );
}

export function bossSpecForSpawn(
  spawnIndex: number,
  time: number,
): {
  maxHp: number;
  damage: number;
  radius: number;
  scale: number;
  speed: number;
  xp: number;
} {
  const def = BOSS_DEFS[bossKindForIndex(spawnIndex)];
  // 与普通怪共用同一条伤害时间倍率；以首次出场（180 秒）为锚点归一，保持 3 分钟基础伤害不变。
  const timeDmgMul =
    enemyDamageScale(Math.max(BOSS_FIRST_TIME, time)) /
    enemyDamageScale(BOSS_FIRST_TIME);
  return {
    maxHp: bossMaxHp(spawnIndex, time),
    damage: def.damage * timeDmgMul,
    radius: def.radius,
    scale: def.scale,
    speed: def.speed,
    xp: def.xp,
  };
}

export function shouldOfferRunEnd(
  bossKills: number,
  endlessMode: boolean,
): boolean {
  return bossKills >= VICTORY_BOSS_KILLS && !endlessMode;
}

export function createBossBrain(kind: BossKindId): BossBrain {
  return {
    kind,
    state: "chase",
    timer: 0,
    cd: 2.2,
    cyclePos: 0,
    dirX: 0,
    dirY: 1,
    burstLeft: 0,
    burstTimer: 0,
    castDuration: 0.5,
  };
}

export function createBossActionBuffer(size: number): BossAction[] {
  const out: BossAction[] = [];
  for (let i = 0; i < size; i++) {
    out.push({
      type: "none",
      x: 0,
      y: 0,
      dx: 0,
      dy: 1,
      count: 0,
      spread: 0,
      speed: 0,
      damage: 0,
      radius: 0,
      fuse: 0,
      color: 0xffffff,
    });
  }
  return out;
}

export function bossMoveSpeedMul(brain: BossBrain): number {
  switch (brain.state) {
    case "windup":
      return 0;
    case "charge":
      return 5.4;
    case "recover":
      return 0.25;
    case "cast":
      return 0.3;
    case "chase":
      return 1;
  }
}

function emitAction(
  out: BossAction[],
  count: number,
  init: (slot: BossAction) => void,
): number {
  if (count >= out.length) return count;
  let slot = out[count];
  if (!slot) {
    slot = {
      type: "none",
      x: 0,
      y: 0,
      dx: 0,
      dy: 1,
      count: 0,
      spread: 0,
      speed: 0,
      damage: 0,
      radius: 0,
      fuse: 0,
      color: 0xffffff,
    };
    out.push(slot);
  }
  slot.type = "none";
  slot.x = 0;
  slot.y = 0;
  slot.dx = 0;
  slot.dy = 1;
  slot.count = 0;
  slot.spread = 0;
  slot.speed = 0;
  slot.damage = 0;
  slot.radius = 0;
  slot.fuse = 0;
  slot.color = 0xffffff;
  init(slot);
  return count + 1;
}

function aimUnit(
  bx: number,
  by: number,
  tx: number,
  ty: number,
): { x: number; y: number } {
  const dx = tx - bx;
  const dy = ty - by;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return { x: 0, y: 1 };
  return { x: dx / d, y: dy / d };
}

function emitFanWave(
  brain: BossBrain,
  ctx: BossStepContext,
  out: BossAction[],
  count: number,
  rays: number,
  spread: number,
  speed: number,
  color: number,
): number {
  const dir = aimUnit(ctx.x, ctx.y, ctx.targetX, ctx.targetY);
  brain.dirX = dir.x;
  brain.dirY = dir.y;
  return emitAction(out, count, (a) => {
    a.type = "fan";
    a.x = ctx.x;
    a.y = ctx.y;
    a.dx = dir.x;
    a.dy = dir.y;
    a.count = rays;
    a.spread = spread;
    a.speed = speed;
    a.damage = ctx.damage;
    a.color = color;
  });
}

function emitBlastPattern(
  brain: BossBrain,
  ctx: BossStepContext,
  out: BossAction[],
  startCount: number,
  offsets: readonly (readonly [number, number])[],
  radius: number,
  fuse: number,
  damageMul: number,
  color: number,
): number {
  let count = startCount;
  for (const [ox, oy] of offsets) {
    count = emitAction(out, count, (a) => {
      a.type = "blast";
      a.x = ctx.targetX + ox;
      a.y = ctx.targetY + oy;
      a.radius = radius;
      a.fuse = fuse;
      a.damage = ctx.damage * damageMul;
      a.color = color;
    });
  }
  brain.castDuration = Math.max(brain.castDuration, 0.6);
  return count;
}

const CHARGE_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 0],
  [2.6, 0.8],
  [-2.4, -0.8],
  [0.8, 2.8],
];
const METEOR_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 0],
  [3.0, 0],
  [-1.5, 2.6],
  [-1.5, -2.6],
  [2.2, 2.8],
];
const FROST_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 0],
  [2.8, 1.4],
  [-2.8, 1.4],
  [0, -3.0],
];

function fireCurrentAbility(
  brain: BossBrain,
  ctx: BossStepContext,
  out: BossAction[],
  count: number,
  ability: BossAbilityKind,
): number {
  const def = BOSS_DEFS[brain.kind];
  switch (ability) {
    case "charge": {
      const dir = aimUnit(ctx.x, ctx.y, ctx.targetX, ctx.targetY);
      brain.dirX = dir.x;
      brain.dirY = dir.y;
      brain.state = "windup";
      brain.timer = 1.1;
      return count;
    }
    case "ring": {
      const rays =
        brain.kind === "frost-lich"
          ? 22
          : brain.kind === "magma-lord"
            ? 20
            : 16;
      const shotSpeed =
        brain.kind === "frost-lich"
          ? 6.4
          : brain.kind === "magma-lord"
            ? 6.0
            : 6.8;
      count = emitAction(out, count, (a) => {
        a.type = "ring";
        a.x = ctx.x;
        a.y = ctx.y;
        a.count = rays;
        a.speed = shotSpeed;
        a.damage = ctx.damage;
        a.color = def.color;
      });
      brain.state = "cast";
      brain.timer = 0.55;
      brain.castDuration = 0.55;
      return count;
    }
    case "fan": {
      const waves = brain.kind === "magma-lord" ? 3 : 4;
      const rays = brain.kind === "magma-lord" ? 7 : 5;
      const spread = brain.kind === "magma-lord" ? 0.9 : 0.55;
      const speed = brain.kind === "magma-lord" ? 7.4 : 8.0;
      brain.state = "cast";
      brain.timer = waves * 0.32 + 0.2;
      brain.castDuration = brain.timer;
      brain.burstLeft = waves - 1;
      brain.burstTimer = 0.32;
      count = emitFanWave(
        brain,
        ctx,
        out,
        count,
        rays,
        spread,
        speed,
        brain.kind === "magma-lord" ? 0xff7a3d : 0xb48cff,
      );
      return count;
    }
    case "blasts": {
      brain.state = "cast";
      brain.timer = 0.65;
      brain.castDuration = 0.65;
      if (brain.kind === "magma-lord") {
        return emitBlastPattern(
          brain,
          ctx,
          out,
          count,
          METEOR_OFFSETS,
          2.3,
          1.35,
          1.35,
          0xff7a3d,
        );
      }
      if (brain.kind === "frost-lich") {
        return emitBlastPattern(
          brain,
          ctx,
          out,
          count,
          FROST_OFFSETS,
          2.2,
          1.4,
          1.3,
          0x7be0ff,
        );
      }
      return emitBlastPattern(
        brain,
        ctx,
        out,
        count,
        CHARGE_OFFSETS,
        2.1,
        1.25,
        1.3,
        0xff6b45,
      );
    }
    case "summon": {
      count = emitAction(out, count, (a) => {
        a.type = "summon";
        a.x = ctx.x;
        a.y = ctx.y;
        a.count = 5;
      });
      brain.state = "cast";
      brain.timer = 0.6;
      brain.castDuration = 0.6;
      return count;
    }
  }
}

/**
 * 推进 Boss 技能状态机：把本次产生的动作写入预分配 out 前 n 格并返回 n。
 * 不新建对象（out 不足 16 项时自动扩容一次）。
 */
export function stepBossBrain(
  brain: BossBrain,
  dt: number,
  ctx: BossStepContext,
  out: BossAction[],
): number {
  const d = Math.max(0, dt);
  let count = 0;
  const def = BOSS_DEFS[brain.kind];

  // 连射弹幕波次计时（在 cast 状态中独立触发）
  if (brain.burstLeft > 0) {
    brain.burstTimer -= d;
    while (brain.burstLeft > 0 && brain.burstTimer <= 0) {
      brain.burstLeft -= 1;
      const isMagma = brain.kind === "magma-lord";
      count = emitFanWave(
        brain,
        ctx,
        out,
        count,
        isMagma ? 7 : 5,
        isMagma ? 0.9 : 0.55,
        isMagma ? 7.4 : 8.0,
        isMagma ? 0xff7a3d : 0xb48cff,
      );
      brain.burstTimer += 0.32;
    }
  }

  if (brain.state === "chase") {
    brain.cd -= d;
    if (brain.cd <= 0) {
      const ability = def.cycle[brain.cyclePos % def.cycle.length] ?? "ring";
      brain.cyclePos = (brain.cyclePos + 1) % def.cycle.length;
      count = fireCurrentAbility(brain, ctx, out, count, ability);
    }
    return count;
  }

  brain.timer -= d;
  if (brain.timer > 0) return count;

  if (brain.state === "windup") {
    brain.state = "charge";
    brain.timer = 0.62;
    count = emitAction(out, count, (a) => {
      a.type = "charge-start";
      a.x = ctx.x;
      a.y = ctx.y;
      a.dx = brain.dirX;
      a.dy = brain.dirY;
      a.color = def.color;
    });
    return count;
  }
  if (brain.state === "charge") {
    brain.state = "recover";
    brain.timer = 0.85;
    return count;
  }
  // recover 或 cast 结束
  brain.state = "chase";
  brain.cd = 3.4;
  brain.burstLeft = 0;
  return count;
}
