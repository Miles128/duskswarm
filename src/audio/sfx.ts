/**
 * 程序化音效：全部用 WebAudio 振荡器 + 噪声 + 包络节点实时合成，零外部音频资源。
 * 所有方法在未解锁 / 静音 / 无 AudioContext 时安全空操作；高频音效按最小间隔节流。
 */
import type { AudioCore } from "./core";
import type { SkillSfxKind } from "../core/audioState";

interface ToneOptions {
  type: OscillatorType;
  freq: number;
  freqEnd?: number;
  dur: number;
  gain: number;
  delay?: number;
  attack?: number;
  filter?: { type: BiquadFilterType; freq: number; q?: number };
}

interface NoiseOptions {
  dur: number;
  gain: number;
  filter: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  delay?: number;
}

export class SfxPlayer {
  private readonly core: AudioCore;
  private readonly lastPlayed = new Map<string, number>();

  constructor(core: AudioCore) {
    this.core = core;
  }

  private canPlay(name: string, minGapMs: number): boolean {
    const ctx = this.core.context;
    if (!ctx || ctx.state !== "running" || this.core.settings.muted)
      return false;
    const t = ctx.currentTime * 1000;
    const last = this.lastPlayed.get(name) ?? -1e9;
    if (t - last < minGapMs) return false;
    this.lastPlayed.set(name, t);
    return true;
  }

