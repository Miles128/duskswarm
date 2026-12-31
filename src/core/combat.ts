/** 伤害、暴击与状态效果结算（纯函数） */
import { BALANCE } from "./balance";
import type { Rng } from "./rng";

export interface CritMods {
  critChance: number;
  critDmgMul: number;
}

export interface DamageRoll {
  amount: number;
  crit: boolean;
}

/** 毒蛇钉刺死亡传染：每次最多额外传染 2 个目标，最多传播 2 层（第 2 层死亡后停止） */
export const DOT_SPREAD_MAX_TARGETS = BALANCE.combat.dotSpreadMaxTargets;
export const DOT_SPREAD_MAX_DEPTH = BALANCE.combat.dotSpreadMaxDepth;

/** 当前中毒层数是否还允许在死亡时继续传染（初始命中深度 0，最多再传 0→1、1→2） */
export function canSpreadDotDepth(depth: number): boolean {
  return Math.max(0, depth) < DOT_SPREAD_MAX_DEPTH;
}

/** 单个敌人可同时独立叠加的 DoT 来源槽数（满员时替换剩余时间最短的槽） */
export const MAX_DOT_SOURCES = BALANCE.combat.maxDotSources;

export interface DotSourceSlot {
  key: string;
  dps: number;
  timeLeft: number;
  maxDur: number;
  spreadRadius: number;
  spreadDepth: number;
  vulnAmp: number;
  vulnDur: number;
  /** 非致死腐蚀：该实例跳伤最低只把目标打到剩 1 点生命 */
  nonLethal: boolean;
  /** 该实例实际造成伤害转化为玩家生命回复的比例（0.05 = 5%） */
  lifestealPct: number;
}

export interface DotSlotSummary {
  dps: number;
  timeLeft: number;
  spreadRadius: number;
}

export interface DotSpreadSource {
  key: string;
  dps: number;
  dur: number;
  radius: number;
  depth: number;
  vulnAmp: number;
  vulnDur: number;
}

/** DoT 单帧结算结果（由调用方传预分配 out 写入，不每帧新建对象） */
export interface DotStepResult {
  hpAfter: number;
  lifesteal: number;
}

export function createDotSourceSlots(): DotSourceSlot[] {
  const out: DotSourceSlot[] = [];
  for (let i = 0; i < MAX_DOT_SOURCES; i++) {
    out.push({
      key: "",
      dps: 0,
      timeLeft: 0,
      maxDur: 0,
      spreadRadius: 0,
      spreadDepth: 0,
      vulnAmp: 0,
      vulnDur: 0,
      nonLethal: false,
      lifestealPct: 0,
    });
  }
  return out;
}

export function resetDotSourceSlots(slots: DotSourceSlot[]): void {
  for (const s of slots) {
    s.key = "";
    s.dps = 0;
    s.timeLeft = 0;
    s.maxDur = 0;
    s.spreadRadius = 0;
    s.spreadDepth = 0;
    s.vulnAmp = 0;
    s.vulnDur = 0;
    s.nonLethal = false;
    s.lifestealPct = 0;
  }
}

/**
 * 叠加规则：每次施加都是一个独立 DoT 实例各占一槽（同一来源 key 也可叠层），各自独立计时并累加 DPS。
 * 并发实例满员时替换剩余时间最短的槽，保证单怪总 DoT DPS 有界。全部写预分配槽位，不新建对象。
 */
export function applyDotSource(
  slots: DotSourceSlot[],
  key: string,
  dps: number,
  dur: number,
  spreadRadius = 0,
  spreadDepth = 0,
  vulnAmp = 0,
  vulnDur = 0,
  nonLethal = false,
  lifestealPct = 0,
): boolean {
  if (
    !Number.isFinite(dps) ||
    !Number.isFinite(dur) ||
    dps <= 0 ||
    dur <= 0 ||
    slots.length === 0
  )
    return false;
  let slot: DotSourceSlot | null = null;
  for (const s of slots) {
    if (s.timeLeft <= 0) {
      slot = s;
      break;
    }
  }
  if (!slot) {
    slot = slots[0]!;
    for (const s of slots) {
      if (s.timeLeft < slot.timeLeft) slot = s;
    }
  }
  slot.key = key || "dot";
  slot.dps = dps;
  slot.timeLeft = dur;
  slot.maxDur = dur;
  slot.spreadRadius = spreadRadius;
  slot.spreadDepth = spreadDepth;
  slot.vulnAmp = vulnAmp;
  slot.vulnDur = vulnDur;
  slot.nonLethal = nonLethal;
  slot.lifestealPct =
    Number.isFinite(lifestealPct) && lifestealPct > 0 ? lifestealPct : 0;
  return true;
}

