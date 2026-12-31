/**
 * 主场景：等距投影渲染 + 割草战斗编排。
 * 逻辑规则在 core/ 中；这里负责把模拟结果同步到 Phaser 精灵与 DOM UI。
 */
import { BALANCE } from "../core/balance";
import Phaser from "phaser";
import {
  ISO_K,
  depthOf,
  screenDirToWorld,
  worldDirToScreen,
  type Vec2,
} from "../core/iso";
import {
  JOYSTICK_DEADZONE_PX,
  JOYSTICK_MAX_RADIUS_PX,
  PAGE_SCALE,
  cameraZoomForViewport,
  writeJoystickInput,
  type JoystickInput,
} from "../core/viewport";
import {
  RUNE_SPEED_MUL,
  blocksProjectile,
  clampMapX,
  clampMapY,
  houseChestTierFor,
  inPlayableBounds,
  listStructuresInRect,
  structureContainsPoint,
  terrainEffectAt,
  tileAt,
  type GameMap,
  type MapTheme,
  type TerrainEffect,
  type TileKind,
} from "../core/terrain";
import {
  TERRAIN_EVENT_DEFS,
  TERRAIN_EVENT_PULSES,
  TERRAIN_EVENT_PULSE_SCAN_RADIUS,
  createTerrainEventState,
  endTerrainEvent,
  isTileTerrainEvent,
  stepTerrainEvent,
  stepTerrainPulse,
  terrainCooldownRecoveryMul,
  terrainEventBoon,
  terrainEventEffect,
  terrainEventParticle,
  type TerrainBoon,
  type TerrainEventState,
  type TileTerrainEventKind,
} from "../core/terrainEvents";
import {
  BLIGHT_DOT_DPS,
  BLIGHT_DOT_DURATION,
  BLIGHT_MONSTER_DAMAGE,
  BLIGHT_PLAYER_DAMAGE,
  BLIGHT_POOL_COUNT,
  BLIGHT_POOL_LIFE,
  BLIGHT_RADIUS,
  BLIGHT_SLOW_DURATION,
  BLIGHT_SLOW_PCT,
  BLIGHT_SPAWN_MAX_DIST,
  BLIGHT_SPAWN_MIN_DIST,
  FLAME_WALL_BURN_TIME,
  FLAME_WALL_DOT_DPS,
  FLAME_WALL_DOT_DURATION,
  FLAME_WALL_MONSTER_DAMAGE,
  FLAME_WALL_PLAYER_DAMAGE,
  FLAME_WALL_TICK_INTERVAL,
  FLAME_WALL_WARN_TIME,
  METEOR_DOT_DPS,
  METEOR_DOT_DURATION,
  METEOR_KNOCKBACK,
  METEOR_MONSTER_DAMAGE,
  METEOR_PLAYER_DAMAGE,
  METEOR_RADIUS,
  METEOR_SPAWN_INTERVAL,
  METEOR_SPAWN_MAX_DIST,
  METEOR_SPAWN_MIN_DIST,
  METEOR_WARN_TIME,
  MINE_ARM_DELAY,
  MINE_BLAST_RADIUS,
  MINE_KNOCKBACK,
  MINE_MAX_ACTIVE,
  MINE_MONSTER_DAMAGE,
  MINE_PLAYER_DAMAGE,
  MINE_SPAWN_INTERVAL,
  MINE_SPAWN_MAX_DIST,
  MINE_SPAWN_MIN_DIST,
  SUPPLY_LAND_DELAY,
  SUPPLY_LIFETIME,
  SUPPLY_PICKUP_RADIUS,
  SUPPLY_SPAWN_MAX_DIST,
  SUPPLY_SPAWN_MIN_DIST,
  flameWallLayout,
  insideBlightPool,
  insideFlameWall,
  mineCanSpreadChain,
  mineCanTrigger,
  pickSpotAround,
  resetBlightPool,
  resetMeteorStrike,
  resetMineState,
  rollSupplyReward,
  scheduleMineChain,
  stepBlightPool,
  stepMeteorStrike,
  stepMineState,
  type BlightPoolState,
  type FlameWallLayout,
  type MeteorStrikeState,
  type MineState,
} from "../core/fieldEvents";
import {
  firstProjectileBlockPoint,
  firstProjectileBlockT,
  hasProjectileLineOfSight,
  isBlockedAt,
  moveWithCollision,
  segmentCircleFirstHit,
} from "../core/collision";
import { FlowField } from "../core/flowField";
type BossSpecShape = ReturnType<typeof bossSpecForSpawn>;
import {
  CLASSES,
  classSkillBackJumpDistance,
  comboDamageMultiplier,
  gainResource,
  type BulletVisual,
  type ClassId,
} from "../core/classes";
import { getEnemy, type EnemyDef, type EnemyKindId } from "../core/enemies";
import {
  RELIC_DEFS,
  applyHourglassCooldown,
  chestRewardFor,
  grantRelic,
  greedPickupMul,
  hasRelic,
  magnetCoreDamage,
  ownedRelicList,
  relicCritHealAmount,
  relicDamageMul,
  relicHourglassOnDashHit,
  relicOnCoinPicked,
  relicOnKill,
  relicOnPlayerDamaged,
  relicPrismExtra,
  relicShadowCloakTrail,
  relicSkillCastProc,
  relicStars,
  stepRelicTimers,
  stormRingBaseDamage,
  stormRingDamageMul,
  tryImmortalSigil,
  type RelicOffer,
  type ChestTier,
} from "../core/relics";
import {
  chestOfferCardId,
  chestOfferTitle,
  rollChestOffers,
  type ChestOffer,
} from "../core/chest";
import {
  BOSS_ENDLESS_INTERVAL,
  BOSS_FIRST_TIME,
  BOSS_INTERVAL,
  VICTORY_BOSS_KILLS,
  bossKindForIndex,
  bossMoveSpeedMul,
  bossSpecForSpawn,
  createBossActionBuffer,
  createBossBrain,
  getBossDef,
  shouldOfferRunEnd,
  stepBossBrain,
  type BossAction,
  type BossBrain,
  type BossKindId,
} from "../core/boss";
import {
  archerAimDirection,
  gargoylePetrifyDamageMul,
  hookPullDisplacement,
  nightwingOrbitDirection,
  pickSummonOffsets,
  radialShotVelocity,
  resolveCastPoint,
  selectMedicTargets,
  shieldFrontDamageMul,
  stepBomberAi,
  stepDiveAi,
  stepHazardPulse,
  stepTimedSkillAi,
  type BomberAiResult,
  type TimedAiResult,
  type TimedAiStateLike,
  type TimedSkillSpec,
} from "../core/enemyAbilities";
import {
  MINI_BOSS_DAMAGE_MUL,
  MINI_BOSS_FIRST_TIME,
  MINI_BOSS_HP_MUL,
  MINI_BOSS_INTERVAL,
  MINI_BOSS_RADIUS_MUL,
  MINI_BOSS_REROLL_REWARD,
  MINI_BOSS_SCALE,
  MINI_BOSS_XP,
  SPLIT_CHILD_COUNT,
  SPLIT_CHILD_HP_PCT,
  SPLIT_CHILD_SCALE,
  VOLATILE_DAMAGE_MUL,
  VOLATILE_FUSE_TIME,
  VOLATILE_RADIUS,
  getEliteAffix,
  makeEliteRoll,
  FIRST_WAVE_ENEMY_IDS,
  miniBossAffixAt,
  pickEnemyKind,
  rollElite,
  FIRST_WAVE_ENEMY_SPAWN,
  SPAWN_INITIAL_BUDGET,
  SPAWN_TICK_INTERVAL,
  bossAliveSpawnRateMul,
  spawnTuning,
  stepSpawnBudget,
  type EliteAffix,
  type EliteRoll,
} from "../core/spawn";
import {
  CHARGER_CHARGE_SPEED_MUL,
  CHARGER_TRIGGER_DIST,
  SPITTER_SHOT_INTERVAL,
  SPITTER_SHOT_LIFE,
  SPITTER_SHOT_RADIUS,
  SPITTER_SHOT_SPEED,
  fleeDirection,
  spitterMoveDirection,
  spitterShouldFire,
  stepChargerAi,
  type ChargerPhase,
} from "../core/enemyAi";
import {
  EVENT_DEFS,
  EVENT_FIRST_TIME,
  EVENT_INTERVAL,
  RING_SIEGE_RADIUS,
  TREASURE_HP_MUL,
  TREASURE_IMP_LIFETIME,
  TREASURE_IMP_SPEED_MUL,
  TREASURE_IMP_XP,
  pickEliteDuo,
  pickEventKind,
  ringSiegeCount,
  ringSiegePoints,
  treasureImpCount,
  type EventWaveKind,
} from "../core/events";
import {
  AWAKEN_CONE_RING_DAMAGE_MUL,
  AWAKEN_CONE_RING_RADIUS_MUL,
  AWAKEN_HUNTER_SIDE_DAMAGE_MUL,
  AWAKEN_HUNTER_SIDE_SPREAD,
  AWAKEN_MAGE_MAIN_AOE_MUL,
  AWAKEN_MAGE_SIDE_AOE_MUL,
  AWAKEN_MAGE_SIDE_COUNT,
  AWAKEN_MAGE_SIDE_DAMAGE_MUL,
  AWAKEN_NOVA_RING_BULLET_DAMAGE_MUL,
  AWAKEN_NOVA_RING_BULLET_LIFE,
  AWAKEN_NOVA_RING_BULLET_SPEED,
  AWAKEN_PALADIN_ZONE_DAMAGE_MUL,
  AWAKEN_PALADIN_ZONE_DURATION,
  AWAKEN_PALADIN_ZONE_RADIUS,
  AWAKEN_PRIEST_AOE_RADIUS,
  AWAKEN_SHAMAN_CHAIN_BOUNCES,
  AWAKEN_SHAMAN_CHAIN_DAMAGE_MUL,
  AWAKEN_STRIKE_CRIT_BONUS,
  AWAKEN_STRIKE_EXTRA_DAMAGE_MUL,
  AWAKEN_STRIKE_EXTRA_RANGE,
  isAwakened,
  learnableBeamSpec,
  learnableCallSpec,
  learnableConeSpec,
  learnableDashSpec,
  learnableNovaSpec,
  learnableOrbitSpec,
  learnableProjectileSpec,
  learnableShieldSpec,
  learnableStrikeSpec,
  strikeAcquireRangeOf,
  masteryDamageMul,
  masteryLevel,
  masterySkillCardId,
  masteryStartCardId,
  startAwakenDamageScale,
} from "../core/mastery";
import {
  getLearnableSkill,
  novaAllowsEmptyCast,
  pickBurstTarget,
  skillCooldownTotal,
  type LearnableSkillDef,
} from "../core/skills";
import {
  COMBO_WINDOW,
  DASH_COOLDOWN,
  ROGUE_BLADE_STORM_FIRST_TICK_DELAY,
  ROGUE_BLADE_STORM_RADIUS,
  ULT_MAGE_RADIUS,
  ULT_MAGE_SLOW_DURATION,
  ULT_MAGE_SLOW_PCT,
  ULT_MAGE_TICK_INTERVAL,
  ULT_PRIEST_PLAGUE_DOT_DURATION,
  ULT_PRIEST_PLAGUE_LIFESTEAL_PCT,
  ultPriestPlagueImpactDamage,
  ULT_PRIEST_PLAGUE_RADIUS,
  ULT_WARRIOR_SHIELD_PCT,
  ULT_WARRIOR_SLOW_DURATION,
  ULT_WARRIOR_SLOW_PCT,
  ULT_WARRIOR_SLOW_RADIUS,
  PRIEST_FINISHER_HEAL_PCT,
  PRIEST_FINISHER_SHIELD_PCT,
  addXp,
  applyDamage,
  applyPlayerSlow,
  armPerfectDodge,
  armPostStealthEvasion,
  canAutoCastFinisher,
  canPayEnergy,
  canPayMana,
  basicAttackDamageMul,
  applyBasicAttackLifesteal,
  bloodEdgeHealDamagePct,
  comboBonus,
  comboMilestone,
  consumeEarthShieldOnHit,
  consumeGuaranteedCrit,
  createRun,
  disarmPerfectDodge,
  finisherFlashRatio,
  grantRerolls,
  grantShield,
  grantUltShield,
  hasEarthShield,
  isChannelingUlt,
  isChannelingSkill,
  isClassSkillChargeShield,
  armFelEmpower,
  consumeFelEmpower,
  damageReflectAmount,
  grantDamageReflect,
  rogueBladeStormTickDamage,
  tickMonkUltDrinkInPlace,
  tickRogueBladeStorm,
  tickUltAndShieldTimers,
  ultMageTickDamage,
  ultPriestPlagueDps,
  heal,
  isUltInvulnerable,
  manaRegenOf,
  monkUltReflectDamage,
  noteClassSkillPlayerHit,
  paladinBasicAttackManaGain,
  demonHunterBasicAttackManaGain,
  parseRunSeedParam,
  payEnergy,
  payMana,
  payRage,
  rageFromDamageTaken,
  randomRunSeed,
  refreshRuneSpeedBuff,
  moveSpeedOf,
  regenEnergy,
  regenMana,
  regenRage,
  startClassSkill,
  tickClassSkill,
  tickFinisherCooldown,
  triggerAutoFinisher,
  registerKill,
  resolvePerfectDodge,
  rollEvasion,
  rollMeleeEvasion,
  skillBaseDamage,
  skillEnergyCostOf,
  skillManaCostOf,
  skillRageCostOf,
  skillRageGainOf,
  spendReroll,
  startSkillCooldownOf,
  tickCombatBuffs,
  tickPerfectDodge,
  DASH_INVULN_DURATION,
  ultCritBonus,
  ultCooldownRecoveryMul,
  ultDamageMul,
  ultRegenPerSec,
  updateCombo,
  type RunState,
} from "../core/run";
import {
  afterTalentDamageRoll,
  applyDemonHunterKillTalents,
  applyMonkComboHeal,
  applySurgeOfLight,
  armLoneWolf,
  armNightstalker,
  beginTalentDamageRoll,
  bloodCrazeHealAmount,
  consumeClearcasting,
  consumeLockAndLoad,
  consumeLoneWolf,
  consumeSniperTraining,
  consumeVengeanceShock,
  lockAndLoadReady,
  refreshLockAndLoad,
  refreshSpiritTap,
  sealOfCommandProc,
  secondWindHealAmount,
  spiritTapManaGain,
  stackFlurry,
  stackVengeance,
  surgeOfLightProc,
  tryArdentDefender,
  tryProcClearcasting,
  tryReckoningProc,
  trySecondWind,
  tryShatterCooldown,
  trySpiritOfRedemption,
  updateStandStill,
  vengeanceReady,
} from "../core/talents";
import {
  HEAL_ORB_HEAL_PCT,
  MAGNET_ORB_VALUE,
  acquireSpecialOrbSlot,
  magnetizeAllCoins,
  rollHealOrbDrops,
  shouldAttractCoin,
  BASE_PICKUP_RADIUS,
  FRENZY_ORB_DURATION,
  STORM_ORB_RADIUS,
  frenzyCooldownRecoveryMul,
  rollBonusOrbDrop,
  rollChestDrop,
  rollMagnetOrbDrop,
  stormOrbBaseDamage,
} from "../core/loot";
import { damageBreakdown, recordDamage } from "../core/stats";
import {
  applyRunResultToMeta,
  createDefaultMeta,
  formatMetaSummary,
  loadMetaSave,
  persistMetaSave,
  walletGoldForRun,
  type MetaSave,
  type StorageLike,
} from "../core/meta";
import {
  pickCard,
  pickChestCard,
  rollCards,
  type CardDef,
} from "../core/cards";
import {
  BOUNCE_DAMAGE_MUL,
  BOUNCE_LIFE,
  BOUNCE_RANGE,
  CHAIN_BOLT_VISUAL_LIFE,
  CHAIN_LIGHTNING_BASE_DAMAGE,
  CHAIN_LIGHTNING_MAX_TARGETS,
  CHAIN_LIGHTNING_RANGE,
  CORPSE_EXPLOSION_DAMAGE_BASE,
  CORPSE_EXPLOSION_RADIUS,
  MAX_CORPSE_CHAIN_DEPTH,
  chainHopDamage,
  clampProcChance,
  findNearestUnvisitedTarget,
} from "../core/mechanics";
import {
  DOT_SPREAD_MAX_TARGETS,
  isSameActiveTarget,
  zoneFirstTickDelay,
  freezeDurationForTarget,
  canAutoCastStartSkill,
  canSpreadDotDepth,
  computeBloodEdgeBuff,
  computeSliceBuff,
  bloodEdgeHealDamage,
  pickStartSkillTarget,
  executeDamageMultiplier,
  mergeSlowState,
  resolveCombatTargets,
  rollDamage,
  splashDamageRatio,
  createDotSourceSlots,
  resetDotSourceSlots,
  applyDotSource,
  summarizeDotSources,
  tickDotSources,
  pickDotSpreadSource,
  resolveDotDamageStep,
  type DotSourceSlot,
  type DotSlotSummary,
  type DotSpreadSource,
  type DotStepResult,
} from "../core/combat";
import { acquireCoinSlot, acquireRecyclableSlot } from "../core/pool";
import {
  classStartSfx,
  learnableSfx,
  type SkillSfxKind,
} from "../core/audioState";
import { GameAudio } from "../audio/audio";
import { BootScene } from "./BootScene";
import {
  FACING_BACK_CHANGED,
  FACING_FLIP_CHANGED,
  animFrameDurationOf,
  bulletVisualSpec,
  cameraCenterForScreenPoint,
  parseArtStyle,
  showcaseScreenAnchor,
  stepUnitFacing,
  torchFlicker,
  unitAnimFrameIndex,
  unitDisplayScale,
  unitTextureKey,
  type ArtStyleSpec,
  type UnitFacingState,
  type EnemyPosePhase,
  type EnemyShotVisualKind,
  bossVisualSpec,
  enemyActionPose,
  enemyShotVisualSpec,
  enemySpriteKey,
  hitSparkColor,
  ambientThemeMoteKind,
  cameraBgColorForTheme,
  colorGradeForFx,
  enemyStatusRingKind,
  groundPaletteFor,
  statusRingPulse,
} from "../core/artStyle";
import {
  groundStepFxFor,
  terrainGlowAlpha,
  terrainGlowSampleFor,
} from "../core/terrainFx";
import {
  attackClipDuration,
  attackClipForSkill,
  attackFrameStateInto,
  attackSwingProgress,
  basicAttackClipFor,
  heroAttackSheetKey,
  resolveAttackClip,
  ultimateAttackClipFor,
  type AttackClip,
  type AttackFrameState,
} from "../core/attackAnim";
import {
  buildMapForSelection,
  listLandmarks,
  parseMapSelectionParam,
  type LandmarkInfo,
  type MapSelectionId,
} from "../core/mapgen";
import {
  ALTAR_TRIGGER_RADIUS,
  CACHE_COIN_COUNT,
  CACHE_COIN_VALUE,
  CACHE_REROLL_REWARD,
  CACHE_TRIGGER_RADIUS,
  SPRING_RADIUS,
  abortCacheSpawn,
  cacheGuardCount,
  landmarkMarkerStyle,
  landmarkProgressOf,
  stepCacheFight,
  stepSpring,
  triggerAltar,
  triggerCache,
  type LandmarkStore,
} from "../core/landmarks";
import {
  markRegionVisited,
  regionKeyFromCell,
  regionSpawnRateMul,
  stepRegionDwellByKey,
} from "../core/regions";
import { peekNextRewardPrompt } from "../core/rewardQueue";
import { Ui, type HudData } from "../ui/ui";
import { activeStatusEffects } from "../ui/hudState";
import { ParticleFx } from "./particles";
import { SkillImpactVfx } from "./skillImpactVfx";
import { FX_COLOR } from "./fxPalette";
import { SpriteFxPools } from "./spriteFxPools";
import { WeaponTrailFx } from "./weaponTrailFx";
import { WorldDressingPool } from "./worldDressing";
import { GroundChunkPool } from "./groundChunks";
import { MapPropPool } from "./propPool";
import { StructurePool } from "./structurePool";
import {
  beamAngleAt,
  beamFanHit,
  crossFanHit,
  callStrikeDelay,
  callStrikeOffset,
  callStrikeSplashRule,
  groundTextureScale,
  BULLET_HIT_RECORD_CAPACITY,
  orbitBladeAngle,
  orbitSweepHitsPoint,
  pickDensestBeamAngle,
  projectileFanAngle,
  recordBulletHit,
  rotateAngleToward,
  moveBackSwingDir,
  pointInCone,
  findSweptBulletTargetIndex,
  SKILL_ACQUIRE_RANGE_BONUS,
} from "../core/skillPatterns";
import {
  basicAttackVisualFor,
  orbitBodyTextureKey,
  skillSigilTextureKey,
  skillSignatureFor,
  type SkillCallBody,
  type SkillOrbitBody,
  type SkillSignatureSpec,
} from "../core/skillVisuals";
import {
  SkillSignatureFx,
  type BeamRenderStyle,
  type SkillStrikeSlot,
} from "./skillSignatureFx";

/* ------------------------------------------------------------------ */
/* 常量                                                                 */
/* ------------------------------------------------------------------ */

/** 场景层拥有的浏览器 localStorage 适配器；core/meta 保持纯逻辑只接收 StorageLike */
function browserMetaStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function applyCameraForMap(
  cam: Phaser.Cameras.Scene2D.Camera,
  map: GameMap,
): void {
  if (map.mode === "infinite") {
    cam.removeBounds();
  } else {
    cam.setBounds(
      -map.h * ISO_K,
      0,
      (map.w + map.h) * ISO_K,
      (map.w + map.h) * 0.5 * ISO_K,
    );
  }
  cam.setBackgroundColor(cameraBgColorForTheme(map.theme));
}

const STATUS_RING_COLORS: Record<
  "freeze" | "slow" | "windup" | "treasure",
  number
> = {
  freeze: 0xd8f6ff,
  slow: 0x7ad7ff,
  windup: 0xff5c7a,
  treasure: 0xffd75e,
};
/** 敌方预警统一视觉语言：暗底 + 赤红描边 + 亮粉高光（与玩家技能饱和色区分） */
const ENEMY_WARN = {
  base: 0x1b0a12,
  edge: 0xff5c7a,
  hot: 0xffd0d8,
  fill: 0x6b1024,
} as const;

const MAX_ENEMIES = BALANCE.scene.maxEnemies;
const MAX_BULLETS = BALANCE.scene.maxBullets;
const MAX_ENEMY_SHOTS = BALANCE.scene.maxEnemyShots;
const MAX_COINS = BALANCE.scene.maxCoins;
const MAX_ZONES = BALANCE.scene.maxZones;
const MAX_ENEMY_HAZARDS = BALANCE.scene.maxEnemyHazards;
const MAX_RINGS = BALANCE.scene.maxRings;
const MAX_BURSTS = BALANCE.scene.maxBursts;
const MAX_TEXTS = BALANCE.scene.maxTexts;
const MAX_BLASTS = BALANCE.scene.maxBlasts;
const MAX_CHAIN_BOLTS = BALANCE.scene.maxChainBolts;
const MAX_SPAWN_MARKS = BALANCE.scene.maxSpawnMarks;
const MAX_TERRAIN_GLOWS = BALANCE.scene.maxTerrainGlows;
const MAX_LANDMARK_RINGS = BALANCE.scene.maxLandmarkRings;
const MAX_ORBIT_CASTS = BALANCE.scene.maxOrbitCasts;
const MAX_ORBIT_BLADES = BALANCE.scene.maxOrbitBlades;
const MAX_SHADOW_WHIPS = BALANCE.scene.maxShadowWhips;
const ORBIT_BLADE_HIT_RADIUS = BALANCE.skillModel.orbitBladeHitRadius;
const MAX_SUMMON_POINTS = BALANCE.scene.maxSummonPoints;
const FROST_BURST_QUEUE_MAX = BALANCE.scene.frostBurstQueueMax;
const MEDIC_CANDIDATE_CAP = BALANCE.scene.medicCandidateCap;
const DOT_DAMAGE_OPTS = { isDot: true } as const;
const DOT_STEP_SCRATCH: DotStepResult = { hpAfter: 0, lifesteal: 0 };
type EnemyShotKind = EnemyShotVisualKind;
const ARCHER_ARROW_COLOR = 0xffc15a;
type EnemyHazardKind = "net" | "poison";
const MAX_LEVELUP_CHOICES = BALANCE.scene.maxLevelupChoices;
const MAX_CHESTS = BALANCE.scene.maxChests;
const CHEST_PICKUP_RADIUS = BALANCE.scene.chestPickupRadius;
const MAX_FLAME_WALLS = BALANCE.scene.maxFlameWalls;
const MAX_GROUND_MINES = BALANCE.scene.maxGroundMines;
const MAX_SUPPLY_BEACONS = BALANCE.scene.maxSupplyBeacons;
const MAX_METEOR_STRIKES = BALANCE.scene.maxMeteorStrikes;
const MAX_BLIGHT_POOLS = BALANCE.scene.maxBlightPools;
const MAX_BOSS_ACTIONS = BALANCE.scene.maxBossActions;
const BOSS_SHOT_OPTS = { life: 5.5, radius: 0.24 };
function isNormalCoinSlot(c: CoinEntity): boolean {
  return !c.orb && !c.healOrb && !c.frenzyOrb && !c.stormOrb;
}
const SPAWN_MARK_TIME = BALANCE.scene.spawnMarkTime;
const TERRAIN_GLOW_RADIUS = BALANCE.scene.terrainGlowRadius;

const DASH_TIME = BALANCE.scene.dashTime;
const DASH_SPEED = BALANCE.scene.dashSpeed;
const HUD_INTERVAL = BALANCE.scene.hudInterval;
const FLOW_INTERVAL = BALANCE.scene.flowInterval;
const TERRAIN_TICK = BALANCE.scene.terrainTick;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function colorNum(hex: string): number {
  return Phaser.Display.Color.HexStringToColor(hex).color;
}

/** 世界坐标 → 场景屏幕坐标（地面烘焙同一坐标系） */
function toScreen(x: number, y: number, z = 0): { x: number; y: number } {
  return {
    x: (x - y) * ISO_K,
    y: (x + y) * 0.5 * ISO_K - z * ISO_K,
  };
}

/** 世界圆半径 → 等距椭圆环的缩放（环贴图 128×128） */
function ringScale(radius: number): { x: number; y: number } {
  const sx = (radius * Math.SQRT2 * 2 * ISO_K) / 128;
  return { x: sx, y: sx * 0.5 };
}

/** 世界圆半径 → Graphics 椭圆全宽/全高（像素） */
function isoEllipseSize(radius: number): { w: number; h: number } {
  const w = radius * Math.SQRT2 * 2 * ISO_K;
  return { w, h: w * 0.5 };
}

/** 地砖坐标 → 确定性哈希（只用于地面变体，不占用玩法 RNG） */
function tileHash(tx: number, ty: number, seed = 0): number {
  let h = (tx * 374761393 + ty * 668265263 + seed * 1442695041) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/* 会发光的特殊地形规格已下沉到 core/terrainFx.ts（terrainGlowSampleFor：水/岩浆/毒沼/冰面/符文） */

/* ------------------------------------------------------------------ */
/* 实体类型（对象池槽位）                                               */
/* ------------------------------------------------------------------ */

interface EnemyEntity {
  active: boolean;
  /** 每次激活自增：用于 AOE 快照识别对象池槽位是否已被复用 */
  activationId: number;
  def: EnemyDef;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  xp: number;
  contactCd: number;
  hitFlash: number;
  slowTimer: number;
  slowMul: number;
  /** 持续伤害剩余时间与每秒伤害（dotSlots 汇总缓存：多实例叠加，含同来源叠层） */
  dotTimer: number;
  dotDps: number;
  dotSlots: DotSourceSlot[];
  dotSummary: DotSlotSummary;
  /** DoT 余烬粒子发射节流 */
  dotFxTimer: number;
  /** DoT / 易伤死亡传染半径与完整持续时间 */
  dotSpreadRadius: number;
  dotSpreadDur: number;
  /** 毒蛇钉刺传播层数（初始命中为 0，最多传播到第 2 层） */
  dotSpreadDepth: number;
  /** 冻结剩余秒数（期间无法移动/攻击） */
  freezeTimer: number;
  /** 易伤（暗言）：剩余秒数与增伤比例 */
  vulnTimer: number;
  vulnAmp: number;
  vulnSpreadDur: number;
  /** 移动流血：剩余秒数、每格伤害、粒子节流 */
  moveBleedTimer: number;
  moveBleedPerUnit: number;
  moveBleedFxTimer: number;
  /** 精英标记与词缀 */
  elite: boolean;
  affix: EliteAffix | null;
  /** 序列帧行走动画计时 */
  animTimer: number;
  animFrame: number;
  facing: UnitFacingState;
  /** 冲锋蛮兵状态机与计时 */
  phase: ChargerPhase;
  aiTimer: number;
  aiCd: number;
  aiDirX: number;
  aiDirY: number;
  /** 远程怪射击冷却 */
  shotCd: number;
  /** 限时存活秒数（>0 倒计时，0 表示常驻） */
  lifeTimer: number;
  treasure: boolean;
  miniBoss: boolean;
  /** 所属藏宝点守卫标记（空字符串表示普通怪） */
  landmarkId: string;
  /** 被治疗锁定剩余秒数（防重叠治疗） */
  healLock: number;
  /** 死灵召唤物标记：不掉经验金币、不续连杀、不触发尸爆 */
  summoned: boolean;
  /** 召唤者 activationId（非召唤物为 0） */
  summonerId: number;
  /** 大关 Boss 类型（空/未定义表示普通怪） */
  bossKind?: BossKindId;
  /** 大关 Boss 技能循环状态 */
  bossBrain?: BossBrain | null;
  /** 立牌基准显示缩放（动作姿态在此基础上乘 squash/stretch） */
  baseScale: number;
  sprite: Phaser.GameObjects.Image | null;
}

/** 敌方投射物（萨满暗影弹 / 霜星母弹 / 冰晶子晶 / 弩手箭矢，对象池） */
interface EnemyShotEntity {
  active: boolean;
  kind: EnemyShotKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  radius: number;
  damage: number;
  /** 发射者 activationId（0 表示无来源，用于武僧大招反震定位攻击者） */
  sourceId: number;
  color: number;
  /** 母弹到期或撞墙裂变时的子晶单颗伤害 */
  burstDamage: number;
  slowPct: number;
  slowDuration: number;
  /** 钩索命中后的拉拽距离（仅 hook 使用） */
  pullDistance: number;
  /** 拖尾粒子节流计时 */
  trailTimer: number;
  /** 飞行自转/脉动相位种子 */
  phase: number;
  sprite: Phaser.GameObjects.Image | null;
}

/** 敌方地面危险区（缚网减速区 / 腐尸投手毒池，纯数据 + 共享 enemyBars Graphics 重绘） */
interface EnemyHazardEntity {
  active: boolean;
  kind: EnemyHazardKind;
  x: number;
  y: number;
  radius: number;
  delay: number;
  maxDelay: number;
  life: number;
  maxLife: number;
  slowPct: number;
  slowDuration: number;
  /** 毒池落地瞬间的范围伤害 */
  damage: number;
  /** 毒池每跳伤害与跳伤间隔 */
  tickDamage: number;
  tickEvery: number;
  tickTimer: number;
  /** 布置者 activationId（0 表示无来源） */
  sourceId: number;
}

interface FrostBurstSlot {
  x: number;
  y: number;
  baseVx: number;
  baseVy: number;
  damage: number;
  slowPct: number;
  slowDuration: number;
  sourceId: number;
}

interface MedicCandidateSlot {
  entity: EnemyEntity | null;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  role?: string;
  miniBoss: boolean;
  treasure: boolean;
  summoned: boolean;
  healLock: number;
}

/** 精英「爆裂」死亡后的延迟爆炸（对象池） */
interface BlastEntity {
  active: boolean;
  x: number;
  y: number;
  /** 引爆倒计时（秒） */
  timer: number;
  fuse?: number;
  color?: number;
  radius: number;
  damage: number;
  /** 引爆者 activationId（0 表示无来源） */
  sourceId: number;
  sprite: Phaser.GameObjects.Image | null;
}

/** 激活一只敌人所需的数值（普通刷怪 / 分裂子怪共用） */
interface EnemyActivateOpts {
  maxHp: number;
  damage: number;
  speed: number;
  radius: number;
  xp: number;
  elite: boolean;
  affix: EliteAffix | null;
  scale: number;
  treasure?: boolean;
  miniBoss?: boolean;
  lifeTime?: number;
  landmarkId?: string;
  bossKind?: BossKindId;
}

/** placeEnemy 的可选强制参数（普通刷怪不传） */
interface PlaceEnemyOverrides {
  forceAffix?: EliteAffix;
  forceNoElite?: boolean;
  treasure?: boolean;
  miniBoss?: boolean;
  lifeTime?: number;
  landmarkId?: string;
  bossKind?: BossKindId;
  bossSpec?: BossSpecShape;
}

interface ChestEntity {
  active: boolean;
  tier: ChestTier;
  x: number;
  y: number;
  age: number;
  sprite: Phaser.GameObjects.Image | null;
  glow: Phaser.GameObjects.Image | null;
}

/** 喷火墙场地事件（固定槽位，预警后燃烧并周期跳伤） */
interface FlameWallEntity {
  active: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  warnTimer: number;
  burnTimer: number;
  tickTimer: number;
}

/** 地雷场地事件（固定槽位，复用 MineState 状态机） */
interface GroundMineEntity extends MineState {
  x: number;
  y: number;
}

/** 陨石雨落点（固定槽位，预警后落地冲击） */
interface MeteorStrikeEntity extends MeteorStrikeState {
  x: number;
  y: number;
}

/** 腐蚀毒池（固定槽位，持续范围侵蚀与减速） */
interface BlightPoolEntity extends BlightPoolState {
  x: number;
  y: number;
}

/** 空投补给信标（固定槽位，落地后限时开启） */
interface SupplyBeaconEntity {
  active: boolean;
  x: number;
  y: number;
  landTimer: number;
  age: number;
  landed: boolean;
  sprite: Phaser.GameObjects.Image | null;
  glow: Phaser.GameObjects.Image | null;
}

/** 刷怪预警标记：先在地面显示收缩红环，计时结束后再落怪 */
interface SpawnMark {
  active: boolean;
  x: number;
  y: number;
  kind: EnemyKindId;
  t: number;
  dur: number;
  sprite: Phaser.GameObjects.Image | null;
}

/** 特殊地形地表光晕（对象池） */
interface TerrainGlow {
  active: boolean;
  kind: TileKind;
  texture: string;
  additive: boolean;
  sx: number;
  sy: number;
  color: number;
  phase: number;
  speed: number;
  baseAlpha: number;
  scaleX: number;
  scaleY: number;
  sprite: Phaser.GameObjects.Image | null;
}

interface BulletEntity {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  radius: number;
  baseDamage: number;
  aoeRadius: number;
  color: number;
  critBonus: number;
  /** 狙击训练等：本弹体命中必定暴击 */
  forceCrit: boolean;
  gainFocus: boolean;
  trailTimer: number;
  slowPct: number;
  slowDur: number;
  dotDps: number;
  dotDur: number;
  /** DoT 死亡传染半径（毒蛇钉刺 / 暗言） */
  dotSpreadRadius: number;
  visual: BulletVisual;
  /** 剩余弹射次数（不含本次命中） */
  bouncesLeft: number;
  /** 溅射对非主目标伤害倍率 */
  splashDamageMul: number;
  /** 自带弹射每跳伤害倍率 */
  bounceDamageMul: number;
  /** 上次弹射来源的敌人激活序号，避免刚弹开立刻重复命中同一目标 */
  lastHitId: number;
  /** 穿透弹额外可穿透敌人数（仅非爆炸弹使用） */
  pierceLeft: number;
  /** 已命中敌人激活序号固定记录（防穿透弹连续帧重复命中同一只怪） */
  hitIds: Int32Array;
  hitCount: number;
  /** 弹体自转角速度（弧度/秒，战锤/盾类） */
  spin: number;
  /** 命中分裂剩余代数与分裂索敌范围（战刃投掷 1→2→4→8） */
  splitLeft: number;
  splitRange: number;
  /** 回旋飞刃：去程自由追踪最近敌人、撞墙/到达行程后折返自身，去程/回程各命中一次 */
  boomerang: boolean;
  boomPhase: number;
  boomTravel: number;
  boomMaxTravel: number;
  /** 专属视觉母题与命中特效风格 */
  motif: string;
  impactStyle: string;
  sourceTag?: string;
  baseScale: number;
  pulseSeed: number;
  sprite: Phaser.GameObjects.Image | null;
}

interface OrbitCastEntity {
  active: boolean;
  elapsed: number;
  lastTickElapsed: number;
  duration: number;
  timeLeft: number;
  radius: number;
  count: number;
  angularSpeed: number;
  phaseOffset: number;
  tickTimer: number;
  tickInterval: number;
  trailTimer: number;
  damage: number;
  critBonus: number;
  slowPct: number;
  slowDur: number;
  color: number;
  orbitBody: SkillOrbitBody;
  sourceTag: string;
  damageOpts: { sourceTag: string };
  bladeX: Float32Array;
  bladeY: Float32Array;
  sprites: Array<Phaser.GameObjects.Image | null>;
}

interface ShadowWhipSlot {
  active: boolean;
  skillId: string;
  elapsed: number;
  duration: number;
  ticksFired: number;
  maxTicks: number;
  tickInterval: number;
  range: number;
  damage: number;
  critBonus: number;
  color: number;
  width: number;
  lastX: number;
  lastY: number;
  damageOpts: { sourceTag: string };
}

interface ChainBoltSlot {
  active: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  t: number;
}

interface CoinEntity {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  age: number;
  magnet: boolean;
  /** 磁吸宝珠：落地后自动飞向玩家，拾取时吸起全屏金币 */
  orb: boolean;
  /** 治疗宝珠：拾取回复最大生命百分比，磁吸规则同普通金币 */
  healOrb: boolean;
  frenzyOrb?: boolean;
  stormOrb?: boolean;
  sprite: Phaser.GameObjects.Image | null;
}

interface ZoneEntity {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  timeLeft: number;
  tickTimer: number;
  tickInterval: number;
  damage: number;
  color: number;
  /** 减速比例（如 0.4 = 减速 40%）与本次附带的减速持续时间 */
  slowPct: number;
  slowDuration: number;
  /** 站在区域内的玩家每秒回复最大生命比例（圣光池） */
  healPctPerSec: number;
  /** 是否跟随玩家移动（献祭光环等） */
  followPlayer: boolean;
  sourceTag?: string;
  ring: Phaser.GameObjects.Image | null;
  fill: Phaser.GameObjects.Image | null;
  decal: Phaser.GameObjects.Image | null;
}

interface RingEntity {
  active: boolean;
  sprite: Phaser.GameObjects.Image | null;
  x: number;
  y: number;
  t: number;
  dur: number;
  radius: number;
  fromMul: number;
  color: number;
  alpha: number;
}

interface BurstEntity {
  active: boolean;
  sprite: Phaser.GameObjects.Image | null;
  x: number;
  y: number;
  t: number;
  dur: number;
  radius: number;
  fromRadius: number;
  color: number;
  alpha: number;
}

interface FloatText {
  active: boolean;
  obj: Phaser.GameObjects.Text | null;
  t: number;
  dur: number;
  sx: number;
  sy: number;
  amount: number;
  crit: boolean;
}

interface Keys {
  W: Phaser.Input.Keyboard.Key;
  A: Phaser.Input.Keyboard.Key;
  S: Phaser.Input.Keyboard.Key;
  D: Phaser.Input.Keyboard.Key;
  UP: Phaser.Input.Keyboard.Key;
  DOWN: Phaser.Input.Keyboard.Key;
  LEFT: Phaser.Input.Keyboard.Key;
  RIGHT: Phaser.Input.Keyboard.Key;
}

type Mode = "start" | "playing" | "levelup" | "paused" | "dead";

interface PlayerBody {
  x: number;
  y: number;
  radius: number;
}

/* ------------------------------------------------------------------ */
/* 场景                                                                 */
/* ------------------------------------------------------------------ */

export class GameScene extends Phaser.Scene {
  private static readonly KEY = "Game";

  private map!: GameMap;
  private flow!: FlowField;
  private ui!: Ui;
  private playerSprite!: Phaser.GameObjects.Image;
  private playerGlow!: Phaser.GameObjects.Image;
  private enemyBars!: Phaser.GameObjects.Graphics;
  private enemyGroundWarnings!: Phaser.GameObjects.Graphics;
  private keys!: Keys;
  private pf!: ParticleFx;
  private audio!: GameAudio;
  private art!: ArtStyleSpec;
  private fxSprites!: SpriteFxPools;
  private skillFx!: SkillSignatureFx;
  private impactVfx!: SkillImpactVfx;
  private readonly orbitCasts: OrbitCastEntity[] = [];
  private readonly shadowWhips: ShadowWhipSlot[] = [];
  private arcaneBeamActive = false;
  private arcaneBeamTime = 0;
  private arcaneBeamTickInterval = 0.5;
  private arcaneBeamTickTimer = 0;
  private arcaneBeamTicksFired = 0;
  private arcaneBeamMaxTicks = 1;
  private arcaneBeamDamage = 0;
  private arcaneBeamCritBonus = 0;
  private arcaneBeamRange = 8;
  private arcaneBeamHalfWidth = 1;
  private arcaneBeamCount = 1;
  private arcaneBeamSpreadRad = 0;
  private arcaneBeamColor = 0;
  private arcaneBeamSlowPct = 0;
  private arcaneBeamSlowDur = 0;
  private arcaneBeamSourceTag = "arcane-beam";
  private readonly callOffsetScratch = { x: 0, y: 0 };
  private readonly bulletWallScratch = { x: 0, y: 0 };
  private readonly shotWallScratch = { x: 0, y: 0 };
  private readonly canTargetLineOfSight = (e: EnemyEntity): boolean =>
    hasProjectileLineOfSight(this.map, this.player.x, this.player.y, e.x, e.y);
  private dressing!: WorldDressingPool;
  private playerAttackTimer = 0;
  private playerAttackDur = 0.32;
  private playerAttackClip: AttackClip = "basic";
  private playerAttackElapsed = 0;
  private playerAttackAimAngle = 0;
  private readonly playerAttackState: AttackFrameState = {
    frame: 0,
    phase: "windup",
    progress: 0,
    impact: false,
  };
  private weaponTrail!: WeaponTrailFx;
  private decoySprite: Phaser.GameObjects.Image | null = null;
  private ambientMoteTimer = 0;
  private groundStepTimer = 0;
  private groundStepX = 0;
  private groundStepY = 0;
  private statusRings: Phaser.GameObjects.Graphics | null = null;
  private readonly statusColorCache = new Map<string, number>();
  private groundOriginX = 0;
  private groundOriginY = 0;
  private readonly playerFacing: UnitFacingState = {
    back: false,
    flip: false,
  };
  private showcaseClass: ClassId = "warrior";
  private showcaseColor = 0xe8c060;
  private showcaseTime = 0;
  private showcaseMoteTimer = 0;
  private showcaseMoteIndex = 0;
  private showcasePlaceTimer = 0;
  private stageProjX = 0;
  private stageProjY = 0;
  private showcaseRing: Phaser.GameObjects.Image | null = null;
  private readonly showcaseTorches: Phaser.GameObjects.Image[] = [];
  private readonly showcaseGlows: Phaser.GameObjects.Image[] = [];
  private groundPool!: GroundChunkPool;
  private propPool!: MapPropPool;
  private structures!: StructurePool;
  private mapSelection: MapSelectionId = "wilds-infinite";
  private seedInput = "";
  private minimapTimer = 0;
  private auraTimer = 0;
  /** 音乐强度刷新节流计时 */
  private musicTimer = 0;
  /** URL ?seed= 指定的固定种子；未指定时每局生成新种子 */
  private fixedSeed: number | null = null;
  /** 敌人池槽位激活序号（单调递增，防槽位复用被旧快照重复处理） */
  private enemyActivationSeq = 0;
  /** 顿帧剩余时间（秒）：冻结模拟但渲染继续 */
  private hitStop = 0;
  /** 玩家序列帧动画状态 */
  private animTimer = 0;
  private animFrame = 0;
  private animMoving = false;

  private run: RunState | null = null;
  private mode: Mode = "start";
  private player: PlayerBody = { x: 16.5, y: 16.5, radius: 0.34 };
  private regionCellDx = Number.NaN;
  private regionCellDy = Number.NaN;
  private regionKey = "";
  private facing: Vec2 = { x: 0.7, y: 0.7 };
  private dashDir: Vec2 = { x: 0.7, y: 0.7 };
  private dashTimer = 0;
  /** 本次冲刺是否已触发过追猎沙漏命中判定 */
  private dashHourglassHit = false;
  private spawnTimer = 0;
  private spawnBudget = 0;
  private terrainTimer = 0;
  private flowTimer = 0;
  private lastFlowTx = -1;
  private lastFlowTy = -1;
  private hudTimer = 0;
  private offeredCards: CardDef[] = [];
  private currentLevelUpLevel = 1;
  private readonly tmpDir: Vec2 = { x: 0, y: 0 };
  private stickId: number | null = null;
  private readonly stickOrigin: Vec2 = { x: 0, y: 0 };
  private readonly stickVec: Vec2 = { x: 0, y: 0 };
  private readonly stickInput: JoystickInput = {
    x: 0,
    y: 0,
    knobX: 0,
    knobY: 0,
    active: false,
  };
  /** 画布 backing store 与 CSS 像素的比值（高分屏清晰度缩放） */
  private viewDpr = 1;

  private enemies: EnemyEntity[] = [];
  private bullets: BulletEntity[] = [];
  private coins: CoinEntity[] = [];
  private zones: ZoneEntity[] = [];
  private rings: RingEntity[] = [];
  private bursts: BurstEntity[] = [];
  private texts: FloatText[] = [];
  private spawnMarks: SpawnMark[] = [];
  private terrainGlows: TerrainGlow[] = [];
  private terrainGlowKey = "";
  private blasts: BlastEntity[] = [];
  private readonly chainBolts: ChainBoltSlot[] = [];
  private chainBoltCursor = 0;
  private corpseChainDepth = 0;
  private readonly chainExclude: number[] = [];
  private readonly coneHitIds: number[] = [];
  private enemyShots: EnemyShotEntity[] = [];
  private enemyHazards: EnemyHazardEntity[] = [];
  private readonly timedAiOut: TimedAiResult = {
    phase: "chase",
    timer: 0,
    cooldown: 0,
    fire: false,
  };
  private readonly timedAiState: TimedAiStateLike = {
    phase: "chase",
    timer: 0,
    cooldown: 0,
  };
  private readonly timedAiSpec: TimedSkillSpec = {
    cooldown: 0,
    windup: 0,
    recover: 0,
  };
  private readonly bomberAiOut: BomberAiResult = {
    phase: "chase",
    timer: 0,
    detonate: false,
  };
  private readonly castPointScratch = { x: 0, y: 0 };
  private readonly radialShotScratch = { x: 0, y: 0 };
  private readonly orbitDirScratch = { x: 0, y: 0 };
  private readonly archerAimScratch = { x: 0, y: 0 };
  private readonly hookPullScratch = { x: 0, y: 0 };
  private readonly hazardPulseOut = { fire: false, timer: 0 };
  private readonly summonPointsScratch = Array.from(
    { length: MAX_SUMMON_POINTS },
    () => ({ x: 0, y: 0 }),
  );
  private readonly isCastPointBlocked = (x: number, y: number): boolean =>
    isBlockedAt(this.map, x, y, 0.2);
  private readonly isSummonPointBlocked = (x: number, y: number): boolean =>
    !inPlayableBounds(this.map, x, y, 1.2) || isBlockedAt(this.map, x, y, 0.32);
  private readonly pickEnemyOptsScratch: {
    theme: GameMap["theme"];
    activeCounts: Partial<Record<EnemyKindId, number>>;
  } = { theme: "dungeon", activeCounts: {} };
  private readonly frostBurstQueue: FrostBurstSlot[] = Array.from(
    { length: FROST_BURST_QUEUE_MAX },
    () => ({
      x: 0,
      y: 0,
      baseVx: 0,
      baseVy: 1,
      damage: 0,
      slowPct: 0,
      slowDuration: 0,
      sourceId: 0,
    }),
  );
  private frostBurstCount = 0;
  private readonly medicCandidatePool: MedicCandidateSlot[] = Array.from(
    { length: MEDIC_CANDIDATE_CAP },
    () => ({
      entity: null,
      x: 0,
      y: 0,
      hp: 0,
      maxHp: 1,
      role: "",
      miniBoss: false,
      treasure: false,
      summoned: false,
      healLock: 0,
    }),
  );
  private readonly medicCandidatesActive: MedicCandidateSlot[] = [];
  private readonly medicTargetsScratch: MedicCandidateSlot[] = [];
  private miniBossTimer = MINI_BOSS_FIRST_TIME;
  private miniBossSpawned = 0;
  private chests: ChestEntity[] = [];
  private flameWalls: FlameWallEntity[] = [];
  private groundMines: GroundMineEntity[] = [];
  private supplyBeacons: SupplyBeaconEntity[] = [];
  private meteorStrikes: MeteorStrikeEntity[] = [];
  private blightPools: BlightPoolEntity[] = [];
  private mineSpawnTimer = 0;
  private meteorSpawnTimer = 0;
  private meta: MetaSave = createDefaultMeta();
  private bossTimer = BOSS_FIRST_TIME;
  private bossSpawnIndex = 0;
  private readonly bossActionBuf = createBossActionBuffer(MAX_BOSS_ACTIONS);
  private readonly bossStepCtx = {
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    damage: 0,
  };
  private damageTag = "skill";
  private readonly reflectDamageOpts = {
    sourceTag: "ult",
    sourceX: 0,
    sourceY: 0,
  };
  private readonly dotSpreadScratch: DotSpreadSource = {
    key: "",
    dps: 0,
    dur: 0,
    radius: 0,
    depth: 0,
    vulnAmp: 0,
    vulnDur: 0,
  };
  private inChestChoice = false;
  private pendingChestOffers = new Map<string, ChestOffer>();
  private chestChoiceLabels: Record<string, string> = {};
  private eventTimer = EVENT_FIRST_TIME;
  private lastEventKind: EventWaveKind | null = null;
  private terrainEvent: TerrainEventState = createTerrainEventState();
  private terrainEventFxTimer = 0;
  private bannerTimer = 0;
  private nearbyLandmarks: LandmarkInfo[] = [];
  private landmarkScanTimer = 0;
  private springFxTimer = 0;
  private readonly springInsideNow = new Set<string>();
  private readonly landmarkSlots: Array<{
    ring: Phaser.GameObjects.Image | null;
    fill: Phaser.GameObjects.Image | null;
  }> = Array.from({ length: MAX_LANDMARK_RINGS }, () => ({
    ring: null,
    fill: null,
  }));

  constructor() {
    super(GameScene.KEY);
  }

  create(): void {
    const params = new URLSearchParams(window.location.search);
    this.fixedSeed = parseRunSeedParam(params.get("seed"));
    this.mapSelection =
      parseMapSelectionParam(params.get("map")) ?? "wilds-infinite";
    this.map = buildMapForSelection(
      this.mapSelection,
      this.fixedSeed ?? randomRunSeed(),
    );
    this.flow = new FlowField();
    this.art = parseArtStyle(window.location.search);
    document.body.classList.toggle("art-v2", this.art.isV2);
    document.body.classList.toggle("fx-low", this.art.fxLow);
    this.applyThemeAtmosphere(this.map.theme);
    this.fxSprites = new SpriteFxPools(this, toScreen, this.art);
    this.weaponTrail = new WeaponTrailFx(this);
    this.groundPool = new GroundChunkPool(this, this.art);
    this.groundPool.setMap(this.map);
    this.propPool = new MapPropPool(this, this.art);
    this.propPool.setMap(this.map);
    this.structures = new StructurePool(this, this.art);
    this.structures.setMap(this.map);
    this.dressing = new WorldDressingPool(this, toScreen, this.art);
    this.dressing.setMap(this.map);
    this.player.x = this.map.spawn.x;
    this.player.y = this.map.spawn.y;
    this.buildPools();
    this.propPool.refresh(this.player.x, this.player.y, true);
    this.structures.refresh(this.player.x, this.player.y, true);
    this.pf = new ParticleFx(this, toScreen, this.art.isV2);
    this.skillFx = new SkillSignatureFx(
      this,
      toScreen,
      this.art,
      this.pf,
      (slot) => this.handleStrikeImpact(slot),
    );
    this.audio = new GameAudio();

    const uiRoot = document.getElementById("ui");
    if (!uiRoot) throw new Error("找不到 #ui 容器");
    this.ui = new Ui(uiRoot, {
      onStart: (classId, mapId, seedInput) =>
        this.startRun(classId, mapId, seedInput),
      onPickCard: (cardId) => this.onPickCard(cardId),
      onReroll: () => this.onReroll(),
      onCastSkill: (slotIndex) => this.tryCastSkillSlot(slotIndex),
      onUlt: () => this.tryUlt(),
      onDash: () => this.tryDash(),
      onClassSkill: () => this.tryClassSkill(),
      onPauseToggle: () => this.togglePause(),
      onResume: () => this.setPaused(false),
      onRestartSame: () =>
        this.startRun(
          this.run?.classDef.id ?? "warrior",
          this.mapSelection,
          this.seedInput,
        ),
      onBackToStart: () => this.backToStart(),

      onToggleAudio: () => this.toggleAudio(),
      onBossClearChoice: (continueEndless) =>
        this.onBossClearChoice(continueEndless),
      onClassPreview: (classId) => this.onClassPreview(classId),
    });
    this.ui.setAudioMuted(this.audio.muted);
    this.meta = loadMetaSave(browserMetaStorage());
    this.ui.updateMetaSummary(formatMetaSummary(this.meta));

    this.playerGlow = this.add
      .image(0, 0, "fx-burst")
      .setOrigin(0.5, 0.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setVisible(false);
    this.playerSprite = this.add
      .image(0, 0, "hero-warrior")
      .setOrigin(0.5, this.art.unitOriginY)
      .setScale(unitDisplayScale(this.art, "hero-warrior"))
      .setVisible(false);
    this.impactVfx = new SkillImpactVfx({
      art: this.art,
      skillFx: this.skillFx,
      fxSprites: this.fxSprites,
      pf: this.pf,
      enemies: this.enemies,
      player: this.player,
      playerSprite: this.playerSprite,
      spawnRing: (x, y, color, radius, dur, alpha) =>
        this.spawnRing(x, y, color, radius, dur, alpha),
      spawnBurst: (x, y, color, fromRadius, radius, dur, alpha) =>
        this.spawnBurst(x, y, color, fromRadius, radius, dur, alpha),
      shake: (duration, intensity) =>
        this.cameras.main.shake(duration, intensity),
      requestHitStop: (seconds) => {
        this.hitStop = Math.max(this.hitStop, seconds);
      },
    });
    this.enemyBars = this.add.graphics().setDepth(2600);
    this.enemyGroundWarnings = this.add.graphics().setDepth(-438);
    this.statusRings = this.add.graphics().setDepth(-445);
    const gp0 = toScreen(0, 0, 0);
    this.groundOriginX = gp0.x;
    this.groundOriginY = gp0.y;

    const cam = this.cameras.main;
    applyCameraForMap(cam, this.map);
    cam.startFollow(this.playerSprite, true, 0.12, 0.12);
    this.updateZoom();
    const grade = colorGradeForFx(this.art.fxLow);
    if (this.art.isV2 && grade) {
      cam.postFX.addBloom(0xffffff, 1, 1, 0.85, 0.32, 4);
      cam.postFX
        .addColorMatrix()
        .brightness(grade.brightness)
        .saturate(grade.saturation, true)
        .contrast(grade.contrast, true);
    }

    this.scale.on("resize", this.updateZoom, this);

    const kb = this.input.keyboard;
    if (!kb) throw new Error("键盘输入不可用");
    this.keys = kb.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT") as unknown as Keys;
    kb.on("keydown", this.onKeyDown, this);

    document.addEventListener("visibilitychange", () => {
      this.audio.setBackground(document.hidden);
      if (document.hidden && this.mode === "playing") this.setPaused(true);
    });

    // 首次用户手势（点击 / 按键）解锁 WebAudio；在开始页则自动进入标题曲
    const unlockAudio = (): void => this.audio.unlock();
    document.addEventListener("pointerdown", unlockAudio, { passive: true });
    window.addEventListener("keydown", unlockAudio);

    this.input.on("pointerdown", this.onPointerDown, this);
    this.input.on("pointermove", this.onPointerMove, this);
    this.input.on("pointerup", this.onPointerUp, this);
    this.input.on("pointerupoutside", this.onPointerUp, this);
    this.input.on("gameout", this.resetStick, this);
    window.addEventListener("blur", () => this.resetStick());

    const spawnScreen = toScreen(this.map.spawn.x, this.map.spawn.y);
    this.cameras.main.centerOn(spawnScreen.x, spawnScreen.y);
    this.updateMapStreaming(true);
    this.setupStartShowcase("warrior");
  }

  /* ------------------------------------------------------------------ */
  /* 初始化                                                               */
  /* ------------------------------------------------------------------ */

  private updateZoom(): void {
    const cssW = this.scale.displaySize.width || window.innerWidth;
    const cssH = this.scale.displaySize.height || window.innerHeight;
    const backingW = this.scale.width || cssW;
    const dpr = cssW > 0 ? backingW / cssW : 1;
    this.viewDpr = dpr > 0 ? dpr : 1;
    this.cameras.main.setZoom(cameraZoomForViewport(cssW, cssH, this.viewDpr));
  }

  private buildPools(): void {
    for (let i = 0; i < MAX_ENEMIES; i++) {
      this.enemies.push({
        active: false,
        activationId: 0,
        def: getEnemy("slime"),
        x: 0,
        y: 0,
        radius: 0.34,
        hp: 1,
        maxHp: 1,
        damage: 1,
        speed: 1,
        xp: 1,
        contactCd: 0,
        hitFlash: 0,
        slowTimer: 0,
        slowMul: 1,
        dotTimer: 0,
        dotDps: 0,
        dotSlots: createDotSourceSlots(),
        dotSummary: { dps: 0, timeLeft: 0, spreadRadius: 0 },
        dotFxTimer: 0,
        dotSpreadRadius: 0,
        dotSpreadDur: 0,
        dotSpreadDepth: 0,
        freezeTimer: 0,
        vulnTimer: 0,
        vulnAmp: 0,
        vulnSpreadDur: 0,
        moveBleedTimer: 0,
        moveBleedPerUnit: 0,
        moveBleedFxTimer: 0,
        elite: false,
        affix: null,
        animTimer: 0,
        animFrame: 0,
        facing: { back: false, flip: false },
        phase: "chase",
        aiTimer: 0,
        aiCd: 0,
        aiDirX: 0,
        aiDirY: 0,
        shotCd: 1.2,
        lifeTimer: 0,
        treasure: false,
        miniBoss: false,
        landmarkId: "",
        healLock: 0,
        summoned: false,
        summonerId: 0,
        baseScale: 1,
        sprite: null,
      });
    }
    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bullets.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        radius: 0.2,
        baseDamage: 0,
        aoeRadius: 0,
        color: 0xffffff,
        critBonus: 0,
        forceCrit: false,
        gainFocus: false,
        trailTimer: 0,
        slowPct: 0,
        slowDur: 0,
        dotDps: 0,
        dotDur: 0,
        dotSpreadRadius: 0,
        visual: "orb",
        bouncesLeft: 0,
        splashDamageMul: 1,
        bounceDamageMul: BOUNCE_DAMAGE_MUL,
        lastHitId: 0,
        pierceLeft: 0,
        hitIds: new Int32Array(BULLET_HIT_RECORD_CAPACITY),
        hitCount: 0,
        spin: 0,
        boomerang: false,
        boomPhase: 0,
        boomTravel: 0,
        boomMaxTravel: 0,
        splitLeft: 0,
        splitRange: 0,
        motif: "",
        impactStyle: "",
        baseScale: 1,
        pulseSeed: 0,
        sprite: null,
      });
    }
    for (let i = 0; i < MAX_ORBIT_CASTS; i++) {
      this.orbitCasts.push({
        active: false,
        elapsed: 0,
        lastTickElapsed: 0,
        duration: 0,
        timeLeft: 0,
        radius: 3,
        count: 4,
        angularSpeed: 4,
        phaseOffset: 0,
        tickTimer: 0.2,
        tickInterval: 0.35,
        trailTimer: 0,
        damage: 10,
        critBonus: 0,
        slowPct: 0,
        slowDur: 0,
        color: 0xffffff,
        orbitBody: "knife",
        sourceTag: "skill",
        damageOpts: { sourceTag: "skill" },
        bladeX: new Float32Array(MAX_ORBIT_BLADES),
        bladeY: new Float32Array(MAX_ORBIT_BLADES),
        sprites: new Array<Phaser.GameObjects.Image | null>(
          MAX_ORBIT_BLADES,
        ).fill(null),
      });
    }
    for (let i = 0; i < MAX_COINS; i++) {
      this.coins.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        value: 1,
        age: 0,
        magnet: false,
        orb: false,
        healOrb: false,
        sprite: null,
      });
    }
    for (let i = 0; i < MAX_ZONES; i++) {
      this.zones.push({
        active: false,
        x: 0,
        y: 0,
        radius: 1,
        timeLeft: 0,
        tickTimer: 0,
        tickInterval: 0.5,
        damage: 0,
        color: 0xffffff,
        slowPct: 0,
        slowDuration: 0.7,
        healPctPerSec: 0,
        followPlayer: false,
        ring: null,
        fill: null,
        decal: null,
      });
    }
    for (let i = 0; i < MAX_RINGS; i++) {
      this.rings.push({
        active: false,
        sprite: null,
        x: 0,
        y: 0,
        t: 0,
        dur: 0.3,
        radius: 1,
        fromMul: 0.4,
        color: 0xffffff,
        alpha: 0.8,
      });
    }
    for (let i = 0; i < MAX_BURSTS; i++) {
      this.bursts.push({
        active: false,
        sprite: null,
        x: 0,
        y: 0,
        t: 0,
        dur: 0.25,
        radius: 1,
        fromRadius: 0.3,
        color: 0xffffff,
        alpha: 0.7,
      });
    }
    for (let i = 0; i < MAX_TEXTS; i++) {
      this.texts.push({
        active: false,
        obj: null,
        t: 0,
        dur: 0.55,
        sx: 0,
        sy: 0,
        amount: 0,
        crit: false,
      });
    }
    for (let i = 0; i < MAX_BLASTS; i++) {
      this.blasts.push({
        active: false,
        x: 0,
        y: 0,
        timer: 0,
        radius: VOLATILE_RADIUS,
        damage: 0,
        sourceId: 0,
        sprite: null,
      });
    }
    for (let i = 0; i < MAX_SPAWN_MARKS; i++) {
      this.spawnMarks.push({
        active: false,
        x: 0,
        y: 0,
        kind: "slime",
        t: 0,
        dur: SPAWN_MARK_TIME,
        sprite: null,
      });
    }
    for (let i = 0; i < MAX_TERRAIN_GLOWS; i++) {
      this.terrainGlows.push({
        active: false,
        kind: "floor",
        texture: "fx-burst",
        additive: true,
        sx: 0,
        sy: 0,
        color: 0xffffff,
        phase: 0,
        speed: 1,
        baseAlpha: 0.3,
        scaleX: 0.5,
        scaleY: 0.25,
        sprite: null,
      });
    }
    for (let i = 0; i < MAX_SHADOW_WHIPS; i++) {
      this.shadowWhips.push({
        active: false,
        skillId: "shadow-whip",
        elapsed: 0,
        duration: 4,
        ticksFired: 0,
        maxTicks: 8,
        tickInterval: 0.5,
        range: 10,
        damage: 0,
        critBonus: 0,
        color: 0x9333ea,
        width: 0.5,
        lastX: 0,
        lastY: 0,
        damageOpts: { sourceTag: "shadow-whip" },
      });
    }
    for (let i = 0; i < MAX_CHAIN_BOLTS; i++) {
      this.chainBolts.push({
        active: false,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        t: 0,
      });
    }
    for (let i = 0; i < MAX_ENEMY_SHOTS; i++) {
      this.enemyShots.push({
        active: false,
        kind: "orb",
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        radius: SPITTER_SHOT_RADIUS,
        damage: 1,
        sourceId: 0,
        color: 0xb47ce8,
        burstDamage: 0,
        slowPct: 0,
        slowDuration: 0,
        pullDistance: 0,
        trailTimer: 0,
        phase: 0,
        sprite: null,
      });
    }
    for (let i = 0; i < MAX_ENEMY_HAZARDS; i++) {
      this.enemyHazards.push({
        active: false,
        kind: "net",
        x: 0,
        y: 0,
        radius: 1,
        delay: 0,
        maxDelay: 1,
        life: 0,
        maxLife: 1,
        slowPct: 0,
        slowDuration: 0.3,
        damage: 0,
        tickDamage: 0,
        tickEvery: 0.5,
        tickTimer: 0,
        sourceId: 0,
      });
    }
    this.initChestPool();
    this.initFieldEventPools();
  }

  private initFieldEventPools(): void {
    for (let i = 0; i < MAX_FLAME_WALLS; i++) {
      this.flameWalls.push({
        active: false,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        warnTimer: 0,
        burnTimer: 0,
        tickTimer: 0,
      });
    }
    for (let i = 0; i < MAX_GROUND_MINES; i++) {
      this.groundMines.push({
        active: false,
        x: 0,
        y: 0,
        armTimer: 0,
        life: 0,
        armed: false,
        chainTimer: -1,
        chainDepth: 0,
      });
    }
    for (let i = 0; i < MAX_SUPPLY_BEACONS; i++) {
      this.supplyBeacons.push({
        active: false,
        x: 0,
        y: 0,
        landTimer: 0,
        age: 0,
        landed: false,
        sprite: null,
        glow: null,
      });
    }
    for (let i = 0; i < MAX_METEOR_STRIKES; i++) {
      this.meteorStrikes.push({
        active: false,
        x: 0,
        y: 0,
        warnTimer: 0,
        impacted: false,
      });
    }
    for (let i = 0; i < MAX_BLIGHT_POOLS; i++) {
      this.blightPools.push({
        active: false,
        x: 0,
        y: 0,
        life: 0,
        tickTimer: 0,
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* 生命周期                                                             */
  /* ------------------------------------------------------------------ */

  private toggleAudio(): void {
    const muted = this.audio.toggleMute();
    this.ui.setAudioMuted(muted);
  }

  private startRun(
    classId: ClassId,
    mapSelection: MapSelectionId = this.mapSelection,
    seedInput = this.seedInput,
  ): void {
    this.resetStick();
    this.audio.enterRun();
    const seed =
      this.fixedSeed ?? parseRunSeedParam(seedInput || null) ?? randomRunSeed();
    const run = createRun(classId, seed);
    this.run = run;
    this.mapSelection = mapSelection;
    this.seedInput = seedInput;
    this.mode = "playing";

    this.map = buildMapForSelection(mapSelection, seed);
    this.applyThemeAtmosphere(this.map.theme);
    applyCameraForMap(this.cameras.main, this.map);
    this.cameras.main.startFollow(this.playerSprite, true, 0.12, 0.12);
    this.groundPool.setMap(this.map);
    this.propPool.setMap(this.map);
    this.structures.setMap(this.map);
    this.dressing.setMap(this.map);
    this.minimapTimer = 0;

    this.player.x = this.map.spawn.x;
    this.player.y = this.map.spawn.y;
    this.groundStepTimer = 0;
    this.groundStepX = this.player.x;
    this.groundStepY = this.player.y;
    this.player.radius = BALANCE.scene.playerRadius;
    this.facing = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
    this.dashDir = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
    this.regionCellDx = Number.NaN;
    this.regionCellDy = Number.NaN;
    this.regionKey = "";
    this.dashTimer = 0;
    this.dashHourglassHit = false;
    this.spawnTimer = 0; // 首次 tick 立即检查
    this.spawnBudget = SPAWN_INITIAL_BUDGET;
    this.terrainTimer = 0;
    this.hudTimer = 0;
    this.flowTimer = 0;
    this.lastFlowTx = -1;
    this.lastFlowTy = -1;
    this.offeredCards = [];
    this.currentLevelUpLevel = 1;
    this.auraTimer = 0;
    this.hitStop = 0;
    this.musicTimer = 0;
    this.animTimer = 0;
    this.animFrame = 0;
    this.animMoving = false;
    this.chainBoltCursor = 0;
    this.corpseChainDepth = 0;
    this.miniBossTimer = MINI_BOSS_FIRST_TIME;
    this.miniBossSpawned = 0;
    this.bossTimer = BOSS_FIRST_TIME;
    this.bossSpawnIndex = 0;
    this.damageTag = "skill";
    this.inChestChoice = false;
    this.pendingChestOffers.clear();
    this.chestChoiceLabels = {};
    this.eventTimer = EVENT_FIRST_TIME;
    this.lastEventKind = null;
    this.terrainEvent = createTerrainEventState();
    this.terrainEventFxTimer = 0;
    this.bannerTimer = 0;

    this.clearField();
    this.terrainGlowKey = "";

    const classColor = colorNum(run.classDef.color);
    this.playerGlow.setTint(classColor).setVisible(true).setAlpha(0.18);
    this.animTimer = 0;
    this.animFrame = 0;
    this.animMoving = false;
    this.hideShowcaseProps();
    this.playerAttackTimer = 0;
    this.playerAttackDur = 0.32;
    this.playerAttackClip = "basic";
    this.playerAttackElapsed = 0;
    this.weaponTrail?.clear();
    this.playerFacing.back = false;
    this.playerFacing.flip = false;
    this.playerSprite
      .setTexture(unitTextureKey(`hero-${classId}`, false, this.art))
      .setFrame(0)
      .setFlipX(false)
      .setVisible(true)
      .setActive(true)
      .setAlpha(1)
      .setOrigin(0.5, this.art.unitOriginY)
      .setScale(unitDisplayScale(this.art, `hero-${classId}`));
    const ptx = Math.floor(this.player.x);
    const pty = Math.floor(this.player.y);
    if (this.flow.update(this.map, ptx, pty, this.player.x, this.player.y)) {
      this.lastFlowTx = ptx;
      this.lastFlowTy = pty;
    }
    this.flowTimer = FLOW_INTERVAL;

    const s = toScreen(this.player.x, this.player.y);
    this.playerSprite
      .setPosition(s.x, s.y)
      .setDepth(depthOf(this.player.x, this.player.y));
    this.cameras.main.centerOn(s.x, s.y);
    this.propPool.refresh(this.player.x, this.player.y, true);
    this.updateMapStreaming(true);

    this.refreshTerrainFx();
    this.ui.startGame();
    this.ui.updateMinimap(
      this.map,
      this.player.x,
      this.player.y,
      this.run?.landmarks,
      this.run?.regions,
    );
    this.syncHud();
  }

  /* 开始页动态展示台（v2，纯表现层，不推进任何单局逻辑） */

  private setupStartShowcase(classId: ClassId): void {
    this.showcaseClass = classId;
    if (!this.art.isV2 || this.mode !== "start") return;
    this.cameras.main.stopFollow();
    this.updateZoom();
    const clsDef = CLASSES.find((c) => c.id === classId) ?? CLASSES[0];
    this.showcaseColor = clsDef ? colorNum(clsDef.color) : 0xe8c060;

    const wx = this.map.spawn.x;
    const wy = this.map.spawn.y;
    this.player.x = wx;
    this.player.y = wy;
    const proj = toScreen(wx, wy, 0);
    this.stageProjX = proj.x;
    this.stageProjY = proj.y;

    this.playerSprite
      .setTexture(unitTextureKey(`hero-${classId}`, false, this.art))
      .setOrigin(0.5, this.art.unitOriginY)
      .setScale(unitDisplayScale(this.art, `hero-${classId}`) * 1.5)
      .setFlipX(false)
      .setFrame(0)
      .clearTint()
      .setAlpha(1)
      .setPosition(proj.x, proj.y)
      .setDepth(depthOf(wx, wy))
      .setVisible(true)
      .setActive(true);

    if (!this.showcaseRing) {
      this.showcaseRing = this.add
        .image(0, 0, "fx-vfx-twirl")
        .setBlendMode(Phaser.BlendModes.ADD);
    }
    const ringScalePx = (1.6 * Math.SQRT2 * 2 * ISO_K) / 256;
    this.showcaseRing
      .setTint(this.showcaseColor)
      .setScale(ringScalePx, ringScalePx * 0.52)
      .setPosition(proj.x, proj.y)
      .setDepth(-440)
      .setAlpha(0.5)
      .setVisible(true)
      .setActive(true);

    // 左右对称的两座燃烧火盆（世界坐标对称偏移使屏幕纯水平对称）
    const offsets: ReadonlyArray<readonly [number, number]> = [
      [-0.8, 0.8],
      [0.8, -0.8],
    ];
    for (let i = 0; i < 2; i++) {
      const off = offsets[i] as readonly [number, number];
      const tx = wx + off[0];
      const ty = wy + off[1];
      let spr = this.showcaseTorches[i];
      if (!spr) {
        spr = this.add.image(0, 0, "prop-torch");
        this.showcaseTorches.push(spr);
      }
      const ts = toScreen(tx, ty, 0);
      spr
        .setOrigin(0.5, 184 / 192)
        .setScale(this.art.propScale * 1.3)
        .setPosition(ts.x, ts.y)
        .setDepth(depthOf(tx, ty))
        .setAlpha(1)
        .setVisible(true)
        .setActive(true);

      let glow = this.showcaseGlows[i];
      if (!glow) {
        glow = this.add
          .image(0, 0, "fx-v2-orb")
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xff8c32);
        this.showcaseGlows.push(glow);
      }
      glow
        .setPosition(ts.x, ts.y - 6)
        .setScale(1.2, 0.62)
        .setDepth(-450)
        .setVisible(true)
        .setActive(true);
    }
    this.placeShowcaseCamera();
    this.showcasePlaceTimer = 0;
  }

  private placeShowcaseCamera(): void {
    const cam = this.cameras.main;
    const viewW = this.scale.width || window.innerWidth;
    const viewH = this.scale.height || window.innerHeight;
    const anchor = showcaseScreenAnchor(viewW, viewH);
    const z = cam.zoom || 1;
    const center = cameraCenterForScreenPoint(
      this.stageProjX,
      this.stageProjY,
      anchor.x,
      anchor.y,
      viewW,
      viewH,
      z,
    );
    cam.centerOn(center.x, center.y);
  }

  private hideShowcaseProps(): void {
    this.showcaseRing?.setVisible(false).setActive(false);
    for (const t of this.showcaseTorches) t.setVisible(false).setActive(false);
    for (const g of this.showcaseGlows) g.setVisible(false).setActive(false);
  }

  private onClassPreview(classId: ClassId): void {
    if (this.mode !== "start" || !this.art.isV2) return;
    this.setupStartShowcase(classId);
    const wx = this.player.x;
    const wy = this.player.y;
    switch (classId) {
      case "warrior":
        this.fxSprites.spawnTwirl(wx, wy, 1.8, this.showcaseColor);
        break;
      case "mage":
        this.fxSprites.spawnExplosion(wx + 0.8, wy + 0.2, 1.3, 0xff8a3d, 0);
        break;
      case "paladin":
        this.fxSprites.spawnTwirl(wx, wy, 1.6, 0xffd978);
        this.pf.burst("heal", 0xffe49a, wx, wy, 8, { z: 0.35 });
        break;
      case "hunter":
        this.pf.burst("spark", this.showcaseColor, wx + 0.5, wy - 0.3, 14, {
          z: 0.4,
          angle: -45,
          spread: 40,
        });
        break;
      case "priest":
        this.pf.burst("heal", 0xffe6a3, wx, wy, 14, { z: 0.35 });
        break;
      case "rogue":
        this.fxSprites.spawnSlash(wx + 0.5, wy - 0.2, -30, 0xc9a8ff, 2.2);
        break;
      case "shaman":
        this.pf.burst("spark", this.showcaseColor, wx + 0.4, wy - 0.4, 16, {
          z: 0.5,
          spread: 360,
        });
        this.spawnRing(wx, wy, this.showcaseColor, 2.4, 0.35, 0.8);
        break;
      case "demon-hunter":
        this.fxSprites.spawnSlash(
          wx + 0.4,
          wy - 0.2,
          -25,
          this.showcaseColor,
          2.4,
        );
        this.fxSprites.spawnSlash(
          wx + 0.4,
          wy - 0.2,
          25,
          this.showcaseColor,
          2.4,
        );
        break;
      case "monk":
        this.fxSprites.spawnTwirl(wx, wy, 1.8, this.showcaseColor);
        this.spawnBurst(wx, wy, this.showcaseColor, 0.4, 2.2, 0.2, 0.7);
        break;
    }
  }

  private updateStartShowcase(dt: number): void {
    if (!this.art.isV2 || !this.showcaseRing) return;
    this.showcaseTime += dt;
    this.showcasePlaceTimer -= dt;
    if (this.showcasePlaceTimer <= 0) {
      this.showcasePlaceTimer = 0.05;
      this.placeShowcaseCamera();
    }
    const frame = Math.floor(this.showcaseTime / 0.16) % this.art.idleFrames;
    this.playerSprite.setFrame(unitAnimFrameIndex(this.art, false, frame));
    this.showcaseRing.setRotation(this.showcaseTime * 0.35);
    for (let i = 0; i < this.showcaseGlows.length; i++) {
      this.showcaseGlows[i]?.setAlpha(
        0.28 * torchFlicker(this.showcaseTime, i * 2.3),
      );
    }
    this.fxSprites.update(dt);
    this.dressing.update(dt, this.showcaseTime);

    this.showcaseMoteTimer += dt;
    if (this.showcaseMoteTimer >= 0.22) {
      this.showcaseMoteTimer -= 0.22;
      this.showcaseMoteIndex++;
      const ang = this.showcaseMoteIndex * 2.39996;
      const rad = 0.75 + (this.showcaseMoteIndex % 3) * 0.25;
      this.pf.burst(
        "heal",
        this.showcaseColor,
        this.player.x + Math.cos(ang) * rad,
        this.player.y + Math.sin(ang) * rad,
        1,
        { z: 0.3 },
      );
    }
  }

  private backToStart(): void {
    this.resetStick();
    this.mode = "start";
    const lastClass = this.run?.classDef.id;
    this.run = null;
    this.clearField();
    this.playerSprite.setVisible(false);
    this.audio.enterTitle();
    this.ui.showStart(lastClass);
    this.setupStartShowcase(lastClass ?? this.showcaseClass);
  }

  private clearField(): void {
    this.clearLandmarkVisuals();
    this.fxSprites.clear();
    this.weaponTrail?.clear();
    this.skillFx?.clear();
    for (const o of this.orbitCasts) {
      o.active = false;
      for (const spr of o.sprites) {
        if (spr) spr.setVisible(false).setActive(false);
      }
    }
    for (const w of this.shadowWhips) {
      w.active = false;
    }
    this.arcaneBeamActive = false;
    this.arcaneBeamTime = 0;
    this.dressing?.clear();
    this.statusRings?.clear();
    for (const e of this.enemies) {
      e.active = false;
      if (e.sprite) e.sprite.setVisible(false).setActive(false).clearTint();
    }
    for (const h of this.enemyHazards) h.active = false;
    for (const b of this.bullets) {
      b.active = false;
      if (b.sprite) b.sprite.setVisible(false).setActive(false);
    }
    for (const c of this.coins) {
      c.active = false;
      if (c.sprite) c.sprite.setVisible(false).setActive(false);
    }
    for (const z of this.zones) {
      z.active = false;
      if (z.ring) z.ring.setVisible(false).setActive(false);
      if (z.fill) z.fill.setVisible(false).setActive(false);
      if (z.decal) z.decal.setVisible(false).setActive(false);
    }
    for (const r of this.rings) {
      r.active = false;
      if (r.sprite) r.sprite.setVisible(false).setActive(false);
    }
    for (const b of this.bursts) {
      b.active = false;
      if (b.sprite) b.sprite.setVisible(false).setActive(false);
    }
    for (const t of this.texts) {
      t.active = false;
      if (t.obj) t.obj.setVisible(false).setActive(false);
    }
    for (const m of this.spawnMarks) {
      m.active = false;
      if (m.sprite) m.sprite.setVisible(false).setActive(false);
    }
    for (const b of this.blasts) {
      b.active = false;
      if (b.sprite) b.sprite.setVisible(false).setActive(false);
    }
    for (const cb of this.chainBolts) cb.active = false;
    for (const c of this.chests) {
      c.active = false;
      if (c.sprite) c.sprite.setVisible(false).setActive(false);
      if (c.glow) c.glow.setVisible(false).setActive(false);
    }
    for (const w of this.flameWalls) w.active = false;
    for (const m of this.groundMines) m.active = false;
    for (const b of this.supplyBeacons) {
      b.active = false;
      b.landed = false;
      if (b.sprite) b.sprite.setVisible(false).setActive(false);
      if (b.glow) b.glow.setVisible(false).setActive(false);
    }
    for (const m of this.meteorStrikes) {
      m.active = false;
      m.warnTimer = 0;
      m.impacted = false;
    }
    for (const pool of this.blightPools) {
      pool.active = false;
      pool.life = 0;
      pool.tickTimer = 0;
    }
    this.mineSpawnTimer = 0;
    this.meteorSpawnTimer = 0;
    this.inChestChoice = false;
    this.pendingChestOffers.clear();
    this.chestChoiceLabels = {};
    this.ui?.updateBossBar(null);
    this.ui?.hideBossClear();
    for (const s of this.enemyShots) {
      s.active = false;
      if (s.sprite) s.sprite.setVisible(false).setActive(false);
    }
    for (const g of this.terrainGlows) {
      g.active = false;
      if (g.sprite) g.sprite.setVisible(false).setActive(false);
    }
    this.terrainGlowKey = "";
    this.enemyBars.clear();
    this.enemyGroundWarnings.clear();
    this.playerGlow.setVisible(false).setAlpha(0);
    if (this.decoySprite) this.decoySprite.setVisible(false).setActive(false);
  }

  /* ------------------------------------------------------------------ */
  /* 输入                                                                 */
  /* ------------------------------------------------------------------ */

  private onKeyDown(ev: KeyboardEvent): void {
    if (ev.repeat || ev.isComposing) return;
    // 不拦截浏览器/系统快捷键（Cmd/Ctrl+R、Cmd+1 等）
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const ae = document.activeElement;
    if (
      ae instanceof HTMLInputElement ||
      ae instanceof HTMLTextAreaElement ||
      ae instanceof HTMLSelectElement ||
      (ae instanceof HTMLElement && ae.isContentEditable)
    ) {
      return;
    }
    const key = ev.key;
    // 焦点在按钮/链接上时让空格/回车激活控件，不被冲刺快捷键抢占
    if (
      (ae instanceof HTMLButtonElement || ae instanceof HTMLAnchorElement) &&
      (key === " " || key === "Spacebar" || key === "Enter")
    ) {
      return;
    }
    if (key === " " || key === "Spacebar") {
      if (this.mode === "playing") {
        ev.preventDefault();
        this.tryDash();
      }
    } else if (key === "q" || key === "Q" || key === "e" || key === "E") {
      this.tryUlt();
    } else if (key === "f" || key === "F") {
      if (this.mode === "playing") {
        ev.preventDefault();
        this.tryClassSkill();
      }
    } else if (/^[1-6]$/.test(key)) {
      if (this.mode === "playing") {
        ev.preventDefault();
        this.tryCastSkillSlot(Number(key));
      }
    } else if (key === "Escape" || key === "p" || key === "P") {
      this.togglePause();
    } else if (key === "m" || key === "M") {
      this.toggleAudio();
    }
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (this.mode !== "playing" || this.stickId !== null) return;
    const cssX = pointer.x / this.viewDpr;
    const cssY = pointer.y / this.viewDpr;
    this.stickId = pointer.id;
    this.stickOrigin.x = cssX;
    this.stickOrigin.y = cssY;
    this.stickVec.x = 0;
    this.stickVec.y = 0;
    this.ui.showJoystick(cssX, cssY, 0, 0);
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (this.stickId !== pointer.id) return;
    const dx = pointer.x / this.viewDpr - this.stickOrigin.x;
    const dy = pointer.y / this.viewDpr - this.stickOrigin.y;
    writeJoystickInput(
      dx,
      dy,
      JOYSTICK_MAX_RADIUS_PX * PAGE_SCALE,
      JOYSTICK_DEADZONE_PX * PAGE_SCALE,
      this.stickInput,
    );
    this.stickVec.x = this.stickInput.x;
    this.stickVec.y = this.stickInput.y;
    this.ui.showJoystick(
      this.stickOrigin.x,
      this.stickOrigin.y,
      this.stickInput.knobX,
      this.stickInput.knobY,
    );
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    if (this.stickId !== pointer.id) return;
    this.resetStick();
  }

  private resetStick(): void {
    this.stickId = null;
    this.stickVec.x = 0;
    this.stickVec.y = 0;
    this.ui?.hideJoystick();
  }

  private readMoveDir(): Vec2 {
    if (this.stickId !== null) {
      const sx = this.stickVec.x;
      const sy = this.stickVec.y;
      if (Math.hypot(sx, sy) > 0.15) return screenDirToWorld(sx, sy);
      return { x: 0, y: 0 };
    }
    const k = this.keys;
    const sx =
      (k.D.isDown || k.RIGHT.isDown ? 1 : 0) -
      (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    const sy =
      (k.S.isDown || k.DOWN.isDown ? 1 : 0) -
      (k.W.isDown || k.UP.isDown ? 1 : 0);
    return screenDirToWorld(sx, sy);
  }

  private tryDash(): void {
    const run = this.run;
    if (!run || this.mode !== "playing") return;
    if (isChannelingUlt(run)) return;
    if (run.dashCooldown > 0 || this.dashTimer > 0) return;
    const dir = this.readMoveDir();
    const dx = dir.x !== 0 || dir.y !== 0 ? dir.x : this.facing.x;
    const dy = dir.x !== 0 || dir.y !== 0 ? dir.y : this.facing.y;
    const len = Math.hypot(dx, dy) || 1;
    this.dashDir = { x: dx / len, y: dy / len };
    this.facing = { ...this.dashDir };
    this.dashTimer = DASH_TIME;
    this.dashHourglassHit = false;
    run.dashCooldown =
      DASH_COOLDOWN * run.modifiers.cooldownMul * run.modifiers.dashCooldownMul;
    run.invuln = Math.max(run.invuln, DASH_INVULN_DURATION);
    armPerfectDodge(run);
    if (run.modifiers.dhDashShieldPct > 0) {
      grantShield(
        run,
        run.modifiers.dhDashShieldPct,
        Math.max(0.1, run.modifiers.dhDashShieldDur),
      );
    }
    if (run.modifiers.dashGuardDuration > 0) {
      run.dashGuardTimer = Math.max(
        run.dashGuardTimer,
        run.modifiers.dashGuardDuration,
      );
    }
    this.audio.sfx.dash();
    this.pf.burst("smoke", FX_COLOR.steel, this.player.x, this.player.y, 5, {
      z: 0.15,
    });
    this.spawnBurst(
      this.player.x,
      this.player.y,
      0xffffff,
      0.25,
      0.9,
      0.18,
      0.3,
    );
    this.syncHud();
  }

  /** 追猎沙漏：冲刺期间碰到敌人计数，每第 3 次命中随机缩短一个冷却中已学技能的冷却 */
  private tryHourglassDashHit(run: RunState): boolean {
    const p = this.player;
    let touched = false;
    for (const e of this.enemies) {
      if (!e.active) continue;
      if (Math.hypot(e.x - p.x, e.y - p.y) >= e.radius + p.radius) continue;
      touched = true;
      break;
    }
    if (!touched) return false;
    const seconds = relicHourglassOnDashHit(run);
    if (seconds > 0) {
      const skillId = applyHourglassCooldown(run, seconds, () =>
        run.rng.next(),
      );
      if (skillId) {
        this.spawnFloatLabel(
          p.x,
          p.y - 0.7,
          `追猎沙漏 -${seconds} 秒`,
          "#9be8ff",
        );
        this.spawnRing(p.x, p.y, 0x9be8ff, 1.6, 0.28, 0.7);
        this.pf.burst("spark", 0x9be8ff, p.x, p.y, 8, { z: 0.35 });
      }
    }
    return true;
  }

  /** 固定职业主动技能：法师唤醒（回血回蓝）/ 萨满大地护盾（层数减伤受击回血）/ 猎人向后跳跃（后跳 + 回血） */
  private tryClassSkill(): void {
    const run = this.run;
    if (!run || this.mode !== "playing") return;
    if (isChannelingUlt(run)) return;
    const def = run.classDef.classSkill;
    if (!def) return;
    const hpBefore = run.hp;
    if (!startClassSkill(run)) return;
    this.triggerPlayerAttackAnim(
      this.player.x + this.facing.x,
      this.player.y + this.facing.y,
      0.34,
      "cast",
    );
    const healed = run.hp - hpBefore;
    const p = this.player;
    const col = colorNum(run.classDef.color);
    if ((def.backDashDistanceMul ?? 0) > 0) {
      const dir = moveBackSwingDir(
        run.moveFacingX,
        run.moveFacingY,
        this.facing.x,
        this.facing.y,
      );
      const distance = classSkillBackJumpDistance(def);
      const startX = p.x;
      const startY = p.y;
      const steps = Math.max(1, Math.ceil(distance / 0.25));
      this.audio.sfx.dash();
      this.pf.burst("smoke", col, startX, startY, 8, { z: 0.2 });
      for (let i = 0; i < steps; i++) {
        const res = moveWithCollision(
          this.map,
          p,
          dir.x * (distance / steps),
          dir.y * (distance / steps),
        );
        if (res.hitX && res.hitY) break;
      }
      this.pf.burst("smoke", 0xdfe7e2, startX, startY, 6, { z: 0.15 });
      this.pf.burst("spark", col, p.x, p.y, 10, { z: 0.35 });
      this.pf.burst("heal", col, p.x, p.y, 8, { z: 0.35 });
      this.spawnRing(startX, startY, col, 1.2, 0.25, 0.65);
      this.spawnRing(p.x, p.y, col, 1.0, 0.25, 0.65);
      this.spawnFloatLabel(
        p.x,
        p.y - 0.55,
        `${def.name}${healed > 0.5 ? ` +${Math.round(healed)}` : ""}`,
        run.classDef.color,
      );
      this.syncHud();
      return;
    }
    if (isClassSkillChargeShield(run)) {
      const charges = run.classSkillCharges;
      this.audio.sfx.skill("shield");
      this.skillFx.spawnSigil(p.x, p.y, 2.2, "shield", col, 4, {
        alpha: 0.85,
        followPlayer: true,
      });
      this.spawnRing(p.x, p.y, col, 2.3, 0.35, 0.85);
      this.pf.burst("heal", col, p.x, p.y, 10, { z: 0.35 });
      this.pf.burst("spark", 0xf4d37e, p.x, p.y, 10, { z: 0.4 });
      this.spawnFloatLabel(
        p.x,
        p.y - 0.55,
        `${def.name} ${charges}层`,
        "#c8e6a0",
      );
      this.syncHud();
      return;
    }
    this.audio.sfx.skill("ice");
    this.skillFx.spawnSigil(p.x, p.y, 2.4, "rune", col, def.duration ?? 10, {
      alpha: 0.85,
      followPlayer: true,
    });
    this.skillFx.spawnVerticalPillar(
      p.x,
      p.y,
      1.4,
      10,
      0x9fe4ff,
      0.6,
      "arcane",
    );
    this.spawnRing(p.x, p.y, col, 2.2, 0.35, 0.85);
    this.pf.burst("heal", col, p.x, p.y, 12, { z: 0.35 });
    this.pf.burst("spark", 0x8ec5ff, p.x, p.y, 8, { z: 0.4 });
    this.spawnFloatLabel(p.x, p.y - 0.55, `${def.name}!`, "#8ec5ff");
    this.syncHud();
  }

  private tryUlt(): void {
    const run = this.run;
    if (!run || this.mode !== "playing" || run.ultCooldown > 0) return;
    const def = run.classDef;
    const area = run.modifiers.areaMul;
    run.ultCooldown = def.ultimate.cooldown * run.modifiers.cooldownMul;
    this.triggerPlayerAttackAnim(
      this.player.x + this.facing.x,
      this.player.y + this.facing.y,
      0.42,
      ultimateAttackClipFor(def.id),
    );
    const col = colorNum(def.color);
    this.audio.sfx.ult();
    const prevDamageTag = this.damageTag;
    this.damageTag = "ult";

    try {
      switch (def.id) {
        case "warrior":
          run.ultTimer = def.ultimate.duration;
          grantUltShield(run, ULT_WARRIOR_SHIELD_PCT, def.ultimate.duration);
          this.resolveEnemyTargets(
            (e) =>
              Math.hypot(e.x - this.player.x, e.y - this.player.y) <=
              ULT_WARRIOR_SLOW_RADIUS * area + e.radius,
            (e) =>
              this.applySlow(
                e,
                ULT_WARRIOR_SLOW_PCT,
                ULT_WARRIOR_SLOW_DURATION,
              ),
          );
          this.skillFx.spawnSigil(
            this.player.x,
            this.player.y,
            2.2,
            "shield",
            col,
            def.ultimate.duration,
            { alpha: 0.85, followPlayer: true },
          );
          this.spawnRing(
            this.player.x,
            this.player.y,
            col,
            ULT_WARRIOR_SLOW_RADIUS * area,
            0.4,
            0.5,
          );
          this.pf.burst("ice", FX_COLOR.ice, this.player.x, this.player.y, 14, {
            z: 0.25,
          });
          this.pf.burst("ember", col, this.player.x, this.player.y, 16, {
            z: 0.3,
          });
          this.pf.burst(
            "shard",
            FX_COLOR.gold,
            this.player.x,
            this.player.y,
            6,
            {
              z: 0.3,
            },
          );
          break;
        case "hunter":
          run.ultTimer = def.ultimate.duration;
          this.skillFx.spawnSigil(
            this.player.x,
            this.player.y,
            2.0,
            "crosshair",
            0xd8f26d,
            def.ultimate.duration,
            { alpha: 0.85, followPlayer: true },
          );
          this.spawnRing(this.player.x, this.player.y, col, 2.0, 0.3, 0.4);
          this.pf.burst("spark", col, this.player.x, this.player.y, 14, {
            z: 0.35,
          });
          this.pf.burst(
            "ember",
            FX_COLOR.rage,
            this.player.x,
            this.player.y,
            10,
            { z: 0.3 },
          );
          break;
        case "rogue":
          run.ultTimer = def.ultimate.duration;
          run.ultPulseTimer = ROGUE_BLADE_STORM_FIRST_TICK_DELAY;
          if (run.stealthTimer > 0) run.stealthTimer = 0;
          this.skillFx.spawnSigil(
            this.player.x,
            this.player.y,
            ROGUE_BLADE_STORM_RADIUS * area,
            "slash",
            col,
            def.ultimate.duration,
            { alpha: 0.85, followPlayer: true },
          );
          this.fxSprites.spawnTwirl(
            this.player.x,
            this.player.y,
            ROGUE_BLADE_STORM_RADIUS * area,
            col,
          );
          this.spawnRing(
            this.player.x,
            this.player.y,
            col,
            ROGUE_BLADE_STORM_RADIUS * area,
            0.32,
            0.4,
          );
          this.pf.burst("spark", col, this.player.x, this.player.y, 12, {
            z: 0.35,
          });
          this.pf.burst("ember", col, this.player.x, this.player.y, 10, {
            z: 0.3,
          });
          break;
        case "paladin":
          run.ultTimer = def.ultimate.duration;
          this.skillFx.spawnSigil(
            this.player.x,
            this.player.y,
            2.5,
            "holy-seal",
            col,
            def.ultimate.duration,
            { alpha: 0.9, followPlayer: true },
          );
          this.skillFx.spawnVerticalPillar(
            this.player.x,
            this.player.y,
            1.4,
            12,
            col,
            0.7,
            "holy",
          );
          this.spawnRing(this.player.x, this.player.y, col, 2.4, 0.35, 0.4);
          this.pf.burst("heal", col, this.player.x, this.player.y, 14, {
            z: 0.3,
          });
          this.pf.burst("spark", col, this.player.x, this.player.y, 8, {
            z: 0.35,
          });
          break;
        case "mage": {
          const target = this.nearestEnemy(
            this.player.x,
            this.player.y,
            11 * area,
          );
          const cx = target
            ? target.x
            : clampMapX(this.map, this.player.x + this.facing.x * 4, 1);
          const cy = target
            ? target.y
            : clampMapY(this.map, this.player.y + this.facing.y * 4, 1);
          const tickDamage = ultMageTickDamage(run);
          this.spawnZone(
            cx,
            cy,
            ULT_MAGE_RADIUS * area,
            def.ultimate.duration,
            ULT_MAGE_TICK_INTERVAL,
            tickDamage,
            col,
            ULT_MAGE_SLOW_PCT,
            ULT_MAGE_SLOW_DURATION,
            skillSigilTextureKey("snowflake"),
          );
          this.skillFx.spawnVerticalPillar(
            cx,
            cy,
            2.2,
            10,
            0x9fe4ff,
            0.5,
            "arcane",
          );
          this.pf.burst("ice", FX_COLOR.ice, cx, cy, 20, { z: 0.25 });
          this.pf.burst("ice", FX_COLOR.frost, cx, cy, 10, { z: 0.25 });
          this.cameras.main.shake(100, 0.005);
          break;
        }
        case "priest": {
          const radius = ULT_PRIEST_PLAGUE_RADIUS * area;
          const dotDps = ultPriestPlagueDps(run);
          const impactDamage = ultPriestPlagueImpactDamage(run);
          const ultOpts = { sourceTag: "ult" };
          this.resolveEnemyTargets(
            (e) =>
              Math.hypot(e.x - this.player.x, e.y - this.player.y) <=
              radius + e.radius,
            (e) => {
              const activationId = e.activationId;
              if (impactDamage > 0) {
                const r = this.rollPlayerDamage(
                  impactDamage,
                  ultCritBonus(run),
                );
                this.damageEnemy(e, r.amount, r.crit, true, ultOpts);
                if (!isSameActiveTarget(e, activationId)) return;
              }
              this.applyDot(
                e,
                dotDps,
                ULT_PRIEST_PLAGUE_DOT_DURATION,
                0,
                0,
                0,
                0,
                "ult-plague",
                true,
                ULT_PRIEST_PLAGUE_LIFESTEAL_PCT,
              );
            },
          );
          this.skillFx.spawnSigil(
            this.player.x,
            this.player.y,
            radius,
            "venom",
            col,
            0.9,
            { alpha: 0.95 },
          );
          this.spawnRing(this.player.x, this.player.y, col, radius, 0.4, 0.85);
          this.spawnBurst(
            this.player.x,
            this.player.y,
            col,
            0.5,
            radius,
            0.35,
            0.85,
          );
          this.pf.burst("smoke", col, this.player.x, this.player.y, 24, {
            z: 0.35,
          });
          this.pf.burst("shard", col, this.player.x, this.player.y, 16, {
            z: 0.35,
          });
          this.cameras.main.shake(80, 0.004);
          break;
        }
        case "shaman": {
          run.ultTimer = def.ultimate.duration;
          this.skillFx.spawnSigil(
            this.player.x,
            this.player.y,
            2.2,
            "rune",
            col,
            def.ultimate.duration,
            { alpha: 0.88, followPlayer: true },
          );
          this.skillFx.spawnVerticalPillar(
            this.player.x,
            this.player.y,
            1.5,
            10,
            col,
            0.6,
            "arcane",
          );
          this.spawnRing(this.player.x, this.player.y, col, 3.2, 0.35, 0.85);
          this.pf.burst("spark", col, this.player.x, this.player.y, 22, {
            z: 0.45,
          });
          this.pf.burst("ember", col, this.player.x, this.player.y, 12, {
            z: 0.35,
          });
          this.spawnFloatLabel(
            this.player.x,
            this.player.y - 0.6,
            "嗜血术!",
            def.color,
          );
          break;
        }
        case "monk": {
          run.ultTimer = def.ultimate.duration;
          this.dashTimer = 0;
          this.skillFx.spawnSigil(
            this.player.x,
            this.player.y,
            2.4,
            "rune",
            col,
            def.ultimate.duration,
            { alpha: 0.88, followPlayer: true },
          );
          this.skillFx.spawnVerticalPillar(
            this.player.x,
            this.player.y,
            1.5,
            10,
            0xffd166,
            0.6,
            "holy",
          );
          this.spawnRing(this.player.x, this.player.y, col, 2.8, 0.35, 0.85);
          this.pf.burst("heal", 0xffd166, this.player.x, this.player.y, 18, {
            z: 0.35,
          });
          this.pf.burst("spark", col, this.player.x, this.player.y, 12, {
            z: 0.4,
          });
          this.spawnFloatLabel(
            this.player.x,
            this.player.y - 0.55,
            `${def.ultimate.name}!`,
            "#ffd166",
          );
          break;
        }
        case "demon-hunter": {
          run.ultTimer = def.ultimate.duration;
          if (run.modifiers.dhTransformHealPct > 0) {
            const healed = heal(
              run,
              run.maxHp * run.modifiers.dhTransformHealPct,
            );
            if (healed > 0.5) {
              this.spawnFloatLabel(
                this.player.x,
                this.player.y - 0.5,
                `+${Math.round(healed)}`,
                "#a6f26a",
              );
            }
          }
          const radius = BALANCE.run.ultDemonHunterNovaRadius * area;
          const dmg =
            skillBaseDamage(
              run,
              def.startSkill,
              masteryStartCardId(run.classDef.id),
            ) * BALANCE.run.ultDemonHunterNovaDamageMul;
          let roll: { amount: number; crit: boolean } | null = null;
          this.resolveEnemyTargets(
            (e) =>
              Math.hypot(e.x - this.player.x, e.y - this.player.y) <=
              radius + e.radius,
            (e) => {
              roll ??= this.rollPlayerDamage(dmg, ultCritBonus(run));
              this.damageEnemy(e, roll!.amount, roll!.crit, true);
            },
          );
          this.skillFx.spawnSigil(
            this.player.x,
            this.player.y,
            2.4,
            "dark-eye",
            col,
            def.ultimate.duration,
            { alpha: 0.9, followPlayer: true },
          );
          this.skillFx.spawnVerticalPillar(
            this.player.x,
            this.player.y,
            1.6,
            12,
            col,
            0.6,
            "arcane",
          );
          this.spawnRing(this.player.x, this.player.y, col, radius, 0.4, 0.9);
          this.spawnBurst(
            this.player.x,
            this.player.y,
            col,
            0.45,
            radius,
            0.3,
            0.8,
          );
          this.pf.burst("ember", col, this.player.x, this.player.y, 22, {
            z: 0.4,
          });
          this.cameras.main.shake(90, 0.005);
          break;
        }
      }
    } finally {
      this.damageTag = prevDamageTag;
    }
    this.syncHud();
  }

  private togglePause(): void {
    if (this.mode === "playing") this.setPaused(true);
    else if (this.mode === "paused") this.setPaused(false);
  }

  private setPaused(paused: boolean): void {
    if (paused) {
      if (this.mode !== "playing") return;
      this.mode = "paused";
      this.resetStick();
      this.audio.setMode("paused");
      this.ui.showPause(true);
    } else {
      if (this.mode !== "paused") return;
      this.mode = "playing";
      this.audio.setMode("playing");
      this.ui.showPause(false);
      this.syncHud();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 主循环                                                               */
  /* ------------------------------------------------------------------ */

  update(_time: number, delta: number): void {
    this.updateMapStreaming(false);
    if (this.mode === "start") {
      this.updateStartShowcase(Math.min(Math.max(delta, 0) / 1000, 0.05));
      return;
    }
    const run = this.run;
    if (!run || this.mode !== "playing") return;
    const rawDt = delta / 1000;
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - rawDt);
      return;
    }
    const dt = Math.min(rawDt, 0.05);
    if (dt <= 0) return;

    run.time += dt;
    const cdMul = this.terrainCooldownMul();
    if (run.dashCooldown > 0)
      run.dashCooldown = Math.max(0, run.dashCooldown - dt * cdMul);
    if (run.ultCooldown > 0)
      run.ultCooldown = Math.max(0, run.ultCooldown - dt * cdMul);
    if (run.classSkillCooldown > 0)
      run.classSkillCooldown = Math.max(0, run.classSkillCooldown - dt * cdMul);
    if (run.invuln > 0) {
      run.invuln = Math.max(0, run.invuln - dt);
      if (run.invuln <= 0) disarmPerfectDodge(run);
    }
    updateCombo(run, dt);
    tickCombatBuffs(run, dt);
    tickPerfectDodge(run, dt);
    const bladeStormTicks = tickRogueBladeStorm(run, dt);
    for (let i = 0; i < bladeStormTicks; i++) this.castRogueBladeStormTick();
    tickMonkUltDrinkInPlace(run, dt);
    tickUltAndShieldTimers(run, dt);

    this.updatePlayer(dt);
    this.stepCurrentRegionDwell(dt);
    this.updateUltAura(dt);
    this.updateFlow(dt);
    this.updateTerrainTick(dt);
    if (this.mode !== "playing") return;
    regenMana(run, dt);
    regenEnergy(run, dt);
    tickClassSkill(run, dt);
    regenRage(run, dt);
    tickFinisherCooldown(run, dt * cdMul);
    if (canAutoCastFinisher(run)) this.castFinisher();
    const chaliceDrops = stepRelicTimers(run, dt);
    for (let i = 0; i < chaliceDrops; i++) {
      this.dropHealOrb(
        this.player.x + (i % 2 === 0 ? 0.7 : -0.7),
        this.player.y + 0.5,
      );
    }
    this.updateSkillCooldowns(dt);
    this.updateStartSkillAuto();
    if (this.mode !== "playing") return;
    this.updateSpawning(dt);
    this.updateEventSchedule(dt);
    if (this.mode !== "playing") return;
    this.updateBossSchedule(dt);
    this.updateTerrainEvents(dt);
    if (this.mode !== "playing") return;
    this.updateSpawnMarks(dt);
    this.updateEnemies(dt);
    if (this.mode !== "playing") return;
    this.updateLandmarks(dt);
    if (this.mode !== "playing") return;
    this.updateBlasts(dt);
    if (this.mode !== "playing") return;
    this.updateBullets(dt);
    if (this.mode !== "playing") return;
    this.updateEnemyShots(dt);
    if (this.mode !== "playing") return;
    this.updateEnemyHazards(dt);
    if (this.mode !== "playing") return;
    this.updateFieldHazards(dt);
    if (this.mode !== "playing") return;
    this.updateZones(dt);
    if (this.mode !== "playing") return;
    this.updateCoins(dt);
    if (this.mode !== "playing") return;
    this.updateChests(dt);
    if (this.mode !== "playing") return;
    this.updateFx(dt);
    this.fxSprites.update(dt);
    this.updateOrbitCasts(dt);
    this.updateShadowWhips(dt);
    this.updateArcaneBeam(dt);
    this.skillFx.update(dt, this.player.x, this.player.y);
    this.dressing.update(dt, run.time);
    this.updateGroundFootsteps(dt);
    this.updateStatusRings();
    const moteKind = ambientThemeMoteKind(this.map.theme);
    if (!this.art.fxLow) {
      this.ambientMoteTimer -= dt;
      if (this.ambientMoteTimer <= 0) {
        this.ambientMoteTimer = 0.16;
        const ang = run.fxRng.range(0, Math.PI * 2);
        const rad = run.fxRng.range(3.5, 8);
        this.pf.burst(
          moteKind,
          groundPaletteFor(this.map.theme).moteColor,
          this.player.x + Math.cos(ang) * rad,
          this.player.y + Math.sin(ang) * rad,
          1,
          { z: 0.8 },
        );
      }
    }
    if (this.art.isV2) {
      this.fxSprites.drawGroundShadows(
        this.player.x,
        this.player.y,
        this.player.radius,
        this.playerSprite.visible,
        this.enemies,
      );
    }
    this.syncPlayerSprite();
    this.syncDecoySprite();

    this.hudTimer += dt;
    if (this.hudTimer >= HUD_INTERVAL) {
      this.hudTimer = 0;
      this.syncHud();
    }
    this.musicTimer += dt;
    if (this.musicTimer >= 0.12) {
      this.musicTimer = 0;
      this.refreshMusic();
    }
    this.minimapTimer += dt;
    if (this.minimapTimer >= 0.25) {
      this.minimapTimer = 0;
      this.ui.updateMinimap(
        this.map,
        this.player.x,
        this.player.y,
        this.run?.landmarks,
        this.run?.regions,
      );
    }
  }

  /** 按缓存片区 key 推进滞留计时，避免每帧构造坐标对象与 key 字符串 */
  private stepCurrentRegionDwell(dt: number): void {
    const run = this.run;
    if (!run) return;
    const size = BALANCE.mapgen.districtSize;
    const dx = Math.floor(this.player.x / size);
    const dy = Math.floor(this.player.y / size);
    if (dx !== this.regionCellDx || dy !== this.regionCellDy) {
      this.regionCellDx = dx;
      this.regionCellDy = dy;
      this.regionKey = regionKeyFromCell(dx, dy);
    }
    stepRegionDwellByKey(run.regions, this.regionKey, dt);
  }

  private updateMapStreaming(forcePrime: boolean): void {
    const cam = this.cameras.main;
    const zoom = cam.zoom || 1;
    const halfW = ((this.scale.width || window.innerWidth) / zoom) * 0.5 + 160;
    const halfH =
      ((this.scale.height || window.innerHeight) / zoom) * 0.5 + 160;
    const csx = (this.player.x - this.player.y) * ISO_K;
    const csy = (this.player.x + this.player.y) * 0.5 * ISO_K;
    this.groundPool.update(
      csx - halfW,
      csy - halfH,
      csx + halfW,
      csy + halfH,
      forcePrime ? 999 : undefined,
    );
    this.propPool.refresh(this.player.x, this.player.y, forcePrime);
    this.structures.refresh(this.player.x, this.player.y, forcePrime);
    this.dressing.refresh(this.player.x, this.player.y, forcePrime);
    this.propPool.updateCanopyAlpha(this.player.x, this.player.y);
    this.structures.updateOcclusion(this.player.x, this.player.y, 1 / 60);
  }

  private clearLandmarkVisuals(): void {
    for (const slot of this.landmarkSlots) {
      slot.ring?.setVisible(false).setActive(false);
      slot.fill?.setVisible(false).setActive(false);
    }
    this.nearbyLandmarks = [];
    this.landmarkScanTimer = 0;
    this.springInsideNow.clear();
  }

  private syncLandmarkRingVisuals(store: LandmarkStore): void {
    for (let i = 0; i < this.landmarkSlots.length; i++) {
      const slot = this.landmarkSlots[i] as {
        ring: Phaser.GameObjects.Image | null;
        fill: Phaser.GameObjects.Image | null;
      };
      const lm = this.nearbyLandmarks[i];
      if (!lm) {
        slot.ring?.setVisible(false).setActive(false);
        slot.fill?.setVisible(false).setActive(false);
        continue;
      }
      const style = landmarkMarkerStyle(store[lm.id], lm.kind);
      const radius =
        lm.kind === "shrine"
          ? SPRING_RADIUS
          : lm.kind === "altar"
            ? ALTAR_TRIGGER_RADIUS
            : CACHE_TRIGGER_RADIUS;
      const s = toScreen(lm.x, lm.y, 0.02);
      const rs = ringScale(radius);
      if (!slot.ring) {
        slot.ring = this.add
          .image(0, 0, "fx-ring")
          .setOrigin(0.5, 0.5)
          .setDepth(-900);
      }
      slot.ring
        .setPosition(s.x, s.y)
        .setScale(rs.x, rs.y)
        .setTint(style.color)
        .setAlpha(style.alpha)
        .setVisible(true)
        .setActive(true);
      if (!slot.fill) {
        slot.fill = this.add
          .image(0, 0, "fx-burst")
          .setOrigin(0.5, 0.5)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(-950);
      }
      slot.fill
        .setPosition(s.x, s.y)
        .setScale(rs.x * 0.95, rs.y * 0.95)
        .setTint(style.color)
        .setAlpha(style.alpha * 0.18)
        .setVisible(true)
        .setActive(true);
    }
  }

  private updateLandmarks(dt: number): void {
    const run = this.run;
    if (!run) return;
    const px = this.player.x;
    const py = this.player.y;
    this.landmarkScanTimer -= dt;
    if (this.landmarkScanTimer <= 0) {
      this.landmarkScanTimer = 0.25;
      this.nearbyLandmarks = listLandmarks(this.map, px, py, 64);
      this.syncLandmarkRingVisuals(run.landmarks);
      this.checkHouseChests(run);
      // 附近地标的环境微光粒子（用表现随机流，不消耗玩法 rng）
      for (const lm of this.nearbyLandmarks) {
        const d2 = (lm.x - px) ** 2 + (lm.y - py) ** 2;
        if (d2 > 18 * 18) continue;
        if (lm.kind === "shrine") {
          if (
            landmarkProgressOf(run.landmarks, lm.id).springLeftPct > 0 &&
            run.fxRng.next() < 0.4
          ) {
            this.pf.burst(
              "heal",
              0x69e2d2,
              lm.x + (run.fxRng.next() - 0.5) * 3,
              lm.y + (run.fxRng.next() - 0.5) * 3,
              1,
              { z: 0.2 },
            );
          }
        } else if (lm.kind === "altar") {
          if (
            !landmarkProgressOf(run.landmarks, lm.id).altarLit &&
            run.fxRng.next() < 0.35
          ) {
            this.pf.burst(
              "spark",
              0xffb347,
              lm.x + (run.fxRng.next() - 0.5) * 3,
              lm.y + (run.fxRng.next() - 0.5) * 3,
              1,
              { z: 0.3 },
            );
          }
        } else if (
          landmarkProgressOf(run.landmarks, lm.id).cacheStatus === "dormant" &&
          run.fxRng.next() < 0.3
        ) {
          this.pf.burst(
            "spark",
            FX_COLOR.gold,
            lm.x + (run.fxRng.next() - 0.5) * 3,
            lm.y + (run.fxRng.next() - 0.5) * 3,
            1,
            { z: 0.3 },
          );
        }
      }
    }

    this.springFxTimer -= dt;
    const missingHpFrac =
      run.maxHp > 0 ? Math.max(0, (run.maxHp - run.hp) / run.maxHp) : 0;
    for (const lm of this.nearbyLandmarks) {
      const dist = Math.hypot(lm.x - px, lm.y - py);
      const p = landmarkProgressOf(run.landmarks, lm.id);
      if (lm.kind === "shrine") {
        const inside = dist <= SPRING_RADIUS;
        const wasInside = this.springInsideNow.has(lm.id);
        if (inside && !wasInside) {
          this.springInsideNow.add(lm.id);
          this.spawnFloatLabel(
            px,
            py - 0.6,
            p.springLeftPct > 0 ? "灵泉石环 · 生命回复中" : "灵泉已枯竭",
            "#69e2d2",
          );
          if (p.springLeftPct > 0) {
            markRegionVisited(run.regions, lm.x, lm.y, "shrine", run.time);
            this.audio.sfx.cardPick();
          }
        } else if (!inside && wasInside) {
          this.springInsideNow.delete(lm.id);
        }
        const beforeLeft = p.springLeftPct;
        const frac = stepSpring(p, inside, dt, missingHpFrac);
        if (frac > 0) {
          heal(run, run.maxHp * frac);
          if (this.springFxTimer <= 0) {
            this.springFxTimer = 1.1;
            this.pf.burst("heal", 0x69e2d2, px, py, 8, { z: 0.25 });
            this.spawnRing(px, py, 0x69e2d2, 1.4, 0.45, 0.55);
            this.spawnFloatLabel(px, py - 0.5, "+灵泉", "#7bf0d6");
          }
          if (beforeLeft > 0 && p.springLeftPct <= 0) {
            this.spawnFloatLabel(lm.x, lm.y - 0.5, "灵泉枯竭", "#8aa3a0");
            this.syncLandmarkRingVisuals(run.landmarks);
          }
        }
        continue;
      }

      if (lm.kind === "altar") {
        if (!p.altarLit && dist <= ALTAR_TRIGGER_RADIUS) {
          if (triggerAltar(p)) {
            markRegionVisited(run.regions, lm.x, lm.y, "altar", run.time);
            this.dropChest(lm.x, lm.y, "silver");
            this.audio.sfx.combo();
            this.spawnRing(lm.x, lm.y, 0xffe07a, 4.2, 0.5, 0.85);
            this.pf.burst("spark", 0xffe07a, lm.x, lm.y, 20, { z: 0.35 });
            this.spawnFloatLabel(
              lm.x,
              lm.y - 0.8,
              "祭坛点亮 · 宝箱显现",
              "#ffe07a",
            );
            this.ui.showBanner(
              "古老祭坛已点亮！",
              "片区已探访并重置刷怪节奏，开启祭坛中央宝箱领取奖励",
              "#ffe07a",
            );
            this.bannerTimer = 3.2;
            this.syncLandmarkRingVisuals(run.landmarks);
          }
        }
        continue;
      }

      if (p.cacheStatus === "dormant" && dist <= CACHE_TRIGGER_RADIUS) {
        let freeSlots = 0;
        for (const e of this.enemies) if (!e.active) freeSlots++;
        if (freeSlots < 4) continue;
        if (triggerCache(p)) {
          const spawned = this.spawnCacheGuards(lm.x, lm.y, lm.id, run.level);
          if (spawned <= 0) {
            abortCacheSpawn(p);
            continue;
          }
          markRegionVisited(run.regions, lm.x, lm.y, "ruin", run.time);
          this.audio.sfx.elite();
          this.ui.showBanner(
            "古遗迹守卫苏醒！",
            `击破 ${spawned} 只守卫开启宝藏（小心词缀精英）`,
            "#f2c96b",
          );
          this.bannerTimer = 3.2;
          this.spawnRing(lm.x, lm.y, 0xf2c96b, CACHE_TRIGGER_RADIUS, 0.6, 0.75);
          this.syncLandmarkRingVisuals(run.landmarks);
        }
      } else if (p.cacheStatus === "fighting") {
        let alive = 0;
        for (const e of this.enemies) {
          if (e.active && e.landmarkId === lm.id) alive++;
        }
        if (stepCacheFight(p, alive, dt)) {
          this.rewardCache(lm.x, lm.y);
          this.syncLandmarkRingVisuals(run.landmarks);
        }
      }
    }
  }

  /** 玩家走进可进入小屋时，在该屋室内宝箱位生成一次性宝箱 */
  private checkHouseChests(run: RunState): void {
    const px = this.player.x;
    const py = this.player.y;
    const ptx = Math.floor(px);
    const pty = Math.floor(py);
    const structs = listStructuresInRect(
      this.map,
      ptx - 1,
      pty - 1,
      ptx + 1,
      pty + 1,
    );
    for (const s of structs) {
      if (s.role !== "house" || !s.chestSpot) continue;
      if (run.lootedHouseChests[s.id]) continue;
      if (!structureContainsPoint(s, px, py)) continue;
      run.lootedHouseChests[s.id] = true;
      const tier = houseChestTierFor(s);
      const col = tier === "gold" ? 0xffd166 : 0xd7e0ee;
      this.dropChest(s.chestSpot.x, s.chestSpot.y, tier);
      this.audio.sfx.cardPick();
      this.spawnRing(s.cx, s.cy, col, 2.2, 0.4, 0.7);
      this.pf.burst("spark", col, s.chestSpot.x, s.chestSpot.y, 12, {
        z: 0.3,
      });
      this.spawnFloatLabel(
        px,
        py - 0.6,
        "屋内发现宝箱！",
        tier === "gold" ? "#ffd166" : "#d7e0ee",
      );
    }
  }

  private spawnCacheGuards(
    cx: number,
    cy: number,
    landmarkId: string,
    level: number,
  ): number {
    const run = this.run;
    if (!run) return 0;
    const count = cacheGuardCount(level);
    const kinds: readonly EnemyKindId[] = [
      "slime",
      "runner",
      "brute",
      "spitter",
      "charger",
    ];
    const p = this.player;
    let placed = 0;
    for (let i = 0; i < count; i++) {
      const kind = kinds[(i * 2 + 1) % kinds.length] as EnemyKindId;
      const bodyR = getEnemy(kind).radius * 1.3;
      let spot: { x: number; y: number } | null = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const ang =
          (i / count) * Math.PI * 2 +
          run.rng.range(-0.35, 0.35) +
          attempt * 0.4;
        const rad = 4.8 + run.rng.range(0, 1.6);
        const gx = cx + Math.cos(ang) * rad;
        const gy = cy + Math.sin(ang) * rad;
        if (!inPlayableBounds(this.map, gx, gy, 1.2)) continue;
        if (isBlockedAt(this.map, gx, gy, bodyR)) continue;
        if (Math.hypot(gx - p.x, gy - p.y) < 3.2) continue;
        spot = { x: gx, y: gy };
        break;
      }
      if (!spot) continue;
      const forceAffix =
        i === 0 ? "swift" : i === 4 && level >= 8 ? "volatile" : undefined;
      const ok = this.placeEnemy(spot.x, spot.y, kind, {
        landmarkId,
        forceAffix,
        forceNoElite: !forceAffix,
      });
      if (ok) {
        placed++;
        this.spawnRing(spot.x, spot.y, 0xff7a45, 1.1, 0.45, 0.65);
      }
    }
    return placed;
  }

  private rewardCache(x: number, y: number): void {
    const run = this.run;
    if (!run) return;
    const added = grantRerolls(run, CACHE_REROLL_REWARD);
    if (rollMagnetOrbDrop(() => run.rng.next(), run.level))
      this.dropMagnetOrb(x, y);
    this.dropHealOrb(x, y);
    for (let i = 0; i < CACHE_COIN_COUNT; i++) {
      const ang = (i / CACHE_COIN_COUNT) * Math.PI * 2;
      const r = 0.5 + (i % 3) * 0.45;
      this.dropCoin(
        x + Math.cos(ang) * r,
        y + Math.sin(ang) * r,
        CACHE_COIN_VALUE,
      );
    }
    this.spawnBurst(x, y, FX_COLOR.gold, 0.4, 2.8, 0.3, 0.8);
    this.spawnRing(x, y, FX_COLOR.gold, 4, 0.55, 0.85);
    this.pf.burst("spark", FX_COLOR.gold, x, y, 22, { z: 0.35 });
    this.audio.sfx.combo();
    this.spawnFloatLabel(
      x,
      y - 0.8,
      added > 0 ? `宝藏 +${added} 重抽` : "宝藏开启！",
      "#ffd75e",
    );
    this.ui.showBanner(
      "古遗迹宝藏已开启！",
      added > 0
        ? `奖励 +${added} 次重抽（剩 ${run.rerollsLeft} 次）、治疗宝珠与金币`
        : "重抽已达上限，金币与治疗宝珠已洒落",
      "#ffd75e",
    );
    this.bannerTimer = 3.2;
  }

  /** 把当前局内状态（近身敌人数、连杀、精英存在）映射为音乐分层强度 */
  private refreshMusic(): void {
    const run = this.run;
    if (!run) return;
    let nearEnemies = 0;
    let eliteAlive = false;
    let bossAlive = false;
    const px = this.player.x;
    const py = this.player.y;
    for (const e of this.enemies) {
      if (!e.active) continue;
      if (e.elite) eliteAlive = true;
      if (e.bossKind) bossAlive = true;
      if (Math.hypot(e.x - px, e.y - py) <= 8) nearEnemies += 1;
    }
    this.audio.updateIntensity(
      run.time,
      nearEnemies,
      run.combo,
      eliteAlive,
      bossAlive,
    );
  }

  private updatePlayer(dt: number): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    if (tileAt(this.map, Math.floor(p.x), Math.floor(p.y)) === "rune") {
      refreshRuneSpeedBuff(run);
    }

    let moving = false;
    let moveX = 0;
    let moveY = 0;
    const wasDashing = this.dashTimer > 0;
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      if (wasDashing && this.dashTimer <= 0) this.spawnShadowCloakTrail();
      const step = DASH_SPEED * dt;
      moveWithCollision(
        this.map,
        p,
        this.dashDir.x * step,
        this.dashDir.y * step,
      );
      if (
        !this.dashHourglassHit &&
        hasRelic(run, "hunter-hourglass") &&
        this.tryHourglassDashHit(run)
      ) {
        this.dashHourglassHit = true;
      }
      moving = true;
      moveX = this.dashDir.x;
      moveY = this.dashDir.y;
      run.moveFacingX = moveX;
      run.moveFacingY = moveY;
    } else if (!isChannelingUlt(run)) {
      const dir = this.readMoveDir();
      if (dir.x !== 0 || dir.y !== 0) {
        this.facing.x = dir.x;
        this.facing.y = dir.y;
        run.moveFacingX = dir.x;
        run.moveFacingY = dir.y;
        moving = true;
        moveX = dir.x;
        moveY = dir.y;
      }
      const eff = this.effectiveTerrainAt(p.x, p.y);
      const speed = moveSpeedOf(run) * eff.speedMul;
      moveWithCollision(this.map, p, dir.x * speed * dt, dir.y * speed * dt);
    }

    // 行走 / 待机序列帧 + 水平朝向翻转（屏幕方向）
    const sdir = worldDirToScreen(moveX, moveY);
    if (moving) {
      const flags = stepUnitFacing(this.playerFacing, sdir.x, sdir.y, this.art);
      if (flags & FACING_BACK_CHANGED) {
        const heroKey = `hero-${run.classDef.id}`;
        this.playerSprite
          .setTexture(unitTextureKey(heroKey, this.playerFacing.back, this.art))
          .setOrigin(0.5, this.art.unitOriginY)
          .setScale(unitDisplayScale(this.art, heroKey))
          .setFrame(unitAnimFrameIndex(this.art, moving, this.animFrame));
      }
      if (flags & (FACING_BACK_CHANGED | FACING_FLIP_CHANGED)) {
        this.playerSprite.setFlipX(this.playerFacing.flip);
      }
    }
    this.updatePlayerAnim(dt, moving);
    updateStandStill(run, moving, dt);

    const regen = run.modifiers.regen + ultRegenPerSec(run);
    if (regen > 0) heal(run, regen * dt);
    const bloodCrazeHeal = bloodCrazeHealAmount(run, dt);
    if (bloodCrazeHeal > 0) heal(run, bloodCrazeHeal);
    const secondWindHeal = secondWindHealAmount(run, dt);
    if (secondWindHeal > 0) heal(run, secondWindHeal);
    const spiritTapMana = spiritTapManaGain(run, dt);
    if (spiritTapMana > 0) {
      run.resource = Math.min(
        run.classDef.resource.max,
        run.resource + spiritTapMana,
      );
    }
    const boon = this.playerTerrainBoon();
    if (boon.regenPctPerSec > 0) {
      heal(run, run.maxHp * boon.regenPctPerSec * dt);
    }
  }

  private triggerPlayerAttackAnim(
    targetX: number,
    targetY: number,
    duration = 0.32,
    clip: AttackClip = "basic",
  ): void {
    if (!this.art.isV2 || this.mode !== "playing" || !this.run) return;
    const classId = this.run.classDef.id;
    const resolved = resolveAttackClip(classId, clip);
    this.playerAttackClip = resolved;
    this.playerAttackDur =
      resolved === "basic"
        ? attackClipDuration("basic", { classId, duration })
        : attackClipDuration(resolved, { classId });
    this.playerAttackTimer = this.playerAttackDur;
    this.playerAttackElapsed = 0;
    const sdir = worldDirToScreen(
      targetX - this.player.x,
      targetY - this.player.y,
    );
    this.playerAttackAimAngle = Math.atan2(sdir.y, sdir.x);
    stepUnitFacing(this.playerFacing, sdir.x, sdir.y, this.art);
    this.playerSprite.setFlipX(this.playerFacing.flip);
  }

  private updatePlayerAnim(dt: number, moving: boolean): void {
    const run = this.run;
    if (this.art.isV2 && run && this.playerAttackTimer > 0) {
      this.playerAttackTimer = Math.max(0, this.playerAttackTimer - dt);
      this.playerAttackElapsed = this.playerAttackDur - this.playerAttackTimer;
      const state = attackFrameStateInto(
        this.playerAttackElapsed,
        this.playerAttackDur,
        this.playerAttackClip,
        this.playerAttackState,
      );
      const foot = toScreen(this.player.x, this.player.y);
      const swingK = attackSwingProgress(
        this.playerAttackElapsed,
        this.playerAttackDur,
        this.playerAttackClip,
      );
      this.weaponTrail.update(
        dt,
        run.classDef.id,
        this.playerAttackClip,
        this.playerAttackAimAngle,
        foot.x,
        foot.y,
        swingK,
        depthOf(this.player.x, this.player.y) + 0.72,
      );
      // 站立时播放完整动作序列；移动中至少播放前摇+出手帧（保证攻击姿态可见），
      // 收势阶段再切回奔跑帧，兼顾可见动作与避免长时间站立滑步。
      const showAction =
        !moving || state.phase === "windup" || state.phase === "active";
      if (showAction) {
        const heroBase = `hero-${run.classDef.id}`;
        let atkKey = heroAttackSheetKey(
          run.classDef.id,
          this.playerAttackClip,
          this.playerFacing.back,
          true,
        );
        if (!this.textures.exists(atkKey)) {
          atkKey = heroAttackSheetKey(
            run.classDef.id,
            "basic",
            this.playerFacing.back,
            true,
          );
        }
        if (this.playerSprite.texture.key !== atkKey) {
          this.playerSprite
            .setTexture(atkKey)
            .setOrigin(0.5, this.art.unitOriginY)
            .setScale(unitDisplayScale(this.art, heroBase));
        }
        this.playerSprite
          .setFlipX(this.playerFacing.flip)
          .setFrame(state.frame);
        if (this.playerAttackTimer > 0) return;
      }
    } else if (this.art.isV2 && run) {
      // 非攻击帧也推进拖尾渐隐
      this.weaponTrail.update(
        dt,
        run.classDef.id,
        this.playerAttackClip,
        this.playerAttackAimAngle,
        0,
        0,
        -1,
        0,
      );
    }
    if (this.art.isV2 && run) {
      const heroBase = `hero-${run.classDef.id}`;
      const baseKey = unitTextureKey(
        heroBase,
        this.playerFacing.back,
        this.art,
      );
      if (this.playerSprite.texture.key !== baseKey) {
        this.playerSprite
          .setTexture(baseKey)
          .setOrigin(0.5, this.art.unitOriginY)
          .setScale(unitDisplayScale(this.art, heroBase));
      }
    }

    if (moving !== this.animMoving) {
      this.animMoving = moving;
      this.animTimer = 0;
      this.animFrame = 0;
      this.playerSprite.setFrame(unitAnimFrameIndex(this.art, moving, 0));
      return;
    }
    this.animTimer += dt;
    const dur = animFrameDurationOf(this.art, moving);
    if (this.animTimer < dur) return;
    this.animTimer -= dur;
    this.animFrame =
      (this.animFrame + 1) %
      (moving ? this.art.runFrames : this.art.idleFrames);
    this.playerSprite.setFrame(
      unitAnimFrameIndex(this.art, moving, this.animFrame),
    );
  }

  /** 世界方向 → 屏幕角度（度，0 = 向右，顺时针），用于 directional 粒子喷射 */
  private screenAngle(dx: number, dy: number): number {
    const s = worldDirToScreen(dx, dy);
    return (Math.atan2(s.y, s.x) * 180) / Math.PI;
  }

  /** 剑刃乱舞单跳旋风：对周围半径 6 格敌人结算一次范围伤害并播刀光 */
  private castRogueBladeStormTick(): void {
    const run = this.run;
    if (!run || this.mode !== "playing") return;
    const p = this.player;
    const radius = ROGUE_BLADE_STORM_RADIUS * run.modifiers.areaMul;
    const col = colorNum(run.classDef.color);
    const prevTag = this.damageTag;
    this.damageTag = "ult";
    try {
      let roll: { amount: number; crit: boolean } | null = null;
      this.resolveEnemyTargets(
        (e) => Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius,
        (e) => {
          roll ??= this.rollPlayerDamage(
            rogueBladeStormTickDamage(run),
            ultCritBonus(run),
            false,
            false,
          );
          this.damageEnemy(e, roll.amount, roll.crit, true);
        },
      );
    } finally {
      this.damageTag = prevTag;
    }
    this.fxSprites.spawnTwirl(p.x, p.y, radius, col);
    const spinDeg = run.time * 800;
    this.fxSprites.spawnSlash(p.x, p.y, spinDeg, col, radius * 0.72);
    this.fxSprites.spawnSlash(p.x, p.y, spinDeg + 180, col, radius * 0.72);
    this.triggerPlayerAttackAnim(
      p.x + Math.cos(run.time * 14),
      p.y + Math.sin(run.time * 14),
      0.3,
      "spin",
    );
  }

  /** 持续型大招（增益类）期间在角色周身持续发射粒子 */
  private updateUltAura(dt: number): void {
    const run = this.run;
    if (!run || run.ultTimer <= 0) return;
    this.auraTimer -= dt;
    if (this.auraTimer > 0) return;
    this.auraTimer = 0.06;
    const col = colorNum(run.classDef.color);
    const ang = run.fxRng.range(0, Math.PI * 2);
    const rad = run.fxRng.range(0.35, 0.85);
    const preset =
      run.classDef.id === "monk"
        ? "heal"
        : run.classDef.id === "hunter" || run.classDef.id === "rogue"
          ? "spark"
          : "ember";
    this.pf.burst(
      preset,
      col,
      this.player.x + Math.cos(ang) * rad,
      this.player.y + Math.sin(ang) * rad,
      1,
      {
        z: 0.2,
      },
    );
  }

  private updateFlow(dt: number): void {
    const p = this.player;
    const ptx = Math.floor(p.x);
    const pty = Math.floor(p.y);
    this.flowTimer -= dt;
    const movedCell = ptx !== this.lastFlowTx || pty !== this.lastFlowTy;
    if (movedCell) {
      if (this.flow.update(this.map, ptx, pty, p.x, p.y)) {
        this.lastFlowTx = ptx;
        this.lastFlowTy = pty;
      }
      this.refreshTerrainFx();
      this.flowTimer = FLOW_INTERVAL;
    } else if (this.flowTimer <= 0) {
      this.flow.update(this.map, ptx, pty, p.x, p.y);
      this.flowTimer = FLOW_INTERVAL;
    }
  }

  /** 叠加当前地形事件后的实际地形效果（monster=true 时享受更高危险加成、不吃增益） */
  private effectiveTerrainAt(
    x: number,
    y: number,
    boss = false,
    monster = false,
  ): TerrainEffect {
    const base = terrainEffectAt(this.map, x, y, boss);
    return terrainEventEffect(base, this.terrainEvent.active, boss, monster);
  }

  /** 玩家当前所在地形的事件增益 */
  private playerTerrainBoon(): TerrainBoon {
    const kind = tileAt(
      this.map,
      Math.floor(this.player.x),
      Math.floor(this.player.y),
    );
    return terrainEventBoon(kind, this.terrainEvent.active);
  }

  /** 站在符文/事件增益地形上时的冷却回复倍率 */
  private terrainCooldownMul(): number {
    const kind = tileAt(
      this.map,
      Math.floor(this.player.x),
      Math.floor(this.player.y),
    );
    const base = terrainCooldownRecoveryMul(kind, this.terrainEvent.active);
    return (
      base *
      frenzyCooldownRecoveryMul(this.run?.frenzyTimer ?? 0) *
      (this.run ? ultCooldownRecoveryMul(this.run) : 1)
    );
  }

  private updateTerrainEvents(dt: number): void {
    const run = this.run;
    if (!run) return;
    const started = stepTerrainEvent(
      this.terrainEvent,
      dt,
      run.rng,
      this.map.theme,
    );
    if (started) {
      const def = TERRAIN_EVENT_DEFS[started];
      const part = terrainEventParticle(started);
      this.ui.showBanner(def.title, def.subtitle, def.color);
      this.bannerTimer = 3.2;
      this.audio.sfx.elite();
      this.spawnRing(
        this.player.x,
        this.player.y,
        colorNum(def.color),
        4.5,
        0.5,
        0.6,
      );
      this.pf.burst(part.preset, part.color, this.player.x, this.player.y, 14, {
        z: 0.35,
      });
      this.cameras.main.shake(120, 0.004);
      if (started === "flame-wall") this.spawnFlameWall();
      else if (started === "minefield") this.mineSpawnTimer = 0;
      else if (started === "supply-drop") this.spawnSupplyBeacon();
      else if (started === "meteor-rain") this.meteorSpawnTimer = 0;
      else if (started === "blight-pools") this.spawnBlightPools();
    }
    const active = this.terrainEvent.active;
    if (!active || !isTileTerrainEvent(active)) {
      this.terrainEventFxTimer = 0;
      return;
    }
    if (stepTerrainPulse(this.terrainEvent, dt)) {
      this.triggerTerrainPulse(active);
      if (this.mode !== "playing") return;
    }
    this.terrainEventFxTimer -= dt;
    if (this.terrainEventFxTimer > 0) return;
    this.terrainEventFxTimer = 0.16;
    const def = TERRAIN_EVENT_DEFS[active];
    const hazardTile = def.hazardTile;
    if (!hazardTile) return;
    const part = terrainEventParticle(active);
    const p = this.player;
    for (let i = 0; i < 3; i++) {
      const ang = run.fxRng.range(0, Math.PI * 2);
      const rad = run.fxRng.range(1.5, 6.5);
      const tx = Math.floor(p.x + Math.cos(ang) * rad);
      const ty = Math.floor(p.y + Math.sin(ang) * rad);
      if (tileAt(this.map, tx, ty) !== hazardTile) continue;
      this.pf.burst(part.preset, part.color, tx + 0.5, ty + 0.5, 1, {
        z: 0.25,
      });
    }
  }

  /* ---------------------------- 临时场地事件 ---------------------------- */

  private spawnFlameWall(): void {
    const run = this.run;
    if (!run) return;
    let slot = this.flameWalls.find((w) => !w.active);
    if (!slot) {
      slot = this.flameWalls.reduce((oldest, w) =>
        w.warnTimer + w.burnTimer < oldest.warnTimer + oldest.burnTimer
          ? w
          : oldest,
      );
    }
    if (!slot) return;
    const p = this.player;
    let layout: FlameWallLayout = flameWallLayout(run.rng, p.x, p.y);
    for (let attempt = 0; attempt < 5; attempt++) {
      if (this.flameWallPathClear(layout)) break;
      layout = flameWallLayout(run.rng, p.x, p.y);
    }
    slot.active = true;
    slot.x1 = layout.x1;
    slot.y1 = layout.y1;
    slot.x2 = layout.x2;
    slot.y2 = layout.y2;
    slot.warnTimer = FLAME_WALL_WARN_TIME;
    slot.burnTimer = FLAME_WALL_BURN_TIME;
    slot.tickTimer = FLAME_WALL_TICK_INTERVAL;
  }

  private flameWallPathClear(wall: FlameWallLayout): boolean {
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = wall.x1 + (wall.x2 - wall.x1) * t;
      const y = wall.y1 + (wall.y2 - wall.y1) * t;
      if (!inPlayableBounds(this.map, x, y, 0.5)) return false;
      if (blocksProjectile(tileAt(this.map, Math.floor(x), Math.floor(y)))) {
        return false;
      }
    }
    return true;
  }

  private spawnMine(): void {
    const run = this.run;
    if (!run) return;
    let activeCount = 0;
    let free: GroundMineEntity | null = null;
    for (const m of this.groundMines) {
      if (m.active) activeCount++;
      else if (!free) free = m;
    }
    if (activeCount >= MINE_MAX_ACTIVE || !free) return;
    const spot = pickSpotAround(
      run.rng,
      this.player.x,
      this.player.y,
      MINE_SPAWN_MIN_DIST,
      MINE_SPAWN_MAX_DIST,
      (x, y) => {
        if (!inPlayableBounds(this.map, x, y, 1.5)) return false;
        if (isBlockedAt(this.map, x, y, 0.45)) return false;
        const kind = tileAt(this.map, Math.floor(x), Math.floor(y));
        if (kind === "lava" || kind === "swamp") return false;
        for (const m of this.groundMines) {
          if (m.active && Math.hypot(m.x - x, m.y - y) < 1.2) return false;
        }
        return true;
      },
    );
    if (!spot) return;
    free.x = spot.x;
    free.y = spot.y;
    resetMineState(free);
    this.pf.burst("spark", 0xffb347, spot.x, spot.y, 3, { z: 0.15 });
  }

  private spawnSupplyBeacon(): void {
    const run = this.run;
    if (!run) return;
    let slot = this.supplyBeacons.find((b) => !b.active);
    if (!slot) {
      slot = this.supplyBeacons.reduce((oldest, b) =>
        b.age > oldest.age ? b : oldest,
      );
    }
    if (!slot) return;
    const p = this.player;
    const spot = pickSpotAround(
      run.rng,
      p.x,
      p.y,
      SUPPLY_SPAWN_MIN_DIST,
      SUPPLY_SPAWN_MAX_DIST,
      (x, y) => {
        if (!inPlayableBounds(this.map, x, y, 1.5)) return false;
        if (isBlockedAt(this.map, x, y, 0.5)) return false;
        const kind = tileAt(this.map, Math.floor(x), Math.floor(y));
        if (kind === "lava" || kind === "swamp") return false;
        return this.flow.distanceAt(Math.floor(x), Math.floor(y)) <= 8 * 4 * 5;
      },
      12,
    );
    if (!spot) return;
    slot.active = true;
    slot.x = spot.x;
    slot.y = spot.y;
    slot.landTimer = SUPPLY_LAND_DELAY;
    slot.age = 0;
    slot.landed = false;
    if (slot.sprite) slot.sprite.setVisible(false).setActive(false);
    if (slot.glow) slot.glow.setVisible(false).setActive(false);
    this.spawnRing(spot.x, spot.y, 0x8ce0d0, 1.4, SUPPLY_LAND_DELAY, 0.6);
    this.pf.burst("spark", 0x8ce0d0, spot.x, spot.y, 8, { z: 0.25 });
  }

  private updateFieldHazards(dt: number): void {
    const run = this.run;
    if (!run) return;
    if (this.terrainEvent.active === "minefield") {
      this.mineSpawnTimer -= dt;
      while (this.mineSpawnTimer <= 0) {
        this.mineSpawnTimer += MINE_SPAWN_INTERVAL;
        this.spawnMine();
      }
    }
    if (this.terrainEvent.active === "meteor-rain") {
      this.meteorSpawnTimer -= dt;
      while (this.meteorSpawnTimer <= 0) {
        this.meteorSpawnTimer += METEOR_SPAWN_INTERVAL;
        this.spawnMeteorStrike();
      }
    }
    this.updateFlameWalls(dt);
    if (this.mode !== "playing") return;
    this.updateGroundMines(dt);
    if (this.mode !== "playing") return;
    this.updateMeteorStrikes(dt);
    if (this.mode !== "playing") return;
    this.updateBlightPools(dt);
    if (this.mode !== "playing") return;
    this.updateSupplyBeacons(dt);
  }

  private spawnMeteorStrike(): void {
    const run = this.run;
    if (!run) return;
    let slot = this.meteorStrikes.find((s) => !s.active);
    if (!slot) {
      slot = this.meteorStrikes.reduce((oldest, s) =>
        s.warnTimer > oldest.warnTimer ? s : oldest,
      );
    }
    if (!slot) return;
    const p = this.player;
    const spot = pickSpotAround(
      run.rng,
      p.x,
      p.y,
      METEOR_SPAWN_MIN_DIST,
      METEOR_SPAWN_MAX_DIST,
      (x, y) => {
        if (!inPlayableBounds(this.map, x, y, 1.5)) return false;
        if (isBlockedAt(this.map, x, y, 0.5)) return false;
        return true;
      },
      12,
    );
    if (!spot) return;
    slot.x = spot.x;
    slot.y = spot.y;
    resetMeteorStrike(slot);
  }

  private updateMeteorStrikes(dt: number): void {
    for (const strike of this.meteorStrikes) {
      if (!strike.active) continue;
      const result = stepMeteorStrike(strike, dt);
      if (result === "impact") {
        this.explodeMeteorStrike(strike);
        if (this.mode !== "playing") return;
      }
    }
  }

  private explodeMeteorStrike(strike: MeteorStrikeEntity): void {
    const x = strike.x;
    const y = strike.y;
    this.audio.sfx.blast();
    this.spawnRing(x, y, 0xff7a3d, METEOR_RADIUS, 0.32, 0.9);
    this.spawnBurst(x, y, 0xffb066, 0.35, METEOR_RADIUS, 0.3, 0.9);
    this.pf.burst("ember", 0xff7a3d, x, y, 16, { z: 0.35 });
    this.pf.burst("smoke", 0x6a5a50, x, y, 6, { z: 0.25 });
    this.cameras.main.shake(60, 0.0045);
    this.resolveEnemyTargets(
      (e) =>
        e.active && Math.hypot(e.x - x, e.y - y) <= METEOR_RADIUS + e.radius,
      (e) => {
        const activationId = e.activationId;
        this.damageEnemy(e, METEOR_MONSTER_DAMAGE, false, false, {
          sourceTag: "terrain:meteor",
          isDot: false,
        });
        if (!isSameActiveTarget(e, activationId)) return;
        if (METEOR_DOT_DPS > 0 && METEOR_DOT_DURATION > 0) {
          this.applyDot(
            e,
            METEOR_DOT_DPS,
            METEOR_DOT_DURATION,
            0,
            0,
            0,
            0,
            "terrain:meteor",
          );
        }
        const dx = e.x - x;
        const dy = e.y - y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-3 && METEOR_KNOCKBACK > 0) {
          moveWithCollision(
            this.map,
            e,
            (dx / d) * METEOR_KNOCKBACK,
            (dy / d) * METEOR_KNOCKBACK,
          );
        }
      },
    );
    if (this.mode !== "playing") return;
    const p = this.player;
    if (Math.hypot(p.x - x, p.y - y) <= METEOR_RADIUS + p.radius) {
      this.handlePlayerHit(METEOR_PLAYER_DAMAGE, true);
    }
  }

  private spawnBlightPools(): void {
    const run = this.run;
    if (!run) return;
    for (const pool of this.blightPools) {
      pool.active = false;
      pool.life = 0;
    }
    const p = this.player;
    let spawned = 0;
    for (let i = 0; i < BLIGHT_POOL_COUNT; i++) {
      const slot = this.blightPools.find((z) => !z.active);
      if (!slot) break;
      const spot = pickSpotAround(
        run.rng,
        p.x,
        p.y,
        BLIGHT_SPAWN_MIN_DIST,
        BLIGHT_SPAWN_MAX_DIST,
        (x, y) => {
          if (!inPlayableBounds(this.map, x, y, 1.5)) return false;
          if (isBlockedAt(this.map, x, y, 0.5)) return false;
          const kind = tileAt(this.map, Math.floor(x), Math.floor(y));
          if (kind === "lava" || kind === "swamp" || kind === "water") {
            return false;
          }
          for (const other of this.blightPools) {
            if (!other.active) continue;
            if (Math.hypot(other.x - x, other.y - y) < BLIGHT_RADIUS * 0.9) {
              return false;
            }
          }
          return true;
        },
        14,
      );
      if (!spot) continue;
      slot.x = spot.x;
      slot.y = spot.y;
      resetBlightPool(slot, BLIGHT_POOL_LIFE);
      spawned++;
      this.spawnRing(spot.x, spot.y, 0xb678e8, BLIGHT_RADIUS, 0.5, 0.65);
      this.pf.burst("smoke", 0xb678e8, spot.x, spot.y, 10, { z: 0.25 });
    }
    if (spawned > 0) this.cameras.main.shake(90, 0.003);
  }

  private updateBlightPools(dt: number): void {
    for (const pool of this.blightPools) {
      if (!pool.active) continue;
      const result = stepBlightPool(pool, dt);
      if (result === "tick") {
        this.tickBlightPool(pool);
        if (this.mode !== "playing") return;
      } else if (result === "expired") {
        this.pf.burst("smoke", 0x8a7a98, pool.x, pool.y, 4, { z: 0.2 });
      }
    }
  }

  private tickBlightPool(pool: BlightPoolEntity): void {
    const run = this.run;
    if (!run) return;
    const x = pool.x;
    const y = pool.y;
    let hits = 0;
    this.resolveEnemyTargets(
      (e) =>
        e.active && insideBlightPool(e.x, e.y, x, y, BLIGHT_RADIUS, e.radius),
      (e) => {
        hits++;
        const activationId = e.activationId;
        this.damageEnemy(e, BLIGHT_MONSTER_DAMAGE, false, false, {
          sourceTag: "terrain:blight",
          isDot: false,
        });
        if (!isSameActiveTarget(e, activationId)) return;
        if (BLIGHT_SLOW_PCT > 0 && BLIGHT_SLOW_DURATION > 0) {
          this.applySlow(e, BLIGHT_SLOW_PCT, BLIGHT_SLOW_DURATION);
        }
        if (BLIGHT_DOT_DPS > 0 && BLIGHT_DOT_DURATION > 0) {
          this.applyDot(
            e,
            BLIGHT_DOT_DPS,
            BLIGHT_DOT_DURATION,
            0,
            0,
            0,
            0,
            "terrain:blight",
          );
        }
      },
    );
    if (this.mode !== "playing") return;
    const p = this.player;
    if (insideBlightPool(p.x, p.y, x, y, BLIGHT_RADIUS, p.radius)) {
      this.hurtPlayer(BLIGHT_PLAYER_DAMAGE, false);
      if (this.mode !== "playing") return;
      applyPlayerSlow(run, BLIGHT_SLOW_PCT, BLIGHT_SLOW_DURATION, "zone");
      this.pf.burst("smoke", 0xb678e8, p.x, p.y, 3, { z: 0.3 });
    }
    if (hits > 0) this.audio.sfx.hit(false);
  }

  private updateFlameWalls(dt: number): void {
    for (const w of this.flameWalls) {
      if (!w.active) continue;
      if (w.warnTimer > 0) {
        w.warnTimer = Math.max(0, w.warnTimer - dt);
        if (w.warnTimer === 0) {
          this.audio.sfx.skill("fire");
          const dx = w.x2 - w.x1;
          const dy = w.y2 - w.y1;
          for (let i = 0; i < 4; i++) {
            const t = (i + 0.5) / 4;
            this.pf.burst("ember", 0xff7a36, w.x1 + dx * t, w.y1 + dy * t, 4, {
              z: 0.35,
            });
          }
        } else {
          continue;
        }
      }
      if (w.burnTimer <= 0) {
        w.active = false;
        continue;
      }
      w.burnTimer = Math.max(0, w.burnTimer - dt);
      w.tickTimer -= dt;
      if (w.tickTimer <= 0) {
        w.tickTimer += FLAME_WALL_TICK_INTERVAL;
        if (w.tickTimer <= 0) w.tickTimer = FLAME_WALL_TICK_INTERVAL;
        this.flameWallTick(w);
        if (this.mode !== "playing") return;
      }
      if (w.burnTimer <= 0) {
        w.active = false;
        this.pf.burst(
          "smoke",
          0x9a8a7a,
          (w.x1 + w.x2) * 0.5,
          (w.y1 + w.y2) * 0.5,
          3,
          { z: 0.2 },
        );
      }
    }
  }

  private flameWallTick(w: FlameWallEntity): void {
    let hits = 0;
    this.resolveEnemyTargets(
      (e) => e.active && insideFlameWall(e.x, e.y, w, e.radius),
      (e) => {
        hits++;
        const activationId = e.activationId;
        this.damageEnemy(e, FLAME_WALL_MONSTER_DAMAGE, false, false, {
          sourceTag: "terrain:flame-wall",
          isDot: false,
        });
        if (!isSameActiveTarget(e, activationId)) return;
        if (FLAME_WALL_DOT_DPS > 0 && FLAME_WALL_DOT_DURATION > 0) {
          this.applyDot(
            e,
            FLAME_WALL_DOT_DPS,
            FLAME_WALL_DOT_DURATION,
            0,
            0,
            0,
            0,
            "terrain:flame-wall",
          );
        }
      },
    );
    if (this.mode !== "playing") return;
    const p = this.player;
    if (insideFlameWall(p.x, p.y, w, p.radius)) {
      this.hurtPlayer(FLAME_WALL_PLAYER_DAMAGE, false);
      if (this.mode !== "playing") return;
      this.pf.burst("ember", 0xff7a36, p.x, p.y, 3, { z: 0.3 });
    }
    const run = this.run;
    if (!run) return;
    const dx = w.x2 - w.x1;
    const dy = w.y2 - w.y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const count = Math.min(6, Math.max(2, Math.floor(len / 2.5)));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const jitter = run.fxRng.range(-0.35, 0.35);
      this.pf.burst(
        "ember",
        0xff8a3d,
        w.x1 + dx * t + nx * jitter,
        w.y1 + dy * t + ny * jitter,
        1,
        { z: 0.25 },
      );
    }
    if (hits > 0) this.audio.sfx.hit(false);
  }

  private updateGroundMines(dt: number): void {
    const p = this.player;
    for (const mine of this.groundMines) {
      if (!mine.active) continue;
      const result = stepMineState(mine, dt);
      if (result === "expired") {
        mine.active = false;
        this.pf.burst("smoke", 0x8a7a68, mine.x, mine.y, 2, { z: 0.15 });
        continue;
      }
      if (result === "chain") {
        this.explodeMine(mine);
        if (this.mode !== "playing") return;
        continue;
      }
      if (!mine.armed) continue;
      let triggered = false;
      for (const e of this.enemies) {
        if (!e.active) continue;
        const dist = Math.hypot(e.x - mine.x, e.y - mine.y);
        if (mineCanTrigger(mine, dist, e.radius)) {
          triggered = true;
          break;
        }
      }
      if (
        !triggered &&
        mineCanTrigger(mine, Math.hypot(p.x - mine.x, p.y - mine.y), p.radius)
      ) {
        triggered = true;
      }
      if (triggered) {
        this.explodeMine(mine);
        if (this.mode !== "playing") return;
      }
    }
  }

  private explodeMine(mine: GroundMineEntity): void {
    if (!mine.active) return;
    const run = this.run;
    if (!run) return;
    const x = mine.x;
    const y = mine.y;
    const depth = mine.chainDepth;
    mine.active = false;
    mine.armed = false;
    mine.chainTimer = -1;
    this.audio.sfx.blast();
    this.spawnRing(x, y, 0xffb347, MINE_BLAST_RADIUS, 0.28, 0.88);
    this.spawnBurst(x, y, 0xffcf6a, 0.35, MINE_BLAST_RADIUS, 0.26, 0.85);
    this.pf.burst("ember", 0xff9f43, x, y, 12, { z: 0.35 });
    this.pf.burst("smoke", 0x7a6a58, x, y, 5, { z: 0.25 });
    this.cameras.main.shake(55, 0.004);
    this.resolveEnemyTargets(
      (e) =>
        e.active &&
        Math.hypot(e.x - x, e.y - y) <= MINE_BLAST_RADIUS + e.radius,
      (e) => {
        const activationId = e.activationId;
        this.damageEnemy(e, MINE_MONSTER_DAMAGE, false, false, {
          sourceTag: "terrain:mine",
          isDot: false,
        });
        if (!isSameActiveTarget(e, activationId)) return;
        const dx = e.x - x;
        const dy = e.y - y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-3 && MINE_KNOCKBACK > 0) {
          moveWithCollision(
            this.map,
            e,
            (dx / d) * MINE_KNOCKBACK,
            (dy / d) * MINE_KNOCKBACK,
          );
        }
      },
    );
    if (this.mode !== "playing") return;
    const p = this.player;
    if (Math.hypot(p.x - x, p.y - y) <= MINE_BLAST_RADIUS + p.radius) {
      this.handlePlayerHit(MINE_PLAYER_DAMAGE, true);
      if (this.mode !== "playing") return;
    }
    if (mineCanSpreadChain(depth)) {
      for (const other of this.groundMines) {
        if (!other.active || !other.armed || other === mine) continue;
        if (other.chainTimer >= 0) continue;
        if (Math.hypot(other.x - x, other.y - y) <= MINE_BLAST_RADIUS) {
          scheduleMineChain(other, depth + 1);
        }
      }
    }
  }

  private updateSupplyBeacons(dt: number): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    for (const b of this.supplyBeacons) {
      if (!b.active) continue;
      if (!b.landed) {
        b.landTimer = Math.max(0, b.landTimer - dt);
        if (b.landTimer <= 0) this.landSupplyBeacon(b);
        continue;
      }
      b.age += dt;
      if (b.glow) b.glow.setAlpha(0.38 + 0.2 * Math.sin(b.age * 4));
      if (b.sprite) {
        const s = toScreen(b.x, b.y, 0.04);
        b.sprite.setPosition(s.x, s.y - Math.sin(b.age * 3) * 2);
      }
      if (Math.hypot(b.x - p.x, b.y - p.y) <= SUPPLY_PICKUP_RADIUS) {
        this.openSupplyBeacon(b);
        if (this.mode !== "playing") return;
        continue;
      }
      if (b.age >= SUPPLY_LIFETIME) {
        b.active = false;
        b.landed = false;
        if (b.sprite) b.sprite.setVisible(false).setActive(false);
        if (b.glow) b.glow.setVisible(false).setActive(false);
        this.pf.burst("smoke", 0x8ca7a0, b.x, b.y, 4, { z: 0.2 });
        if (this.terrainEvent.active === "supply-drop") {
          endTerrainEvent(this.terrainEvent);
        }
      }
    }
  }

  private landSupplyBeacon(b: SupplyBeaconEntity): void {
    b.landed = true;
    b.landTimer = 0;
    b.age = 0;
    if (!b.sprite) {
      b.sprite = this.add.image(0, 0, "fx-chest-silver").setOrigin(0.5, 0.86);
    }
    if (!b.glow) {
      b.glow = this.add
        .image(0, 0, "fx-ring")
        .setOrigin(0.5, 0.5)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(-380);
    }
    const col = 0x8ce0d0;
    const rs = ringScale(1.2);
    const gs = toScreen(b.x, b.y, 0.03);
    b.glow
      .setPosition(gs.x, gs.y)
      .setScale(rs.x, rs.y)
      .setTint(col)
      .setAlpha(0.55)
      .setVisible(true)
      .setActive(true);
    const s = toScreen(b.x, b.y, 0.04);
    b.sprite
      .setTexture("fx-chest-silver")
      .setPosition(s.x, s.y)
      .setScale(this.art.isV2 ? 1.1 : 0.95)
      .setTint(0xa8ffe6)
      .setAlpha(1)
      .setDepth(depthOf(b.x, b.y) + 0.15)
      .setVisible(true)
      .setActive(true);
    this.spawnRing(b.x, b.y, col, 1.4, 0.35, 0.75);
    this.pf.burst("spark", col, b.x, b.y, 10, { z: 0.3 });
  }

  private openSupplyBeacon(b: SupplyBeaconEntity): void {
    const run = this.run;
    if (!run) return;
    const x = b.x;
    const y = b.y;
    b.active = false;
    b.landed = false;
    if (b.sprite) b.sprite.setVisible(false).setActive(false);
    if (b.glow) b.glow.setVisible(false).setActive(false);
    this.audio.sfx.cardPick();
    this.spawnRing(x, y, 0x8ce0d0, 2.2, 0.4, 0.85);
    this.spawnBurst(x, y, 0x8ce0d0, 0.35, 1.8, 0.28, 0.8);
    this.pf.burst("spark", 0x8ce0d0, x, y, 14, { z: 0.35 });
    const reward = rollSupplyReward(run.rng, run.level);
    let rerollGained = 0;
    if (reward.reroll) rerollGained = grantRerolls(run, 1);
    const count = Math.max(1, reward.coinCount);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const r = 0.45 + (i % 3) * 0.32;
      this.dropCoin(
        x + Math.cos(ang) * r,
        y + Math.sin(ang) * r,
        reward.coinValue,
      );
    }
    for (let i = 0; i < reward.healOrbs; i++) {
      this.dropHealOrb(x + (i % 2 === 0 ? 0.7 : -0.7), y + 0.6);
    }
    if (reward.magnet) this.dropMagnetOrb(x, y);
    this.spawnFloatLabel(
      x,
      y - 0.6,
      rerollGained > 0 ? "补给开启 · 重抽 +1!" : "补给开启!",
      "#8ce0d0",
    );
    if (this.terrainEvent.active === "supply-drop") {
      endTerrainEvent(this.terrainEvent);
    }
  }

  private drawFieldHazards(g: Phaser.GameObjects.Graphics): void {
    const time = this.run?.time ?? 0;
    for (const wall of this.flameWalls) {
      if (!wall.active) continue;
      const a = toScreen(wall.x1, wall.y1, 0.03);
      const b = toScreen(wall.x2, wall.y2, 0.03);
      if (wall.warnTimer > 0) {
        const p = clamp(1 - wall.warnTimer / FLAME_WALL_WARN_TIME, 0, 1);
        const pulse = 0.55 + 0.45 * Math.sin(time * 14);
        g.lineStyle(10, 0xff4b2e, 0.1 + 0.16 * p);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.strokePath();
        g.lineStyle(2, 0xffb36b, 0.45 + 0.4 * pulse);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.strokePath();
      } else if (wall.burnTimer > 0) {
        const fade = Math.min(1, wall.burnTimer / 0.5);
        const flicker = 0.75 + 0.25 * Math.sin(time * 24 + wall.x1);
        g.lineStyle(18, 0xff4a1f, 0.18 * fade);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.strokePath();
        g.lineStyle(8, 0xff8a3d, 0.55 * fade * flicker);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.strokePath();
        g.lineStyle(3, 0xffe08a, 0.85 * fade);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.strokePath();
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        for (let i = 0; i < 8; i++) {
          const t = (i + 0.5) / 8;
          const wob = Math.sin(time * 12 + i * 1.7) * 4;
          g.fillStyle(0xffc15a, 0.55 * fade);
          g.fillEllipse(a.x + dx * t, a.y + dy * t + wob, 10, 6);
        }
      }
    }
    for (const mine of this.groundMines) {
      if (!mine.active) continue;
      const c = toScreen(mine.x, mine.y, 0.03);
      const size = isoEllipseSize(0.3);
      if (!mine.armed) {
        const p = clamp(1 - mine.armTimer / MINE_ARM_DELAY, 0, 1);
        g.lineStyle(2, 0xff6a4a, 0.35 + 0.45 * p);
        g.strokeEllipse(
          c.x,
          c.y,
          size.w * (1.5 - 0.5 * p),
          size.h * (1.5 - 0.5 * p),
        );
        g.fillStyle(0x3a1b14, 0.45);
        g.fillEllipse(c.x, c.y, size.w * 0.5, size.h * 0.5);
      } else {
        const blink =
          0.65 + 0.35 * Math.sin(time * 6 + mine.x * 3.1 + mine.y * 1.7);
        g.fillStyle(0x2b1712, 0.78);
        g.fillEllipse(c.x, c.y, size.w, size.h);
        g.lineStyle(2, 0xffb347, 0.75 * blink);
        g.strokeEllipse(c.x, c.y, size.w, size.h);
        g.fillStyle(0xffd166, 0.85 * blink);
        g.fillEllipse(c.x, c.y - 1, 5, 3);
        g.lineStyle(1, 0xffd9a0, 0.5);
        g.beginPath();
        g.moveTo(c.x - size.w * 0.35, c.y);
        g.lineTo(c.x + size.w * 0.35, c.y);
        g.moveTo(c.x, c.y - size.h * 0.35);
        g.lineTo(c.x, c.y + size.h * 0.35);
        g.strokePath();
      }
    }
    for (const b of this.supplyBeacons) {
      if (!b.active || b.landed) continue;
      const c = toScreen(b.x, b.y, 0.03);
      const p = clamp(1 - b.landTimer / SUPPLY_LAND_DELAY, 0, 1);
      const size = isoEllipseSize(1.35);
      g.fillStyle(0x8ce0d0, 0.1 + 0.15 * p);
      g.fillEllipse(c.x, c.y, size.w * p, size.h * p);
      g.lineStyle(2, 0x8ce0d0, 0.5 + 0.4 * p);
      g.strokeEllipse(c.x, c.y, size.w, size.h);
      g.lineStyle(2, 0xc8fff2, 0.55 + 0.35 * p);
      g.strokeEllipse(
        c.x,
        c.y,
        size.w * (0.45 + 0.55 * p),
        size.h * (0.45 + 0.55 * p),
      );
      g.lineStyle(2, 0x8ce0d0, 0.25 + 0.35 * p);
      g.beginPath();
      g.moveTo(c.x, c.y);
      g.lineTo(c.x, c.y - 70 - 30 * (1 - p));
      g.strokePath();
    }
    for (const strike of this.meteorStrikes) {
      if (!strike.active) continue;
      const c = toScreen(strike.x, strike.y, 0.03);
      const p = clamp(1 - strike.warnTimer / METEOR_WARN_TIME, 0, 1);
      const pulse = 0.55 + 0.45 * Math.sin(time * 16);
      const size = isoEllipseSize(METEOR_RADIUS);
      g.fillStyle(0xff5a2a, 0.08 + 0.16 * p);
      g.fillEllipse(c.x, c.y, size.w, size.h);
      g.lineStyle(3, 0xff8a3d, 0.35 + 0.45 * pulse);
      g.strokeEllipse(c.x, c.y, size.w, size.h);
      g.lineStyle(2, 0xffe08a, 0.5 + 0.4 * p);
      g.strokeEllipse(
        c.x,
        c.y,
        size.w * (1 - 0.55 * p),
        size.h * (1 - 0.55 * p),
      );
      g.fillStyle(0xffc15a, 0.45 + 0.35 * p);
      g.fillEllipse(c.x, c.y, size.w * 0.12 * p, size.h * 0.12 * p);
    }
    for (const pool of this.blightPools) {
      if (!pool.active) continue;
      const c = toScreen(pool.x, pool.y, 0.03);
      const size = isoEllipseSize(BLIGHT_RADIUS);
      const fade = Math.min(1, pool.life / 0.6);
      const wobble = 1 + 0.03 * Math.sin(time * 3 + pool.x * 1.3);
      const w = size.w * wobble;
      const h = size.h * wobble;
      g.fillStyle(0x6b2fa0, 0.14 * fade);
      g.fillEllipse(c.x, c.y, w, h);
      g.lineStyle(3, 0xb678e8, 0.55 * fade);
      g.strokeEllipse(c.x, c.y, w, h);
      g.lineStyle(1.5, 0xe0c8ff, 0.3 * fade);
      g.strokeEllipse(c.x, c.y, w * 0.72, h * 0.72);
      for (let i = 0; i < 4; i++) {
        const ang = time * 0.7 + i * 1.7 + pool.x;
        const rr = 0.35 + 0.15 * Math.sin(time * 2 + i);
        g.fillStyle(0xd6a8ff, 0.32 * fade);
        g.fillEllipse(
          c.x + Math.cos(ang) * w * rr * 0.5,
          c.y + Math.sin(ang) * h * rr * 0.5,
          10,
          6,
        );
      }
    }
  }

  /** 地形事件脉冲：伤害危险地形周围的怪物；玩家只有站在危险地形上才会被波及（符文事件为 0） */
  private triggerTerrainPulse(kind: TileTerrainEventKind): void {
    const def = TERRAIN_EVENT_DEFS[kind];
    const hazardTile = def.hazardTile;
    if (!hazardTile) return;
    const spec = TERRAIN_EVENT_PULSES[kind];
    const p = this.player;
    const ptx = Math.floor(p.x);
    const pty = Math.floor(p.y);
    const R = TERRAIN_EVENT_PULSE_SCAN_RADIUS;
    const tiles: { x: number; y: number; d: number }[] = [];
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R * R) continue;
        const tx = ptx + dx;
        const ty = pty + dy;
        if (tileAt(this.map, tx, ty) !== hazardTile) continue;
        tiles.push({ x: tx + 0.5, y: ty + 0.5, d: dx * dx + dy * dy });
      }
    }
    if (tiles.length === 0) return;
    let hits = 0;
    const pulseDamageOpts = { sourceTag: "terrain", isDot: false };
    const pulseDotKey = `terrain:${def.kind}`;
    this.resolveEnemyTargets(
      (e) => {
        for (const t of tiles) {
          if (Math.hypot(e.x - t.x, e.y - t.y) <= spec.radius + e.radius) {
            return true;
          }
        }
        return false;
      },
      (e) => {
        hits++;
        const activationId = e.activationId;
        this.damageEnemy(e, spec.monsterDamage, false, false, pulseDamageOpts);
        if (!isSameActiveTarget(e, activationId)) return;
        if (spec.slowPct > 0 && spec.slowDur > 0) {
          this.applySlow(e, spec.slowPct, spec.slowDur);
        }
        if (spec.dotDps > 0 && spec.dotDur > 0) {
          this.applyDot(e, spec.dotDps, spec.dotDur, 0, 0, 0, 0, pulseDotKey);
        }
      },
    );
    const onHazard = tileAt(this.map, ptx, pty) === hazardTile;
    if (onHazard && spec.playerDamage > 0) {
      this.hurtPlayer(spec.playerDamage, false);
      if (this.mode !== "playing") return;
    }
    tiles.sort((a, b) => a.d - b.d);
    const part = terrainEventParticle(kind);
    const col = colorNum(def.color);
    const show = Math.min(tiles.length, 4);
    for (let i = 0; i < show; i++) {
      const t = tiles[i] as { x: number; y: number; d: number };
      this.spawnRing(t.x, t.y, col, spec.radius, 0.36, 0.55);
      this.pf.burst(part.preset, part.color, t.x, t.y, 4, { z: 0.22 });
    }
    if (hits > 0) this.audio.sfx.hit(false);
  }

  private updateTerrainTick(dt: number): void {
    const run = this.run;
    if (!run) return;
    this.terrainTimer -= dt;
    if (this.terrainTimer > 0) return;
    this.terrainTimer += TERRAIN_TICK;
    if (this.terrainTimer <= 0) this.terrainTimer = TERRAIN_TICK;

    const pe = this.effectiveTerrainAt(this.player.x, this.player.y);
    if (pe.dot > 0) {
      this.hurtPlayer(pe.dot, false);
      if (this.mode !== "playing") return;
    }
    this.resolveEnemyTargets(
      (e) =>
        this.effectiveTerrainAt(
          e.x,
          e.y,
          e.miniBoss || Boolean(e.bossKind),
          true,
        ).dot > 0,
      (e) => {
        const eff = this.effectiveTerrainAt(
          e.x,
          e.y,
          e.miniBoss || Boolean(e.bossKind),
          true,
        );
        this.damageEnemy(e, eff.dot, false, false, DOT_DAMAGE_OPTS);
      },
    );
  }

  /** 所有技能只推进冷却：初始技能自动施放，1–6 键主动施放已学技能 */
  private updateSkillCooldowns(dt: number): void {
    const run = this.run;
    if (!run) return;
    const cdMul = this.terrainCooldownMul();
    if (run.startSkillCooldown > 0) {
      run.startSkillCooldown = Math.max(0, run.startSkillCooldown - dt * cdMul);
    }
    for (const skillId of run.learnedSkills) {
      const remaining = run.skillCooldowns[skillId] ?? 0;
      if (remaining > 0) {
        run.skillCooldowns[skillId] = Math.max(0, remaining - dt * cdMul);
      }
    }
  }

  /** 初始技能为自动连续攻击：冷却结束且范围内有目标时自动施放（不耗法；隐身期间自动停手） */
  private updateStartSkillAuto(): void {
    const run = this.run;
    if (!run || this.mode !== "playing") return;
    if (
      run.startSkillCooldown > 0 ||
      !canAutoCastStartSkill(run.stealthTimer, isChannelingSkill(run))
    )
      return;
    this.tryCastStartSkill();
  }

  /** 技能槽：0=初始技能（可点击补充施放），1–6=已学习技能（对应 1–6 键） */
  private tryCastSkillSlot(slotIndex: number): boolean {
    const run = this.run;
    if (!run || this.mode !== "playing") return false;
    if (slotIndex === 0) return this.tryCastStartSkill();
    const skillId = run.learnedSkills[slotIndex - 1];
    if (!skillId) return false;
    return this.tryCastLearnedSkill(skillId);
  }

  private tryCastStartSkill(): boolean {
    const run = this.run;
    if (!run || this.mode !== "playing") return false;
    if (isChannelingUlt(run) || isChannelingSkill(run)) return false;
    if (run.startSkillCooldown > 0) return false;
    const cost = skillManaCostOf(run, run.classDef.startSkill);
    if (!canPayMana(run, cost)) return false;
    const paladinCanShock =
      run.classDef.id === "paladin" && vengeanceReady(run);
    const prevTag = this.damageTag;
    this.damageTag = "start";
    let ok = false;
    try {
      ok = this.tryAttack();
    } finally {
      this.damageTag = prevTag;
    }
    if (!ok) return false;
    payMana(run, cost);
    if (run.classDef.id === "paladin") paladinBasicAttackManaGain(run);
    if (run.classDef.id === "demon-hunter") {
      demonHunterBasicAttackManaGain(run);
    }
    if (run.classDef.id === "shaman") {
      this.gainClassResource(BALANCE.run.shamanFinisherBasicGain);
    }
    run.startSkillCooldown = startSkillCooldownOf(run);
    if (run.stealthTimer > 0) run.stealthTimer = 0;
    if (this.mode === "playing" && run.classDef.id === "paladin") {
      if (paladinCanShock && consumeVengeanceShock(run)) {
        this.triggerPaladinNova(
          run.modifiers.vengeanceShockRadius,
          run.modifiers.vengeanceShockDamagePct,
          "talent-paladin-vengeance",
          0xffc857,
        );
      }
      if (
        this.mode === "playing" &&
        run.modifiers.sealOfCommandChance > 0 &&
        sealOfCommandProc(run, run.rng.next())
      ) {
        this.triggerPaladinNova(
          run.modifiers.sealOfCommandRadius,
          run.modifiers.sealOfCommandDamagePct,
          "talent-paladin-seal-of-command",
          0xffe9a8,
        );
      }
    }
    this.syncHud();
    return true;
  }

  private tryCastLearnedSkill(skillId: string): boolean {
    const run = this.run;
    if (!run || this.mode !== "playing") return false;
    if (isChannelingUlt(run)) return false;
    const def = getLearnableSkill(skillId);
    if (!def) return false;
    if ((run.skillCooldowns[skillId] ?? 0) > 0) return false;
    const freeByClearcasting = run.clearcastingReady;
    const freeByLockAndLoad = lockAndLoadReady(run);
    const cost =
      freeByClearcasting || freeByLockAndLoad ? 0 : skillManaCostOf(run, def);
    if (!canPayMana(run, cost)) return false;
    const energyCost = skillEnergyCostOf(run, def);
    if (!canPayEnergy(run, energyCost)) return false;
    const rageCost = skillRageCostOf(run, def);
    if (rageCost > 0 && !payRage(run, rageCost)) return false;
    const comboPoints = def.comboConsume ? Math.floor(run.resource) : 0;
    if (def.comboConsume && comboPoints <= 0) {
      if (rageCost > 0) {
        run.resource = Math.min(
          run.classDef.resource.max,
          run.resource + rageCost,
        );
      }
      return false;
    }
    const prevTag = this.damageTag;
    this.damageTag = skillId;
    let castOk = false;
    try {
      castOk = this.tryCastLearnable(def, comboPoints);
    } finally {
      this.damageTag = prevTag;
    }
    if (!castOk) {
      if (rageCost > 0) {
        run.resource = Math.min(
          run.classDef.resource.max,
          run.resource + rageCost,
        );
      }
      return false;
    }
    // 统一施法动作：任何成功施放的可学习技能都触发英雄攻击/施法序列
    this.triggerPlayerAttackAnim(
      this.player.x + this.facing.x,
      this.player.y + this.facing.y,
      0.32,
      attackClipForSkill(run.classDef.id, def.id, def.kind, def.role),
    );
    payMana(run, cost);
    payEnergy(run, energyCost);
    const rageGain = skillRageGainOf(run, def);
    if (rageGain > 0) this.gainClassResource(rageGain);
    if (def.comboConsume) {
      run.resource = 0;
      run.lastFinisherTime = run.time;
      if (run.modifiers.monkComboHealPct > 0 && comboPoints > 0) {
        const healed = applyMonkComboHeal(run, comboPoints);
        if (healed > 0.5) {
          this.pf.burst("heal", 0xffd166, this.player.x, this.player.y, 8, {
            z: 0.35,
          });
          this.spawnFloatLabel(
            this.player.x,
            this.player.y - 0.45,
            `吐纳 +${Math.round(healed)}`,
            "#ffd166",
          );
        }
      }
    }
    if (def.comboGain && def.comboGain > 0) {
      run.resource = Math.min(
        run.classDef.resource.max,
        run.resource + def.comboGain,
      );
    }
    if (def.stealthDuration && def.stealthDuration > 0) {
      run.stealthTimer = Math.max(run.stealthTimer, def.stealthDuration);
    } else if (run.stealthTimer > 0) {
      // 主动出手会打破隐身
      run.stealthTimer = 0;
    }
    if (def.evasionBonus && def.evasionBonus > 0) {
      run.evasionTimer = Math.max(
        run.evasionTimer,
        def.evasionDuration ?? def.stealthDuration ?? 4,
      );
      run.evasionBonus = Math.max(run.evasionBonus, def.evasionBonus);
    }
    if (def.postStealthEvasionBonus && def.postStealthEvasionBonus > 0) {
      armPostStealthEvasion(
        run,
        def.postStealthEvasionBonus,
        def.postStealthEvasionDuration ?? 5,
        def.postStealthEvasionMeleeOnly === true,
      );
    }
    if (def.nextCrit) run.guaranteedCrit = true;
    if (freeByClearcasting) {
      const cut = consumeClearcasting(run);
      run.skillCooldowns[skillId] = Math.max(
        0,
        skillCooldownTotal(run, def) - Math.max(0, cut),
      );
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.35,
        "清晰预兆!",
        "#8ec5ff",
      );
      this.pf.burst("spark", 0x8ec5ff, this.player.x, this.player.y, 8, {
        z: 0.35,
      });
    } else if (freeByLockAndLoad) {
      consumeLockAndLoad(run);
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.35,
        "荷枪实弹!",
        "#ffd58a",
      );
      this.pf.burst("spark", 0xffd58a, this.player.x, this.player.y, 8, {
        z: 0.35,
      });
    } else {
      run.skillCooldowns[skillId] = skillCooldownTotal(run, def);
    }
    if (
      !freeByClearcasting &&
      run.modifiers.clearcastingChance > 0 &&
      tryProcClearcasting(run, run.rng.next())
    ) {
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.35,
        "清晰预兆!",
        "#8ec5ff",
      );
      this.pf.burst("spark", 0x8ec5ff, this.player.x, this.player.y, 6, {
        z: 0.35,
      });
    }
    if (skillId === "vanish" && run.modifiers.nightstalkerComboBonus > 0) {
      armNightstalker(run);
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.35,
        "夜行者!",
        "#c084fc",
      );
    }
    if (relicSkillCastProc(run)) this.triggerStormRing();
    if (def.decoyDuration && def.kind !== "dash") {
      run.decoyX = this.player.x;
      run.decoyY = this.player.y;
      run.decoyTimer = def.decoyDuration;
    }
    const castHealPct = (def.healPct ?? 0) + (def.castHealPct ?? 0);
    if (castHealPct > 0) {
      const before = run.hp;
      heal(run, run.maxHp * castHealPct);
      if (run.hp > before) {
        this.pf.burst(
          "heal",
          colorNum(run.classDef.color),
          this.player.x,
          this.player.y,
          6,
          {
            z: 0.35,
          },
        );
      }
    }
    this.syncHud();
    return true;
  }

  private tryCastLearnable(def: LearnableSkillDef, comboPoints = 0): boolean {
    const run = this.run;
    if (!run) return false;
    const p = this.player;
    const area = run.modifiers.areaMul;
    const col = def.color ? colorNum(def.color) : colorNum(run.classDef.color);
    const cardId = masterySkillCardId(def.id);
    const awakened = isAwakened(run, cardId);
    const base = skillBaseDamage(run, def, cardId);
    const critBonus = (def.critBonus ?? 0) + ultCritBonus(run);
    const sfxKind = learnableSfx(def);
    const sig = skillSignatureFor(def.id);
    const motif = sig.motif;
    const castClip = attackClipForSkill(
      run.classDef.id,
      def.id,
      def.kind,
      def.role,
    );
    const masteryMul = masteryDamageMul(masteryLevel(run, cardId));
    const earthBonus =
      run.classDef.id === "shaman" && hasEarthShield(run)
        ? Math.max(0, run.modifiers.shamanEarthDamageBonus)
        : 0;
    const dotDps =
      (def.dotDps ?? 0) *
      run.modifiers.damageMul *
      run.modifiers.skillDmgMul *
      ultDamageMul(run) *
      masteryMul *
      (1 + earthBonus);
    const dotSpreadRadius = def.dotSpreadRadius ?? 0;
    const vulnAmp = def.vulnAmp ?? 0;
    const vulnDur = def.vulnDur ?? 0;

    switch (def.kind) {
      case "projectile": {
        const boomerang = def.boomerang === true;
        const target = boomerang
          ? this.nearestEnemy(
              p.x,
              p.y,
              def.range * area + SKILL_ACQUIRE_RANGE_BONUS,
              this.canTargetLineOfSight,
            )
          : def.role === "burst"
            ? pickBurstTarget(
                p.x,
                p.y,
                def.range * area + SKILL_ACQUIRE_RANGE_BONUS,
                this.enemies,
                this.canTargetLineOfSight,
              )
            : this.nearestEnemy(
                p.x,
                p.y,
                def.range * area + SKILL_ACQUIRE_RANGE_BONUS,
                this.canTargetLineOfSight,
              );
        if (!boomerang && !target) return false;
        const spec = learnableProjectileSpec(def, awakened);
        const comboMul = def.comboConsume
          ? comboDamageMultiplier(comboPoints, def.comboDmgPerPoint ?? 0.35)
          : 1;
        const prism = relicPrismExtra(run);
        const baseDmg = base * spec.damageMul * comboMul * prism.damageMul;
        this.audio.sfx.skill(sfxKind);
        const baseAngle = boomerang
          ? (() => {
              const bdir = moveBackSwingDir(
                run.moveFacingX,
                run.moveFacingY,
                this.facing.x,
                this.facing.y,
              );
              return Math.atan2(bdir.y, bdir.x);
            })()
          : Math.atan2(target!.y - p.y, target!.x - p.x);
        if (!boomerang) {
          this.facing = { x: Math.cos(baseAngle), y: Math.sin(baseAngle) };
        }
        const count = spec.count + prism.extraProjectiles;
        const spreadRad =
          count === 1
            ? 0
            : Math.max(spec.spreadRad, prism.extraProjectiles > 0 ? 0.24 : 0);
        const aoeRadius = spec.aoeRadius * area;
        const slowPct = (def.slow ?? 0) * spec.slowMul;
        const dot = dotDps * spec.dotMul * comboMul;
        const visual: BulletVisual =
          sig.bulletVisual ??
          def.visual ??
          (run.classDef.id === "hunter"
            ? "arrow"
            : run.classDef.id === "priest" || run.classDef.id === "paladin"
              ? "holy"
              : "orb");
        const pierce = spec.pierce ?? def.pierce ?? 0;
        const projRadius = def.projRadius * (spec.radiusMul ?? 1);
        const spin = boomerang
          ? 12
          : visual === "hammer"
            ? 14
            : visual === "bomb"
              ? 5
              : visual === "net"
                ? 2.5
                : 0;
        const boomMaxTravel =
          Math.max(1, def.range) * area * BALANCE.combat.boomerangTravelMul;
        const bulletLife = boomerang
          ? Math.max(0.5, Math.min(2.5, boomMaxTravel / def.projSpeed))
          : def.projSpeed > 0
            ? Math.max(
                0.3,
                Math.min(
                  2.2,
                  (Math.max(1, def.range) * area * 1.25) / def.projSpeed,
                ),
              )
            : 2.2;
        for (let i = 0; i < count; i++) {
          const ang = projectileFanAngle(baseAngle, spreadRad, count, i);
          this.spawnBullet(
            p.x + Math.cos(ang) * 0.45,
            p.y + Math.sin(ang) * 0.45,
            ang,
            def.projSpeed,
            baseDmg,
            projRadius,
            aoeRadius,
            col,
            critBonus,
            false,
            bulletLife,
            slowPct,
            def.slowDur ?? 0,
            dot,
            def.dotDur ?? 0,
            visual,
            spec.bounces + run.modifiers.bounceCount,
            0,
            def.splashDamageMul ?? 1,
            def.bounceDamageMul ?? BOUNCE_DAMAGE_MUL,
            pierce,
            motif,
            spin,
            sig.impact,
            dotSpreadRadius,
            undefined,
            false,
            boomerang,
            boomMaxTravel,
            def.splitGenerations ?? 0,
            def.splitRange ?? 0,
          );
        }
        if (sig.impact === "venom") {
          this.skillFx.spawnSigil(
            target!.x,
            target!.y,
            1.45,
            "crosshair",
            col,
            0.7,
            {
              alpha: 0.95,
            },
          );
        } else if (sig.impact === "arrow-fan") {
          this.skillFx.spawnSigil(p.x, p.y, 1.5, "crosshair", col, 0.35, {
            alpha: 0.85,
          });
          this.fxSprites.spawnSlash(
            p.x + Math.cos(baseAngle) * 1.35,
            p.y + Math.sin(baseAngle) * 1.35,
            this.screenAngle(Math.cos(baseAngle), Math.sin(baseAngle)),
            col,
            3.8,
          );
          this.pf.burst(
            "spark",
            col,
            p.x + this.facing.x * 0.5,
            p.y + this.facing.y * 0.5,
            12,
            {
              z: 0.55,
              angle: this.screenAngle(this.facing.x, this.facing.y),
              spread: 85,
            },
          );
        } else if (sig.impact === "wind") {
          const corridorLen = Math.min(
            def.range * area + 0.6,
            def.projSpeed * bulletLife,
          );
          const ux = Math.cos(baseAngle);
          const uy = Math.sin(baseAngle);
          const nx = -uy;
          const ny = ux;
          this.skillFx.spawnBeam(
            p.x,
            p.y,
            0.55,
            p.x + ux * corridorLen,
            p.y + uy * corridorLen,
            0.55,
            awakened ? 0.62 : 0.45,
            col,
            0.34,
            "slash",
          );
          for (const side of [-1, 1]) {
            const off = side * (awakened ? 0.85 : 0.62);
            this.skillFx.spawnBeam(
              p.x + nx * off,
              p.y + ny * off,
              0.6,
              p.x + nx * off + ux * corridorLen * 0.92,
              p.y + ny * off + uy * corridorLen * 0.92,
              0.6,
              0.12,
              col,
              0.46,
              "slash",
            );
          }
          this.skillFx.spawnSigil(
            p.x + ux * 0.8,
            p.y + uy * 0.8,
            1.4,
            "star",
            col,
            0.4,
            { alpha: 0.9 },
          );
          this.pf.burst("shard", col, p.x + ux * 0.6, p.y + uy * 0.6, 10, {
            z: 0.55,
            angle: this.screenAngle(ux, uy),
            spread: 28,
          });
        } else if (sig.impact === "fire") {
          this.skillFx.spawnSigil(p.x, p.y, 2.0, "rune", col, 0.65, {
            alpha: 0.95,
          });
          this.pf.burst("flame", FX_COLOR.fire, p.x, p.y, 8, { z: 0.5 });
        } else if (sig.impact === "ice-lance") {
          this.skillFx.spawnSigil(p.x, p.y, 1.6, "snowflake", col, 0.55, {
            alpha: 0.9,
          });
        } else if (sig.impact === "crescent") {
          this.fxSprites.spawnSlash(
            p.x + Math.cos(baseAngle) * 1.2,
            p.y + Math.sin(baseAngle) * 1.2,
            this.screenAngle(Math.cos(baseAngle), Math.sin(baseAngle)),
            col,
            3.2,
          );
        } else if (sig.impact === "explosive") {
          this.skillFx.spawnSigil(p.x, p.y, 1.3, "crosshair", col, 0.4, {
            alpha: 0.8,
          });
        }
        const sAngle = this.screenAngle(
          Math.cos(baseAngle),
          Math.sin(baseAngle),
        );
        this.pf.burst(
          "spark",
          col,
          p.x + this.facing.x * 0.45,
          p.y + this.facing.y * 0.45,
          count > 1 ? 8 : 4,
          { z: 0.55, angle: sAngle, spread: count > 1 ? 70 : 25 },
        );
        return true;
      }
      case "cone": {
        const backSwing = def.backSwing === true;
        const reflectPct = def.reflectPct ?? 0;
        const pullTo = def.pullTo ?? 0;
        const target = backSwing
          ? null
          : this.nearestEnemy(
              p.x,
              p.y,
              def.range * area + SKILL_ACQUIRE_RANGE_BONUS,
              this.canTargetLineOfSight,
            );
        if (!backSwing && !target && reflectPct <= 0 && pullTo <= 0)
          return false;
        const spec = learnableConeSpec(def, awakened);
        const range = def.range * area * spec.rangeMul;
        const halfAngle = def.halfAngle * spec.halfAngleMul;
        let nx: number;
        let ny: number;
        if (backSwing) {
          const bdir = moveBackSwingDir(
            run.moveFacingX,
            run.moveFacingY,
            this.facing.x,
            this.facing.y,
          );
          nx = bdir.x;
          ny = bdir.y;
        } else if (pullTo > 0 || !target) {
          const len = Math.hypot(this.facing.x, this.facing.y) || 1;
          nx = this.facing.x / len;
          ny = this.facing.y / len;
        } else {
          const dx = target!.x - p.x;
          const dy = target!.y - p.y;
          const len = Math.hypot(dx, dy) || 1;
          nx = dx / len;
          ny = dy / len;
          this.facing = { x: nx, y: ny };
        }
        const comboMul = def.comboConsume
          ? comboDamageMultiplier(comboPoints, def.comboDmgPerPoint ?? 0.35)
          : 1;
        const hasFelEmpower =
          def.id === "warglaive-sweep" && run.felEmpowerTimer > 0;
        const empowerMul = hasFelEmpower ? 1.5 : 1;
        let roll: { amount: number; crit: boolean } | null = null;
        const slowPct = spec.slowOverride ?? def.slow ?? 0;
        const pullX = p.x + nx * pullTo;
        const pullY = p.y + ny * pullTo;
        const hits = this.resolveEnemyTargets(
          (e) =>
            pointInCone(
              e.x - p.x,
              e.y - p.y,
              nx,
              ny,
              range,
              halfAngle,
              e.radius,
            ),
          (e) => {
            const activationId = e.activationId;
            if (pullTo > 0) {
              const dx = pullX - e.x;
              const dy = pullY - e.y;
              if (Math.hypot(dx, dy) > 0.05) {
                moveWithCollision(this.map, e, dx, dy);
              }
            }
            roll ??= this.rollPlayerDamage(
              base * spec.damageMul * comboMul * empowerMul,
              critBonus,
            );
            this.damageEnemy(e, roll!.amount, roll!.crit, true);
            if (!isSameActiveTarget(e, activationId)) return;
            this.applySlow(e, slowPct, def.slowDur ?? 0);
            this.applyDot(
              e,
              dotDps * comboMul,
              def.dotDur ?? 0,
              dotSpreadRadius,
              vulnAmp,
              vulnDur,
            );
            if (!backSwing && def.knockback && def.knockback > 0) {
              moveWithCollision(
                this.map,
                e,
                nx * def.knockback,
                ny * def.knockback,
              );
            }
          },
        );
        const shieldPct = (def.shieldPct ?? 0) * spec.shieldMul;
        const shielded = shieldPct > 0;
        if (shielded) {
          grantShield(
            run,
            shieldPct,
            def.duration ?? BALANCE.scene.defaultShieldDuration,
          );
        }
        if (hits === 0 && !shielded && reflectPct <= 0) return false;
        if (reflectPct > 0) {
          grantDamageReflect(
            run,
            reflectPct,
            (def.duration ?? 1.5) + (awakened ? 0.5 : 0),
          );
        }
        if (hasFelEmpower) {
          consumeFelEmpower(run);
          run.resource = Math.min(run.classDef.resource.max, run.resource + 8);
          this.spawnFloatLabel(p.x, p.y - 0.45, "邪能强化!", "#8be84a");
        }
        this.audio.sfx.skill(sfxKind);
        if (target)
          this.triggerPlayerAttackAnim(target.x, target.y, 0.34, castClip);
        this.impactVfx.playCone(
          sig.impact,
          p.x,
          p.y,
          nx,
          ny,
          range,
          halfAngle,
          col,
          shielded,
        );
        if (run.classDef.id === "warrior" && hits > 0) {
          this.gainClassResource(3 * Math.min(hits, 3));
        }
        this.cameras.main.shake(65, 0.004);
        return true;
      }
      case "nova": {
        const spec = learnableNovaSpec(def, awakened);
        const radius = def.aoeRadius * area * spec.radiusMul;
        const comboMul = def.comboConsume
          ? comboDamageMultiplier(comboPoints, def.comboDmgPerPoint ?? 0.35)
          : 1;
        const hitDamage = base * spec.damageMul * comboMul;
        const dot = dotDps * spec.dotMul * comboMul;
        const followAura = def.groundFollowPlayer === true;
        const zoneOnly = followAura || def.zoneOnly === true;
        let roll: { amount: number; crit: boolean } | null = null;
        const hits = zoneOnly
          ? 0
          : this.resolveEnemyTargets(
              (e) => Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius,
              (e) => {
                const activationId = e.activationId;
                if (hitDamage > 0) {
                  roll ??= this.rollPlayerDamage(hitDamage, critBonus);
                  this.damageEnemy(e, roll!.amount, roll!.crit, true);
                  if (!isSameActiveTarget(e, activationId)) return;
                }
                this.applySlow(
                  e,
                  spec.slowOverride ?? def.slow ?? 0,
                  def.slowDur ?? 0,
                );
                this.applyDot(
                  e,
                  dot,
                  def.dotDur ?? 0,
                  dotSpreadRadius,
                  vulnAmp,
                  vulnDur,
                  0,
                  def.id,
                  def.nonLethalDot ?? false,
                  def.lifestealPct ?? 0,
                );
                if (def.freezeDur && def.freezeDur > 0) {
                  this.applyFreeze(e, def.freezeDur);
                }
                if (def.knockback && def.knockback > 0 && e.active) {
                  const kx = e.x - p.x;
                  const ky = e.y - p.y;
                  const kl = Math.hypot(kx, ky);
                  if (kl > 1e-3) {
                    moveWithCollision(
                      this.map,
                      e,
                      (kx / kl) * def.knockback,
                      (ky / kl) * def.knockback,
                    );
                  }
                }
              },
            );
        const shieldPct = spec.shieldPct;
        const shielded = shieldPct > 0;
        if (shielded) {
          grantShield(
            run,
            shieldPct,
            def.duration ??
              (awakened
                ? BALANCE.scene.awakenedNovaShieldDuration
                : BALANCE.scene.defaultShieldDuration),
          );
        }
        if (hits === 0 && !shielded && !novaAllowsEmptyCast(def)) return false;
        if (def.channeled) {
          const groundDur = def.groundDuration ?? 0;
          const channelDur = groundDur > 0 ? groundDur : (def.duration ?? 0);
          if (channelDur > 0) {
            run.channelTimer = Math.max(run.channelTimer, channelDur);
          }
        }
        this.audio.sfx.skill(sfxKind);
        this.impactVfx.playNova(
          sig.impact,
          sig.sigil,
          p.x,
          p.y,
          radius,
          col,
          shielded,
        );
        if (run.classDef.id === "warrior" && hits > 0) {
          this.gainClassResource(3 * Math.min(hits, 3));
        }
        if (spec.ringBullets > 0) {
          for (let i = 0; i < spec.ringBullets; i++) {
            const ang = (Math.PI * 2 * i) / spec.ringBullets;
            this.spawnBullet(
              p.x + Math.cos(ang) * 0.45,
              p.y + Math.sin(ang) * 0.45,
              ang,
              AWAKEN_NOVA_RING_BULLET_SPEED,
              base *
                spec.damageMul *
                comboMul *
                AWAKEN_NOVA_RING_BULLET_DAMAGE_MUL,
              0.22,
              0,
              col,
              critBonus,
              false,
              AWAKEN_NOVA_RING_BULLET_LIFE,
              0,
              0,
              0,
              0,
              sig.bulletVisual ??
                (run.classDef.id === "priest"
                  ? "holy-cross"
                  : (def.visual ?? "knife")),
              run.modifiers.bounceCount,
            );
          }
        }
        const groundDur = def.groundDuration ?? 0;
        if (groundDur > 0 && (def.groundDamageMul ?? 0) > 0) {
          this.spawnZone(
            p.x,
            p.y,
            radius * (def.groundRadiusMul ?? 1),
            groundDur + (spec.zoneDuration ?? 0),
            0.5,
            base * spec.damageMul * comboMul * (def.groundDamageMul ?? 0),
            col,
            0,
            0.7,
            skillSigilTextureKey(sig.sigil),
            0,
            undefined,
            followAura,
          );
        } else if (spec.zoneDuration > 0) {
          this.spawnZone(
            p.x,
            p.y,
            radius * spec.zoneRadiusMul,
            spec.zoneDuration,
            0.5,
            base * spec.damageMul * comboMul * spec.zoneDamageMul,
            col,
            0,
            0.7,
            skillSigilTextureKey(sig.sigil),
          );
        }
        this.cameras.main.shake(60, 0.0035);
        return true;
      }

      case "dash": {
        const target =
          def.role === "burst"
            ? pickBurstTarget(
                p.x,
                p.y,
                def.range + SKILL_ACQUIRE_RANGE_BONUS,
                this.enemies,
                this.canTargetLineOfSight,
              )
            : this.nearestEnemy(
                p.x,
                p.y,
                def.range + SKILL_ACQUIRE_RANGE_BONUS,
                this.canTargetLineOfSight,
              );
        if (!target) return false;
        const spec = learnableDashSpec(def, awakened);
        this.audio.sfx.skill(sfxKind);
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        this.facing = { x: ux, y: uy };
        const distance = (def.distance ?? 4) + spec.distanceAdd;
        const maxDist = Math.min(distance, Math.max(0, len - 0.7));
        run.moveFacingX = ux;
        run.moveFacingY = uy;
        const steps = Math.max(1, Math.ceil(maxDist / 0.25));
        const startX = p.x;
        const startY = p.y;
        if (def.decoyDuration && def.decoyDuration > 0) {
          run.decoyX = startX;
          run.decoyY = startY;
          run.decoyTimer = def.decoyDuration;
        }
        this.pf.burst("smoke", col, p.x, p.y, 6, { z: 0.2 });
        for (let i = 0; i < steps && maxDist > 0; i++) {
          const res = moveWithCollision(
            this.map,
            p,
            ux * (maxDist / steps),
            uy * (maxDist / steps),
          );
          if (res.hitX && res.hitY) break;
        }
        this.pf.burst("spark", col, p.x, p.y, 10, { z: 0.35 });
        const radius = (def.aoeRadius ?? 0) * area * spec.radiusMul;
        if (radius > 0) {
          let roll: { amount: number; crit: boolean } | null = null;
          const dashHits = this.resolveEnemyTargets(
            (e) => Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius,
            (e) => {
              roll ??= this.rollPlayerDamage(
                base * spec.damageMul,
                critBonus + spec.critBonusAdd,
              );
              const activationId = e.activationId;
              this.damageEnemy(
                e,
                roll.amount *
                  splashDamageRatio(
                    e.activationId === target.activationId,
                    def.splashDamageMul ?? 1,
                  ),
                roll.crit,
                true,
              );
              if (!isSameActiveTarget(e, activationId)) return;
              this.applySlow(e, def.slow ?? 0, def.slowDur ?? 0);
              this.applyDot(
                e,
                dotDps,
                def.dotDur ?? 0,
                dotSpreadRadius,
                vulnAmp,
                vulnDur,
              );
            },
          );
          if (run.classDef.id === "warrior" && dashHits > 0 && !def.rageGain) {
            this.gainClassResource(3 * Math.min(dashHits, 3));
          }
          this.spawnRing(p.x, p.y, col, radius, 0.28, 0.8);
          this.spawnBurst(p.x, p.y, col, 0.4, radius, 0.2, 0.75);
        }
        if (def.shieldPct && def.shieldPct > 0) {
          grantShield(
            run,
            def.shieldPct,
            def.duration ?? BALANCE.scene.defaultShieldDuration,
          );
        }
        this.impactVfx.playDash(
          sig.impact,
          startX,
          startY,
          p.x,
          p.y,
          radius,
          col,
        );
        if (spec.secondWaveMul > 0) {
          const secondRadius = radius * spec.secondWaveRadiusMul;
          let roll: { amount: number; crit: boolean } | null = null;
          this.resolveEnemyTargets(
            (e) => Math.hypot(e.x - p.x, e.y - p.y) <= secondRadius + e.radius,
            (e) => {
              roll ??= this.rollPlayerDamage(
                base * spec.damageMul * spec.secondWaveMul,
                critBonus,
              );
              this.damageEnemy(
                e,
                roll.amount *
                  splashDamageRatio(
                    e.activationId === target.activationId,
                    def.splashDamageMul,
                  ),
                roll.crit,
                true,
              );
              this.applySlow(e, spec.slowPct, spec.slowDur);
            },
          );
          this.spawnRing(
            p.x,
            p.y,
            sig.impact === "charge" ? col : FX_COLOR.ice,
            secondRadius,
            0.32,
            0.75,
          );
        }
        if (def.id === "fel-rush") {
          armFelEmpower(run, 4);
          this.spawnFloatLabel(p.x, p.y - 0.5, "邪能强化!", "#8be84a");
        }
        if (
          (def.followUpHits ?? 0) > 0 &&
          (def.followUpRange ?? 0) > 0 &&
          (def.followUpDamageMul ?? 0) > 0
        ) {
          const range = def.followUpRange ?? 0;
          const mul = def.followUpDamageMul ?? 0;
          let lastId = target.activationId;
          let cx = p.x;
          let cy = p.y;
          for (let h = 0; h < (def.followUpHits ?? 0); h++) {
            let pick: EnemyEntity | null = null;
            let bestD = Number.POSITIVE_INFINITY;
            for (const e of this.enemies) {
              if (!e.active || e.activationId === lastId) continue;
              const d = Math.hypot(e.x - cx, e.y - cy);
              if (d <= range + e.radius && d < bestD) {
                bestD = d;
                pick = e;
              }
            }
            if (!pick) {
              for (const e of this.enemies) {
                if (!e.active) continue;
                const d = Math.hypot(e.x - cx, e.y - cy);
                if (d <= range + e.radius && d < bestD) {
                  bestD = d;
                  pick = e;
                }
              }
            }
            if (!pick) break;
            const hRoll = this.rollPlayerDamage(
              base * spec.damageMul * mul,
              critBonus,
            );
            const hx = pick.x;
            const hy = pick.y;
            const hid = pick.activationId;
            this.damageEnemy(pick, hRoll.amount, hRoll.crit, true, {
              sourceTag: def.id,
            });
            if (isSameActiveTarget(pick, hid)) {
              this.spawnBurst(hx, hy, col, 0.22, 1.3, 0.15, 0.75);
              this.skillFx.spawnSigil(hx, hy, 0.9, sig.sigil, col, 0.3, {
                alpha: 0.9,
              });
              this.pf.burst("spark", col, hx, hy, 6, { z: 0.45 });
            }
            cx = hx;
            cy = hy;
            lastId = hid;
            if (run.classDef.id === "monk") this.gainClassResource(1);
            if (this.mode !== "playing") return true;
          }
        }
        this.cameras.main.shake(70, 0.004);
        return true;
      }
      case "strike": {
        const spec = learnableStrikeSpec(def, awakened);
        const target = pickBurstTarget(
          p.x,
          p.y,
          strikeAcquireRangeOf(def.range, area, spec) +
            SKILL_ACQUIRE_RANGE_BONUS,
          this.enemies,
          this.canTargetLineOfSight,
        );
        if (!target) return false;
        const comboMul = def.comboConsume
          ? comboDamageMultiplier(comboPoints, def.comboDmgPerPoint ?? 0.3)
          : 1;
        const roll = this.rollPlayerDamage(
          base * spec.damageMul * comboMul,
          critBonus,
        );
        const tx = target.x;
        const ty = target.y;
        const targetActivationId = target.activationId;
        this.audio.sfx.skill(sfxKind);
        this.triggerPlayerAttackAnim(tx, ty, 0.3, castClip);
        this.damageEnemy(target, roll.amount, roll.crit, true);
        if (isSameActiveTarget(target, targetActivationId)) {
          this.applyDot(target, dotDps, def.dotDur ?? 0, dotSpreadRadius);
        }
        const splashRadius = (def.aoeRadius ?? 0) * area * spec.radiusMul;
        if (splashRadius > 0) {
          this.resolveEnemyTargets(
            (e) =>
              e.activationId !== targetActivationId &&
              Math.hypot(e.x - tx, e.y - ty) <= splashRadius + e.radius,
            (e) => {
              const activationId = e.activationId;
              this.damageEnemy(
                e,
                roll.amount * (def.splashDamageMul ?? 1),
                roll.crit,
                true,
              );
              if (!isSameActiveTarget(e, activationId)) return;
              this.applyDot(e, dotDps, def.dotDur ?? 0, dotSpreadRadius);
            },
          );
        }
        this.fxSprites.spawnSlash(
          tx,
          ty,
          this.screenAngle(tx - p.x, ty - p.y),
          col,
          2.2,
        );
        this.spawnBurst(tx, ty, col, 0.3, 1.1, 0.18, 0.65);
        this.skillFx.spawnSigil(tx, ty, 1.0, sig.sigil, col, 0.35, {
          alpha: 0.9,
        });
        this.pf.burst("spark", col, tx, ty, 8, { z: 0.35 });
        this.cameras.main.shake(55, 0.0035);
        return true;
      }
      case "beam":
        return this.castBeamLearnable(
          def,
          base,
          dotDps,
          critBonus,
          col,
          sfxKind,
          sig,
        );
      case "call":
        return this.castCallLearnable(
          def,
          base,
          dotDps,
          critBonus,
          col,
          sfxKind,
          sig,
        );
      case "orbit":
        return this.startOrbitCast(def, base, critBonus, col, sfxKind, sig);
      case "shield": {
        if (run.shield > 0.5) return false;
        const spec = learnableShieldSpec(def.id, awakened);
        this.audio.sfx.skill(sfxKind);
        const shieldPct = (def.shieldPct ?? 0.15) * spec.shieldMul;
        grantShield(run, shieldPct, def.duration ?? 5);
        this.spawnRing(p.x, p.y, col, 1.8, 0.3, 0.8);
        this.pf.burst("heal", col, p.x, p.y, 10, { z: 0.35 });
        this.pf.burst("ember", FX_COLOR.holy, p.x, p.y, 6, { z: 0.3 });
        if (spec.novaRadius > 0) {
          const radius = spec.novaRadius * area;
          let nova: { amount: number; crit: boolean } | null = null;
          this.resolveEnemyTargets(
            (e) => Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius,
            (e) => {
              nova ??= this.rollPlayerDamage(
                run.maxHp * spec.novaHpPct,
                critBonus,
              );
              this.damageEnemy(e, nova.amount, nova.crit, true);
            },
          );
          this.spawnRing(p.x, p.y, col, radius, 0.3, 0.8);
          this.spawnBurst(p.x, p.y, col, 0.4, radius, 0.24, 0.7);
          this.pf.burst("spark", col, p.x, p.y, 10, { z: 0.35 });
        }
        return true;
      }
      case "buff": {
        if ((def.basicDmgBonus ?? 0) > 0 || (def.basicDmgPerPoint ?? 0) > 0) {
          // 血刃：无冷却连击增益，持续 1s/点、施放立即回复 0.8%/点最大生命，可随时覆盖
          const decision = computeBloodEdgeBuff(
            comboPoints,
            def.basicDmgBonus ?? def.basicDmgPerPoint ?? 0.1,
            masteryMul,
            def.durationPerCombo ?? 1,
            def.castHealPctPerCombo ?? 0.008,
          );
          const dmgMul = decision.bloodDmgMul;
          const healPct = def.basicHealPct ?? 0.1;
          run.bloodTimer = decision.bloodTimer;
          run.bloodDmgMul = dmgMul;
          run.bloodHealPct = healPct;
          run.bloodHealDmgPct = def.healDamagePct ?? 0;
          if (decision.castHealPct > 0) {
            const healed = heal(run, run.maxHp * decision.castHealPct);
            const bonus = bloodEdgeHealDamage(healed, run.bloodHealDmgPct);
            if (bonus > 0) {
              const target = this.nearestEnemy(
                p.x,
                p.y,
                run.classDef.startSkill.range * area,
                this.canTargetLineOfSight,
              );
              if (target) {
                this.damageEnemy(target, bonus, false, true, {
                  sourceTag: "blood-edge",
                });
                if (this.mode !== "playing") return true;
              }
            }
          }
          this.audio.sfx.skill(sfxKind);
          this.spawnRing(p.x, p.y, col, 2.2, 0.32, 0.85);
          this.skillFx.spawnSigil(p.x, p.y, 2.0, sig.sigil, col, 0.55, {
            alpha: 0.85,
          });
          for (let i = 0; i < 5; i++) {
            const a = (Math.PI * 2 * i) / 5 + run.time;
            this.fxSprites.spawnSlash(
              p.x + Math.cos(a) * 0.9,
              p.y + Math.sin(a) * 0.9,
              this.screenAngle(Math.cos(a + 1), Math.sin(a + 1)),
              col,
              2.0,
            );
          }
          this.pf.burst("spark", col, p.x, p.y, 12, { z: 0.4 });
          this.pf.burst("heal", 0xf43f5e, p.x, p.y, 6, { z: 0.35 });
          this.spawnFloatLabel(
            p.x,
            p.y - 0.5,
            `血刃 · 普攻×${dmgMul.toFixed(1)} · 吸血${Math.round(healPct * 100)}% · ${decision.bloodTimer.toFixed(0)}s`,
            "#fb7185",
          );
          return true;
        }
        // 切割：无冷却连击增益，持续 2s/点、可随时覆盖攻速倍率与持续时间
        const decision = computeSliceBuff(
          comboPoints,
          def.atkSpeedPerPoint ?? 0.1,
          def.atkSpeedCap ?? 2,
          masteryMul,
          def.durationPerCombo ?? 2,
        );
        const speedMul = decision.sliceSpeedMul;
        run.sliceTimer = decision.sliceTimer;
        run.sliceSpeedMul = decision.sliceSpeedMul;
        this.audio.sfx.skill(sfxKind);
        this.spawnRing(p.x, p.y, col, 2.2, 0.32, 0.85);
        this.skillFx.spawnSigil(p.x, p.y, 2.0, sig.sigil, col, 0.55, {
          alpha: 0.85,
        });
        for (let i = 0; i < 5; i++) {
          const a = (Math.PI * 2 * i) / 5 + run.time;
          this.fxSprites.spawnSlash(
            p.x + Math.cos(a) * 0.9,
            p.y + Math.sin(a) * 0.9,
            this.screenAngle(Math.cos(a + 1), Math.sin(a + 1)),
            col,
            2.0,
          );
        }
        this.pf.burst("spark", col, p.x, p.y, 12, { z: 0.4 });
        this.spawnFloatLabel(
          p.x,
          p.y - 0.5,
          `切割 · 攻速×${speedMul.toFixed(1)} · ${decision.sliceTimer.toFixed(0)}s`,
          "#f472b6",
        );
        return true;
      }
      default:
        return false;
    }
  }

  private startShadowWhipCast(
    def: LearnableSkillDef,
    spec: ReturnType<typeof learnableBeamSpec>,
    base: number,
    critBonus: number,
    col: number,
    sfxKind: SkillSfxKind,
  ): boolean {
    const run = this.run;
    if (!run || this.shadowWhips.length === 0) return false;
    const area = run.modifiers.areaMul;
    const range = def.range * area * (spec.lengthMul ?? 1);
    const p = this.player;
    const target = this.nearestEnemy(
      p.x,
      p.y,
      range,
      this.canTargetLineOfSight,
    );
    if (!target) return false;
    let slot = this.shadowWhips.find((w) => !w.active);
    if (!slot) {
      slot = this.shadowWhips.reduce((a, b) =>
        a.duration - a.elapsed < b.duration - b.elapsed ? a : b,
      );
    }
    const duration = def.duration ?? 4;
    const tickInterval = def.tickInterval ?? 0.5;
    slot.active = true;
    slot.skillId = def.id;
    slot.elapsed = 0;
    slot.duration = duration;
    slot.ticksFired = 0;
    slot.maxTicks = Math.max(1, Math.floor(duration / tickInterval + 1e-6));
    slot.tickInterval = tickInterval;
    slot.range = range;
    slot.damage = base * spec.damageMul;
    slot.critBonus = critBonus;
    slot.color = col;
    slot.width = (def.beamWidth ?? 0.5) * area * (spec.widthMul ?? 1);
    slot.lastX = target.x;
    slot.lastY = target.y;
    slot.damageOpts.sourceTag = def.id;
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const dl = Math.hypot(dx, dy) || 1;
    this.facing = { x: dx / dl, y: dy / dl };
    this.audio.sfx.skill(sfxKind);
    this.triggerPlayerAttackAnim(
      target.x,
      target.y,
      0.4,
      attackClipForSkill(run.classDef.id, def.id, def.kind, def.role),
    );
    this.pf.burst("smoke", col, p.x, p.y, 10, { z: 0.45 });
    this.skillFx.spawnSigil(p.x, p.y, 1.6, "dark-eye", col, 0.6, {
      alpha: 0.85,
    });
    return true;
  }

  private updateShadowWhips(dt: number): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    for (const s of this.shadowWhips) {
      if (!s.active) continue;
      s.elapsed += dt;
      const dueTicks = Math.min(
        s.maxTicks,
        Math.floor((s.elapsed + 1e-6) / s.tickInterval),
      );
      while (s.ticksFired < dueTicks) {
        s.ticksFired++;
        const t = this.nearestEnemy(
          p.x,
          p.y,
          s.range,
          this.canTargetLineOfSight,
        );
        if (t) {
          const tx = t.x;
          const ty = t.y;
          s.lastX = tx;
          s.lastY = ty;
          const roll = this.rollPlayerDamage(s.damage, s.critBonus);
          this.damageEnemy(t, roll.amount, roll.crit, true, s.damageOpts);
          this.pf.burst("spark", s.color, tx, ty, 5, { z: 0.6 });
          this.skillFx.spawnSigil(tx, ty, 0.75, "dark-eye", s.color, 0.35, {
            alpha: 0.8,
          });
        } else {
          s.lastX = p.x + this.facing.x * 2.5;
          s.lastY = p.y + this.facing.y * 2.5;
        }
      }
      if (s.elapsed >= s.duration - 1e-4 && s.ticksFired >= s.maxTicks) {
        s.active = false;
      }
    }
  }

  /** 鞭笞连续暗影波线：与血条/闪电链共用 enemyBars Graphics 每帧重绘，不新建对象 */
  private drawShadowWhips(g: Phaser.GameObjects.Graphics): void {
    const p = this.player;
    for (let i = 0; i < this.shadowWhips.length; i++) {
      const s = this.shadowWhips[i];
      if (!s || !s.active) continue;
      const p1 = toScreen(p.x, p.y, 0.65);
      const p2 = toScreen(s.lastX, s.lastY, 0.65);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const nx = -dy / len;
      const ny = dx / len;
      const phase = s.elapsed * 28;
      const waveW = 5 + s.width * 3;
      for (let pass = 0; pass < 2; pass++) {
        g.lineStyle(
          pass === 0 ? 7 : 2.5,
          pass === 0 ? s.color : 0xf3e8ff,
          pass === 0 ? 0.38 : 0.92,
        );
        g.beginPath();
        g.moveTo(p1.x, p1.y);
        for (let k = 1; k <= 8; k++) {
          const t = k / 8;
          const wobble =
            k === 8
              ? 0
              : Math.sin(k * 1.7 - phase + i) * waveW * (pass === 0 ? 1.3 : 1);
          g.lineTo(p1.x + dx * t + nx * wobble, p1.y + dy * t + ny * wobble);
        }
        g.strokePath();
      }
      g.fillStyle(s.color, 0.32);
      g.fillCircle(p2.x, p2.y, 10);
      g.fillStyle(0xf5d0fe, 0.88);
      g.fillCircle(p2.x, p2.y, 4);
    }
  }

  /** 奥术洪流：5 秒持续向前喷光束，跟随玩家移动与当前正面朝向 */
  private updateArcaneBeam(dt: number): void {
    if (!this.arcaneBeamActive || !this.run) return;
    this.arcaneBeamTime = Math.max(0, this.arcaneBeamTime - dt);
    this.arcaneBeamTickTimer -= dt;
    while (
      this.arcaneBeamTickTimer <= 1e-9 &&
      this.arcaneBeamTicksFired < this.arcaneBeamMaxTicks
    ) {
      this.arcaneBeamTickTimer += this.arcaneBeamTickInterval;
      this.arcaneBeamTicksFired += 1;
      this.fireArcaneBeamTick();
      if (this.mode !== "playing") return;
    }
    if (
      this.arcaneBeamTime <= 0 ||
      this.arcaneBeamTicksFired >= this.arcaneBeamMaxTicks
    ) {
      this.arcaneBeamActive = false;
    }
  }

  private fireArcaneBeamTick(): void {
    const p = this.player;
    const len = Math.hypot(this.facing.x, this.facing.y) || 1;
    const fx = this.facing.x / len;
    const fy = this.facing.y / len;
    const baseAngle = Math.atan2(fy, fx);
    let roll: { amount: number; crit: boolean } | null = null;
    const opts = { sourceTag: this.arcaneBeamSourceTag };
    const hits = this.resolveEnemyTargets(
      (e) =>
        beamFanHit(
          e.x,
          e.y,
          p.x,
          p.y,
          baseAngle,
          this.arcaneBeamCount,
          this.arcaneBeamSpreadRad,
          this.arcaneBeamRange,
          this.arcaneBeamHalfWidth,
          e.radius,
        ),
      (e) => {
        roll ??= this.rollPlayerDamage(
          this.arcaneBeamDamage,
          this.arcaneBeamCritBonus,
        );
        const activationId = e.activationId;
        this.damageEnemy(e, roll.amount, roll.crit, true, opts);
        if (!isSameActiveTarget(e, activationId)) return;
        this.applySlow(e, this.arcaneBeamSlowPct, this.arcaneBeamSlowDur);
        this.pf.burst("spark", this.arcaneBeamColor, e.x, e.y, 3, {
          z: 0.5,
        });
      },
    );
    const color = this.arcaneBeamColor;
    const style: BeamRenderStyle = "arcane";
    for (let i = 0; i < this.arcaneBeamCount; i++) {
      const a = beamAngleAt(
        baseAngle,
        this.arcaneBeamCount,
        this.arcaneBeamSpreadRad,
        i,
      );
      const ex = p.x + Math.cos(a) * this.arcaneBeamRange;
      const ey = p.y + Math.sin(a) * this.arcaneBeamRange;
      this.skillFx.spawnBeam(
        p.x,
        p.y,
        0.65,
        ex,
        ey,
        0.65,
        this.arcaneBeamHalfWidth,
        color,
        Math.min(0.55, this.arcaneBeamTickInterval * 1.1),
        style,
      );
    }
    if (hits > 0) {
      this.audio.sfx.skill("lightning");
      this.pf.burst("spark", color, p.x + fx * 0.8, p.y + fy * 0.8, 3, {
        z: 0.5,
      });
    }
  }

  private castBeamLearnable(
    def: LearnableSkillDef,
    base: number,
    dotDps: number,
    critBonus: number,
    col: number,
    sfxKind: SkillSfxKind,
    sig: SkillSignatureSpec,
  ): boolean {
    const run = this.run;
    if (!run) return false;
    const p = this.player;
    const area = run.modifiers.areaMul;
    const spec = learnableBeamSpec(
      def,
      isAwakened(run, masterySkillCardId(def.id)),
    );
    if (def.id === "shadow-whip")
      return this.startShadowWhipCast(def, spec, base, critBonus, col, sfxKind);
    if (
      def.id === "arcane-beam" &&
      (def.duration ?? 0) > 0 &&
      (def.tickInterval ?? 0) > 0
    ) {
      const duration = def.duration ?? 5;
      const interval = Math.max(0.1, def.tickInterval ?? 0.5);
      this.arcaneBeamActive = true;
      this.arcaneBeamTime = duration;
      this.arcaneBeamTickInterval = interval;
      this.arcaneBeamTickTimer = interval;
      this.arcaneBeamTicksFired = 0;
      this.arcaneBeamMaxTicks = Math.max(
        1,
        Math.floor(duration / interval + 1e-6),
      );
      this.arcaneBeamDamage = base * spec.damageMul;
      this.arcaneBeamCritBonus = critBonus;
      this.arcaneBeamRange = def.range * area * (spec.lengthMul ?? 1);
      this.arcaneBeamHalfWidth =
        (def.beamWidth ?? 1) * area * (spec.widthMul ?? 1);
      this.arcaneBeamCount = Math.max(1, spec.count);
      this.arcaneBeamSpreadRad = spec.spreadRad;
      this.arcaneBeamColor = col;
      this.arcaneBeamSlowPct = def.slow ?? 0;
      this.arcaneBeamSlowDur = def.slowDur ?? 0;
      this.arcaneBeamSourceTag = def.id;
      this.audio.sfx.skill(sfxKind);
      const dirLen = Math.hypot(this.facing.x, this.facing.y) || 1;
      const fx = this.facing.x / dirLen;
      const fy = this.facing.y / dirLen;
      const ex = p.x + fx * this.arcaneBeamRange;
      const ey = p.y + fy * this.arcaneBeamRange;
      this.skillFx.spawnSigil(p.x, p.y, 1.5, "rune", col, 0.45, {
        alpha: 0.9,
      });
      this.skillFx.spawnBeam(
        p.x,
        p.y,
        0.65,
        ex,
        ey,
        0.65,
        this.arcaneBeamHalfWidth,
        col,
        0.45,
        "arcane",
      );
      this.pf.burst("spark", col, p.x, p.y, 8, { z: 0.5 });
      return true;
    }
    const target =
      def.role === "burst"
        ? pickBurstTarget(
            p.x,
            p.y,
            def.range * area + SKILL_ACQUIRE_RANGE_BONUS,
            this.enemies,
            this.canTargetLineOfSight,
          )
        : this.nearestEnemy(
            p.x,
            p.y,
            def.range * area + SKILL_ACQUIRE_RANGE_BONUS,
            this.canTargetLineOfSight,
          );
    if (!target) return false;
    const baseDmg = base * spec.damageMul;
    const dot = dotDps * spec.dotMul;
    const halfW = (def.beamWidth ?? 0.8) * area * spec.widthMul;
    const cross = Boolean(def.cross);
    const length = (cross ? def.aoeRadius : def.range) * area * spec.lengthMul;
    const autoAimAngle =
      def.id === "arcane-beam" && !cross
        ? pickDensestBeamAngle(p.x, p.y, this.enemies, length, halfW)
        : null;
    const baseAngle =
      autoAimAngle ?? Math.atan2(target.y - p.y, target.x - p.x);
    const cx = cross ? target.x : p.x;
    const cy = cross ? target.y : p.y;
    this.facing = { x: Math.cos(baseAngle), y: Math.sin(baseAngle) };

    let roll: { amount: number; crit: boolean } | null = null;
    let hits = 0;
    if (def.id === "shadow-word-pain") {
      // 暗言术·痛：主目标满效，溅射范围/目标上限随 spec 扩展（Lv0 默认 3m / 共 3 目标不变）；无死亡传染
      const splashRadius =
        (def.dotSplashRadius ?? 0) * (spec.dotSplashRadiusMul ?? 1);
      const splashMax = Math.max(
        1,
        Math.floor((def.dotSplashMax ?? 1) + (spec.dotSplashMaxAdd ?? 0)),
      );
      const splashScale = def.dotSplashScale ?? 0.5;
      const vulnAmpDef = def.vulnAmp ?? 0;
      const vulnDurDef = def.vulnDur ?? 0;
      this.applyDot(target, dot, def.dotDur ?? 0, 0, vulnAmpDef, vulnDurDef);
      hits = 1;
      if (splashRadius > 0 && splashMax > 1) {
        const candidates: EnemyEntity[] = [];
        for (const e of this.enemies) {
          if (!e.active || e.activationId === target.activationId) continue;
          if (
            Math.hypot(e.x - target.x, e.y - target.y) <=
            splashRadius + e.radius
          ) {
            candidates.push(e);
          }
        }
        candidates.sort(
          (a, b) =>
            Math.hypot(a.x - target.x, a.y - target.y) -
            Math.hypot(b.x - target.x, b.y - target.y),
        );
        for (const e of candidates) {
          if (hits >= splashMax) break;
          this.applyDot(
            e,
            dot * splashScale,
            def.dotDur ?? 0,
            0,
            vulnAmpDef * splashScale,
            vulnDurDef,
          );
          hits++;
        }
        if (hits > 1) {
          this.spawnRing(target.x, target.y, col, splashRadius, 0.3, 0.55);
        }
      }
    } else {
      hits = this.resolveEnemyTargets(
        (e) =>
          cross
            ? crossFanHit(
                e.x,
                e.y,
                cx,
                cy,
                baseAngle,
                spec.count,
                spec.spreadRad,
                length,
                halfW,
                e.radius,
              )
            : beamFanHit(
                e.x,
                e.y,
                p.x,
                p.y,
                baseAngle,
                spec.count,
                spec.spreadRad,
                length,
                halfW,
                e.radius,
              ),
        (e) => {
          const ratio =
            def.role === "burst"
              ? splashDamageRatio(
                  e.activationId === target.activationId,
                  def.splashDamageMul ?? 0.28,
                )
              : 1;
          const factor =
            ratio *
            (def.id === "seraph-orbit" && (e.vulnTimer > 0 || e.dotTimer > 0)
              ? 1.25
              : 1);
          const activationId = e.activationId;
          if (baseDmg * factor > 0) {
            roll ??= this.rollPlayerDamage(baseDmg, critBonus);
            this.damageEnemy(e, roll.amount * factor, roll.crit, true);
          }
          if (!isSameActiveTarget(e, activationId)) return;
          this.applySlow(e, def.slow ?? 0, def.slowDur ?? 0);
          this.applyDot(
            e,
            dot,
            def.dotDur ?? 0,
            def.dotSpreadRadius ?? 0,
            def.vulnAmp ?? 0,
            def.vulnDur ?? 0,
          );
        },
      );
    }

    const shielded = Boolean(def.shieldPct && def.shieldPct > 0);
    if (shielded) {
      grantShield(
        run,
        def.shieldPct ?? 0,
        def.duration ?? BALANCE.scene.defaultShieldDuration,
      );
    }
    if (hits === 0 && !shielded) return false;
    if (def.groundDuration && (def.groundDamageMul ?? 0) > 0) {
      const gRadius =
        (def.aoeRadius > 0 ? def.aoeRadius : 1.6) *
        area *
        (def.groundRadiusMul ?? 1);
      if (def.id === "seismic-rend") {
        for (let bi = 0; bi < spec.count; bi++) {
          const a = beamAngleAt(baseAngle, spec.count, spec.spreadRad, bi);
          const bx = Math.cos(a);
          const by = Math.sin(a);
          for (let k = 0; k < 4; k++) {
            const f = 0.22 + (0.72 * k) / 3;
            this.spawnZone(
              p.x + bx * length * f,
              p.y + by * length * f,
              gRadius,
              def.groundDuration,
              0.5,
              baseDmg * (def.groundDamageMul ?? 0),
              col,
              0,
              0.7,
              skillSigilTextureKey(sig.sigil),
            );
          }
        }
      } else {
        this.spawnZone(
          target.x,
          target.y,
          gRadius,
          def.groundDuration,
          0.5,
          baseDmg * (def.groundDamageMul ?? 0),
          col,
          0,
          0.7,
          skillSigilTextureKey(sig.sigil),
        );
      }
    }

    this.audio.sfx.skill(sfxKind);
    const aimX =
      autoAimAngle !== null ? p.x + Math.cos(autoAimAngle) * length : target.x;
    const aimY =
      autoAimAngle !== null ? p.y + Math.sin(autoAimAngle) * length : target.y;
    this.triggerPlayerAttackAnim(
      aimX,
      aimY,
      0.36,
      attackClipForSkill(run.classDef.id, def.id, def.kind, def.role),
    );
    if (run.classDef.id === "warrior" && hits > 0) {
      this.gainClassResource(3 * Math.min(hits, 3));
    }
    const renderStyle: BeamRenderStyle = cross
      ? "slash"
      : sig.beamStyle === "fissure"
        ? "fissure"
        : sig.beamStyle === "arcane"
          ? "arcane"
          : sig.beamStyle === "shadow"
            ? "shadow"
            : "holy";

    for (let i = 0; i < spec.count; i++) {
      const a = beamAngleAt(baseAngle, spec.count, spec.spreadRad, i);
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      if (cross) {
        const ex = -dy;
        const ey = dx;
        this.skillFx.spawnBeam(
          cx - dx * length,
          cy - dy * length,
          0.55,
          cx + dx * length,
          cy + dy * length,
          0.55,
          halfW,
          col,
          0.42,
          renderStyle,
        );
        this.skillFx.spawnBeam(
          cx - ex * length,
          cy - ey * length,
          0.55,
          cx + ex * length,
          cy + ey * length,
          0.55,
          halfW,
          col,
          0.42,
          renderStyle,
        );
      } else {
        const ex = p.x + dx * length;
        const ey = p.y + dy * length;
        this.skillFx.spawnBeam(
          p.x,
          p.y,
          0.65,
          ex,
          ey,
          0.65,
          halfW,
          col,
          sig.beamStyle === "fissure" ? 0.62 : 0.4,
          renderStyle,
        );
        if (sig.beamStyle === "fissure") {
          for (let k = 0; k < 6; k++) {
            const f = (k + 0.7) / 6.5;
            const side = k % 2 === 0 ? 1 : -1;
            const wx = p.x + dx * length * f - dy * halfW * 0.35 * side;
            const wy = p.y + dy * length * f + dx * halfW * 0.35 * side;
            this.skillFx.spawnEffectImage(
              "fx-sig-body-rock-spike",
              wx,
              wy,
              0.04,
              {
                clearTint: true,
                scaleX: 0.85,
                scaleY: 1.15,
                dur: 0.72,
                originY: 0.95,
                rotation: side * 0.12,
              },
            );
          }
        } else if (sig.beamStyle === "holy") {
          const s0 = toScreen(p.x, p.y, 0.65);
          const s1 = toScreen(ex, ey, 0.65);
          const dur = 0.24;
          this.skillFx.spawnEffectImage(
            "fx-sig-bullet-sun-spear",
            p.x,
            p.y,
            0.65,
            {
              tint: col,
              blendAdd: true,
              scaleX: 1.45,
              scaleY: 1.45,
              dur,
              vx: (s1.x - s0.x) / dur,
              vy: (s1.y - s0.y) / dur,
              rotation: Math.atan2(s1.y - s0.y, s1.x - s0.x),
            },
          );
          this.skillFx.spawnSigil(ex, ey, 1.4, "holy-seal", col, 0.45, {
            alpha: 0.8,
          });
        } else if (sig.beamStyle === "arcane") {
          this.skillFx.spawnSigil(p.x, p.y, halfW * 2.2, "rune", col, 0.5, {
            alpha: 0.9,
          });
          this.skillFx.spawnSigil(ex, ey, halfW * 1.8, "rune", col, 0.45, {
            alpha: 0.8,
          });
          this.pf.burst("spark", col, ex, ey, 8, { z: 0.6 });
        } else if (sig.beamStyle === "shadow") {
          this.skillFx.spawnBeam(
            p.x,
            p.y,
            0.8,
            target.x,
            target.y,
            0.55,
            0.14,
            col,
            0.32,
            "lightning",
          );
        }
      }
    }

    if (cross) {
      this.skillFx.spawnSigil(cx, cy, length * 0.9, "shadow-cross", col, 0.55, {
        alpha: 0.95,
      });
      this.pf.burst("smoke", 0x3c1958, cx, cy, 10, { z: 0.25 });
      this.pf.burst("spark", col, cx, cy, 14, { z: 0.4 });
      this.cameras.main.shake(75, 0.005);
    } else if (sig.beamStyle === "fissure") {
      this.pf.burst("ember", col, cx, cy, 12, { z: 0.3 });
      this.cameras.main.shake(85, 0.006);
    } else if (sig.beamStyle === "shadow") {
      this.skillFx.spawnSigil(target.x, target.y, 1.65, "dark-eye", col, 0.95, {
        alpha: 0.95,
      });
      this.pf.burst("smoke", 0x4b1775, target.x, target.y, 8, { z: 0.25 });
      this.pf.burst("spark", col, target.x, target.y, 12, { z: 0.4 });
      if (shielded) this.pf.burst("heal", col, p.x, p.y, 8, { z: 0.3 });
    }
    return true;
  }

  private strikeFallDuration(body: SkillCallBody): number {
    switch (body) {
      case "meteor":
        return 0.6;
      case "hammer":
        return 0.52;
      case "greatsword":
        return 0.4;
      case "net":
        return 0.45;
      case "light-pillar":
        return 0.34;
      default:
        return 0.32;
    }
  }

  private castCallLearnable(
    def: LearnableSkillDef,
    base: number,
    dotDps: number,
    critBonus: number,
    col: number,
    sfxKind: SkillSfxKind,
    sig: SkillSignatureSpec,
  ): boolean {
    const run = this.run;
    if (!run) return false;
    const p = this.player;
    const area = run.modifiers.areaMul;
    const target =
      def.role === "burst"
        ? pickBurstTarget(
            p.x,
            p.y,
            def.range * area + SKILL_ACQUIRE_RANGE_BONUS,
            this.enemies,
            this.canTargetLineOfSight,
          )
        : this.nearestEnemy(
            p.x,
            p.y,
            def.range * area + SKILL_ACQUIRE_RANGE_BONUS,
            this.canTargetLineOfSight,
          );
    if (!target) return false;
    const body = sig.callBody ?? "meteor";
    if (!sig.callBody) return false;

    const spec = learnableCallSpec(
      def,
      isAwakened(run, masterySkillCardId(def.id)),
    );
    const radius = def.aoeRadius * area * spec.radiusMul;
    const scatter = (def.scatterRadius ?? 0) * area * spec.scatterMul;
    const fallDur = this.strikeFallDuration(body);
    const dot = dotDps * spec.dotMul;
    const baseAngle = Math.atan2(target.y - p.y, target.x - p.x);
    this.facing = { x: Math.cos(baseAngle), y: Math.sin(baseAngle) };
    this.triggerPlayerAttackAnim(
      target.x,
      target.y,
      0.4,
      attackClipForSkill(run.classDef.id, def.id, def.kind, def.role),
    );

    for (let i = 0; i < spec.count; i++) {
      const splashRule = callStrikeSplashRule(
        def.role,
        def.splashDamageMul,
        i === 0,
      );
      callStrikeOffset(
        i,
        spec.count,
        scatter,
        run.rng.next(),
        run.rng.next(),
        this.callOffsetScratch,
      );
      let sx = target.x + this.callOffsetScratch.x;
      let sy = target.y + this.callOffsetScratch.y;
      if (isBlockedAt(this.map, sx, sy, 0.2)) {
        sx = target.x + this.callOffsetScratch.x * 0.3;
        sy = target.y + this.callOffsetScratch.y * 0.3;
      }
      sx = clampMapX(this.map, sx, 0.8);
      sy = clampMapY(this.map, sy, 0.8);
      this.skillFx.spawnStrike({
        skillId: def.id,
        motif: sig.motif,
        role: def.role,
        callBody: body,
        impact: sig.impact,
        x: sx,
        y: sy,
        radius,
        damage: base * spec.damageMul,
        critBonus,
        slowPct: def.slow ?? 0,
        slowDur: def.slowDur ?? 0,
        dotDps: dot,
        dotDur: def.dotDur ?? 0,
        splashMul: splashRule.splashMul,
        primaryId: splashRule.primaryScaled ? target.activationId : 0,
        color: col,
        sigil: sig.sigil,
        fallDelay: callStrikeDelay(
          i,
          spec.count,
          def.fallDelay ?? 0.5,
          def.duration ?? 0,
        ),
        fallDuration: fallDur,
        seed: run.fxRng.next() * 100,
      });
    }
    this.audio.sfx.skill(sfxKind);
    this.cameras.main.shake(45, 0.0025);
    return true;
  }

  private startOrbitCast(
    def: LearnableSkillDef,
    base: number,
    critBonus: number,
    col: number,
    sfxKind: SkillSfxKind,
    sig: SkillSignatureSpec,
  ): boolean {
    const run = this.run;
    if (!run) return false;
    const p = this.player;
    const area = run.modifiers.areaMul;
    const near = this.nearestEnemy(p.x, p.y, 11);
    if (!near) return false;
    const body = sig.orbitBody ?? "knife";
    const spec = learnableOrbitSpec(
      def,
      isAwakened(run, masterySkillCardId(def.id)),
    );
    let cast = this.orbitCasts.find((o) => !o.active);
    if (!cast) {
      cast = this.orbitCasts.reduce((a, b) =>
        a.timeLeft < b.timeLeft ? a : b,
      );
    }
    const count = Math.min(MAX_ORBIT_BLADES, Math.max(1, spec.count));
    const radius = def.aoeRadius * area * spec.radiusMul;
    cast.active = true;
    cast.elapsed = 0;
    cast.lastTickElapsed = 0;
    cast.duration = (def.duration ?? 4) * spec.durationMul;
    cast.timeLeft = cast.duration;
    cast.radius = radius;
    cast.count = count;
    cast.angularSpeed = def.orbitSpeed ?? 4;
    cast.phaseOffset = Math.atan2(near.y - p.y, near.x - p.x);
    cast.tickInterval = def.tickInterval ?? 0.35;
    cast.tickTimer = cast.tickInterval * 0.5;
    cast.trailTimer = 0;
    cast.damage = base * spec.damageMul;
    cast.critBonus = critBonus;
    cast.slowPct = def.slow ?? 0;
    cast.slowDur = def.slowDur ?? 0;
    cast.color = col;
    cast.orbitBody = body;
    cast.sourceTag = def.id;
    cast.damageOpts.sourceTag = def.id;
    if (def.shieldPct && def.shieldPct > 0) {
      grantShield(
        run,
        def.shieldPct,
        def.duration ?? BALANCE.scene.defaultShieldDuration,
      );
    }

    const key = orbitBodyTextureKey(body);
    for (let i = 0; i < MAX_ORBIT_BLADES; i++) {
      if (i >= count) {
        const old = cast.sprites[i];
        if (old) old.setVisible(false).setActive(false);
        continue;
      }
      let spr = cast.sprites[i];
      if (!spr) {
        spr = this.add.image(0, 0, key);
        cast.sprites[i] = spr;
      }
      const scale =
        body === "holy-cross" ? 1.05 : body === "hammer" ? 0.88 : 1.2;
      spr
        .setTexture(key)
        .setOrigin(0.5, 0.5)
        .setBlendMode(
          body === "holy-cross"
            ? Phaser.BlendModes.ADD
            : Phaser.BlendModes.NORMAL,
        );
      if (body === "hammer") spr.clearTint();
      else spr.setTint(col);
      spr
        .setAlpha(0.96)
        .setScale(scale, scale)
        .setVisible(true)
        .setActive(true);
    }
    if (def.shieldPct && def.shieldPct > 0) {
      this.pf.burst("heal", FX_COLOR.holy, p.x, p.y, 8, { z: 0.3 });
    }
    this.skillFx.spawnSigil(p.x, p.y, radius, sig.sigil, col, cast.duration, {
      alpha: 0.55,
      followPlayer: true,
    });
    this.pf.burst("spark", col, p.x, p.y, 14, { z: 0.4 });
    this.audio.sfx.skill(sfxKind);
    this.triggerPlayerAttackAnim(
      near.x,
      near.y,
      0.36,
      attackClipForSkill(run.classDef.id, def.id, def.kind, def.role),
    );
    return true;
  }

  private updateOrbitCasts(dt: number): void {
    const run = this.run;
    if (!run) return;
    for (const cast of this.orbitCasts) {
      if (!cast.active) continue;
      cast.elapsed += dt;
      cast.timeLeft -= dt;
      if (cast.timeLeft <= 0) {
        cast.active = false;
        for (const spr of cast.sprites) {
          if (spr) spr.setVisible(false).setActive(false);
        }
        continue;
      }
      for (let i = 0; i < cast.count; i++) {
        const a = orbitBladeAngle(
          i,
          cast.count,
          cast.elapsed,
          cast.angularSpeed,
          cast.phaseOffset,
        );
        const wx = this.player.x + Math.cos(a) * cast.radius;
        const wy = this.player.y + Math.sin(a) * cast.radius;
        cast.bladeX[i] = wx;
        cast.bladeY[i] = wy;
        const spr = cast.sprites[i];
        if (!spr) continue;
        const s = toScreen(wx, wy, 0.55);
        spr.setPosition(s.x, s.y).setDepth(depthOf(wx, wy) + 0.55);
        if (cast.orbitBody === "knife") {
          const sv = worldDirToScreen(-Math.sin(a), Math.cos(a));
          spr.setRotation(Math.atan2(sv.y, sv.x) + cast.elapsed * 4);
        } else if (cast.orbitBody === "hammer") {
          spr.setRotation(cast.elapsed * 6.5);
        } else {
          spr.setRotation(cast.elapsed * 2.2);
        }
      }
      cast.trailTimer -= dt;
      if (cast.trailTimer <= 0) {
        cast.trailTimer = 0.09;
        for (let i = 0; i < Math.min(4, cast.count); i++) {
          this.pf.emit(
            "trail",
            cast.color,
            cast.bladeX[i * 2],
            cast.bladeY[i * 2],
            0.55,
          );
        }
      }
      cast.tickTimer -= dt;
      if (cast.tickTimer > 0) continue;
      cast.tickTimer += cast.tickInterval;
      const prevElapsed = cast.lastTickElapsed;
      const elapsedNow = cast.elapsed;
      cast.lastTickElapsed = elapsedNow;
      let roll: { amount: number; crit: boolean } | null = null;
      let sparks = 0;
      this.resolveEnemyTargets(
        (e) =>
          orbitSweepHitsPoint(
            this.player.x,
            this.player.y,
            prevElapsed,
            elapsedNow,
            cast.radius,
            cast.count,
            cast.angularSpeed,
            cast.phaseOffset,
            e.x,
            e.y,
            ORBIT_BLADE_HIT_RADIUS + e.radius,
            BALANCE.skillModel.orbitTickSubsteps,
          ),
        (e) => {
          const activationId = e.activationId;
          const r = (roll ??= this.rollPlayerDamage(
            cast.damage,
            cast.critBonus,
          ));
          this.damageEnemy(e, r.amount, r.crit, true, cast.damageOpts);
          if (!isSameActiveTarget(e, activationId)) return;
          this.applySlow(e, cast.slowPct, cast.slowDur);
          if (sparks < 6) {
            sparks++;
            this.pf.burst("spark", cast.color, e.x, e.y, 2, { z: 0.4 });
          }
        },
      );
    }
  }

  /** 同一次范围效果只处理施放开始时的目标，避免中途生成的子怪二次受击 */
  private resolveEnemyTargets(
    predicate: (e: EnemyEntity) => boolean,
    apply: (e: EnemyEntity) => void,
  ): number {
    return resolveCombatTargets(
      this.enemies,
      (e) => e.activationId,
      predicate,
      apply,
    );
  }

  private applySlow(e: EnemyEntity, slowPct: number, slowDur: number): void {
    if (!e.active || slowPct <= 0 || slowDur <= 0) return;
    const next = mergeSlowState(e.slowMul, e.slowTimer, slowPct, slowDur);
    e.slowMul = next.speedMul;
    e.slowTimer = next.timer;
    if (e.sprite && e.hitFlash <= 0) e.sprite.setTint(0x8fd6ff);
  }

  /** 冻结：期间无法移动/攻击，精英与巨型时长减半；复用减速计时显示蓝色状态环 */
  private applyFreeze(e: EnemyEntity, dur: number): void {
    if (!e.active || dur <= 0) return;
    const actual = freezeDurationForTarget(
      dur,
      Boolean(e.bossKind),
      e.elite || e.miniBoss || e.affix !== null,
    );
    if (actual <= 0) return;
    e.freezeTimer = Math.max(e.freezeTimer, actual);
    e.slowTimer = Math.max(e.slowTimer, actual);
    this.pf.burst("ice", FX_COLOR.ice, e.x, e.y, 5, { z: 0.3 });
  }

  private applyDot(
    e: EnemyEntity,
    dps: number,
    dur: number,
    spreadRadius = 0,
    vulnAmp = 0,
    vulnDur = 0,
    spreadDepth = 0,
    sourceKey = "",
    nonLethal = false,
    lifestealPct = 0,
  ): void {
    if (!e.active) return;
    if (dps > 0 && dur > 0) {
      const key = sourceKey || this.damageTag || "skill";
      if (
        applyDotSource(
          e.dotSlots,
          key,
          dps,
          dur,
          spreadRadius,
          spreadDepth,
          vulnAmp,
          vulnDur,
          nonLethal,
          lifestealPct,
        )
      ) {
        summarizeDotSources(e.dotSlots, e.dotSummary);
        e.dotDps = e.dotSummary.dps;
        e.dotTimer = e.dotSummary.timeLeft;
        e.dotSpreadRadius = e.dotSummary.spreadRadius;
      }
    }
    if (vulnAmp > 0 && vulnDur > 0) {
      e.vulnAmp = Math.max(e.vulnAmp, vulnAmp);
      e.vulnTimer = Math.max(e.vulnTimer, vulnDur);
    }
  }

  /** 毒蛇钉刺死亡传染：只传染带传染属性的来源槽自身 DoT，最多 2 个目标、最多 2 层 */
  private spreadDeathDebuffs(x: number, y: number, src: DotSpreadSource): void {
    if (src.radius <= 0 || src.dps <= 0 || !canSpreadDotDepth(src.depth))
      return;
    const candidates: EnemyEntity[] = [];
    for (const t of this.enemies) {
      if (!t.active) continue;
      if (Math.hypot(t.x - x, t.y - y) <= src.radius + t.radius)
        candidates.push(t);
    }
    candidates.sort(
      (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y),
    );
    const nextDepth = src.depth + 1;
    let spread = 0;
    for (const t of candidates) {
      if (spread >= DOT_SPREAD_MAX_TARGETS) break;
      this.applyDot(
        t,
        src.dps,
        src.dur,
        src.radius,
        src.vulnAmp,
        src.vulnDur,
        nextDepth,
        src.key,
      );
      spread++;
    }
    if (spread > 0) {
      const col = src.vulnAmp > 0 ? 0xc026d3 : 0x65e85a;
      this.spawnRing(x, y, col, src.radius, 0.34, 0.6);
      this.pf.burst("smoke", col, x, y, 6, { z: 0.25 });
    }
  }

  /** 玩家伤害掷骰：消费暗影步的“下一次必定暴击”标记 */
  private rollPlayerDamage(
    base: number,
    critBonus = 0,
    forceCrit = false,
    consumeGuarantee = true,
  ): { amount: number; crit: boolean } {
    const run = this.run;
    if (!run) return { amount: base, crit: false };
    const force = forceCrit || (consumeGuarantee && consumeGuaranteedCrit(run));
    const talent = beginTalentDamageRoll(run, critBonus, consumeGuarantee);
    const earthBonus =
      run.classDef.id === "shaman" && hasEarthShield(run)
        ? Math.max(0, run.modifiers.shamanEarthDamageBonus)
        : 0;
    const result = rollDamage(
      base * relicDamageMul(run) * talent.bonusMul * (1 + earthBonus),
      run.modifiers,
      run.rng,
      talent.critBonus,
      force || talent.forceCrit,
    );
    afterTalentDamageRoll(
      run,
      result.crit,
      talent.hotStreakConsumed,
      consumeGuarantee,
    );
    return result;
  }

  private updateSpawning(dt: number): void {
    const run = this.run;
    if (!run) return;
    this.spawnTimer -= dt;
    while (this.spawnTimer <= 0) {
      this.spawnTimer += SPAWN_TICK_INTERVAL;
      const tuning = spawnTuning(run.time);
      const regionRate = Math.max(
        0.05,
        regionSpawnRateMul(run.regions, this.player.x, this.player.y),
      );
      const rate =
        tuning.rate *
        regionRate *
        bossAliveSpawnRateMul(this.activeBossEntity() !== null);
      const budget = stepSpawnBudget(
        this.spawnBudget,
        rate,
        SPAWN_TICK_INTERVAL,
      );
      this.spawnBudget = budget.accumulator;
      for (let i = 0; i < budget.count; i++) this.spawnEnemy();
    }
  }

  private updateEventSchedule(dt: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.ui.hideBanner();
    }
    this.miniBossTimer -= dt;
    if (this.miniBossTimer <= 0) {
      this.miniBossTimer += MINI_BOSS_INTERVAL;
      this.spawnMiniBoss();
    }
    this.eventTimer -= dt;
    if (this.eventTimer <= 0) {
      this.eventTimer += EVENT_INTERVAL;
      this.triggerEventWave();
    }
  }

  private spawnMiniBoss(): void {
    const run = this.run;
    if (!run) return;
    const pt = this.findSpawnPoint(0.9, 10, 12.5);
    if (!pt) return;
    const affix = miniBossAffixAt(this.miniBossSpawned);
    this.miniBossSpawned += 1;
    this.placeEnemy(pt.x, pt.y, "brute", { forceAffix: affix, miniBoss: true });
    this.ui.showBanner(
      "巨型精英降临",
      "击杀必掉白银宝箱、治疗宝珠、海量经验与额外重抽次数",
      "#ffb84d",
    );
    this.bannerTimer = 3.2;
    this.spawnRing(pt.x, pt.y, 0xffb84d, 3.2, 0.45, 0.85);
    this.pf.burst("ember", FX_COLOR.fire, pt.x, pt.y, 14, { z: 0.35 });
    this.spawnFloatLabel(pt.x, pt.y - 0.9, "巨型精英", "#ffb84d");
    this.audio.sfx.elite();
    this.cameras.main.shake(140, 0.006);
  }

  private triggerEventWave(): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    const kind = pickEventKind(run.rng, this.lastEventKind);
    this.lastEventKind = kind;
    const def = EVENT_DEFS[kind];
    this.ui.showBanner(def.title, def.subtitle, def.color);
    this.bannerTimer = 3.2;

    switch (kind) {
      case "ring-siege": {
        this.audio.sfx.elite();
        const gap = run.rng.range(0, Math.PI * 2);
        const pts = ringSiegePoints(
          p.x,
          p.y,
          RING_SIEGE_RADIUS,
          ringSiegeCount(run.time),
          gap,
        );
        for (const pt of pts) {
          if (!inPlayableBounds(this.map, pt.x, pt.y, 1.5)) continue;
          if (isBlockedAt(this.map, pt.x, pt.y, 0.4)) continue;
          const k = pickEnemyKind(run.time, run.rng, this.pickEnemyOpts());
          this.placeEnemy(pt.x, pt.y, k, { forceNoElite: true });
          this.spawnBurst(pt.x, pt.y, 0xff5a4a, 0.2, 0.85, 0.2, 0.6);
        }
        this.spawnRing(p.x, p.y, 0xff6b4a, RING_SIEGE_RADIUS, 0.55, 0.5);
        const gx = p.x + Math.cos(gap) * 4.2;
        const gy = p.y + Math.sin(gap) * 4.2;
        this.spawnRing(gx, gy, FX_COLOR.ice, 1.4, 0.7, 0.7);
        this.spawnFloatLabel(gx, gy, "突围方向", "#7be0ff");
        break;
      }
      case "treasure-rush": {
        this.audio.sfx.cardPick();
        const n = treasureImpCount(run.time);
        for (let i = 0; i < n; i++) {
          const pt = this.findSpawnPoint(0.3, 9, 11.5, 7);
          if (!pt) continue;
          this.placeEnemy(pt.x, pt.y, "runner", {
            forceNoElite: true,
            treasure: true,
            lifeTime: TREASURE_IMP_LIFETIME,
          });
          this.spawnRing(pt.x, pt.y, 0xffd75e, 1.2, 0.35, 0.8);
          this.spawnFloatLabel(pt.x, pt.y, "宝箱斥候", "#ffd75e");
        }
        break;
      }
      case "elite-duo": {
        this.audio.sfx.elite();
        const [a1, a2] = pickEliteDuo(run.rng);
        const affixes: readonly EliteAffix[] = [a1, a2];
        for (const affix of affixes) {
          const pt = this.findSpawnPoint(0.7, 10, 12.5);
          if (!pt) continue;
          this.placeEnemy(pt.x, pt.y, "brute", { forceAffix: affix });
        }
        break;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 攻击                                                                 */
  /* ------------------------------------------------------------------ */

  private nearestEnemy(
    x: number,
    y: number,
    maxDist: number,
    canTarget?: (e: EnemyEntity) => boolean,
  ): EnemyEntity | null {
    return this.nearestEnemyExcluding(x, y, maxDist, null, canTarget);
  }

  private nearestEnemyExcluding(
    x: number,
    y: number,
    maxDist: number,
    exclude: EnemyEntity | null,
    canTarget?: (e: EnemyEntity) => boolean,
  ): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestD = maxDist * maxDist;
    for (const e of this.enemies) {
      if (!e.active || e === exclude) continue;
      if (canTarget && !canTarget(e)) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private tryAttack(): boolean {
    const run = this.run;
    if (!run) return false;
    const def = run.classDef;
    const skill = def.startSkill;
    const area = run.modifiers.areaMul;
    const range = skill.range * area;
    const target = pickStartSkillTarget(
      this.player.x,
      this.player.y,
      range,
      this.enemies,
      this.canTargetLineOfSight,
    );
    if (!target) return false;

    const dx = target.x - this.player.x;
    const dy = target.y - this.player.y;
    const len = Math.hypot(dx, dy) || 1;
    this.facing.x = dx / len;
    this.facing.y = dy / len;

    if (skill.kind === "cone") {
      this.castCone(target, range);
    } else if (skill.kind === "strike") {
      this.castStrike(target);
    } else {
      this.castProjectile(target);
    }
    return true;
  }

  private castCone(target: EnemyEntity, range: number): void {
    const run = this.run;
    if (!run) return;
    const def = run.classDef;
    const skill = def.startSkill;
    const p = this.player;
    const tx = target.x;
    const ty = target.y;
    const targetActivationId = target.activationId;
    const fx = tx - p.x;
    const fy = ty - p.y;
    const flen = Math.hypot(fx, fy) || 1;
    const nx = fx / flen;
    const ny = fy / flen;
    this.facing = { x: nx, y: ny };
    this.triggerPlayerAttackAnim(
      target.x,
      target.y,
      0.32,
      basicAttackClipFor(def.id),
    );

    const cosHalf = Math.cos(skill.halfAngle);
    const startCard = masteryStartCardId(def.id);
    const awakened = isAwakened(run, startCard);
    const base =
      skillBaseDamage(run, skill, startCard) * basicAttackDamageMul(run);
    const dmgBase = awakened
      ? base * startAwakenDamageScale(skill, def.id)
      : base;
    const critBonus = (skill.critBonus ?? 0) + ultCritBonus(run);
    this.audio.sfx.skill("melee");
    const coneHitIds = this.coneHitIds;
    coneHitIds.length = 0;
    const hits = this.resolveEnemyTargets(
      (e) => {
        const ex = e.x - p.x;
        const ey = e.y - p.y;
        const d = Math.hypot(ex, ey);
        if (d > range + e.radius) return false;
        return d <= 0.05 || (ex * nx + ey * ny) / d >= cosHalf;
      },
      (e) => {
        coneHitIds.push(e.activationId);
        const roll = this.rollPlayerDamage(dmgBase, critBonus);
        this.damageEnemy(e, roll.amount, roll.crit, true);
      },
    );
    const col = colorNum(def.color);
    this.spawnBurst(
      p.x + nx * range * 0.55,
      p.y + ny * range * 0.55,
      col,
      0.55,
      range * 0.95,
      0.2,
      0.6,
    );
    const dirScreen = this.screenAngle(nx, ny);
    const attackVisual = basicAttackVisualFor(def.id);
    const sealScale = groundTextureScale(
      range * 0.72 * attackVisual.spanMul,
      256,
    );
    this.skillFx.spawnEffectImage(
      attackVisual.sealKey,
      p.x + nx * range * 0.42,
      p.y + ny * range * 0.42,
      0.04,
      {
        tint: col,
        blendAdd: true,
        groundLayer: true,
        scaleX: sealScale.x,
        scaleY: sealScale.y,
        dur: 0.3,
        alpha: 0.5,
        fadeIn: 0.06,
      },
    );
    this.fxSprites.spawnSlash(
      p.x + nx * range * 0.45,
      p.y + ny * range * 0.45,
      dirScreen,
      col,
      range * 0.8 * attackVisual.spanMul,
      {
        key: attackVisual.slashKey,
        duration: attackVisual.duration,
        spinDeg: attackVisual.spinDeg,
      },
    );
    if (attackVisual.second) {
      if (def.id === "paladin") {
        this.skillFx.spawnSigil(
          p.x + nx * range * 0.35,
          p.y + ny * range * 0.35,
          1.7,
          "holy-seal",
          col,
          0.38,
          { alpha: 0.85 },
        );
      }
      this.fxSprites.spawnSlash(
        p.x + nx * range * 0.42,
        p.y + ny * range * 0.42,
        dirScreen + attackVisual.secondOffsetDeg,
        attackVisual.secondColor,
        range * 0.72,
        {
          key: attackVisual.slashKey,
          duration: attackVisual.duration,
          spinDeg: attackVisual.spinDeg,
        },
      );
    }
    this.pf.burst("spark", col, p.x + nx * 0.7, p.y + ny * 0.7, 10, {
      z: 0.35,
      angle: dirScreen,
      spread: 70,
    });
    this.pf.burst("shard", col, p.x + nx * 0.8, p.y + ny * 0.8, 3, {
      z: 0.3,
      angle: dirScreen,
      spread: 60,
    });
    if (hits > 0 && def.id === "warrior") {
      this.gainClassResource(5 * Math.min(hits, 3));
      if (
        run.modifiers.titanGripRadius > 0 &&
        run.modifiers.titanGripDamagePct > 0 &&
        run.modifiers.titanGripMaxTargets > 0
      ) {
        const exclude = this.chainExclude;
        exclude.length = 0;
        exclude.push(targetActivationId);
        const maxTargets = Math.floor(run.modifiers.titanGripMaxTargets);
        const splashRadius =
          run.modifiers.titanGripRadius * run.modifiers.areaMul;
        for (let i = 0; i < maxTargets; i++) {
          const extra = findNearestUnvisitedTarget(
            tx,
            ty,
            splashRadius,
            this.enemies,
            exclude,
            (en) => en.activationId,
          );
          if (!extra) break;
          exclude.push(extra.activationId);
          const ex = extra.x;
          const ey = extra.y;
          const extraRoll = this.rollPlayerDamage(
            dmgBase * run.modifiers.titanGripDamagePct,
            critBonus,
          );
          this.damageEnemy(extra, extraRoll.amount, extraRoll.crit, true, {
            sourceTag: "talent-titans-grip",
          });
          this.spawnBurst(ex, ey, col, 0.3, 0.95, 0.16, 0.55);
          this.pf.burst("spark", col, ex, ey, 5, { z: 0.35 });
        }
      }
    }
    if (!awakened) return;
    if (def.id === "paladin") {
      // 觉醒·圣光余震：命中后在目标脚下留下小奉献区
      if (hits > 0) {
        this.spawnZone(
          tx,
          ty,
          AWAKEN_PALADIN_ZONE_RADIUS * run.modifiers.areaMul,
          AWAKEN_PALADIN_ZONE_DURATION,
          0.5,
          dmgBase * AWAKEN_PALADIN_ZONE_DAMAGE_MUL,
          col,
          0,
          0.7,
          skillSigilTextureKey("holy-seal"),
        );
      }
    } else {
      // 觉醒·回旋剑气：追加一圈环形冲击，仅结算未被主锥形命中的目标（与模型净环面积一致）
      const ringRadius = range * AWAKEN_CONE_RING_RADIUS_MUL;
      let ringRoll: { amount: number; crit: boolean } | null = null;
      this.resolveEnemyTargets(
        (e) =>
          !coneHitIds.includes(e.activationId) &&
          Math.hypot(e.x - p.x, e.y - p.y) <= ringRadius + e.radius,
        (e) => {
          ringRoll ??= this.rollPlayerDamage(
            dmgBase * AWAKEN_CONE_RING_DAMAGE_MUL,
            critBonus,
          );
          this.damageEnemy(e, ringRoll.amount, ringRoll.crit, true);
        },
      );
      this.spawnRing(p.x, p.y, col, ringRadius, 0.26, 0.55);
      this.pf.burst("spark", col, p.x, p.y, 8, { z: 0.3 });
    }
  }

  /** 复用 state/spec/out 对象推进限时技能 AI，避免每个敌人每帧分配对象 */
  private stepTimedAi(
    e: EnemyEntity,
    dt: number,
    cooldown: number,
    specCooldown: number,
    windup: number,
    recover: number,
    canTrigger: boolean,
  ): TimedAiResult {
    const state = this.timedAiState;
    state.phase = e.phase;
    state.timer = e.aiTimer;
    state.cooldown = cooldown;
    const spec = this.timedAiSpec;
    spec.cooldown = specCooldown;
    spec.windup = windup;
    spec.recover = recover;
    return stepTimedSkillAi(state, dt, spec, canTrigger, this.timedAiOut);
  }

  private castStrike(target: EnemyEntity): void {
    const run = this.run;
    if (!run) return;
    this.triggerPlayerAttackAnim(
      target.x,
      target.y,
      0.3,
      basicAttackClipFor(run.classDef.id),
    );
    const def = run.classDef;
    const skill = def.startSkill;
    const area = run.modifiers.areaMul;
    const startCard = masteryStartCardId(def.id);
    const awakened = isAwakened(run, startCard);
    const base =
      skillBaseDamage(run, skill, startCard) * basicAttackDamageMul(run);
    const dmgBase = awakened
      ? base * startAwakenDamageScale(skill, def.id)
      : base;
    const critBonus =
      (skill.critBonus ?? 0) +
      ultCritBonus(run) +
      (awakened ? AWAKEN_STRIKE_CRIT_BONUS : 0);
    const roll = this.rollPlayerDamage(dmgBase, critBonus);
    const tx = target.x;
    const ty = target.y;
    const targetActivationId = target.activationId;
    const col = colorNum(def.color);
    this.audio.sfx.skill("melee");
    this.damageEnemy(target, roll.amount, roll.crit, true);
    if (def.id === "shaman") {
      const attackVisual = basicAttackVisualFor(def.id);
      const aimScreen = this.screenAngle(
        tx - this.player.x,
        ty - this.player.y,
      );
      this.spawnBurst(tx, ty, col, 0.3, 1.3, 0.16, 0.62);
      this.skillFx.spawnSigil(tx, ty, 1.15, "rune", col, 0.32, {
        alpha: 0.9,
      });
      const sealScale = groundTextureScale(1.9, 256);
      this.skillFx.spawnEffectImage(
        attackVisual.sealKey,
        this.player.x + (tx - this.player.x) * 0.25,
        this.player.y + (ty - this.player.y) * 0.25,
        0.04,
        {
          tint: col,
          blendAdd: true,
          groundLayer: true,
          scaleX: sealScale.x,
          scaleY: sealScale.y,
          dur: 0.3,
          alpha: 0.62,
          fadeIn: 0.05,
        },
      );
      this.fxSprites.spawnSlash(tx, ty, aimScreen + 65, col, 1.75, {
        key: attackVisual.slashKey,
        duration: attackVisual.duration,
        spinDeg: attackVisual.spinDeg,
      });
      // 风暴打击的闪电链：从萨满武器连到命中目标，普攻也能一眼读出
      this.skillFx.spawnBeam(
        this.player.x,
        this.player.y,
        0.55,
        tx,
        ty,
        0.55,
        0.16,
        0x9fe4ff,
        0.2,
        "lightning",
      );
      this.pf.burst("spark", col, tx, ty, 8, { z: 0.35 });
      this.pf.burst("ember", 0x9fe4ff, tx, ty, 3, { z: 0.3 });
      this.pf.burst("shard", 0x9fe4ff, tx, ty, 3, { z: 0.3 });
    } else {
      this.spawnBurst(tx, ty, col, 0.3, 1.15, 0.16, 0.6);
      this.skillFx.spawnSigil(tx, ty, 1.1, "shadow-cross", col, 0.3, {
        alpha: 0.9,
      });
      this.fxSprites.spawnSlash(
        tx,
        ty,
        this.screenAngle(tx - this.player.x, ty - this.player.y) + 65,
        col,
        1.7,
      );
      this.pf.burst("smoke", 0x3c1958, tx, ty, 3, { z: 0.2 });
      this.pf.burst("spark", col, tx, ty, 6, { z: 0.35 });
      this.pf.burst("shard", col, tx, ty, 2, { z: 0.3 });
    }
    const comboGain =
      skill.comboGain ?? (run.classDef.resource.kind === "combo" ? 1 : 0);
    if (comboGain > 0) this.gainClassResource(comboGain);
    if (
      run.classDef.id === "rogue" &&
      roll.crit &&
      run.modifiers.sealFateComboBonus > 0
    ) {
      this.gainClassResource(run.modifiers.sealFateComboBonus);
    }
    if (awakened) {
      // 觉醒·双影：追击另一名敌人（按原目标激活序号排除，防分裂槽位复用误排除新怪）
      const exclude = this.chainExclude;
      exclude.length = 0;
      exclude.push(targetActivationId);
      const second = findNearestUnvisitedTarget(
        tx,
        ty,
        AWAKEN_STRIKE_EXTRA_RANGE * area,
        this.enemies,
        exclude,
        (en) => en.activationId,
      );
      if (second) {
        const extra = this.rollPlayerDamage(
          dmgBase * AWAKEN_STRIKE_EXTRA_DAMAGE_MUL,
          critBonus,
        );
        const sx = second.x;
        const sy = second.y;
        this.damageEnemy(second, extra.amount, extra.crit, true);
        this.spawnBurst(sx, sy, col, 0.3, 1.15, 0.16, 0.6);
        this.pf.burst("spark", col, sx, sy, 5, { z: 0.35 });
      }
    }
  }

  private castProjectile(target: EnemyEntity): void {
    const run = this.run;
    if (!run) return;
    const def = run.classDef;
    const skill = def.startSkill;
    const area = run.modifiers.areaMul;
    const p = this.player;
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    this.facing = { x: ux, y: uy };
    this.triggerPlayerAttackAnim(
      target.x,
      target.y,
      0.34,
      basicAttackClipFor(def.id),
    );

    const startCard = masteryStartCardId(def.id);
    const awakened = isAwakened(run, startCard);
    const base =
      skillBaseDamage(run, skill, startCard) * basicAttackDamageMul(run);
    const dmgBase = awakened
      ? base * startAwakenDamageScale(skill, def.id)
      : base;
    const critBonus = (skill.critBonus ?? 0) + ultCritBonus(run);
    this.audio.sfx.skill(classStartSfx(def.id));

    if (def.id === "mage") {
      const aoe =
        skill.aoeRadius * area * (awakened ? AWAKEN_MAGE_MAIN_AOE_MUL : 1);
      this.spawnBullet(
        p.x + ux * 0.45,
        p.y + uy * 0.45,
        Math.atan2(uy, ux),
        skill.projSpeed,
        dmgBase,
        skill.projRadius,
        aoe,
        0xff8a3d,
        critBonus,
        false,
        BALANCE.skillModel.startLifeMage,
        0,
        0,
        0,
        0,
        "fireball",
        run.modifiers.bounceCount,
      );
      this.pf.burst(
        "spark",
        FX_COLOR.fire,
        p.x + ux * 0.45,
        p.y + uy * 0.45,
        4,
        { z: 0.55, angle: this.screenAngle(ux, uy), spread: 30 },
      );
      if (awakened) {
        // 觉醒·双生火球：两侧各补一发小火球
        const baseAngle = Math.atan2(uy, ux);
        for (let i = 0; i < AWAKEN_MAGE_SIDE_COUNT; i++) {
          const ang =
            baseAngle +
            (i === 0 ? -1 : 1) * BALANCE.mastery.awakenMageSideSpreadRad;
          this.spawnBullet(
            p.x + Math.cos(ang) * 0.45,
            p.y + Math.sin(ang) * 0.45,
            ang,
            skill.projSpeed * BALANCE.mastery.awakenMageSideSpeedMul,
            dmgBase * AWAKEN_MAGE_SIDE_DAMAGE_MUL,
            skill.projRadius * 0.8,
            skill.aoeRadius * area * AWAKEN_MAGE_SIDE_AOE_MUL,
            0xff8a3d,
            critBonus,
            false,
            BALANCE.skillModel.startMageSideLife,
            0,
            0,
            0,
            0,
            "fireball",
            run.modifiers.bounceCount,
          );
        }
      }
    } else if (def.id === "hunter") {
      const swiftCol = 0x8ff5cf;
      const swiftVisual: BulletVisual =
        skill.visual === "swift-arrow" ? skill.visual : "arrow";
      const sniper = consumeSniperTraining(run);
      const loneWolf = consumeLoneWolf(run);
      const mainPierce = sniper
        ? Math.max(0, Math.floor(run.modifiers.sniperPierce))
        : 0;
      this.spawnBullet(
        p.x + ux * 0.45,
        p.y + uy * 0.45,
        Math.atan2(uy, ux),
        skill.projSpeed,
        dmgBase,
        skill.projRadius,
        0,
        swiftCol,
        critBonus,
        false,
        BALANCE.skillModel.startLifeHunter,
        0,
        0,
        0,
        0,
        swiftVisual,
        run.modifiers.bounceCount,
        0,
        1,
        BOUNCE_DAMAGE_MUL,
        mainPierce,
        "",
        0,
        "",
        0,
        undefined,
        sniper,
      );
      if (sniper) {
        this.spawnFloatLabel(
          this.player.x,
          this.player.y - 0.35,
          "狙击射击!",
          "#8ff5cf",
        );
        this.pf.burst("spark", 0xffe9a8, p.x + ux * 0.45, p.y + uy * 0.45, 6, {
          z: 0.55,
          angle: this.screenAngle(ux, uy),
          spread: 12,
        });
      }
      this.pf.burst("spark", swiftCol, p.x + ux * 0.45, p.y + uy * 0.45, 3, {
        z: 0.55,
        angle: this.screenAngle(ux, uy),
        spread: 18,
      });
      const baseAngle = Math.atan2(uy, ux);
      if (awakened) {
        for (let i = 0; i < 2; i++) {
          const ang =
            baseAngle + (i === 0 ? -1 : 1) * AWAKEN_HUNTER_SIDE_SPREAD;
          this.spawnBullet(
            p.x + Math.cos(ang) * 0.45,
            p.y + Math.sin(ang) * 0.45,
            ang,
            skill.projSpeed,
            dmgBase * AWAKEN_HUNTER_SIDE_DAMAGE_MUL,
            skill.projRadius,
            0,
            swiftCol,
            critBonus,
            false,
            BALANCE.skillModel.startLifeHunter,
            0,
            0,
            0,
            0,
            swiftVisual,
            run.modifiers.bounceCount,
          );
        }
      }
      if (loneWolf) {
        const splitCount = Math.max(
          0,
          Math.floor(run.modifiers.loneWolfSplitCount),
        );
        const splitPct = run.modifiers.loneWolfSplitDamagePct;
        for (let i = 0; i < splitCount; i++) {
          const sign = i % 2 === 0 ? -1 : 1;
          const step = Math.floor(i / 2) + 1;
          const ang = baseAngle + sign * 0.26 * step;
          this.spawnBullet(
            p.x + Math.cos(ang) * 0.45,
            p.y + Math.sin(ang) * 0.45,
            ang,
            skill.projSpeed,
            dmgBase * splitPct,
            skill.projRadius,
            0,
            swiftCol,
            critBonus,
            false,
            BALANCE.skillModel.startLifeHunter,
            0,
            0,
            0,
            0,
            swiftVisual,
            run.modifiers.bounceCount,
          );
        }
        this.spawnFloatLabel(
          this.player.x,
          this.player.y - 0.35,
          "孤狼齐射!",
          "#8ff5cf",
        );
      }
    } else if (def.id === "shaman") {
      const boltCol = colorNum(def.color);
      const bounces =
        (awakened ? AWAKEN_SHAMAN_CHAIN_BOUNCES : 0) +
        run.modifiers.bounceCount;
      this.spawnBullet(
        p.x + ux * 0.45,
        p.y + uy * 0.45,
        Math.atan2(uy, ux),
        skill.projSpeed,
        dmgBase,
        skill.projRadius,
        0,
        boltCol,
        critBonus,
        false,
        BALANCE.skillModel.startLifeShaman,
        0,
        0,
        0,
        0,
        skill.visual ?? "ice-lance",
        bounces,
        0,
        1,
        AWAKEN_SHAMAN_CHAIN_DAMAGE_MUL,
        0,
        "",
        0,
        "thunder",
      );
      this.pf.burst("spark", boltCol, p.x + ux * 0.45, p.y + uy * 0.45, 4, {
        z: 0.55,
        angle: this.screenAngle(ux, uy),
        spread: 25,
      });
    } else {
      // 牧师惩击（觉醒后附带小范围爆炸）
      this.spawnBullet(
        p.x + ux * 0.45,
        p.y + uy * 0.45,
        Math.atan2(uy, ux),
        skill.projSpeed,
        dmgBase,
        skill.projRadius,
        awakened ? AWAKEN_PRIEST_AOE_RADIUS * area : 0,
        0xfff0b8,
        critBonus,
        false,
        BALANCE.skillModel.startLifePriest,
        0,
        0,
        0,
        0,
        "holy",
        run.modifiers.bounceCount,
      );
      this.pf.burst("spark", 0xfff0b8, p.x + ux * 0.45, p.y + uy * 0.45, 3, {
        z: 0.55,
        angle: this.screenAngle(ux, uy),
        spread: 25,
      });
      if (
        run.spiritTapTimer > 0 &&
        run.modifiers.spiritTapBounceTargets > 0 &&
        run.modifiers.spiritTapBounceDamagePct > 0
      ) {
        const exclude = this.chainExclude;
        exclude.length = 0;
        exclude.push(target.activationId);
        const bounceCount = Math.floor(run.modifiers.spiritTapBounceTargets);
        const range = run.modifiers.spiritTapBounceRange;
        for (let i = 0; i < bounceCount; i++) {
          const next = findNearestUnvisitedTarget(
            target.x,
            target.y,
            range,
            this.enemies,
            exclude,
            (en) => en.activationId,
          );
          if (!next) break;
          exclude.push(next.activationId);
          const ang = Math.atan2(next.y - target.y, next.x - target.x);
          this.spawnBullet(
            target.x,
            target.y,
            ang,
            skill.projSpeed,
            dmgBase * run.modifiers.spiritTapBounceDamagePct,
            skill.projRadius,
            awakened ? AWAKEN_PRIEST_AOE_RADIUS * area : 0,
            0xfff0b8,
            critBonus,
            false,
            BALANCE.skillModel.startLifePriest,
            0,
            0,
            0,
            0,
            "holy",
            run.modifiers.bounceCount,
          );
        }
      }
    }
  }

  private spawnBullet(
    x: number,
    y: number,
    angle: number,
    speed: number,
    baseDamage: number,
    radius: number,
    aoeRadius: number,
    color: number,
    critBonus: number,
    gainFocus: boolean,
    life: number,
    slowPct = 0,
    slowDur = 0,
    dotDps = 0,
    dotDur = 0,
    visual: BulletVisual = "orb",
    bounces = 0,
    ignoreId = 0,
    splashDamageMul = 1,
    bounceDamageMul = BOUNCE_DAMAGE_MUL,
    pierce = 0,
    motif = "",
    spin = 0,
    impactStyle = "",
    dotSpreadRadius = 0,
    sourceTag?: string,
    forceCrit = false,
    boomerang = false,
    boomMaxTravel = 0,
    splitLeft = 0,
    splitRange = 0,
  ): boolean {
    // 满载时回收剩余寿命最短的旧弹体，保证新技能不会因池满而空放
    const acq = acquireRecyclableSlot(this.bullets, (b) => b.life);
    if (!acq) return false;
    const slot = acq.slot;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = Math.cos(angle) * speed;
    slot.vy = Math.sin(angle) * speed;
    slot.life = life;
    slot.radius = Math.max(0.14, radius);
    slot.baseDamage = baseDamage;
    slot.aoeRadius = aoeRadius;
    slot.color = color;
    slot.critBonus = critBonus;
    slot.forceCrit = forceCrit;
    slot.gainFocus = gainFocus;
    slot.trailTimer = 0;
    slot.slowPct = slowPct;
    slot.slowDur = slowDur;
    slot.dotDps = dotDps;
    slot.dotDur = dotDur;
    slot.dotSpreadRadius = dotSpreadRadius;
    slot.sourceTag = sourceTag ?? this.damageTag;
    slot.visual = visual;
    slot.bouncesLeft = Math.max(0, Math.floor(bounces));
    slot.splashDamageMul = splashDamageMul;
    slot.bounceDamageMul = bounceDamageMul;
    slot.lastHitId = ignoreId;
    slot.pierceLeft = Math.max(0, Math.floor(pierce));
    slot.hitCount = 0;
    slot.spin = spin;
    slot.boomerang = boomerang;
    slot.boomPhase = 0;
    slot.boomTravel = 0;
    slot.boomMaxTravel = Math.max(0, boomMaxTravel);
    slot.splitLeft = Math.max(0, Math.floor(splitLeft));
    slot.splitRange = Math.max(0, splitRange);
    slot.motif = motif;
    slot.impactStyle = impactStyle;
    let spr = slot.sprite;
    if (!spr) {
      spr = this.add.image(0, 0, "fx-bullet").setOrigin(0.5, 0.5);
      slot.sprite = spr;
    }
    const bs = bulletVisualSpec(
      visual,
      {
        isMage: this.run?.classDef.id === "mage",
        radius: slot.radius,
        color,
      },
      this.art.isV2,
    );
    // 箭矢 / 飞刀 / 月牙 / 冰枪 / 毒牙按屏幕方向旋转；战锤自转；法球保持水平
    let rotation = 0;
    if (
      visual === "arrow" ||
      visual === "knife" ||
      visual === "crescent" ||
      visual === "ice-lance" ||
      visual === "fang" ||
      visual === "sun-spear" ||
      visual === "swift-arrow" ||
      visual === "gale-lance"
    ) {
      const sv = worldDirToScreen(slot.vx, slot.vy);
      rotation = Math.atan2(sv.y, sv.x);
    }
    spr
      .setTexture(bs.key)
      .setBlendMode(
        bs.blendAdd ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL,
      )
      .setVisible(true)
      .setActive(true)
      .setTint(bs.tint)
      .setAlpha(0.95)
      .setRotation(rotation)
      .setScale(bs.scale);
    slot.baseScale = bs.scale;
    slot.pulseSeed = Math.abs(x * 1.7 + y * 2.3 + slot.radius * 10) % 6.283;
    const s = toScreen(x, y, 0.55);
    spr.setPosition(s.x, s.y).setDepth(depthOf(x, y) + 0.45);
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* 职业资源与终结技                                                     */
  /* ------------------------------------------------------------------ */

  private gainClassResource(amount: number): void {
    const run = this.run;
    if (!run) return;
    const def = run.classDef;
    if (def.resource.kind === "mana") {
      // 法力职业没有自动终结技：资源获得直接转为回蓝（如完美闪避）
      run.resource = Math.min(
        def.resource.max,
        run.resource + Math.max(0, amount),
      );
      return;
    }
    const res = gainResource(run.resource, def.resource.max, amount);
    run.resource = res.resource;
    // 仅战士怒气满值且狂怒旋风冷却完毕时自动释放
    if (def.resource.kind === "rage") this.maybeCastAutoFinisher();
  }

  private maybeCastAutoFinisher(): void {
    if (!this.run) return;
    if (canAutoCastFinisher(this.run)) this.castFinisher();
  }

  private castFinisher(): void {
    const run = this.run;
    if (!run) return;
    const def = run.classDef;
    const skill = def.startSkill;
    const area = run.modifiers.areaMul;
    const p = this.player;
    const col = colorNum(def.color);
    if (!triggerAutoFinisher(run)) return;
    this.audio.sfx.finisher();
    const prevTag = this.damageTag;
    this.damageTag = "finisher";
    if (this.art.isV2) {
      const ft = this.nearestEnemy(this.player.x, this.player.y, 14);
      this.triggerPlayerAttackAnim(
        ft ? ft.x : this.player.x + this.facing.x,
        ft ? ft.y : this.player.y + this.facing.y,
        0.42,
        ultimateAttackClipFor(def.id),
      );
    }

    try {
      switch (def.id) {
        case "warrior": {
          const radius = BALANCE.run.warriorFinisherRadius * area;
          const dmg =
            skillBaseDamage(run, skill, masteryStartCardId(run.classDef.id)) *
            BALANCE.run.warriorFinisherDamageMul;
          let roll: { amount: number; crit: boolean } | null = null;
          this.resolveEnemyTargets(
            (e) => Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius,
            (e) => {
              roll ??= this.rollPlayerDamage(dmg, ultCritBonus(run));
              this.damageEnemy(e, roll.amount, roll.crit, true);
            },
          );
          this.spawnRing(p.x, p.y, col, radius, 0.3, 0.85);
          this.fxSprites.spawnTwirl(p.x, p.y, radius, col);
          for (let i = 0; i < 8; i++) {
            const a = (Math.PI * 2 * i) / 8;
            this.fxSprites.spawnSlash(
              p.x + Math.cos(a) * radius * 0.55,
              p.y + Math.sin(a) * radius * 0.55,
              this.screenAngle(Math.cos(a), Math.sin(a)) + 70,
              col,
              radius * 0.75,
            );
          }
          this.skillFx.spawnSigil(p.x, p.y, radius, "slash", col, 0.45, {
            alpha: 0.85,
          });
          this.spawnBurst(p.x, p.y, col, 0.6, radius, 0.24, 0.7);
          this.pf.burst("spark", col, p.x, p.y, 16, { z: 0.35 });
          this.pf.burst("smoke", FX_COLOR.dust, p.x, p.y, 6, { z: 0.2 });
          this.pf.burst("shard", col, p.x, p.y, 4, { z: 0.3 });
          this.cameras.main.shake(70, 0.0045);
          break;
        }
        case "hunter": {
          // 多重射击：朝最近敌人扇形 5 箭
          const target = this.nearestEnemy(p.x, p.y, 11 * area);
          const baseAngle = target
            ? Math.atan2(target.y - p.y, target.x - p.x)
            : Math.atan2(this.facing.y, this.facing.x);
          for (let i = -2; i <= 2; i++) {
            const ang = baseAngle + i * 0.2;
            this.spawnBullet(
              p.x + Math.cos(ang) * 0.4,
              p.y + Math.sin(ang) * 0.4,
              ang,
              skill.projSpeed * 1.1,
              skillBaseDamage(run, skill, masteryStartCardId(run.classDef.id)) *
                0.9,
              skill.projRadius,
              0,
              0xf6e27a,
              ultCritBonus(run),
              false,
              1.5,
              0,
              0,
              0,
              0,
              "arrow",
            );
          }
          this.spawnBurst(
            p.x + Math.cos(baseAngle) * 0.8,
            p.y + Math.sin(baseAngle) * 0.8,
            col,
            0.5,
            2.0,
            0.18,
            0.6,
          );
          this.pf.burst("spark", FX_COLOR.fireHot, p.x, p.y, 12, {
            z: 0.45,
            angle: this.screenAngle(Math.cos(baseAngle), Math.sin(baseAngle)),
            spread: 50,
          });
          break;
        }
        case "rogue": {
          const target = this.nearestEnemy(p.x, p.y, 3.6 * area + 0.6);
          const base =
            skillBaseDamage(run, skill, masteryStartCardId(run.classDef.id)) *
            5.0;
          if (target) {
            const roll = this.rollPlayerDamage(base, 0, true);
            const tx = target.x;
            const ty = target.y;
            this.damageEnemy(target, roll.amount, true, true);
            this.spawnBurst(tx, ty, col, 0.45, 1.6, 0.2, 0.85);
            this.pf.burst("spark", col, tx, ty, 10, { z: 0.4 });
            this.pf.burst("shard", col, tx, ty, 5, { z: 0.35 });
          } else {
            const fx = p.x + this.facing.x * 1.4;
            const fy = p.y + this.facing.y * 1.4;
            let roll: { amount: number; crit: boolean } | null = null;
            this.resolveEnemyTargets(
              (e) => Math.hypot(e.x - fx, e.y - fy) < 1.5,
              (e) => {
                roll ??= this.rollPlayerDamage(base, 0, true);
                this.damageEnemy(e, roll.amount, true, true);
              },
            );
            this.spawnBurst(fx, fy, col, 0.4, 1.5, 0.2, 0.8);
            this.pf.burst("spark", col, fx, fy, 8, { z: 0.4 });
            this.pf.burst("shard", col, fx, fy, 4, { z: 0.35 });
          }
          const hx = target ? target.x : p.x + this.facing.x * 1.4;
          const hy = target ? target.y : p.y + this.facing.y * 1.4;
          this.skillFx.spawnSigil(hx, hy, 2.1, "shadow-cross", col, 0.55, {
            alpha: 0.95,
          });
          this.skillFx.spawnBeam(
            hx - 1.5,
            hy - 1.5,
            0.5,
            hx + 1.5,
            hy + 1.5,
            0.5,
            0.24,
            col,
            0.32,
            "slash",
          );
          this.skillFx.spawnBeam(
            hx - 1.5,
            hy + 1.5,
            0.5,
            hx + 1.5,
            hy - 1.5,
            0.5,
            0.24,
            col,
            0.32,
            "slash",
          );
          this.pf.burst("smoke", 0x3c1958, hx, hy, 8, { z: 0.25 });
          this.cameras.main.shake(60, 0.004);
          break;
        }
        case "priest": {
          heal(run, run.maxHp * PRIEST_FINISHER_HEAL_PCT);
          grantShield(run, PRIEST_FINISHER_SHIELD_PCT, 6);
          this.skillFx.spawnSigil(p.x, p.y, 2.6, "holy-seal", 0xffe9a8, 1.0, {
            alpha: 0.95,
          });
          this.skillFx.spawnSigil(p.x, p.y, 2.1, "shield", col, 1.6, {
            alpha: 0.8,
          });
          this.skillFx.spawnVerticalPillar(
            p.x,
            p.y,
            1.2,
            10,
            0xffe9a8,
            0.6,
            "holy",
          );
          this.spawnRing(p.x, p.y, col, 2.4, 0.3, 0.8);
          this.spawnBurst(p.x, p.y, 0xfff0b8, 0.35, 1.6, 0.26, 0.6);
          this.pf.burst("heal", FX_COLOR.holy, p.x, p.y, 14, { z: 0.3 });
          this.pf.burst("spark", col, p.x, p.y, 8, { z: 0.35 });
          break;
        }
        case "paladin": {
          this.spawnZone(
            p.x,
            p.y,
            2.6 * area,
            3.5,
            0.5,
            skillBaseDamage(run, skill, masteryStartCardId(run.classDef.id)) *
              0.62,
            col,
            0,
            0.7,
            skillSigilTextureKey("holy-seal"),
          );
          this.pf.burst("heal", col, p.x, p.y, 10, { z: 0.25 });
          this.pf.burst("spark", FX_COLOR.holy, p.x, p.y, 6, { z: 0.3 });
          this.cameras.main.shake(50, 0.003);
          break;
        }
        case "shaman": {
          if (run.modifiers.shamanFinisherHealPct > 0) {
            const healed = heal(
              run,
              run.maxHp * run.modifiers.shamanFinisherHealPct,
            );
            if (healed > 0.5) {
              this.pf.burst("heal", 0x8fe0c0, p.x, p.y, 8, { z: 0.35 });
              this.spawnFloatLabel(
                p.x,
                p.y - 0.5,
                `雷鸣新生 +${Math.round(healed)}`,
                "#8fe0c0",
              );
            }
          }
          const radius = BALANCE.run.shamanFinisherRadius * area;
          const maxTargets = BALANCE.run.shamanFinisherMaxTargets;
          const targets = this.enemies
            .filter(
              (e) =>
                e.active &&
                Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius,
            )
            .sort(
              (a, b) =>
                Math.hypot(a.x - p.x, a.y - p.y) -
                Math.hypot(b.x - p.x, b.y - p.y),
            )
            .slice(0, maxTargets);
          const dmg =
            skillBaseDamage(run, skill, masteryStartCardId(run.classDef.id)) *
            BALANCE.run.shamanFinisherDamageMul;
          const roll =
            targets.length > 0
              ? this.rollPlayerDamage(dmg, ultCritBonus(run))
              : null;
          for (const e of targets) {
            const activationId = e.activationId;
            const ex = e.x;
            const ey = e.y;
            if (roll) this.damageEnemy(e, roll.amount, roll.crit, true);
            if (isSameActiveTarget(e, activationId)) {
              this.applySlow(
                e,
                BALANCE.run.shamanFinisherSlowPct,
                BALANCE.run.shamanFinisherSlowDuration,
              );
            }
            this.skillFx.spawnVerticalPillar(
              ex,
              ey,
              0.7,
              8,
              col,
              0.35,
              "arcane",
            );
            this.spawnBurst(ex, ey, col, 0.3, 1.1, 0.18, 0.7);
            this.pf.burst("spark", col, ex, ey, 8, { z: 0.5 });
          }
          this.spawnRing(p.x, p.y, col, radius, 0.3, 0.75);
          this.skillFx.spawnSigil(p.x, p.y, 2.2, "rune", col, 0.6, {
            alpha: 0.85,
          });
          break;
        }
        case "mage":
          break;
      }
    } finally {
      this.damageTag = prevTag;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 刷怪与敌人                                                           */
  /* ------------------------------------------------------------------ */

  private findSpawnPoint(
    radius: number,
    minR = 11,
    maxR = 14.5,
    minPlayerDist = 5.5,
  ): { x: number; y: number } | null {
    const run = this.run;
    if (!run) return null;
    const p = this.player;
    // 第一轮 24 次：优先流场可达且绕路不太远的点（距离刻度 4/格）
    for (let attempt = 0; attempt < 24; attempt++) {
      const ang = run.rng.range(0, Math.PI * 2);
      const rad = minR + run.rng.range(0, Math.max(0, maxR - minR));
      const x = p.x + Math.cos(ang) * rad;
      const y = p.y + Math.sin(ang) * rad;
      if (!inPlayableBounds(this.map, x, y, 1.5)) continue;
      if (isBlockedAt(this.map, x, y, radius)) continue;
      const dist = Math.hypot(x - p.x, y - p.y);
      if (dist < minPlayerDist) continue;
      const pathCost = this.flow.distanceAt(Math.floor(x), Math.floor(y));
      if (pathCost > rad * 2.6 * 4 + 24) continue;
      return { x, y };
    }
    // 第二轮 16 次降级：密林等复杂地形中只要求非阻挡与安全距离，避免漏刷
    for (let attempt = 0; attempt < 16; attempt++) {
      const ang = run.rng.range(0, Math.PI * 2);
      const rad = minR + run.rng.range(0, Math.max(0, maxR + 3.5 - minR));
      const x = p.x + Math.cos(ang) * rad;
      const y = p.y + Math.sin(ang) * rad;
      if (!inPlayableBounds(this.map, x, y, 1.5)) continue;
      if (isBlockedAt(this.map, x, y, radius)) continue;
      if (Math.hypot(x - p.x, y - p.y) < minPlayerDist) continue;
      return { x, y };
    }
    return null;
  }

  private spawnEnemy(): void {
    const run = this.run;
    if (!run) return;
    const kind: EnemyKindId = pickEnemyKind(
      run.time,
      run.rng,
      this.pickEnemyOpts(),
    );
    const def = getEnemy(kind);
    const pt = this.findSpawnPoint(def.radius);
    if (!pt) return;
    const x = pt.x;
    const y = pt.y;

    const mark = this.spawnMarks.find((m) => !m.active);
    if (!mark) {
      // 标记池满时直接落怪，避免漏刷
      this.placeEnemy(x, y, kind);
      return;
    }
    mark.active = true;
    mark.x = x;
    mark.y = y;
    mark.kind = kind;
    mark.t = 0;
    mark.dur = SPAWN_MARK_TIME;
    let spr = mark.sprite;
    if (!spr) {
      spr = this.add
        .image(0, 0, "fx-ring")
        .setOrigin(0.5, 0.5)
        .setDepth(-360)
        .setBlendMode(Phaser.BlendModes.ADD);
      mark.sprite = spr;
    }
    const s = toScreen(x, y, 0.02);
    const rs = ringScale(def.radius * 2.4);
    spr
      .setPosition(s.x, s.y)
      .setVisible(true)
      .setActive(true)
      .setTint(0xc8323c)
      .setAlpha(0.85)
      .setScale(rs.x * 1.3, rs.y * 1.3);
    this.pf.burst("smoke", 0x7a3a44, x, y, 3, { z: 0.12 });
  }

  private updateSpawnMarks(dt: number): void {
    for (const m of this.spawnMarks) {
      if (!m.active) continue;
      m.t += dt;
      const p = Math.min(1, m.t / m.dur);
      if (m.sprite) {
        const rs = ringScale(getEnemy(m.kind).radius * 2.4);
        const shrink = 1.3 - 0.55 * p;
        m.sprite
          .setScale(rs.x * shrink, rs.y * shrink)
          .setAlpha(0.3 + 0.6 * (1 - p));
      }
      if (m.t >= m.dur) {
        m.active = false;
        if (m.sprite) m.sprite.setVisible(false).setActive(false);
        this.placeEnemy(m.x, m.y, m.kind);
      }
    }
  }

  private placeEnemy(
    x: number,
    y: number,
    kind: EnemyKindId,
    opts?: PlaceEnemyOverrides,
  ): boolean {
    const run = this.run;
    if (!run) return false;
    const slot = this.enemies.find((e) => !e.active);
    if (!slot) return false;
    const bossDefKind = opts?.bossKind ?? null;
    if (bossDefKind && opts?.bossSpec) {
      const bDef = getBossDef(bossDefKind);
      this.activateEnemy(slot, getEnemy(bDef.modelKind), x, y, {
        maxHp: opts.bossSpec.maxHp,
        damage: opts.bossSpec.damage,
        speed: opts.bossSpec.speed,
        radius: opts.bossSpec.radius,
        xp: opts.bossSpec.xp,
        elite: false,
        affix: null,
        scale: opts.bossSpec.scale,
        bossKind: bossDefKind,
      });
      return true;
    }
    const tuning = spawnTuning(run.time);
    const def = getEnemy(kind);
    let elite: EliteRoll | null = null;
    if (opts?.forceAffix) elite = makeEliteRoll(opts.forceAffix);
    else if (!opts?.forceNoElite) elite = rollElite(run.time, run.rng, kind);

    const mini = opts?.miniBoss ?? false;
    const treasure = opts?.treasure ?? false;
    const hpScale = mini
      ? MINI_BOSS_HP_MUL
      : (elite?.hpMul ?? 1) * (treasure ? TREASURE_HP_MUL : 1);
    const dmgScale = mini
      ? MINI_BOSS_DAMAGE_MUL
      : treasure
        ? 0
        : (elite?.damageMul ?? 1);
    const speedScale = mini
      ? 1.1
      : treasure
        ? TREASURE_IMP_SPEED_MUL
        : (elite?.speedMul ?? 1);
    const radiusScale = mini ? MINI_BOSS_RADIUS_MUL : (elite?.radiusMul ?? 1);
    const scale = mini
      ? MINI_BOSS_SCALE
      : treasure
        ? 1.08
        : (elite?.scaleMul ?? 1);
    this.activateEnemy(slot, def, x, y, {
      maxHp: def.hp * tuning.hpMul * hpScale,
      damage: def.damage * tuning.dmgMul * dmgScale,
      speed: def.speed * (1 + Math.min(0.3, run.time * 0.0004)) * speedScale,
      radius: def.radius * radiusScale,
      xp: mini
        ? MINI_BOSS_XP
        : treasure
          ? TREASURE_IMP_XP
          : Math.max(1, Math.round(def.xp * (elite?.xpMul ?? 1))),
      elite: mini || elite !== null,
      affix: elite?.affix ?? null,
      scale,
      treasure,
      miniBoss: mini,
      lifeTime: opts?.lifeTime,
      landmarkId: opts?.landmarkId,
    });
    if (elite && !mini) {
      const affixDef = getEliteAffix(elite.affix);
      const col = colorNum(affixDef.color);
      this.audio.sfx.elite();
      this.spawnRing(x, y, col, def.radius * 2.6, 0.35, 0.7);
      this.pf.burst("shard", col, x, y, 6, { z: 0.3 });
      this.spawnFloatLabel(x, y, `精英·${affixDef.name}`, affixDef.color);
    }
    return true;
  }

  private activateEnemy(
    slot: EnemyEntity,
    def: EnemyDef,
    x: number,
    y: number,
    opts: EnemyActivateOpts,
  ): void {
    slot.active = true;
    slot.activationId = ++this.enemyActivationSeq;
    slot.def = def;
    slot.x = x;
    slot.y = y;
    slot.radius = opts.radius;
    slot.maxHp = Math.max(1, opts.maxHp);
    slot.hp = slot.maxHp;
    slot.damage = opts.damage;
    slot.speed = opts.speed;
    slot.xp = opts.xp;
    slot.contactCd = 0;
    slot.hitFlash = 0;
    slot.slowTimer = 0;
    slot.slowMul = 1;
    slot.dotTimer = 0;
    slot.dotDps = 0;
    resetDotSourceSlots(slot.dotSlots);
    slot.dotSummary.dps = 0;
    slot.dotSummary.timeLeft = 0;
    slot.dotSummary.spreadRadius = 0;
    slot.dotFxTimer = 0;
    slot.dotSpreadRadius = 0;
    slot.dotSpreadDur = 0;
    slot.dotSpreadDepth = 0;
    slot.freezeTimer = 0;
    slot.vulnTimer = 0;
    slot.vulnAmp = 0;
    slot.vulnSpreadDur = 0;
    slot.moveBleedTimer = 0;
    slot.moveBleedPerUnit = 0;
    slot.moveBleedFxTimer = 0;
    slot.elite = opts.elite;
    slot.affix = opts.affix;
    slot.animTimer = 0;
    slot.animFrame = 0;
    slot.facing.back = false;
    slot.facing.flip = false;
    slot.phase = "chase";
    slot.aiTimer = 0;
    slot.aiCd = 0.8;
    slot.aiDirX = 0;
    slot.aiDirY = 0;
    slot.shotCd = 1.0 + (slot.activationId % 6) * 0.22;
    slot.lifeTimer = opts.lifeTime ?? 0;
    slot.treasure = opts.treasure ?? false;
    slot.miniBoss = opts.miniBoss ?? false;
    slot.bossKind = opts.bossKind;
    slot.bossBrain = opts.bossKind ? createBossBrain(opts.bossKind) : null;
    slot.landmarkId = opts.landmarkId ?? "";
    slot.healLock = 0;
    slot.summoned = false;
    slot.summonerId = 0;
    const initDx = this.player.x - x;
    const initDy = this.player.y - y;
    const initDl = Math.hypot(initDx, initDy) || 1;
    slot.aiDirX = initDx / initDl;
    slot.aiDirY = initDy / initDl;
    const eKey = enemySpriteKey(def.id, opts.bossKind);
    const eScale = opts.scale * unitDisplayScale(this.art, eKey);
    slot.baseScale = eScale;
    let spr = slot.sprite;
    if (!spr) {
      spr = this.add.image(0, 0, eKey).setOrigin(0.5, this.art.unitOriginY);
      slot.sprite = spr;
    }
    spr
      .setTexture(unitTextureKey(eKey, false, this.art))
      .setFrame(0)
      .setFlipX(slot.facing.flip)
      .setVisible(true)
      .setActive(true)
      .setAlpha(1)
      .setOrigin(0.5, this.art.unitOriginY)
      .setScale(eScale)
      .setRotation(0);
    this.restoreEnemyTint(slot);
    this.syncEnemySprite(slot);
  }

  /** 精英「分裂」：死亡时在原地生成 2 只更小的同类 */
  private spawnSplitChildren(
    x: number,
    y: number,
    def: EnemyDef,
    maxHp: number,
    damage: number,
    radius: number,
    speed: number,
    landmarkId = "",
  ): void {
    for (let i = 0; i < SPLIT_CHILD_COUNT; i++) {
      const slot = this.enemies.find((e) => !e.active);
      if (!slot) return;
      const ang = Math.PI * (0.35 + i * 0.9) + (x + y);
      const childRadius = radius * 0.72;
      let cx = clampMapX(this.map, x + Math.cos(ang) * 0.65, 1.2);
      let cy = clampMapY(this.map, y + Math.sin(ang) * 0.65, 1.2);
      if (isBlockedAt(this.map, cx, cy, childRadius)) {
        cx = x;
        cy = y;
      }
      this.activateEnemy(slot, def, cx, cy, {
        maxHp: Math.max(1, maxHp * SPLIT_CHILD_HP_PCT),
        damage: damage * 0.55,
        speed: speed * 1.12,
        radius: childRadius,
        xp: Math.max(1, Math.round(def.xp * 0.4)),
        elite: false,
        affix: null,
        scale: SPLIT_CHILD_SCALE,
        landmarkId,
      });
    }
  }

  /** 精英「爆裂」：死亡后在原地留下延迟爆炸 */
  private queueBlast(
    x: number,
    y: number,
    damage: number,
    radius = VOLATILE_RADIUS,
    fuse = VOLATILE_FUSE_TIME,
    color = 0xff5a36,
    applyVolatileMul = true,
    sourceId = 0,
  ): void {
    const slot = this.blasts.find((b) => !b.active);
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.timer = fuse;
    slot.fuse = fuse;
    slot.radius = radius;
    slot.color = color;
    slot.damage = applyVolatileMul ? damage * VOLATILE_DAMAGE_MUL : damage;
    slot.sourceId = sourceId;
    let spr = slot.sprite;
    if (!spr) {
      spr = this.add
        .image(0, 0, "fx-ring")
        .setOrigin(0.5, 0.5)
        .setDepth(-390)
        .setBlendMode(Phaser.BlendModes.ADD);
      slot.sprite = spr;
    }
    const s = toScreen(x, y, 0.03);
    const rs = ringScale(radius);
    spr
      .setPosition(s.x, s.y)
      .setVisible(true)
      .setActive(true)
      .setTint(color)
      .setAlpha(0.4)
      .setScale(rs.x, rs.y);
    this.pf.burst("ember", 0xff8a4a, x, y, 6, { z: 0.25 });
  }

  private updateBlasts(dt: number): void {
    for (const b of this.blasts) {
      if (!b.active) continue;
      b.timer -= dt;
      const fuseTotal = Math.max(0.05, b.fuse ?? VOLATILE_FUSE_TIME);
      if (b.sprite) {
        const p = clamp(1 - b.timer / fuseTotal, 0, 1);
        b.sprite.setAlpha(0.35 + 0.55 * p);
        b.sprite.setScale(
          ringScale(b.radius).x * (1.25 - 0.25 * p),
          ringScale(b.radius).y * (1.25 - 0.25 * p),
        );
      }
      if (b.timer > 0) continue;
      b.active = false;
      if (b.sprite) b.sprite.setVisible(false).setActive(false);
      this.audio.sfx.blast();
      const blastCol = b.color ?? 0xff5a36;
      this.spawnRing(b.x, b.y, blastCol, b.radius, 0.28, 0.85);
      this.spawnBurst(b.x, b.y, blastCol, 0.35, b.radius, 0.28, 0.85);
      this.pf.burst("ember", 0xff8a4a, b.x, b.y, 14, { z: 0.35 });
      this.pf.burst("spark", FX_COLOR.fireHot, b.x, b.y, 10, { z: 0.35 });
      this.cameras.main.shake(70, 0.005);
      const p = this.player;
      if (Math.hypot(p.x - b.x, p.y - b.y) <= b.radius + p.radius) {
        const attacker = this.enemyByActivation(b.sourceId);
        this.handlePlayerHit(b.damage, true, false, attacker);
        if (this.mode !== "playing") return;
      }
    }
  }

  /** 恢复敌人常驻着色（减速蓝 / 精英词缀色 / 无） */
  /** 脚下状态法阵环（v2 保留立牌材质原色，状态用地面环表达；单 Graphics 重绘不建对象） */
  private updateStatusRings(): void {
    const rings = this.statusRings;
    if (!rings) return;
    rings.clear();
    const run = this.run;
    if (!this.art.isV2 || !run || this.mode !== "playing") return;

    for (const e of this.enemies) {
      if (!e.active) continue;
      const kind = enemyStatusRingKind(
        e.slowTimer,
        e.phase === "windup",
        e.treasure,
        e.affix !== null,
        e.freezeTimer > 0,
      );
      if (!kind) continue;
      let color: number;
      if (kind === "affix" && e.affix) {
        const cached = this.statusColorCache.get(e.affix);
        if (cached !== undefined) {
          color = cached;
        } else {
          color = colorNum(getEliteAffix(e.affix).color);
          this.statusColorCache.set(e.affix, color);
        }
      } else {
        color = STATUS_RING_COLORS[kind === "affix" ? "treasure" : kind];
      }
      const pulse = statusRingPulse(run.time, kind);
      const sx = this.groundOriginX + (e.x - e.y) * ISO_K;
      const sy = this.groundOriginY + (e.x + e.y) * 0.5 * ISO_K - 0.02 * ISO_K;
      const rw = e.radius * ISO_K * 4.6;
      const rh = rw * 0.5;
      if (kind === "windup" || kind === "freeze") {
        rings.fillStyle(color, (kind === "freeze" ? 0.2 : 0.14) * pulse);
        rings.fillEllipse(sx, sy, rw * 0.92, rh * 0.92);
      }
      rings.lineStyle(2, color, 0.62 * pulse);
      rings.strokeEllipse(sx, sy, rw, rh);
      if (kind === "freeze") {
        // 冻结：外圈 8 枚冰晶短刺 + 内圈冷白环，明确区别于普通减速
        rings.lineStyle(2, 0xffffff, 0.6 * pulse);
        rings.strokeEllipse(sx, sy, rw * 0.78, rh * 0.78);
        for (let i = 0; i < 8; i++) {
          const ang = (Math.PI * 2 * i) / 8 + run.time * 0.25;
          const px = sx + Math.cos(ang) * rw * 0.5;
          const py = sy + Math.sin(ang) * rh * 0.5;
          rings.fillStyle(0xd8f6ff, 0.85 * pulse);
          rings.fillTriangle(px, py - 5, px - 3.5, py + 2, px + 3.5, py + 2);
        }
      }
    }
  }

  private restoreEnemyTint(e: EnemyEntity): void {
    const spr = e.sprite;
    if (!spr) return;
    if (this.art.isV2) {
      // v2 保留预渲染立牌材质颜色；减速/词缀/蓄力状态改由脚下法阵环表达，受击白闪另行处理
      spr.clearTint();
      return;
    }
    if (e.slowTimer > 0) {
      spr.setTint(0x8fd6ff);
    } else if (e.def.role === "charger" && e.phase === "windup") {
      spr.setTint(0xff7a45);
    } else if (e.treasure) {
      spr.setTint(0xffd75e);
    } else if (e.affix) {
      spr.setTint(colorNum(getEliteAffix(e.affix).color));
    } else {
      spr.clearTint();
    }
  }

  private despawnEnemy(e: EnemyEntity): void {
    e.active = false;
    if (e.sprite) e.sprite.setVisible(false).setActive(false).clearTint();
  }

  private syncEnemySprite(e: EnemyEntity): void {
    const spr = e.sprite;
    if (!spr) return;
    const s = toScreen(e.x, e.y);
    spr.setPosition(s.x, s.y).setDepth(depthOf(e.x, e.y));
  }

  private updateEnemies(dt: number): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    const stealthed = run.stealthTimer > 0;
    const decoyActive = run.decoyTimer > 0;
    for (const e of this.enemies) {
      if (!e.active) continue;
      if (
        run.stealthTimer > 0 &&
        !e.treasure &&
        Math.hypot(p.x - e.x, p.y - e.y) <= e.radius + p.radius + 0.05
      ) {
        // 隐身期间走到怪物身上会暴露行踪
        run.stealthTimer = 0;
        this.pf.burst("smoke", 0x9d8cff, p.x, p.y, 6, { z: 0.35 });
        this.spawnFloatLabel(p.x, p.y - 0.35, "现形!", "#c4b5fd");
      }
      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        if (e.hitFlash <= 0) this.restoreEnemyTint(e);
      }
      if (e.contactCd > 0) e.contactCd -= dt;
      if (e.freezeTimer > 0) {
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      }
      const frozen = e.freezeTimer > 0;
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) {
          e.slowMul = 1;
          if (e.hitFlash <= 0) this.restoreEnemyTint(e);
        }
      }
      if (e.moveBleedTimer > 0) {
        e.moveBleedTimer -= dt;
        if (e.moveBleedTimer <= 0) {
          e.moveBleedTimer = 0;
          e.moveBleedPerUnit = 0;
        }
      }
      if (e.vulnTimer > 0) {
        e.vulnTimer -= dt;
        if (e.vulnTimer <= 0) {
          e.vulnTimer = 0;
          e.vulnAmp = 0;
          e.vulnSpreadDur = 0;
        }
      }
      if (e.dotTimer > 0) {
        e.dotFxTimer -= dt;
        if (e.dotFxTimer <= 0) {
          e.dotFxTimer = 0.16 + run.fxRng.next() * 0.12;
          const dotCol = e.vulnTimer > 0 ? 0xc026d3 : FX_COLOR.fire;
          this.pf.burst(
            e.vulnTimer > 0 ? "smoke" : "ember",
            dotCol,
            e.x,
            e.y,
            1,
            { z: 0.55 },
          );
        }
        resolveDotDamageStep(
          e.dotSlots,
          e.hp,
          dt,
          e.vulnTimer > 0 ? 1 + e.vulnAmp : 1,
          DOT_STEP_SCRATCH,
        );
        tickDotSources(e.dotSlots, dt);
        summarizeDotSources(e.dotSlots, e.dotSummary);
        e.dotDps = e.dotSummary.dps;
        e.dotTimer = e.dotSummary.timeLeft;
        const dotDealt = Math.max(0, e.hp - DOT_STEP_SCRATCH.hpAfter);
        e.hp = DOT_STEP_SCRATCH.hpAfter;
        if (dotDealt > 0) {
          recordDamage(run.damageStats, "dot", dotDealt, run.time);
        }
        if (DOT_STEP_SCRATCH.lifesteal > 0) {
          heal(run, DOT_STEP_SCRATCH.lifesteal);
        }
        if (e.hp <= 0) {
          this.killEnemy(e);
          continue;
        }
      }

      // 暗影步残影吸引敌人：2 秒内敌人朝残影移动、萨满朝残影开火
      const tgtX = decoyActive ? run.decoyX : p.x;
      const tgtY = decoyActive ? run.decoyY : p.y;
      const dx = tgtX - e.x;
      const dy = tgtY - e.y;
      const d = Math.hypot(dx, dy);
      if (decoyActive) {
        const dl = d || 1;
        this.tmpDir.x = dx / dl;
        this.tmpDir.y = dy / dl;
      } else {
        this.flow.directionAt(e.x, e.y, this.tmpDir);
      }
      const eff = this.effectiveTerrainAt(
        e.x,
        e.y,
        e.miniBoss || Boolean(e.bossKind),
        true,
      );
      const baseSpeed = e.speed * e.slowMul * eff.speedMul;
      let mx = this.tmpDir.x;
      let my = this.tmpDir.y;
      let speed = baseSpeed;
      if (e.healLock > 0) e.healLock = Math.max(0, e.healLock - dt);
      const canContact = !e.treasure && !stealthed && !frozen;
      let contactEnabled = canContact;

      if (e.bossKind && e.bossBrain) {
        const brain = e.bossBrain;
        if (!frozen && !stealthed) {
          this.bossStepCtx.x = e.x;
          this.bossStepCtx.y = e.y;
          this.bossStepCtx.targetX = tgtX;
          this.bossStepCtx.targetY = tgtY;
          this.bossStepCtx.damage = e.damage;
          const n = stepBossBrain(
            brain,
            dt,
            this.bossStepCtx,
            this.bossActionBuf,
          );
          for (let i = 0; i < n; i++) {
            const act = this.bossActionBuf[i];
            if (act) this.executeBossAction(act, e.activationId);
          }
        }
        if (brain.state === "charge") {
          mx = brain.dirX;
          my = brain.dirY;
        }
        speed = baseSpeed * bossMoveSpeedMul(brain);
      } else if (e.treasure) {
        e.lifeTimer -= dt;
        if (e.lifeTimer <= 0) {
          this.despawnEnemy(e);
          this.pf.burst("smoke", 0xffd75e, e.x, e.y, 5, { z: 0.2 });
          this.spawnFloatLabel(e.x, e.y, "斥候逃走了", "#d8c48a");
          continue;
        }
        const f = fleeDirection(p.x - e.x, p.y - e.y);
        mx = f.x;
        my = f.y;
      } else if (e.def.role === "spitter") {
        e.shotCd = Math.max(0, e.shotCd - dt);
        const canSeeTarget =
          !stealthed &&
          hasProjectileLineOfSight(this.map, e.x, e.y, tgtX, tgtY);
        const dir = spitterMoveDirection(dx, dy, this.tmpDir.x, this.tmpDir.y);
        mx = dir.x;
        my = dir.y;
        if (!canSeeTarget && !frozen) {
          mx = this.tmpDir.x;
          my = this.tmpDir.y;
        } else if (dir.x === 0 && dir.y === 0) {
          speed = 0;
        }
        if (e.phase === "windup") {
          // 0.38s 聚气前摇：锁定瞄准方向、原地蓄力，法术预警与姿态同步给出反应窗口
          mx = 0;
          my = 0;
          speed = 0;
          if (stealthed || frozen) {
            e.phase = "chase";
            e.aiTimer = 0;
          } else {
            e.aiTimer -= dt;
            if (e.aiTimer <= 0) {
              const ux = e.aiDirX;
              const uy = e.aiDirY;
              this.spawnEnemyShot(
                e.x + ux * 0.4,
                e.y + uy * 0.4,
                ux * SPITTER_SHOT_SPEED,
                uy * SPITTER_SHOT_SPEED,
                e.damage,
                0xb47ce8,
                { sourceId: e.activationId, kind: "shadow" },
              );
              this.pf.burst(
                "smoke",
                0x7c3aed,
                e.x + ux * 0.4,
                e.y + uy * 0.4,
                5,
                {
                  z: 0.45,
                },
              );
              this.audio.sfx.skill("shadow");
              e.phase = "chase";
              e.aiTimer = 0;
              e.shotCd = SPITTER_SHOT_INTERVAL;
            }
          }
        } else if (canSeeTarget && !frozen && spitterShouldFire(d, e.shotCd)) {
          const dl = d || 1;
          e.aiDirX = dx / dl;
          e.aiDirY = dy / dl;
          e.phase = "windup";
          e.aiTimer = 0.38;
          e.shotCd = SPITTER_SHOT_INTERVAL;
        }
      } else if (e.def.role === "charger") {
        if (e.phase === "windup") {
          mx = 0;
          my = 0;
          speed = 0;
        } else if (e.phase === "charge") {
          mx = e.aiDirX;
          my = e.aiDirY;
          speed = baseSpeed * CHARGER_CHARGE_SPEED_MUL;
        } else if (e.phase === "recover") {
          speed = baseSpeed * 0.35;
        }
      } else if (e.def.role === "bulwark" && e.def.ability) {
        const ab = e.def.ability;
        if (e.phase !== "windup") {
          const dl = d || 1;
          e.aiDirX = dx / dl;
          e.aiDirY = dy / dl;
        }
        const canBash = !stealthed && !frozen && d <= (ab.triggerRange ?? 2.2);
        const next = this.stepTimedAi(
          e,
          dt,
          e.aiCd,
          ab.cooldown ?? 5.5,
          ab.windup ?? 0.65,
          ab.recover ?? 0.3,
          canBash,
        );
        e.phase = next.phase;
        e.aiTimer = next.timer;
        e.aiCd = next.cooldown;
        if (next.phase === "windup" || next.phase === "recover") {
          mx = 0;
          my = 0;
          speed = 0;
        }
        if (next.fire && !stealthed && !frozen) {
          const plx = p.x - e.x;
          const ply = p.y - e.y;
          const pDist = Math.hypot(plx, ply);
          const frontMul = shieldFrontDamageMul(
            e.aiDirX,
            e.aiDirY,
            plx,
            ply,
            ab.angleDeg ?? 55,
            ab.frontReduction ?? 0.5,
          );
          this.spawnRing(
            e.x + e.aiDirX * 0.8,
            e.y + e.aiDirY * 0.8,
            0x8fb8ff,
            1.4,
            0.22,
            0.7,
          );
          this.audio.sfx.skill("shield");
          if (
            pDist <= (ab.triggerRange ?? 2.2) + p.radius &&
            frontMul < 1 &&
            !stealthed
          ) {
            const attackerActivation = e.activationId;
            this.handlePlayerHit(e.damage * (ab.damageMul ?? 1), true, true, e);
            if (this.mode !== "playing") return;
            if (!isSameActiveTarget(e, attackerActivation)) continue;
            if (pDist > 1e-3) {
              const kb = ab.knockback ?? 0.6;
              moveWithCollision(
                this.map,
                p,
                (plx / pDist) * kb,
                (ply / pDist) * kb,
              );
            }
          }
        }
      } else if (e.def.role === "bomber" && e.def.ability) {
        const ab = e.def.ability;
        const canDetonate = !stealthed && !frozen;
        const next = canDetonate
          ? stepBomberAi(
              { phase: e.phase, timer: e.aiTimer },
              dt,
              d,
              ab.triggerRange ?? 1.7,
              ab.windup ?? 0.95,
              this.bomberAiOut,
            )
          : this.bomberAiOut;
        if (canDetonate) {
          e.phase = next.phase;
          e.aiTimer = next.timer;
        }
        if (e.phase === "windup") {
          mx = 0;
          my = 0;
          speed = 0;
          contactEnabled = false;
          if (e.sprite && e.phase === "windup") {
            e.sprite.setAlpha(0.75 + 0.25 * Math.abs(Math.sin(run.time * 24)));
          }
          if (canDetonate && next.detonate) {
            this.detonateBomber(e);
            if (this.mode !== "playing") return;
            continue;
          }
        }
      } else if (e.def.role === "weaver" && e.def.ability) {
        const ab = e.def.ability;
        const dir = spitterMoveDirection(
          dx,
          dy,
          this.tmpDir.x,
          this.tmpDir.y,
          ab.minKeepDist,
          ab.maxKeepDist,
        );
        const canSeeTarget =
          !stealthed &&
          hasProjectileLineOfSight(this.map, e.x, e.y, tgtX, tgtY);
        mx = canSeeTarget ? dir.x : this.tmpDir.x;
        my = canSeeTarget ? dir.y : this.tmpDir.y;
        if (canSeeTarget && dir.x === 0 && dir.y === 0) speed = 0;
        if (!stealthed && !frozen) {
          e.shotCd = Math.max(0, e.shotCd - dt);
          if (canSeeTarget && e.shotCd <= 0 && d <= (ab.attackRange ?? 8)) {
            e.shotCd = ab.cooldown ?? 4.5;
            resolveCastPoint(
              e.x,
              e.y,
              tgtX,
              tgtY,
              ab.attackRange ?? 8,
              this.isCastPointBlocked,
              this.castPointScratch,
            );
            this.spawnEnemyHazard(
              "net",
              this.castPointScratch.x,
              this.castPointScratch.y,
              ab.effectRadius ?? 1.7,
              ab.windup ?? 0.55,
              ab.duration ?? 5,
              {
                slowPct: ab.slowPct ?? 0.3,
                slowDuration: ab.slowDuration ?? 0.3,
                sourceId: e.activationId,
              },
            );
            this.audio.sfx.skill("arrow");
          }
        }
      } else if (e.def.role === "frostcaster" && e.def.ability) {
        const ab = e.def.ability;
        const dir = spitterMoveDirection(
          dx,
          dy,
          this.tmpDir.x,
          this.tmpDir.y,
          ab.minKeepDist,
          ab.maxKeepDist,
        );
        const canSeeTarget =
          !stealthed &&
          hasProjectileLineOfSight(this.map, e.x, e.y, tgtX, tgtY);
        mx = canSeeTarget ? dir.x : this.tmpDir.x;
        my = canSeeTarget ? dir.y : this.tmpDir.y;
        if (canSeeTarget && dir.x === 0 && dir.y === 0) speed = 0;
        if (e.phase === "windup") {
          mx = 0;
          my = 0;
          speed = 0;
          if (stealthed || frozen) {
            e.phase = "chase";
            e.aiTimer = 0;
          } else {
            e.aiTimer -= dt;
            if (e.aiTimer <= 0) {
              const ux = e.aiDirX;
              const uy = e.aiDirY;
              const spd = ab.projSpeed ?? 4.2;
              this.spawnEnemyShot(
                e.x + ux * 0.4,
                e.y + uy * 0.4,
                ux * spd,
                uy * spd,
                e.damage * (ab.damageMul ?? 0.9),
                0x7dd3fc,
                {
                  kind: "frost-mother",
                  life: ab.projLife ?? 1.9,
                  radius: 0.28,
                  burstDamage: e.damage * (ab.childDamageMul ?? 0.5),
                  slowPct: ab.slowPct ?? 0.15,
                  slowDuration: ab.slowDuration ?? 1.5,
                  sourceId: e.activationId,
                },
              );
              this.pf.burst(
                "ice",
                0x9fe4ff,
                e.x + ux * 0.4,
                e.y + uy * 0.4,
                5,
                {
                  z: 0.45,
                },
              );
              this.audio.sfx.skill("ice");
              e.phase = "chase";
              e.aiTimer = 0;
              e.shotCd = ab.cooldown ?? 3.4;
            }
          }
        } else if (!stealthed && !frozen) {
          e.shotCd = Math.max(0, e.shotCd - dt);
          if (canSeeTarget && e.shotCd <= 0 && d <= (ab.attackRange ?? 8)) {
            const dl = d || 1;
            e.aiDirX = dx / dl;
            e.aiDirY = dy / dl;
            e.phase = "windup";
            e.aiTimer = 0.5;
            e.shotCd = ab.cooldown ?? 3.4;
          }
        }
      } else if (e.def.role === "medic" && e.def.ability) {
        const ab = e.def.ability;
        const dir = spitterMoveDirection(
          dx,
          dy,
          this.tmpDir.x,
          this.tmpDir.y,
          ab.minKeepDist,
          ab.maxKeepDist,
        );
        mx = dir.x;
        my = dir.y;
        if (dir.x === 0 && dir.y === 0) speed = 0;
        const cdReady = e.phase === "chase" && e.aiCd - dt <= 0;
        const hasHealTarget =
          cdReady && !stealthed && !frozen && this.collectMedicTargets(e) > 0;
        const next = this.stepTimedAi(
          e,
          dt,
          e.aiCd,
          ab.cooldown ?? 4.8,
          ab.windup ?? 0.9,
          0.25,
          hasHealTarget,
        );
        e.phase = next.phase;
        e.aiTimer = next.timer;
        e.aiCd = next.cooldown;
        if (next.phase === "windup") {
          mx = 0;
          my = 0;
          speed = 0;
        }
        if (next.fire && !stealthed && !frozen) {
          const n = this.collectMedicTargets(e);
          for (let i = 0; i < n; i++) {
            const slot = this.medicTargetsScratch[i];
            const target = slot?.entity;
            if (!target || !target.active || target.bossKind) continue;
            const healPct =
              target.elite && !target.miniBoss
                ? (ab.healPct ?? 0.06) * (ab.eliteHealMul ?? 0.5)
                : (ab.healPct ?? 0.06);
            target.hp = Math.min(
              target.maxHp,
              target.hp + target.maxHp * healPct,
            );
            target.healLock = ab.targetLockDuration ?? 1.5;
            this.spawnRing(
              target.x,
              target.y,
              0xe85d75,
              target.radius * 2.4,
              0.35,
              0.7,
            );
            this.pf.burst("heal", 0xe85d75, target.x, target.y, 4, { z: 0.45 });
          }
          this.audio.sfx.skill("holy");
        }
      } else if (e.def.role === "necro" && e.def.ability) {
        const ab = e.def.ability;
        const dir = spitterMoveDirection(
          dx,
          dy,
          this.tmpDir.x,
          this.tmpDir.y,
          ab.minKeepDist,
          ab.maxKeepDist,
        );
        mx = dir.x;
        my = dir.y;
        if (dir.x === 0 && dir.y === 0) speed = 0;
        const cdReady = e.phase === "chase" && e.aiCd - dt <= 0;
        const canSummon =
          cdReady &&
          !stealthed &&
          !frozen &&
          d <= (ab.attackRange ?? 8) &&
          this.availableSummonCount(e) > 0;
        const next = this.stepTimedAi(
          e,
          dt,
          e.aiCd,
          ab.cooldown ?? 6.8,
          ab.windup ?? 1.2,
          0.3,
          canSummon,
        );
        e.phase = next.phase;
        e.aiTimer = next.timer;
        e.aiCd = next.cooldown;
        if (next.phase === "windup") {
          mx = 0;
          my = 0;
          speed = 0;
        }
        if (next.fire && !stealthed && !frozen) {
          this.summonSkeletons(e);
          this.audio.sfx.skill("shadow");
        }
      } else if (e.def.role === "nightwing" && e.def.ability) {
        const ab = e.def.ability;
        contactEnabled =
          canContact && (e.phase === "chase" || e.phase === "charge");
        if (e.phase === "windup") {
          mx = 0;
          my = 0;
          speed = 0;
        } else if (e.phase === "charge") {
          mx = e.aiDirX;
          my = e.aiDirY;
          speed = baseSpeed * (ab.diveSpeedMul ?? 3.3);
        } else if (e.phase === "recover") {
          // 扑空后拉起脱离，绕回环绕半径
          const f = fleeDirection(dx, dy);
          mx = f.x;
          my = f.y;
          speed = baseSpeed * 0.55;
        } else {
          const canSee =
            !stealthed &&
            hasProjectileLineOfSight(this.map, e.x, e.y, tgtX, tgtY);
          if (canSee && d > 0.8) {
            const sign = (e.activationId & 1) === 0 ? 1 : -1;
            nightwingOrbitDirection(
              dx,
              dy,
              this.tmpDir.x,
              this.tmpDir.y,
              ab.orbitRadius ?? 3.2,
              sign,
              this.orbitDirScratch,
            );
            mx = this.orbitDirScratch.x;
            my = this.orbitDirScratch.y;
          } else {
            mx = this.tmpDir.x;
            my = this.tmpDir.y;
          }
        }
      } else if (e.def.role === "gargoyle" && e.def.ability) {
        const ab = e.def.ability;
        if (e.phase === "windup") {
          mx = 0;
          my = 0;
          speed = 0;
          contactEnabled = false;
        } else if (e.phase === "charge") {
          mx = e.aiDirX;
          my = e.aiDirY;
          speed = baseSpeed * (ab.diveSpeedMul ?? 10);
        } else if (e.phase === "recover") {
          // 落地石化硬直：不可移动/接触伤害，且承受额外伤害
          mx = 0;
          my = 0;
          speed = 0;
          contactEnabled = false;
        }
      } else if (e.def.role === "hurler" && e.def.ability) {
        const ab = e.def.ability;
        const dir = spitterMoveDirection(
          dx,
          dy,
          this.tmpDir.x,
          this.tmpDir.y,
          ab.minKeepDist ?? 4.5,
          ab.maxKeepDist ?? 8,
        );
        const canSee =
          !stealthed &&
          hasProjectileLineOfSight(this.map, e.x, e.y, tgtX, tgtY);
        mx = canSee ? dir.x : this.tmpDir.x;
        my = canSee ? dir.y : this.tmpDir.y;
        if (canSee && dir.x === 0 && dir.y === 0) speed = 0;
        const canThrow =
          !stealthed && !frozen && canSee && d <= (ab.attackRange ?? 9);
        const next = this.stepTimedAi(
          e,
          dt,
          e.aiCd,
          ab.cooldown ?? 5.2,
          ab.windup ?? 0.55,
          ab.recover ?? 0.45,
          canThrow,
        );
        e.phase = next.phase;
        e.aiTimer = next.timer;
        e.aiCd = next.cooldown;
        if (next.phase === "windup" || next.phase === "recover") {
          mx = 0;
          my = 0;
          speed = 0;
        }
        if (next.fire && !stealthed && !frozen) {
          resolveCastPoint(
            e.x,
            e.y,
            tgtX,
            tgtY,
            ab.attackRange ?? 9,
            this.isCastPointBlocked,
            this.castPointScratch,
          );
          this.spawnEnemyHazard(
            "poison",
            this.castPointScratch.x,
            this.castPointScratch.y,
            ab.effectRadius ?? 1.9,
            ab.landTime ?? 0.95,
            ab.duration ?? 3.6,
            {
              damage: e.damage * (ab.damageMul ?? 1.25),
              tickDamage: e.damage * (ab.tickDamageMul ?? 0.42),
              tickEvery: ab.tickInterval ?? 0.5,
              slowPct: ab.slowPct ?? 0.18,
              slowDuration: ab.slowDuration ?? 0.6,
              sourceId: e.activationId,
            },
          );
          this.pf.burst("smoke", 0x9ccc3c, e.x, e.y, 4, { z: 0.45 });
          this.audio.sfx.skill("shadow");
        }
      } else if (e.def.role === "butcher" && e.def.ability) {
        const ab = e.def.ability;
        const prevPhase = e.phase;
        const canHook =
          !stealthed &&
          !frozen &&
          d >= (ab.minKeepDist ?? 2.3) &&
          d <= (ab.attackRange ?? 7.4) &&
          hasProjectileLineOfSight(this.map, e.x, e.y, tgtX, tgtY);
        const next = this.stepTimedAi(
          e,
          dt,
          e.aiCd,
          ab.cooldown ?? 5,
          ab.windup ?? 0.65,
          ab.recover ?? 0.45,
          canHook,
        );
        e.phase = next.phase;
        e.aiTimer = next.timer;
        e.aiCd = next.cooldown;
        if (next.phase === "windup") {
          if (prevPhase !== "windup") {
            const dl = d || 1;
            e.aiDirX = dx / dl;
            e.aiDirY = dy / dl;
            this.spawnRing(e.x, e.y, 0xff4b5c, 1.05, 0.25, 0.6);
          }
          mx = 0;
          my = 0;
          speed = 0;
          contactEnabled = false;
        } else if (next.phase === "recover") {
          mx = 0;
          my = 0;
          speed = 0;
          contactEnabled = false;
        }
        if (next.fire && !stealthed && !frozen) {
          const spd = ab.projSpeed ?? 15;
          const ox = e.x + e.aiDirX * 0.55;
          const oy = e.y + e.aiDirY * 0.55;
          this.spawnEnemyShot(
            ox,
            oy,
            e.aiDirX * spd,
            e.aiDirY * spd,
            e.damage * (ab.damageMul ?? 0.9),
            0xffffff,
            {
              kind: "hook",
              life: ab.projLife ?? 0.5,
              radius: 0.3,
              pullDistance: ab.pullDistance ?? 2.4,
              sourceId: e.activationId,
            },
          );
          this.pf.burst("spark", 0xff6b5a, ox, oy, 4, { z: 0.45 });
          this.audio.sfx.skill("arrow");
        }
      } else if (e.def.role === "archer" && e.def.ability) {
        const ab = e.def.ability;
        const dir = spitterMoveDirection(
          dx,
          dy,
          this.tmpDir.x,
          this.tmpDir.y,
          ab.minKeepDist ?? 4,
          ab.maxKeepDist ?? 7.5,
        );
        const canSee =
          !stealthed &&
          hasProjectileLineOfSight(this.map, e.x, e.y, tgtX, tgtY);
        mx = canSee ? dir.x : this.tmpDir.x;
        my = canSee ? dir.y : this.tmpDir.y;
        if (canSee && dir.x === 0 && dir.y === 0) speed = 0;
        const prevPhase = e.phase;
        const canShoot =
          !stealthed &&
          !frozen &&
          canSee &&
          e.shotCd <= 0 &&
          d <= (ab.attackRange ?? 9);
        if (e.phase === "windup" && !canShoot) {
          // 起手过程丢失视线/超出射程/被控：取消蓄力且不进入冷却
          e.phase = "chase";
          e.aiTimer = 0;
          e.shotCd = 0;
          mx = 0;
          my = 0;
          speed = 0;
        } else {
          const next = this.stepTimedAi(
            e,
            dt,
            e.shotCd,
            ab.cooldown ?? 2.8,
            ab.windup ?? 0.6,
            ab.recover ?? 0.35,
            canShoot,
          );
          e.phase = next.phase;
          e.aiTimer = next.timer;
          e.shotCd = next.cooldown;
          if (next.phase === "windup") {
            if (prevPhase !== "windup") {
              archerAimDirection(
                e.x,
                e.y,
                tgtX,
                tgtY,
                e.aiDirX,
                e.aiDirY,
                this.archerAimScratch,
              );
              e.aiDirX = this.archerAimScratch.x;
              e.aiDirY = this.archerAimScratch.y;
            }
            mx = 0;
            my = 0;
            speed = 0;
          } else if (next.phase === "recover") {
            mx = 0;
            my = 0;
            speed = 0;
          }
          if (
            next.fire &&
            !stealthed &&
            !frozen &&
            canSee &&
            d <= (ab.attackRange ?? 9)
          ) {
            const spd = ab.projSpeed ?? 12;
            const ox = e.x + e.aiDirX * 0.45;
            const oy = e.y + e.aiDirY * 0.45;
            this.spawnEnemyShot(
              ox,
              oy,
              e.aiDirX * spd,
              e.aiDirY * spd,
              e.damage * (ab.damageMul ?? 1),
              ARCHER_ARROW_COLOR,
              {
                kind: "arrow",
                life: ab.projLife ?? 0.85,
                radius: 0.18,
                sourceId: e.activationId,
              },
            );
            this.pf.burst("spark", 0xffd98a, ox, oy, 3, { z: 0.45 });
            this.audio.sfx.skill("arrow");
          }
        }
      }

      // 隐身或冻结期间敌人失去行动能力：原地停留，不蓄力冲锋、不攻击
      if (frozen || (stealthed && !e.treasure)) {
        mx = 0;
        my = 0;
        speed = 0;
      }

      const beforeX = e.x;
      const beforeY = e.y;
      let hitWall = false;
      if (speed > 0) {
        const res = moveWithCollision(
          this.map,
          e,
          mx * speed * dt,
          my * speed * dt,
        );
        hitWall = res.hitX || res.hitY;
      }

      if (
        e.def.role === "charger" &&
        !e.treasure &&
        !e.bossKind &&
        !stealthed &&
        !frozen
      ) {
        const next = stepChargerAi(
          { phase: e.phase, timer: e.aiTimer, cooldown: e.aiCd },
          dt,
          d,
          e.phase === "charge" && hitWall,
        );
        if (next.phase !== e.phase) {
          if (next.phase === "windup") {
            const dl = d || 1;
            e.aiDirX = dx / dl;
            e.aiDirY = dy / dl;
            this.spawnRing(e.x, e.y, 0xff7a45, 1.2, 0.35, 0.55);
          } else if (next.phase === "charge") {
            this.pf.burst("smoke", FX_COLOR.dust, e.x, e.y, 4, { z: 0.2 });
          }
          e.phase = next.phase;
          this.restoreEnemyTint(e);
        }
        e.aiTimer = next.timer;
        e.aiCd = next.cooldown;
      }

      if (
        (e.def.role === "nightwing" || e.def.role === "gargoyle") &&
        e.def.ability &&
        !e.treasure &&
        !e.bossKind &&
        !stealthed &&
        !frozen
      ) {
        const ab = e.def.ability;
        const nightwing = e.def.role === "nightwing";
        const canSee = hasProjectileLineOfSight(this.map, e.x, e.y, tgtX, tgtY);
        const inDiveRange = nightwing
          ? d <= (ab.triggerRange ?? 5.2)
          : d >= (ab.minTriggerRange ?? 2.2) && d <= (ab.triggerRange ?? 6.5);
        const next = stepDiveAi(
          { phase: e.phase, timer: e.aiTimer, cooldown: e.aiCd },
          dt,
          {
            cooldown: ab.cooldown ?? (nightwing ? 3.2 : 6.5),
            windup: ab.windup ?? (nightwing ? 0.45 : 0.55),
            diveTime: ab.diveTime ?? (nightwing ? 0.5 : 0.65),
            recoverTime: ab.recover ?? (nightwing ? 0.7 : 1.6),
          },
          canSee && inDiveRange,
          e.phase === "charge" && hitWall,
          this.timedAiOut,
        );
        if (next.phase !== e.phase) {
          if (next.phase === "windup") {
            const dl = d || 1;
            e.aiDirX = dx / dl;
            e.aiDirY = dy / dl;
            if (nightwing) {
              this.spawnRing(e.x, e.y, 0x8b6cff, 1.05, 0.25, 0.6);
            } else {
              this.spawnRing(e.x, e.y, 0xffb347, 1.35, 0.3, 0.65);
              this.audio.sfx.skill("shield");
            }
          } else if (next.phase === "charge") {
            if (nightwing) {
              this.pf.burst("smoke", 0x7c5cff, e.x, e.y, 4, { z: 0.25 });
              this.audio.sfx.skill("shadow");
            } else {
              this.pf.burst("smoke", FX_COLOR.dust, e.x, e.y, 5, { z: 0.2 });
            }
          } else if (next.phase === "recover" && !nightwing) {
            this.spawnRing(e.x, e.y, 0xffb347, 2.2, 0.32, 0.8);
            this.pf.burst("shard", 0xffb347, e.x, e.y, 6, { z: 0.35 });
            this.spawnFloatLabel(e.x, e.y - 0.55, "石化硬直!", "#ffd28a");
            this.audio.sfx.blast();
            this.cameras.main.shake(50, 0.0025);
          }
          e.phase = next.phase;
          this.restoreEnemyTint(e);
        }
        e.aiTimer = next.timer;
        e.aiCd = next.cooldown;
      }

      // 箭雨移动流血：按本帧实际移动距离结算
      const moved = Math.hypot(e.x - beforeX, e.y - beforeY);
      if (e.moveBleedTimer > 0 && e.moveBleedPerUnit > 0 && moved > 0.0005) {
        const activationId = e.activationId;
        this.damageEnemy(
          e,
          moved * e.moveBleedPerUnit,
          false,
          false,
          DOT_DAMAGE_OPTS,
        );
        if (!isSameActiveTarget(e, activationId)) continue;
        e.moveBleedFxTimer -= dt;
        if (e.moveBleedFxTimer <= 0) {
          e.moveBleedFxTimer = 0.16;
          this.pf.burst("shard", 0xb91c1c, e.x, e.y, 1, { z: 0.3 });
        }
      }

      if (contactEnabled && e.active && e.contactCd <= 0) {
        const pdx = p.x - e.x;
        const pdy = p.y - e.y;
        const pd = Math.hypot(pdx, pdy);
        if (pd < e.radius + p.radius) {
          e.contactCd = 0.8;
          const attackerActivation = e.activationId;
          this.handlePlayerHit(e.damage, true, true, e);
          if (this.mode !== "playing") return;
          if (!isSameActiveTarget(e, attackerActivation)) continue;
          if (pd > 1e-3 && e.active) {
            moveWithCollision(
              this.map,
              e,
              (-pdx / pd) * 0.25,
              (-pdy / pd) * 0.25,
            );
          }
        }
      }

      this.syncEnemySprite(e);
      // 序列帧奔跑动画 + 朝向翻转（位移驱动帧推进，站定时播待机动画）
      const actualSpeed = moved / Math.max(dt, 1e-4);
      if (actualSpeed > 0.2 && e.sprite) {
        const eDir = worldDirToScreen(mx, my);
        const eFlags = stepUnitFacing(e.facing, eDir.x, eDir.y, this.art);
        if (eFlags & FACING_BACK_CHANGED) {
          const baseKey = enemySpriteKey(e.def.id, e.bossKind);
          e.sprite
            .setTexture(unitTextureKey(baseKey, e.facing.back, this.art))
            .setOrigin(0.5, this.art.unitOriginY)
            .setFrame(unitAnimFrameIndex(this.art, true, e.animFrame));
        }
        if (eFlags & (FACING_BACK_CHANGED | FACING_FLIP_CHANGED)) {
          e.sprite.setFlipX(e.facing.flip);
        }
        e.animTimer -= dt;
        if (e.animTimer <= 0) {
          e.animTimer = 0.1;
          e.animFrame = (e.animFrame + 1) % this.art.runFrames;
          e.sprite.setFrame(unitAnimFrameIndex(this.art, true, e.animFrame));
        }
      } else if (
        e.sprite &&
        Number(e.sprite.frame.name) >= this.art.runOffset
      ) {
        // 站定时回到待机首帧，避免定格在跨步姿态
        e.animFrame = 0;
        e.sprite.setFrame(unitAnimFrameIndex(this.art, false, 0));
      }
      // 敌人攻击/施法序列：蓄力前摇播 0–4 帧、出手瞬间 5 帧、收势回放 5–7 帧
      if (e.sprite && this.art.isV2) {
        const baseKey = enemySpriteKey(e.def.id, e.bossKind);
        const atkKey = `${baseKey}-attack`;
        const brain = e.bossBrain;
        const atkPhase = e.bossKind && brain ? brain.state : e.phase;
        const atkTimer = e.bossKind && brain ? brain.timer : e.aiTimer;
        let atkFrame = -1;
        if (this.textures.exists(atkKey)) {
          if (atkPhase === "windup" || atkPhase === "cast") {
            const dur = Math.max(
              0.05,
              e.bossKind
                ? (brain?.castDuration ?? 0.5)
                : (e.def.ability?.windup ?? 0.5),
            );
            const p = clamp(1 - atkTimer / dur, 0, 1);
            atkFrame = Math.min(4, Math.floor(p * 5));
          } else if (atkPhase === "recover") {
            const dur = Math.max(0.05, e.def.ability?.recover ?? 0.45);
            const p = clamp(1 - atkTimer / dur, 0, 1);
            atkFrame = Math.min(7, 5 + Math.floor(p * 3));
          } else if (atkPhase === "charge") {
            atkFrame = 5;
          }
        }
        if (atkFrame >= 0) {
          if (e.sprite.texture.key !== atkKey) {
            e.sprite.setTexture(atkKey).setOrigin(0.5, this.art.unitOriginY);
          }
          e.sprite.setFrame(atkFrame).setFlipX(e.facing.flip);
        } else {
          const expected = unitTextureKey(baseKey, e.facing.back, this.art);
          if (e.sprite.texture.key !== expected) {
            e.sprite
              .setTexture(expected)
              .setOrigin(0.5, this.art.unitOriginY)
              .setFrame(e.animFrame);
          }
        }
      }
      // 程序化动作姿态：蓄力后仰/前冲/恢复/受击抖动，让无攻击序列帧的怪也有“出手感”
      if (e.sprite) {
        const brain = e.bossBrain;
        const posePhase: EnemyPosePhase =
          e.bossKind && brain
            ? brain.state === "windup" || brain.state === "cast"
              ? "windup"
              : brain.state === "charge"
                ? "charge"
                : brain.state === "recover"
                  ? "recover"
                  : "chase"
            : (e.phase as EnemyPosePhase);
        const poseTimer = e.bossKind && brain ? brain.timer : e.aiTimer;
        const pose = frozen
          ? { scaleX: 1, scaleY: 1, offsetY: 0, rotation: 0 }
          : enemyActionPose({
              phase: posePhase,
              timer: poseTimer,
              windup:
                e.def.role === "spitter"
                  ? 0.38
                  : e.def.role === "frostcaster"
                    ? 0.5
                    : (e.def.ability?.windup ??
                      (e.def.role === "charger" ? 0.55 : 0.45)),
              recover:
                e.def.ability?.recover ??
                (e.def.role === "charger" ? 0.5 : 0.4),
              hitFlash: e.hitFlash,
              seed: e.activationId * 0.37 + run.time,
              charging: posePhase === "charge",
            });
        e.sprite
          .setScale(e.baseScale * pose.scaleX, e.baseScale * pose.scaleY)
          .setRotation(pose.rotation);
        if (pose.offsetY !== 0) {
          const basePos = toScreen(e.x, e.y);
          e.sprite.y = basePos.y + pose.offsetY;
        }
      }
    }
  }

  private pickEnemyOpts(): {
    theme: GameMap["theme"];
    activeCounts: Partial<Record<EnemyKindId, number>>;
  } {
    const counts = this.pickEnemyOptsScratch.activeCounts;
    for (const k of FIRST_WAVE_ENEMY_IDS) counts[k] = 0;
    for (const e of this.enemies) {
      if (!e.active || e.summoned) continue;
      if (FIRST_WAVE_ENEMY_SPAWN[e.def.id]) {
        counts[e.def.id] = (counts[e.def.id] ?? 0) + 1;
      }
    }
    this.pickEnemyOptsScratch.theme = this.map.theme;
    return this.pickEnemyOptsScratch;
  }

  private spawnEnemyHazard(
    kind: EnemyHazardKind,
    x: number,
    y: number,
    radius: number,
    delay: number,
    life: number,
    opts?: {
      slowPct?: number;
      slowDuration?: number;
      damage?: number;
      tickDamage?: number;
      tickEvery?: number;
      sourceId?: number;
    },
  ): void {
    let slot = this.enemyHazards.find((h) => !h.active);
    if (!slot) {
      slot = this.enemyHazards.reduce((best, h) =>
        h.delay + h.life < best.delay + best.life ? h : best,
      );
    }
    const tickEvery = Math.max(0.1, opts?.tickEvery ?? 0.5);
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.delay = Math.max(0, delay);
    slot.maxDelay = Math.max(0.01, delay);
    slot.life = Math.max(0.1, life);
    slot.maxLife = Math.max(0.1, life);
    slot.slowPct = opts?.slowPct ?? 0;
    slot.slowDuration = opts?.slowDuration ?? 0;
    slot.damage = opts?.damage ?? 0;
    slot.tickDamage = opts?.tickDamage ?? 0;
    slot.tickEvery = tickEvery;
    slot.tickTimer = tickEvery;
    slot.sourceId = opts?.sourceId ?? 0;
  }

  private updateEnemyHazards(dt: number): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    for (const h of this.enemyHazards) {
      if (!h.active) continue;
      if (h.delay > 0) {
        h.delay = Math.max(0, h.delay - dt);
        if (h.delay === 0) {
          if (h.kind === "poison") {
            // 腐尸毒囊落地：范围直伤 + 后续留场毒池周期跳伤
            this.audio.sfx.skill("shadow");
            this.spawnRing(h.x, h.y, 0xa6e04a, h.radius * 1.15, 0.28, 0.8);
            this.pf.burst("smoke", 0x8fcf3c, h.x, h.y, 8, { z: 0.2 });
            this.pf.burst("spark", 0xc8ff6a, h.x, h.y, 5, { z: 0.3 });
            if (Math.hypot(p.x - h.x, p.y - h.y) <= h.radius + p.radius) {
              const attacker = this.enemyByActivation(h.sourceId);
              this.handlePlayerHit(h.damage, true, false, attacker);
              if (this.mode !== "playing") return;
            }
          } else {
            this.pf.burst("smoke", 0x9be36d, h.x, h.y, 5, { z: 0.15 });
          }
        }
        continue;
      }
      h.life -= dt;
      if (h.life <= 0) {
        h.active = false;
        continue;
      }
      const pd = Math.hypot(p.x - h.x, p.y - h.y);
      if (h.kind === "net") {
        if (pd <= h.radius + p.radius * 0.5) {
          applyPlayerSlow(run, h.slowPct, h.slowDuration, "zone");
        }
        continue;
      }
      stepHazardPulse(h.tickTimer, dt, h.tickEvery, this.hazardPulseOut);
      h.tickTimer = this.hazardPulseOut.timer;
      if (this.hazardPulseOut.fire && pd <= h.radius + p.radius * 0.5) {
        if (h.slowPct > 0) {
          applyPlayerSlow(run, h.slowPct, h.slowDuration, "zone");
        }
        if (h.tickDamage > 0) {
          const attacker = this.enemyByActivation(h.sourceId);
          this.handlePlayerHit(h.tickDamage, false, false, attacker);
          if (this.mode !== "playing") return;
          this.pf.burst("ember", 0xa6e04a, p.x, p.y, 3, { z: 0.3 });
        }
      }
    }
  }

  private drawEnemyHazards(g: Phaser.GameObjects.Graphics): void {
    const time = this.run?.time ?? 0;
    for (const h of this.enemyHazards) {
      if (!h.active) continue;
      const c = toScreen(h.x, h.y, 0.02);
      const rs = ringScale(h.radius);
      const poison = h.kind === "poison";
      if (h.delay > 0) {
        const p = clamp(1 - h.delay / h.maxDelay, 0, 1);
        const pulse = 0.4 + 0.6 * p;
        // 统一敌方落点预警：暗底 + 赤红描边 + 元素内圈 + 收缩进度
        g.fillStyle(ENEMY_WARN.base, 0.26);
        g.fillEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.fillStyle(ENEMY_WARN.fill, 0.16 + 0.2 * p);
        g.fillEllipse(c.x, c.y, rs.x * 2 * pulse, rs.y * 2 * pulse);
        g.lineStyle(3, ENEMY_WARN.edge, 0.55 + 0.35 * p);
        g.strokeEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.lineStyle(2, ENEMY_WARN.hot, 0.45 + 0.35 * p);
        g.strokeEllipse(
          c.x,
          c.y,
          rs.x * 2 * (1 - 0.5 * p),
          rs.y * 2 * (1 - 0.5 * p),
        );
        if (poison) {
          g.lineStyle(2, 0xc8f04a, 0.65);
          g.strokeEllipse(c.x, c.y, rs.x * 1.3, rs.y * 1.3);
          g.fillStyle(0xdcff7a, 0.55 + 0.35 * p);
          g.fillEllipse(c.x, c.y, rs.x * 0.42 * pulse, rs.y * 0.42 * pulse);
        } else {
          // 缚网落点：旋转蛛网辐条
          g.lineStyle(1, 0xb6f36b, 0.45 + 0.3 * p);
          for (let i = 0; i < 8; i++) {
            const a = (Math.PI * 2 * i) / 8 + time * 0.5;
            g.beginPath();
            g.moveTo(c.x, c.y);
            g.lineTo(c.x + Math.cos(a) * rs.x, c.y + Math.sin(a) * rs.y);
            g.strokePath();
          }
        }
        continue;
      }
      const fade = Math.min(1, h.life / 0.8);
      if (poison) {
        // 腐蚀毒池：暗底多瓣液面 + 酸绿双层边缘 + 呼吸脉动气泡与高光
        const wobble = 1 + 0.04 * Math.sin(time * 3.2 + h.x * 1.7);
        const w = rs.x * 2 * wobble;
        const hgt = rs.y * 2 * wobble;
        g.fillStyle(0x14200a, 0.42 * fade);
        g.fillEllipse(c.x, c.y, w * 1.08, hgt * 1.08);
        g.fillStyle(0x3d5a18, 0.42 * fade);
        g.fillEllipse(c.x, c.y, w, hgt);
        g.fillStyle(0x6fa32b, 0.3 * fade);
        g.fillEllipse(
          c.x - w * 0.1,
          c.y - (hgt * 6) / 56,
          w * 0.72,
          hgt * 0.68,
        );
        g.fillStyle(0x9ed84a, 0.18 * fade);
        g.fillEllipse(c.x + w * 0.14, c.y + hgt * 0.08, w * 0.36, hgt * 0.3);
        g.lineStyle(4, 0x22380f, 0.6 * fade);
        g.strokeEllipse(c.x, c.y, w, hgt);
        g.lineStyle(2, 0xaee64a, 0.72 * fade);
        g.strokeEllipse(c.x, c.y, w * 0.97, hgt * 0.97);
        const tick = clamp(1 - h.tickTimer / Math.max(0.1, h.tickEvery), 0, 1);
        g.lineStyle(2, 0xd4ff7a, (0.2 + 0.35 * tick) * fade);
        g.strokeEllipse(
          c.x,
          c.y,
          w * (0.55 + 0.35 * tick),
          hgt * (0.55 + 0.35 * tick),
        );
        for (let i = 0; i < 5; i++) {
          const ph = time * (1.3 + i * 0.28) + i * 2.1 + h.x * 0.7 + h.y * 0.4;
          const bx = c.x + Math.cos(ph) * rs.x * (0.25 + (i % 3) * 0.17);
          const by =
            c.y +
            Math.sin(ph * 1.4) * rs.y * (0.22 + (i % 2) * 0.12) -
            rs.y * 0.08;
          const br =
            (2 + (i % 3) * 0.8) * (0.65 + 0.35 * Math.sin(ph * 2.1) ** 2);
          g.fillStyle(0xd4ff7a, 0.55 * fade);
          g.fillEllipse(bx, by, br * 2, br * 1.25);
          g.fillStyle(0xffffff, 0.5 * fade);
          g.fillEllipse(bx - br * 0.35, by - br * 0.35, br * 0.7, br * 0.45);
        }
      } else {
        // 缚网区：暗底 + 12 辐条 + 3 层同心蛛丝 + 外周赤红警示环
        g.fillStyle(0x0f1a0a, 0.34 * fade);
        g.fillEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.lineStyle(2, ENEMY_WARN.edge, 0.45 * fade);
        g.strokeEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.lineStyle(1, 0xb6f36b, 0.55 * fade);
        for (let i = 0; i < 12; i++) {
          const a = (Math.PI * 2 * i) / 12 + time * 0.08;
          g.beginPath();
          g.moveTo(c.x, c.y);
          g.lineTo(
            c.x + Math.cos(a) * rs.x * 0.94,
            c.y + Math.sin(a) * rs.y * 0.94,
          );
          g.strokePath();
        }
        for (const scale of [0.32, 0.62, 0.88]) {
          g.lineStyle(1.5, 0xc4f59b, 0.42 * fade);
          g.strokeEllipse(c.x, c.y, rs.x * 2 * scale, rs.y * 2 * scale);
        }
        g.fillStyle(0xd9ffb0, 0.45 * fade);
        g.fillCircle(c.x, c.y, 3.5);
      }
    }
  }

  /** 主动近身自爆：回收自身不掉落奖励，高伤圆爆可被无敌帧规避 */
  private detonateBomber(e: EnemyEntity): void {
    const ab = e.def.ability;
    if (!ab) return;
    const x = e.x;
    const y = e.y;
    const radius = ab.effectRadius ?? 2.2;
    const dmg = e.damage * (ab.damageMul ?? 1.75);
    this.despawnEnemy(e);
    this.audio.sfx.blast();
    this.spawnRing(x, y, 0xff5a36, radius, 0.28, 0.85);
    this.spawnBurst(x, y, 0xff9f43, 0.35, radius, 0.28, 0.85);
    this.pf.burst("ember", 0xff8a4a, x, y, 14, { z: 0.35 });
    this.cameras.main.shake(70, 0.005);
    const p = this.player;
    if (Math.hypot(p.x - x, p.y - y) <= radius + p.radius) {
      this.handlePlayerHit(dmg, true);
    }
  }

  /** 被玩家击杀时的较小殉爆：对敌造成百分比伤害（带封顶与链深限制），鼓励远程点杀 */
  private triggerBomberDeathBlast(
    x: number,
    y: number,
    maxHp: number,
    damage: number,
  ): void {
    const ab = getEnemy("bomber").ability;
    if (!ab) return;
    const radius = (ab.effectRadius ?? 2.2) * 0.68;
    const playerDmg = damage * (ab.deathDamageMul ?? 1);
    const enemyDmg = Math.min(
      maxHp * (ab.deathEnemyDamagePct ?? 0.2),
      damage * (ab.deathEnemyDamageCapMul ?? 4),
    );
    this.audio.sfx.blast();
    this.spawnRing(x, y, 0xff8a4a, radius, 0.24, 0.8);
    this.pf.burst("ember", 0xff8a4a, x, y, 10, { z: 0.35 });
    const p = this.player;
    if (Math.hypot(p.x - x, p.y - y) <= radius + p.radius) {
      this.handlePlayerHit(playerDmg, true);
      if (this.mode !== "playing") return;
    }
    if (this.corpseChainDepth >= MAX_CORPSE_CHAIN_DEPTH) return;
    this.corpseChainDepth += 1;
    const fromBlast = { sourceX: x, sourceY: y };
    try {
      this.resolveEnemyTargets(
        (o) => o.active && Math.hypot(o.x - x, o.y - y) <= radius + o.radius,
        (o) => this.damageEnemy(o, enemyDmg, false, false, fromBlast),
      );
    } finally {
      this.corpseChainDepth -= 1;
    }
  }

  /** 收集并筛选血祭医师治疗目标，结果保存在复用数组 medicTargetsScratch 中 */
  private collectMedicTargets(e: EnemyEntity): number {
    const ab = e.def.ability;
    if (!ab) return 0;
    this.medicCandidatesActive.length = 0;
    const radius = ab.effectRadius ?? 4.5;
    const r2 = radius * radius;
    for (const o of this.enemies) {
      if (!o.active || o === e) continue;
      const dx = o.x - e.x;
      const dy = o.y - e.y;
      if (dx * dx + dy * dy > r2) continue;
      if (this.medicCandidatesActive.length >= MEDIC_CANDIDATE_CAP) break;
      const slot = this.medicCandidatePool[this.medicCandidatesActive.length];
      if (!slot) break;
      slot.entity = o;
      slot.x = o.x;
      slot.y = o.y;
      slot.hp = o.hp;
      slot.maxHp = o.maxHp;
      slot.role = o.def.role;
      slot.miniBoss = o.miniBoss;
      slot.treasure = o.treasure;
      slot.summoned = o.summoned;
      slot.healLock = o.healLock;
      this.medicCandidatesActive.push(slot);
    }
    return selectMedicTargets(
      e.x,
      e.y,
      this.medicCandidatesActive,
      radius,
      ab.count ?? 3,
      this.medicTargetsScratch,
    );
  }

  private availableSummonCount(e: EnemyEntity): number {
    const ab = e.def.ability;
    if (!ab) return 0;
    let globalAlive = 0;
    let ownAlive = 0;
    for (const o of this.enemies) {
      if (!o.active || !o.summoned) continue;
      globalAlive++;
      if (o.summonerId === e.activationId) ownAlive++;
    }
    const perLeft = (ab.perCasterCap ?? 5) - ownAlive;
    const globalLeft = (ab.globalCap ?? 24) - globalAlive;
    return Math.max(0, Math.min(ab.count ?? 3, perLeft, globalLeft));
  }

  private summonSkeletons(e: EnemyEntity): void {
    const run = this.run;
    const ab = e.def.ability;
    if (!run || !ab) return;
    const count = this.availableSummonCount(e);
    if (count <= 0) return;
    const n = pickSummonOffsets(
      e.x,
      e.y,
      count,
      ab.effectRadius ?? 3,
      this.isSummonPointBlocked,
      this.summonPointsScratch,
    );
    if (n <= 0) return;
    const slime = getEnemy("slime");
    const tuning = spawnTuning(run.time);
    const timeSpeedMul = 1 + Math.min(0.3, run.time * 0.0004);
    for (let i = 0; i < n; i++) {
      const pt = this.summonPointsScratch[i];
      const slot = this.enemies.find((s) => !s.active);
      if (!pt || !slot) break;
      this.activateEnemy(slot, slime, pt.x, pt.y, {
        maxHp: slime.hp * tuning.hpMul * (ab.summonHpMul ?? 0.55),
        damage: slime.damage * tuning.dmgMul * (ab.summonDamageMul ?? 0.7),
        speed: slime.speed * timeSpeedMul,
        radius: slime.radius,
        xp: 0,
        elite: false,
        affix: null,
        scale: 0.85,
      });
      slot.summoned = true;
      slot.summonerId = e.activationId;
      this.spawnRing(pt.x, pt.y, 0x5eead4, 0.9, 0.3, 0.65);
    }
    this.pf.burst("smoke", 0x5eead4, e.x, e.y, 8, { z: 0.35 });
  }

  /** 天赋范围衍生伤害（碎冰 / 炽热爆炸 / 暗影溅射）：不暴击、不触发新的暴击链 */
  private triggerTalentBurst(
    cx: number,
    cy: number,
    radius: number,
    amount: number,
    color: number,
    sourceTag: string,
    excludeActivationId = 0,
    slowPct = 0,
    slowDur = 0,
  ): void {
    if (!Number.isFinite(radius) || radius <= 0) return;
    if (!Number.isFinite(amount) || amount <= 0) return;
    const prevTag = this.damageTag;
    this.damageTag = sourceTag;
    try {
      this.resolveEnemyTargets(
        (target) =>
          target.activationId !== excludeActivationId &&
          Math.hypot(target.x - cx, target.y - cy) <= radius + target.radius,
        (target) => {
          if (slowPct > 0 && slowDur > 0) {
            this.applySlow(target, slowPct, slowDur);
          }
          this.damageEnemy(target, amount, false, true, { sourceTag });
        },
      );
    } finally {
      this.damageTag = prevTag;
    }
    this.spawnRing(cx, cy, color, radius, 0.26, 0.72);
    this.pf.burst("spark", color, cx, cy, 8, { z: 0.35 });
  }

  /** 圣骑士范围圣光冲击（命令圣印 / 满层复仇） */
  private triggerPaladinNova(
    radiusRaw: number,
    damagePct: number,
    sourceTag: string,
    color: number,
  ): void {
    const run = this.run;
    if (!run || this.mode !== "playing") return;
    const p = this.player;
    const radius = radiusRaw * run.modifiers.areaMul;
    if (radius <= 0 || damagePct <= 0) return;
    const base =
      skillBaseDamage(
        run,
        run.classDef.startSkill,
        masteryStartCardId(run.classDef.id),
      ) * damagePct;
    const prevTag = this.damageTag;
    this.damageTag = sourceTag;
    try {
      let roll: { amount: number; crit: boolean } | null = null;
      this.resolveEnemyTargets(
        (e) => Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius,
        (e) => {
          roll ??= this.rollPlayerDamage(base, ultCritBonus(run));
          this.damageEnemy(e, roll.amount, roll.crit, true, { sourceTag });
        },
      );
    } finally {
      this.damageTag = prevTag;
    }
    this.spawnRing(p.x, p.y, color, radius, 0.28, 0.75);
    this.spawnBurst(p.x, p.y, color, 0.35, radius, 0.24, 0.7);
    this.pf.burst("spark", color, p.x, p.y, 12, { z: 0.4 });
    this.audio.sfx.skill("holy");
  }

  private damageEnemy(
    e: EnemyEntity,
    amount: number,
    crit: boolean,
    showText: boolean,
    opts?: {
      sourceX?: number;
      sourceY?: number;
      isDot?: boolean;
      sourceTag?: string;
    },
  ): void {
    if (!e.active || !Number.isFinite(amount) || amount <= 0) return;
    const run = this.run;
    const activationId = e.activationId;
    const hitX = e.x;
    const hitY = e.y;
    const wasSlowed = e.slowTimer > 0 || e.freezeTimer > 0;
    let finalAmount = amount * (e.vulnTimer > 0 ? 1 + e.vulnAmp : 1);
    if (e.def.role === "bulwark" && !opts?.isDot && e.def.ability) {
      const sx = opts?.sourceX ?? this.player.x;
      const sy = opts?.sourceY ?? this.player.y;
      const mul = shieldFrontDamageMul(
        e.aiDirX,
        e.aiDirY,
        sx - e.x,
        sy - e.y,
        e.def.ability.angleDeg ?? 55,
        e.def.ability.frontReduction ?? 0.5,
      );
      finalAmount *= mul;
      if (mul < 1) {
        this.pf.burst("spark", 0xb8d4ff, e.x, e.y, 2, { z: 0.5 });
      }
    }
    if (e.def.role === "gargoyle" && e.def.ability) {
      const petrifyMul = gargoylePetrifyDamageMul(
        e.phase,
        e.def.ability.petrifyDamageTakenMul ?? 1.35,
      );
      if (petrifyMul > 1) {
        finalAmount *= petrifyMul;
        if (!opts?.isDot) {
          this.pf.burst("shard", 0xffb347, e.x, e.y, 2, { z: 0.45 });
        }
      }
    }
    const hpBefore = e.hp;
    e.hp -= finalAmount;
    const hitTag = opts?.isDot ? "dot" : (opts?.sourceTag ?? this.damageTag);
    let bloodEdgeBonus = 0;
    if (run && finalAmount > 0) {
      const dealt = Math.min(Math.max(0, hpBefore), finalAmount);
      if (dealt > 0) {
        recordDamage(run.damageStats, hitTag, dealt, run.time);
        if (run.modifiers.lifestealPct > 0 && !hitTag.startsWith("terrain")) {
          heal(run, dealt * run.modifiers.lifestealPct);
        }
        if (hitTag === "start") {
          const healed = applyBasicAttackLifesteal(run, dealt);
          if (healed > 0) {
            this.pf.burst("heal", 0xf43f5e, this.player.x, this.player.y, 2, {
              z: 0.35,
            });
            bloodEdgeBonus = bloodEdgeHealDamage(
              healed,
              bloodEdgeHealDamagePct(run),
            );
          }
        }
      }
      if (crit && !opts?.isDot) {
        const critHeal = relicCritHealAmount(run);
        if (critHeal > 0) heal(run, critHeal);
      }
    }
    if (e.hitFlash <= 0) e.hitFlash = 0.07;
    if (e.sprite) e.sprite.setTintFill(0xffffff);
    if (!opts?.isDot) {
      // 方向性受击火花：按攻击来源与伤害元素区分，命中感更明确
      const srcX = opts?.sourceX ?? this.player.x;
      const srcY = opts?.sourceY ?? this.player.y;
      const spreadAngle = this.screenAngle(e.x - srcX, e.y - srcY);
      const sparkCol = hitSparkColor(
        opts?.sourceTag ?? this.damageTag ?? "start",
      );
      this.pf.burst("spark", sparkCol, e.x, e.y, crit ? 5 : 2, {
        z: 0.45,
        angle: spreadAngle,
        spread: 65,
      });
      if (crit) {
        this.pf.burst("shard", sparkCol, e.x, e.y, 2, {
          z: 0.4,
          angle: spreadAngle,
          spread: 55,
        });
      }
    }
    if (showText && finalAmount > 0) {
      this.spawnFloatText(e.x, e.y, finalAmount, crit);
      this.audio.sfx.hit(crit);
    }
    if (crit && showText) {
      this.hitStop = Math.max(this.hitStop, 0.028);
      this.spawnBurst(e.x, e.y, FX_COLOR.gold, 0.15, 0.72, 0.14, 0.55);
      this.pf.burst("spark", FX_COLOR.gold, e.x, e.y, 4, { z: 0.45 });
    }
    if (run && crit && !opts?.isDot) {
      if (run.modifiers.flurryMaxStacks > 0) stackFlurry(run);
      if (run.modifiers.vengeanceMaxStacks > 0) stackVengeance(run);
      if (
        run.modifiers.surgeOfLightChance > 0 &&
        surgeOfLightProc(run, run.rng.next())
      ) {
        const res = applySurgeOfLight(run);
        if (res.healed > 0 || res.mana > 0) {
          this.pf.burst("heal", 0xffe9a8, this.player.x, this.player.y, 5, {
            z: 0.35,
          });
          this.spawnFloatLabel(
            this.player.x,
            this.player.y - 0.35,
            res.healed > 0 ? `圣光涌动 +${Math.round(res.healed)}` : "圣光涌动",
            "#ffe9a8",
          );
        }
      }
    }
    if (run && !opts?.isDot) {
      // 夜行者：下一次攻击触发暗影溅射并补连击点
      if (run.nightstalkerStrikePending) {
        run.nightstalkerStrikePending = false;
        if (run.modifiers.nightstalkerComboBonus > 0) {
          this.gainClassResource(run.modifiers.nightstalkerComboBonus);
        }
        const radius = run.modifiers.nightstalkerSplashRadius;
        const pct = run.modifiers.nightstalkerSplashPct;
        if (radius > 0 && pct > 0) {
          this.triggerTalentBurst(
            hitX,
            hitY,
            radius,
            finalAmount * pct,
            0x9333ea,
            "talent-nightstalker",
            activationId,
          );
        }
      }
      // 炽热连击：满层后的下一击在目标处引爆烈焰
      if (run.hotStreakExplosionPending) {
        run.hotStreakExplosionPending = false;
        const radius = run.modifiers.hotStreakExplosionRadius;
        const pct = run.modifiers.hotStreakExplosionPct;
        if (radius > 0 && pct > 0) {
          this.triggerTalentBurst(
            hitX,
            hitY,
            radius,
            finalAmount * pct,
            0xff8a3d,
            "talent-hot-streak",
            activationId,
          );
        }
      }
      // 碎冰：对被减速 / 冻结目标暴击时引爆冰晶
      if (
        crit &&
        wasSlowed &&
        run.modifiers.shatterRadius > 0 &&
        run.modifiers.shatterDamagePct > 0 &&
        tryShatterCooldown(run)
      ) {
        this.triggerTalentBurst(
          hitX,
          hitY,
          run.modifiers.shatterRadius,
          finalAmount * run.modifiers.shatterDamagePct,
          0x7dd3fc,
          "talent-shatter",
          activationId,
          run.modifiers.shatterSlowPct,
          run.modifiers.shatterSlowDuration,
        );
      }
      // 致命偷袭：对低血量目标暴击时追加暗影突刺
      if (
        crit &&
        e.hp > 0 &&
        run.modifiers.lethalityThreshold > 0 &&
        run.modifiers.lethalityDamagePct > 0 &&
        e.hp <= e.maxHp * run.modifiers.lethalityThreshold
      ) {
        this.damageEnemy(
          e,
          finalAmount * run.modifiers.lethalityDamagePct,
          false,
          true,
          { sourceTag: "talent-lethality" },
        );
        if (!isSameActiveTarget(e, activationId)) return;
      }
    }
    if (!isSameActiveTarget(e, activationId)) return;
    if (e.hp <= 0) {
      this.killEnemy(e);
      return;
    }
    // 血刃回血转伤：主伤害及其暴击/夜行者衍生全部结算完后才追加，避免对已死目标递归
    if (bloodEdgeBonus > 0 && e.hp > 0) {
      this.damageEnemy(e, bloodEdgeBonus, false, true, {
        sourceTag: "blood-edge",
      });
      if (!isSameActiveTarget(e, activationId)) return;
    }
    if (!run || opts?.isDot) return;
    if (crit && run.modifiers.critDotPct > 0 && run.modifiers.critDotDur > 0) {
      const key =
        run.classDef.id === "mage"
          ? "talent-ignite"
          : run.classDef.id === "shaman"
            ? "talent-shaman-conduction"
            : "talent-piercing-shots";
      this.applyDot(
        e,
        finalAmount * run.modifiers.critDotPct,
        run.modifiers.critDotDur,
        0,
        0,
        0,
        0,
        key,
      );
    }
    if (hitTag === "start" && run.modifiers.startPoisonPct > 0) {
      this.applyDot(
        e,
        finalAmount * run.modifiers.startPoisonPct,
        run.modifiers.startPoisonDur,
        0,
        0,
        0,
        0,
        "talent-deadly-poison",
      );
    }
  }

  private killEnemy(e: EnemyEntity): void {
    if (!e.active) return;
    const x = e.x;
    const y = e.y;
    const def = e.def;
    const xp = e.xp;
    const maxHp = e.maxHp;
    const damage = e.damage;
    const radius = e.radius;
    const speed = e.speed;
    const affix = e.affix;
    const wasSummoned = e.summoned;
    const wasTreasure = e.treasure;
    const wasMiniBoss = e.miniBoss;
    const bossKind = e.bossKind;
    const wasBoss = Boolean(bossKind);
    const landmarkId = e.landmarkId;
    const wasElite = affix !== null && !wasMiniBoss && !wasBoss;
    const hasSpreadDot = pickDotSpreadSource(e.dotSlots, this.dotSpreadScratch);
    const corpseFlip = e.sprite ? e.sprite.flipX : false;
    const spriteKey = enemySpriteKey(def.id, bossKind);
    const corpseScale = e.baseScale;
    e.active = false;
    if (e.sprite) e.sprite.setVisible(false).setActive(false).clearTint();
    this.fxSprites.spawnCorpse(spriteKey, x, y, corpseFlip, corpseScale);
    const run = this.run;
    if (!run) return;
    run.kills += 1;
    const combo = wasSummoned ? run.combo : registerKill(run);
    if (!wasSummoned) {
      relicOnKill(run);
      applyDemonHunterKillTalents(run);
      if (run.modifiers.spiritTapDuration > 0) refreshSpiritTap(run);
      if (run.modifiers.loneWolfSplitCount > 0) armLoneWolf(run);
      if (
        run.modifiers.lockAndLoadKillRefreshChance > 0 &&
        run.lockAndLoadTimer > 0 &&
        run.rng.next() < run.modifiers.lockAndLoadKillRefreshChance
      ) {
        refreshLockAndLoad(run);
      }
    }
    // 毒蛇钉刺：死亡时只传染带传染属性的来源槽自身 DoT，最多 2 个目标、最多 2 层
    if (hasSpreadDot) this.spreadDeathDebuffs(x, y, this.dotSpreadScratch);
    const col = colorNum(def.color);
    const big = def.size === "large" || affix !== null;
    this.spawnBurst(x, y, col, 0.25, big ? 1.3 : 1.0, 0.2, 0.55);
    this.pf.burst("shard", col, x, y, big ? 8 : 4, { z: 0.3 });
    this.pf.burst("spark", col, x, y, big ? 5 : 2, { z: 0.35 });
    if (!wasSummoned) {
      this.dropCoin(x, y, xp);
      if (def.size === "large") this.dropCoin(x, y, 1);
      if (affix) {
        this.dropCoin(x, y, 1);
        this.dropCoin(x, y, 1);
        if (rollMagnetOrbDrop(() => run.rng.next(), run.level))
          this.dropMagnetOrb(x, y);
      }
      this.tryCorpseExplosion(x, y);
    }
    if (affix === "split") {
      this.spawnSplitChildren(
        x,
        y,
        def,
        maxHp,
        damage,
        radius,
        speed,
        landmarkId,
      );
    } else if (affix === "volatile" && def.role !== "bomber") {
      this.queueBlast(x, y, damage);
    }
    const healOrbDrops = rollHealOrbDrops(
      {
        large: def.size === "large",
        elite: affix !== null,
        treasure: wasTreasure,
        miniBoss: wasMiniBoss,
        level: run.level,
      },
      () => run.rng.next(),
    );
    if (!wasSummoned) {
      for (let i = 0; i < healOrbDrops; i++) this.dropHealOrb(x, y);
      const chestDrop = rollChestDrop(
        { elite: wasElite, miniBoss: wasMiniBoss, boss: wasBoss },
        () => run.rng.next(),
      );
      if (chestDrop && !wasBoss) this.dropChest(x, y, chestDrop);
      const bonusOrb = rollBonusOrbDrop(
        { elite: wasElite, miniBoss: wasMiniBoss, boss: wasBoss },
        () => run.rng.next(),
      );
      if (bonusOrb) this.dropBonusOrb(x, y, bonusOrb);
    }
    if (wasTreasure) {
      for (let i = 0; i < 4; i++) this.dropCoin(x, y, 2);
      if (rollMagnetOrbDrop(() => run.rng.next(), run.level))
        this.dropMagnetOrb(x, y);
      this.spawnFloatLabel(x, y - 0.4, "宝箱斥候击破!", "#ffd75e");
      this.audio.sfx.cardPick();
    }
    if (wasMiniBoss) {
      for (let i = 0; i < 5; i++) this.dropCoin(x, y, 2);
      const added = grantRerolls(run, MINI_BOSS_REROLL_REWARD);
      this.ui.showBanner(
        "巨型精英已击破！",
        added > 0
          ? `奖励 +${added} 次重抽（剩 ${run.rerollsLeft} 次）、白银宝箱、治疗宝珠与海量经验`
          : "奖励白银宝箱、治疗宝珠与海量经验",
        "#ffd75e",
      );
      this.bannerTimer = 3;
      this.spawnRing(x, y, 0xffd75e, 4.5, 0.45, 0.85);
      this.spawnBurst(x, y, 0xffd75e, 0.5, 3.6, 0.32, 0.85);
      this.cameras.main.shake(140, 0.006);
    }
    if (def.role === "bomber" && this.mode === "playing") {
      this.triggerBomberDeathBlast(x, y, maxHp, damage);
      if (this.mode !== "playing") return;
    }
    if (wasBoss && !wasSummoned) {
      run.bossKills += 1;
      this.ui.updateBossBar(null);
      // Boss 奖励：黄金宝箱直接入队（先开圣遗物再决定是否结算），经验金币全屏吸附，另掉治疗宝珠与概率磁吸宝珠
      if (rollMagnetOrbDrop(() => run.rng.next(), run.level))
        this.dropMagnetOrb(x, y);
      this.dropHealOrb(x - 0.7, y);
      this.dropHealOrb(x + 0.7, y);
      for (let i = 0; i < 6; i++) this.dropCoin(x, y, 4);
      grantRerolls(run, 1);
      magnetizeAllCoins(this.coins);
      run.pendingChestTiers.push("gold");
      if (shouldOfferRunEnd(run.bossKills, run.endlessMode)) {
        run.bossClearPending = true;
      }
      this.ui.showBanner(
        `${bossKind ? getBossDef(bossKind).name : "大关 Boss"} 已击破！`,
        "黄金宝箱奖励开启中，附赠治疗宝珠与重抽",
        "#ffd75e",
      );
      this.bannerTimer = 3.5;
      this.spawnRing(x, y, 0xffd75e, 6.5, 0.55, 0.9);
      this.spawnBurst(x, y, 0xffd75e, 0.5, 4.5, 0.4, 0.9);
      this.cameras.main.shake(220, 0.008);
      if (this.mode === "playing") this.openNextLevelUp();
    }
    const milestone = wasSummoned ? 0 : comboMilestone(combo);
    if (milestone > 0) {
      this.audio.sfx.combo();
      this.spawnRing(this.player.x, this.player.y, 0xffd75e, 1.7, 0.28, 0.65);
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.35,
        `${milestone} 连杀!`,
        "#ffd75e",
      );
    }
  }

  /* ------------------------------------------------------------------ */
  /* 弹体、爆炸与区域                                                     */
  /* ------------------------------------------------------------------ */

  private flipBoomerangReturn(b: BulletEntity): void {
    b.boomPhase = 1;
    b.hitCount = 0;
    b.lastHitId = 0;
    b.life = BALANCE.combat.boomerangReturnLife;
  }

  private boomerangHitEnemy(
    b: BulletEntity,
    e: EnemyEntity,
    ox: number,
    oy: number,
  ): void {
    const hitId = e.activationId;
    b.hitCount = recordBulletHit(b.hitIds, b.hitCount, hitId);
    b.lastHitId = hitId;
    const roll = this.rollPlayerDamage(b.baseDamage, b.critBonus, b.forceCrit);
    const sourceTag = b.sourceTag;
    this.damageEnemy(e, roll.amount, roll.crit, true, {
      sourceTag,
      sourceX: ox,
      sourceY: oy,
    });
    if (isSameActiveTarget(e, hitId)) {
      this.applySlow(e, b.slowPct, b.slowDur);
      this.applyDot(
        e,
        b.dotDps,
        b.dotDur,
        b.dotSpreadRadius,
        0,
        0,
        0,
        sourceTag,
      );
    }
    this.fxSprites.spawnSlash(
      e.x,
      e.y,
      this.screenAngle(b.vx, b.vy) + 60,
      b.color,
      1.5,
    );
    this.pf.burst("spark", b.color, e.x, e.y, 4, { z: 0.5 });
    this.skillFx.spawnSigil(e.x, e.y, 0.7, "slash", b.color, 0.28, {
      alpha: 0.8,
    });
  }

  /** 回旋飞刃：去程向身后甩出后自由转向追踪最近敌人并穿透，飞出射程/撞墙折返，回程追回玩家并再穿透一次 */
  private updateBoomerangBullet(
    b: BulletEntity,
    dt: number,
    _run: RunState,
  ): void {
    const p = this.player;
    const speed = Math.hypot(b.vx, b.vy) || 10;
    let angle = Math.atan2(b.vy, b.vx);
    const turn = BALANCE.combat.boomerangTurnRate * dt;
    if (b.boomPhase === 0) {
      if (b.life <= 0) {
        this.flipBoomerangReturn(b);
        return;
      }
      let best: EnemyEntity | null = null;
      let bestD = Number.POSITIVE_INFINITY;
      const seek = BALANCE.combat.boomerangSeekRadius;
      const seekSq = seek * seek;
      for (const e of this.enemies) {
        if (!e.active) continue;
        let seen = false;
        for (let k = 0; k < b.hitCount; k++) {
          if (b.hitIds[k] === e.activationId) {
            seen = true;
            break;
          }
        }
        if (seen) continue;
        const dpx = e.x - p.x;
        const dpy = e.y - p.y;
        if (dpx * dpx + dpy * dpy > seekSq) continue;
        const d2 = (e.x - b.x) ** 2 + (e.y - b.y) ** 2;
        if (d2 < bestD) {
          bestD = d2;
          best = e;
        }
      }
      if (best) {
        angle = rotateAngleToward(
          angle,
          Math.atan2(best.y - b.y, best.x - b.x),
          turn,
        );
      }
      b.vx = Math.cos(angle) * speed;
      b.vy = Math.sin(angle) * speed;
      const ox = b.x;
      const oy = b.y;
      const endX = ox + b.vx * dt;
      const endY = oy + b.vy * dt;
      const wallT = firstProjectileBlockT(this.map, ox, oy, endX, endY);
      if (wallT >= 0) {
        firstProjectileBlockPoint(
          this.map,
          ox,
          oy,
          endX,
          endY,
          this.bulletWallScratch,
        );
        b.x = this.bulletWallScratch.x;
        b.y = this.bulletWallScratch.y;
        this.flipBoomerangReturn(b);
        this.syncBulletSprite(b, dt);
        return;
      }
      b.x = endX;
      b.y = endY;
      b.boomTravel += speed * dt;
      const hitIdx = findSweptBulletTargetIndex(
        ox,
        oy,
        b.x,
        b.y,
        -1,
        b.radius,
        b.lastHitId,
        b.hitIds,
        b.hitCount,
        this.enemies,
      );
      if (hitIdx >= 0) {
        const e = this.enemies[hitIdx];
        if (e) this.boomerangHitEnemy(b, e, ox, oy);
      }
      if (b.boomPhase === 0 && b.boomTravel >= b.boomMaxTravel) {
        this.flipBoomerangReturn(b);
      }
      this.syncBulletSprite(b, dt);
      return;
    }
    const dx = p.x - b.x;
    const dy = p.y - b.y;
    const dist = Math.hypot(dx, dy);
    const catchR = BALANCE.combat.boomerangCatchRadius;
    if (b.life <= 0 || dist <= catchR) {
      this.deactivateBullet(b);
      return;
    }
    angle = rotateAngleToward(angle, Math.atan2(dy, dx), turn);
    b.vx = Math.cos(angle) * speed;
    b.vy = Math.sin(angle) * speed;
    const ox = b.x;
    const oy = b.y;
    const endX = ox + b.vx * dt;
    const endY = oy + b.vy * dt;
    b.x = endX;
    b.y = endY;
    const hitIdx = findSweptBulletTargetIndex(
      ox,
      oy,
      b.x,
      b.y,
      -1,
      b.radius,
      b.lastHitId,
      b.hitIds,
      b.hitCount,
      this.enemies,
    );
    if (hitIdx >= 0) {
      const e = this.enemies[hitIdx];
      if (e) this.boomerangHitEnemy(b, e, ox, oy);
    }
    if (Math.hypot(p.x - b.x, p.y - b.y) <= catchR) {
      this.deactivateBullet(b);
      return;
    }
    this.syncBulletSprite(b, dt);
  }

  private updateBullets(dt: number): void {
    const run = this.run;
    if (!run) return;
    for (const b of this.bullets) {
      if (!b.active) continue;
      const ox = b.x;
      const oy = b.y;
      const endX = ox + b.vx * dt;
      const endY = oy + b.vy * dt;
      b.life -= dt;
      b.trailTimer -= dt;
      if (b.trailTimer <= 0) {
        b.trailTimer = 0.055;
        if (b.visual === "ice-lance") {
          this.pf.emit("ice", 0x9fe8ff, b.x, b.y, 0.62);
          this.pf.emit("trail", b.color, b.x, b.y, 0.6);
        } else if (b.visual === "bomb") {
          this.pf.emit("smoke", 0x6d4aa8, b.x, b.y, 0.4);
          this.pf.emit("trail", b.color, b.x, b.y, 0.5);
        } else if (
          b.visual === "fireball" ||
          (this.art.isV2 && run.classDef.id === "mage" && b.visual === "orb")
        ) {
          this.pf.emit("flame", FX_COLOR.fire, b.x, b.y, 0.55);
        } else if (b.impactStyle === "hammer-bounce") {
          this.pf.emit("spark", b.color, b.x, b.y, 0.5);
          this.pf.emit("trail", b.color, b.x, b.y, 0.55);
        } else if (b.visual === "gale-lance") {
          this.pf.emit("trail", b.color, b.x, b.y, 0.95);
          this.pf.emit("spark", b.color, b.x, b.y, 0.35);
        } else {
          this.pf.emit("trail", b.color, b.x, b.y, 0.55);
        }
      }
      if (b.boomerang) {
        this.updateBoomerangBullet(b, dt, run);
        continue;
      }
      if (b.life <= 0) {
        this.deactivateBullet(b);
        continue;
      }

      const wallT = firstProjectileBlockT(this.map, ox, oy, endX, endY);
      const bestIndex = findSweptBulletTargetIndex(
        ox,
        oy,
        endX,
        endY,
        wallT,
        b.radius,
        b.lastHitId,
        b.hitIds,
        b.hitCount,
        this.enemies,
      );
      const bestEnemy = bestIndex >= 0 ? this.enemies[bestIndex] : undefined;

      if (bestEnemy) {
        const hitT = Math.max(
          0,
          segmentCircleFirstHit(
            ox,
            oy,
            endX,
            endY,
            bestEnemy.x,
            bestEnemy.y,
            bestEnemy.radius + b.radius,
          ),
        );
        const bx = ox + (endX - ox) * hitT;
        const by = oy + (endY - oy) * hitT;
        const vx = b.vx;
        const vy = b.vy;
        const speed = Math.hypot(vx, vy) || 10;
        const baseDamage = b.baseDamage;
        const bounceMul = b.bounceDamageMul;
        const radius = b.radius;
        const aoeRadius = b.aoeRadius;
        const color = b.color;
        const critBonus = b.critBonus;
        const gainFocus = b.gainFocus && run.classDef.id === "hunter";
        const slowPct = b.slowPct;
        const slowDur = b.slowDur;
        const dotDps = b.dotDps;
        const dotDur = b.dotDur;
        const dotSpread = b.dotSpreadRadius;
        const visual = b.visual;
        const motif = b.motif;
        const impactStyle = b.impactStyle;
        const spin = b.spin;
        const splashMul = b.splashDamageMul;
        const pierce = b.pierceLeft;
        const nextBounces = b.bouncesLeft - 1;
        const hitId = bestEnemy.activationId;
        const sourceTag = b.sourceTag;
        const splitLeft = b.splitLeft;
        const splitRange = b.splitRange;
        const forceCrit = b.forceCrit;

        b.x = bx;
        b.y = by;

        if (pierce > 0 && aoeRadius <= 0) {
          b.pierceLeft -= 1;
          b.hitCount = recordBulletHit(b.hitIds, b.hitCount, hitId);
          b.lastHitId = hitId;
          const roll = this.rollPlayerDamage(
            baseDamage,
            critBonus,
            b.forceCrit,
          );
          const hitOpts = { sourceTag, sourceX: bx - vx, sourceY: by - vy };
          this.damageEnemy(bestEnemy, roll.amount, roll.crit, true, hitOpts);
          if (isSameActiveTarget(bestEnemy, hitId)) {
            this.applySlow(bestEnemy, slowPct, slowDur);
            this.applyDot(
              bestEnemy,
              dotDps,
              dotDur,
              dotSpread,
              0,
              0,
              0,
              sourceTag,
            );
          }
          if (impactStyle === "wind") {
            this.fxSprites.spawnSlash(
              bx,
              by,
              this.screenAngle(-vy, vx),
              color,
              1.8,
            );
            this.skillFx.spawnSigil(bx, by, 1.05, "star", color, 0.3, {
              alpha: 0.88,
            });
            this.pf.burst("shard", color, bx, by, 5, {
              z: 0.5,
              angle: this.screenAngle(vx, vy),
              spread: 35,
            });
          } else if (impactStyle === "ice-lance") {
            this.skillFx.spawnSigil(bx, by, 0.95, "snowflake", color, 0.5, {
              alpha: 0.8,
            });
            this.pf.burst("ice", FX_COLOR.ice, bx, by, 5, { z: 0.45 });
            this.pf.burst("shard", color, bx, by, 3, { z: 0.4 });
          } else {
            this.skillFx.spawnSigil(bx, by, 0.6, "halo", color, 0.25, {
              alpha: 0.65,
            });
            this.pf.burst("spark", color, bx, by, 4, { z: 0.5 });
          }
          if (this.mode !== "playing") return;
          this.syncBulletSprite(b, dt);
          continue;
        }

        // 先归还弹体槽位，再结算爆炸/连锁/弹射等衍生效果
        this.deactivateBullet(b);
        if (aoeRadius > 0) {
          this.explode(
            bx,
            by,
            aoeRadius,
            baseDamage,
            color,
            critBonus,
            slowPct,
            slowDur,
            dotDps,
            dotDur,
            splashMul,
            hitId,
            impactStyle,
            dotSpread,
            sourceTag ?? "",
          );
        } else {
          const roll = this.rollPlayerDamage(
            baseDamage,
            critBonus,
            b.forceCrit,
          );
          const hitOpts = { sourceTag, sourceX: bx - vx, sourceY: by - vy };
          this.damageEnemy(bestEnemy, roll.amount, roll.crit, true, hitOpts);
          if (isSameActiveTarget(bestEnemy, hitId)) {
            this.applySlow(bestEnemy, slowPct, slowDur);
            this.applyDot(
              bestEnemy,
              dotDps,
              dotDur,
              dotSpread,
              0,
              0,
              0,
              sourceTag,
            );
          }
          this.spawnBurst(bx, by, color, 0.18, 0.7, 0.15, 0.5);
          if (impactStyle === "arrow-fan") {
            this.pf.burst("shard", color, bx, by, 3, {
              z: 0.5,
              angle: this.screenAngle(vx, vy),
              spread: 80,
            });
          } else {
            this.pf.burst("spark", color, bx, by, 3, { z: 0.55 });
          }
        }

        if (this.mode !== "playing") return;
        if (splitLeft > 0 && splitRange > 0) {
          const cands: { x: number; y: number; d: number }[] = [];
          for (const e of this.enemies) {
            if (!e.active || e.activationId === hitId) continue;
            const d = Math.hypot(e.x - bx, e.y - by);
            if (d <= splitRange + e.radius) cands.push({ x: e.x, y: e.y, d });
          }
          cands.sort((a, c) => a.d - c.d);
          for (const c of cands.slice(0, 2)) {
            const ang = Math.atan2(c.y - by, c.x - bx);
            this.spawnBullet(
              bx,
              by,
              ang,
              speed,
              baseDamage,
              radius,
              aoeRadius,
              color,
              critBonus,
              gainFocus,
              Math.min(1.2, BOUNCE_LIFE),
              slowPct,
              slowDur,
              dotDps,
              dotDur,
              visual,
              0,
              hitId,
              splashMul,
              bounceMul,
              0,
              motif,
              spin,
              impactStyle,
              dotSpread,
              sourceTag,
              forceCrit,
              false,
              0,
              splitLeft - 1,
              splitRange,
            );
          }
        }
        if (nextBounces >= 0) {
          this.chainExclude.length = 0;
          this.chainExclude.push(hitId);
          const next = findNearestUnvisitedTarget(
            bx,
            by,
            BOUNCE_RANGE,
            this.enemies,
            this.chainExclude,
            (en) => en.activationId,
          );
          if (next) {
            const ang = Math.atan2(next.y - by, next.x - bx);
            this.spawnBullet(
              bx,
              by,
              ang,
              speed,
              baseDamage * bounceMul * run.modifiers.bounceDmgMul,
              radius,
              aoeRadius,
              color,
              critBonus,
              gainFocus,
              BOUNCE_LIFE,
              slowPct,
              slowDur,
              dotDps,
              dotDur,
              visual,
              nextBounces,
              hitId,
              splashMul,
              bounceMul,
              0,
              motif,
              spin,
              impactStyle,
              dotSpread,
              sourceTag,
            );
          }
        }
        if (gainFocus) this.gainClassResource(22);
        if (this.mode !== "playing") return;
        this.tryChainLightning(bx, by, baseDamage, hitId);
        if (this.mode !== "playing") return;
        continue;
      }

      if (wallT >= 0) {
        firstProjectileBlockPoint(
          this.map,
          ox,
          oy,
          endX,
          endY,
          this.bulletWallScratch,
        );
        const bx = this.bulletWallScratch.x;
        const by = this.bulletWallScratch.y;
        const aoeRadius = b.aoeRadius;
        const baseDamage = b.baseDamage;
        const color = b.color;
        const critBonus = b.critBonus;
        const slowPct = b.slowPct;
        const slowDur = b.slowDur;
        const dotDps = b.dotDps;
        const dotDur = b.dotDur;
        const splashMul = b.splashDamageMul;
        const impactStyle = b.impactStyle;
        const dotSpread = b.dotSpreadRadius;
        const sourceTag = b.sourceTag ?? "";
        this.deactivateBullet(b);
        if (aoeRadius > 0) {
          this.explode(
            bx,
            by,
            aoeRadius,
            baseDamage,
            color,
            critBonus,
            slowPct,
            slowDur,
            dotDps,
            dotDur,
            splashMul,
            0,
            impactStyle,
            dotSpread,
            sourceTag,
          );
          if (this.mode !== "playing") return;
        }
        continue;
      }

      b.x = endX;
      b.y = endY;
      this.syncBulletSprite(b, dt);
    }
  }

  private syncBulletSprite(b: BulletEntity, dt: number): void {
    if (!b.sprite) return;
    if (b.spin !== 0) b.sprite.rotation += b.spin * dt;
    const s = toScreen(b.x, b.y, 0.55);
    let scale = b.baseScale || 1;
    if (this.art.isV2 && b.visual !== "arrow" && b.visual !== "swift-arrow") {
      // 弹体呼吸/翻涌：火球、法球、冰枪等随飞行轻微脉动，弱化单张静态图感
      const t = this.run?.time ?? 0;
      scale *= 1 + 0.055 * Math.sin(b.pulseSeed + t * 14);
    }
    b.sprite
      .setPosition(s.x, s.y)
      .setDepth(depthOf(b.x, b.y) + 0.45)
      .setScale(scale);
  }

  private deactivateBullet(b: BulletEntity): void {
    b.active = false;
    if (b.sprite) b.sprite.setVisible(false).setActive(false);
  }

  private spawnEnemyShot(
    x: number,
    y: number,
    vx: number,
    vy: number,
    damage: number,
    color: number,
    opts?: {
      kind?: EnemyShotKind;
      life?: number;
      radius?: number;
      burstDamage?: number;
      slowPct?: number;
      slowDuration?: number;
      pullDistance?: number;
      sourceId?: number;
    },
  ): void {
    const acq = acquireRecyclableSlot(this.enemyShots, (s) => s.life);
    if (!acq) return;
    const s = acq.slot;
    s.active = true;
    s.kind = opts?.kind ?? "orb";
    s.x = x;
    s.y = y;
    s.vx = vx;
    s.vy = vy;
    s.life = opts?.life ?? SPITTER_SHOT_LIFE;
    s.radius = opts?.radius ?? SPITTER_SHOT_RADIUS;
    s.damage = damage;
    s.sourceId = opts?.sourceId ?? 0;
    s.color = color;
    s.burstDamage = opts?.burstDamage ?? 0;
    s.slowPct = opts?.slowPct ?? 0;
    s.slowDuration = opts?.slowDuration ?? 0;
    s.pullDistance = opts?.pullDistance ?? 0;
    s.trailTimer = 0;
    s.phase = (Math.abs(x * 3.1 + y * 1.7) + s.sourceId * 0.13) % 6.283;
    let spr = s.sprite;
    if (!spr) {
      spr = this.add.image(0, 0, "fx-bullet").setOrigin(0.5, 0.5);
      s.sprite = spr;
    }
    const visual = enemyShotVisualSpec(s.kind, color, this.art.isV2);
    const hook = s.kind === "hook";
    const arrow = s.kind === "arrow";
    const dirScreen = worldDirToScreen(vx, vy);
    const rotation = arrow || hook ? Math.atan2(dirScreen.y, dirScreen.x) : 0;
    spr
      .setTexture(visual.key)
      .setBlendMode(
        visual.blendAdd ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL,
      )
      .setVisible(true)
      .setActive(true)
      .setTint(visual.tint)
      .setAlpha(1)
      .setRotation(rotation)
      .setScale(visual.scale);
    const pos = toScreen(x, y, 0.55);
    spr.setPosition(pos.x, pos.y).setDepth(depthOf(x, y) + 0.45);
    // 枪口闪光：按弹体家族给方向性爆发，玩家能立刻读出“谁开火了”
    const muzzlePreset =
      visual.trail === "ice"
        ? "ice"
        : visual.trail === "smoke"
          ? "smoke"
          : visual.trail === "ember"
            ? "ember"
            : "spark";
    const muzzleAngle = (Math.atan2(dirScreen.y, dirScreen.x) * 180) / Math.PI;
    this.pf.burst(muzzlePreset, color, x, y, 5, {
      z: 0.55,
      angle: muzzleAngle,
      spread: 40,
    });
    this.pf.burst("spark", visual.trailColor, x, y, 2, {
      z: 0.5,
      angle: muzzleAngle,
      spread: 25,
    });
  }

  private enemyShotImpactFx(s: EnemyShotEntity, strong: boolean): void {
    const visual = enemyShotVisualSpec(s.kind, s.color, this.art.isV2);
    const preset =
      visual.trail === "ice"
        ? "ice"
        : visual.trail === "smoke"
          ? "smoke"
          : visual.trail === "ember"
            ? "ember"
            : "spark";
    this.pf.burst(preset, visual.trailColor, s.x, s.y, strong ? 7 : 4, {
      z: 0.4,
    });
    if (
      s.kind === "boss-warden" ||
      s.kind === "boss-magma" ||
      s.kind === "boss-frost"
    ) {
      this.pf.burst("spark", 0xffe9a8, s.x, s.y, 3, { z: 0.4 });
    }
  }

  private updateEnemyShots(dt: number): void {
    const p = this.player;
    const run = this.run;
    this.frostBurstCount = 0;
    for (const s of this.enemyShots) {
      if (!s.active) continue;
      const ox = s.x;
      const oy = s.y;
      const endX = ox + s.vx * dt;
      const endY = oy + s.vy * dt;
      s.life -= dt;
      s.x = endX;
      s.y = endY;
      // 拖尾粒子：镜面/暗影/冰晶/Boss 元素弹各有不同质感
      s.trailTimer -= dt;
      if (s.trailTimer <= 0 && this.art.isV2) {
        s.trailTimer = 0.055;
        const visual = enemyShotVisualSpec(s.kind, s.color, true);
        if (visual.trail) {
          this.pf.emit(visual.trail, visual.trailColor, s.x, s.y, 0.52);
        }
      }

      const wallT = firstProjectileBlockT(this.map, ox, oy, endX, endY);
      let shieldT = Number.POSITIVE_INFINITY;
      if (run) {
        for (const o of this.orbitCasts) {
          if (!o.active || o.orbitBody !== "holy-cross") continue;
          const tHit = segmentCircleFirstHit(
            ox,
            oy,
            endX,
            endY,
            p.x,
            p.y,
            o.radius + 0.4 + s.radius,
          );
          if (tHit >= 0 && tHit < shieldT) shieldT = tHit;
        }
      }
      let decoyT = Number.POSITIVE_INFINITY;
      if (run && run.decoyTimer > 0) {
        const tHit = segmentCircleFirstHit(
          ox,
          oy,
          endX,
          endY,
          run.decoyX,
          run.decoyY,
          s.radius + 0.45,
        );
        if (tHit >= 0) decoyT = tHit;
      }
      const playerT = segmentCircleFirstHit(
        ox,
        oy,
        endX,
        endY,
        p.x,
        p.y,
        s.radius + p.radius,
      );

      const wallLimit = wallT >= 0 ? wallT + 1e-9 : Number.POSITIVE_INFINITY;
      if (wallT >= 0 && wallT <= Math.min(shieldT, decoyT, playerT)) {
        firstProjectileBlockPoint(
          this.map,
          ox,
          oy,
          endX,
          endY,
          this.shotWallScratch,
        );
        s.x = this.shotWallScratch.x;
        s.y = this.shotWallScratch.y;
        s.active = false;
        if (s.sprite) s.sprite.setVisible(false).setActive(false);
        this.enemyShotImpactFx(s, true);
        this.queueFrostBurst(s);
        continue;
      }
      if (shieldT < wallLimit && shieldT <= decoyT && shieldT <= playerT) {
        s.x = ox + (endX - ox) * shieldT;
        s.y = oy + (endY - oy) * shieldT;
        s.active = false;
        if (s.sprite) s.sprite.setVisible(false).setActive(false);
        this.enemyShotImpactFx(s, true);
        this.pf.burst("heal", FX_COLOR.holy, s.x, s.y, 4, { z: 0.35 });
        if (run && run.hp < run.maxHp) heal(run, run.maxHp * 0.01);
        continue;
      }
      if (decoyT < wallLimit && decoyT < playerT) {
        s.x = ox + (endX - ox) * decoyT;
        s.y = oy + (endY - oy) * decoyT;
        s.active = false;
        if (s.sprite) s.sprite.setVisible(false).setActive(false);
        this.enemyShotImpactFx(s, false);
        this.pf.burst("smoke", 0x6b2a8f, s.x, s.y, 4, { z: 0.3 });
        continue;
      }
      if (playerT >= 0 && playerT <= wallLimit) {
        s.x = ox + (endX - ox) * playerT;
        s.y = oy + (endY - oy) * playerT;
        s.active = false;
        if (s.sprite) s.sprite.setVisible(false).setActive(false);
        this.enemyShotImpactFx(s, true);
        const attacker = this.enemyByActivation(s.sourceId);
        const dealt = this.handlePlayerHit(s.damage, true, false, attacker);
        if (run && dealt && s.slowPct > 0) {
          applyPlayerSlow(run, s.slowPct, s.slowDuration, "skill");
        }
        if (dealt && s.kind === "hook" && this.mode === "playing") {
          // 铁链钩索命中：把玩家沿弹道反向拖回投掷者，途中受墙体阻挡
          hookPullDisplacement(
            s.vx,
            s.vy,
            s.pullDistance,
            this.hookPullScratch,
          );
          moveWithCollision(
            this.map,
            p,
            this.hookPullScratch.x,
            this.hookPullScratch.y,
          );
          this.spawnRing(p.x, p.y, 0xff4b5c, 1.0, 0.24, 0.75);
          this.pf.burst("shard", 0xff6b5a, p.x, p.y, 5, { z: 0.4 });
          this.cameras.main.shake(45, 0.003);
        }
        if (this.mode !== "playing") {
          this.frostBurstCount = 0;
          return;
        }
        continue;
      }
      if (s.life <= 0) {
        s.active = false;
        if (s.sprite) s.sprite.setVisible(false).setActive(false);
        this.enemyShotImpactFx(s, false);
        this.queueFrostBurst(s);
        continue;
      }
      if (s.sprite) {
        const pos = toScreen(s.x, s.y, 0.55);
        const visual = enemyShotVisualSpec(s.kind, s.color, this.art.isV2);
        if (this.art.isV2) {
          const spinSpeed =
            s.kind === "arrow" || s.kind === "hook"
              ? 0
              : s.kind === "shadow" || s.kind === "boss-warden"
                ? 5.5
                : s.kind === "boss-magma"
                  ? 2.2
                  : 1.6;
          if (spinSpeed > 0) s.phase += dt * spinSpeed;
          const pulse =
            s.kind === "arrow" || s.kind === "hook"
              ? 1
              : 0.94 + 0.1 * Math.sin((run?.time ?? 0) * 12 + s.phase);
          s.sprite
            .setPosition(pos.x, pos.y)
            .setDepth(depthOf(s.x, s.y) + 0.45)
            .setScale(visual.scale * pulse)
            .setRotation(
              s.kind === "arrow" || s.kind === "hook"
                ? s.sprite.rotation
                : s.phase,
            );
        } else {
          s.sprite.setPosition(pos.x, pos.y).setDepth(depthOf(s.x, s.y) + 0.45);
        }
      }
    }
    this.flushFrostBursts();
  }

  private queueFrostBurst(s: EnemyShotEntity): void {
    if (s.kind !== "frost-mother") return;
    if (this.frostBurstCount >= FROST_BURST_QUEUE_MAX) return;
    const q = this.frostBurstQueue[this.frostBurstCount];
    if (!q) return;
    q.x = s.x;
    q.y = s.y;
    q.baseVx = s.vx;
    q.baseVy = s.vy;
    q.damage = s.burstDamage;
    q.slowPct = s.slowPct;
    q.slowDuration = s.slowDuration;
    q.sourceId = s.sourceId;
    this.frostBurstCount++;
  }

  /** 在遍历弹体池结束后统一发射子晶，避免槽位复用导致漏更新或二次回收 */
  private flushFrostBursts(): void {
    const ab = getEnemy("frostcaster").ability;
    const count = ab?.count ?? 6;
    const speed = ab?.childProjSpeed ?? 3.8;
    const life = ab?.childProjLife ?? 2.0;
    for (let i = 0; i < this.frostBurstCount; i++) {
      const q = this.frostBurstQueue[i];
      if (!q) continue;
      this.pf.burst("shard", 0x9fe8ff, q.x, q.y, 8, { z: 0.5 });
      for (let k = 0; k < count; k++) {
        radialShotVelocity(
          q.baseVx,
          q.baseVy,
          k,
          count,
          speed,
          this.radialShotScratch,
        );
        this.spawnEnemyShot(
          q.x,
          q.y,
          this.radialShotScratch.x,
          this.radialShotScratch.y,
          q.damage,
          0x9fe4ff,
          {
            kind: "frost-child",
            life,
            radius: 0.16,
            slowPct: q.slowPct,
            slowDuration: q.slowDuration,
            sourceId: q.sourceId,
          },
        );
      }
    }
    if (this.frostBurstCount > 0) this.audio.sfx.skill("ice");
    this.frostBurstCount = 0;
  }

  private explode(
    x: number,
    y: number,
    radius: number,
    baseDamage: number,
    color: number,
    critBonus: number,
    slowPct = 0,
    slowDur = 0,
    dotDps = 0,
    dotDur = 0,
    splashMul = 1,
    primaryId = 0,
    impactStyle = "",
    dotSpreadRadius = 0,
    sourceKey = "",
  ): void {
    const run = this.run;
    if (!run) return;
    // 暗影爆破：坍缩前先把周围敌人向爆心吸拢，再结算爆炸伤害
    if (impactStyle === "void") {
      for (const e of this.enemies) {
        if (!e.active) continue;
        const dx = x - e.x;
        const dy = y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist > radius + 0.8 || dist < 0.05) continue;
        const pull = Math.min(0.75, Math.max(0, dist - 0.55));
        if (pull > 0.01) {
          moveWithCollision(
            this.map,
            e,
            (dx / dist) * pull,
            (dy / dist) * pull,
          );
        }
      }
    }
    let roll: { amount: number; crit: boolean } | null = null;
    const damageOpts = sourceKey
      ? { sourceTag: sourceKey, sourceX: x, sourceY: y }
      : { sourceX: x, sourceY: y };
    this.resolveEnemyTargets(
      (e) => Math.hypot(e.x - x, e.y - y) <= radius + e.radius,
      (e) => {
        const activationId = e.activationId;
        const r = (roll ??= this.rollPlayerDamage(baseDamage, critBonus));
        this.damageEnemy(
          e,
          r.amount *
            (primaryId > 0
              ? splashDamageRatio(e.activationId === primaryId, splashMul)
              : 1),
          r.crit,
          true,
          damageOpts,
        );
        if (!isSameActiveTarget(e, activationId)) return;
        this.applySlow(e, slowPct, slowDur);
        this.applyDot(e, dotDps, dotDur, dotSpreadRadius, 0, 0, 0, sourceKey);
      },
    );
    this.impactVfx.playImpact(x, y, radius, color, slowPct, impactStyle);
  }

  private handleStrikeImpact(s: SkillStrikeSlot): void {
    const run = this.run;
    if (!run) return;
    const def = getLearnableSkill(s.skillId);
    const executeThreshold = def?.executeThreshold ?? 0;
    const executeBonus = def?.executeBonusMul ?? 0;
    const spread = def?.dotSpreadRadius ?? 0;
    const vulnAmp = def?.vulnAmp ?? 0;
    const vulnDur = def?.vulnDur ?? 0;
    const damageOpts = { sourceTag: s.skillId };
    let roll: { amount: number; crit: boolean } | null = null;
    this.resolveEnemyTargets(
      (e) => Math.hypot(e.x - s.x, e.y - s.y) <= s.radius + e.radius,
      (e) => {
        const ratio =
          s.primaryId > 0
            ? splashDamageRatio(e.activationId === s.primaryId, s.splashMul)
            : 1;
        const executeMul = executeDamageMultiplier(
          e.hp,
          e.maxHp,
          executeThreshold,
          executeBonus,
        );
        const activationId = e.activationId;
        if (s.damage * ratio * executeMul > 0) {
          roll ??= this.rollPlayerDamage(
            s.damage,
            s.critBonus + ultCritBonus(run),
          );
          this.damageEnemy(
            e,
            roll.amount * ratio * executeMul,
            roll.crit,
            true,
            damageOpts,
          );
          if (!isSameActiveTarget(e, activationId)) return;
        }
        this.applySlow(e, s.slowPct, s.slowDur);
        this.applyDot(
          e,
          s.dotDps,
          s.dotDur,
          spread,
          vulnAmp,
          vulnDur,
          0,
          s.skillId,
        );
        if (def?.moveBleedMul && def.moveBleedDur) {
          e.moveBleedPerUnit = Math.max(
            e.moveBleedPerUnit,
            s.damage * def.moveBleedMul,
          );
          e.moveBleedTimer = Math.max(e.moveBleedTimer, def.moveBleedDur);
        }
      },
    );
    if (def?.groundDuration && def.groundDuration > 0) {
      const gRadius = s.radius * (def.groundRadiusMul ?? 1);
      if ((def.groundDamageMul ?? 0) > 0) {
        this.spawnZone(
          s.x,
          s.y,
          gRadius,
          def.groundDuration,
          0.5,
          s.damage * (def.groundDamageMul ?? 0),
          s.color,
          0,
          0.7,
          skillSigilTextureKey("fissure"),
          0,
          s.skillId,
        );
      }
      if ((def.groundHealPctPerSec ?? 0) > 0) {
        this.spawnZone(
          s.x,
          s.y,
          gRadius,
          def.groundDuration,
          0.25,
          0,
          s.color,
          0,
          0,
          skillSigilTextureKey("holy-seal"),
          def.groundHealPctPerSec ?? 0,
          s.skillId,
        );
      }
    }
    this.impactVfx.playImpact(
      s.x,
      s.y,
      s.radius,
      s.color,
      s.slowPct,
      s.impact || s.motif,
    );
    if (this.mode !== "playing") return;
    this.audio.sfx.hit(false);
  }

  /** 技能本体关联的命中/爆炸表现：不看图标也能从法印、坠落物、光柱、冰刺、毒爆等认出技能 */
  /** 尸爆卡：概率触发范围爆炸，带递归深度上限防止超大规模连环递归爆栈 */
  private tryCorpseExplosion(x: number, y: number): void {
    const run = this.run;
    if (!run) return;
    const chance = clampProcChance(run.modifiers.corpseExplosionChance);
    if (
      chance <= 0 ||
      this.corpseChainDepth >= MAX_CORPSE_CHAIN_DEPTH ||
      run.rng.next() >= chance
    )
      return;
    const damage =
      CORPSE_EXPLOSION_DAMAGE_BASE *
      run.modifiers.damageMul *
      run.modifiers.skillDmgMul;
    const radius = CORPSE_EXPLOSION_RADIUS * run.modifiers.areaMul;
    this.corpseChainDepth += 1;
    try {
      this.explode(
        x,
        y,
        radius,
        damage,
        FX_COLOR.fire,
        0,
        0,
        0,
        0,
        0,
        1,
        0,
        "",
        0,
        "corpse-blast",
      );
    } finally {
      this.corpseChainDepth -= 1;
    }
  }

  /** 连锁闪电卡：从命中点向外逐跳寻找最近未命中的敌人并折线连接 */
  private tryChainLightning(
    fromX: number,
    fromY: number,
    sourceDamage: number,
    sourceEnemyId = 0,
  ): void {
    const run = this.run;
    if (!run) return;
    const chance = clampProcChance(run.modifiers.chainLightningChance);
    if (chance <= 0 || run.rng.next() >= chance) return;

    const baseDamage =
      Math.max(
        sourceDamage * 0.7,
        CHAIN_LIGHTNING_BASE_DAMAGE * run.modifiers.damageMul,
      ) *
      run.modifiers.skillDmgMul *
      ultDamageMul(run);
    this.chainExclude.length = 0;
    if (sourceEnemyId) this.chainExclude.push(sourceEnemyId);
    let px = fromX;
    let py = fromY;
    let linked = 0;
    const chainDamageOpts = { sourceTag: "chain-lightning" };
    for (let hop = 0; hop < CHAIN_LIGHTNING_MAX_TARGETS; hop++) {
      const target = findNearestUnvisitedTarget(
        px,
        py,
        CHAIN_LIGHTNING_RANGE,
        this.enemies,
        this.chainExclude,
        (en) => en.activationId,
      );
      if (!target) break;
      this.chainExclude.push(target.activationId);
      this.addChainBolt(px, py, target.x, target.y);
      const tx = target.x;
      const ty = target.y;
      const roll = this.rollPlayerDamage(
        chainHopDamage(baseDamage, hop),
        ultCritBonus(run),
        false,
        false,
      );
      this.damageEnemy(target, roll.amount, roll.crit, false, chainDamageOpts);
      this.spawnBurst(tx, ty, 0x8fe8ff, 0.15, 0.65, 0.15, 0.6);
      this.pf.burst("spark", 0x9fe4ff, tx, ty, 4, { z: 0.5 });
      px = tx;
      py = ty;
      linked += 1;
    }
    if (linked > 0) {
      this.audio.sfx.skill("lightning");
    }
  }

  private addChainBolt(x1: number, y1: number, x2: number, y2: number): void {
    const slot = this.chainBolts[this.chainBoltCursor];
    this.chainBoltCursor = (this.chainBoltCursor + 1) % this.chainBolts.length;
    if (!slot) return;
    slot.active = true;
    slot.x1 = x1;
    slot.y1 = y1;
    slot.x2 = x2;
    slot.y2 = y2;
    slot.t = 0;
  }

  private spawnZone(
    x: number,
    y: number,
    radius: number,
    duration: number,
    tickInterval: number,
    damage: number,
    color: number,
    slowPct = 0,
    slowDuration = 0.7,
    decalTexture = "",
    healPctPerSec = 0,
    sourceTag?: string,
    followPlayer = false,
  ): boolean {
    // 满载时回收最快结束的区域，避免玩家大招被池上限静默吞掉
    const acq = acquireRecyclableSlot(this.zones, (z) => z.timeLeft);
    if (!acq) return false;
    const slot = acq.slot;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.timeLeft = duration;
    slot.tickInterval = tickInterval;
    slot.tickTimer = zoneFirstTickDelay(tickInterval);
    slot.damage = damage;
    slot.color = color;
    slot.slowPct = slowPct;
    slot.slowDuration = slowDuration;
    slot.healPctPerSec = healPctPerSec;
    slot.followPlayer = followPlayer;
    slot.sourceTag = sourceTag ?? this.damageTag;
    if (!slot.ring)
      slot.ring = this.add
        .image(0, 0, "fx-ring")
        .setOrigin(0.5, 0.5)
        .setDepth(-450);
    if (!slot.fill)
      slot.fill = this.add
        .image(0, 0, "fx-burst")
        .setOrigin(0.5, 0.5)
        .setDepth(-460);
    const s = toScreen(x, y, 0.02);
    const rs = ringScale(radius);
    slot.ring
      .setPosition(s.x, s.y)
      .setVisible(true)
      .setActive(true)
      .setTint(color)
      .setAlpha(0.8)
      .setScale(rs.x, rs.y);
    slot.fill
      .setPosition(s.x, s.y)
      .setVisible(true)
      .setActive(true)
      .setTint(color)
      .setAlpha(0.28)
      .setScale(rs.x * 0.96, rs.y * 0.96);
    if (!slot.decal)
      slot.decal = this.add
        .image(0, 0, "fx-sig-halo")
        .setOrigin(0.5, 0.5)
        .setDepth(-452)
        .setBlendMode(Phaser.BlendModes.ADD);
    if (decalTexture) {
      const drs = groundTextureScale(radius * 0.96, 256);
      slot.decal
        .setTexture(decalTexture)
        .setPosition(s.x, s.y)
        .setVisible(true)
        .setActive(true)
        .setTint(color)
        .setAlpha(0.58)
        .setRotation(0)
        .setScale(drs.x, drs.y);
    } else {
      slot.decal.setVisible(false).setActive(false);
    }
    this.pf.burst(slowPct > 0 ? "ice" : "heal", color, x, y, 12, { z: 0.25 });
    return true;
  }

  private updateZones(dt: number): void {
    const run = this.run;
    if (!run) return;
    for (const z of this.zones) {
      if (!z.active) continue;
      if (z.followPlayer) {
        z.x = this.player.x;
        z.y = this.player.y;
        const s = toScreen(z.x, z.y, 0.02);
        z.ring?.setPosition(s.x, s.y);
        z.fill?.setPosition(s.x, s.y);
        z.decal?.setPosition(s.x, s.y);
      }
      z.timeLeft -= dt;
      // 圣光池：站在区域内的玩家按秒回复生命
      if (
        z.healPctPerSec > 0 &&
        Math.hypot(this.player.x - z.x, this.player.y - z.y) <=
          z.radius + this.player.radius
      ) {
        heal(run, run.maxHp * z.healPctPerSec * dt);
      }
      z.tickTimer -= dt;
      if (z.tickTimer <= 0) {
        z.tickTimer += z.tickInterval;
        const isIce = z.slowPct > 0;
        const zonePreset = isIce
          ? "ice"
          : z.healPctPerSec > 0
            ? "heal"
            : "ember";
        for (let i = 0; i < 3; i++) {
          const ang = run.fxRng.range(0, Math.PI * 2);
          const rr = Math.sqrt(run.fxRng.next()) * z.radius;
          this.pf.burst(
            zonePreset,
            isIce ? FX_COLOR.ice : z.color,
            z.x + Math.cos(ang) * rr,
            z.y + Math.sin(ang) * rr,
            2,
            { z: 0.2 },
          );
        }
        if (z.damage > 0) {
          let roll: { amount: number; crit: boolean } | null = null;
          this.resolveEnemyTargets(
            (e) => Math.hypot(e.x - z.x, e.y - z.y) <= z.radius + e.radius,
            (e) => {
              roll ??= this.rollPlayerDamage(
                z.damage,
                ultCritBonus(run),
                false,
                false,
              );
              const activationId = e.activationId;
              this.damageEnemy(e, roll.amount, roll.crit, false, {
                sourceTag: z.sourceTag ?? "skill",
              });
              if (!isSameActiveTarget(e, activationId)) return;
              this.applySlow(e, z.slowPct, z.slowDuration);
            },
          );
        }
      }
      if (z.timeLeft <= 0) {
        z.active = false;
        if (z.ring) z.ring.setVisible(false).setActive(false);
        if (z.fill) z.fill.setVisible(false).setActive(false);
        if (z.decal) z.decal.setVisible(false).setActive(false);
      } else if (z.fill) {
        z.fill.setAlpha(0.2 + 0.08 * Math.sin(run.time * 9 + z.x));
        if (z.decal && z.decal.visible) {
          z.decal.setAlpha(0.48 + 0.12 * Math.sin(run.time * 6 + z.x));
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 金币 / 经验                                                          */
  /* ------------------------------------------------------------------ */

  private dropCoin(
    x: number,
    y: number,
    value: number,
    orb = false,
    healOrb = false,
    extraOrb: "frenzy" | "storm" | "" = "",
  ): void {
    const run = this.run;
    if (!run) return;
    const frenzyOrb = extraOrb === "frenzy";
    const stormOrb = extraOrb === "storm";
    let slot: CoinEntity | null = null;
    if (orb || healOrb || frenzyOrb || stormOrb) {
      slot = acquireSpecialOrbSlot(this.coins);
      if (!slot) return;
    } else {
      const acq = acquireCoinSlot(this.coins, x, y, isNormalCoinSlot);
      if (!acq) return;
      if (acq.merged) {
        // 池满时合并到最近普通金币：面值累加，经验与金币总额不因池上限丢失
        acq.slot.value += value;
        return;
      }
      slot = acq.slot;
    }
    const special = orb || healOrb || frenzyOrb || stormOrb;
    const ang = run.rng.range(0, Math.PI * 2);
    const sp = special ? 0.8 : run.rng.range(1.2, 2.8);
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = Math.cos(ang) * sp;
    slot.vy = Math.sin(ang) * sp;
    slot.value = value;
    slot.age = 0;
    slot.magnet = orb || frenzyOrb || stormOrb;
    slot.orb = orb;
    slot.healOrb = healOrb;
    slot.frenzyOrb = frenzyOrb;
    slot.stormOrb = stormOrb;
    let spr = slot.sprite;
    if (!spr) {
      spr = this.add.image(0, 0, "fx-coin").setOrigin(0.5, 0.5);
      slot.sprite = spr;
    }
    spr.setVisible(true).setActive(true).setAlpha(1).setFrame(0);
    if (healOrb) spr.setTint(0xff5d73);
    else if (orb) spr.setTint(0x7be0ff);
    else if (frenzyOrb) spr.setTint(0xffa63d);
    else if (stormOrb) spr.setTint(0xc77dff);
    else spr.clearTint();
    this.syncCoinSprite(slot);
  }

  private dropMagnetOrb(x: number, y: number): void {
    this.dropCoin(x, y, MAGNET_ORB_VALUE, true);
    this.spawnRing(x, y, FX_COLOR.ice, 0.9, 0.3, 0.55);
    this.pf.burst("spark", FX_COLOR.ice, x, y, 6, { z: 0.3 });
  }

  private dropHealOrb(x: number, y: number): void {
    this.dropCoin(x, y, 0, false, true);
    this.spawnRing(x, y, 0xff5d73, 0.9, 0.3, 0.55);
    this.pf.burst("heal", 0xff9fb0, x, y, 6, { z: 0.3 });
  }

  private dropBonusOrb(x: number, y: number, kind: "frenzy" | "storm"): void {
    const col = kind === "frenzy" ? 0xffa63d : 0xc77dff;
    this.dropCoin(x, y, 0, false, false, kind);
    this.spawnRing(x, y, col, 1.0, 0.32, 0.6);
    this.pf.burst("spark", col, x, y, 8, { z: 0.3 });
  }

  private syncCoinSprite(c: CoinEntity): void {
    const spr = c.sprite;
    if (!spr) return;
    const special = Boolean(c.orb || c.healOrb || c.frenzyOrb || c.stormOrb);
    const s = toScreen(c.x, c.y, special ? 0.3 : 0.18);
    const scale = special
      ? c.healOrb
        ? 1.5
        : 1.55
      : clamp(1 + Math.max(0, c.value - 1) * 0.08, 1, 1.65);
    spr
      .setPosition(s.x, s.y)
      .setDepth(depthOf(c.x, c.y) + 0.2)
      .setScale(scale);
  }

  private updateCoins(dt: number): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    const pickupRadius =
      BASE_PICKUP_RADIUS * run.modifiers.pickupMul * greedPickupMul(run);
    for (const c of this.coins) {
      if (!c.active) continue;
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.5) {
        this.collectCoin(c);
        if (this.mode !== "playing") return;
        continue;
      }
      if (shouldAttractCoin(c, d, pickupRadius)) c.magnet = true;
      if (c.magnet) {
        const fast = Boolean(c.orb || c.healOrb || c.frenzyOrb || c.stormOrb);
        const cur = Math.hypot(c.vx, c.vy);
        const speed = Math.min(fast ? 19 : 13, cur + (fast ? 42 : 30) * dt);
        c.vx = (dx / d) * speed;
        c.vy = (dy / d) * speed;
      } else {
        const decay = Math.exp(-6 * dt);
        c.vx *= decay;
        c.vy *= decay;
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.age += dt;
      this.syncCoinSprite(c);
      // 0x72 金币 4 帧旋转动画；特殊宝珠微闪区分普通金币
      const special = Boolean(c.orb || c.healOrb || c.frenzyOrb || c.stormOrb);
      c.sprite?.setFrame(Math.floor(c.age * (special ? 12 : 8)) % 4);
      if (special) c.sprite?.setAlpha(0.82 + 0.18 * Math.sin(c.age * 14));
    }
  }

  private collectCoin(c: CoinEntity): void {
    const run = this.run;
    if (!run) return;
    const wasOrb = c.orb;
    const wasHealOrb = c.healOrb;
    const wasFrenzy = Boolean(c.frenzyOrb);
    const wasStorm = Boolean(c.stormOrb);
    c.active = false;
    if (c.sprite) c.sprite.setVisible(false).setActive(false);
    if (wasFrenzy) {
      run.frenzyTimer = Math.max(run.frenzyTimer, FRENZY_ORB_DURATION);
      this.audio.sfx.cardPick();
      this.spawnRing(this.player.x, this.player.y, 0xffa63d, 2.6, 0.4, 0.75);
      this.pf.burst("ember", 0xffa63d, this.player.x, this.player.y, 14, {
        z: 0.35,
      });
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.5,
        "狂热！",
        "#ffb04d",
      );
      this.syncHud();
      return;
    }
    if (wasStorm) {
      this.triggerStormOrb();
      if (this.mode !== "playing") return;
      this.syncHud();
      return;
    }
    if (wasHealOrb) {
      const before = run.hp;
      heal(run, run.maxHp * HEAL_ORB_HEAL_PCT);
      const healed = Math.round(run.hp - before);
      this.audio.sfx.pickup();
      this.spawnBurst(c.x, c.y, 0xff5d73, 0.15, 0.7, 0.14, 0.5);
      this.spawnRing(this.player.x, this.player.y, 0xff5d73, 1.5, 0.3, 0.5);
      this.pf.burst("heal", 0xff9fb0, this.player.x, this.player.y, 8, {
        z: 0.3,
      });
      if (healed > 0)
        this.spawnFloatLabel(
          this.player.x,
          this.player.y - 0.4,
          `+${healed}`,
          "#7dffa8",
        );
      this.syncHud();
      return;
    }
    const bonus = comboBonus(run);
    const coinValue = c.value * bonus;
    run.gold += coinValue;
    const greedProc = relicOnCoinPicked(run, coinValue);
    const gained = addXp(run, coinValue);
    this.audio.sfx.pickup();
    this.spawnBurst(c.x, c.y, 0xf6cf5c, 0.15, 0.6, 0.14, 0.5);
    this.pf.burst("spark", FX_COLOR.gold, c.x, c.y, 3, { z: 0.25 });
    if (wasOrb) {
      magnetizeAllCoins(this.coins);
      this.spawnRing(this.player.x, this.player.y, FX_COLOR.ice, 5, 0.45, 0.55);
      this.pf.burst("spark", FX_COLOR.ice, c.x, c.y, 12, { z: 0.35 });
      if (hasRelic(run, "magnet-core")) this.triggerMagnetCore();
    }
    if (greedProc) {
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.4,
        "魔像充能·必暴",
        "#ffd75e",
      );
    }
    if (this.mode !== "playing") return;
    if (
      (gained > 0 && run.pendingLevelUps > 0) ||
      run.pendingChestTiers.length > 0
    ) {
      this.openNextLevelUp();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 升级四选一与重抽                                                     */
  /* ------------------------------------------------------------------ */

  private openNextLevelUp(): void {
    const run = this.run;
    if (!run) return;
    const prompt = peekNextRewardPrompt(run);
    if (prompt.type === "chest") {
      const tier = run.pendingChestTiers.shift() ?? prompt.tier;
      this.openChestChoice(tier);
      return;
    }
    if (prompt.type === "bossClear") {
      this.resetStick();
      this.inChestChoice = false;
      this.pendingChestOffers.clear();
      this.chestChoiceLabels = {};
      this.offeredCards = [];
      this.mode = "levelup";
      this.audio.setMode("levelup");
      this.ui.hideLevelUp();
      this.ui.showBossClear();
      return;
    }
    if (prompt.type === "none") {
      this.resetStick();
      this.inChestChoice = false;
      this.mode = "playing";
      this.audio.setMode("playing");
      run.invuln = Math.max(run.invuln, BALANCE.scene.rewardResumeInvuln);
      this.ui.hideLevelUp();
      this.syncHud();
      return;
    }
    run.pendingLevelUps -= 1;
    // 连续升多级时按到达顺序还原本次选卡对应的角色等级（例如 Lv.4 前有 2 次待选，本次为 Lv.3）
    const pickLevel = run.level - run.pendingLevelUps;
    this.currentLevelUpLevel = pickLevel;
    this.resetStick();
    this.mode = "levelup";
    this.audio.setMode("levelup");
    this.audio.sfx.levelUp();
    this.pf.burst("ember", FX_COLOR.gold, this.player.x, this.player.y, 14, {
      z: 0.3,
    });
    this.inChestChoice = false;
    this.pendingChestOffers.clear();
    this.chestChoiceLabels = {};
    this.offeredCards = rollCards(run, run.rng, MAX_LEVELUP_CHOICES, pickLevel);
    this.ui.showLevelUp(
      this.offeredCards,
      pickLevel,
      run.cardStacks,
      run.rerollsLeft,
      undefined,
      undefined,
      this.offeredCards.length > 1,
    );
    this.syncHud();
  }

  private onReroll(): void {
    const run = this.run;
    if (!run || this.mode !== "levelup" || this.inChestChoice) return;
    if (this.offeredCards.length <= 1 || !spendReroll(run)) {
      // 仅剩 1 张候选时不允许重抽（不扣次数）；防御性重绘解锁 UI picked 标记
      this.ui.showLevelUp(
        this.offeredCards,
        this.currentLevelUpLevel,
        run.cardStacks,
        run.rerollsLeft,
        undefined,
        undefined,
        this.offeredCards.length > 1,
      );
      return;
    }
    this.offeredCards = rollCards(
      run,
      run.rng,
      MAX_LEVELUP_CHOICES,
      this.currentLevelUpLevel,
    );
    this.audio.sfx.uiClick();
    this.ui.showLevelUp(
      this.offeredCards,
      this.currentLevelUpLevel,
      run.cardStacks,
      run.rerollsLeft,
      undefined,
      undefined,
      this.offeredCards.length > 1,
    );
  }

  private onPickCard(cardId: string): void {
    const run = this.run;
    if (!run || this.mode !== "levelup") return;
    if (!this.offeredCards.some((c) => c.id === cardId)) return;
    if (this.inChestChoice) {
      const offer = this.pendingChestOffers.get(cardId);
      if (!offer) return;
      this.inChestChoice = false;
      this.pendingChestOffers.clear();
      this.chestChoiceLabels = {};
      if (offer.kind === "chest-card") this.applyChestCardOffer(offer.cardId);
      else this.applyRelicOffer(offer);
      this.audio.sfx.cardPick();
      this.offeredCards = [];
      this.ui.hideLevelUp();
      this.syncHud();
      this.openNextLevelUp();
      return;
    }
    pickCard(run, cardId);
    this.audio.sfx.cardPick();
    this.offeredCards = [];
    this.ui.hideLevelUp();
    this.syncHud();
    this.openNextLevelUp();
  }

  /* ------------------------------------------------------------------ */
  /* 受伤与死亡                                                           */
  /* ------------------------------------------------------------------ */

  /**
   * 玩家受到一次「可闪避」的攻击（敌人接触、爆炸等）：
   * 无敌帧内先看是否处于冲刺完美闪避窗口，否则照常扣血。
   */
  /** 按 activationId 定位仍存活的攻击者（用于武僧大招反震） */
  private enemyByActivation(activationId: number): EnemyEntity | null {
    if (activationId <= 0) return null;
    for (const e of this.enemies) {
      if (e.active && e.activationId === activationId) return e;
    }
    return null;
  }

  private handlePlayerHit(
    raw: number,
    refreshInvuln: boolean,
    melee = false,
    attacker: EnemyEntity | null = null,
  ): boolean {
    const run = this.run;
    if (!run || this.mode !== "playing") return false;
    if (isUltInvulnerable(run)) return false;
    if (run.invuln > 0) {
      if (run.perfectDodgeArmed) this.triggerPerfectDodge();
      return false;
    }
    // 烟幕刃爆闪避 / 烟雾弹隐身结束后的近战闪避：按概率完全避开本次伤害
    const evaded =
      rollEvasion(run, run.rng) || (melee && rollMeleeEvasion(run, run.rng));
    if (evaded) {
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.35,
        "闪避!",
        "#c4b5fd",
      );
      this.pf.burst("smoke", 0x9d8cff, this.player.x, this.player.y, 4, {
        z: 0.35,
      });
      return false;
    }
    return this.hurtPlayer(raw, refreshInvuln, attacker);
  }

  private triggerPerfectDodge(): void {
    const run = this.run;
    if (!run) return;
    const res = resolvePerfectDodge(run);
    if (!res) return;
    this.gainClassResource(res.resourceGain);
    if (this.mode !== "playing") return;
    this.audio.sfx.perfectDodge();
    this.spawnRing(this.player.x, this.player.y, 0x7be0ff, 1.5, 0.26, 0.8);
    this.spawnBurst(
      this.player.x,
      this.player.y,
      0x7be0ff,
      0.3,
      1.5,
      0.22,
      0.65,
    );
    this.pf.burst("spark", 0x7be0ff, this.player.x, this.player.y, 10, {
      z: 0.4,
    });
    this.spawnFloatLabel(
      this.player.x,
      this.player.y - 0.35,
      "完美闪避!",
      "#7be0ff",
    );
    this.cameras.main.shake(50, 0.003);
    this.syncHud();
  }

  private hurtPlayer(
    raw: number,
    refreshInvuln: boolean,
    attacker: EnemyEntity | null = null,
  ): boolean {
    const run = this.run;
    if (!run || this.mode !== "playing") return false;
    if (noteClassSkillPlayerHit(run) && run.classSkillTimer > 0) {
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.45,
        "唤醒效果减半",
        "#9fb4de",
      );
    }
    const before = run.hp + run.shield;
    const boon = this.playerTerrainBoon();
    const hpLost = applyDamage(run, raw * boon.damageTakenMul);
    if (refreshInvuln) {
      run.invuln = Math.max(run.invuln, BALANCE.scene.hitInvulnDuration);
    }
    const after = run.hp + run.shield;
    // 大地护盾只在本击未致死时消耗层数并回复；致命一击不触发，避免治疗复活或免死后白嫖层数
    if (refreshInvuln && run.hp > 0 && hasEarthShield(run)) {
      const res = consumeEarthShieldOnHit(run);
      if (res) {
        this.pf.burst("heal", 0xf4d37e, this.player.x, this.player.y, 7, {
          z: 0.35,
        });
        this.spawnFloatLabel(
          this.player.x,
          this.player.y - 0.45,
          res.chargesLeft > 0
            ? `大地护盾 +${Math.round(res.healed)} (${res.chargesLeft})`
            : `大地护盾碎裂 +${Math.round(res.healed)}`,
          "#c8e6a0",
        );
      }
    }
    if (after < before) {
      // 武僧大招「烈酒豪饮」引导期间：按实际承伤（扣血 + 护盾吸收）的 50% 反震攻击者
      const received = before - after;
      const reflect = monkUltReflectDamage(run, received);
      if (reflect > 0 && run.hp > 0 && attacker && attacker.active) {
        const attackerActivation = attacker.activationId;
        const ax = attacker.x;
        const ay = attacker.y;
        this.reflectDamageOpts.sourceX = this.player.x;
        this.reflectDamageOpts.sourceY = this.player.y;
        this.damageEnemy(
          attacker,
          reflect,
          false,
          true,
          this.reflectDamageOpts,
        );
        if (isSameActiveTarget(attacker, attackerActivation)) {
          this.spawnRing(ax, ay, 0xf4d37e, 1.0, 0.22, 0.78);
          this.pf.burst("spark", 0xf4d37e, ax, ay, 6, { z: 0.45 });
          this.spawnFloatLabel(ax, ay - 0.45, "反震!", "#f4d37e");
        }
      }
      const stanceReflect = damageReflectAmount(run, received);
      if (stanceReflect > 0 && run.hp > 0 && attacker && attacker.active) {
        const attackerActivation = attacker.activationId;
        const ax = attacker.x;
        const ay = attacker.y;
        this.reflectDamageOpts.sourceTag = "sword-fall";
        this.reflectDamageOpts.sourceX = this.player.x;
        this.reflectDamageOpts.sourceY = this.player.y;
        this.damageEnemy(
          attacker,
          stanceReflect,
          false,
          true,
          this.reflectDamageOpts,
        );
        if (isSameActiveTarget(attacker, attackerActivation)) {
          this.spawnRing(ax, ay, 0xffd27a, 1.1, 0.24, 0.8);
          this.pf.burst("spark", 0xffd27a, ax, ay, 7, { z: 0.45 });
          this.spawnFloatLabel(ax, ay - 0.45, "盾反!", "#ffd27a");
        }
      }
      this.audio.sfx.hurt();
      this.cameras.main.shake(70, 0.004, true);
      // 受击屏幕边缘暗红闪烁 + 方向性血花，混战中能立刻判断来袭方向
      this.cameras.main.flash(80, 96, 10, 16, false);
      const hurtAngle =
        attacker && attacker.active
          ? this.screenAngle(
              this.player.x - attacker.x,
              this.player.y - attacker.y,
            )
          : undefined;
      this.pf.burst("spark", 0xff6b5a, this.player.x, this.player.y, 5, {
        z: 0.4,
        angle: hurtAngle,
        spread: 70,
      });
      this.spawnBurst(
        this.player.x,
        this.player.y,
        0xff6b5a,
        0.3,
        1.1,
        0.22,
        0.6,
      );
      this.pf.burst("shard", FX_COLOR.blood, this.player.x, this.player.y, 4, {
        z: 0.35,
      });
      if (run.classDef.resource.kind === "rage" && run.hp > 0)
        this.gainClassResource(rageFromDamageTaken(hpLost, run.maxHp));
      if (run.hp > 0) {
        relicOnPlayerDamaged(run);
        if (run.modifiers.bloodCrazeDuration > 0) {
          run.bloodCrazeTimer = Math.max(
            run.bloodCrazeTimer,
            run.modifiers.bloodCrazeDuration,
          );
        }
        if (trySecondWind(run)) {
          const radius = run.modifiers.secondWindSlowRadius;
          const slowPct = run.modifiers.secondWindSlowPct;
          const slowDur = run.modifiers.secondWindSlowDuration;
          if (radius > 0 && slowPct > 0 && slowDur > 0) {
            this.resolveEnemyTargets(
              (e) =>
                Math.hypot(e.x - this.player.x, e.y - this.player.y) <=
                radius + e.radius,
              (e) => this.applySlow(e, slowPct, slowDur),
            );
          }
          this.spawnRing(
            this.player.x,
            this.player.y,
            0x8fe0c0,
            Math.max(1.5, radius),
            0.32,
            0.78,
          );
          this.pf.burst("heal", 0x8fe0c0, this.player.x, this.player.y, 12, {
            z: 0.35,
          });
          this.spawnFloatLabel(
            this.player.x,
            this.player.y - 0.5,
            "复苏之风！",
            "#8fe0c0",
          );
        }
        if (
          run.modifiers.reckoningChance > 0 &&
          tryReckoningProc(run, run.rng.next())
        ) {
          this.spawnFloatLabel(
            this.player.x,
            this.player.y - 0.35,
            "清算!",
            "#ffe9a8",
          );
        }
      }
    }
    if (run.hp <= 0 && trySpiritOfRedemption(run)) {
      this.spawnRing(this.player.x, this.player.y, 0xffe9a8, 4.2, 0.5, 0.85);
      this.pf.burst("heal", 0xffe9a8, this.player.x, this.player.y, 18, {
        z: 0.4,
      });
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.6,
        "救赎之魂！",
        "#ffe9a8",
      );
      this.audio.sfx.levelUp();
      this.syncHud();
      return after < before;
    }
    if (run.hp <= 0 && tryArdentDefender(run)) {
      this.spawnRing(this.player.x, this.player.y, 0xffb347, 4.2, 0.5, 0.85);
      this.pf.burst("ember", 0xffb347, this.player.x, this.player.y, 18, {
        z: 0.4,
      });
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.6,
        "炽热防御者！",
        "#ffb347",
      );
      this.audio.sfx.levelUp();
      this.syncHud();
      return after < before;
    }
    if (run.hp <= 0 && tryImmortalSigil(run, () => run.rng.next())) {
      this.spawnRing(this.player.x, this.player.y, 0xffe9a8, 4.2, 0.5, 0.85);
      this.pf.burst("heal", 0xffe9a8, this.player.x, this.player.y, 18, {
        z: 0.4,
      });
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.6,
        "不朽庇护！",
        "#ffe9a8",
      );
      this.audio.sfx.levelUp();
      this.syncHud();
      return after < before;
    }
    if (run.hp <= 0) this.die();
    return after < before;
  }

  private onBossClearChoice(continueEndless: boolean): void {
    const run = this.run;
    if (!run || !run.bossClearPending || this.mode !== "levelup") return;
    run.bossClearPending = false;
    this.ui.hideBossClear();
    if (continueEndless) {
      run.endlessMode = true;
      run.victory = false;
      run.invuln = Math.max(run.invuln, BALANCE.scene.bossClearResumeInvuln);
      this.bossTimer = BOSS_ENDLESS_INTERVAL;
      this.mode = "playing";
      this.resetStick();
      this.audio.setMode("playing");
      this.syncHud();
      return;
    }
    run.victory = true;
    this.die();
  }

  private die(): void {
    const run = this.run;
    if (!run) return;
    const victory = Boolean(run.victory);
    this.mode = "dead";
    run.ultTimer = 0;
    run.ultPulseTimer = 0;
    run.channelTimer = 0;
    run.classSkillTimer = 0;
    run.classSkillHalvedTimer = 0;
    run.classSkillCharges = 0;
    run.dashGuardTimer = 0;
    this.dashTimer = 0;
    this.weaponTrail?.clear();
    this.resetStick();
    this.audio.setMode("dead");
    this.audio.sfx.defeat();
    this.playerSprite.setAlpha(0.35);
    const metaInput = {
      classId: run.classDef.id,
      goldEarned: run.gold,
      time: run.time,
      kills: run.kills,
      bossKills: run.bossKills,
      victory,
    };
    const walletGained = walletGoldForRun(metaInput);
    this.meta = applyRunResultToMeta(this.meta, metaInput);
    const metaSaved = persistMetaSave(this.meta, browserMetaStorage());
    this.ui.updateMetaSummary(formatMetaSummary(this.meta));
    const breakdown = damageBreakdown(
      run.damageStats,
      (tag) => this.damageSourceLabel(tag),
      6,
    ).map((item) => ({
      label: item.label,
      damage: Math.round(item.damage),
      pct: item.pct,
    }));
    this.ui.showGameOver({
      classDef: run.classDef,
      time: run.time,
      level: run.level,
      kills: run.kills,
      gold: run.gold,
      comboBest: run.comboBest,
      perfectDodges: run.perfectDodgeCount,
      seed: run.seed,
      mapName: this.map.name,
      victory,
      bossKills: run.bossKills,
      walletGained,
      walletTotal: this.meta.walletGold,
      totalHealed: run.totalHealed,
      peakDps: run.damageStats.peakDps,
      damageBreakdown: breakdown,
      metaSaved,
    });
  }

  /* ------------------------------------------------------------------ */
  /* 特效                                                                 */
  /* ------------------------------------------------------------------ */

  private spawnRing(
    x: number,
    y: number,
    color: number,
    radius: number,
    dur: number,
    alpha: number,
  ): void {
    const slot = this.rings.find((r) => !r.active);
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.t = 0;
    slot.dur = dur;
    slot.radius = radius;
    slot.fromMul = 0.35;
    slot.color = color;
    slot.alpha = alpha;
    let spr = slot.sprite;
    if (!spr) {
      spr = this.add.image(0, 0, "fx-ring").setOrigin(0.5, 0.5).setDepth(-400);
      slot.sprite = spr;
    }
    const s = toScreen(x, y, 0.03);
    const rs = ringScale(radius * slot.fromMul);
    spr
      .setPosition(s.x, s.y)
      .setVisible(true)
      .setActive(true)
      .setTint(color)
      .setAlpha(alpha)
      .setScale(rs.x, rs.y);
  }

  private spawnBurst(
    x: number,
    y: number,
    color: number,
    fromRadius: number,
    radius: number,
    dur: number,
    alpha: number,
  ): void {
    const slot = this.bursts.find((b) => !b.active);
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.t = 0;
    slot.dur = dur;
    slot.fromRadius = fromRadius;
    slot.radius = radius;
    slot.color = color;
    slot.alpha = alpha;
    let spr = slot.sprite;
    if (!spr) {
      spr = this.add.image(0, 0, "fx-burst").setOrigin(0.5, 0.5);
      slot.sprite = spr;
    }
    const s = toScreen(x, y, 0.25);
    const rs = ringScale(fromRadius);
    spr
      .setPosition(s.x, s.y)
      .setDepth(depthOf(x, y) + 0.4)
      .setVisible(true)
      .setActive(true)
      .setTint(color)
      .setAlpha(alpha)
      .setScale(rs.x, rs.y);
  }

  /** 主题氛围：写入 CSS 暗角色变量与 body 主题标记（遮罩层零运行时对象） */
  private applyThemeAtmosphere(theme: MapTheme): void {
    document.documentElement.style.setProperty(
      "--theme-vignette",
      groundPaletteFor(theme).vignette,
    );
    document.body.dataset.theme = theme;
  }

  /** 玩家所在格附近的特殊地形动态光斑：换格时才重建映射，避免每帧扫描全图 */
  private refreshTerrainFx(): void {
    const ptx = Math.floor(this.player.x);
    const pty = Math.floor(this.player.y);
    const key = `${ptx},${pty}`;
    if (key === this.terrainGlowKey) return;
    this.terrainGlowKey = key;
    for (const g of this.terrainGlows) {
      g.active = false;
      if (g.sprite) g.sprite.setVisible(false).setActive(false);
    }
    let next = 0;
    const inf = this.map.mode === "infinite";
    const minTx = inf
      ? ptx - TERRAIN_GLOW_RADIUS
      : Math.max(0, ptx - TERRAIN_GLOW_RADIUS);
    const maxTx = inf
      ? ptx + TERRAIN_GLOW_RADIUS
      : Math.min(this.map.w - 1, ptx + TERRAIN_GLOW_RADIUS);
    const minTy = inf
      ? pty - TERRAIN_GLOW_RADIUS
      : Math.max(0, pty - TERRAIN_GLOW_RADIUS);
    const maxTy = inf
      ? pty + TERRAIN_GLOW_RADIUS
      : Math.min(this.map.h - 1, pty + TERRAIN_GLOW_RADIUS);
    for (let ty = minTy; ty <= maxTy && next < this.terrainGlows.length; ty++) {
      for (
        let tx = minTx;
        tx <= maxTx && next < this.terrainGlows.length;
        tx++
      ) {
        const kind = tileAt(this.map, tx, ty);
        const sample = terrainGlowSampleFor(
          this.map.theme,
          kind,
          tileHash(tx, ty, this.map.mapSeed),
        );
        if (!sample) continue;
        const g = this.terrainGlows[next++];
        g.active = true;
        g.kind = kind;
        g.texture = sample.texture;
        g.additive = sample.additive;
        g.color = sample.color;
        g.speed = sample.speed;
        g.baseAlpha = sample.baseAlpha;
        g.phase = sample.phase;
        const s = toScreen(tx + 0.5, ty + 0.5, 0.02);
        g.sx = s.x;
        g.sy = s.y;
        const rs = ringScale(sample.radius * sample.scaleMul);
        const src = this.textures.get(sample.texture).getSourceImage() as {
          width?: number;
          height?: number;
        };
        const tw = Math.max(1, src.width ?? 128);
        const th = Math.max(1, src.height ?? 128);
        g.scaleX = (rs.x * 128) / tw;
        g.scaleY = (rs.y * 128) / th;
        let spr = g.sprite;
        if (!spr) {
          spr = this.add.image(0, 0, sample.texture).setOrigin(0.5, 0.5);
          g.sprite = spr;
        }
        spr
          .setTexture(sample.texture)
          .setBlendMode(
            sample.additive ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL,
          )
          .setDepth(-920)
          .setPosition(s.x, s.y)
          .setVisible(true)
          .setActive(true)
          .setTint(sample.color)
          .setAlpha(sample.baseAlpha)
          .setScale(g.scaleX, g.scaleY);
      }
    }
  }

  private updateTerrainFx(t: number): void {
    const active = this.terrainEvent.active;
    const activeTile =
      active && isTileTerrainEvent(active)
        ? (TERRAIN_EVENT_DEFS[active].hazardTile ?? null)
        : null;
    for (const g of this.terrainGlows) {
      if (!g.active || !g.sprite) continue;
      const boosted = activeTile !== null && g.kind === activeTile;
      const speed = boosted ? g.speed * 1.9 : g.speed;
      const wave = Math.sin(t * speed + g.phase);
      const scaleAmp = boosted ? 0.14 : 0.07;
      g.sprite
        .setAlpha(terrainGlowAlpha(g.baseAlpha, wave, boosted))
        .setScale(
          g.scaleX * (0.93 + scaleAmp * wave),
          g.scaleY * (0.93 + scaleAmp * wave),
        );
    }
  }

  /** 踩踏地面反馈：按移动距离节流，在玩家脚下按地形发 1–2 枚轻量粒子（固定池） */
  private updateGroundFootsteps(dt: number): void {
    this.groundStepTimer -= dt;
    if (this.groundStepTimer > 0) return;
    const p = this.player;
    const dx = p.x - this.groundStepX;
    const dy = p.y - this.groundStepY;
    if (dx * dx + dy * dy < 0.0009) return;
    this.groundStepX = p.x;
    this.groundStepY = p.y;
    this.groundStepTimer = BALANCE.scene.groundFootstepInterval;
    if (this.art.fxLow) return;
    const kind = tileAt(this.map, Math.floor(p.x), Math.floor(p.y));
    const fx = groundStepFxFor(this.map.theme, kind);
    if (!fx) return;
    this.pf.burst(fx.preset, fx.color, p.x, p.y, fx.count, { z: 0.12 });
  }

  /** 大型怪（size === "large"）与精英头顶血条：单个 Graphics 每帧重绘，避免为每只怪建对象 */
  private updateEnemyBars(): void {
    const g = this.enemyBars;
    g.clear();
    for (const e of this.enemies) {
      if (!e.active) continue;
      if (e.bossKind) continue;
      const supportBar = e.def.role === "medic" || e.def.role === "necro";
      if (e.def.size !== "large" && !e.elite && !supportBar) continue;
      const s = toScreen(e.x, e.y, e.miniBoss ? 1.85 : 1.25);
      const w = e.miniBoss ? 68 : 34;
      const h = e.miniBoss ? 6 : 4;
      const x = s.x - w / 2;
      const y = s.y - h / 2;
      g.fillStyle(0x000000, 0.7);
      g.fillRect(x - 1, y - 1, w + 2, h + 2);
      g.fillStyle(0x3a1618, 1);
      g.fillRect(x, y, w, h);
      const pct = clamp(e.hp / Math.max(1, e.maxHp), 0, 1);
      g.fillStyle(e.elite ? 0xffd75e : 0xe0564f, 1);
      g.fillRect(x, y, w * pct, h);
    }
    // 地面预警统一画在近地深度层，不再压住角色立牌；顶层只保留血条/闪电链/暗影鞭笞
    const gg = this.enemyGroundWarnings;
    gg.clear();
    this.drawEnemyGroundWarnings(gg);
    this.drawFieldHazards(gg);
    this.drawChainBolts(g);
    this.drawShadowWhips(g);
  }

  private drawEnemyGroundWarnings(g: Phaser.GameObjects.Graphics): void {
    const time = this.run?.time ?? 0;
    // 冲锋蛮兵：带进度填充与箭头的蓄力通道
    for (const e of this.enemies) {
      if (!e.active || e.def.role !== "charger" || e.phase !== "windup")
        continue;
      const dur = 0.55;
      const p = clamp(1 - e.aiTimer / dur, 0, 1);
      const from = toScreen(e.x, e.y, 0.06);
      const to = toScreen(
        e.x + e.aiDirX * CHARGER_TRIGGER_DIST,
        e.y + e.aiDirY * CHARGER_TRIGGER_DIST,
        0.06,
      );
      g.lineStyle(22, ENEMY_WARN.base, 0.35);
      g.beginPath();
      g.moveTo(from.x, from.y);
      g.lineTo(to.x, to.y);
      g.strokePath();
      g.lineStyle(6, ENEMY_WARN.fill, 0.55);
      g.beginPath();
      g.moveTo(from.x, from.y);
      g.lineTo(from.x + (to.x - from.x) * p, from.y + (to.y - from.y) * p);
      g.strokePath();
      g.lineStyle(2, ENEMY_WARN.edge, 0.55 + 0.35 * p);
      g.beginPath();
      g.moveTo(from.x, from.y);
      g.lineTo(to.x, to.y);
      g.strokePath();
      this.drawWarningChevrons(g, from.x, from.y, to.x, to.y, p, time);
    }
    // Boss：专属元素色外环 + 统一赤红警示描边；蓄力时显示冲锋通道
    for (const e of this.enemies) {
      if (!e.active || !e.bossKind) continue;
      const visual = bossVisualSpec(e.bossKind);
      const gs = toScreen(e.x, e.y, 0.04);
      const rs = ringScale(e.radius * 1.5);
      g.fillStyle(ENEMY_WARN.base, 0.22);
      g.fillEllipse(gs.x, gs.y, rs.x * 128, rs.y * 128);
      g.lineStyle(5, visual.warnColor, 0.4);
      g.strokeEllipse(gs.x, gs.y, rs.x * 128, rs.y * 128);
      g.lineStyle(2, ENEMY_WARN.hot, 0.75);
      g.strokeEllipse(gs.x, gs.y, rs.x * 122, rs.y * 122);
      // Boss 专属地面环纹：典狱长锁链刻度 / 熔岩领主裂纹环 / 霜墓巫妖冰晶环
      if (visual.castRing === "iron") {
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8;
          const x1 = gs.x + Math.cos(a) * rs.x * 56;
          const y1 = gs.y + Math.sin(a) * rs.y * 56;
          const x2 = gs.x + Math.cos(a) * rs.x * 72;
          const y2 = gs.y + Math.sin(a) * rs.y * 72;
          g.lineStyle(3, visual.warnColor, 0.55);
          g.beginPath();
          g.moveTo(x1, y1);
          g.lineTo(x2, y2);
          g.strokePath();
        }
      } else if (visual.castRing === "magma") {
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6 + time * 0.4;
          g.fillStyle(visual.warnColor, 0.4);
          g.fillEllipse(
            gs.x + Math.cos(a) * rs.x * 64,
            gs.y + Math.sin(a) * rs.y * 64,
            10,
            5,
          );
        }
      } else {
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6 - time * 0.3;
          const px = gs.x + Math.cos(a) * rs.x * 64;
          const py = gs.y + Math.sin(a) * rs.y * 64;
          g.fillStyle(visual.warnColor, 0.55);
          g.fillTriangle(px, py - 6, px - 4, py + 3, px + 4, py + 3);
        }
      }
      const brain = e.bossBrain;
      if (brain && brain.state === "windup") {
        const from = toScreen(e.x, e.y, 0.08);
        const to = toScreen(e.x + brain.dirX * 9, e.y + brain.dirY * 9, 0.08);
        g.lineStyle(30, ENEMY_WARN.base, 0.36);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(to.x, to.y);
        g.strokePath();
        g.lineStyle(6, visual.warnColor, 0.65);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(to.x, to.y);
        g.strokePath();
        g.lineStyle(2, ENEMY_WARN.hot, 0.9);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(to.x, to.y);
        g.strokePath();
        this.drawWarningChevrons(g, from.x, from.y, to.x, to.y, 0.6, time);
      }
    }
    this.drawSpecialWarnings(g);
    this.drawEnemyHazards(g);
  }

  /** 沿预警通道绘制前向箭头，替代单纯染色，让方向性危险不看颜色也能读懂 */
  private drawWarningChevrons(
    g: Phaser.GameObjects.Graphics,
    fx: number,
    fy: number,
    tx: number,
    ty: number,
    progress: number,
    time: number,
  ): void {
    const dx = tx - fx;
    const dy = ty - fy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.35 + ((time * 1.6) % 1)) / 4;
      const cx = fx + dx * Math.min(1, t);
      const cy = fy + dy * Math.min(1, t);
      const s = 9;
      g.lineStyle(2, ENEMY_WARN.hot, 0.35 + 0.45 * progress);
      g.beginPath();
      g.moveTo(cx + ux * s + nx * s * 0.8, cy + uy * s + ny * s * 0.8);
      g.lineTo(cx, cy);
      g.lineTo(cx + ux * s - nx * s * 0.8, cy + uy * s - ny * s * 0.8);
      g.strokePath();
    }
  }

  /** 读取医师当前可治疗目标（只读收集，不改变 AI 状态） */
  private medicTetherTargets(e: EnemyEntity): number {
    return this.collectMedicTargets(e);
  }

  /** 敌人技能前摇预警：统一暗底 + 赤红描边 + 亮粉高光 + 形状/进度语言 */
  private drawSpecialWarnings(g: Phaser.GameObjects.Graphics): void {
    const time = this.run?.time ?? 0;
    for (const e of this.enemies) {
      if (!e.active || e.phase !== "windup") continue;
      const ab = e.def.ability;
      if (!ab) continue;
      const dur = Math.max(
        0.05,
        e.def.role === "spitter"
          ? 0.38
          : e.def.role === "frostcaster"
            ? 0.5
            : (ab.windup ?? 0.6),
      );
      const p = clamp(1 - e.aiTimer / dur, 0, 1);
      if (e.def.role === "bomber") {
        const r = ab.effectRadius ?? 2.2;
        const c = toScreen(e.x, e.y, 0.03);
        const rs = ringScale(r);
        g.fillStyle(ENEMY_WARN.base, 0.2);
        g.fillEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.fillStyle(ENEMY_WARN.fill, 0.28 + 0.25 * p);
        g.fillEllipse(c.x, c.y, rs.x * 2 * p, rs.y * 2 * p);
        g.lineStyle(3, ENEMY_WARN.edge, 0.55 + 0.35 * p);
        g.strokeEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.lineStyle(2, ENEMY_WARN.hot, 0.45 + 0.35 * p);
        g.strokeEllipse(
          c.x,
          c.y,
          rs.x * 2 * (1 - 0.5 * p),
          rs.y * 2 * (1 - 0.5 * p),
        );
      } else if (e.def.role === "bulwark") {
        const reach = ab.triggerRange ?? 2.2;
        const half = ((ab.angleDeg ?? 55) * Math.PI) / 180 / 2;
        const baseAng = Math.atan2(e.aiDirY, e.aiDirX);
        const o = toScreen(e.x, e.y, 0.05);
        const spreadHalf = half * (0.4 + 0.6 * p);
        let prevX = 0;
        let prevY = 0;
        for (let i = 0; i <= 6; i++) {
          const a = baseAng - spreadHalf + (spreadHalf * 2 * i) / 6;
          const pt = toScreen(
            e.x + Math.cos(a) * reach,
            e.y + Math.sin(a) * reach,
            0.05,
          );
          if (i > 0) {
            g.fillStyle(ENEMY_WARN.fill, 0.16 + 0.2 * p);
            g.fillTriangle(o.x, o.y, prevX, prevY, pt.x, pt.y);
          }
          prevX = pt.x;
          prevY = pt.y;
        }
        for (const sgn of [-1, 1]) {
          const a = baseAng + sgn * half * (0.4 + 0.6 * p);
          const tip = toScreen(
            e.x + Math.cos(a) * reach,
            e.y + Math.sin(a) * reach,
            0.05,
          );
          g.lineStyle(2, ENEMY_WARN.edge, 0.65);
          g.beginPath();
          g.moveTo(o.x, o.y);
          g.lineTo(tip.x, tip.y);
          g.strokePath();
        }
        const mid = toScreen(
          e.x + e.aiDirX * reach,
          e.y + e.aiDirY * reach,
          0.05,
        );
        g.lineStyle(3, ENEMY_WARN.hot, 0.5 + 0.4 * p);
        g.strokeEllipse(mid.x, mid.y, 18 + 12 * p, 9 + 6 * p);
      } else if (e.def.role === "medic") {
        const r = ab.effectRadius ?? 4.5;
        const c = toScreen(e.x, e.y, 0.03);
        const rs = ringScale(r);
        g.fillStyle(ENEMY_WARN.base, 0.16);
        g.fillEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.lineStyle(2, ENEMY_WARN.edge, 0.5 + 0.25 * p);
        g.strokeEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        // 吟唱连线：从医师连向被治疗目标，暗底 + 赤红/亮粉双线脉冲
        const n = this.medicTetherTargets(e);
        for (let i = 0; i < n; i++) {
          const slot = this.medicTargetsScratch[i];
          if (!slot) continue;
          const from = toScreen(e.x, e.y, 0.75);
          const to = toScreen(slot.x, slot.y, 0.55);
          g.lineStyle(7, ENEMY_WARN.base, 0.3);
          g.beginPath();
          g.moveTo(from.x, from.y);
          g.lineTo(to.x, to.y);
          g.strokePath();
          g.lineStyle(2, ENEMY_WARN.edge, 0.35 + 0.35 * p);
          g.beginPath();
          g.moveTo(from.x, from.y);
          g.lineTo(to.x, to.y);
          g.strokePath();
          g.lineStyle(1, ENEMY_WARN.hot, 0.4 + 0.3 * Math.sin(time * 14 + i));
          g.beginPath();
          g.moveTo(from.x, from.y);
          g.lineTo(to.x, to.y);
          g.strokePath();
          g.strokeEllipse(to.x, to.y, 34 + 10 * p, 17 + 5 * p);
        }
      } else if (e.def.role === "necro") {
        const r = ab.effectRadius ?? 3;
        const c = toScreen(e.x, e.y, 0.03);
        const rs = ringScale(r);
        g.fillStyle(ENEMY_WARN.base, 0.2 + 0.12 * p);
        g.fillEllipse(c.x, c.y, rs.x * 2 * p, rs.y * 2 * p);
        g.lineStyle(2, ENEMY_WARN.edge, 0.55 + 0.35 * p);
        for (let k = 0; k < 2; k++) {
          const scale = (0.55 + 0.45 * p) * (k === 0 ? 1 : 0.62);
          g.strokeEllipse(c.x, c.y, rs.x * 2 * scale, rs.y * 2 * scale);
        }
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8 + time * 1.4;
          const px = c.x + Math.cos(a) * rs.x * 0.55;
          const py = c.y + Math.sin(a) * rs.y * 0.55;
          g.lineStyle(2, ENEMY_WARN.hot, 0.45 + 0.35 * p);
          g.beginPath();
          g.moveTo(px - 4, py);
          g.lineTo(px + 4, py);
          g.strokePath();
        }
      } else if (e.def.role === "nightwing") {
        const len = e.speed * (ab.diveSpeedMul ?? 3.3) * (ab.diveTime ?? 0.5);
        const from = toScreen(e.x, e.y, 0.06);
        const tip = toScreen(e.x + e.aiDirX * len, e.y + e.aiDirY * len, 0.06);
        g.lineStyle(14 + 6 * p, ENEMY_WARN.base, 0.28);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(tip.x, tip.y);
        g.strokePath();
        g.lineStyle(2, ENEMY_WARN.edge, 0.55 + 0.35 * p);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(tip.x, tip.y);
        g.strokePath();
        g.fillStyle(ENEMY_WARN.edge, 0.25 + 0.35 * p);
        g.fillEllipse(tip.x, tip.y, 26 + 14 * p, 13 + 7 * p);
        g.lineStyle(2, ENEMY_WARN.hot, 0.65);
        g.strokeEllipse(tip.x, tip.y, 26 + 14 * p, 13 + 7 * p);
        this.drawWarningChevrons(g, from.x, from.y, tip.x, tip.y, p, time);
      } else if (e.def.role === "gargoyle") {
        const len = e.speed * (ab.diveSpeedMul ?? 10) * (ab.diveTime ?? 0.65);
        const from = toScreen(e.x, e.y, 0.06);
        const tip = toScreen(e.x + e.aiDirX * len, e.y + e.aiDirY * len, 0.06);
        g.lineStyle(34, ENEMY_WARN.base, 0.4 + 0.15 * p);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(tip.x, tip.y);
        g.strokePath();
        g.lineStyle(3, ENEMY_WARN.edge, 0.55 + 0.35 * p);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(tip.x, tip.y);
        g.strokePath();
        const ts = ringScale(0.85);
        g.fillStyle(ENEMY_WARN.fill, 0.25 + 0.25 * p);
        g.fillEllipse(tip.x, tip.y, ts.x * 2, ts.y * 2);
        g.lineStyle(2, ENEMY_WARN.hot, 0.55 + 0.35 * p);
        g.strokeEllipse(tip.x, tip.y, ts.x * 2, ts.y * 2);
      } else if (e.def.role === "hurler") {
        const c = toScreen(e.x, e.y, 0.04);
        const rs = ringScale(0.9 + 0.5 * p);
        g.fillStyle(ENEMY_WARN.base, 0.25);
        g.fillEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.lineStyle(3, ENEMY_WARN.edge, 0.55 + 0.35 * p);
        g.strokeEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.lineStyle(2, 0xc8f04a, 0.7);
        g.strokeEllipse(c.x, c.y, rs.x * 1.35, rs.y * 1.35);
        const h = toScreen(e.x, e.y, 1.25 + 0.25 * p);
        g.fillStyle(0xb6ea4a, 0.6 + 0.35 * p);
        g.fillCircle(h.x, h.y, 5 + 5 * p);
        g.fillStyle(ENEMY_WARN.hot, 0.75);
        g.fillCircle(h.x - 1.5, h.y - 1.5, 2 + 2 * p);
      } else if (e.def.role === "butcher") {
        const reach = ab.attackRange ?? 7.4;
        const from = toScreen(e.x, e.y, 0.06);
        const tip = toScreen(
          e.x + e.aiDirX * reach,
          e.y + e.aiDirY * reach,
          0.06,
        );
        g.lineStyle(7, ENEMY_WARN.base, 0.4);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(tip.x, tip.y);
        g.strokePath();
        g.lineStyle(2, ENEMY_WARN.edge, 0.55 + 0.4 * p);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(tip.x, tip.y);
        g.strokePath();
        const cs = ringScale(0.34);
        g.lineStyle(2, ENEMY_WARN.hot, 0.55 + 0.35 * p);
        g.strokeEllipse(tip.x, tip.y, cs.x * 2, cs.y * 2);
        g.beginPath();
        g.moveTo(tip.x - 8, tip.y);
        g.lineTo(tip.x + 8, tip.y);
        g.moveTo(tip.x, tip.y - 4);
        g.lineTo(tip.x, tip.y + 4);
        g.strokePath();
      } else if (e.def.role === "archer") {
        const reach = ab.attackRange ?? 9;
        const from = toScreen(e.x, e.y, 0.06);
        const tip = toScreen(
          e.x + e.aiDirX * reach,
          e.y + e.aiDirY * reach,
          0.06,
        );
        g.lineStyle(5, ENEMY_WARN.base, 0.4);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(tip.x, tip.y);
        g.strokePath();
        g.lineStyle(2, ENEMY_WARN.edge, 0.5 + 0.4 * p);
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(tip.x, tip.y);
        g.strokePath();
        const cs = ringScale(0.3);
        g.lineStyle(2, ENEMY_WARN.hot, 0.55 + 0.35 * p);
        g.strokeEllipse(tip.x, tip.y, cs.x * 2, cs.y * 2);
        this.drawWarningChevrons(g, from.x, from.y, tip.x, tip.y, p, time);
      } else if (e.def.role === "spitter" || e.def.role === "frostcaster") {
        // 暗影萨满 / 霜语术士新增聚气前摇：收束环 + 朝向射线
        const c = toScreen(e.x, e.y, 0.04);
        const rs = ringScale(e.radius * (1.8 + 0.6 * p));
        g.fillStyle(ENEMY_WARN.base, 0.25);
        g.fillEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.lineStyle(2, ENEMY_WARN.edge, 0.55 + 0.35 * p);
        g.strokeEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
        g.lineStyle(2, ENEMY_WARN.hot, 0.5 + 0.35 * p);
        g.strokeEllipse(
          c.x,
          c.y,
          rs.x * 2 * (1 - 0.55 * p),
          rs.y * 2 * (1 - 0.55 * p),
        );
        const hx = toScreen(e.x + e.aiDirX * 0.55, e.y + e.aiDirY * 0.55, 0.8);
        g.fillStyle(ENEMY_WARN.hot, 0.55 + 0.35 * p);
        g.fillCircle(hx.x, hx.y, 4 + 5 * p);
        const tip = toScreen(
          e.x + e.aiDirX * (e.def.role === "spitter" ? 3.2 : 4.5),
          e.y + e.aiDirY * (e.def.role === "spitter" ? 3.2 : 4.5),
          0.05,
        );
        g.lineStyle(2, ENEMY_WARN.edge, 0.25 + 0.35 * p);
        g.beginPath();
        g.moveTo(c.x, c.y);
        g.lineTo(tip.x, tip.y);
        g.strokePath();
      }
    }
    // 石像鬼落地石化硬直：脚下破裂圈标示可集火的增伤窗口
    for (const e of this.enemies) {
      if (
        !e.active ||
        e.def.role !== "gargoyle" ||
        e.phase !== "recover" ||
        e.treasure
      ) {
        continue;
      }
      const c = toScreen(e.x, e.y, 0.03);
      const rs = ringScale(e.radius * 2.0);
      const pulse = 0.55 + 0.45 * Math.abs(Math.sin(time * 7));
      g.fillStyle(0xffb347, 0.08 + 0.08 * pulse);
      g.fillEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
      g.lineStyle(2, 0xffd28a, 0.45 + 0.35 * pulse);
      g.strokeEllipse(c.x, c.y, rs.x * 2, rs.y * 2);
    }
  }

  /** 用共享 Graphics 绘制闪电折线（外圈青光 + 内芯亮白），每帧重绘不新建对象 */
  private drawChainBolts(g: Phaser.GameObjects.Graphics): void {
    for (let i = 0; i < this.chainBolts.length; i++) {
      const b = this.chainBolts[i];
      if (!b || !b.active || b.t >= CHAIN_BOLT_VISUAL_LIFE) continue;
      const alpha = 1 - b.t / CHAIN_BOLT_VISUAL_LIFE;
      const p1 = toScreen(b.x1, b.y1, 0.6);
      const p2 = toScreen(b.x2, b.y2, 0.6);
      const jitterSeed = (i * 37 + Math.floor(b.t * 120) * 17) % 13;
      const mx1 = p1.x + (p2.x - p1.x) * 0.33 + (jitterSeed - 6) * 2.2;
      const my1 = p1.y + (p2.y - p1.y) * 0.33 + ((jitterSeed % 5) - 2) * 5;
      const mx2 = p1.x + (p2.x - p1.x) * 0.66 - (jitterSeed - 6) * 2.0;
      const my2 = p1.y + (p2.y - p1.y) * 0.66 + (3 - (jitterSeed % 7)) * 3;
      for (const pass of [0, 1] as const) {
        g.lineStyle(
          pass === 0 ? 5 : 2,
          pass === 0 ? 0x4fc8ff : 0xe8fbff,
          (pass === 0 ? 0.4 : 0.92) * alpha,
        );
        g.beginPath();
        g.moveTo(p1.x, p1.y);
        g.lineTo(mx1, my1);
        g.lineTo(mx2, my2);
        g.lineTo(p2.x, p2.y);
        g.strokePath();
      }
    }
  }

  private updateFx(dt: number): void {
    const run = this.run;
    for (const cb of this.chainBolts) {
      if (!cb.active) continue;
      cb.t += dt;
      if (cb.t >= CHAIN_BOLT_VISUAL_LIFE) cb.active = false;
    }
    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt;
      const p = Math.min(1, r.t / r.dur);
      const rad = r.radius * (r.fromMul + (1 - r.fromMul) * p);
      const rs = ringScale(rad);
      if (r.sprite) {
        r.sprite.setScale(rs.x, rs.y).setAlpha(r.alpha * (1 - p));
      }
      if (p >= 1) {
        r.active = false;
        if (r.sprite) r.sprite.setVisible(false).setActive(false);
      }
    }
    for (const b of this.bursts) {
      if (!b.active) continue;
      b.t += dt;
      const p = Math.min(1, b.t / b.dur);
      const rad = b.fromRadius + (b.radius - b.fromRadius) * p;
      const rs = ringScale(rad);
      if (b.sprite) {
        b.sprite.setScale(rs.x, rs.y).setAlpha(b.alpha * (1 - p));
      }
      if (p >= 1) {
        b.active = false;
        if (b.sprite) b.sprite.setVisible(false).setActive(false);
      }
    }
    for (const t of this.texts) {
      if (!t.active) continue;
      t.t += dt;
      const p = Math.min(1, t.t / t.dur);
      if (t.obj) {
        t.obj.setPosition(t.sx, t.sy - 6 - 34 * p);
        t.obj.setAlpha(1 - p * p);
        const scale = t.crit ? 1.15 + 0.2 * (1 - p) : 1;
        t.obj.setScale(scale);
      }
      if (p >= 1) {
        t.active = false;
        if (t.obj) t.obj.setVisible(false).setActive(false);
      }
    }
    if (run) {
      this.updateTerrainFx(run.time);
      this.updateEnemyBars();
    }
  }

  private spawnFloatText(
    x: number,
    y: number,
    amount: number,
    crit: boolean,
  ): void {
    const run = this.run;
    if (!run) return;
    const slot = this.texts.find((t) => !t.active);
    if (!slot) return;
    slot.active = true;
    slot.t = 0;
    slot.dur = crit ? 0.62 : 0.5;
    slot.amount = amount;
    slot.crit = crit;
    const ox = run.fxRng.range(-0.22, 0.22);
    const oy = run.fxRng.range(-0.22, 0.22);
    const s = toScreen(x + ox, y + oy, 0.9);
    slot.sx = s.x;
    slot.sy = s.y;
    let obj = slot.obj;
    if (!obj) {
      obj = this.add
        .text(0, 0, "", {
          fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif',
          fontSize: "13px",
          color: "#ffffff",
          stroke: "#0a0a0f",
          strokeThickness: 3,
          fontStyle: "bold",
        })
        .setOrigin(0.5, 1)
        .setDepth(3000);
      obj.setResolution(2);
      slot.obj = obj;
    }
    obj
      .setText(crit ? `${Math.round(amount)}!` : `${Math.round(amount)}`)
      .setColor(crit ? "#ffd75e" : "#ffffff")
      .setFontSize(crit ? 18 : 13)
      .setPosition(slot.sx, slot.sy - 6)
      .setAlpha(1)
      .setScale(1)
      .setVisible(true)
      .setActive(true);
  }

  /** 自定义文字飘字（连杀里程碑 / 完美闪避 / 精英登场），复用飘字池 */
  private spawnFloatLabel(
    x: number,
    y: number,
    text: string,
    color: string,
  ): void {
    const run = this.run;
    if (!run) return;
    const slot = this.texts.find((t) => !t.active);
    if (!slot) return;
    slot.active = true;
    slot.t = 0;
    slot.dur = 0.85;
    slot.amount = 0;
    slot.crit = false;
    const s = toScreen(x, y, 1.05);
    slot.sx = s.x;
    slot.sy = s.y;
    let obj = slot.obj;
    if (!obj) {
      obj = this.add
        .text(0, 0, "", {
          fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif',
          fontSize: "14px",
          color: "#ffffff",
          stroke: "#0a0a0f",
          strokeThickness: 3,
          fontStyle: "bold",
        })
        .setOrigin(0.5, 1)
        .setDepth(3000);
      obj.setResolution(2);
      slot.obj = obj;
    }
    obj
      .setText(text)
      .setColor(color)
      .setFontSize(14)
      .setPosition(slot.sx, slot.sy - 6)
      .setAlpha(1)
      .setScale(1)
      .setVisible(true)
      .setActive(true);
  }

  private syncPlayerSprite(): void {
    const p = this.player;
    const s = toScreen(p.x, p.y);
    const run = this.run;
    const flicker = run ? run.invuln > 0 : false;
    const depth = depthOf(p.x, p.y);
    this.playerSprite.setPosition(s.x, s.y).setDepth(depth);
    const stealthAlpha = run && run.stealthTimer > 0 ? 0.42 : 1;
    this.playerSprite.setAlpha((flicker ? 0.72 : 1) * stealthAlpha);
    const gs = toScreen(p.x, p.y, 0.02);
    const rs = ringScale(1.75);
    const pulse = run ? 0.03 * Math.sin(run.time * 4) : 0;
    this.playerGlow
      .setPosition(gs.x, gs.y)
      .setDepth(depth - 0.35)
      .setScale(rs.x, rs.y)
      .setAlpha(run ? 0.17 + pulse : 0);
  }

  /** 暗影步残影：原地保留 2 秒吸引敌人，复用单个精灵不新建对象 */
  private syncDecoySprite(): void {
    const run = this.run;
    if (!run || !run.classDef) return;
    if (run.decoyTimer > 0) {
      if (!this.decoySprite) {
        this.decoySprite = this.add
          .image(0, 0, `hero-${run.classDef.id}`)
          .setOrigin(0.5, this.art.unitOriginY)
          .setTint(0xf048b6)
          .setBlendMode(Phaser.BlendModes.ADD);
      }
      const key = `hero-${run.classDef.id}`;
      const s = toScreen(run.decoyX, run.decoyY);
      this.decoySprite
        .setTexture(unitTextureKey(key, false, this.art))
        .setScale(unitDisplayScale(this.art, key))
        .setPosition(s.x, s.y)
        .setDepth(depthOf(run.decoyX, run.decoyY))
        .setAlpha(Math.min(0.55, 0.2 + run.decoyTimer * 0.25))
        .setFlipX(this.playerFacing.flip)
        .setVisible(true)
        .setActive(true);
    } else if (this.decoySprite) {
      this.decoySprite.setVisible(false).setActive(false);
    }
  }

  /* ------------------------------------------------------------------ */
  /* HUD                                                                  */
  /* ------------------------------------------------------------------ */

  private syncHud(): void {
    const run = this.run;
    if (!run) return;
    const eff = this.effectiveTerrainAt(this.player.x, this.player.y);
    let terrainText = "";
    let terrainKind = "";
    if (eff.kind !== "floor" && !blocksProjectile(eff.kind)) {
      terrainKind = eff.kind;
      terrainText = eff.label;
      if (eff.speedMul !== 1)
        terrainText += ` 移速×${Number(eff.speedMul.toFixed(2))}`;
      if (eff.dot > 0) terrainText += ` · 每跳 -${Number(eff.dot.toFixed(1))}`;
    }
    const activeEvent = this.terrainEvent.active;
    if (activeEvent) {
      const def = TERRAIN_EVENT_DEFS[activeEvent];
      const remain = Math.max(1, Math.ceil(this.terrainEvent.remaining));
      const prefix = `${def.title} ${remain}s`;
      terrainText = terrainText ? `${prefix} · ${terrainText}` : prefix;
      if (!terrainKind && def.hazardTile) terrainKind = def.hazardTile;
    }
    const boon = this.playerTerrainBoon();
    if (boon.active) {
      terrainText = terrainText ? `${terrainText} · ${boon.label}` : boon.label;
      if (!terrainKind) terrainKind = eff.kind;
    }
    if (run.runeSpeedTimer > 0) {
      const remain = Math.ceil(run.runeSpeedTimer);
      const runeText =
        eff.kind === "rune"
          ? `符文加速 剩余 ${remain}s`
          : `符文加速 移速×${Number(RUNE_SPEED_MUL.toFixed(2))} ${remain}s`;
      terrainText = terrainText ? `${terrainText} · ${runeText}` : runeText;
      if (!terrainKind) terrainKind = "rune";
    }
    const terrainBoonStatus = boon.active
      ? {
          label: boon.label,
          speedMul: boon.speedMul,
          cooldownMul: boon.cooldownMul,
          damageTakenMul: boon.damageTakenMul,
          regenPctPerSec: boon.regenPctPerSec,
          remaining: activeEvent ? this.terrainEvent.remaining : 0,
        }
      : null;
    let terrainHazardStatus: { name: string; detail: string } | null = null;
    if (eff.kind === "lava" || eff.kind === "ice" || eff.kind === "swamp") {
      const parts: string[] = [];
      if (eff.speedMul < 1)
        parts.push(`移速×${Number(eff.speedMul.toFixed(2))}`);
      if (eff.dot > 0) parts.push(`每跳 -${Number(eff.dot.toFixed(1))}`);
      terrainHazardStatus = { name: eff.label, detail: parts.join(" · ") };
    }
    const statusEffects = activeStatusEffects(run, {
      terrainBoon: terrainBoonStatus,
      terrainHazard: terrainHazardStatus,
    });
    const startId = masteryStartCardId(run.classDef.id);
    const startEnergyCost = skillEnergyCostOf(run, run.classDef.startSkill);
    const skillSlots: HudData["skillSlots"] = [
      {
        id: "start",
        key: "自动",
        name: run.classDef.startSkill.name,
        remaining: run.startSkillCooldown,
        total: startSkillCooldownOf(run),
        mastery: masteryLevel(run, startId),
        manaCost: skillManaCostOf(run, run.classDef.startSkill),
        energyCost: startEnergyCost,
        rageCost: skillRageCostOf(run, run.classDef.startSkill),
        comboCost: 0,
        isStart: true,
      },
    ];
    const freeLearnableCast = run.clearcastingReady || lockAndLoadReady(run);
    run.learnedSkills.forEach((id, idx) => {
      const d = getLearnableSkill(id);
      skillSlots.push({
        id,
        key: String(idx + 1),
        name: d?.name ?? id,
        remaining: run.skillCooldowns[id] ?? 0,
        total: d ? skillCooldownTotal(run, d) : 1,
        mastery: masteryLevel(run, masterySkillCardId(id)),
        manaCost: d && !freeLearnableCast ? skillManaCostOf(run, d) : 0,
        energyCost: d ? skillEnergyCostOf(run, d) : 0,
        rageCost: d ? skillRageCostOf(run, d) : 0,
        comboCost: d?.comboConsume ? 1 : 0,
        isStart: false,
      });
    });
    this.ui.updateHud({
      classDef: run.classDef,
      time: run.time,
      level: run.level,
      xp: run.xp,
      xpToNext: run.xpToNext,
      hp: run.hp,
      maxHp: run.maxHp,
      shield: run.shield,
      relics: ownedRelicList(run).map((r) => ({
        cardId: `relic-${r.id}`,
        name: r.name,
        stars: r.stars,
      })),
      frenzyRemaining: run.frenzyTimer,
      kills: run.kills,
      gold: run.gold,
      resource: run.resource,
      energy: run.energy,
      energyMax: run.classDef.energy?.max ?? 0,
      manaRegen: manaRegenOf(run),
      ultCooldown: run.ultCooldown,
      ultCooldownMax:
        run.classDef.ultimate.cooldown * run.modifiers.cooldownMul,
      ultActive: run.ultTimer > 0,
      ultRemaining: run.ultTimer,
      classSkillCooldown: run.classSkillCooldown,
      classSkillCooldownMax: run.classDef.classSkill
        ? run.classDef.classSkill.cooldown * run.modifiers.cooldownMul
        : 0,
      classSkillActive: run.classSkillTimer > 0 || run.classSkillCharges > 0,
      classSkillRemaining: run.classSkillTimer,
      classSkillHalved: run.classSkillHalvedTimer > 0,
      classSkillCharges: run.classSkillCharges,
      classSkillChargesMax: run.classDef.classSkill?.charges ?? 0,
      statusEffects,
      finisherFlash: finisherFlashRatio(run),
      finisherCooldown: run.finisherCooldown,
      sliceTimer: run.sliceTimer,
      sliceSpeedMul: run.sliceSpeedMul,
      bloodTimer: run.bloodTimer,
      bloodDmgMul: run.bloodDmgMul,
      bloodHealPct: run.bloodHealPct,
      stealthTimer: run.stealthTimer,
      evasionTimer: run.evasionTimer,
      meleeEvasionTimer: run.meleeEvasionTimer,
      dashCooldown: run.dashCooldown,
      dashCooldownMax:
        DASH_COOLDOWN *
        run.modifiers.cooldownMul *
        run.modifiers.dashCooldownMul,
      terrainText,
      terrainKind,
      combo: run.combo,
      comboTimerPct:
        Math.max(0, Math.min(1, run.comboTimer / COMBO_WINDOW)) * 100,
      comboBonusPct: Math.round((comboBonus(run) - 1) * 100),
      startMastery: masteryLevel(run, startId),
      skillSlots,
    });
    const boss = this.activeBossEntity();
    if (boss && boss.bossKind) {
      const def = getBossDef(boss.bossKind);
      this.ui.updateBossBar({
        name: def.name,
        hp: boss.hp,
        maxHp: boss.maxHp,
        colorHex: def.colorHex,
      });
    } else {
      this.ui.updateBossBar(null);
    }
  }

  /* ---------------- 第一波：宝箱 / 圣遗物 / 新宝珠 / 大关 Boss ---------------- */

  private damageSourceLabel(tag: string): string {
    if (tag === "start") return "初始普攻";
    if (tag === "ult") return this.run?.classDef.ultimate.name ?? "大招";
    if (tag === "dot") return "持续伤害";
    if (tag === "storm-orb") return "雷暴宝珠";
    if (tag === "relic") return "圣遗物";
    if (tag === "terrain") return "地形事件";
    if (tag === "finisher") return "终结技";
    if (tag === "corpse-blast") return "尸爆";
    if (tag === "chain-lightning") return "连锁闪电";
    if (tag === "talent-titans-grip") return "泰坦之握";
    if (tag === "talent-hot-streak") return "炽热连击";
    if (tag === "talent-shatter") return "碎冰";
    if (tag === "talent-lethality") return "致命偷袭";
    if (tag === "talent-nightstalker") return "夜行者";
    if (tag === "talent-paladin-vengeance") return "复仇";
    if (tag === "talent-paladin-seal-of-command") return "命令圣印";
    return getLearnableSkill(tag)?.name ?? "技能伤害";
  }

  private triggerStormOrb(): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    const radius = STORM_ORB_RADIUS;
    const base = stormOrbBaseDamage(run.level);
    const prevTag = this.damageTag;
    this.damageTag = "storm-orb";
    try {
      let roll: { amount: number; crit: boolean } | null = null;
      let bolts = 0;
      this.resolveEnemyTargets(
        (e) => Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius,
        (e) => {
          roll ??= this.rollPlayerDamage(base, 0, false, false);
          const ex = e.x;
          const ey = e.y;
          this.damageEnemy(e, roll.amount, roll.crit, false);
          if (bolts < 10) {
            bolts += 1;
            this.addChainBolt(p.x, p.y, ex, ey);
          }
        },
      );
    } finally {
      this.damageTag = prevTag;
    }
    this.audio.sfx.blast();
    this.audio.sfx.skill("lightning");
    this.spawnRing(p.x, p.y, 0xc77dff, radius, 0.45, 0.75);
    this.spawnBurst(p.x, p.y, 0xc77dff, 0.3, radius * 0.7, 0.3, 0.5);
    this.pf.burst("spark", 0xc77dff, p.x, p.y, 24, { z: 0.4 });
    this.cameras.main.shake(110, 0.005);
  }

  private triggerStormRing(): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    const target = this.nearestEnemy(p.x, p.y, 12);
    const tx = target ? target.x : p.x;
    const ty = target ? target.y : p.y;
    const radius = 2.6;
    const base = stormRingBaseDamage(run.level) * stormRingDamageMul(run);
    const prevTag = this.damageTag;
    this.damageTag = "relic";
    try {
      let roll: { amount: number; crit: boolean } | null = null;
      this.resolveEnemyTargets(
        (e) => Math.hypot(e.x - tx, e.y - ty) <= radius + e.radius,
        (e) => {
          roll ??= this.rollPlayerDamage(base, 0, false, false);
          this.damageEnemy(e, roll.amount, roll.crit, true);
        },
      );
    } finally {
      this.damageTag = prevTag;
    }
    this.spawnRing(tx, ty, 0xffe066, radius, 0.32, 0.8);
    this.spawnBurst(tx, ty, 0xffe066, 0.25, radius, 0.26, 0.75);
    this.pf.burst("spark", 0xffe066, tx, ty, 12, { z: 0.5 });
    this.audio.sfx.skill("lightning");
  }

  private triggerMagnetCore(): void {
    const run = this.run;
    if (!run) return;
    const stars = relicStars(run, "magnet-core");
    const relicOpts = { sourceTag: "relic" };
    this.resolveEnemyTargets(
      () => true,
      (e) => {
        const dmg = magnetCoreDamage(
          e.hp,
          Boolean(e.bossKind),
          run.level,
          stars,
        );
        this.damageEnemy(e, dmg, false, false, relicOpts);
      },
    );
    this.audio.sfx.skill("lightning");
    this.spawnRing(this.player.x, this.player.y, 0x7be0ff, 10, 0.5, 0.85);
    this.spawnBurst(this.player.x, this.player.y, 0x7be0ff, 0.4, 7, 0.35, 0.6);
    this.cameras.main.shake(90, 0.004);
  }

  private spawnShadowCloakTrail(): void {
    const run = this.run;
    if (!run) return;
    const trail = relicShadowCloakTrail(run);
    if (!trail) return;
    const prevTag = this.damageTag;
    this.damageTag = "relic";
    try {
      this.spawnZone(
        this.player.x,
        this.player.y,
        trail.radius,
        trail.duration,
        0.5,
        trail.tickDamage,
        0x6b4fbb,
        trail.slowPct,
        0.9,
      );
    } finally {
      this.damageTag = prevTag;
    }
  }

  private initChestPool(): void {
    this.ensureChestTextures();
    for (let i = 0; i < MAX_CHESTS; i++) {
      this.chests.push({
        active: false,
        tier: "silver",
        x: 0,
        y: 0,
        age: 0,
        sprite: null,
        glow: null,
      });
    }
  }

  private ensureChestTextures(): void {
    for (const tier of ["silver", "gold"] as const) {
      const key = `fx-chest-${tier}`;
      if (this.textures.exists(key)) continue;
      const canvasTex = this.textures.createCanvas(key, 48, 48);
      if (!canvasTex) continue;
      const ctx = canvasTex.getContext();
      const trim = tier === "gold" ? "#ffd166" : "#d7e0ee";
      const trimDark = tier === "gold" ? "#a8741f" : "#7d8a9c";
      ctx.clearRect(0, 0, 48, 48);
      ctx.fillStyle = "rgba(0,0,0,0.38)";
      ctx.beginPath();
      ctx.ellipse(24, 41, 19, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1a1412";
      ctx.fillRect(6, 12, 36, 30);
      ctx.fillStyle = "#6b4226";
      ctx.fillRect(8, 23, 32, 17);
      ctx.fillStyle = "#8a5634";
      ctx.fillRect(8, 13, 32, 10);
      ctx.fillStyle = trimDark;
      ctx.fillRect(7, 21, 34, 4);
      ctx.fillStyle = trim;
      ctx.fillRect(7, 21, 34, 2);
      ctx.fillRect(12, 12, 3, 29);
      ctx.fillRect(33, 12, 3, 29);
      ctx.fillStyle = trim;
      ctx.fillRect(19, 18, 10, 10);
      ctx.fillStyle = "#2b1d12";
      ctx.fillRect(22, 21, 4, 5);
      canvasTex.refresh();
    }
  }

  private dropChest(x: number, y: number, tier: ChestTier): void {
    let slot = this.chests.find((c) => !c.active);
    if (!slot) {
      let oldest: ChestEntity | null = null;
      for (const c of this.chests) {
        if (c.tier !== "silver") continue;
        if (!oldest || c.age > oldest.age) oldest = c;
      }
      slot = oldest ?? undefined;
    }
    if (!slot) return;
    slot.active = true;
    slot.tier = tier;
    slot.x = x;
    slot.y = y;
    slot.age = 0;
    if (!slot.sprite) {
      slot.sprite = this.add
        .image(0, 0, "fx-chest-silver")
        .setOrigin(0.5, 0.86);
    }
    if (!slot.glow) {
      slot.glow = this.add
        .image(0, 0, "fx-ring")
        .setOrigin(0.5, 0.5)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(-380);
    }
    const col = tier === "gold" ? 0xffd166 : 0xd7e0ee;
    const rs = ringScale(1.2);
    const gs = toScreen(x, y, 0.03);
    slot.glow
      .setPosition(gs.x, gs.y)
      .setScale(rs.x, rs.y)
      .setTint(col)
      .setAlpha(0.55)
      .setVisible(true)
      .setActive(true);
    const s = toScreen(x, y, 0.04);
    slot.sprite
      .setTexture(`fx-chest-${tier}`)
      .setPosition(s.x, s.y)
      .setScale(this.art.isV2 ? 1.1 : 0.95)
      .setAlpha(1)
      .setDepth(depthOf(x, y) + 0.15)
      .setVisible(true)
      .setActive(true);
    this.spawnRing(x, y, col, 1.4, 0.35, 0.7);
  }

  private updateChests(dt: number): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    for (const c of this.chests) {
      if (!c.active) continue;
      c.age += dt;
      if (c.glow) c.glow.setAlpha(0.38 + 0.2 * Math.sin(c.age * 4));
      if (c.sprite) {
        const s = toScreen(c.x, c.y, 0.04);
        c.sprite.setPosition(s.x, s.y - Math.sin(c.age * 3) * 2);
      }
      if (Math.hypot(c.x - p.x, c.y - p.y) <= CHEST_PICKUP_RADIUS) {
        c.active = false;
        if (c.sprite) c.sprite.setVisible(false).setActive(false);
        if (c.glow) c.glow.setVisible(false).setActive(false);
        run.pendingChestTiers.push(c.tier);
        this.openNextLevelUp();
        return;
      }
    }
  }

  private openChestChoice(tier: ChestTier): void {
    const run = this.run;
    if (!run) return;
    const reward = chestRewardFor(tier);
    this.inChestChoice = true;
    this.resetStick();
    this.mode = "levelup";
    this.audio.setMode("levelup");
    this.audio.sfx.levelUp();

    // 开箱即时回血 + 掉落治疗宝珠与金币 + 重抽奖励
    const before = run.hp;
    heal(run, run.maxHp * reward.healPct);
    const healed = Math.round(run.hp - before);
    if (healed > 0) {
      this.spawnFloatLabel(
        this.player.x,
        this.player.y - 0.5,
        `+${healed}`,
        "#7dffa8",
      );
    }
    for (let i = 0; i < reward.healOrbs; i++) {
      this.dropHealOrb(
        this.player.x + (i % 2 === 0 ? 0.8 : -0.8),
        this.player.y + 0.8,
      );
    }
    for (let i = 0; i < 4; i++) this.dropCoin(this.player.x, this.player.y, 3);
    grantRerolls(run, reward.rerolls);
    const ringCol = tier === "gold" ? 0xffd166 : 0xd7e0ee;
    this.spawnRing(this.player.x, this.player.y, ringCol, 3.2, 0.45, 0.85);
    this.pf.burst("heal", 0x7dffa8, this.player.x, this.player.y, 16, {
      z: 0.4,
    });
    this.pf.burst("spark", ringCol, this.player.x, this.player.y, 18, {
      z: 0.4,
    });

    const offers = rollChestOffers(run, run.rng, tier, reward.relicChoices);
    this.pendingChestOffers.clear();
    this.chestChoiceLabels = {};
    const cards: CardDef[] = [];
    for (const offer of offers) {
      const title = chestOfferTitle(offer, run);
      const id = chestOfferCardId(offer);
      this.pendingChestOffers.set(id, offer);
      this.chestChoiceLabels[id] = title.categoryLabel;
      cards.push({
        id,
        name: title.name,
        desc: title.desc,
        weight: 1,
        maxStacks: title.maxStacks,
        rarity: title.rarity,
        category: offer.kind === "chest-card" ? "attribute" : "mechanic",
        inDefaultPool: false,
        apply: () => {},
      });
    }
    this.offeredCards = cards;
    this.ui.showLevelUp(
      this.offeredCards,
      run.level,
      run.cardStacks,
      run.rerollsLeft,
      {
        title: tier === "gold" ? "黄金宝箱开启！" : "白银宝箱开启！",
        sub: `已回复 ${Math.round(reward.healPct * 100)}% 最大生命${
          reward.rerolls > 0 ? ` · 重抽 +${reward.rerolls}` : ""
        } · 选择 1 项宝箱奖励`,
      },
      this.chestChoiceLabels,
      false,
    );
    this.syncHud();
  }

  private applyChestCardOffer(cardId: string): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    const def = pickChestCard(run, cardId);
    this.spawnFloatLabel(p.x, p.y - 0.4, def.name, "#ffd75e");
    this.spawnRing(p.x, p.y, 0xffd75e, 2.6, 0.4, 0.85);
    this.pf.burst("spark", 0xffd75e, p.x, p.y, 14, { z: 0.4 });
  }

  private applyRelicOffer(offer: RelicOffer): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    if (offer.kind === "relic") {
      const res = grantRelic(run, offer.relicId);
      const def = RELIC_DEFS[offer.relicId];
      if (res.outcome === "converted") {
        heal(run, run.maxHp * 0.25);
        for (let i = 0; i < 8; i++) this.dropCoin(p.x, p.y, 3);
        this.spawnFloatLabel(p.x, p.y - 0.4, "圣遗物满溢·转化", "#ffd75e");
      } else {
        this.spawnFloatLabel(
          p.x,
          p.y - 0.4,
          res.outcome === "upgraded" ? `${def.name} ★2` : def.name,
          "#ffd75e",
        );
      }
      this.spawnRing(p.x, p.y, 0xffd75e, 2.6, 0.4, 0.85);
      this.pf.burst("spark", 0xffd75e, p.x, p.y, 14, { z: 0.4 });
      return;
    }
    if (offer.supplyId === "supply-heal") {
      const before = run.hp;
      heal(run, run.maxHp * 0.4);
      grantRerolls(run, 1);
      const healed = Math.round(run.hp - before);
      if (healed > 0) {
        this.spawnFloatLabel(p.x, p.y - 0.4, `+${healed}`, "#7dffa8");
      }
      this.pf.burst("heal", 0x7dffa8, p.x, p.y, 14, { z: 0.4 });
      this.spawnRing(p.x, p.y, 0x7dffa8, 2.4, 0.35, 0.8);
      return;
    }
    heal(run, run.maxHp * 0.2);
    for (let i = 0; i < 10; i++) this.dropCoin(p.x, p.y, 3);
    this.spawnRing(p.x, p.y, 0xffd75e, 2.6, 0.4, 0.8);
    this.pf.burst("spark", 0xffd75e, p.x, p.y, 16, { z: 0.4 });
  }

  private activeBossEntity(): EnemyEntity | null {
    for (const e of this.enemies) {
      if (e.active && e.bossKind) return e;
    }
    return null;
  }

  private updateBossSchedule(dt: number): void {
    const run = this.run;
    if (!run || run.bossClearPending) return;
    if (!run.endlessMode && run.bossKills >= VICTORY_BOSS_KILLS) return;
    this.bossTimer -= dt;
    if (this.bossTimer > 0) return;
    if (this.activeBossEntity()) {
      this.bossTimer = 10;
      return;
    }
    this.bossTimer = run.endlessMode ? BOSS_ENDLESS_INTERVAL : BOSS_INTERVAL;
    this.spawnBoss();
  }

  private spawnBoss(): void {
    const run = this.run;
    if (!run) return;
    const spawnIndex = this.bossSpawnIndex;
    const kind = bossKindForIndex(spawnIndex);
    const def = getBossDef(kind);
    const pt = this.findSpawnPoint(0.95, 10, 13.5);
    if (!pt) {
      this.bossTimer = 5;
      return;
    }
    const spec = bossSpecForSpawn(spawnIndex, run.time);
    const ok = this.placeEnemy(pt.x, pt.y, def.modelKind, {
      bossKind: kind,
      bossSpec: spec,
    });
    if (!ok) {
      this.bossTimer = 5;
      return;
    }
    this.bossSpawnIndex += 1;
    this.ui.showBanner(
      `${def.name} 降临`,
      `${def.subtitle} · 击破掉黄金宝箱`,
      def.colorHex,
    );
    this.bannerTimer = 4;
    this.audio.sfx.elite();
    this.spawnRing(pt.x, pt.y, def.color, 4.5, 0.6, 0.85);
    this.pf.burst("ember", def.color, pt.x, pt.y, 20, { z: 0.5 });
    this.spawnFloatLabel(pt.x, pt.y - 1.5, def.name, def.colorHex);
    // Boss 战续航补给：在玩家附近落一颗治疗宝珠
    this.dropHealOrb(this.player.x + 1.2, this.player.y + 0.4);
    this.cameras.main.shake(180, 0.006);
  }

  private executeBossAction(a: BossAction, sourceId: number): void {
    if (this.mode !== "playing") return;
    const bossKind = this.enemyByActivation(sourceId)?.bossKind ?? "warden";
    const visual = bossVisualSpec(bossKind);
    const castSigil = (x: number, y: number, radius: number, dur: number) => {
      const scale = groundTextureScale(radius, 256);
      this.skillFx.spawnEffectImage(visual.sigil, x, y, 0.04, {
        tint: a.color,
        blendAdd: true,
        groundLayer: true,
        scaleX: scale.x,
        scaleY: scale.y,
        dur,
        alpha: 0.85,
        fadeIn: 0.08,
        depthBias: 0.02,
      });
    };
    switch (a.type) {
      case "charge-start":
        this.spawnRing(a.x, a.y, visual.warnColor, 2.8, 0.4, 0.8);
        castSigil(a.x, a.y, 2.2, 0.45);
        this.pf.burst("smoke", FX_COLOR.dust, a.x, a.y, 8, { z: 0.3 });
        this.pf.burst(visual.burstPreset, visual.warnColor, a.x, a.y, 10, {
          z: 0.35,
        });
        this.audio.sfx.dash();
        break;
      case "ring": {
        const rot = this.run ? (this.run.time * 0.35) % (Math.PI * 2) : 0;
        for (let i = 0; i < a.count; i++) {
          const ang = rot + (Math.PI * 2 * i) / a.count;
          const ux = Math.cos(ang);
          const uy = Math.sin(ang);
          this.spawnEnemyShot(
            a.x + ux * 0.5,
            a.y + uy * 0.5,
            ux * a.speed,
            uy * a.speed,
            a.damage,
            a.color,
            { ...BOSS_SHOT_OPTS, kind: visual.shotKind, sourceId },
          );
        }
        this.spawnRing(a.x, a.y, visual.warnColor, 2.2, 0.3, 0.7);
        castSigil(a.x, a.y, 2.4, 0.45);
        this.pf.burst(visual.burstPreset, visual.warnColor, a.x, a.y, 12, {
          z: 0.4,
        });
        this.audio.sfx.skill("shadow");
        break;
      }
      case "fan": {
        const baseAng = Math.atan2(a.dy, a.dx);
        for (let i = 0; i < a.count; i++) {
          const ang =
            a.count === 1
              ? baseAng
              : baseAng - a.spread / 2 + (a.spread * i) / (a.count - 1);
          const ux = Math.cos(ang);
          const uy = Math.sin(ang);
          this.spawnEnemyShot(
            a.x + ux * 0.5,
            a.y + uy * 0.5,
            ux * a.speed,
            uy * a.speed,
            a.damage,
            a.color,
            { ...BOSS_SHOT_OPTS, kind: visual.shotKind, sourceId },
          );
        }
        castSigil(a.x, a.y, 1.8, 0.35);
        this.pf.burst(visual.burstPreset, visual.warnColor, a.x, a.y, 10, {
          z: 0.45,
          angle: this.screenAngle(a.dx, a.dy),
          spread: 70,
        });
        this.audio.sfx.skill("fire");
        break;
      }
      case "blast":
        castSigil(a.x, a.y, a.radius, a.fuse);
        this.queueBlast(
          a.x,
          a.y,
          a.damage,
          a.radius,
          a.fuse,
          a.color,
          false,
          sourceId,
        );
        break;
      case "summon": {
        castSigil(a.x, a.y, 3.2, 0.7);
        this.spawnRing(a.x, a.y, visual.warnColor, 3.2, 0.5, 0.7);
        this.pf.burst(visual.burstPreset, visual.warnColor, a.x, a.y, 14, {
          z: 0.35,
        });
        for (let i = 0; i < a.count; i++) {
          const ang = (Math.PI * 2 * i) / a.count;
          const sx = a.x + Math.cos(ang) * 2.4;
          const sy = a.y + Math.sin(ang) * 2.4;
          if (!inPlayableBounds(this.map, sx, sy, 1.2)) continue;
          if (isBlockedAt(this.map, sx, sy, 0.35)) continue;
          const kind: EnemyKindId = i % 2 === 0 ? "runner" : "slime";
          this.placeEnemy(sx, sy, kind, { forceNoElite: true });
          this.spawnBurst(sx, sy, visual.warnColor, 0.2, 0.9, 0.2, 0.5);
          this.pf.burst("smoke", visual.warnColor, sx, sy, 5, { z: 0.25 });
        }
        this.audio.sfx.skill("shadow");
        break;
      }
    }
  }
}

export const GAME_SCENES = [BootScene, GameScene];
