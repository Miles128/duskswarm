/** HUD 纯展示状态推导（不访问 DOM，便于单元测试）。 */
import { BALANCE } from "../core/balance";
import { ultDamageTakenMul, type RunState } from "../core/run";
import { RUNE_SPEED_MUL } from "../core/terrain";

export interface UltButtonInput {
  cooldown: number;
  cooldownMax: number;
  activeRemaining: number;
}

export interface UltButtonState {
  /** 增益正在生效中 */
  active: boolean;
  /** 可以再次施放 */
  ready: boolean;
  /** 非生效状态下处于冷却 */
  cooling: boolean;
  /** 冷却扇形遮罩百分比（0–100） */
  progressPct: number;
  /** 角标文案 */
  text: string;
}

export function ultButtonState(input: UltButtonInput): UltButtonState {
  const active = input.activeRemaining > 0;
  const remaining = Math.max(0, input.cooldown);
  const ready = !active && remaining <= 0;
  return {
    active,
    ready,
    cooling: !active && remaining > 0,
    progressPct:
      active || remaining <= 0
        ? 0
        : Math.max(
            0,
            Math.min(
              100,
              (remaining / Math.max(0.001, input.cooldownMax)) * 100,
            ),
          ),
    text: active
      ? `${Math.max(1, Math.ceil(input.activeRemaining))}s`
      : ready
        ? ""
        : `${Math.ceil(remaining)}`,
  };
}

/** 升级面板数字快捷键解析：过滤按住连发与输入法合成状态，返回 0 基索引 */
export function levelUpHotkeyIndex(
  key: string,
  cardCount: number,
  repeat: boolean,
  isComposing: boolean,
): number | null {
  if (repeat || isComposing || key.trim() === "") return null;
  const n = Number(key);
  if (!Number.isInteger(n) || n < 1 || n > cardCount) return null;
  return n - 1;
}

/** 升级面板重抽快捷键（R / r）：过滤按住连发与输入法状态，且剩余重抽次数 > 0 */
export function isRerollHotkey(
  key: string,
  rerollsLeft: number,
  repeat: boolean,
  isComposing: boolean,
): boolean {
  if (repeat || isComposing || rerollsLeft <= 0) return false;
  return key === "r" || key === "R";
}

export type HudResourceKind = "mana" | "rage" | "combo";

export interface ResourceBarInput {
  resourceKind: HudResourceKind;
  resourceName: string;
  resource: number;
  resourceMax: number;
  energyName: string;
  energy: number;
  energyMax: number;
}

export interface ResourceBarSpec {
  id: "primary" | "energy";
  name: string;
  kind: HudResourceKind | "energy";
  pct: number;
  text: string;
  full: boolean;
}

/** HUD 资源条列表：主资源条按职业切换（怒气 / 连击点 / 法力），能量条仅拥有第二资源的职业显示。 */
export interface HudStatusEffect {
  id: string;
  name: string;
  detail: string;
  /** 剩余秒数（无计时只显示层数/就绪时为 0） */
  remaining: number;
  /** 右侧角标：剩余秒数 / 层数 / 就绪 */
  timeText: string;
  kind: "buff" | "debuff";
}

export interface HudStatusExtra {
  /** 当前站立的增益地形事件效果 */
  terrainBoon?: {
    label: string;
    speedMul: number;
    cooldownMul: number;
    damageTakenMul: number;
    regenPctPerSec: number;
    remaining: number;
  } | null;
  /** 当前踩着的危险地形 */
  terrainHazard?: { name: string; detail: string } | null;
}

function pctText(value: number): string {
  return `${Math.round(Math.max(0, value) * 100)}%`;
}

function pctTextFine(value: number): string {
  const pct = Math.max(0, value) * 100;
  return `${Number(pct.toFixed(1))}%`;
}

function secText(sec: number): string {
  return `${Math.max(1, Math.ceil(sec))}s`;
}

