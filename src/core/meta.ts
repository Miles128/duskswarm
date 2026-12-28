/**
 * 局外存档、钱包与职业最佳纪录（纯逻辑，不直接访问 DOM）。
 * 读写存储通过注入 StorageLike 便于单测；浏览器环境默认读 localStorage。
 */
import { BALANCE } from "./balance";
import { CLASSES } from "./classes";

export const META_SAVE_VERSION = 1;
const VALID_CLASS_IDS = new Set<string>(CLASSES.map((c) => c.id));
export const META_STORAGE_KEY = "duskswarm.meta.v1";

/** 累计金币按比例入账钱包的比例 */
export const WALLET_GOLD_RATIO = BALANCE.meta.walletGoldRatio;
export const WALLET_BOSS_KILL_GOLD = BALANCE.meta.walletBossKillGold;
export const WALLET_VICTORY_GOLD = BALANCE.meta.walletVictoryGold;

export interface ClassBestRecord {
  bestTime: number;
  bestKills: number;
  bestBossKills: number;
}

export interface MetaSave {
  version: number;
  walletGold: number;
  totalRuns: number;
  totalKills: number;
  victories: number;
  bestByClass: Record<string, ClassBestRecord>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RunMetaResultInput {
  classId: string;
  goldEarned: number;
  time: number;
  kills: number;
  bossKills: number;
  victory: boolean;
}

export function createDefaultMeta(): MetaSave {
  return {
    version: META_SAVE_VERSION,
    walletGold: 0,
    totalRuns: 0,
    totalKills: 0,
    victories: 0,
    bestByClass: {},
  };
}

function nonNegNum(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : fallback;
}

/** 校验并清洗任意来源的 JSON 对象，非法字段回退默认；版本不一致走默认迁移 */
export function sanitizeMetaSave(raw: unknown): MetaSave {
  const out = createDefaultMeta();
  if (typeof raw !== "object" || raw === null) return out;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== META_SAVE_VERSION) return out;
  out.walletGold = Math.floor(nonNegNum(obj.walletGold));
  out.totalRuns = Math.floor(nonNegNum(obj.totalRuns));
  out.totalKills = Math.floor(nonNegNum(obj.totalKills));
  out.victories = Math.floor(nonNegNum(obj.victories));
  if (typeof obj.bestByClass === "object" && obj.bestByClass !== null) {
    for (const [cls, rec] of Object.entries(obj.bestByClass)) {
      if (!VALID_CLASS_IDS.has(cls) || cls === "__proto__") continue;
      if (typeof rec !== "object" || rec === null) continue;
      const r = rec as Record<string, unknown>;
      out.bestByClass[cls] = {
        bestTime: nonNegNum(r.bestTime),
        bestKills: Math.floor(nonNegNum(r.bestKills)),
        bestBossKills: Math.floor(nonNegNum(r.bestBossKills)),
      };
    }
  }
  return out;
}

export function parseMetaSaveJson(raw: string | null): MetaSave {
  if (!raw) return createDefaultMeta();
  try {
    return sanitizeMetaSave(JSON.parse(raw));
  } catch {
    return createDefaultMeta();
  }
}

export function serializeMetaSave(meta: MetaSave): string {
  return JSON.stringify(meta);
}

function finiteNonNeg(v: number): number {
  return Number.isFinite(v) && v > 0 ? v : 0;
}

export function walletGoldForRun(input: RunMetaResultInput): number {
  const gold = Math.floor(finiteNonNeg(input.goldEarned));
  const bosses = Math.floor(finiteNonNeg(input.bossKills));
  return (
    Math.floor(gold * WALLET_GOLD_RATIO) +
    bosses * WALLET_BOSS_KILL_GOLD +
    (input.victory ? WALLET_VICTORY_GOLD : 0)
  );
}

/** 结算一局并返回新的存档对象（不修改原对象） */
export function applyRunResultToMeta(
  meta: MetaSave,
  input: RunMetaResultInput,
): MetaSave {
  const gained = walletGoldForRun(input);
  const best = VALID_CLASS_IDS.has(input.classId)
    ? (meta.bestByClass[input.classId] ?? {
        bestTime: 0,
        bestKills: 0,
        bestBossKills: 0,
      })
    : { bestTime: 0, bestKills: 0, bestBossKills: 0 };
  const next: MetaSave = {
    version: META_SAVE_VERSION,
    walletGold: finiteNonNeg(meta.walletGold) + gained,
    totalRuns: finiteNonNeg(meta.totalRuns) + 1,
    totalKills:
      finiteNonNeg(meta.totalKills) + Math.floor(finiteNonNeg(input.kills)),
    victories: finiteNonNeg(meta.victories) + (input.victory ? 1 : 0),
    bestByClass: { ...meta.bestByClass },
  };
  if (VALID_CLASS_IDS.has(input.classId)) {
    next.bestByClass[input.classId] = {
      bestTime: Math.max(best.bestTime, finiteNonNeg(input.time)),
      bestKills: Math.max(
        best.bestKills,
        Math.floor(finiteNonNeg(input.kills)),
      ),
      bestBossKills: Math.max(
        best.bestBossKills,
        Math.floor(finiteNonNeg(input.bossKills)),
      ),
    };
  }
  return next;
}

function defaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadMetaSave(storage?: StorageLike | null): MetaSave {
  try {
    const s = storage === undefined ? defaultStorage() : storage;
    if (!s) return createDefaultMeta();
    return parseMetaSaveJson(s.getItem(META_STORAGE_KEY));
  } catch {
    return createDefaultMeta();
  }
}

export function persistMetaSave(
  meta: MetaSave,
  storage?: StorageLike | null,
): boolean {
  try {
    const s = storage === undefined ? defaultStorage() : storage;
    if (!s) return false;
    s.setItem(META_STORAGE_KEY, serializeMetaSave(meta));
    return true;
  } catch {
    return false;
  }
}

/** 开始页局外摘要文案（纯函数） */
export function formatMetaSummary(meta: MetaSave): string {
  let best = 0;
  for (const rec of Object.values(meta.bestByClass)) {
    if (rec.bestTime > best) best = rec.bestTime;
  }
  const bestText =
    best > 0
      ? `${String(Math.floor(best / 60)).padStart(2, "0")}:${String(
          Math.floor(best) % 60,
        ).padStart(2, "0")}`
      : "--:--";
  return `秘境钱包 ${Math.floor(meta.walletGold)} 金 · 出战 ${meta.totalRuns} 次 · 通关 ${meta.victories} 次 · 最佳存活 ${bestText}`;
}
