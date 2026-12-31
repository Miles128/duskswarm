/**
 * 地面事件纯逻辑：周期性触发的地形潮汐（熔岩喷发 / 寒霜侵袭 / 瘴气弥漫 / 符文共鸣）
 * 与临时场地事件（烈焰栅栏 / 地雷阵 / 空投补给），两者共用同一套加权抽取与 60 秒总间隔。
 * 地形潮汐同时包含「危险地形」（伤害/减速，对怪物加成更高）与「增益地形」（玩家站上去获得移速/冷却/减伤/事件限时回复），
 * 并周期性在受影响地形周围释放脉冲；场地事件由场景固定槽位表现，不改写地图图块。
 * 不依赖 Phaser 与 DOM，状态由 GameScene 持有并在 startRun 重置。
 */
import { BALANCE } from "./balance";
import type { Rng } from "./rng";
import type { MapTheme, TerrainEffect, TileKind } from "./terrain";

export type TileTerrainEventKind =
  "lava-surge" | "frost-snap" | "miasma" | "rune-surge";

export type FieldTerrainEventKind =
  "flame-wall" | "minefield" | "supply-drop" | "meteor-rain" | "blight-pools";

export type TerrainEventKind = TileTerrainEventKind | FieldTerrainEventKind;

export const TILE_TERRAIN_EVENT_KINDS: readonly TileTerrainEventKind[] = [
  "lava-surge",
  "frost-snap",
  "miasma",
  "rune-surge",
];

export const FIELD_TERRAIN_EVENT_KINDS: readonly FieldTerrainEventKind[] = [
  "flame-wall",
  "minefield",
  "supply-drop",
  "meteor-rain",
  "blight-pools",
];

export function isTileTerrainEvent(
  kind: TerrainEventKind | null,
): kind is TileTerrainEventKind {
  return (
    kind !== null &&
    (TILE_TERRAIN_EVENT_KINDS as readonly string[]).includes(kind)
  );
}

export interface TerrainEventDef {
  kind: TerrainEventKind;
  /** tile = 强化地图图块；field = 临时场地危害/补给 */
  mode: "tile" | "field";
  title: string;
  subtitle: string;
  color: string;
  /** 危险地形（仅 tile 事件）：事件期间效果加剧，并作为脉冲发源地 */
  hazardTile?: TileKind;
  /** 增益地形：玩家站在这些格子上获得事件增益（field 事件为空） */
  boonTiles: readonly TileKind[];
  /** 增益短标签（HUD 显示，field 事件为空） */
  boonLabel: string;
  /** 增益完整说明（field 事件为空） */
  boonDesc: string;
  duration: number;
}

export interface TerrainBoon {
  active: boolean;
  label: string;
  /** 额外移速倍率 */
  speedMul: number;
  /** 额外冷却回复倍率 */
  cooldownMul: number;
  /** 受到伤害倍率（<1 为减伤） */
  damageTakenMul: number;
  /** 事件限时每秒回复最大生命比例（仅瘴气弥漫的净草复苏使用；常驻地形不回血） */
  regenPctPerSec: number;
}

export interface TerrainEventPulseSpec {
  /** 对怪物造成的脉冲伤害 */
  monsterDamage: number;
  /** 对站在危险地形上的玩家的脉冲伤害（符文事件为 0） */
  playerDamage: number;
  /** 脉冲波及危险地形周围的半径（格） */
  radius: number;
  /** 命中怪物附加减速比例（0 = 无） */
  slowPct: number;
  slowDur: number;
  /** 命中怪物附加持续伤害（dps） */
  dotDps: number;
  dotDur: number;
}

export const TERRAIN_EVENT_FIRST_TIME =
  BALANCE.terrainEvents.terrainEventFirstTime;
export const TERRAIN_EVENT_INTERVAL =
  BALANCE.terrainEvents.terrainEventInterval;
export const TERRAIN_EVENT_DURATION =
  BALANCE.terrainEvents.terrainEventDuration;
