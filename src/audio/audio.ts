/**
 * 游戏音频门面：组合 AudioCore + SfxPlayer + MusicDirector，供 GameScene 调用。
 * 所有方法在未解锁 / 不支持 WebAudio 的环境里安全空操作。
 */
import { AudioCore } from "./core";
import { SfxPlayer } from "./sfx";
import { MusicDirector } from "./music";
import {
  musicDuck,
  musicIntensity,
  type AudioMode,
  type MusicIntensityInput,
} from "../core/audioState";

export class GameAudio {
  private readonly core = new AudioCore();
  readonly sfx: SfxPlayer;
  readonly music: MusicDirector;
  private mode: AudioMode = "start";

  constructor() {
    this.sfx = new SfxPlayer(this.core);
    this.music = new MusicDirector(this.core);
  }

  get muted(): boolean {
    return this.core.settings.muted;
  }

  /** 首次用户手势：解锁音频上下文；若仍在开始页则播放标题曲 */
  unlock(): void {
    const wasUnlocked = this.core.unlocked;
    const ok = this.core.unlock();
    if (!ok) return;
    if (!wasUnlocked && this.mode === "start") this.music.playTitle();
  }

  toggleMute(): boolean {
    this.unlock();
    const muted = this.core.toggleMute();
    this.sfx.uiClick();
    return muted;
  }

  /** 回到开始页 / 结算后返回：切标题曲 */
  enterTitle(): void {
    this.mode = "start";
    this.core.unlock();
    this.music.playTitle();
  }

  /** 开始 / 重开一局：切局内分层曲并解除压低 */
  enterRun(): void {
    this.mode = "playing";
    this.core.unlock();
    this.music.playRun();
    this.sfx.uiClick();
  }

  /** 状态切换：仅更新模式与整体 ducking（选卡 / 暂停 / 死亡） */
  setMode(mode: AudioMode): void {
    this.mode = mode;
    this.music.setDuck(musicDuck(mode));
  }

  /** 局内每 ~0.12 秒调用一次：把局内状态映射为音乐分层目标强度 */
  updateIntensity(
    time: number,
    nearEnemies: number,
    combo: number,
    eliteAlive: boolean,
    boss = false,
  ): void {
    if (this.mode !== "playing") return;
    const input: MusicIntensityInput = {
      mode: this.mode,
      time,
      nearEnemies,
      combo,
      eliteAlive,
      boss,
    };
    this.music.setIntensity(musicIntensity(input));
  }

  setBackground(hidden: boolean): void {
    this.core.setBackground(hidden);
  }
}