export function summarizeDotSources(
  slots: DotSourceSlot[],
  out: DotSlotSummary,
): void {
  let dps = 0;
  let timeLeft = 0;
  let spreadRadius = 0;
  for (const s of slots) {
    if (s.timeLeft <= 0) continue;
    dps += s.dps;
    if (s.timeLeft > timeLeft) timeLeft = s.timeLeft;
    if (s.spreadRadius > spreadRadius) spreadRadius = s.spreadRadius;
  }
  out.dps = dps;
  out.timeLeft = timeLeft;
  out.spreadRadius = spreadRadius;
}

export function tickDotSources(slots: DotSourceSlot[], dt: number): void {
  for (const s of slots) {
    if (s.timeLeft > 0) s.timeLeft = Math.max(0, s.timeLeft - dt);
  }
}

/**
 * 按槽结算本帧 DoT 伤害与非致死吸血：先算普通致死实例（可扣到 0 致死），
 * 剩余生命再由非致死实例按「最多打到剩 1 血」截断结算并按实际掉血回血。
 */
export function resolveDotDamageStep(
  slots: readonly DotSourceSlot[],
  hp: number,
  dt: number,
  vulnMul: number,
  out: DotStepResult,
): DotStepResult {
  let cur = Math.max(0, hp);
  out.lifesteal = 0;
  if (
    !Number.isFinite(dt) ||
    !Number.isFinite(vulnMul) ||
    dt <= 0 ||
    cur <= 0
  ) {
    out.hpAfter = cur;
    return out;
  }
  for (const s of slots) {
    if (s.timeLeft <= 0 || s.nonLethal || s.dps <= 0) continue;
    const dealt = Math.min(cur, s.dps * dt * vulnMul);
    cur -= dealt;
    if (cur <= 1e-9) {
      cur = 0;
      break;
    }
  }
  if (cur > 1) {
    for (const s of slots) {
      if (s.timeLeft <= 0 || !s.nonLethal || s.dps <= 0) continue;
      const cap = cur - 1;
      if (cap <= 0) break;
      const dealt = Math.min(cap, s.dps * dt * vulnMul);
      if (dealt <= 0) continue;
      cur -= dealt;
      if (s.lifestealPct > 0) out.lifesteal += dealt * s.lifestealPct;
    }
  }
  out.hpAfter = cur;
  return out;
}

/** 选取死亡传染源：只挑自身带传染半径的活跃 DoT 槽（dps 最高者），不打包无关来源 */
export function pickDotSpreadSource(
  slots: DotSourceSlot[],
  out: DotSpreadSource,
): boolean {
  let best: DotSourceSlot | null = null;
  for (const s of slots) {
    if (s.timeLeft <= 0 || s.spreadRadius <= 0 || s.dps <= 0) continue;
    if (!best || s.dps > best.dps) best = s;
  }
  if (!best) return false;
  out.key = best.key;
  out.dps = best.dps;
  out.dur = best.maxDur;
  out.radius = best.spreadRadius;
  out.depth = best.spreadDepth;
  out.vulnAmp = best.vulnAmp;
  out.vulnDur = best.vulnDur;
  return true;
}

/** 自动普攻是否可施放：隐身期间停手，引导类技能（如旋风腿）期间普通攻击停止 */
export function canAutoCastStartSkill(
  stealthTimer: number,
  channeling = false,
): boolean {
  return stealthTimer <= 0 && !channeling;
}

/** 初始技能索敌：取射程内最近的有效敌人（与影袭/初始技能描述一致；爆发技能仍用 pickBurstTarget） */
export function pickStartSkillTarget<
  T extends { active: boolean; x: number; y: number },