function ultimateStatusDetail(run: RunState): string {
  const u = BALANCE.run.ultBuffs;
  const dr = 1 - ultDamageTakenMul(run);
  switch (run.classDef.id) {
    case "warrior":
      return dr > 0 ? `减伤 ${pctText(dr)}` : "护盾与减速";
    case "mage":
      return `持续暴风雪 · 减速 ${pctText(BALANCE.run.ultMageSlowPct)}`;
    case "hunter":
      return `攻速 +${pctText(u.hunterAttackSpeedMul - 1)} · 暴击 +${pctText(u.hunterCritBonus)}`;
    case "rogue":
      return `旋风斩持续 · 攻速 +${pctText(u.rogueAttackSpeedMul - 1)}`;
    case "priest":
      return "噬灵瘟疫";
    case "paladin":
      return `无敌 · 每秒回复 ${pctText(u.paladinRegenMaxHpPerSec)} 最大生命`;
    case "shaman":
      return `攻速 +${pctText(u.shamanAttackSpeedMul - 1)} · 移速 +${pctText(u.shamanMoveSpeedMul - 1)} · 冷却恢复 +${pctText(u.shamanCooldownRecoveryMul - 1)}`;
    case "demon-hunter": {
      const parts = [
        `攻速 +${pctText(u.demonHunterAttackSpeedMul - 1)}`,
        `暴击 +${pctText(u.demonHunterCritBonus)}`,
        `移速 +${pctText(u.demonHunterMoveSpeedMul - 1)}`,
      ];
      if (dr > 0) parts.push(`减伤 ${pctText(dr)}`);
      if (run.modifiers.dhTransformHealPct > 0)
        parts.push(`开启回复 ${pctText(run.modifiers.dhTransformHealPct)}`);
      return parts.join(" · ");
    }
    case "monk":
      return `原地引导 · 减伤 ${pctText(dr)} · 反弹 ${pctText(BALANCE.run.ultMonkDamageReflectPct)} 承伤 · 每秒回复 ${pctText(BALANCE.run.ultMonkHealPctPerSec)} · 溢出转护盾`;
  }
  return "";
}

/**
 * 当前生效的全部 Buff / Debuff（HUD 状态栏展示）。
 * 纯推导：只读取 RunState 与场景传入的地形附加信息，不访问 DOM/Phaser。
 */