export const TERRAIN_EVENT_PULSE_INTERVAL =
  BALANCE.terrainEvents.terrainEventPulseInterval;
/** 脉冲扫描危险地形的玩家邻域半径（格） */
export const TERRAIN_EVENT_PULSE_SCAN_RADIUS =
  BALANCE.terrainEvents.terrainEventPulseScanRadius;

export const TERRAIN_EVENT_DEFS: Record<TerrainEventKind, TerrainEventDef> = {
  "lava-surge": {
    kind: "lava-surge",
    mode: "tile",
    title: "熔岩喷发",
    subtitle: "岩浆灼烧↑（怪物更甚）· 土路/木桥移速与冷却↑",
    color: "#ff8a3d",
    hazardTile: "lava",
    boonTiles: ["path", "bridge"],
    boonLabel: "余烬疾行",
    boonDesc: "土路/木桥移速 +10%、冷却回复 +18%",
    duration: TERRAIN_EVENT_DURATION,
  },
  "frost-snap": {
    kind: "frost-snap",
    mode: "tile",
    title: "寒霜侵袭",
    subtitle: "冰面减速加剧并冻伤 · 草丛减伤 20% 且冷却回复 ↑",
    color: "#9fe4ff",
    hazardTile: "ice",
    boonTiles: ["grass"],
    boonLabel: "霜草庇护",
    boonDesc: "草丛减伤 20%、冷却回复 +15%",
    duration: TERRAIN_EVENT_DURATION,
  },
  miasma: {
    kind: "miasma",
    mode: "tile",
    title: "瘴气弥漫",
    subtitle: "毒沼侵蚀加剧 · 草丛持续回复生命",
    color: "#9ee66e",
    hazardTile: "swamp",
    boonTiles: ["grass"],
    boonLabel: "净草复苏",
    boonDesc: "草丛每秒回复 1.5% 最大生命（仅瘴气事件期间）",
    duration: TERRAIN_EVENT_DURATION,
  },
  "rune-surge": {
    kind: "rune-surge",
    mode: "tile",
    title: "符文共鸣",
    subtitle: "符文脉冲伤敌 · 站上符文加速并快速回复冷却",
    color: "#f4ce62",
    hazardTile: "rune",
    boonTiles: ["rune"],
    boonLabel: "符文过载",
    boonDesc: "符文移速 +15%，与基础符文叠至冷却回复 ×1.6",
    duration: TERRAIN_EVENT_DURATION,
  },
  "flame-wall": {
    kind: "flame-wall",
    mode: "field",
    title: "烈焰栅栏",
    subtitle: "预警后燃起直线火墙 · 引怪入火可重创敌人（怪物更伤）",
    color: "#ff6038",
    boonTiles: [],
    boonLabel: "",
    boonDesc: "",
    duration: BALANCE.fieldEvents.flameWall.duration,
  },
  minefield: {
    kind: "minefield",
    mode: "field",
    title: "地雷阵",
    subtitle: "地面陆续布设可引爆地雷 · 引怪踩雷并触发连锁爆炸",
    color: "#ffb347",
    boonTiles: [],
    boonLabel: "",
    boonDesc: "",
    duration: BALANCE.fieldEvents.minefield.duration,
  },
  "supply-drop": {
    kind: "supply-drop",
    mode: "field",
    title: "空投补给",
    subtitle: "附近落下限时补给信标 · 靠近开启得金币与治疗宝珠",
    color: "#8ce0d0",
    boonTiles: [],
    boonLabel: "",
    boonDesc: "",
    duration: BALANCE.fieldEvents.supplyDrop.duration,
  },
  "meteor-rain": {
    kind: "meteor-rain",
    mode: "field",
    title: "陨石天降",
    subtitle: "大范围陨石连续轰击 · 预警圈内重创怪物并留下余烬灼烧",
    color: "#ff7a3d",
    boonTiles: [],
    boonLabel: "",
    boonDesc: "",
    duration: BALANCE.fieldEvents.meteorRain.duration,
  },
  "blight-pools": {
    kind: "blight-pools",
    mode: "field",
    title: "腐蚀毒池",
    subtitle: "周围涌现多片大范围腐蚀池 · 持续侵蚀并减速区域内目标",
    color: "#b678e8",
    boonTiles: [],
    boonLabel: "",
    boonDesc: "",
    duration: BALANCE.fieldEvents.blightPools.duration,
  },
};

