/** 升级 / 宝箱 / Boss 通关三选一弹窗队列的纯优先级推导（不修改 RunState）。 */
import type { RunState } from "./run";
import type { ChestTier } from "./relics";
import { shouldOfferRunEnd } from "./boss";

export type RewardPrompt =
  | { type: "chest"; tier: ChestTier }
  | { type: "levelUp" }
  | { type: "bossClear" }
  | { type: "none" };

export function peekNextRewardPrompt(run: RunState): RewardPrompt {
  const chest = run.pendingChestTiers[0];
  if (chest) return { type: "chest", tier: chest };
  if (run.pendingLevelUps > 0) return { type: "levelUp" };
  if (
    run.bossClearPending &&
    shouldOfferRunEnd(run.bossKills, run.endlessMode)
  ) {
    return { type: "bossClear" };
  }
  return { type: "none" };
}