export function activeStatusEffects(
  run: RunState,
  extra: HudStatusExtra = {},
): HudStatusEffect[] {
  const out: HudStatusEffect[] = [];
  const mods = run.modifiers;
  const pushBuff = (
    id: string,
    name: string,
    detail: string,
    remaining: number,
    timeText = remaining > 0 ? secText(remaining) : "",
  ) =>
    out.push({
      id,
      name,
      detail,
      remaining,
      timeText,
      kind: "buff",
    });

  if (run.ultTimer > 0) {
    pushBuff(
      "ult",
      run.classDef.ultimate.name,
      ultimateStatusDetail(run),
      run.ultTimer,
    );
  }
  if (run.channelTimer > 0) {
    pushBuff(
      "whirl-kick",
      "旋风腿",
      "引导旋转 · 普通攻击停止",
      run.channelTimer,
    );
  }
  if (run.dashGuardTimer > 0 && mods.dashGuardDr > 0) {
    pushBuff(
      "dash-guard",
      "轻身铁步",
      `减伤 ${pctText(mods.dashGuardDr)}`,
      run.dashGuardTimer,
    );
  }
  if (run.classSkillTimer > 0 && run.classDef.classSkill) {
    const def = run.classDef.classSkill;
    pushBuff(
      "class-skill",
      def.name,
      `每秒回复 ${pctText(def.pctPerSec ?? 0)}${
        run.classSkillHalvedTimer > 0 ? " · 受击减半" : ""
      }`,
      run.classSkillTimer,
    );
  }
  if (run.classSkillCharges > 0 && run.classDef.classSkill) {
    const def = run.classDef.classSkill;
    const dr =
      1 -
      Math.min(1, Math.max(0, def.damageTakenMul ?? 1)) *
        (1 - Math.min(1, Math.max(0, mods.shamanEarthExtraDr)));
    const healPct =
      Math.max(0, def.hitHealPct ?? 0) +
      Math.max(0, mods.shamanEarthHealBonusPct);
    pushBuff(
      "earth-shield",
      def.name,
      `减伤 ${pctText(dr)} · 受击回血 ${pctTextFine(healPct)}`,
      0,
      `${run.classSkillCharges}层`,
    );
  }
  if (run.shield > 0) {
    const shieldDr =
      mods.monkShieldDr > 0 ? ` · 减伤 ${pctText(mods.monkShieldDr)}` : "";
    pushBuff(
      "shield",
      "护盾",
      `${Math.ceil(run.shield)} 点${shieldDr}`,
      run.shieldTimer,
      run.shieldTimer > 0 ? secText(run.shieldTimer) : "常驻",
    );
  }
  if (
    mods.ardentDefenderThreshold > 0 &&
    mods.ardentDefenderLowHpDr > 0 &&
    run.hp > 0 &&
    run.hp <= run.maxHp * mods.ardentDefenderThreshold
  ) {
    pushBuff(
      "ardent-defender",
      "炽热防御者",
      `减伤 ${pctText(mods.ardentDefenderLowHpDr)}`,
      0,
      "低血",
    );
  }
  if (run.sliceTimer > 0) {
    pushBuff(
      "slice",
      "切割",
      `攻速×${run.sliceSpeedMul.toFixed(2)}`,
      run.sliceTimer,
    );
  }
  if (run.bloodTimer > 0) {
    pushBuff(
      "blood",
      "血刃",
      `普攻×${run.bloodDmgMul.toFixed(2)} · 吸血 ${pctText(run.bloodHealPct)}`,
      run.bloodTimer,
    );
  }
  if (run.stealthTimer > 0) {
    pushBuff("stealth", "隐身", "敌人失去目标", run.stealthTimer);
  }
  if (run.evasionTimer > 0 && run.evasionBonus > 0) {
    pushBuff(
      "evasion",
      "闪避",
      `+${pctText(run.evasionBonus)}`,
      run.evasionTimer,
    );
  }
  if (run.meleeEvasionTimer > 0 && run.meleeEvasionBonus > 0) {
    pushBuff(
      "melee-evasion",
      "近战闪避",
      `+${pctText(run.meleeEvasionBonus)}`,
      run.meleeEvasionTimer,
    );
  }
  if (run.decoyTimer > 0) {
    pushBuff("decoy", "残影", "吸引敌人", run.decoyTimer);
  }
  if (run.runeSpeedTimer > 0) {
    pushBuff(
      "rune-speed",
      "符文加速",
      `移速×${RUNE_SPEED_MUL}`,
      run.runeSpeedTimer,
    );
  }
  if (run.frenzyTimer > 0) {
    pushBuff("frenzy", "狂热宝珠", "移速与攻速提升", run.frenzyTimer);
  }
  if (run.flurryTimer > 0 && run.flurryStacks > 0) {
    pushBuff(
      "flurry",
      "乱舞",
      `${run.flurryStacks}/${Math.floor(mods.flurryMaxStacks)}层 · 攻速 +${pctText(run.flurryStacks * mods.flurryPerStack)}`,
      run.flurryTimer,
    );
  }
  if (run.bloodCrazeTimer > 0) {
    pushBuff(
      "blood-craze",
      "血之狂热",
      `每秒回复 ${pctText(mods.bloodCrazeHealPctPerSec)}`,
      run.bloodCrazeTimer,
    );
  }
  if (run.secondWindHealTimer > 0) {
    pushBuff(
      "second-wind",
      "复苏之风",
      "持续回复生命",
      run.secondWindHealTimer,
    );
  }
  if (run.clearcastingReady) {
    pushBuff(
      "clearcasting",
      "清晰预兆",
      "下一技能免蓝并缩短冷却",
      run.clearcastingTimer,
      run.clearcastingTimer > 0 ? secText(run.clearcastingTimer) : "就绪",
    );
  }
  if (run.hotStreakStacks > 0) {
    pushBuff(
      "hot-streak",
      "炽热连击",
      `${run.hotStreakStacks}/${Math.floor(mods.hotStreakThreshold)}层`,
      0,
      "层数",
    );
  }
  if (run.loneWolfReady) {
    pushBuff("lone-wolf", "孤狼齐射", "下一次迅捷射击分裂", 0, "就绪");
  }
  if (mods.lockAndLoadInterval > 0 && run.lockAndLoadTimer <= 0) {
    pushBuff("lock-and-load", "荷枪实弹", "下一技能免蓝免冷却", 0, "就绪");
  }
  if (
    mods.sniperRequiredTime > 0 &&
    run.standStillTimer >= mods.sniperRequiredTime
  ) {
    pushBuff("sniper", "狙击姿态", "下一发必暴并穿透", 0, "就绪");
  }
  if (run.nightstalkerReady) {
    pushBuff("nightstalker", "夜行者", "下一次攻击必暴", 0, "就绪");
  }
  if (run.spiritTapTimer > 0) {
    pushBuff(
      "spirit-tap",
      "精神分流",
      `每秒回蓝 +${mods.spiritTapManaPerSec}`,
      run.spiritTapTimer,
    );
  }
  if (run.vengeanceStacks > 0) {
    pushBuff(
      "vengeance",
      "复仇",
      `${run.vengeanceStacks}/${Math.floor(mods.vengeanceMaxStacks)}层`,
      0,
      "层数",
    );
  }
  if (run.reckoningReady) {
    pushBuff("reckoning", "清算", "下一次伤害必暴并增伤", 0, "就绪");
  }
  if (run.guaranteedCrit) {
    pushBuff("guaranteed-crit", "必暴击", "下一次伤害必定暴击", 0, "就绪");
  }
  if (run.invuln > 0.5) {
    pushBuff("invuln", "无敌", "免疫伤害", run.invuln);
  }
  if (extra.terrainBoon) {
    const b = extra.terrainBoon;
    const parts: string[] = [];
    if (b.speedMul > 1) parts.push(`移速×${Number(b.speedMul.toFixed(2))}`);
    if (b.cooldownMul > 1)
      parts.push(`冷却回复×${Number(b.cooldownMul.toFixed(2))}`);
    if (b.damageTakenMul < 1)
      parts.push(`减伤 ${pctText(1 - b.damageTakenMul)}`);
    if (b.regenPctPerSec > 0)
      parts.push(`每秒回复 ${pctText(b.regenPctPerSec)}`);
    pushBuff(
      "terrain-boon",
      b.label,
      parts.join(" · "),
      b.remaining,
      b.remaining > 0 ? secText(b.remaining) : "",
    );
  }

  /* ------------------------------ Debuff ------------------------------ */
  if (run.slowTimer > 0 && run.slowMul < 1) {
    out.push({
      id: "slow",
      name: "减速",
      detail: `移速 -${pctText(1 - run.slowMul)}`,
      remaining: run.slowTimer,
      timeText: secText(run.slowTimer),
      kind: "debuff",
    });
  }
  if (run.slowZoneTimer > 0 && run.slowZoneMul < 1) {
    out.push({
      id: "slow-zone",
      name: "区域减速",
      detail: `移速 -${pctText(1 - run.slowZoneMul)}`,
      remaining: run.slowZoneTimer,
      timeText: secText(run.slowZoneTimer),
      kind: "debuff",
    });
  }
  if (extra.terrainHazard) {
    out.push({
      id: "terrain-hazard",
      name: extra.terrainHazard.name,
      detail: extra.terrainHazard.detail,
      remaining: 0,
      timeText: "",
      kind: "debuff",
    });
  }
  return out;
}

export function resourceBars(input: ResourceBarInput): ResourceBarSpec[] {
  const make = (
    id: ResourceBarSpec["id"],
    name: string,
    kind: ResourceBarSpec["kind"],
    value: number,
    max: number,
  ): ResourceBarSpec => {
    const pct =
      Number.isFinite(value) && Number.isFinite(max) && max > 0
        ? Math.max(0, Math.min(100, (value / max) * 100))
        : 0;
    return {
      id,
      name,
      kind,
      pct,
      text: `${Math.floor(Number.isFinite(value) ? value : 0)} / ${max}`,
      full: value >= max && max > 0,
    };
  };
  const bars = [
    make(
      "primary",
      input.resourceName,
      input.resourceKind,
      input.resource,
      input.resourceMax,
    ),
  ];
  if (input.energyMax > 0) {
    bars.push(
      make("energy", input.energyName, "energy", input.energy, input.energyMax),
    );
  }
  return bars;
}
