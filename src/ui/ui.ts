/**
 * DOM 覆盖层界面：开始页、HUD、升级四选一与重抽、暂停、结算。
 * 不依赖 Phaser；游戏场景通过回调驱动。
 */
import { CLASSES, type ClassDef, type ClassId } from "../core/classes";
import { cardIconAccentColor, skillElementAccent } from "../core/artStyle";
import { cardCategoryLabel, type CardDef } from "../core/cards";
import {
  isRerollHotkey,
  levelUpHotkeyIndex,
  resourceBars,
  ultButtonState,
  type HudStatusEffect,
} from "./hudState";
import {
  CLASS_ICON,
  CLASS_PORTRAIT,
  CLASS_SKILL_ICON,
  DASH_ICON,
  SKILL_ICON,
  START_SKILL_ICON,
  ULT_ICON,
  TERRAIN_ICON,
  cardIconSvg,
  icon,
} from "./icons";
import {
  MAP_SELECTIONS,
  listLandmarks,
  parseMapSelectionParam,
  type MapSelectionId,
} from "../core/mapgen";
import {
  MINIMAP_RADIUS_TILES,
  MINIMAP_SIZE,
  compassMarkers,
  writeMinimapPixels,
} from "../core/minimap";
import type { GameMap } from "../core/terrain";
import { landmarkMarkerStyle, type LandmarkStore } from "../core/landmarks";
import {
  regionStatusAt,
  visitedRegionCount,
  type RegionStore,
} from "../core/regions";
import { MINIMAP_HIDDEN_MEDIA_QUERY, PAGE_SCALE } from "../core/viewport";
import { getLearnableSkill } from "../core/skills";

const FAN_OF_KNIVES_ENERGY_COST =
  getLearnableSkill("fan-of-knives")?.energyCost ?? 80;

export interface UiCallbacks {
  onStart(classId: ClassId, mapId: MapSelectionId, seedInput: string): void;
  onPickCard(cardId: string): void;
  onReroll(): void;
  /** 点击 / 触屏施放主动技能槽（0=初始技能，1–6=已学技能） */
  onCastSkill(slotIndex: number): void;
  onUlt(): void;
  onDash(): void;
  /** 施放固定职业主动技能（法师唤醒） */
  onClassSkill(): void;
  onPauseToggle(): void;
  onResume(): void;
  onRestartSame(): void;
  onBackToStart(): void;
  onToggleAudio(): void;
  onBossClearChoice(continueEndless: boolean): void;
  /** 开始页切换选中职业时触发（用于展示台即时换人与技能预览） */
  onClassPreview?(classId: ClassId): void;
}

export interface HudData {
  classDef: ClassDef;
  time: number;
  level: number;
  xp: number;
  xpToNext: number;
  hp: number;
  maxHp: number;
  shield: number;
  kills: number;
  gold: number;
  resource: number;
  /** 第二资源：能量（潜行者） */
  energy: number;
  energyMax: number;
  /** 当前实际每秒回蓝（含冷却缩放与回蓝宝珠加成） */
  manaRegen: number;
  ultCooldown: number;
  ultCooldownMax: number;
  ultActive: boolean;
  /** 持续型大招剩余增益秒数（瞬发大招为 0） */
  ultRemaining: number;
  /** 固定职业主动技能（法师唤醒）冷却 / 持续 / 受击减半状态 */
  classSkillCooldown: number;
  classSkillCooldownMax: number;
  classSkillActive: boolean;
  classSkillRemaining: number;
  classSkillHalved: boolean;
  /** 护盾层数类职业技能（萨满大地护盾）当前层数与上限；非层数技能为 0 */
  classSkillCharges: number;
  classSkillChargesMax: number;
  /** 当前生效的全部 Buff / Debuff 状态栏 */
  statusEffects: HudStatusEffect[];
  /** 最近一次终结技触发后的 HUD 闪光强度（0–1） */
  finisherFlash: number;
  /** 战士狂怒旋风剩余冷却（秒，0 表示就绪） */
  finisherCooldown: number;
  /** 潜行者切割增益：剩余秒数与普攻攻速倍率（未生效为 0 / 1） */
  sliceTimer: number;
  sliceSpeedMul: number;
  /** 潜行者血刃增益：剩余秒数、普攻伤害倍率与吸血比例（未生效为 0 / 1 / 0） */
  bloodTimer: number;
  bloodDmgMul: number;
  bloodHealPct: number;
  /** 潜行者隐身剩余秒数（0 表示未隐身） */
  stealthTimer: number;
  /** 潜行者闪避增益剩余秒数（0 表示未生效） */
  evasionTimer: number;
  /** 潜行者隐身结束后近战闪避剩余秒数（0 表示未生效） */
  meleeEvasionTimer: number;
  dashCooldown: number;
  dashCooldownMax: number;
  terrainText: string;
  /** 当前地形类型（lava / ice / swamp / grass / rune，用于 HUD 图标） */
  terrainKind: string;
  /** 技能槽：初始技能（自动连续攻击）+ 已学会的可学习技能（1–6 键主动施放） */
  skillSlots: Array<{
    id: string;
    /** 键位提示（1–6） */
    key: string;
    name: string;
    remaining: number;
    total: number;
    /** 精研等级 0–3（3 = 觉醒） */
    mastery: number;
    /** 法力消耗；非法力职业 / 无消耗为 0 */
    manaCost: number;
    /** 能量消耗（潜行者刀扇等）；无消耗为 0 */
    energyCost: number;
    /** 怒气消耗（战士可学习技能）；无消耗为 0 */
    rageCost: number;
    /** 连击点门槛（毒雾喷吐需至少 1 点）；无要求为 0 */
    comboCost: number;
    /** 是否为初始技能槽 */
    isStart: boolean;
  }>;
  /** 连杀状态 */
  combo: number;
  comboTimerPct: number;
  comboBonusPct: number;
  /** 初始技能精研等级 0–3 */
  startMastery: number;
  /** 当前持有圣遗物（用于 HUD 图标栏） */
  relics: Array<{ cardId: string; name: string; stars: number }>;
  /** 狂热宝珠剩余秒数 */
  frenzyRemaining: number;
}

