/**
 * WebAudio 基础设施：懒创建 AudioContext（首次用户手势后解锁）、主/音乐/音效总线、
 * 白噪声缓冲与音量 / 静音设置（localStorage 持久化）。
 * 不依赖 Phaser，也不在模块加载时创建任何音频节点。
 */
export interface AudioSettings {
  music: number;
  sfx: number;
  muted: boolean;
}

const STORAGE_KEY = "duskswarm.audio.v1";
const DEFAULT_SETTINGS: AudioSettings = { music: 0.7, sfx: 0.8, muted: false };

function clampVolume(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** 读取持久化音频设置（无 localStorage / 数据损坏时回退默认值） */
/** 仅在浏览器 window 环境读取存储，避免 Node/Vitest 触发全局 localStorage 实验性警告 */
function browserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadAudioSettings(): AudioSettings {
  try {
    const storage = browserStorage();
    if (!storage) return { ...DEFAULT_SETTINGS };
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null)
      return { ...DEFAULT_SETTINGS };
    const obj = parsed as Record<string, unknown>;
    return {
      music:
        typeof obj.music === "number"
          ? clampVolume(obj.music)
          : DEFAULT_SETTINGS.music,
      sfx:
        typeof obj.sfx === "number"
          ? clampVolume(obj.sfx)
          : DEFAULT_SETTINGS.sfx,
      muted:
        typeof obj.muted === "boolean" ? obj.muted : DEFAULT_SETTINGS.muted,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveAudioSettings(settings: AudioSettings): void {
  try {
    const storage = browserStorage();
    if (!storage) return;
    storage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 隐私模式等写入失败时忽略
  }
}

type AudioCtor = typeof AudioContext;
interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: AudioCtor;
}

export class AudioCore {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBusNode: GainNode | null = null;
  private sfxBusNode: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private backgroundHidden = false;
  private lifecycle: Promise<void> = Promise.resolve();
  private currentSettings: AudioSettings = loadAudioSettings();

  get settings(): AudioSettings {
    return this.currentSettings;
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  get musicBus(): GainNode | null {
    return this.musicBusNode;
  }

  get sfxBus(): GainNode | null {
    return this.sfxBusNode;
  }

  get noise(): AudioBuffer | null {
    return this.noiseBuffer;
  }

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  /**
   * 在用户手势（点击 / 按键）中调用：首次创建 AudioContext 并恢复运行。
   * 浏览器不支持或创建失败时保持静默回退（不抛错）。
   */
  unlock(): boolean {
    if (this.ctx) {
      // 兼容 iOS 的 interrupted 等非 running 状态
      if (this.ctx.state !== "running") {
        void this.ctx.resume().catch(() => {});
      }
      return true;
    }
    if (typeof window === "undefined") return false;
    const w = window as WindowWithWebkitAudio;
    const Ctor = window.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return false;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.2;
      master.connect(compressor);
      compressor.connect(ctx.destination);

      const musicBus = ctx.createGain();
      const sfxBus = ctx.createGain();
      musicBus.connect(master);
      sfxBus.connect(master);

      // 1.5 秒白噪声缓冲，供打击乐与音效复用
      const len = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      this.ctx = ctx;
      this.master = master;
      this.musicBusNode = musicBus;
      this.sfxBusNode = sfxBus;
      this.noiseBuffer = buf;
      this.applyVolumes();
      if (ctx.state !== "running") void ctx.resume().catch(() => {});
      return true;
    } catch {
      this.ctx = null;
      this.master = null;
      this.musicBusNode = null;
      this.sfxBusNode = null;
      this.noiseBuffer = null;
      return false;
    }
  }

  /** 页面切后台时挂起，回到前台时恢复（需已解锁）；按调用顺序串行执行，避免 suspend/resume 竞态 */
  setBackground(hidden: boolean): void {
    this.backgroundHidden = hidden;
    const ctx = this.ctx;
    if (!ctx) return;
    this.lifecycle = this.lifecycle.then(async () => {
      const c = this.ctx;
      if (!c) return;
      if (this.backgroundHidden) {
        if (c.state === "running") await c.suspend().catch(() => {});
      } else if (c.state !== "running") {
        await c.resume().catch(() => {});
      }
    });
  }

  toggleMute(): boolean {
    this.currentSettings = {
      ...this.currentSettings,
      muted: !this.currentSettings.muted,
    };
    saveAudioSettings(this.currentSettings);
    this.applyVolumes();
    return this.currentSettings.muted;
  }

  setMusicVolume(v: number): void {
    this.currentSettings = {
      ...this.currentSettings,
      music: clampVolume(v),
    };
    saveAudioSettings(this.currentSettings);
    this.applyVolumes();
  }

  setSfxVolume(v: number): void {
    this.currentSettings = {
      ...this.currentSettings,
      sfx: clampVolume(v),
    };
    saveAudioSettings(this.currentSettings);
    this.applyVolumes();
  }

  private applyVolumes(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.musicBusNode || !this.sfxBusNode) return;
    const t = ctx.currentTime;
    this.master.gain.setTargetAtTime(
      this.currentSettings.muted ? 0 : 1,
      t,
      0.02,
    );
    this.musicBusNode.gain.setTargetAtTime(this.currentSettings.music, t, 0.03);
    this.sfxBusNode.gain.setTargetAtTime(this.currentSettings.sfx, t, 0.03);
  }
}