export const TERRAIN_EVENT_PULSES: Record<
  TileTerrainEventKind,
  TerrainEventPulseSpec
> = BALANCE.terrainEventPulses;

const THEME_WEIGHTS: Record<MapTheme, Record<TileTerrainEventKind, number>> = {
  wilds: {
    "lava-surge": 1,
    "frost-snap": 1,
    miasma: 3,
    "rune-surge": 3,
  },
  dungeon: {
    "lava-surge": 2,
    "frost-snap": 2,
    miasma: 2,
    "rune-surge": 2,
  },
  forge: {
    "lava-surge": 5,
    "frost-snap": 1,
    miasma: 1,
    "rune-surge": 2,
  },
  frost: {
    "lava-surge": 1,
    "frost-snap": 5,
    miasma: 1,
    "rune-surge": 2,
  },
};

/** 临时场地事件权重保持低位，避免新事件挤占原有地形潮汐 */
const FIELD_EVENT_WEIGHTS: Record<FieldTerrainEventKind, number> = {
  "flame-wall": BALANCE.fieldEvents.flameWall.weight,
  minefield: BALANCE.fieldEvents.minefield.weight,
  "supply-drop": BALANCE.fieldEvents.supplyDrop.weight,
  "meteor-rain": BALANCE.fieldEvents.meteorRain.weight,
  "blight-pools": BALANCE.fieldEvents.blightPools.weight,
};

const ALL_EVENT_KINDS: readonly TerrainEventKind[] = [
  ...TILE_TERRAIN_EVENT_KINDS,
  ...FIELD_TERRAIN_EVENT_KINDS,
];

function eventWeight(theme: MapTheme, kind: TerrainEventKind): number {
  return isTileTerrainEvent(kind)
    ? THEME_WEIGHTS[theme][kind]
    : FIELD_EVENT_WEIGHTS[kind];
}

/** 按主题权重 + 场地事件低权重抽取地面事件，尽量避免与上一次重复 */
export function pickTerrainEvent(
  rng: Rng,
  theme: MapTheme,
  lastKind: TerrainEventKind | null = null,
): TerrainEventKind {
  let total = 0;
  for (const k of ALL_EVENT_KINDS) {
    if (k === lastKind) continue;
    total += eventWeight(theme, k);
  }
  let roll = rng.next() * total;
  for (const k of ALL_EVENT_KINDS) {
    if (k === lastKind) continue;
    roll -= eventWeight(theme, k);
    if (roll < 0) return k;
  }
  return ALL_EVENT_KINDS[ALL_EVENT_KINDS.length - 1] ?? "rune-surge";
}

/** 查询某地形在事件期间的玩家增益（未站在增益地形上返回 inactive） */
const INACTIVE_BOON: TerrainBoon = Object.freeze({
  active: false,
  label: "",
  speedMul: 1,
  cooldownMul: 1,
  damageTakenMul: 1,
  regenPctPerSec: 0,
});

function makeActiveBoon(
  def: TerrainEventDef,
  partial: Partial<Omit<TerrainBoon, "active" | "label">>,
): TerrainBoon {
  return Object.freeze({
    active: true,
    label: def.boonLabel,
    speedMul: partial.speedMul ?? 1,
    cooldownMul: partial.cooldownMul ?? 1,
    damageTakenMul: partial.damageTakenMul ?? 1,
    regenPctPerSec: partial.regenPctPerSec ?? 0,
  });
}