export interface GameOverData {
  classDef: ClassDef;
  time: number;
  level: number;
  kills: number;
  gold: number;
  comboBest: number;
  perfectDodges: number;
  seed: number;
  mapName?: string;
  victory?: boolean;
  bossKills?: number;
  walletGained?: number;
  walletTotal?: number;
  totalHealed?: number;
  peakDps?: number;
  damageBreakdown?: Array<{ label: string; damage: number; pct: number }>;
  /** 局外存档是否成功持久化（false 时结算页不宣称已写入） */
  metaSaved?: boolean;
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function esc(text: string): string {
  return text.replace(
    /[&<>"]/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] ?? ch,
  );
}

function $(selector: string, root: ParentNode = document): HTMLElement {
  const el = root.querySelector(selector);
  if (!(el instanceof HTMLElement)) throw new Error(`UI 元素缺失：${selector}`);
  return el;
}

export class Ui {
  private readonly root: HTMLElement;
  private readonly cb: UiCallbacks;
  private selectedClass: ClassId = "warrior";
  private selectedMap: MapSelectionId = "wilds-infinite";
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private minimapImageData: ImageData | null = null;
  private readonly minimapHiddenQuery: MediaQueryList | null;
  private currentCards: CardDef[] = [];
  private picked = false;
  private rerollsLeft = 0;

  private readonly dangerEl: HTMLElement;
  private readonly startEl: HTMLElement;
  private readonly hudEl: HTMLElement;
  private readonly levelupEl: HTMLElement;
  private readonly pauseEl: HTMLElement;
  private readonly gameoverEl: HTMLElement;

  private readonly classGrid: HTMLElement;
  private readonly mapPicker: HTMLElement;
  private readonly seedInputEl: HTMLInputElement;
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapLabel: HTMLElement;
  private readonly compassHint: HTMLElement;
  private readonly hudClassDot: HTMLElement;
  private readonly hudClassName: HTMLElement;
  private readonly hudClassRole: HTMLElement;
  private readonly hudLevel: HTMLElement;
  private readonly hudHpFill: HTMLElement;
  private readonly hudShieldFill: HTMLElement;
  private readonly hudHpText: HTMLElement;
  private readonly hudXpFill: HTMLElement;
  private readonly hudResBar: HTMLElement;
  private readonly hudResFill: HTMLElement;
  private readonly hudResText: HTMLElement;
  private readonly hudResName: HTMLElement;
  private readonly hudResNext: HTMLElement;
  private readonly hudEnergyRow: HTMLElement;
  private readonly hudEnergyBar: HTMLElement;
  private readonly hudEnergyFill: HTMLElement;
  private readonly hudEnergyText: HTMLElement;
  private readonly hudEnergyName: HTMLElement;
  private readonly hudTime: HTMLElement;
  private readonly hudKills: HTMLElement;
  private readonly hudGold: HTMLElement;
  private readonly hudCombo: HTMLElement;
  private readonly hudMastery: HTMLElement;
  private readonly hudRelicsEl: HTMLElement;
  private readonly hudFrenzyEl: HTMLElement;
  private readonly hudStatusEl: HTMLElement;
  private statusHudKey = "";
  private terrainHudKey = "";
  private readonly bossBarEl: HTMLElement;
  private readonly bossNameEl: HTMLElement;
  private readonly bossHpTextEl: HTMLElement;
  private readonly bossFillEl: HTMLElement;
  private readonly hudTerrain: HTMLElement;
  private readonly hudBanner: HTMLElement;
  private readonly hudBannerTitle: HTMLElement;
  private readonly hudBannerSub: HTMLElement;
  private readonly hudUlt: HTMLButtonElement;
  private readonly hudAudio: HTMLButtonElement;
  private readonly hudUltCd: HTMLElement;
  private readonly hudUltIcon: HTMLElement;
  private readonly hudUltLabel: HTMLElement;
  private readonly hudDash: HTMLButtonElement;
  private readonly hudDashCd: HTMLElement;
  private readonly hudClassSkill: HTMLButtonElement;
  private readonly hudClassSkillIcon: HTMLElement;
  private readonly hudClassSkillLabel: HTMLElement;
  private readonly hudClassSkillCd: HTMLElement;
  private readonly hudSkillsEl: HTMLElement;
  private skillKey = "";
  private readonly skillEls = new Map<
    string,
    { root: HTMLElement; cd: HTMLElement }
  >();
  private relicHudKey = "";
  private readonly bossClearEl: HTMLElement;
  private readonly metaSummaryEl: HTMLElement;
  private readonly overDamageEl: HTMLElement;
  private readonly overWalletEl: HTMLElement;
  private readonly overSubEl: HTMLElement;
  private readonly levelupTitle: HTMLElement;
  private readonly levelupSub: HTMLElement;
  private readonly cardRow: HTMLElement;
  private readonly rerollBtn: HTMLButtonElement;
  private readonly overTitle: HTMLElement;
  private readonly overPortraitWrap: HTMLElement;
  private readonly overPortraitImg: HTMLImageElement;
  private readonly overStats: HTMLElement;
  private readonly overSeed: HTMLElement;
  private readonly joystickEl: HTMLElement;
  private readonly joyKnobEl: HTMLElement;

  constructor(root: HTMLElement, cb: UiCallbacks) {
    this.root = root;
    this.cb = cb;
    this.root.innerHTML = this.template();

    this.dangerEl = $("#danger-vignette", this.root);
    this.startEl = $("#start-screen", this.root);
    this.hudEl = $("#hud", this.root);
    this.levelupEl = $("#levelup", this.root);
    this.pauseEl = $("#pause", this.root);
    this.gameoverEl = $("#gameover", this.root);

    this.classGrid = $(".class-grid", this.startEl);
    this.mapPicker = $("#map-picker", this.startEl);
    const seedInput = $("#map-seed-input", this.startEl);
    if (!(seedInput instanceof HTMLInputElement)) {
      throw new Error("种子输入框缺失");
    }
    this.seedInputEl = seedInput;
    const canvasEl = $("#minimap", this.hudEl);
    if (!(canvasEl instanceof HTMLCanvasElement)) {
      throw new Error("小地图画布缺失");
    }
    this.minimapCanvas = canvasEl;
    this.minimapLabel = $("#minimap-label", this.hudEl);
    this.compassHint = $("#compass-hint", this.hudEl);
    this.minimapHiddenQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia(MINIMAP_HIDDEN_MEDIA_QUERY)
        : null;
    const initialMap = parseMapSelectionParam(
      new URLSearchParams(window.location.search).get("map"),
    );
    if (initialMap) this.selectedMap = initialMap;
    this.renderMapOptions();
    this.hudClassDot = $("#hud-class-dot", this.hudEl);
    this.hudClassName = $("#hud-class-name", this.hudEl);
    this.hudClassRole = $("#hud-class-role", this.hudEl);
    this.hudLevel = $("#hud-level", this.hudEl);
    this.hudHpFill = $("#hud-hp-fill", this.hudEl);
    this.hudShieldFill = $("#hud-shield-fill", this.hudEl);
    this.hudHpText = $("#hud-hp-text", this.hudEl);
    this.hudXpFill = $("#hud-xp-fill", this.hudEl);
    this.hudResBar = $("#hud-res-bar", this.hudEl);
    this.hudResFill = $("#hud-res-fill", this.hudEl);
    this.hudResText = $("#hud-res-text", this.hudEl);
    this.hudResName = $("#hud-res-name", this.hudEl);
    this.hudResNext = $("#hud-res-next", this.hudEl);
    this.hudEnergyRow = $("#hud-energy-row", this.hudEl);
    this.hudEnergyBar = $("#hud-energy-bar", this.hudEl);
    this.hudEnergyFill = $("#hud-energy-fill", this.hudEl);
    this.hudEnergyText = $("#hud-energy-text", this.hudEl);
    this.hudEnergyName = $("#hud-energy-name", this.hudEl);
    this.hudTime = $("#hud-time", this.hudEl);
    this.hudKills = $("#hud-kills", this.hudEl);
    this.hudGold = $("#hud-gold", this.hudEl);
    this.hudCombo = $("#hud-combo", this.hudEl);
    this.hudMastery = $("#hud-mastery", this.hudEl);
    this.hudRelicsEl = $("#hud-relics", this.hudEl);
    this.hudFrenzyEl = $("#hud-frenzy", this.hudEl);
    this.hudStatusEl = $("#hud-status", this.hudEl);
    this.bossBarEl = $("#hud-boss-bar", this.hudEl);
    this.bossNameEl = $("#hud-boss-name", this.hudEl);
    this.bossHpTextEl = $("#hud-boss-hp", this.hudEl);
    this.bossFillEl = $("#hud-boss-fill", this.hudEl);
    this.hudTerrain = $("#hud-terrain", this.hudEl);
    this.hudBanner = $("#hud-banner", this.hudEl);
    this.hudBannerTitle = $("#hud-banner-title", this.hudEl);
    this.hudBannerSub = $("#hud-banner-sub", this.hudEl);

    const ult = this.hudEl.querySelector("#hud-ult");
    const dash = this.hudEl.querySelector("#hud-dash");
    const classSkill = this.hudEl.querySelector("#hud-class-skill");
    const audioBtn = this.hudEl.querySelector("#hud-audio");
    if (
      !(ult instanceof HTMLButtonElement) ||
      !(dash instanceof HTMLButtonElement) ||
      !(classSkill instanceof HTMLButtonElement) ||
      !(audioBtn instanceof HTMLButtonElement)
    )
      throw new Error("HUD 按钮缺失");
    this.hudUlt = ult;
    this.hudDash = dash;
    this.hudClassSkill = classSkill;
    this.hudAudio = audioBtn;
    this.hudUltCd = $("#hud-ult-cd", this.hudEl);
    this.hudUltIcon = $("#hud-ult-icon", this.hudEl);
    this.hudUltLabel = $("#hud-ult-label", this.hudEl);
    this.hudDashCd = $("#hud-dash-cd", this.hudEl);
    this.hudClassSkillIcon = $("#hud-class-skill-icon", this.hudEl);
    this.hudClassSkillLabel = $("#hud-class-skill-label", this.hudEl);
    this.hudClassSkillCd = $("#hud-class-skill-cd", this.hudEl);
    this.hudSkillsEl = $("#hud-skills", this.hudEl);

    this.bossClearEl = $("#boss-clear", this.root);
    this.metaSummaryEl = $("#meta-summary", this.startEl);
    this.levelupTitle = $("#levelup-title", this.levelupEl);
    this.levelupSub = $("#levelup-sub", this.levelupEl);
    this.cardRow = $(".card-row", this.levelupEl);
    const reroll = this.levelupEl.querySelector("#reroll-btn");
    if (!(reroll instanceof HTMLButtonElement)) throw new Error("重抽按钮缺失");
    this.rerollBtn = reroll;
    this.overTitle = $("#over-title", this.gameoverEl);
    this.overPortraitWrap = $("#over-portrait-wrap", this.gameoverEl);
    const opImg = $("#over-portrait", this.gameoverEl);
    if (!(opImg instanceof HTMLImageElement))
      throw new Error("结算头像节点缺失");
    this.overPortraitImg = opImg;
    this.overStats = $(".over-stats", this.gameoverEl);
    this.overSeed = $(".over-seed", this.gameoverEl);
    this.overDamageEl = $("#over-damage", this.gameoverEl);
    this.overWalletEl = $("#over-wallet", this.gameoverEl);
    this.overSubEl = $("#over-sub", this.gameoverEl);
    this.joystickEl = $("#joystick", this.hudEl);
    this.joyKnobEl = $("#joy-knob", this.hudEl);

    this.bindEvents();
    this.bindStart();
    this.showStart();
  }

  private template(): string {
    return `
      <div id="vignette" class="vignette"></div>
      <div id="danger-vignette" class="danger-vignette"></div>
      <div id="hud" class="hidden">
        <div class="hud-box hud-tl">
          <div class="hud-class-row">
            <span class="hud-class-dot" id="hud-class-dot"></span>
            <span class="hud-class-name" id="hud-class-name">战士</span>
            <span class="hud-class-role" id="hud-class-role"></span>
            <span class="hud-class-level" id="hud-level">Lv.1</span>
          </div>
          <div class="bar hp">
            <div class="bar-fill shield" id="hud-shield-fill"></div>
            <div class="bar-fill hp" id="hud-hp-fill"></div>
            <div class="bar-text" id="hud-hp-text"></div>
          </div>
          <div class="bar xp"><div class="bar-fill xp" id="hud-xp-fill"></div></div>
          <div class="hud-mastery" id="hud-mastery"></div>
          <div class="hud-relics" id="hud-relics"></div>
          <div class="hud-frenzy" id="hud-frenzy"></div>
          <div class="hud-status" id="hud-status"></div>
        </div>

        <div class="hud-box hud-tc">
          <span class="hud-time" id="hud-time">00:00</span>
          <span class="hud-chip">击杀<b id="hud-kills">0</b></span>
          <span class="hud-combo" id="hud-combo"></span>
        </div>

        <div class="boss-bar-wrap hidden" id="hud-boss-bar">
          <div class="boss-bar-head">
            <span class="boss-bar-name" id="hud-boss-name"></span>
            <span class="boss-bar-hp" id="hud-boss-hp"></span>
          </div>
          <div class="boss-bar-track"><div class="boss-bar-fill" id="hud-boss-fill"></div></div>
        </div>

        <div class="hud-box hud-tr">
          <div class="res-row">
            <span class="res-name" id="hud-res-name">资源</span>
            <span class="res-next" id="hud-res-next"></span>
          </div>
          <div class="bar res-track" id="hud-res-bar">
            <div class="bar-fill res" id="hud-res-fill"></div>
            <div class="bar-text" id="hud-res-text"></div>
          </div>
          <div class="res-row energy-row" id="hud-energy-row" style="display:none">
            <span class="res-name" id="hud-energy-name">能量</span>
            <span class="res-next">刀扇 ${FAN_OF_KNIVES_ENERGY_COST}</span>
          </div>
          <div class="bar energy-bar" id="hud-energy-bar" style="display:none">
            <div class="bar-fill energy" id="hud-energy-fill"></div>
            <div class="bar-text" id="hud-energy-text"></div>
          </div>
          <div class="res-row">
            <span class="hud-chip">金币<b class="gold" id="hud-gold">0</b></span>
            <span class="hud-btn-row">
              <button class="hud-pause-btn" id="hud-audio" type="button" title="音乐与音效开关（M）">音乐 开</button>
              <button class="hud-pause-btn" id="hud-pause" type="button">暂停</button>
            </span>
          </div>
        </div>

        <div class="minimap-wrap" id="minimap-wrap">
          <canvas id="minimap" width="120" height="120"></canvas>
          <div class="minimap-label" id="minimap-label"></div>
          <div class="compass-hint" id="compass-hint"></div>
        </div>

        <div class="hud-terrain" id="hud-terrain"></div>

        <div class="hud-banner" id="hud-banner">
          <div class="hud-banner-title" id="hud-banner-title"></div>
          <div class="hud-banner-sub" id="hud-banner-sub"></div>
        </div>

        <div class="joystick" id="joystick">
          <div class="joy-base"><div class="joy-knob" id="joy-knob"></div></div>
        </div>

        <div class="hud-bottom">
          <button class="ability-btn dash" id="hud-dash" type="button" title="冲刺（空格）">
            <span class="ability-icon" id="hud-dash-icon">${icon(DASH_ICON)}</span>
            <span class="ability-label">空格</span>
            <span class="ability-cd" id="hud-dash-cd"></span>
          </button>
          <div class="skill-slots" id="hud-skills"></div>
          <button class="ability-btn class-skill" id="hud-class-skill" type="button" title="职业主动技能（F）">
            <span class="ability-icon" id="hud-class-skill-icon"></span>
            <span class="ability-label" id="hud-class-skill-label">唤醒</span>
            <span class="ability-cd" id="hud-class-skill-cd"></span>
          </button>
          <button class="ability-btn ult" id="hud-ult" type="button" title="大招（Q）">
            <span class="ability-icon" id="hud-ult-icon">${icon(ULT_ICON.warrior)}</span>
            <span class="ability-label" id="hud-ult-label">大招</span>
            <span class="ability-cd" id="hud-ult-cd"></span>
          </button>
        </div>
      </div>

      <div id="start-screen" class="overlay">
        <div class="panel start-panel">
          <div class="title-row">
            <div>
              <div class="kicker">Duskswarm</div>
              <h1>暮潮<span>幸存者</span></h1>
            </div>
          </div>
          <div class="class-grid" id="class-grid"></div>
          <div class="map-section">
            <div class="map-section-head">
              <div class="map-section-title">秘境地图</div>
              <div class="seed-row">
                <label for="map-seed-input">种子</label>
                <input
                  id="map-seed-input"
                  type="text"
                  inputmode="numeric"
                  maxlength="10"
                  placeholder="留空随机"
                  autocomplete="off"
                />
              </div>
            </div>
            <div class="map-picker" id="map-picker"></div>
          </div>
          <div class="meta-summary" id="meta-summary"></div>
          <div class="start-foot">
            <div class="keys-hint">
              <span class="keys-hint-group"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动</span>
              <span class="keys-hint-group"><kbd>1</kbd>–<kbd>6</kbd> 技能</span>
              <span class="keys-hint-group"><kbd>空格</kbd> 冲刺</span>
              <span class="keys-hint-group"><kbd>Q</kbd> 大招</span>
              <span class="keys-hint-group"><kbd>Esc</kbd> 暂停</span>
            </div>
            <button class="btn primary big" id="start-btn" type="button">进入秘境</button>
          </div>
        </div>
      </div>

      <div id="levelup" class="overlay hidden">
        <div class="panel levelup-panel">
          <div class="kicker">Level Up</div>
          <h2 id="levelup-title">升级！</h2>
          <div class="lv-sub" id="levelup-sub">升级已提升生命上限并回复生命 · 选择一项祝福</div>
          <div class="card-row"></div>
          <div class="levelup-actions">
            <button class="btn levelup-reroll" id="reroll-btn" type="button">重抽（R）</button>
          </div>
        </div>
      </div>

      <div id="pause" class="overlay hidden">
        <div class="panel pause-panel">
          <div class="kicker">Paused</div>
          <h2>已暂停</h2>
          <p class="over-sub">稍作喘息，秘境不会跑。</p>
          <div class="over-actions">
            <button class="btn primary" id="resume-btn" type="button">继续（Esc）</button>
            <button class="btn" id="pause-back-btn" type="button">返回开始页</button>
          </div>
        </div>
      </div>

      <div id="boss-clear" class="overlay hidden">
        <div class="panel boss-clear-panel">
          <div class="kicker">Dominators Slain</div>
          <h2>秘境征服在即</h2>
          <p class="over-sub" id="boss-clear-sub">三只秘境主宰皆已陨落。凯旋结算领取通关钱包奖励，或留在秘境继续无尽挑战。</p>
          <div class="over-actions">
            <button class="btn primary" id="boss-claim-btn" type="button">凯旋结算</button>
            <button class="btn" id="boss-endless-btn" type="button">继续无尽秘境</button>
          </div>
        </div>
      </div>

      <div id="gameover" class="overlay hidden">
        <div class="panel over-panel">
          <div class="kicker">Run Ended</div>
          <div class="over-head-row"><div class="over-portrait-wrap hidden" id="over-portrait-wrap"><img class="over-portrait" id="over-portrait" src="" alt="" /></div><h2 id="over-title">你倒下了</h2></div>
          <p class="over-sub" id="over-sub">潮水带走了你，但地牢记住了你的名字。</p>
          <div class="over-stats"></div>
          <div class="over-wallet" id="over-wallet"></div>
          <div class="over-damage" id="over-damage"></div>
          <p class="over-seed"></p>
          <div class="over-actions">
            <button class="btn primary" id="restart-btn" type="button">再来一局</button>
            <button class="btn" id="over-back-btn" type="button">更换职业</button>
          </div>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.classGrid.addEventListener("click", (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest("[data-class]");
      if (!(target instanceof HTMLElement)) return;
      const id = target.dataset.class as ClassId | undefined;
      if (id) this.selectClass(id);
    });

    $("#start-btn", this.startEl).addEventListener("click", () => {
      this.cb.onStart(
        this.selectedClass,
        this.selectedMap,
        this.seedInputEl.value.trim(),
      );
    });

    this.mapPicker.addEventListener("click", (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest("[data-map]");
      if (!(target instanceof HTMLElement)) return;
      const id = parseMapSelectionParam(target.dataset.map ?? null);
      if (id) this.selectMap(id);
    });

    this.seedInputEl.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter") {
        ev.preventDefault();
        this.cb.onStart(
          this.selectedClass,
          this.selectedMap,
          this.seedInputEl.value.trim(),
        );
      }
    });

    this.hudUlt.addEventListener("click", () => this.cb.onUlt());
    this.hudDash.addEventListener("click", () => this.cb.onDash());
    this.hudClassSkill.addEventListener("click", () => this.cb.onClassSkill());
    this.hudSkillsEl.addEventListener("click", (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest(
        "[data-skill-index]",
      );
      if (!(btn instanceof HTMLElement)) return;
      const idx = Number(btn.dataset.skillIndex);
      if (Number.isInteger(idx)) this.cb.onCastSkill(idx);
    });
    $("#hud-pause", this.hudEl).addEventListener("click", () =>
      this.cb.onPauseToggle(),
    );
    this.hudAudio.addEventListener("click", () => this.cb.onToggleAudio());

    this.cardRow.addEventListener("click", (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest(
        "[data-card-index]",
      );
      if (!(btn instanceof HTMLElement)) return;
      const idx = Number(btn.dataset.cardIndex);
      if (Number.isInteger(idx)) this.pick(idx);
    });

    $("#resume-btn", this.pauseEl).addEventListener("click", () =>
      this.cb.onResume(),
    );
    $("#pause-back-btn", this.pauseEl).addEventListener("click", () =>
      this.cb.onBackToStart(),
    );
    $("#restart-btn", this.gameoverEl).addEventListener("click", () =>
      this.cb.onRestartSame(),
    );
    $("#over-back-btn", this.gameoverEl).addEventListener("click", () =>
      this.cb.onBackToStart(),
    );
    $("#boss-claim-btn", this.bossClearEl).addEventListener("click", () =>
      this.cb.onBossClearChoice(false),
    );
    $("#boss-endless-btn", this.bossClearEl).addEventListener("click", () =>
      this.cb.onBossClearChoice(true),
    );

    this.rerollBtn.addEventListener("click", () => this.reroll());

    window.addEventListener("keydown", (ev) => {
      if (this.levelupEl.classList.contains("hidden")) return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (
        !this.picked &&
        isRerollHotkey(ev.key, this.rerollsLeft, ev.repeat, ev.isComposing)
      ) {
        ev.preventDefault();
        this.reroll();
        return;
      }
      const index = levelUpHotkeyIndex(
        ev.key,
        this.currentCards.length,
        ev.repeat,
        ev.isComposing,
      );
      if (index !== null) {
        ev.preventDefault();
        this.pick(index);
      }
    });
  }

  private bindStart(): void {
    this.renderClassCards();
  }

  private renderClassCards(): void {
    const hasPortrait = document.body.classList.contains("art-v2");
    this.classGrid.innerHTML = CLASSES.map((c) => {
      const roleShort = c.role.split(" · ")[0] ?? c.role;
      return `
      <button class="class-card${c.id === this.selectedClass ? " selected" : ""}" data-class="${c.id}" type="button" title="自动普攻：${esc(c.startSkill.name)} · 大招：${esc(c.ultimate.name)}">
        <span class="class-sigil${hasPortrait ? " has-portrait" : ""}" style="background:${c.color}">${hasPortrait && CLASS_PORTRAIT[c.id] ? `<img class="class-portrait" src="${CLASS_PORTRAIT[c.id]}" alt="" />` : icon(CLASS_ICON[c.id])}</span>
        <span class="class-body">
          <span class="class-title">
            <span class="class-name">${esc(c.name)}</span>
            <span class="class-role">${esc(roleShort)}</span>
          </span>
          <span class="class-brief">
            <span class="class-chip">${icon(START_SKILL_ICON[c.id])}<span>${esc(c.startSkill.name)}</span></span>
            <span class="class-chip">${icon(ULT_ICON[c.id])}<span>${esc(c.ultimate.name)}</span></span>
          </span>
        </span>
      </button>`;
    }).join("");
  }

  private selectClass(id: ClassId): void {
    this.selectedClass = id;
    for (const el of this.classGrid.querySelectorAll<HTMLElement>(
      ".class-card",
    )) {
      el.classList.toggle("selected", el.dataset.class === id);
    }
    this.cb.onClassPreview?.(id);
  }

  /** 触屏 / 鼠标按住画布的虚拟摇杆显示（只负责显示，输入由场景驱动；坐标换算到 #ui 缩放前的布局坐标） */
  showJoystick(x: number, y: number, dx: number, dy: number): void {
    const inv = 1 / PAGE_SCALE;
    this.joystickEl.style.left = `${x * inv}px`;
    this.joystickEl.style.top = `${y * inv}px`;
    this.joystickEl.classList.add("on");
    this.joyKnobEl.style.transform = `translate(${dx * inv}px, ${dy * inv}px)`;
  }

  hideJoystick(): void {
    this.joystickEl.classList.remove("on");
  }

  /* ----------------------------- 显隐控制 ----------------------------- */

  private renderMapOptions(): void {
    this.mapPicker.innerHTML = MAP_SELECTIONS.map(
      (
        m,
      ) => `<button type="button" class="map-option${m.id === this.selectedMap ? " selected" : ""}" data-map="${m.id}" title="${esc(m.desc)}">
        <span class="map-opt-top"><b>${m.name}</b><i>${m.sizeLabel}</i></span>
      </button>`,
    ).join("");
  }

  private selectMap(id: MapSelectionId): void {
    this.selectedMap = id;
    for (const btn of this.mapPicker.querySelectorAll("[data-map]")) {
      if (btn instanceof HTMLElement) {
        btn.classList.toggle("selected", btn.dataset.map === id);
      }
    }
  }

  /** 局内局部雷达（每 0.25s 由场景调用一次，复用 ImageData 缓冲） */
  updateMinimap(
    map: GameMap,
    px: number,
    py: number,
    landmarks?: LandmarkStore,
    regions?: RegionStore,
  ): void {
    if (this.minimapHiddenQuery?.matches) return;
    if (!this.minimapCtx) {
      this.minimapCtx = this.minimapCanvas.getContext("2d");
    }
    const ctx = this.minimapCtx;
    if (!ctx) return;
    if (!this.minimapImageData) {
      this.minimapImageData = ctx.createImageData(MINIMAP_SIZE, MINIMAP_SIZE);
    }
    writeMinimapPixels(
      map,
      px,
      py,
      MINIMAP_RADIUS_TILES,
      MINIMAP_SIZE,
      this.minimapImageData.data,
    );
    ctx.putImageData(this.minimapImageData, 0, 0);

    const half = MINIMAP_SIZE / 2;
    const scale = MINIMAP_SIZE / (MINIMAP_RADIUS_TILES * 2);
    for (const lm of listLandmarks(map, px, py, MINIMAP_RADIUS_TILES)) {
      const x = half + (lm.x - px) * scale;
      const y = half + (lm.y - py) * scale;
      ctx.fillStyle = landmarkMarkerStyle(landmarks?.[lm.id], lm.kind).radar;
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
    ctx.fillStyle = "#111418";
    ctx.fillRect(half - 3, half - 3, 6, 6);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(half - 2, half - 2, 4, 4);

    const labelParts = [map.name, `(${Math.floor(px)}, ${Math.floor(py)})`];
    if (regions) {
      const status = regionStatusAt(regions, px, py);
      labelParts.push(`片区(${status.coord.x},${status.coord.y})`);
      if (status.state?.visited) labelParts.push("已探访");
      if (status.spawnRateMul < 0.999) {
        labelParts.push(`刷怪×${status.spawnRateMul.toFixed(2)}`);
      }
      const visited = visitedRegionCount(regions);
      if (visited > 0) labelParts.push(`探访${visited}`);
    }
    const label = labelParts.join(" · ");
    if (this.minimapLabel.textContent !== label) {
      this.minimapLabel.textContent = label;
    }
    const marks = compassMarkers(map, px, py, 2);
    const hint =
      marks.length > 0
        ? marks
            .map((m) => `${m.arrow} ${m.label} ${Math.round(m.distance)}格`)
            .join("　")
        : `${map.name} · 走位读地形`;
    if (this.compassHint.textContent !== hint) {
      this.compassHint.textContent = hint;
    }
  }

  showStart(selectClass?: ClassId): void {
    if (selectClass) this.selectClass(selectClass);
    this.dangerEl.classList.remove("on");
    this.startEl.classList.remove("hidden");
    this.hudEl.classList.add("hidden");
    this.levelupEl.classList.add("hidden");
    this.pauseEl.classList.add("hidden");
    this.gameoverEl.classList.add("hidden");
    this.bossClearEl.classList.add("hidden");
    this.bossBarEl.classList.add("hidden");
    this.hideBanner();
  }

  startGame(): void {
    this.startEl.classList.add("hidden");
    this.levelupEl.classList.add("hidden");
    this.pauseEl.classList.add("hidden");
    this.gameoverEl.classList.add("hidden");
    this.bossClearEl.classList.add("hidden");
    this.bossBarEl.classList.add("hidden");
    this.hudEl.classList.remove("hidden");
    this.dangerEl.classList.remove("on");
    this.hideBanner();
  }

  /** 顶部事件横幅（标题 + 副标题），隐藏由 GameScene 计时器驱动 */
  showBanner(title: string, sub: string, color = "#ffd75e"): void {
    this.hudBannerTitle.textContent = title;
    this.hudBannerTitle.style.color = color;
    this.hudBannerSub.textContent = sub;
    this.hudBanner.style.borderColor = color;
    this.hudBanner.classList.add("on");
  }

  hideBanner(): void {
    this.hudBanner.classList.remove("on");
  }

  showPause(show: boolean): void {
    this.pauseEl.classList.toggle("hidden", !show);
  }

  updateMetaSummary(text: string): void {
    if (this.metaSummaryEl.textContent !== text) {
      this.metaSummaryEl.textContent = text;
    }
  }

  updateBossBar(
    info: { name: string; hp: number; maxHp: number; colorHex: string } | null,
  ): void {
    this.bossBarEl.classList.toggle("hidden", !info);
    if (!info) return;
    const pct = Math.max(
      0,
      Math.min(100, (info.hp / Math.max(1, info.maxHp)) * 100),
    );
    this.bossNameEl.textContent = info.name;
    this.bossHpTextEl.textContent = `${Math.ceil(info.hp)} / ${Math.round(info.maxHp)}`;
    this.bossFillEl.style.width = `${pct}%`;
    this.bossFillEl.style.background = info.colorHex;
  }

  showBossClear(): void {
    this.levelupEl.classList.add("hidden");
    this.bossClearEl.classList.remove("hidden");
  }

  hideBossClear(): void {
    this.bossClearEl.classList.add("hidden");
  }

  /** 同步 HUD 音乐开关按钮文案与状态 */
  setAudioMuted(muted: boolean): void {
    this.hudAudio.textContent = muted ? "音乐 关" : "音乐 开";
    this.hudAudio.classList.toggle("off", muted);
    this.hudAudio.setAttribute("aria-pressed", String(muted));
  }

  /* ------------------------------- HUD ------------------------------- */

  updateHud(d: HudData): void {
    const c = d.classDef;
    this.hudClassDot.style.background = c.color;
    if (this.hudClassDot.dataset.cls !== c.id) {
      this.hudClassDot.dataset.cls = c.id;
      const usePortrait =
        document.body.classList.contains("art-v2") && CLASS_PORTRAIT[c.id];
      this.hudClassDot.classList.toggle("has-portrait", Boolean(usePortrait));
      this.hudClassDot.innerHTML = usePortrait
        ? `<img class="hud-class-portrait" src="${CLASS_PORTRAIT[c.id]}" alt="" />`
        : icon(CLASS_ICON[c.id]);
      this.hudUltIcon.innerHTML = icon(ULT_ICON[c.id]);
      this.hudUltLabel.textContent = c.ultimate.name;
      const cs = c.classSkill;
      this.hudClassSkill.style.display = cs ? "flex" : "none";
      if (cs) {
        const csIcon = CLASS_SKILL_ICON[c.id] ?? CLASS_ICON[c.id];
        this.hudClassSkillIcon.innerHTML = icon(csIcon);
        this.hudClassSkillLabel.textContent = cs.name;
        this.hudClassSkill.title = `${cs.name}（F）：${cs.desc}`;
      }
    }
    this.hudClassName.textContent = c.name;
    this.hudClassRole.textContent = c.role;
    this.hudLevel.textContent = `Lv.${d.level}`;

    const hpPct = Math.max(
      0,
      Math.min(100, (d.hp / Math.max(1, d.maxHp)) * 100),
    );
    const shieldPct = Math.max(
      0,
      Math.min(100 - hpPct, (d.shield / Math.max(1, d.maxHp)) * 100),
    );
    this.hudHpFill.style.width = `${hpPct}%`;
    this.hudShieldFill.style.left = `${hpPct}%`;
    this.hudShieldFill.style.width = `${shieldPct}%`;
    this.dangerEl.classList.toggle("on", hpPct > 0 && hpPct <= 30);
    this.hudHpText.textContent = `${Math.ceil(d.hp)} / ${Math.round(d.maxHp)}${d.shield > 0.5 ? `  +${Math.ceil(d.shield)}` : ""}`;
    this.hudXpFill.style.width = `${Math.max(0, Math.min(100, (d.xp / Math.max(1, d.xpToNext)) * 100))}%`;

    this.hudTime.textContent = formatTime(d.time);
    this.hudKills.textContent = String(d.kills);
    this.hudGold.textContent = String(Math.floor(d.gold));

    const showCombo = d.combo >= 3;
    this.hudCombo.classList.toggle("on", showCombo);
    if (showCombo) {
      this.hudCombo.textContent = `连杀 ${d.combo} · +${d.comboBonusPct}%`;
      this.hudCombo.style.setProperty(
        "--combo-left",
        `${Math.max(0, Math.min(100, d.comboTimerPct))}%`,
      );
    }

    const sm = d.startMastery;
    this.hudMastery.textContent =
      sm >= 3
        ? `${c.startSkill.name} · 已觉醒`
        : sm > 0
          ? `${c.startSkill.name} · 精研 ${sm}/3`
          : "";
    this.hudMastery.classList.toggle("awakened", sm >= 3);
    this.hudMastery.classList.toggle("on", sm > 0);

    const rKey = d.relics.map((r) => `${r.cardId}:${r.stars}`).join(",");
    if (rKey !== this.relicHudKey) {
      this.relicHudKey = rKey;
      this.hudRelicsEl.innerHTML = d.relics
        .map(
          (r) =>
            `<span class="relic-chip" title="${esc(r.name)} ★${r.stars}">${icon(cardIconSvg(r.cardId))}${r.stars >= 2 ? '<i class="relic-star">★</i>' : ""}</span>`,
        )
        .join("");
    }
    const frenzyText =
      d.frenzyRemaining > 0 ? `狂热 ${Math.ceil(d.frenzyRemaining)}s` : "";
    if (this.hudFrenzyEl.textContent !== frenzyText) {
      this.hudFrenzyEl.textContent = frenzyText;
    }
    const statusKey = d.statusEffects
      .map((e) => `${e.id}:${e.name}:${e.detail}:${e.timeText}:${e.kind}`)
      .join("|");
    if (statusKey !== this.statusHudKey) {
      this.statusHudKey = statusKey;
      this.hudStatusEl.innerHTML = d.statusEffects
        .map(
          (e) =>
            `<span class="status-chip ${e.kind}" title="${esc(e.name)}${e.detail ? `：${esc(e.detail)}` : ""}"><b>${esc(e.name)}</b>${
              e.detail ? `<span class="st-detail">${esc(e.detail)}</span>` : ""
            }${e.timeText ? `<span class="st-time">${esc(e.timeText)}</span>` : ""}</span>`,
        )
        .join("");
    }

    const isMana = c.resource.kind === "mana";
    const bars = resourceBars({
      resourceKind: c.resource.kind,
      resourceName: c.resource.name,
      resource: d.resource,
      resourceMax: c.resource.max,
      energyName: c.energy?.name ?? "能量",
      energy: d.energy,
      energyMax: d.energyMax,
    });
    const primaryBar = bars[0];
    const energyBar = bars.find((bar) => bar.id === "energy");
    this.hudResBar.classList.toggle("kind-mana", primaryBar.kind === "mana");
    this.hudResBar.classList.toggle("kind-rage", primaryBar.kind === "rage");
    this.hudResBar.classList.toggle("kind-combo", primaryBar.kind === "combo");
    this.hudResFill.classList.toggle("mana", primaryBar.kind === "mana");
    this.hudResFill.classList.toggle("rage", primaryBar.kind === "rage");
    this.hudResFill.classList.toggle("combo", primaryBar.kind === "combo");
    this.hudResFill.classList.toggle("full", primaryBar.full);
    this.hudResFill.style.width = `${primaryBar.pct}%`;
    this.hudResName.textContent = primaryBar.name;
    this.hudResNext.title = "";
    if (isMana) {
      const regenText = Number(d.manaRegen.toFixed(1));
      const mechanic = c.resource.mechanicDesc
        ? ` · ${c.resource.mechanicDesc}`
        : "";
      this.hudResNext.textContent = `回蓝 ${regenText}/秒${mechanic}`;
      this.hudResNext.title = `每秒回复 ${regenText} ${c.resource.name}${mechanic}`;
      this.hudResFill.classList.remove("finisher-flash");
    } else if (c.resource.kind === "combo") {
      const buffs: string[] = [];
      if (d.sliceTimer > 0) {
        buffs.push(
          `切割 ${Math.ceil(d.sliceTimer)}s · 攻速×${d.sliceSpeedMul.toFixed(1)}`,
        );
      }
      if (d.bloodTimer > 0) {
        buffs.push(
          `血刃 ${Math.ceil(d.bloodTimer)}s · 普攻×${d.bloodDmgMul.toFixed(1)} · 吸血${Math.round(d.bloodHealPct * 100)}%`,
        );
      }
      if (d.stealthTimer > 0) {
        buffs.push(`隐身 ${Math.ceil(d.stealthTimer)}s`);
      }
      if (d.evasionTimer > 0) {
        buffs.push(`闪避 ${Math.ceil(d.evasionTimer)}s`);
      }
      if (d.meleeEvasionTimer > 0) {
        buffs.push(`近战闪避 ${Math.ceil(d.meleeEvasionTimer)}s`);
      }
      this.hudResNext.textContent =
        buffs.length > 0
          ? buffs.join(" · ")
          : primaryBar.full
            ? `${c.resource.name}已满 · 终结技增伤`
            : `积攒${c.resource.name}强化终结技`;
      this.hudResFill.classList.remove("finisher-flash");
    } else {
      const finisherFlashing = d.finisherFlash > 0;
      const finisherCooling = d.finisherCooldown > 0;
      this.hudResFill.classList.toggle("finisher-flash", finisherFlashing);
      if (finisherFlashing) {
        this.hudResNext.textContent = `已释放 ${c.resource.finisherName ?? ""}！`;
      } else if (primaryBar.full && finisherCooling) {
        this.hudResNext.textContent = `${c.resource.finisherName ?? ""} 冷却 ${Math.ceil(d.finisherCooldown)}s`;
      } else {
        this.hudResNext.textContent = primaryBar.full
          ? `释放 ${c.resource.finisherName ?? ""}！`
          : `→ ${c.resource.finisherName ?? ""}`;
      }
    }
    this.hudResText.textContent = primaryBar.text;

    this.hudEnergyRow.style.display = energyBar ? "" : "none";
    this.hudEnergyBar.style.display = energyBar ? "" : "none";
    if (energyBar) {
      this.hudEnergyName.textContent = energyBar.name;
      this.hudEnergyFill.style.width = `${energyBar.pct}%`;
      this.hudEnergyText.textContent = energyBar.text;
      this.hudEnergyFill.classList.toggle("full", energyBar.full);
    }

    const terrainKey = `${d.terrainKind}|${d.terrainText}`;
    if (terrainKey !== this.terrainHudKey) {
      this.terrainHudKey = terrainKey;
      const terrainIcon = TERRAIN_ICON[d.terrainKind] ?? "";
      this.hudTerrain.innerHTML =
        d.terrainText.length > 0
          ? `${icon(terrainIcon)}<span>${esc(d.terrainText)}</span>`
          : "";
    }
    this.hudTerrain.classList.toggle("on", d.terrainText.length > 0);

    const ult = ultButtonState({
      cooldown: d.ultCooldown,
      cooldownMax: d.ultCooldownMax,
      activeRemaining: d.ultActive ? d.ultRemaining : 0,
    });
    this.hudUlt.classList.toggle("ready", ult.ready);
    this.hudUlt.classList.toggle("cooling", ult.cooling);
    this.hudUlt.classList.toggle("active", ult.active);
    this.hudUlt.style.setProperty("--cd", ult.progressPct.toFixed(1));
    this.hudUltCd.textContent = ult.text;

    const cs = c.classSkill;
    if (cs) {
      if (d.classSkillChargesMax > 0) {
        const chargeActive = d.classSkillCharges > 0;
        const cooling = d.classSkillCooldown > 0;
        const ready = !cooling;
        const cdPct = cooling
          ? Math.max(
              0,
              Math.min(
                100,
                (d.classSkillCooldown /
                  Math.max(0.001, d.classSkillCooldownMax)) *
                  100,
              ),
            )
          : 0;
        this.hudClassSkill.classList.toggle("ready", ready);
        this.hudClassSkill.classList.toggle(
          "cooling",
          cooling && !chargeActive,
        );
        this.hudClassSkill.classList.toggle("active", chargeActive);
        this.hudClassSkill.classList.remove("halved");
        this.hudClassSkill.style.setProperty("--cd", cdPct.toFixed(1));
        this.hudClassSkillCd.textContent = chargeActive
          ? `${d.classSkillCharges}层`
          : cooling
            ? `${Math.ceil(d.classSkillCooldown)}`
            : "";
      } else {
        const classSkill = ultButtonState({
          cooldown: d.classSkillCooldown,
          cooldownMax: d.classSkillCooldownMax,
          activeRemaining: d.classSkillActive ? d.classSkillRemaining : 0,
        });
        this.hudClassSkill.classList.toggle("ready", classSkill.ready);
        this.hudClassSkill.classList.toggle("cooling", classSkill.cooling);
        this.hudClassSkill.classList.toggle("active", classSkill.active);
        this.hudClassSkill.classList.toggle(
          "halved",
          classSkill.active && d.classSkillHalved,
        );
        this.hudClassSkill.style.setProperty(
          "--cd",
          classSkill.progressPct.toFixed(1),
        );
        this.hudClassSkillCd.textContent =
          classSkill.active && d.classSkillHalved
            ? `${classSkill.text}½`
            : classSkill.text;
      }
    }

    const dashReady = d.dashCooldown <= 0;
    this.hudDash.classList.toggle("cooling", !dashReady);
    const dashPct = dashReady
      ? 0
      : Math.max(
          0,
          Math.min(
            100,
            (d.dashCooldown / Math.max(0.001, d.dashCooldownMax)) * 100,
          ),
        );
    this.hudDash.style.setProperty("--cd", dashPct.toFixed(1));
    this.hudDashCd.textContent = dashReady
      ? ""
      : `${Math.ceil(d.dashCooldown)}`;

    // 技能栏（初始技能自动，1–6=已学技能）：集合 / 精研 / 蓝耗时重建 DOM
    const skillsKey = `${c.id}|${d.skillSlots
      .map(
        (sk) =>
          `${sk.id}:${sk.mastery}:${sk.manaCost}:${sk.energyCost}:${sk.rageCost}:${sk.comboCost}:${sk.isStart ? 1 : 0}`,
      )
      .join(",")}`;
    if (skillsKey !== this.skillKey) {
      this.skillKey = skillsKey;
      this.skillEls.clear();
      this.hudSkillsEl.innerHTML = d.skillSlots
        .map((sk, idx) => {
          const accent = sk.isStart ? c.color : skillElementAccent(sk.id);
          const svg = sk.isStart
            ? START_SKILL_ICON[c.id]
            : (SKILL_ICON[sk.id] ?? "");
          const costLabel =
            sk.manaCost > 0
              ? `${sk.manaCost}`
              : sk.energyCost > 0
                ? `${sk.energyCost}`
                : sk.rageCost > 0
                  ? `${sk.rageCost}`
                  : sk.comboCost > 0
                    ? "连"
                    : "";
          return `
        <button class="skill-slot${sk.mastery >= 3 ? " awakened" : ""}" type="button" data-skill-index="${idx}" data-skill="${sk.id}" title="${esc(sk.name)}（${sk.isStart ? "自动施放" : `${sk.key} 键`}）">
          <span class="skill-slot-key">${sk.key}</span>
          <span class="skill-slot-icon" style="color:${accent}">${icon(svg)}</span>
          <span class="skill-slot-name">${esc(sk.name)}</span>
          <span class="skill-slot-lv">${
            sk.mastery >= 3 ? "觉醒" : sk.mastery > 0 ? `精研${sk.mastery}` : ""
          }</span>
          ${costLabel ? `<span class="skill-slot-cost">${costLabel}</span>` : ""}
          <span class="skill-slot-cd"></span>
        </button>`;
        })
        .join("");
      for (const el of this.hudSkillsEl.querySelectorAll<HTMLElement>(
        ".skill-slot",
      )) {
        const id = el.dataset.skill;
        const cd = el.querySelector<HTMLElement>(".skill-slot-cd");
        if (id && cd) this.skillEls.set(id, { root: el, cd });
      }
    }
    for (const sk of d.skillSlots) {
      const els = this.skillEls.get(sk.id);
      if (!els) continue;
      const noMana =
        (isMana && sk.manaCost > 0 && d.resource < sk.manaCost) ||
        (sk.energyCost > 0 && d.energy < sk.energyCost) ||
        (sk.rageCost > 0 && d.resource < sk.rageCost) ||
        (sk.comboCost > 0 && d.resource < sk.comboCost);
      const ready = sk.remaining <= 0;
      els.root.classList.toggle("cooling", !ready);
      els.root.classList.toggle("ready", ready && !noMana);
      els.root.classList.toggle("no-mana", noMana);
      const pct = ready
        ? 0
        : Math.max(
            0,
            Math.min(100, (sk.remaining / Math.max(0.001, sk.total)) * 100),
          );
      els.root.style.setProperty("--cd", pct.toFixed(1));
      els.cd.textContent = ready
        ? noMana
          ? isMana
            ? "蓝"
            : sk.rageCost > 0
              ? "怒"
              : sk.energyCost > 0
                ? "能"
                : "连"
          : ""
        : `${Math.ceil(sk.remaining)}`;
    }
  }

  /* ----------------------------- 升级选卡 ----------------------------- */

  showLevelUp(
    cards: readonly CardDef[],
    level: number,
    stacks: Record<string, number>,
    rerollsLeft = 0,
    header?: { title: string; sub: string },
    categoryLabels?: Record<string, string>,
    allowReroll = true,
  ): void {
    this.currentCards = [...cards];
    this.picked = false;
    this.rerollsLeft = allowReroll ? rerollsLeft : 0;
    this.rerollBtn.style.display = allowReroll ? "" : "none";
    this.rerollBtn.disabled = !allowReroll || rerollsLeft <= 0;
    this.rerollBtn.textContent =
      rerollsLeft > 0 ? `重抽（R）· 剩 ${rerollsLeft} 次` : "重抽次数已用完";
    this.levelupTitle.textContent = header ? header.title : `升级！Lv.${level}`;
    this.levelupSub.textContent = header
      ? header.sub
      : "升级已提升生命上限并回复生命 · 选择一项祝福";
    this.cardRow.innerHTML = cards
      .map((card, i) => {
        const stack = stacks[card.id] ?? 0;
        const stackText =
          card.maxStacks > 20 ? "" : `已叠加 ${stack}/${card.maxStacks}`;
        const accent = cardIconAccentColor(card.id);
        return `
        <button class="pick-card rarity-${card.rarity} category-${card.category}" data-card-index="${i}" style="--i:${i}" type="button">
          <span class="pick-key">${i + 1}</span>
          <span class="pick-top">
            <span class="pick-rarity">${esc(categoryLabels?.[card.id] ?? cardCategoryLabel(card.category))}</span>
            <span class="pick-icon"${accent ? ` style="color:${accent}"` : ""}>${icon(cardIconSvg(card.id))}</span>
          </span>
          <span class="pick-name">${esc(card.name)}</span>
          <span class="pick-desc">${esc(card.desc)}</span>
          <span class="pick-stack">${stackText}</span>
        </button>`;
      })
      .join("");
    this.levelupEl.classList.remove("hidden");
  }

  hideLevelUp(): void {
    this.levelupEl.classList.add("hidden");
    this.rerollBtn.style.display = "";
    this.currentCards = [];
  }

  private pick(index: number): void {
    if (this.picked) return;
    const card = this.currentCards[index];
    if (!card) return;
    this.picked = true;
    this.cb.onPickCard(card.id);
  }

  private reroll(): void {
    if (this.picked || this.rerollsLeft <= 0) return;
    this.picked = true;
    this.cb.onReroll();
  }

  /* ------------------------------- 结算 ------------------------------- */

  showGameOver(d: GameOverData): void {
    const victory = Boolean(d.victory);
    this.overTitle.textContent = victory
      ? "秘境征服！"
      : `${d.classDef.name}倒下了`;
    this.overTitle.classList.toggle("victory", victory);
    const saved = d.metaSaved !== false;
    const saveNote = saved
      ? "钱包与战绩已写入存档。"
      : "存档写入失败（浏览器存储不可用），钱包与战绩未持久化。";
    this.overSubEl.textContent = victory
      ? `三只秘境主宰皆已陨落，暮潮为你退去。${saveNote}`
      : (d.bossKills ?? 0) > 0
        ? `本局击破 ${d.bossKills} 只秘境 Boss。${saveNote}`
        : `潮水带走了你，但地牢记住了你的名字。${saved ? "" : saveNote}`;
    const overPortraitUrl = CLASS_PORTRAIT[d.classDef.id];
    const showOverPortrait =
      document.body.classList.contains("art-v2") && Boolean(overPortraitUrl);
    this.overPortraitWrap.classList.toggle("hidden", !showOverPortrait);
    if (showOverPortrait && overPortraitUrl) {
      this.overPortraitImg.src = overPortraitUrl;
    }
    this.overStats.innerHTML = `
      <div class="over-stat"><div class="k">生存时间</div><div class="v">${formatTime(d.time)}</div></div>
      <div class="over-stat"><div class="k">等级</div><div class="v">Lv.${d.level}</div></div>
      <div class="over-stat"><div class="k">击杀</div><div class="v">${d.kills}</div></div>
      <div class="over-stat"><div class="k">金币</div><div class="v gold">${Math.floor(d.gold)}</div></div>
      <div class="over-stat"><div class="k">最高连杀</div><div class="v">${d.comboBest}</div></div>
      <div class="over-stat"><div class="k">完美闪避</div><div class="v">${d.perfectDodges}</div></div>
      <div class="over-stat"><div class="k">击破 Boss</div><div class="v">${d.bossKills ?? 0}</div></div>
      <div class="over-stat"><div class="k">累计治疗</div><div class="v">${Math.round(d.totalHealed ?? 0)}</div></div>`;
    this.overWalletEl.textContent = `钱包入账 +${Math.floor(d.walletGained ?? 0)} 金 · 钱包余额 ${Math.floor(d.walletTotal ?? 0)} 金 · 峰值 DPS ${Math.round(d.peakDps ?? 0)}`;
    const bd = d.damageBreakdown ?? [];
    this.overDamageEl.innerHTML =
      bd.length > 0
        ? `<div class="over-damage-title">伤害构成 TOP ${bd.length}</div>` +
          bd
            .map(
              (row) =>
                `<div class="dmg-row"><span class="dmg-label">${esc(row.label)}</span><span class="dmg-track"><span class="dmg-fill" style="width:${Math.max(1, Math.min(100, row.pct)).toFixed(1)}%"></span></span><span class="dmg-pct">${Math.round(row.pct)}%</span></div>`,
            )
            .join("")
        : "";
    this.gameoverEl
      .querySelector(".over-panel")
      ?.classList.toggle("has-damage", bd.length > 0);
    this.overSeed.textContent = `本局${d.mapName ? `${d.mapName} · ` : ""}种子：${d.seed}（可用 ?seed=${d.seed} 重玩）`;
    this.levelupEl.classList.add("hidden");
    this.pauseEl.classList.add("hidden");
    this.bossClearEl.classList.add("hidden");
    this.bossBarEl.classList.add("hidden");
    this.dangerEl.classList.remove("on");
    this.gameoverEl.classList.remove("hidden");
    this.hideBanner();
  }
}
