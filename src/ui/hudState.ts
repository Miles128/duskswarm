/** HUD 纯展示状态推导（不访问 DOM，便于单元测试）。 */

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
