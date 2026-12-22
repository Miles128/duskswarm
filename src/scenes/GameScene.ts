/**
 * 主场景：等距投影渲染 + 割草战斗编排。
 * 逻辑规则在 core/ 中；这里负责把模拟结果同步到 Phaser 精灵与 DOM UI。
 */
import Phaser from "phaser";
import {
  ISO_K,
  depthOf,
  screenDirToWorld,
  worldDirToScreen,
  type Vec2,
} from "../core/iso";
import {
  isBlockedKind,
  parseMap,
  terrainEffectAt,
  tileAt,
  type GameMap,
  type RawMap,
} from "../core/terrain";
import {
  isBlockedAt,
  isBlockedPoint,
  moveWithCollision,
} from "../core/collision";
import { FlowField } from "../core/flowField";
import {
  consumeMageCharge,
  gainResource,
  resetResource,
  type ClassId,
} from "../core/classes";
import { getEnemy, type EnemyDef, type EnemyKindId } from "../core/enemies";
import { pickEnemyKind, spawnTuning } from "../core/spawn";
import {
  getLearnableSkill,
  skillCooldownTotal,
  type LearnableSkillDef,
} from "../core/skills";
import {
  DASH_COOLDOWN,
  PRIEST_RESOURCE_INTERVAL,
  addXp,
  applyDamage,
  attackIntervalOf,
  createRun,
  heal,
  moveSpeedOf,
  skillBaseDamage,
  ultCritBonus,
  ultRegenPerSec,
  type RunState,
} from "../core/run";
import { pickCard, rollCards, type CardDef } from "../core/cards";
import { rollDamage } from "../core/combat";
import { BootScene, PROP_PILLAR_ORIGIN_Y, UNIT_ORIGIN_Y } from "./BootScene";
import { Ui } from "../ui/ui";
import { ParticleFx } from "./particles";
import rawMap from "../data/maps/dungeon-hall.json";

/* ------------------------------------------------------------------ */
/* 常量                                                                 */
/* ------------------------------------------------------------------ */

// 地面烘焙尺寸随地图大小推导：宽 = (w + h) * K，高 = (w + h) * K / 2，横向偏移 = h * K
let GROUND_W = 0;
let GROUND_H = 0;
let OFF_X = 0;

function setupView(map: GameMap): void {
  const span = (map.w + map.h) * ISO_K;
  GROUND_W = span;
  GROUND_H = span / 2;
  OFF_X = map.h * ISO_K;
}

const MAX_ENEMIES = 260;
const MAX_BULLETS = 140;
const MAX_COINS = 260;
const MAX_ZONES = 6;
const MAX_RINGS = 14;
const MAX_BURSTS = 30;
const MAX_TEXTS = 30;
const MAX_LEVELUP_CHOICES = 3;

const DASH_TIME = 0.16;
const DASH_SPEED = 11;
const HUD_INTERVAL = 0.08;
const FLOW_INTERVAL = 0.3;
const TERRAIN_TICK = 0.25;

/** 粒子特效配色 */
const FX_COLOR = {
  fire: 0xff8a3d,
  fireHot: 0xffd166,
  ice: 0x9fe4ff,
  frost: 0xcfefff,
  holy: 0xffe9a8,
  gold: 0xf6cf5c,
  rage: 0xff6b4a,
  blood: 0xff6b5a,
  dust: 0xb7a58c,
  steel: 0xd7e0ee,
} as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function colorNum(hex: string): number {
  return Phaser.Display.Color.HexStringToColor(hex).color;
}

/** 世界坐标 → 场景屏幕坐标（地面烘焙同一坐标系） */
function toScreen(x: number, y: number, z = 0): { x: number; y: number } {
  return {
    x: OFF_X + (x - y) * ISO_K,
    y: (x + y) * 0.5 * ISO_K - z * ISO_K,
  };
}

/** 世界圆半径 → 等距椭圆环的缩放（环贴图 128×128） */
function ringScale(radius: number): { x: number; y: number } {
  const sx = (radius * Math.SQRT2 * 2 * ISO_K) / 128;
  return { x: sx, y: sx * 0.5 };
}

/* ------------------------------------------------------------------ */
/* 实体类型（对象池槽位）                                               */
/* ------------------------------------------------------------------ */

interface EnemyEntity {
  active: boolean;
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
  /** 持续伤害剩余时间与每秒伤害 */
  dotTimer: number;
  dotDps: number;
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
  gainFocus: boolean;
  trailTimer: number;
  slow: number;
  slowDur: number;
  dotDps: number;
  dotDur: number;
  sprite: Phaser.GameObjects.Image | null;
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
  slow: number;
  slowMul: number;
  ring: Phaser.GameObjects.Image | null;
  fill: Phaser.GameObjects.Image | null;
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
  private keys!: Keys;
  private pf!: ParticleFx;
  private auraTimer = 0;

  private run: RunState | null = null;
  private mode: Mode = "start";
  private player: PlayerBody = { x: 16.5, y: 16.5, radius: 0.34 };
  private facing: Vec2 = { x: 0.7, y: 0.7 };
  private dashDir: Vec2 = { x: 0.7, y: 0.7 };
  private dashTimer = 0;
  private attackTimer = 0;
  private spawnTimer = 0;
  private terrainTimer = 0;
  private flowTimer = 0;
  private lastFlowTx = -1;
  private lastFlowTy = -1;
  private priestResTimer = 0;
  private hudTimer = 0;
  private offeredCards: CardDef[] = [];
  private readonly tmpDir: Vec2 = { x: 0, y: 0 };
  private stickId: number | null = null;
  private readonly stickOrigin: Vec2 = { x: 0, y: 0 };
  private readonly stickVec: Vec2 = { x: 0, y: 0 };

  private enemies: EnemyEntity[] = [];
  private bullets: BulletEntity[] = [];
  private coins: CoinEntity[] = [];
  private zones: ZoneEntity[] = [];
  private rings: RingEntity[] = [];
  private bursts: BurstEntity[] = [];
  private texts: FloatText[] = [];

  constructor() {
    super(GameScene.KEY);
  }

  create(): void {
    this.map = parseMap(rawMap as unknown as RawMap);
    setupView(this.map);
    this.flow = new FlowField(this.map);
    this.buildPools();
    this.bakeGround();
    this.buildProps();
    this.pf = new ParticleFx(this, toScreen);

    const uiRoot = document.getElementById("ui");
    if (!uiRoot) throw new Error("找不到 #ui 容器");
    this.ui = new Ui(uiRoot, {
      onStart: (classId) => this.startRun(classId),
      onPickCard: (cardId) => this.onPickCard(cardId),
      onUlt: () => this.tryUlt(),
      onDash: () => this.tryDash(),
      onPauseToggle: () => this.togglePause(),
      onResume: () => this.setPaused(false),
      onRestartSame: () => this.startRun(this.run?.classDef.id ?? "warrior"),
      onBackToStart: () => this.backToStart(),
    });

    this.playerSprite = this.add
      .image(0, 0, "hero-warrior")
      .setOrigin(0.5, UNIT_ORIGIN_Y)
      .setVisible(false);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, GROUND_W, GROUND_H);
    cam.setBackgroundColor("#0a0a0f");
    cam.startFollow(this.playerSprite, true, 0.12, 0.12);
    this.updateZoom();