>(
  px: number,
  py: number,
  maxRange: number,
  targets: readonly T[],
  canTarget?: (target: T) => boolean,
): T | null {
  if (!Number.isFinite(maxRange) || maxRange <= 0) return null;
  let best: T | null = null;
  let bestD = maxRange * maxRange;
  for (const t of targets) {
    if (!t.active || (canTarget && !canTarget(t))) continue;
    const d2 = (t.x - px) ** 2 + (t.y - py) ** 2;
    if (d2 < bestD) {
      bestD = d2;
      best = t;
    }
  }
  return best;
}

/**
 * 切割增益纯状态计算（场景与模型共用）：
 * - 无冷却，消耗全部连击点后随时可再次施放并覆盖 sliceSpeedMul，不永久锁历史最高倍率；
 * - 持续时间 = 消耗连击点 × durationPerCombo（2 秒/点）；
 * - 每点攻速效果与上限乘精研成长倍率 growthMul（growthMul = 1.25^lv 时每层收益同比成长）。
 */
export function computeSliceBuff(
  comboPoints: number,
  perPoint: number,
  cap: number,
  growthMul: number,
  durationPerCombo: number,
): { sliceTimer: number; sliceSpeedMul: number } {
  const p = Math.max(0, Math.floor(comboPoints));
  const speedMul = Math.min(
    cap * growthMul,
    Math.max(1, 1 + p * perPoint * growthMul),
  );
  return {
    sliceTimer: Math.max(0.1, p * Math.max(0, durationPerCombo)),
    sliceSpeedMul: speedMul,
  };
}

/**
 * 血刃（普攻增伤 + 吸血）增益纯状态计算（场景与模型共用）：
 * - 无冷却，消耗全部连击点后随时可再次施放并覆盖 basicDmgMul，不永久锁历史最高倍率；
 * - 持续时间 = 消耗连击点 × durationPerCombo（1 秒/点）；
 * - 施放时立即回复 maxHp × castHealPct（每点连击点 healPctPerCombo，如 0.8%/点）；
 * - 普攻增伤为固定加成（如 +10%），不随连击点叠高，仅随精研成长倍率同比放大；
 * - 吸血比例固定取技能配置，不随精研膨胀。
 */
export function computeBloodEdgeBuff(
  comboPoints: number,
  basicDmgBonus: number,
  growthMul: number,
  durationPerCombo: number,
  healPctPerCombo: number,
): { bloodTimer: number; bloodDmgMul: number; castHealPct: number } {
  const p = Math.max(0, Math.floor(comboPoints));
  const dmgMul = Math.max(
    1,
    1 + Math.max(0, basicDmgBonus) * Math.max(0, growthMul),
  );
  return {
    bloodTimer: Math.max(0.1, p * Math.max(0, durationPerCombo)),
    bloodDmgMul: dmgMul,
    castHealPct: Math.max(0, p * Math.max(0, healPctPerCombo)),
  };
}

/** 血刃回血转伤：实际回复生命 × 转伤比例（默认 0.1）转化为额外伤害 */
export function bloodEdgeHealDamage(healed: number, ratio: number): number {
  if (!Number.isFinite(healed) || healed <= 0) return 0;
  if (!Number.isFinite(ratio) || ratio <= 0) return 0;
  return healed * ratio;
}

/** 冻结实际时长：精英/巨型等抗性目标减半 */
export const BOSS_FREEZE_DURATION_MUL = BALANCE.combat.bossFreezeDurationMul;
export const ZONE_FIRST_TICK_MAX_DELAY = BALANCE.combat.zoneFirstTickMaxDelay;

/** 地面区域首跳延迟：min(0.15, interval/2)，场景 spawnZone 与模型共用 */
export function zoneFirstTickDelay(tickInterval: number): number {
  if (!Number.isFinite(tickInterval) || tickInterval <= 0) return 0;
  return Math.min(ZONE_FIRST_TICK_MAX_DELAY, tickInterval * 0.5);
}

export function effectiveFreezeDuration(
  baseDur: number,
  resilient: boolean,
): number {
  if (!Number.isFinite(baseDur)) return 0;
  const d = Math.max(0, baseDur);
  return resilient ? d * 0.5 : d;
}

/** Boss 只吃独立的 35% 冻结时长减免，不再与精英减半叠乘 */
export function freezeDurationForTarget(
  baseDur: number,
  isBoss: boolean,
  isResilient: boolean,
): number {
  if (isBoss) {
    return Number.isFinite(baseDur)
      ? Math.max(0, baseDur) * BOSS_FREEZE_DURATION_MUL
      : 0;
  }
  return effectiveFreezeDuration(baseDur, isResilient);
}

