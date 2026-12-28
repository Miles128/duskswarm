import { describe, expect, it } from "vitest";
import { AudioCore } from "./core";
import { SfxPlayer } from "./sfx";
import { MusicDirector } from "./music";
import { GameAudio } from "./audio";

describe("音频模块无 WebAudio 环境时的回退", () => {
  it("未解锁 / 无 AudioContext 时所有调用安全空操作", () => {
    const core = new AudioCore();
    expect(core.unlock()).toBe(false);
    expect(core.unlocked).toBe(false);
    expect(core.context).toBeNull();

    const sfx = new SfxPlayer(core);
    expect(() => {
      sfx.hit();
      sfx.hit(true);
      sfx.hurt();
      sfx.dash();
      sfx.pickup();
      sfx.combo();
      sfx.perfectDodge();
      sfx.elite();
      sfx.blast();
      sfx.skill("fire");
      sfx.skill("ice");
      sfx.skill("shield");
      sfx.skill("lightning");
      sfx.finisher();
      sfx.ult();
      sfx.levelUp();
      sfx.cardPick();
      sfx.uiClick();
      sfx.defeat();
    }).not.toThrow();

    const music = new MusicDirector(core);
    expect(() => {
      music.playTitle();
      music.playRun();
      music.setIntensity({ combat: 1, elite: 1, boss: true, calm: 1 });
      music.setDuck(0.55);
      music.stop();
    }).not.toThrow();
  });

  it("GameAudio 门面在无 AudioContext 时可安全切换模式与强度", () => {
    const audio = new GameAudio();
    expect(audio.muted).toBe(false);
    expect(() => {
      audio.unlock();
      audio.enterTitle();
      audio.enterRun();
      audio.setMode("levelup");
      audio.setMode("paused");
      audio.setMode("dead");
      audio.setMode("playing");
      audio.updateIntensity(60, 20, 30, true);
      audio.updateIntensity(200, 0, 0, false, true);
      audio.setBackground(true);
      audio.setBackground(false);
    }).not.toThrow();
    expect(audio.music).toBeInstanceOf(MusicDirector);
    expect(audio.sfx).toBeInstanceOf(SfxPlayer);
  });
});