const EVENT_BOONS: Readonly<
  Partial<
    Record<
      TerrainEventKind,
      { tiles: ReadonlySet<TileKind>; boon: TerrainBoon }
    >
  >
> = {
  "lava-surge": {
    tiles: new Set(TERRAIN_EVENT_DEFS["lava-surge"].boonTiles),
    boon: makeActiveBoon(
      TERRAIN_EVENT_DEFS["lava-surge"],
      BALANCE.terrainEventBoons.lavaSurge,
    ),
  },
  "frost-snap": {
    tiles: new Set(TERRAIN_EVENT_DEFS["frost-snap"].boonTiles),
    boon: makeActiveBoon(
      TERRAIN_EVENT_DEFS["frost-snap"],
      BALANCE.terrainEventBoons.frostSnap,
    ),
  },
  miasma: {
    tiles: new Set(TERRAIN_EVENT_DEFS.miasma.boonTiles),
    boon: makeActiveBoon(
      TERRAIN_EVENT_DEFS.miasma,
      BALANCE.terrainEventBoons.miasma,
    ),
  },
  "rune-surge": {
    tiles: new Set(TERRAIN_EVENT_DEFS["rune-surge"].boonTiles),
    boon: makeActiveBoon(
      TERRAIN_EVENT_DEFS["rune-surge"],
      BALANCE.terrainEventBoons.runeSurge,
    ),
  },
};

/** 查询某地形在事件期间的玩家增益（预计算只读对象，未命中返回共享 inactive） */
export function terrainEventBoon(
  tileKind: TileKind,
  active: TerrainEventKind | null,
): TerrainBoon {
  if (!active) return INACTIVE_BOON;
  const entry = EVENT_BOONS[active];
  return entry && entry.tiles.has(tileKind) ? entry.boon : INACTIVE_BOON;
}

const EVENT_EFFECT_CACHE = new Map<string, TerrainEffect>();
const MAX_EVENT_EFFECT_CACHE = 2048;

/** 把地形事件效果叠加到基础地形效果上（结果缓存并冻结，热路径不重复分配） */
export function terrainEventEffect(
  base: TerrainEffect,
  active: TerrainEventKind | null,
  boss = false,
  monster = false,
): TerrainEffect {
  if (!active || !isTileTerrainEvent(active)) return base;
  const def = TERRAIN_EVENT_DEFS[active];
  if (!def.hazardTile) return base;
  const key = `${base.kind}:${base.speedMul}:${base.dot}:${base.blocked}:${active}:${boss}:${monster}`;
  const cached = EVENT_EFFECT_CACHE.get(key);
  if (cached) return cached;

  const isHazard = base.kind === def.hazardTile;
  const boon = monster ? INACTIVE_BOON : terrainEventBoon(base.kind, active);
  if (!isHazard && !boon.active) return base;
  const out: TerrainEffect = { ...base };
  if (isHazard) {
    switch (active) {
      case "lava-surge":
        out.dot = base.dot * (monster ? (boss ? 2 : 3) : boss ? 1.35 : 1.5);
        break;
      case "frost-snap":
        if (base.speedMul < 1) {
          out.speedMul =
            base.speedMul * (monster ? (boss ? 0.85 : 0.75) : 0.85);
        }
        out.dot = base.dot + (monster ? (boss ? 1 : 3) : boss ? 0.5 : 1);
        break;
      case "miasma":
        out.dot = base.dot * (monster ? (boss ? 1.8 : 2.5) : boss ? 1.25 : 1.5);
        if (base.speedMul < 1) {
          out.speedMul = base.speedMul * (monster ? (boss ? 0.9 : 0.8) : 0.9);
        }
        break;
      case "rune-surge":
        break;
    }
  }
  if (boon.active) {
    out.speedMul = base.speedMul * boon.speedMul;
  }
  Object.freeze(out);
  if (EVENT_EFFECT_CACHE.size < MAX_EVENT_EFFECT_CACHE) {
    EVENT_EFFECT_CACHE.set(key, out);
  }
  return out;
}

