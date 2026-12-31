import { describe, expect, it } from "vitest";
import { Rng } from "./rng";
import { parseMap, terrainEffectAt, type RawMap } from "./terrain";
import {
  TERRAIN_EVENT_DEFS,
  TERRAIN_EVENT_DURATION,
  TERRAIN_EVENT_FIRST_TIME,
  TERRAIN_EVENT_INTERVAL,
  TERRAIN_EVENT_PULSES,
  TERRAIN_EVENT_PULSE_INTERVAL,
  TILE_TERRAIN_EVENT_KINDS,
  createTerrainEventState,
  endTerrainEvent,
  isTileTerrainEvent,
  pickTerrainEvent,
  stepTerrainEvent,
  stepTerrainPulse,
  terrainCooldownRecoveryMul,
  terrainEventBoon,
  terrainEventEffect,
  terrainEventParticle,
  type TerrainEventKind,
} from "./terrainEvents";

const RAW: RawMap = {
  id: "te",
  name: "地形事件测试",
  rows: [
    "##########",
    "#........#",
    "#........#",
    "#....~~..#",
    "#....II..#",
    "#....SS..#",
    "#....RR..#",
    "#...GG...#",
    "#...DD...#",
    "##########",
  ],
  spawn: [2, 2],
};

describe("地形事件纯逻辑", () => {
  it("事件定义完整且不连续重复同一事件", () => {
    const rng = new Rng(42);
    const seen = new Set<TerrainEventKind>();
    let last: TerrainEventKind | null = "miasma";
    for (let i = 0; i < 600; i++) {
      const k = pickTerrainEvent(rng, "wilds", last);
      expect(k).not.toBe(last);
      last = k;
      const def = TERRAIN_EVENT_DEFS[k];
      expect(def.title.length).toBeGreaterThan(0);
      expect(def.subtitle.length).toBeGreaterThan(0);
      if (isTileTerrainEvent(k)) {
        expect(def.mode).toBe("tile");
        expect(def.boonLabel.length).toBeGreaterThan(0);
        expect(def.boonDesc.length).toBeGreaterThan(0);
        expect(def.boonTiles.length).toBeGreaterThan(0);
        expect(def.duration).toBe(TERRAIN_EVENT_DURATION);
      } else {
        expect(def.mode).toBe("field");
        expect(def.boonTiles.length).toBe(0);
        expect(def.duration).toBeGreaterThan(0);
      }
      seen.add(k);
    }
    expect(seen.size).toBe(9);
    expect(TILE_TERRAIN_EVENT_KINDS.length).toBe(4);
  });

  it("主题权重偏向对应地形事件，多样场地事件合计占合理份额", () => {
    const rng = new Rng(7);
    let forgeLava = 0;
    let forgeFrost = 0;
    let field = 0;
    let tile = 0;
    const total = 800;
    let last: TerrainEventKind | null = null;
    for (let i = 0; i < total; i++) {
      const k = pickTerrainEvent(rng, "forge", last);
      last = k;
      if (k === "lava-surge") forgeLava++;
      if (k === "frost-snap") forgeFrost++;
      if (isTileTerrainEvent(k)) tile++;
      else field++;
    }
    expect(forgeLava).toBeGreaterThan(forgeFrost * 2);
    expect(field).toBeGreaterThan(total * 0.25);
    expect(field).toBeLessThan(total * 0.5);
    expect(tile).toBeGreaterThan(field);

    let frostIce = 0;
    let frostLava = 0;
    let lastFrost: TerrainEventKind | null = null;
    for (let i = 0; i < total; i++) {
      const k = pickTerrainEvent(rng, "frost", lastFrost);
      lastFrost = k;
      if (k === "frost-snap") frostIce++;
      if (k === "lava-surge") frostLava++;
    }
    expect(frostIce).toBeGreaterThan(frostLava * 2);
  });

  it("危险地形只影响对应地形，对怪物加成更高，玩家享受增益地形移速", () => {
    const map = parseMap(RAW);
    const lava = terrainEffectAt(map, 5.5, 3.5);
    const ice = terrainEffectAt(map, 5.5, 4.5);
    const swamp = terrainEffectAt(map, 5.5, 5.5);
    const rune = terrainEffectAt(map, 5.5, 6.5);
    const grass = terrainEffectAt(map, 4.5, 7.5);
    const path = terrainEffectAt(map, 4.5, 8.5);

    // 熔岩：玩家小幅加剧，怪物大幅加剧；Boss 更抗
    const lavaPlayer = terrainEventEffect(lava, "lava-surge");
    expect(lavaPlayer.dot).toBeCloseTo(lava.dot * 1.5);
    const lavaMonster = terrainEventEffect(lava, "lava-surge", false, true);
    expect(lavaMonster.dot).toBeCloseTo(lava.dot * 3);
    const lavaBossBase = terrainEffectAt(map, 5.5, 3.5, true);
    const lavaBoss = terrainEventEffect(lavaBossBase, "lava-surge", true, true);
    expect(lavaBoss.dot).toBeCloseTo(4 * 2);
    expect(terrainEventEffect(ice, "lava-surge")).toBe(ice);
    expect(terrainEventEffect(ice, "lava-surge", false, true)).toBe(ice);

    // 冰面：玩家减速 + 轻微冻伤，怪物减速更重 + 更高冻伤；Boss 免疫减速
    const icePlayer = terrainEventEffect(ice, "frost-snap");
    expect(icePlayer.speedMul).toBeCloseTo(ice.speedMul * 0.85);
    expect(icePlayer.dot).toBe(1);
    const iceMonster = terrainEventEffect(ice, "frost-snap", false, true);
    expect(iceMonster.speedMul).toBeCloseTo(ice.speedMul * 0.75);
    expect(iceMonster.dot).toBe(3);
    const iceBoss = terrainEffectAt(map, 5.5, 4.5, true);
    expect(terrainEventEffect(iceBoss, "frost-snap", true, true).speedMul).toBe(
      1,
    );
    expect(terrainEventEffect(iceBoss, "frost-snap", true, true).dot).toBe(1);

    // 毒沼：玩家温和加剧，怪物伤害与减速更重
    const miasmaPlayer = terrainEventEffect(swamp, "miasma");
    expect(miasmaPlayer.dot).toBeCloseTo(swamp.dot * 1.5);
    expect(miasmaPlayer.speedMul).toBeCloseTo(swamp.speedMul * 0.9);
    const miasmaMonster = terrainEventEffect(swamp, "miasma", false, true);
    expect(miasmaMonster.dot).toBeCloseTo(swamp.dot * 2.5);
    expect(miasmaMonster.speedMul).toBeCloseTo(swamp.speedMul * 0.8);

    // 符文共鸣：玩家获得移速增益，怪物不享受增益；土路/木桥获得余烬疾行
    const runePlayer = terrainEventEffect(rune, "rune-surge");
    expect(runePlayer.speedMul).toBeCloseTo(rune.speedMul * 1.15);
    const runeMonster = terrainEventEffect(rune, "rune-surge", false, true);
    expect(runeMonster.speedMul).toBeCloseTo(rune.speedMul);
    const pathBoon = terrainEventEffect(path, "lava-surge");
    expect(pathBoon.speedMul).toBeCloseTo(path.speedMul * 1.1);
    const pathMonster = terrainEventEffect(path, "lava-surge", false, true);
    expect(pathMonster.speedMul).toBeCloseTo(path.speedMul);
    expect(terrainEventEffect(grass, "lava-surge")).toBe(grass);
    // 临时场地事件不改写图块效果/增益
    expect(terrainEventEffect(lava, "flame-wall")).toBe(lava);
    expect(terrainEventEffect(ice, "supply-drop", false, true)).toBe(ice);
    expect(terrainEventBoon("grass", "minefield").active).toBe(false);
    expect(terrainEventBoon("rune", "supply-drop").active).toBe(false);
    expect(terrainCooldownRecoveryMul("rune", "flame-wall")).toBeCloseTo(1.25);
  });

  it("增益地形查询：各事件提供不同减伤 / 冷却 / 移速，瘴气事件草丛限时回血", () => {
    const off = terrainEventBoon("grass", null);
    expect(off.active).toBe(false);
    expect(off.damageTakenMul).toBe(1);

    const wrong = terrainEventBoon("floor", "rune-surge");
    expect(wrong.active).toBe(false);

    const pathBoon = terrainEventBoon("path", "lava-surge");
    expect(pathBoon.active).toBe(true);
    expect(pathBoon.label).toBe("余烬疾行");
    expect(pathBoon.speedMul).toBeCloseTo(1.1);
    expect(pathBoon.cooldownMul).toBeCloseTo(1.18);
    expect(terrainEventBoon("bridge", "lava-surge").active).toBe(true);

    const frostGrass = terrainEventBoon("grass", "frost-snap");
    expect(frostGrass.active).toBe(true);
    expect(frostGrass.damageTakenMul).toBeCloseTo(0.8);
    expect(frostGrass.cooldownMul).toBeCloseTo(1.15);

    const miasmaGrass = terrainEventBoon("grass", "miasma");
    expect(miasmaGrass.active).toBe(true);
    expect(miasmaGrass.regenPctPerSec).toBeCloseTo(0.015);
    expect(miasmaGrass.damageTakenMul).toBe(1);
    expect(terrainEventBoon("grass", null).regenPctPerSec).toBe(0);

    const runeBoon = terrainEventBoon("rune", "rune-surge");
    expect(runeBoon.active).toBe(true);
    expect(runeBoon.speedMul).toBeCloseTo(1.15);
    expect(runeBoon.cooldownMul).toBeCloseTo(1.28);
  });

  it("冷却回复倍率：基础符文 1.25，与事件增益相乘", () => {
    expect(terrainCooldownRecoveryMul("floor", null)).toBe(1);
    expect(terrainCooldownRecoveryMul("rune", null)).toBeCloseTo(1.25);
    expect(terrainCooldownRecoveryMul("rune", "rune-surge")).toBeCloseTo(1.6);
    expect(terrainCooldownRecoveryMul("rune", "miasma")).toBeCloseTo(1.25);
    expect(terrainCooldownRecoveryMul("path", "lava-surge")).toBeCloseTo(1.18);
    expect(terrainCooldownRecoveryMul("grass", "frost-snap")).toBeCloseTo(1.15);
    expect(terrainCooldownRecoveryMul("grass", "miasma")).toBe(1);
  });

  it("事件脉冲规格：全部 tile 事件都能伤害怪物，玩家仅危险地形被波及", () => {
    for (const kind of TILE_TERRAIN_EVENT_KINDS) {
      const spec = TERRAIN_EVENT_PULSES[kind];
      expect(spec.monsterDamage).toBeGreaterThan(0);
      expect(spec.radius).toBeGreaterThan(1);
      expect(spec.playerDamage).toBeGreaterThanOrEqual(0);
    }
    expect(TERRAIN_EVENT_PULSES["rune-surge"].playerDamage).toBe(0);
    expect(TERRAIN_EVENT_PULSES["lava-surge"].monsterDamage).toBeGreaterThan(
      TERRAIN_EVENT_PULSES["lava-surge"].playerDamage,
    );
    expect(TERRAIN_EVENT_PULSES["frost-snap"].slowPct).toBeGreaterThan(0);
    expect(TERRAIN_EVENT_PULSES.miasma.dotDps).toBeGreaterThan(0);
  });

  it("状态机按 45 秒总间隔推进，事件到期自动结束并支持周期脉冲", () => {
    const rng = new Rng(123);
    const state = createTerrainEventState();
    expect(TERRAIN_EVENT_INTERVAL).toBe(45);
    expect(state.nextIn).toBe(TERRAIN_EVENT_FIRST_TIME);
    expect(state.pulseTimer).toBe(TERRAIN_EVENT_PULSE_INTERVAL);
    expect(stepTerrainPulse(state, 10)).toBe(false);
    expect(
      stepTerrainEvent(state, TERRAIN_EVENT_FIRST_TIME - 1, rng, "wilds"),
    ).toBeNull();
    const started = stepTerrainEvent(state, 1, rng, "wilds");
    expect(started).not.toBeNull();
    if (!started) throw new Error("事件未触发");
    expect(state.active).toBe(started);
    expect(state.remaining).toBeCloseTo(TERRAIN_EVENT_DEFS[started].duration);
    expect(state.nextIn).toBeCloseTo(TERRAIN_EVENT_INTERVAL);
    expect(state.pulseTimer).toBeCloseTo(TERRAIN_EVENT_PULSE_INTERVAL);

    // 场地事件不执行地形脉冲；tile 事件才按脉冲间隔返回 true
    const pulseState = createTerrainEventState();
    pulseState.active = "flame-wall";
    expect(stepTerrainPulse(pulseState, 10)).toBe(false);
    pulseState.active = "lava-surge";
    expect(
      stepTerrainPulse(pulseState, TERRAIN_EVENT_PULSE_INTERVAL - 0.1),
    ).toBe(false);
    expect(stepTerrainPulse(pulseState, 0.11)).toBe(true);
    expect(pulseState.pulseTimer).toBeGreaterThan(
      TERRAIN_EVENT_PULSE_INTERVAL - 0.05,
    );
    expect(pulseState.pulseTimer).toBeLessThanOrEqual(
      TERRAIN_EVENT_PULSE_INTERVAL,
    );

    expect(
      stepTerrainEvent(state, TERRAIN_EVENT_DURATION + 0.1, rng, "wilds"),
    ).toBeNull();
    expect(state.active).toBeNull();
    expect(state.remaining).toBe(0);
    expect(state.pulseTimer).toBe(TERRAIN_EVENT_PULSE_INTERVAL);

    // 提前结束当前事件（补给被拾取/过期）不影响下一次事件倒计时
    const nextBefore = state.nextIn;
    state.active = "supply-drop";
    state.remaining = 5;
    endTerrainEvent(state);
    expect(state.active).toBeNull();
    expect(state.remaining).toBe(0);
    expect(state.nextIn).toBe(nextBefore);
    expect(state.pulseTimer).toBe(TERRAIN_EVENT_PULSE_INTERVAL);
  });

  it("事件粒子预设与配色覆盖全部事件", () => {
    for (const kind of Object.keys(TERRAIN_EVENT_DEFS) as Array<
      keyof typeof TERRAIN_EVENT_DEFS
    >) {
      const p = terrainEventParticle(kind);
      expect(p.preset.length).toBeGreaterThan(0);
      expect(p.color).toBeGreaterThan(0);
    }
  });
});
