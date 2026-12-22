/**
 * DOM 覆盖层界面：开始页、HUD、升级三选一、暂停、结算。
 * 不依赖 Phaser；游戏场景通过回调驱动。
 */
import { CLASSES, type ClassDef, type ClassId } from "../core/classes";
import type { CardDef } from "../core/cards";
import {
  CLASS_ICON,
  DASH_ICON,
  FINISHER_ICON,
  SKILL_ICON,
  START_SKILL_ICON,
  ULT_ICON,
  cardIconSvg,
  icon,
} from "./icons";
import { learnableSkillsOf } from "../core/skills";

export interface UiCallbacks {
  onStart(classId: ClassId): void;
  onPickCard(cardId: string): void;
  onUlt(): void;
  onDash(): void;
  onPauseToggle(): void;
  onResume(): void;
  onRestartSame(): void;
  onBackToStart(): void;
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
  ultCooldown: number;
  ultCooldownMax: number;
  ultActive: boolean;
  dashCooldown: number;
  dashCooldownMax: number;
  terrainText: string;
  /** 已学会的可学习技能及剩余冷却 */
  learnedSkills: Array<{
    id: string;
    name: string;
    remaining: number;
    total: number;
  }>;
}

export interface GameOverData {
  classDef: ClassDef;
  time: number;
  level: number;
  kills: number;
  gold: number;
}