/** 处决增伤倍率：目标生命比例不高于阈值时返回 1 + bonus（如 +50%） */
export function executeDamageMultiplier(
  hp: number,
  maxHp: number,
  threshold: number,
  bonus: number,
): number {
  if (threshold <= 0 || bonus <= 0 || maxHp <= 0) return 1;
  return hp / maxHp <= threshold ? 1 + bonus : 1;
}

/** 溅射/冲击副伤害比例：主目标为 1，非主目标取 splashMul（缺省为 1 全体等伤） */
export function splashDamageRatio(
  isPrimary: boolean,
  splashMul?: number,
): number {
  return isPrimary ? 1 : (splashMul ?? 1);
}

/** 期望暴击伤害倍率：1 + 有效暴击率 × (暴击伤害倍率 - 1)，用于卡牌等效 DPS 预算 */
export function expectedCritMultiplier(mods: CritMods, critBonus = 0): number {
  const chance = Math.max(0, Math.min(1, mods.critChance + critBonus));
  return 1 + chance * (mods.critDmgMul - 1);
}

export function rollDamage(
  base: number,
  mods: CritMods,
  rng: Rng,
  critBonus = 0,
  forceCrit = false,
): DamageRoll {
  const chance = Math.max(0, Math.min(1, mods.critChance + critBonus));
  const crit = forceCrit || rng.next() < chance;
  return { amount: base * (crit ? mods.critDmgMul : 1), crit };
}

/**
 * 减速比例 → 剩余移速倍率。
 * 例如 slowPct = 0.4 表示减速 40%，返回 0.6；0.5 表示剩余一半移速。
 */
export function slowSpeedMultiplier(slowPct: number): number {
  if (!Number.isFinite(slowPct)) return 1;
  const pct = Math.max(0, Math.min(1, slowPct));
  return 1 - pct;
}

/** 合并一次减速效果：取更慢移速与更长剩余时间（接口中 slowPct 始终表示减速比例）。 */
export function mergeSlowState(
  currentSpeedMul: number,
  currentTimer: number,
  slowPct: number,
  duration: number,
): { speedMul: number; timer: number } {
  if (
    !Number.isFinite(slowPct) ||
    !Number.isFinite(duration) ||
    slowPct <= 0 ||
    duration <= 0
  ) {
    return { speedMul: currentSpeedMul, timer: currentTimer };
  }
  const baseSpeedMul = currentTimer > 0 ? currentSpeedMul : 1;
  return {
    speedMul: Math.min(baseSpeedMul, slowSpeedMultiplier(slowPct)),
    timer: Math.max(Math.max(0, currentTimer), duration),
  };
}

/**
 * 对一批满足条件的目标执行同一次范围效果。
 * 使用开始时的目标快照 + 激活序号校验：结算过程中分裂/复用对象池生成的新单位，
 * 即使复用了稍后才遍历到的槽位，也不会被同一发范围伤害再次命中。
 */
export function isSameActiveTarget<
  T extends { active: boolean; activationId: number },
>(target: T, activationId: number): boolean {
  return target.active && target.activationId === activationId;
}

/**
 * 对单个目标先结算伤害再结算后续效果；若伤害导致目标死亡且对象池槽位被分裂子怪等复用，
 * 后续减速/DoT 不再落到新复用的目标上。
 */
export function damageTargetWithFollowup<
  T extends { active: boolean; activationId: number },
>(
  target: T,
  applyDamage: (target: T) => void,
  followup: (target: T) => void,
): boolean {
  const activationId = target.activationId;
  applyDamage(target);
  if (!isSameActiveTarget(target, activationId)) return false;
  followup(target);
  return true;
}

export function resolveCombatTargets<T extends { active: boolean }>(
  entities: readonly T[],
  activationOf: (entity: T) => number,
  predicate: (entity: T) => boolean,
  apply: (entity: T) => void,
): number {
  const snapshot = entities
    .filter((e) => e.active && predicate(e))
    .map((e) => ({ target: e, activation: activationOf(e) }));
  let count = 0;
  for (const item of snapshot) {
    if (!item.target.active || activationOf(item.target) !== item.activation) {
      continue;
    }
    apply(item.target);
    count += 1;
  }
  return count;
}