    this.scale.on("resize", this.updateZoom, this);

    const kb = this.input.keyboard;
    if (!kb) throw new Error("键盘输入不可用");
    this.keys = kb.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT") as unknown as Keys;
    kb.on("keydown", this.onKeyDown, this);

    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.mode === "playing") this.setPaused(true);
    });

    this.input.on("pointerdown", this.onPointerDown, this);
    this.input.on("pointermove", this.onPointerMove, this);
    this.input.on("pointerup", this.onPointerUp, this);
    this.input.on("pointerupoutside", this.onPointerUp, this);
    this.input.on("gameout", this.resetStick, this);

    const spawnScreen = toScreen(this.map.spawn.x, this.map.spawn.y);
    this.cameras.main.centerOn(spawnScreen.x, spawnScreen.y);
  }

  /* ------------------------------------------------------------------ */
  /* 初始化                                                               */
  /* ------------------------------------------------------------------ */

  private updateZoom(): void {
    const w = this.scale.width || window.innerWidth;
    const h = this.scale.height || window.innerHeight;
    const zoom = clamp(Math.min(w / 1150, h / 700), 0.58, 1.08);
    this.cameras.main.setZoom(zoom);
  }

  private buildPools(): void {
    for (let i = 0; i < MAX_ENEMIES; i++) {
      this.enemies.push({
        active: false,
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
        gainFocus: false,
        trailTimer: 0,
        slow: 0,
        slowDur: 0,
        dotDps: 0,
        dotDur: 0,
        sprite: null,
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
        slow: 0,
        slowMul: 1,
        ring: null,
        fill: null,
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
  }

  private bakeGround(): void {
    const rt = this.add
      .renderTexture(0, 0, GROUND_W, GROUND_H)
      .setOrigin(0, 0)
      .setDepth(-1000);
    const tmp = this.make.image({ key: "tile-floor", add: false });
    tmp.setOrigin(0.5, 0.5);
    for (let ty = 0; ty < this.map.h; ty++) {
      for (let tx = 0; tx < this.map.w; tx++) {
        const kind = this.map.tiles[ty * this.map.w + tx] as string;
        const cx = OFF_X + (tx - ty) * ISO_K;
        const cy = (tx + ty + 1) * 0.5 * ISO_K;
        tmp.setTexture(`tile-${kind}`);
        tmp.setPosition(cx, cy);
        rt.draw(tmp);
      }
    }
    tmp.destroy();
  }

  /** 地图上的石柱用带高度的立牌表现（参与 x+y 深度排序），地砖仍保留烘焙底座 */
  private buildProps(): void {
    for (let ty = 0; ty < this.map.h; ty++) {
      for (let tx = 0; tx < this.map.w; tx++) {
        if (tileAt(this.map, tx, ty) !== "pillar") continue;
        const cx = tx + 0.5;
        const cy = ty + 0.5;
        const s = toScreen(cx, cy);
        this.add
          .image(s.x, s.y, "prop-pillar")
          .setOrigin(0.5, PROP_PILLAR_ORIGIN_Y)
          .setDepth(depthOf(cx, cy));
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 生命周期                                                             */
  /* ------------------------------------------------------------------ */

  private startRun(classId: ClassId): void {
    this.resetStick();
    const run = createRun(classId);
    this.run = run;
    this.mode = "playing";

    this.player.x = this.map.spawn.x;
    this.player.y = this.map.spawn.y;
    this.player.radius = 0.34;
    this.facing = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
    this.dashDir = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
    this.dashTimer = 0;
    this.attackTimer = 0;
    this.spawnTimer = 0; // 首次立即刷怪
    this.terrainTimer = 0;
    this.priestResTimer = 0;
    this.hudTimer = 0;
    this.flowTimer = 0;
    this.lastFlowTx = -1;
    this.lastFlowTy = -1;
    this.offeredCards = [];
    this.auraTimer = 0;

    this.clearField();

    this.playerSprite
      .setTexture(`hero-${classId}`)
      .setVisible(true)
      .setActive(true)
      .setAlpha(1)
      .setOrigin(0.5, UNIT_ORIGIN_Y);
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

    this.ui.startGame();
    this.syncHud();
  }

  private backToStart(): void {
    this.resetStick();
    this.mode = "start";
    const lastClass = this.run?.classDef.id;
    this.run = null;
    this.clearField();
    this.playerSprite.setVisible(false);
    this.ui.showStart(lastClass);
  }

  private clearField(): void {
    for (const e of this.enemies) {
      e.active = false;
      if (e.sprite) e.sprite.setVisible(false).setActive(false).clearTint();
    }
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
  }

  /* ------------------------------------------------------------------ */
  /* 输入                                                                 */
  /* ------------------------------------------------------------------ */

  private onKeyDown(ev: KeyboardEvent): void {
    if (ev.repeat) return;
    const key = ev.key;
    if (key === " " || key === "Spacebar") {
      this.tryDash();
    } else if (key === "q" || key === "Q" || key === "e" || key === "E") {
      this.tryUlt();
    } else if (key === "Escape" || key === "p" || key === "P") {
      this.togglePause();
    }
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (this.mode !== "playing" || this.stickId !== null) return;
    this.stickId = pointer.id;
    this.stickOrigin.x = pointer.x;
    this.stickOrigin.y = pointer.y;
    this.stickVec.x = 0;
    this.stickVec.y = 0;
    this.ui.showJoystick(pointer.x, pointer.y, 0, 0);
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (this.stickId !== pointer.id) return;
    const max = 46;
    const dx = pointer.x - this.stickOrigin.x;
    const dy = pointer.y - this.stickOrigin.y;
    const len = Math.hypot(dx, dy);
    const k = len > max ? max / len : 1;
    const mx = dx * k;
    const my = dy * k;
    this.stickVec.x = mx / max;
    this.stickVec.y = my / max;
    this.ui.showJoystick(this.stickOrigin.x, this.stickOrigin.y, mx, my);
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    if (this.stickId !== pointer.id) return;
    this.stickId = null;
    this.stickVec.x = 0;
    this.stickVec.y = 0;
    this.ui.hideJoystick();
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
    if (run.dashCooldown > 0 || this.dashTimer > 0) return;
    const dir = this.readMoveDir();
    const dx = dir.x !== 0 || dir.y !== 0 ? dir.x : this.facing.x;
    const dy = dir.x !== 0 || dir.y !== 0 ? dir.y : this.facing.y;
    const len = Math.hypot(dx, dy) || 1;
    this.dashDir = { x: dx / len, y: dy / len };
    this.facing = { ...this.dashDir };
    this.dashTimer = DASH_TIME;
    run.dashCooldown = DASH_COOLDOWN * run.modifiers.cooldownMul;
    run.invuln = Math.max(run.invuln, 0.35);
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

  private tryUlt(): void {
    const run = this.run;
    if (!run || this.mode !== "playing" || run.ultCooldown > 0) return;
    const def = run.classDef;
    const area = run.modifiers.areaMul;
    run.ultCooldown = def.ultimate.cooldown * run.modifiers.cooldownMul;
    const col = colorNum(def.color);

    switch (def.id) {
      case "warrior":
        run.ultTimer = def.ultimate.duration;
        this.spawnRing(this.player.x, this.player.y, col, 2.6, 0.35, 0.4);
        this.pf.burst("ember", col, this.player.x, this.player.y, 16, {
          z: 0.3,
        });
        this.pf.burst("shard", FX_COLOR.gold, this.player.x, this.player.y, 6, {
          z: 0.3,
        });
        break;
      case "hunter":
        run.ultTimer = def.ultimate.duration;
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
        this.spawnRing(this.player.x, this.player.y, col, 2.2, 0.32, 0.4);
        this.pf.burst("spark", col, this.player.x, this.player.y, 12, {
          z: 0.35,
        });
        this.pf.burst("ember", col, this.player.x, this.player.y, 10, {
          z: 0.3,
        });
        break;
      case "paladin":
        run.ultTimer = def.ultimate.duration;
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
          : clamp(this.player.x + this.facing.x * 4, 1, this.map.w - 1);
        const cy = target
          ? target.y
          : clamp(this.player.y + this.facing.y * 4, 1, this.map.h - 1);
        const tickDamage =
          16 * run.modifiers.damageMul * run.modifiers.skillDmgMul;
        this.spawnZone(cx, cy, 4.4 * area, 3, 0.4, tickDamage, col, 0.6, 0.6);
        this.pf.burst("ice", FX_COLOR.ice, cx, cy, 20, { z: 0.25 });
        this.pf.burst("ice", FX_COLOR.frost, cx, cy, 10, { z: 0.25 });
        this.cameras.main.shake(100, 0.005);
        break;
      }
      case "priest": {
        const radius = 4.4 * area;
        const roll = rollDamage(
          45 * run.modifiers.damageMul * run.modifiers.skillDmgMul,
          run.modifiers,
          run.rng,
          0,
        );
        for (const e of this.enemies) {
          if (
            e.active &&
            Math.hypot(e.x - this.player.x, e.y - this.player.y) <=
              radius + e.radius
          ) {
            this.damageEnemy(e, roll.amount, roll.crit, true);
          }
        }
        heal(run, run.maxHp * 0.3);
        this.spawnRing(this.player.x, this.player.y, col, radius, 0.35, 0.85);
        this.spawnBurst(
          this.player.x,
          this.player.y,
          col,
          0.5,
          radius,
          0.32,
          0.85,
        );
        this.pf.burst("heal", FX_COLOR.holy, this.player.x, this.player.y, 16, {
          z: 0.3,
        });
        this.pf.burst("spark", col, this.player.x, this.player.y, 14, {
          z: 0.35,
        });
        this.cameras.main.shake(80, 0.004);
        break;
      }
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
      this.ui.showPause(true);
    } else {
      if (this.mode !== "paused") return;
      this.mode = "playing";
      this.ui.showPause(false);
      this.syncHud();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 主循环                                                               */
  /* ------------------------------------------------------------------ */

  update(_time: number, delta: number): void {
    const run = this.run;
    if (!run || this.mode !== "playing") return;
    const dt = Math.min(delta / 1000, 0.05);
    if (dt <= 0) return;

    run.time += dt;
    if (run.dashCooldown > 0)
      run.dashCooldown = Math.max(0, run.dashCooldown - dt);
    if (run.ultCooldown > 0)
      run.ultCooldown = Math.max(0, run.ultCooldown - dt);
    if (run.invuln > 0) run.invuln = Math.max(0, run.invuln - dt);
    if (run.ultTimer > 0) run.ultTimer = Math.max(0, run.ultTimer - dt);
    if (run.shieldTimer > 0) {
      run.shieldTimer -= dt;
      if (run.shieldTimer <= 0) {
        run.shieldTimer = 0;
        run.shield = 0;
      }
    }

    this.updatePlayer(dt);
    this.updateUltAura(dt);
    this.updateFlow(dt);
    this.updateTerrainTick(dt);
    if (this.mode !== "playing") return;
    this.updatePassiveResource(dt);
    this.updateAutoAttack(dt);
    if (this.mode !== "playing") return;
    this.updateSpawning(dt);
    this.updateEnemies(dt);
    if (this.mode !== "playing") return;
    this.updateBullets(dt);
    if (this.mode !== "playing") return;
    this.updateZones(dt);
    if (this.mode !== "playing") return;
    this.updateCoins(dt);
    if (this.mode !== "playing") return;
    this.updateFx(dt);
    this.syncPlayerSprite();

    this.hudTimer += dt;
    if (this.hudTimer >= HUD_INTERVAL) {
      this.hudTimer = 0;
      this.syncHud();
    }
  }

  private updatePlayer(dt: number): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;

    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      const step = DASH_SPEED * dt;
      moveWithCollision(
        this.map,
        p,
        this.dashDir.x * step,
        this.dashDir.y * step,
      );
    } else {
      const dir = this.readMoveDir();
      if (dir.x !== 0 || dir.y !== 0) {
        this.facing.x = dir.x;
        this.facing.y = dir.y;
      }
      const eff = terrainEffectAt(this.map, p.x, p.y);
      const speed = moveSpeedOf(run) * eff.speedMul;
      moveWithCollision(this.map, p, dir.x * speed * dt, dir.y * speed * dt);
    }

    const regen = run.modifiers.regen + ultRegenPerSec(run);
    if (regen > 0) heal(run, regen * dt);
  }

  /** 世界方向 → 屏幕角度（度，0 = 向右，顺时针），用于 directional 粒子喷射 */
  private screenAngle(dx: number, dy: number): number {
    const s = worldDirToScreen(dx, dy);
    return (Math.atan2(s.y, s.x) * 180) / Math.PI;
  }

  /** 持续型大招（增益类）期间在角色周身持续发射粒子 */
  private updateUltAura(dt: number): void {
    const run = this.run;
    if (!run || run.ultTimer <= 0) return;
    this.auraTimer -= dt;
    if (this.auraTimer > 0) return;
    this.auraTimer = 0.06;
    const col = colorNum(run.classDef.color);
    const ang = run.rng.range(0, Math.PI * 2);
    const rad = run.rng.range(0.35, 0.85);
    const preset =
      run.classDef.id === "hunter" || run.classDef.id === "rogue"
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
      this.flowTimer = FLOW_INTERVAL;
    } else if (this.flowTimer <= 0) {
      this.flow.update(this.map, ptx, pty, p.x, p.y);
      this.flowTimer = FLOW_INTERVAL;
    }
  }

  private updateTerrainTick(dt: number): void {
    const run = this.run;
    if (!run) return;
    this.terrainTimer -= dt;
    if (this.terrainTimer > 0) return;
    this.terrainTimer += TERRAIN_TICK;
    if (this.terrainTimer <= 0) this.terrainTimer = TERRAIN_TICK;

    const pe = terrainEffectAt(this.map, this.player.x, this.player.y);
    if (pe.dot > 0) {
      this.hurtPlayer(pe.dot, false);
      if (this.mode !== "playing") return;
    }
    for (const e of this.enemies) {
      if (!e.active) continue;
      const eff = terrainEffectAt(this.map, e.x, e.y);
      if (eff.dot > 0) this.damageEnemy(e, eff.dot, false, false);
    }
  }

  private updatePassiveResource(dt: number): void {
    const run = this.run;
    if (!run || run.classDef.id !== "priest") return;
    this.priestResTimer += dt;
    if (this.priestResTimer >= PRIEST_RESOURCE_INTERVAL) {
      this.priestResTimer -= PRIEST_RESOURCE_INTERVAL;
      this.gainClassResource(1);
    }
  }

  private updateAutoAttack(dt: number): void {
    const run = this.run;
    if (!run) return;
    this.attackTimer -= dt;
    if (this.attackTimer <= 0) {
      const cast = this.tryAttack();
      this.attackTimer = cast
        ? attackIntervalOf(run, run.classDef.startSkill)
        : 0;
    }
    // 可学习技能：各自独立冷却，冷却结束后在满足条件时自动施放
    for (const skillId of run.learnedSkills) {
      const remaining = run.skillCooldowns[skillId] ?? 0;
      if (remaining > 0) {
        run.skillCooldowns[skillId] = Math.max(0, remaining - dt);
        continue;
      }
      const def = getLearnableSkill(skillId);
      if (!def) continue;
      if (this.tryCastLearnable(def)) {
        run.skillCooldowns[skillId] = skillCooldownTotal(run, def);
      }
    }
  }

  private tryCastLearnable(def: LearnableSkillDef): boolean {
    const run = this.run;
    if (!run) return false;
    const p = this.player;
    const area = run.modifiers.areaMul;
    const col = colorNum(run.classDef.color);
    const base = skillBaseDamage(run, def);
    const critBonus = (def.critBonus ?? 0) + ultCritBonus(run);
    const dotDps =
      (def.dotDps ?? 0) * run.modifiers.damageMul * run.modifiers.skillDmgMul;

    switch (def.kind) {
      case "projectile": {
        const target = this.nearestEnemy(p.x, p.y, def.range * area + 0.6);
        if (!target) return false;
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const baseAngle = Math.atan2(dy, dx);
        this.facing = { x: Math.cos(baseAngle), y: Math.sin(baseAngle) };
        const count = def.count ?? 1;
        const spreadRad = ((def.spread ?? 0) * Math.PI) / 180;
        const start = baseAngle - spreadRad / 2;
        for (let i = 0; i < count; i++) {
          const ang =
            count === 1 ? baseAngle : start + (spreadRad * i) / (count - 1);
          this.spawnBullet(
            p.x + Math.cos(ang) * 0.45,
            p.y + Math.sin(ang) * 0.45,
            ang,
            def.projSpeed,
            base,
            def.projRadius,
            def.aoeRadius * area,
            col,
            critBonus,
            false,
            2.2,
            def.slow ?? 0,
            def.slowDur ?? 0,
            dotDps,
            def.dotDur ?? 0,
          );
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
      case "nova": {
        const radius = def.aoeRadius * area;
        const roll = rollDamage(base, run.modifiers, run.rng, critBonus);
        let hits = 0;
        for (const e of this.enemies) {
          if (!e.active) continue;
          if (Math.hypot(e.x - p.x, e.y - p.y) > radius + e.radius) continue;
          this.damageEnemy(e, roll.amount, roll.crit, true);
          this.applySlow(e, def.slow ?? 0, def.slowDur ?? 0);
          hits++;
        }
        let shielded = false;
        if ((def.shieldPct ?? 0) > 0) {
          const gain = run.maxHp * (def.shieldPct ?? 0);
          run.shield = Math.min(run.maxHp * 0.6, run.shield + gain);
          run.shieldTimer = Math.max(run.shieldTimer, def.duration ?? 4);
          shielded = true;
        }
        if (hits === 0 && !shielded) return false;
        const isIce = (def.slow ?? 0) > 0 && run.classDef.id === "mage";
        this.spawnRing(p.x, p.y, col, radius, 0.3, 0.8);
        this.spawnBurst(p.x, p.y, col, 0.35, radius, 0.24, 0.75);
        this.pf.burst(
          isIce ? "ice" : "spark",
          isIce ? FX_COLOR.ice : col,
          p.x,
          p.y,
          isIce ? 14 : 12,
          { z: 0.35 },
        );
        if (isIce)
          this.pf.burst("shard", FX_COLOR.frost, p.x, p.y, 5, { z: 0.3 });
        if (shielded)
          this.pf.burst("heal", FX_COLOR.holy, p.x, p.y, 8, { z: 0.3 });
        this.cameras.main.shake(60, 0.0035);
        return true;
      }
      case "dash": {
        const target = this.nearestEnemy(p.x, p.y, def.range + 0.6);
        if (!target) return false;
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        this.facing = { x: ux, y: uy };
        const maxDist = Math.min(def.distance ?? 4, Math.max(0, len - 0.7));
        const steps = Math.max(1, Math.ceil(maxDist / 0.25));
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
        const radius = (def.aoeRadius ?? 0) * area;
        if (radius > 0) {
          const roll = rollDamage(base, run.modifiers, run.rng, critBonus);
          for (const e of this.enemies) {
            if (
              e.active &&
              Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius
            ) {
              this.damageEnemy(e, roll.amount, roll.crit, true);
            }
          }
          this.spawnRing(p.x, p.y, col, radius, 0.28, 0.8);
          this.spawnBurst(p.x, p.y, col, 0.4, radius, 0.2, 0.75);
        }
        this.cameras.main.shake(70, 0.004);
        return true;
      }
      case "shield": {
        if (run.shield > 0.5) return false;
        run.shield = Math.min(
          run.maxHp * 0.6,
          run.shield + run.maxHp * (def.shieldPct ?? 0.15),
        );
        run.shieldTimer = Math.max(run.shieldTimer, def.duration ?? 5);
        this.spawnRing(p.x, p.y, col, 1.8, 0.3, 0.8);
        this.pf.burst("heal", col, p.x, p.y, 10, { z: 0.35 });
        this.pf.burst("ember", FX_COLOR.holy, p.x, p.y, 6, { z: 0.3 });
        return true;
      }
      default:
        return false;
    }
  }

  private applySlow(e: EnemyEntity, slow: number, slowDur: number): void {
    if (!e.active || slow <= 0 || slowDur <= 0) return;
    e.slowTimer = Math.max(e.slowTimer, slowDur);
    e.slowMul = Math.min(e.slowMul, slow);
  }

  private applyDot(e: EnemyEntity, dps: number, dur: number): void {
    if (!e.active || dps <= 0 || dur <= 0) return;
    e.dotDps = Math.max(e.dotDps, dps);
    e.dotTimer = Math.max(e.dotTimer, dur);
  }

  private updateSpawning(dt: number): void {
    const run = this.run;
    if (!run) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    const tuning = spawnTuning(run.time);
    this.spawnTimer = tuning.interval;
    for (let i = 0; i < tuning.batch; i++) this.spawnEnemy();
  }

  /* ------------------------------------------------------------------ */
  /* 攻击                                                                 */
  /* ------------------------------------------------------------------ */

  private nearestEnemy(
    x: number,
    y: number,
    maxDist: number,
  ): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestD = maxDist * maxDist;
    for (const e of this.enemies) {
      if (!e.active) continue;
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
    const target = this.nearestEnemy(this.player.x, this.player.y, range + 0.6);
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
    const fx = target.x - p.x;
    const fy = target.y - p.y;
    const flen = Math.hypot(fx, fy) || 1;
    const nx = fx / flen;
    const ny = fy / flen;
    this.facing = { x: nx, y: ny };

    const cosHalf = Math.cos(skill.halfAngle);
    const base = skillBaseDamage(run, skill);
    const critBonus = (skill.critBonus ?? 0) + ultCritBonus(run);
    let hits = 0;
    for (const e of this.enemies) {
      if (!e.active) continue;
      const ex = e.x - p.x;
      const ey = e.y - p.y;
      const d = Math.hypot(ex, ey);
      if (d > range + e.radius) continue;
      if (d > 0.05 && (ex * nx + ey * ny) / d < cosHalf) continue;
      const roll = rollDamage(base, run.modifiers, run.rng, critBonus);
      this.damageEnemy(e, roll.amount, roll.crit, true);
      hits++;
    }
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
    if (hits > 0) {
      if (def.id === "warrior") this.gainClassResource(10 * Math.min(hits, 3));
      else if (def.id === "paladin") this.gainClassResource(Math.min(hits, 2));
    }
  }

  private castStrike(target: EnemyEntity): void {
    const run = this.run;
    if (!run) return;
    const def = run.classDef;
    const skill = def.startSkill;
    const base = skillBaseDamage(run, skill);
    const critBonus = (skill.critBonus ?? 0) + ultCritBonus(run);
    const roll = rollDamage(base, run.modifiers, run.rng, critBonus);
    const tx = target.x;
    const ty = target.y;
    const col = colorNum(def.color);
    this.damageEnemy(target, roll.amount, roll.crit, true);
    this.spawnBurst(tx, ty, col, 0.3, 1.15, 0.16, 0.6);
    this.pf.burst("spark", col, tx, ty, 6, { z: 0.35 });
    this.pf.burst("shard", col, tx, ty, 2, { z: 0.3 });
    this.gainClassResource(1);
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

    const base = skillBaseDamage(run, skill);
    const critBonus = (skill.critBonus ?? 0) + ultCritBonus(run);

    if (def.id === "mage") {
      const charge = consumeMageCharge(run.resource, def.resource.max);
      run.resource = charge.resource;
      const empowered = charge.empowered;
      const aoe = skill.aoeRadius * area * (empowered ? 1.85 : 1);
      const dmg = base * (empowered ? 1.9 : 1);
      const speed = skill.projSpeed * (empowered ? 0.88 : 1);
      this.spawnBullet(
        p.x + ux * 0.45,
        p.y + uy * 0.45,
        Math.atan2(uy, ux),
        speed,
        dmg,
        skill.projRadius * (empowered ? 1.5 : 1),
        aoe,
        empowered ? 0xffd166 : 0xff8a3d,
        critBonus,
        false,
        2.4,
      );
      this.pf.burst(
        "spark",
        empowered ? FX_COLOR.fireHot : FX_COLOR.fire,
        p.x + ux * 0.45,
        p.y + uy * 0.45,
        empowered ? 8 : 4,
        { z: 0.55, angle: this.screenAngle(ux, uy), spread: 30 },
      );
    } else if (def.id === "hunter") {
      this.spawnBullet(
        p.x + ux * 0.45,
        p.y + uy * 0.45,
        Math.atan2(uy, ux),
        skill.projSpeed,
        base,
        skill.projRadius,
        0,
        0xd6f08a,
        critBonus,
        true,
        1.8,
      );
      this.pf.burst("spark", 0xd6f08a, p.x + ux * 0.45, p.y + uy * 0.45, 3, {
        z: 0.55,
        angle: this.screenAngle(ux, uy),
        spread: 25,
      });
    } else {
      // 牧师惩击
      this.spawnBullet(
        p.x + ux * 0.45,
        p.y + uy * 0.45,
        Math.atan2(uy, ux),
        skill.projSpeed,
        base,
        skill.projRadius,
        0,
        0xfff0b8,
        critBonus,
        false,
        2.2,
      );
      this.pf.burst("spark", 0xfff0b8, p.x + ux * 0.45, p.y + uy * 0.45, 3, {
        z: 0.55,
        angle: this.screenAngle(ux, uy),
        spread: 25,
      });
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
    slow = 0,
    slowDur = 0,
    dotDps = 0,
    dotDur = 0,
  ): void {
    const slot = this.bullets.find((b) => !b.active);
    if (!slot) return;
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
    slot.gainFocus = gainFocus;
    slot.trailTimer = 0;
    slot.slow = slow;
    slot.slowDur = slowDur;
    slot.dotDps = dotDps;
    slot.dotDur = dotDur;
    let spr = slot.sprite;
    if (!spr) {
      spr = this.add.image(0, 0, "fx-bullet").setOrigin(0.5, 0.5);
      slot.sprite = spr;
    }
    spr
      .setTexture("fx-bullet")
      .setVisible(true)
      .setActive(true)
      .setTint(color)
      .setAlpha(0.95)
      .setScale(clamp(slot.radius * 3.4, 0.55, 2.6));
    const s = toScreen(x, y, 0.55);
    spr.setPosition(s.x, s.y).setDepth(depthOf(x, y) + 0.45);
  }

  /* ------------------------------------------------------------------ */
  /* 职业资源与终结技                                                     */
  /* ------------------------------------------------------------------ */

  private gainClassResource(amount: number): void {
    const run = this.run;
    if (!run) return;
    const def = run.classDef;
    if (def.id === "mage") return; // 法师在施放时结算充能
    const res = gainResource(run.resource, def.resource.max, amount);
    run.resource = res.resource;
    if (res.full) this.castFinisher();
  }

  private castFinisher(): void {
    const run = this.run;
    if (!run) return;
    const def = run.classDef;
    const skill = def.startSkill;
    const area = run.modifiers.areaMul;
    const p = this.player;
    const col = colorNum(def.color);
    run.resource = resetResource();

    switch (def.id) {
      case "warrior": {
        const radius = 3.6 * area;
        const roll = rollDamage(
          skillBaseDamage(run, skill) * 2.4,
          run.modifiers,
          run.rng,
          ultCritBonus(run),
        );
        for (const e of this.enemies) {
          if (
            e.active &&
            Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius
          ) {
            this.damageEnemy(e, roll.amount, roll.crit, true);
          }
        }
        this.spawnRing(p.x, p.y, col, radius, 0.3, 0.85);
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
            skillBaseDamage(run, skill) * 0.9,
            skill.projRadius,
            0,
            0xf6e27a,
            ultCritBonus(run),
            false,
            1.5,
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
        const base = skillBaseDamage(run, skill) * 5.0;
        if (target) {
          const roll = rollDamage(base, run.modifiers, run.rng, 0, true);
          const tx = target.x;
          const ty = target.y;
          this.damageEnemy(target, roll.amount, true, true);
          this.spawnBurst(tx, ty, col, 0.45, 1.6, 0.2, 0.85);
          this.pf.burst("spark", col, tx, ty, 10, { z: 0.4 });
          this.pf.burst("shard", col, tx, ty, 5, { z: 0.35 });
        } else {
          const roll = rollDamage(base, run.modifiers, run.rng, 0, true);
          const fx = p.x + this.facing.x * 1.4;
          const fy = p.y + this.facing.y * 1.4;
          for (const e of this.enemies) {
            if (e.active && Math.hypot(e.x - fx, e.y - fy) < 1.5)
              this.damageEnemy(e, roll.amount, true, true);
          }
          this.spawnBurst(fx, fy, col, 0.4, 1.5, 0.2, 0.8);
          this.pf.burst("spark", col, fx, fy, 8, { z: 0.4 });
          this.pf.burst("shard", col, fx, fy, 4, { z: 0.35 });
        }
        this.cameras.main.shake(60, 0.004);
        break;
      }
      case "priest": {
        heal(run, run.maxHp * 0.18);
        run.shield = Math.min(run.maxHp * 0.6, run.shield + run.maxHp * 0.2);
        run.shieldTimer = 6;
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
          skillBaseDamage(run, skill) * 0.62,
          col,
          0,
          1,
        );
        this.pf.burst("heal", col, p.x, p.y, 10, { z: 0.25 });
        this.pf.burst("spark", FX_COLOR.holy, p.x, p.y, 6, { z: 0.3 });
        this.cameras.main.shake(50, 0.003);
        break;
      }
      case "mage":
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 刷怪与敌人                                                           */
  /* ------------------------------------------------------------------ */

  private spawnEnemy(): void {
    const run = this.run;
    if (!run) return;
    const slot = this.enemies.find((e) => !e.active);
    if (!slot) return;
    const tuning = spawnTuning(run.time);
    const kind: EnemyKindId = pickEnemyKind(run.time, run.rng);
    const def = getEnemy(kind);
    const p = this.player;
    let x = 0;
    let y = 0;
    let ok = false;
    for (let attempt = 0; attempt < 6; attempt++) {
      const ang = run.rng.range(0, Math.PI * 2);
      const rad = 11 + run.rng.range(0, 3.5);
      x = p.x + Math.cos(ang) * rad;
      y = p.y + Math.sin(ang) * rad;
      if (x < 1.5 || y < 1.5 || x > this.map.w - 1.5 || y > this.map.h - 1.5)
        continue;
      if (isBlockedAt(this.map, x, y, def.radius)) continue;
      if (Math.hypot(x - p.x, y - p.y) < 5.5) continue;
      ok = true;
      break;
    }
    if (!ok) return;

    slot.active = true;
    slot.def = def;
    slot.x = x;
    slot.y = y;
    slot.radius = def.radius;
    slot.maxHp = def.hp * tuning.hpMul;
    slot.hp = slot.maxHp;
    slot.damage = def.damage * tuning.dmgMul;
    slot.speed = def.speed * (1 + Math.min(0.3, run.time * 0.0004));
    slot.xp = def.xp;
    slot.contactCd = 0;
    slot.hitFlash = 0;
    slot.slowTimer = 0;
    slot.slowMul = 1;
    slot.dotTimer = 0;
    slot.dotDps = 0;
    let spr = slot.sprite;
    if (!spr) {
      spr = this.add
        .image(0, 0, `enemy-${def.id}`)
        .setOrigin(0.5, UNIT_ORIGIN_Y);
      slot.sprite = spr;
    }
    spr
      .setTexture(`enemy-${def.id}`)
      .setVisible(true)
      .setActive(true)
      .clearTint()
      .setAlpha(1)
      .setOrigin(0.5, UNIT_ORIGIN_Y);
    this.syncEnemySprite(slot);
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
    for (const e of this.enemies) {
      if (!e.active) continue;
      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        if (e.hitFlash <= 0 && e.sprite) e.sprite.clearTint();
      }
      if (e.contactCd > 0) e.contactCd -= dt;
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowMul = 1;
      }
      if (e.dotTimer > 0) {
        e.dotTimer -= dt;
        e.hp -= e.dotDps * dt;
        if (e.hp <= 0) {
          this.killEnemy(e);
          continue;
        }
      }

      this.flow.directionAt(e.x, e.y, this.tmpDir);
      const eff = terrainEffectAt(this.map, e.x, e.y);
      const speed = e.speed * e.slowMul * eff.speedMul;
      if (speed > 0) {
        moveWithCollision(
          this.map,
          e,
          this.tmpDir.x * speed * dt,
          this.tmpDir.y * speed * dt,
        );
      }

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d < e.radius + p.radius && e.contactCd <= 0) {
        e.contactCd = 0.8;
        if (run.invuln <= 0) {
          this.hurtPlayer(e.damage, true);
          if (this.mode !== "playing") return;
        }
        if (d > 1e-3 && e.active) {
          moveWithCollision(this.map, e, (-dx / d) * 0.25, (-dy / d) * 0.25);
        }
      }

      this.syncEnemySprite(e);
    }
  }

  private damageEnemy(
    e: EnemyEntity,
    amount: number,
    crit: boolean,
    showText: boolean,
  ): void {
    if (!e.active) return;
    e.hp -= amount;
    if (e.hitFlash <= 0) e.hitFlash = 0.07;
    if (e.sprite) e.sprite.setTintFill(0xffffff);
    if (showText) this.spawnFloatText(e.x, e.y, amount, crit);
    if (crit && showText) {
      this.pf.burst("spark", FX_COLOR.gold, e.x, e.y, 3, { z: 0.45 });
    }
    if (e.hp <= 0) this.killEnemy(e);
  }

  private killEnemy(e: EnemyEntity): void {
    if (!e.active) return;
    e.active = false;
    if (e.sprite) e.sprite.setVisible(false).setActive(false).clearTint();
    const run = this.run;
    if (!run) return;
    run.kills += 1;
    const col = colorNum(e.def.color);
    const big = e.xp >= 3;
    this.spawnBurst(e.x, e.y, col, 0.25, 1.0, 0.2, 0.55);
    this.pf.burst("shard", col, e.x, e.y, big ? 8 : 4, { z: 0.3 });
    this.pf.burst("spark", col, e.x, e.y, big ? 5 : 2, { z: 0.35 });
    this.dropCoin(e.x, e.y, e.xp);
    if (e.xp >= 3) this.dropCoin(e.x, e.y, 1);
  }

  /* ------------------------------------------------------------------ */
  /* 弹体、爆炸与区域                                                     */
  /* ------------------------------------------------------------------ */

  private updateBullets(dt: number): void {
    const run = this.run;
    if (!run) return;
    const mods = run.modifiers;
    for (const b of this.bullets) {
      if (!b.active) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      b.trailTimer -= dt;
      if (b.trailTimer <= 0) {
        b.trailTimer = 0.055;
        this.pf.emit("trail", b.color, b.x, b.y, 0.55);
      }
      if (b.life <= 0) {
        this.deactivateBullet(b);
        continue;
      }
      if (isBlockedPoint(this.map, b.x, b.y)) {
        if (b.aoeRadius > 0) {
          this.explode(
            b.x,
            b.y,
            b.aoeRadius,
            b.baseDamage,
            b.color,
            b.critBonus,
            b.slow,
            b.slowDur,
            b.dotDps,
            b.dotDur,
          );
        }
        this.deactivateBullet(b);
        continue;
      }

      let hit = false;
      for (const e of this.enemies) {
        if (!e.active) continue;
        const rr = e.radius + b.radius;
        if (Math.abs(e.x - b.x) > rr || Math.abs(e.y - b.y) > rr) continue;
        if (Math.hypot(e.x - b.x, e.y - b.y) > rr) continue;
        if (b.aoeRadius > 0) {
          this.explode(
            b.x,
            b.y,
            b.aoeRadius,
            b.baseDamage,
            b.color,
            b.critBonus,
            b.slow,
            b.slowDur,
            b.dotDps,
            b.dotDur,
          );
        } else {
          const roll = rollDamage(b.baseDamage, mods, run.rng, b.critBonus);
          this.damageEnemy(e, roll.amount, roll.crit, true);
          this.applySlow(e, b.slow, b.slowDur);
          this.applyDot(e, b.dotDps, b.dotDur);
          this.spawnBurst(b.x, b.y, b.color, 0.18, 0.7, 0.15, 0.5);
          this.pf.burst("spark", b.color, b.x, b.y, 3, { z: 0.55 });
          if (b.gainFocus && run.classDef.id === "hunter")
            this.gainClassResource(22);
        }
        hit = true;
        break;
      }
      if (hit) {
        this.deactivateBullet(b);
        continue;
      }
      if (b.sprite) {
        const s = toScreen(b.x, b.y, 0.55);
        b.sprite.setPosition(s.x, s.y).setDepth(depthOf(b.x, b.y) + 0.45);
      }
    }
  }

  private deactivateBullet(b: BulletEntity): void {
    b.active = false;
    if (b.sprite) b.sprite.setVisible(false).setActive(false);
  }

  private explode(
    x: number,
    y: number,
    radius: number,
    baseDamage: number,
    color: number,
    critBonus: number,
    slow = 0,
    slowDur = 0,
    dotDps = 0,
    dotDur = 0,
  ): void {
    const run = this.run;
    if (!run) return;
    const roll = rollDamage(baseDamage, run.modifiers, run.rng, critBonus);
    for (const e of this.enemies) {
      if (!e.active) continue;
      if (Math.hypot(e.x - x, e.y - y) <= radius + e.radius) {
        this.damageEnemy(e, roll.amount, roll.crit, true);
        this.applySlow(e, slow, slowDur);
        this.applyDot(e, dotDps, dotDur);
      }
    }
    const big = radius > 2.2;
    this.spawnRing(x, y, color, radius, 0.26, 0.75);
    this.spawnBurst(x, y, color, 0.3, radius * 1.1, 0.32, 0.85);
    this.pf.burst("ember", color, x, y, big ? 14 : 8, { z: 0.4 });
    this.pf.burst("spark", FX_COLOR.fireHot, x, y, big ? 12 : 6, { z: 0.4 });
    this.pf.burst("shard", color, x, y, big ? 6 : 3, { z: 0.35 });
    if (big) this.cameras.main.shake(80, 0.006);
  }

  private spawnZone(
    x: number,
    y: number,
    radius: number,
    duration: number,
    tickInterval: number,
    damage: number,
    color: number,
    slow: number,
    slowMul: number,
  ): void {
    const slot = this.zones.find((z) => !z.active);
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.timeLeft = duration;
    slot.tickInterval = tickInterval;
    slot.tickTimer = Math.min(0.15, tickInterval * 0.5);
    slot.damage = damage;
    slot.color = color;
    slot.slow = slow;
    slot.slowMul = slowMul;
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
    this.pf.burst(slow > 0 ? "ice" : "heal", color, x, y, 12, { z: 0.25 });
  }

  private updateZones(dt: number): void {
    const run = this.run;
    if (!run) return;
    for (const z of this.zones) {
      if (!z.active) continue;
      z.timeLeft -= dt;
      z.tickTimer -= dt;
      if (z.tickTimer <= 0) {
        z.tickTimer += z.tickInterval;
        const isIce = z.slow > 0;
        for (let i = 0; i < 3; i++) {
          const ang = run.rng.range(0, Math.PI * 2);
          const rr = Math.sqrt(run.rng.next()) * z.radius;
          this.pf.burst(
            isIce ? "ice" : "heal",
            isIce ? FX_COLOR.ice : z.color,
            z.x + Math.cos(ang) * rr,
            z.y + Math.sin(ang) * rr,
            2,
            { z: 0.2 },
          );
        }
        const roll = rollDamage(
          z.damage,
          run.modifiers,
          run.rng,
          ultCritBonus(run),
        );
        for (const e of this.enemies) {
          if (!e.active) continue;
          if (Math.hypot(e.x - z.x, e.y - z.y) <= z.radius + e.radius) {
            this.damageEnemy(e, roll.amount, roll.crit, false);
            if (z.slow > 0 && e.active) {
              e.slowTimer = Math.max(e.slowTimer, 0.7);
              e.slowMul = Math.min(e.slowMul, z.slowMul);
            }
          }
        }
      }
      if (z.timeLeft <= 0) {
        z.active = false;
        if (z.ring) z.ring.setVisible(false).setActive(false);
        if (z.fill) z.fill.setVisible(false).setActive(false);
      } else if (z.fill) {
        z.fill.setAlpha(0.2 + 0.08 * Math.sin(run.time * 9 + z.x));
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 金币 / 经验                                                          */
  /* ------------------------------------------------------------------ */

  private dropCoin(x: number, y: number, value: number): void {
    const run = this.run;
    if (!run) return;
    const slot = this.coins.find((c) => !c.active);
    if (!slot) return;
    const ang = run.rng.range(0, Math.PI * 2);
    const sp = run.rng.range(1.2, 2.8);
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = Math.cos(ang) * sp;
    slot.vy = Math.sin(ang) * sp;
    slot.value = value;
    slot.age = 0;
    slot.magnet = false;
    let spr = slot.sprite;
    if (!spr) {
      spr = this.add.image(0, 0, "fx-coin").setOrigin(0.5, 0.5);
      slot.sprite = spr;
    }
    spr.setVisible(true).setActive(true).setAlpha(1);
    this.syncCoinSprite(slot);
  }

  private syncCoinSprite(c: CoinEntity): void {
    const spr = c.sprite;
    if (!spr) return;
    const s = toScreen(c.x, c.y, 0.18);
    spr.setPosition(s.x, s.y).setDepth(depthOf(c.x, c.y) + 0.2);
  }

  private updateCoins(dt: number): void {
    const run = this.run;
    if (!run) return;
    const p = this.player;
    const pickupRadius = 2.4 * run.modifiers.pickupMul;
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
      if (!c.magnet && d < pickupRadius) c.magnet = true;
      if (c.magnet) {
        const cur = Math.hypot(c.vx, c.vy);
        const speed = Math.min(13, cur + 30 * dt);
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
    }
  }

  private collectCoin(c: CoinEntity): void {
    const run = this.run;
    if (!run) return;
    c.active = false;
    if (c.sprite) c.sprite.setVisible(false).setActive(false);
    run.gold += c.value;
    const gained = addXp(run, c.value);
    this.spawnBurst(c.x, c.y, 0xf6cf5c, 0.15, 0.6, 0.14, 0.5);
    this.pf.burst("spark", FX_COLOR.gold, c.x, c.y, 3, { z: 0.25 });
    if (gained > 0 && run.pendingLevelUps > 0) this.openNextLevelUp();
  }

  /* ------------------------------------------------------------------ */
  /* 升级三选一                                                           */
  /* ------------------------------------------------------------------ */

  private openNextLevelUp(): void {
    const run = this.run;
    if (!run) return;
    if (run.pendingLevelUps <= 0) {
      this.mode = "playing";
      run.invuln = Math.max(run.invuln, 0.35);
      this.syncHud();
      return;
    }
    run.pendingLevelUps -= 1;
    this.resetStick();
    this.mode = "levelup";
    this.pf.burst("ember", FX_COLOR.gold, this.player.x, this.player.y, 14, {
      z: 0.3,
    });
    this.offeredCards = rollCards(run, run.rng, MAX_LEVELUP_CHOICES);
    this.ui.showLevelUp(this.offeredCards, run.level, run.cardStacks);
    this.syncHud();
  }

  private onPickCard(cardId: string): void {
    const run = this.run;
    if (!run || this.mode !== "levelup") return;
    if (!this.offeredCards.some((c) => c.id === cardId)) return;
    pickCard(run, cardId);
    this.offeredCards = [];
    this.ui.hideLevelUp();
    this.syncHud();
    this.openNextLevelUp();
  }

  /* ------------------------------------------------------------------ */
  /* 受伤与死亡                                                           */
  /* ------------------------------------------------------------------ */

  private hurtPlayer(raw: number, refreshInvuln: boolean): void {
    const run = this.run;
    if (!run || this.mode !== "playing") return;
    const before = run.hp + run.shield;
    applyDamage(run, raw);
    if (refreshInvuln) run.invuln = Math.max(run.invuln, 0.35);
    const after = run.hp + run.shield;
    if (after < before) {
      this.cameras.main.shake(70, 0.004, true);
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
      if (run.classDef.id === "warrior" && run.hp > 0)
        this.gainClassResource(8);
    }
    if (run.hp <= 0) this.die();
  }

  private die(): void {
    const run = this.run;
    if (!run) return;
    this.mode = "dead";
    run.ultTimer = 0;
    this.dashTimer = 0;
    this.resetStick();
    this.playerSprite.setAlpha(0.35);
    this.ui.showGameOver({
      classDef: run.classDef,
      time: run.time,
      level: run.level,
      kills: run.kills,
      gold: run.gold,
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

  private updateFx(dt: number): void {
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
    const ox = run.rng.range(-0.22, 0.22);
    const oy = run.rng.range(-0.22, 0.22);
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

  private syncPlayerSprite(): void {
    const p = this.player;
    const s = toScreen(p.x, p.y);
    const run = this.run;
    const flicker = run ? run.invuln > 0 : false;
    this.playerSprite.setPosition(s.x, s.y).setDepth(depthOf(p.x, p.y));
    this.playerSprite.setAlpha(flicker ? 0.72 : 1);
  }

  /* ------------------------------------------------------------------ */
  /* HUD                                                                  */
  /* ------------------------------------------------------------------ */

  private syncHud(): void {
    const run = this.run;
    if (!run) return;
    const eff = terrainEffectAt(this.map, this.player.x, this.player.y);
    let terrainText = "";
    if (eff.kind !== "floor" && !isBlockedKind(eff.kind)) {
      terrainText = eff.label;
      if (eff.speedMul !== 1) terrainText += ` 移速×${eff.speedMul}`;
      if (eff.dot > 0) terrainText += ` · 每跳 -${eff.dot}`;
    }
    this.ui.updateHud({
      classDef: run.classDef,
      time: run.time,
      level: run.level,
      xp: run.xp,
      xpToNext: run.xpToNext,
      hp: run.hp,
      maxHp: run.maxHp,
      shield: run.shield,
      kills: run.kills,
      gold: run.gold,
      resource: run.resource,
      ultCooldown: run.ultCooldown,
      ultCooldownMax:
        run.classDef.ultimate.cooldown * run.modifiers.cooldownMul,
      ultActive: run.ultTimer > 0,
      dashCooldown: run.dashCooldown,
      dashCooldownMax: DASH_COOLDOWN * run.modifiers.cooldownMul,
      terrainText,
      learnedSkills: run.learnedSkills.map((id) => {
        const d = getLearnableSkill(id);
        return {
          id,
          name: d?.name ?? id,
          remaining: run.skillCooldowns[id] ?? 0,
          total: d ? skillCooldownTotal(run, d) : 1,
        };
      }),
    });
  }
}

export const GAME_SCENES = [BootScene, GameScene];