/** 站在符文/事件增益地形上（及符文共鸣期间）技能冷却回复倍率 */
export function terrainCooldownRecoveryMul(
  tileKind: TileKind,
  active: TerrainEventKind | null,
): number {
  const runeBase = tileKind === "rune" ? 1.25 : 1;
  const boon = terrainEventBoon(tileKind, active);
  return runeBase * (boon.active ? boon.cooldownMul : 1);
}

export interface TerrainEventState {
  active: TerrainEventKind | null;
  remaining: number;
  nextIn: number;
  lastKind: TerrainEventKind | null;
  pulseTimer: number;
}

export function createTerrainEventState(): TerrainEventState {
  return {
    active: null,
    remaining: 0,
    nextIn: TERRAIN_EVENT_FIRST_TIME,
    lastKind: null,
    pulseTimer: TERRAIN_EVENT_PULSE_INTERVAL,
  };
}

/** 推进地形事件计时；新事件触发时返回事件类型，否则返回 null */
export function stepTerrainEvent(
  state: TerrainEventState,
  dt: number,
  rng: Rng,
  theme: MapTheme,
): TerrainEventKind | null {
  if (dt <= 0) return null;
  if (state.active) {
    state.remaining -= dt;
    if (state.remaining <= 0) {
      state.active = null;
      state.remaining = 0;
      state.pulseTimer = TERRAIN_EVENT_PULSE_INTERVAL;
    }
  }
  state.nextIn -= dt;
  if (state.nextIn > 0) return null;
  const kind = pickTerrainEvent(rng, theme, state.lastKind);
  state.active = kind;
  state.remaining = TERRAIN_EVENT_DEFS[kind].duration;
  state.lastKind = kind;
  state.nextIn = TERRAIN_EVENT_INTERVAL;
  state.pulseTimer = TERRAIN_EVENT_PULSE_INTERVAL;
  return kind;
}

/** 提前结束当前事件（如空投补给被拾取/过期），不影响下一次事件倒计时 */
export function endTerrainEvent(state: TerrainEventState): void {
  state.active = null;
  state.remaining = 0;
  state.pulseTimer = TERRAIN_EVENT_PULSE_INTERVAL;
}

/** 推进事件脉冲计时；到点返回 true（仅 tile 事件执行一次地形脉冲） */
export function stepTerrainPulse(
  state: TerrainEventState,
  dt: number,
): boolean {
  if (!state.active || !isTileTerrainEvent(state.active) || dt <= 0)
    return false;
  state.pulseTimer -= dt;
  if (state.pulseTimer > 0) return false;
  state.pulseTimer += TERRAIN_EVENT_PULSE_INTERVAL;
  if (state.pulseTimer <= 0) state.pulseTimer = TERRAIN_EVENT_PULSE_INTERVAL;
  return true;
}

/** 地面事件期间的环境粒子预设与配色 */
export function terrainEventParticle(kind: TerrainEventKind): {
  preset: "ember" | "ice" | "smoke" | "spark";
  color: number;
} {
  switch (kind) {
    case "lava-surge":
      return { preset: "ember", color: 0xff8a3d };
    case "frost-snap":
      return { preset: "ice", color: 0x9fe4ff };
    case "miasma":
      return { preset: "smoke", color: 0x8bbf5a };
    case "rune-surge":
      return { preset: "spark", color: 0xf4ce62 };
    case "flame-wall":
      return { preset: "ember", color: 0xff6038 };
    case "minefield":
      return { preset: "spark", color: 0xffb347 };
    case "supply-drop":
      return { preset: "spark", color: 0x8ce0d0 };
    case "meteor-rain":
      return { preset: "ember", color: 0xff7a3d };
    case "blight-pools":
      return { preset: "smoke", color: 0xb678e8 };
  }
}