  private tone(opts: ToneOptions): void {
    const ctx = this.core.context;
    const bus = this.core.sfxBus;
    if (!ctx || !bus) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(20, opts.freq), t0);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.freqEnd),
        t0 + opts.dur,
      );
    }
    const gainNode = ctx.createGain();
    const attack = Math.max(
      0.003,
      Math.min(opts.attack ?? 0.006, opts.dur * 0.5),
    );
    const peak = Math.max(0.0002, opts.gain);
    gainNode.gain.setValueAtTime(0.0001, t0);
    gainNode.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
    let tail: AudioNode = osc;
    if (opts.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = opts.filter.type;
      filter.frequency.setValueAtTime(Math.max(40, opts.filter.freq), t0);
      filter.Q.value = opts.filter.q ?? 0.8;
      osc.connect(filter);
      tail = filter;
    }
    tail.connect(gainNode);
    gainNode.connect(bus);
    osc.start(t0);
    osc.stop(t0 + opts.dur + 0.05);
  }

  private noise(opts: NoiseOptions): void {
    const ctx = this.core.context;
    const bus = this.core.sfxBus;
    const buf = this.core.noise;
    if (!ctx || !bus || !buf) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filter;
    filter.frequency.setValueAtTime(Math.max(40, opts.freq), t0);
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, opts.freqEnd),
        t0 + opts.dur,
      );
    }
    filter.Q.value = opts.q ?? 0.9;
    const g = ctx.createGain();
    const peak = Math.max(0.0002, opts.gain);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(bus);
    src.start(t0);
    src.stop(t0 + opts.dur + 0.05);
  }

  /* ------------------------------------------------------------------ */
  /* 战斗反馈                                                             */
  /* ------------------------------------------------------------------ */

  hit(crit = false): void {
    if (crit) {
      if (!this.canPlay("crit", 30)) return;
      this.noise({
        dur: 0.07,
        gain: 0.16,
        filter: "bandpass",
        freq: 2400,
        freqEnd: 900,
      });
      this.tone({
        type: "square",
        freq: 150,
        freqEnd: 85,
        dur: 0.06,
        gain: 0.09,
      });
      this.tone({
        type: "triangle",
        freq: 1250,
        freqEnd: 1900,
        dur: 0.13,
        gain: 0.13,
        delay: 0.01,
      });
      return;
    }
    if (!this.canPlay("hit", 42)) return;
    this.noise({
      dur: 0.06,
      gain: 0.12,
      filter: "bandpass",
      freq: 1700,
      freqEnd: 650,
    });
    this.tone({
      type: "square",
      freq: 165,
      freqEnd: 95,
      dur: 0.05,
      gain: 0.07,
    });
  }

  hurt(): void {
    if (!this.canPlay("hurt", 180)) return;
    this.tone({
      type: "sawtooth",
      freq: 180,
      freqEnd: 65,
      dur: 0.24,
      gain: 0.2,
      filter: { type: "lowpass", freq: 650 },
    });
    this.noise({
      dur: 0.16,
      gain: 0.14,
      filter: "lowpass",
      freq: 420,
      freqEnd: 120,
    });
  }

  dash(): void {
    if (!this.canPlay("dash", 120)) return;
    this.noise({
      dur: 0.18,
      gain: 0.16,
      filter: "bandpass",
      freq: 520,
      freqEnd: 2400,
      q: 1.4,
    });
    this.tone({ type: "sine", freq: 220, freqEnd: 460, dur: 0.12, gain: 0.05 });
  }

  pickup(): void {
    if (!this.canPlay("pickup", 48)) return;
    this.tone({ type: "sine", freq: 659.25, dur: 0.09, gain: 0.085 });
    this.tone({ type: "sine", freq: 880, dur: 0.1, gain: 0.075, delay: 0.045 });
  }

  combo(): void {
    if (!this.canPlay("combo", 160)) return;
    this.tone({ type: "sine", freq: 880, dur: 0.32, gain: 0.12 });
    this.tone({
      type: "sine",
      freq: 1318.5,
      dur: 0.36,
      gain: 0.075,
      delay: 0.03,
    });
  }

  perfectDodge(): void {
    if (!this.canPlay("perfectDodge", 150)) return;
    this.tone({ type: "sine", freq: 1318.5, dur: 0.21, gain: 0.13 });
    this.tone({
      type: "triangle",
      freq: 1760,
      dur: 0.26,
      gain: 0.09,
      delay: 0.04,
    });
    this.noise({ dur: 0.16, gain: 0.05, filter: "highpass", freq: 3200 });
  }

  elite(): void {
    if (!this.canPlay("elite", 220)) return;
    this.tone({
      type: "sawtooth",
      freq: 116,
      freqEnd: 98,
      dur: 0.55,
      gain: 0.16,
      filter: { type: "lowpass", freq: 480 },
    });
    this.tone({
      type: "sawtooth",
      freq: 155,
      freqEnd: 130,
      dur: 0.5,
      gain: 0.1,
      delay: 0.04,
      filter: { type: "lowpass", freq: 520 },
    });
  }

  blast(): void {
    if (!this.canPlay("blast", 70)) return;
    this.noise({
      dur: 0.42,
      gain: 0.26,
      filter: "lowpass",
      freq: 900,
      freqEnd: 80,
    });
    this.tone({ type: "sine", freq: 95, freqEnd: 34, dur: 0.38, gain: 0.24 });
  }

  /* ------------------------------------------------------------------ */
  /* 技能 / 升级 / 界面                                                   */
  /* ------------------------------------------------------------------ */

  skill(kind: SkillSfxKind): void {
    if (!this.canPlay(`skill-${kind}`, 65)) return;
    switch (kind) {
      case "melee":
        this.noise({
          dur: 0.14,
          gain: 0.16,
          filter: "bandpass",
          freq: 950,
          freqEnd: 280,
          q: 1.1,
        });
        this.tone({
          type: "triangle",
          freq: 300,
          freqEnd: 140,
          dur: 0.1,
          gain: 0.06,
        });
        break;
      case "fire":
        this.noise({
          dur: 0.28,
          gain: 0.18,
          filter: "lowpass",
          freq: 520,
          freqEnd: 160,
        });
        this.tone({
          type: "sawtooth",
          freq: 140,
          freqEnd: 60,
          dur: 0.25,
          gain: 0.1,
          filter: { type: "lowpass", freq: 500 },
        });
        break;
      case "ice":
        this.tone({
          type: "sine",
          freq: 1450,
          freqEnd: 1900,
          dur: 0.17,
          gain: 0.08,
        });
        this.tone({
          type: "triangle",
          freq: 2100,
          freqEnd: 1550,
          dur: 0.15,
          gain: 0.055,
          delay: 0.035,
        });
        break;
      case "holy":
        this.tone({
          type: "sine",
          freq: 660,
          freqEnd: 990,
          dur: 0.3,
          gain: 0.09,
        });
        this.tone({
          type: "sine",
          freq: 1320,
          dur: 0.24,
          gain: 0.045,
          delay: 0.05,
        });
        break;
      case "shadow":
        this.tone({
          type: "sawtooth",
          freq: 150,
          freqEnd: 76,
          dur: 0.24,
          gain: 0.12,
          filter: { type: "lowpass", freq: 460 },
        });
        this.noise({
          dur: 0.2,
          gain: 0.08,
          filter: "bandpass",
          freq: 320,
          q: 1.5,
        });
        break;
      case "arrow":
        this.noise({ dur: 0.05, gain: 0.09, filter: "highpass", freq: 2400 });
        this.tone({
          type: "square",
          freq: 880,
          freqEnd: 420,
          dur: 0.06,
          gain: 0.04,
        });
        break;
      case "lightning":
        this.tone({
          type: "sawtooth",
          freq: 1850,
          freqEnd: 320,
          dur: 0.12,
          gain: 0.075,
        });
        this.noise({
          dur: 0.11,
          gain: 0.11,
          filter: "bandpass",
          freq: 2400,
          freqEnd: 900,
          q: 1.8,
        });
        break;
      case "shield":
        this.tone({
          type: "sine",
          freq: 320,
          freqEnd: 620,
          dur: 0.26,
          gain: 0.09,
        });
        this.tone({
          type: "triangle",
          freq: 660,
          dur: 0.2,
          gain: 0.05,
          delay: 0.04,
        });
        break;
      case "dash":
        this.dash();
        break;
    }
  }

  finisher(): void {
    if (!this.canPlay("finisher", 160)) return;
    this.tone({
      type: "sawtooth",
      freq: 110,
      freqEnd: 82,
      dur: 0.4,
      gain: 0.16,
      filter: { type: "lowpass", freq: 600 },
    });
    this.tone({
      type: "triangle",
      freq: 440,
      freqEnd: 660,
      dur: 0.3,
      gain: 0.1,
      delay: 0.03,
    });
    this.noise({
      dur: 0.3,
      gain: 0.14,
      filter: "bandpass",
      freq: 1200,
      freqEnd: 380,
    });
  }

  ult(): void {
    if (!this.canPlay("ult", 220)) return;
    this.tone({ type: "sine", freq: 82, freqEnd: 40, dur: 0.55, gain: 0.26 });
    this.tone({
      type: "sawtooth",
      freq: 196,
      freqEnd: 392,
      dur: 0.42,
      gain: 0.11,
      filter: { type: "lowpass", freq: 900 },
    });
    this.noise({
      dur: 0.45,
      gain: 0.16,
      filter: "bandpass",
      freq: 600,
      freqEnd: 3000,
      q: 1.2,
    });
  }

  levelUp(): void {
    if (!this.canPlay("levelUp", 250)) return;
    const notes = [293.66, 349.23, 440, 587.33];
    notes.forEach((freq, i) => {
      this.tone({
        type: "triangle",
        freq,
        dur: 0.24,
        gain: 0.11,
        delay: i * 0.07,
      });
    });
    this.noise({
      dur: 0.35,
      gain: 0.05,
      filter: "highpass",
      freq: 4200,
      delay: 0.14,
    });
  }

  cardPick(): void {
    if (!this.canPlay("cardPick", 90)) return;
    this.tone({
      type: "triangle",
      freq: 520,
      freqEnd: 790,
      dur: 0.11,
      gain: 0.09,
    });
  }

  uiClick(): void {
    if (!this.canPlay("uiClick", 45)) return;
    this.tone({
      type: "triangle",
      freq: 720,
      freqEnd: 520,
      dur: 0.045,
      gain: 0.055,
    });
  }

  defeat(): void {
    if (!this.canPlay("defeat", 500)) return;
    const notes = [293.66, 261.63, 220, 174.61];
    notes.forEach((freq, i) => {
      this.tone({
        type: "sawtooth",
        freq,
        dur: 0.42,
        gain: 0.08,
        delay: i * 0.16,
        filter: { type: "lowpass", freq: 600 },
      });
    });
  }
}