const RARITY_LABEL: Record<string, string> = {
  common: "普通",
  rare: "稀有",
  heal: "恢复",
  skill: "新技能",
};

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
  private currentCards: CardDef[] = [];
  private picked = false;

  private readonly startEl: HTMLElement;
  private readonly hudEl: HTMLElement;
  private readonly levelupEl: HTMLElement;
  private readonly pauseEl: HTMLElement;
  private readonly gameoverEl: HTMLElement;

  private readonly classGrid: HTMLElement;
  private readonly hudClassDot: HTMLElement;
  private readonly hudClassName: HTMLElement;
  private readonly hudClassRole: HTMLElement;
  private readonly hudLevel: HTMLElement;
  private readonly hudHpFill: HTMLElement;
  private readonly hudShieldFill: HTMLElement;
  private readonly hudHpText: HTMLElement;
  private readonly hudXpFill: HTMLElement;
  private readonly hudResFill: HTMLElement;
  private readonly hudResText: HTMLElement;
  private readonly hudResName: HTMLElement;
  private readonly hudResNext: HTMLElement;
  private readonly hudTime: HTMLElement;
  private readonly hudKills: HTMLElement;
  private readonly hudGold: HTMLElement;
  private readonly hudTerrain: HTMLElement;
  private readonly hudUlt: HTMLButtonElement;
  private readonly hudUltCd: HTMLElement;
  private readonly hudUltIcon: HTMLElement;
  private readonly hudUltLabel: HTMLElement;
  private readonly hudDash: HTMLButtonElement;
  private readonly hudDashCd: HTMLElement;
  private readonly hudSkillsEl: HTMLElement;
  private skillKey = "";
  private readonly skillEls = new Map<
    string,
    { root: HTMLElement; cd: HTMLElement }
  >();
  private readonly levelupTitle: HTMLElement;
  private readonly levelupSub: HTMLElement;
  private readonly cardRow: HTMLElement;
  private readonly overTitle: HTMLElement;
  private readonly overStats: HTMLElement;
  private readonly joystickEl: HTMLElement;
  private readonly joyKnobEl: HTMLElement;

  constructor(root: HTMLElement, cb: UiCallbacks) {
    this.root = root;
    this.cb = cb;
    this.root.innerHTML = this.template();

    this.startEl = $("#start-screen", this.root);
    this.hudEl = $("#hud", this.root);
    this.levelupEl = $("#levelup", this.root);
    this.pauseEl = $("#pause", this.root);
    this.gameoverEl = $("#gameover", this.root);

    this.classGrid = $(".class-grid", this.startEl);
    this.hudClassDot = $("#hud-class-dot", this.hudEl);
    this.hudClassName = $("#hud-class-name", this.hudEl);
    this.hudClassRole = $("#hud-class-role", this.hudEl);
    this.hudLevel = $("#hud-level", this.hudEl);
    this.hudHpFill = $("#hud-hp-fill", this.hudEl);
    this.hudShieldFill = $("#hud-shield-fill", this.hudEl);
    this.hudHpText = $("#hud-hp-text", this.hudEl);
    this.hudXpFill = $("#hud-xp-fill", this.hudEl);
    this.hudResFill = $("#hud-res-fill", this.hudEl);
    this.hudResText = $("#hud-res-text", this.hudEl);
    this.hudResName = $("#hud-res-name", this.hudEl);
    this.hudResNext = $("#hud-res-next", this.hudEl);
    this.hudTime = $("#hud-time", this.hudEl);
    this.hudKills = $("#hud-kills", this.hudEl);
    this.hudGold = $("#hud-gold", this.hudEl);
    this.hudTerrain = $("#hud-terrain", this.hudEl);

    const ult = this.hudEl.querySelector("#hud-ult");
    const dash = this.hudEl.querySelector("#hud-dash");
    if (
      !(ult instanceof HTMLButtonElement) ||
      !(dash instanceof HTMLButtonElement)
    )
      throw new Error("HUD 按钮缺失");
    this.hudUlt = ult;
    this.hudDash = dash;
    this.hudUltCd = $("#hud-ult-cd", this.hudEl);
    this.hudUltIcon = $("#hud-ult-icon", this.hudEl);
    this.hudUltLabel = $("#hud-ult-label", this.hudEl);
    this.hudDashCd = $("#hud-dash-cd", this.hudEl);
    this.hudSkillsEl = $("#hud-skills", this.hudEl);

    this.levelupTitle = $("#levelup-title", this.levelupEl);
    this.levelupSub = $("#levelup-sub", this.levelupEl);
    this.cardRow = $(".card-row", this.levelupEl);
    this.overTitle = $("#over-title", this.gameoverEl);
    this.overStats = $(".over-stats", this.gameoverEl);
    this.joystickEl = $("#joystick", this.hudEl);
    this.joyKnobEl = $("#joy-knob", this.hudEl);

    this.bindEvents();
    this.bindStart();
    this.showStart();
  }

  private template(): string {
    return `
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
        </div>

        <div class="hud-box hud-tc">
          <span class="hud-time" id="hud-time">00:00</span>
          <span class="hud-chip">击杀<b id="hud-kills">0</b></span>
        </div>

        <div class="hud-box hud-tr">
          <div class="res-row">
            <span class="res-name" id="hud-res-name">资源</span>
            <span class="res-next" id="hud-res-next"></span>
          </div>
          <div class="bar">
            <div class="bar-fill res" id="hud-res-fill"></div>
            <div class="bar-text" id="hud-res-text"></div>
          </div>
          <div class="res-row">
            <span class="hud-chip">金币<b class="gold" id="hud-gold">0</b></span>
            <button class="hud-pause-btn" id="hud-pause" type="button">暂停</button>
          </div>
        </div>

        <div class="hud-terrain" id="hud-terrain"></div>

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
          <button class="ability-btn ult" id="hud-ult" type="button" title="大招（Q）">
            <span class="ability-icon" id="hud-ult-icon">${icon(ULT_ICON.warrior)}</span>
            <span class="ability-label" id="hud-ult-label">大招</span>
            <span class="ability-cd" id="hud-ult-cd"></span>
          </button>
        </div>

        <div class="hud-hint">WASD 移动 · 空格 冲刺 · Q 大招 · Esc 暂停</div>
      </div>

      <div id="start-screen" class="overlay">
        <div class="panel start-panel">
          <div class="title-row">
            <div>
              <div class="kicker">Duskswarm · Roguelite Survivor</div>
              <h1>暮潮<span>幸存者</span></h1>
              <p class="title-sub">
                45° 俯视暗黑地牢割草。选择职业，自动施放技能，走位读地形，抽卡觉醒，在潮水般的怪物里活到最后。
              </p>
            </div>
          </div>
          <div class="class-grid" id="class-grid"></div>
          <div class="start-foot">
            <div class="keys-hint">
              <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动（屏幕方向） &nbsp; <kbd>空格</kbd> 冲刺 &nbsp;
              <kbd>Q</kbd> 大招 &nbsp; <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 选卡 &nbsp; <kbd>Esc</kbd> 暂停
            </div>
            <button class="btn primary big" id="start-btn" type="button">进入秘境</button>
          </div>
        </div>
      </div>

      <div id="levelup" class="overlay hidden">
        <div class="panel levelup-panel">
          <div class="kicker">Level Up</div>
          <h2 id="levelup-title">升级！</h2>
          <div class="lv-sub" id="levelup-sub">选择一项祝福，继续割草</div>
          <div class="card-row"></div>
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

      <div id="gameover" class="overlay hidden">
        <div class="panel over-panel">
          <div class="kicker">Run Ended</div>
          <h2 id="over-title">你倒下了</h2>
          <p class="over-sub" id="over-sub">潮水带走了你，但地牢记住了你的名字。</p>
          <div class="over-stats"></div>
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
      this.cb.onStart(this.selectedClass);
    });

    this.hudUlt.addEventListener("click", () => this.cb.onUlt());
    this.hudDash.addEventListener("click", () => this.cb.onDash());
    $("#hud-pause", this.hudEl).addEventListener("click", () =>
      this.cb.onPauseToggle(),
    );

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

    window.addEventListener("keydown", (ev) => {
      if (this.levelupEl.classList.contains("hidden")) return;
      const n = Number(ev.key);
      if (Number.isInteger(n) && n >= 1 && n <= this.currentCards.length) {
        ev.preventDefault();
        this.pick(n - 1);
      }
    });
  }

  private bindStart(): void {
    this.renderClassCards();
  }

  private renderClassCards(): void {
    this.classGrid.innerHTML = CLASSES.map((c) => {
      const learnables = learnableSkillsOf(c.id);
      const learnText = learnables.map((sk) => sk.name).join("、");
      const learnIcon = learnables[0]
        ? (SKILL_ICON[learnables[0].id] ?? "")
        : "";
      return `
      <button class="class-card${c.id === this.selectedClass ? " selected" : ""}" data-class="${c.id}" type="button">
        <div class="class-head">
          <span class="class-sigil" style="background:${c.color}">${icon(CLASS_ICON[c.id])}</span>
          <div>
            <div class="class-name">${esc(c.name)}</div>
            <div class="class-role">${esc(c.role)}</div>
          </div>
        </div>
        <div class="class-lines">
          <div><span class="line-icon">${icon(START_SKILL_ICON[c.id])}</span><span class="line-text"><b>${esc(c.startSkill.name)}</b>：${esc(c.startSkill.desc)}</span></div>
          <div><span class="line-icon">${icon(FINISHER_ICON[c.id])}</span><span class="line-text"><b>${esc(c.resource.name)}</b> → ${esc(c.resource.finisherName)}</span></div>
          <div><span class="line-icon">${icon(ULT_ICON[c.id])}</span><span class="line-text"><b>${esc(c.ultimate.name)}</b>：${esc(c.ultimate.desc)}</span></div>
          <div><span class="line-icon">${icon(learnIcon)}</span><span class="line-text"><b>可学新技能</b>：${esc(learnText)}</span></div>
        </div>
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
  }

  /** 触屏 / 鼠标按住画布的虚拟摇杆显示（只负责显示，输入由场景驱动） */
  showJoystick(x: number, y: number, dx: number, dy: number): void {
    this.joystickEl.style.left = `${x}px`;
    this.joystickEl.style.top = `${y}px`;
    this.joystickEl.classList.add("on");
    this.joyKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  hideJoystick(): void {
    this.joystickEl.classList.remove("on");
  }

  /* ----------------------------- 显隐控制 ----------------------------- */

  showStart(selectClass?: ClassId): void {
    if (selectClass) this.selectClass(selectClass);
    this.startEl.classList.remove("hidden");
    this.hudEl.classList.add("hidden");
    this.levelupEl.classList.add("hidden");
    this.pauseEl.classList.add("hidden");
    this.gameoverEl.classList.add("hidden");
  }

  startGame(): void {
    this.startEl.classList.add("hidden");
    this.levelupEl.classList.add("hidden");
    this.pauseEl.classList.add("hidden");
    this.gameoverEl.classList.add("hidden");
    this.hudEl.classList.remove("hidden");
  }

  showPause(show: boolean): void {
    this.pauseEl.classList.toggle("hidden", !show);
  }

  /* ------------------------------- HUD ------------------------------- */

  updateHud(d: HudData): void {
    const c = d.classDef;
    this.hudClassDot.style.background = c.color;
    if (this.hudClassDot.dataset.cls !== c.id) {
      this.hudClassDot.dataset.cls = c.id;
      this.hudClassDot.innerHTML = icon(CLASS_ICON[c.id]);
      this.hudUltIcon.innerHTML = icon(ULT_ICON[c.id]);
      this.hudUltLabel.textContent = c.ultimate.name;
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
    this.hudHpText.textContent = `${Math.ceil(d.hp)} / ${Math.round(d.maxHp)}${d.shield > 0.5 ? `  +${Math.ceil(d.shield)}` : ""}`;
    this.hudXpFill.style.width = `${Math.max(0, Math.min(100, (d.xp / Math.max(1, d.xpToNext)) * 100))}%`;

    this.hudTime.textContent = formatTime(d.time);
    this.hudKills.textContent = String(d.kills);
    this.hudGold.textContent = String(d.gold);

    const resMax = c.resource.max;
    const full = d.resource >= resMax;
    const resPct = Math.max(0, Math.min(100, (d.resource / resMax) * 100));
    this.hudResName.textContent = c.resource.name;
    this.hudResNext.textContent = full
      ? `释放 ${c.resource.finisherName}！`
      : `→ ${c.resource.finisherName}`;
    this.hudResFill.style.width = `${resPct}%`;
    this.hudResFill.classList.toggle("full", full);
    this.hudResText.textContent = `${Math.floor(d.resource)} / ${resMax}`;

    this.hudTerrain.textContent = d.terrainText;
    this.hudTerrain.classList.toggle("on", d.terrainText.length > 0);

    const ultReady = d.ultCooldown <= 0;
    this.hudUlt.classList.toggle("ready", ultReady);
    this.hudUlt.classList.toggle("cooling", !ultReady || d.ultActive);
    if (ultReady) {
      this.hudUltCd.textContent = d.ultActive ? "生效" : "";
    } else {
      this.hudUltCd.textContent = `${Math.ceil(d.ultCooldown)}`;
    }

    const dashReady = d.dashCooldown <= 0;
    this.hudDash.classList.toggle("cooling", !dashReady);
    this.hudDashCd.textContent = dashReady
      ? ""
      : `${Math.ceil(d.dashCooldown)}`;

    // 已学技能栏：技能集合变化时重建 DOM，否则只刷新冷却数字
    const skillsKey = d.learnedSkills.map((sk) => sk.id).join(",");
    if (skillsKey !== this.skillKey) {
      this.skillKey = skillsKey;
      this.skillEls.clear();
      this.hudSkillsEl.innerHTML = d.learnedSkills
        .map(
          (sk) => `
        <div class="skill-slot" data-skill="${sk.id}" title="${esc(sk.name)}">
          <span class="skill-slot-icon">${icon(SKILL_ICON[sk.id] ?? "")}</span>
          <span class="skill-slot-name">${esc(sk.name)}</span>
          <span class="skill-slot-cd"></span>
        </div>`,
        )
        .join("");
      for (const el of this.hudSkillsEl.querySelectorAll<HTMLElement>(
        ".skill-slot",
      )) {
        const id = el.dataset.skill;
        const cd = el.querySelector<HTMLElement>(".skill-slot-cd");
        if (id && cd) this.skillEls.set(id, { root: el, cd });
      }
    }
    for (const sk of d.learnedSkills) {
      const els = this.skillEls.get(sk.id);
      if (!els) continue;
      const ready = sk.remaining <= 0;
      els.root.classList.toggle("cooling", !ready);
      els.root.classList.toggle("ready", ready);
      els.cd.textContent = ready ? "" : `${Math.ceil(sk.remaining)}`;
    }
  }

  /* ----------------------------- 升级选卡 ----------------------------- */

  showLevelUp(
    cards: readonly CardDef[],
    level: number,
    stacks: Record<string, number>,
  ): void {
    this.currentCards = [...cards];
    this.picked = false;
    this.levelupTitle.textContent = `升级！Lv.${level}`;
    this.levelupSub.textContent = "选择一项祝福，继续割草";
    this.cardRow.innerHTML = cards
      .map((card, i) => {
        const stack = stacks[card.id] ?? 0;
        const stackText =
          card.maxStacks > 20 ? "" : `已叠加 ${stack}/${card.maxStacks}`;
        return `
        <button class="pick-card rarity-${card.rarity}" data-card-index="${i}" type="button">
          <span class="pick-key">${i + 1}</span>
          <span class="pick-top">
            <span class="pick-rarity">${RARITY_LABEL[card.rarity] ?? "普通"}</span>
            <span class="pick-icon">${icon(cardIconSvg(card.id))}</span>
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
    this.currentCards = [];
  }

  private pick(index: number): void {
    if (this.picked) return;
    const card = this.currentCards[index];
    if (!card) return;
    this.picked = true;
    this.cb.onPickCard(card.id);
  }

  /* ------------------------------- 结算 ------------------------------- */

  showGameOver(d: GameOverData): void {
    this.overTitle.textContent = `${d.classDef.name}倒下了`;
    this.overStats.innerHTML = `
      <div class="over-stat"><div class="k">生存时间</div><div class="v">${formatTime(d.time)}</div></div>
      <div class="over-stat"><div class="k">等级</div><div class="v">Lv.${d.level}</div></div>
      <div class="over-stat"><div class="k">击杀</div><div class="v">${d.kills}</div></div>
      <div class="over-stat"><div class="k">金币</div><div class="v gold">${d.gold}</div></div>`;
    this.levelupEl.classList.add("hidden");
    this.pauseEl.classList.add("hidden");
    this.gameoverEl.classList.remove("hidden");
  }
}
