import { describe, expect, it } from "vitest";
import { createRun } from "./run";
import { VICTORY_BOSS_KILLS } from "./boss";
import { peekNextRewardPrompt } from "./rewardQueue";

describe("奖励弹窗队列优先级", () => {
  it("宝箱优先于升级，升级优先于第三 Boss 通关选择，队列排空后才弹通关", () => {
    const run = createRun("mage");
    run.bossKills = VICTORY_BOSS_KILLS;
    run.bossClearPending = true;
    run.pendingLevelUps = 2;
    run.pendingChestTiers.push("silver", "gold");

    expect(peekNextRewardPrompt(run)).toEqual({
      type: "chest",
      tier: "silver",
    });
    run.pendingChestTiers.shift();
    expect(peekNextRewardPrompt(run)).toEqual({ type: "chest", tier: "gold" });
    run.pendingChestTiers.shift();
    expect(peekNextRewardPrompt(run)).toEqual({ type: "levelUp" });
    run.pendingLevelUps = 0;
    expect(peekNextRewardPrompt(run)).toEqual({ type: "bossClear" });
  });

  it("peek 不修改队列状态；无尽模式或已非待通关状态返回 none", () => {
    const run = createRun("mage");
    run.pendingChestTiers.push("gold");
    peekNextRewardPrompt(run);
    expect(run.pendingChestTiers).toEqual(["gold"]);
    run.pendingChestTiers.length = 0;
    run.bossKills = VICTORY_BOSS_KILLS;
    run.bossClearPending = true;
    run.endlessMode = true;
    expect(peekNextRewardPrompt(run)).toEqual({ type: "none" });
    run.endlessMode = false;
    run.bossClearPending = false;
    expect(peekNextRewardPrompt(run)).toEqual({ type: "none" });
  });
});
