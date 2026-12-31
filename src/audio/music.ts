/**
 * 程序化分层音乐（WebAudio 实时合成，无外部音频文件）：
 * - 标题曲：慢速 D 小调 pad + 稀疏钟琴（72 BPM）
 * - 局内三层同步走带（100 BPM，16 步一小节）：explore（常驻 pad/低音）
 *   + combat（底鼓/军鼓/贝斯 ostinato）+ elite（踩镲/不协和弦乐/低鼓）
 *   + 预留 boss 层（重铜管）；三层由同一个 16 分步进器调度，始终同相。
 * - 强度由 `core/audioState` 计算，经各路 GainNode 平滑淡入淡出；duckGain 负责选卡/暂停压低。
 */
import type { AudioCore } from "./core";
import {
  combatPercussion,
  elitePercussion,
  type CombatPercussion,
  type ElitePercussion,
  type MusicIntensity,
} from "../core/audioState";

type LayerName = "explore" | "combat" | "elite" | "boss";
type DirectorMode = "none" | "title" | "run";

const RUN_BPM = 100;
const TITLE_BPM = 72;
const STEPS_PER_BAR = 16;
const LOOKAHEAD = 0.14;
const SCHEDULER_MS = 25;

interface Chord {
  bass: number;
  notes: number[];
}

// D 小调 i–VI–III–VII：Dm / Bb / F / C
const CHORDS: readonly Chord[] = [
  { bass: 73.42, notes: [146.83, 174.61, 220.0] },
  { bass: 58.27, notes: [116.54, 146.83, 174.61] },
  { bass: 87.31, notes: [174.61, 220.0, 261.63] },
  { bass: 65.41, notes: [130.81, 164.81, 196.0] },
];

// 标题曲钟琴音符（每小节 4 个，落在 16 分步进的 2 / 6 / 10 / 14）
const TITLE_BELLS: readonly (readonly number[])[] = [
  [293.66, 349.23, 440.0, 349.23],
  [233.08, 293.66, 349.23, 293.66],
  [349.23, 440.0, 523.25, 440.0],
  [261.63, 329.63, 392.0, 329.63],
];

const BELL_STEPS = [2, 6, 10, 14];
const GHOST_KICK_STEP = 11;

export class MusicDirector {
  private readonly core: AudioCore;
  private mode: DirectorMode = "none";
  private timer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private bar = 0;
  private bpm = RUN_BPM;

  private layerGains: Record<LayerName, GainNode> | null = null;
  private duckGain: GainNode | null = null;
  private transportGain: GainNode | null = null;
  private targets: MusicIntensity = {
    combat: 0,
    elite: 0,
    boss: false,
    calm: 0,
  };
  private combatPerc: CombatPercussion = combatPercussion(0);
  private elitePerc: ElitePercussion = elitePercussion(0);
  private duck = 1;

  constructor(core: AudioCore) {
    this.core = core;
  }

  /** 切换标题曲 */
  playTitle(): void {
    if (!this.ensureNodes()) return;
    this.mode = "title";
    this.startTransport();
    this.resetTransport(TITLE_BPM);
    this.applyLayerGains(1, 0, 0, 0, 0.4);
    this.setDuck(1);
    this.ensureScheduler();
  }

  /** 切换局内分层曲（重置强度目标，等待 update 输入） */
  playRun(): void {
    if (!this.ensureNodes()) return;
    this.mode = "run";
    this.targets = { combat: 0, elite: 0, boss: false, calm: 0 };
    this.combatPerc = combatPercussion(0);
    this.elitePerc = elitePercussion(0);
    this.startTransport();
    this.resetTransport(RUN_BPM);
    this.applyLayerGains(1, 0, 0, 0, 0.4);
    this.setDuck(1);
    this.ensureScheduler();
  }

  /** 停止调度并淡出（当前未在游戏流程使用，供扩展 / 调试） */
  stop(): void {
    this.mode = "none";
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.applyLayerGains(0, 0, 0, 0, 0.3);
  }

  setIntensity(intensity: MusicIntensity): void {
    this.targets = { ...intensity };
    this.combatPerc = combatPercussion(this.targets.calm);
    this.elitePerc = elitePercussion(this.targets.calm);
    if (this.mode !== "run") return;
    this.applyLayerGains(
      1,
      this.targets.combat * 0.85,
      this.targets.elite * 0.9,
      this.targets.boss ? 0.9 : 0,
      0.8,
    );
  }

  setDuck(value: number): void {
    this.duck = Math.max(0.05, Math.min(1, value));
    const ctx = this.core.context;
    if (ctx && this.duckGain) {
      this.duckGain.gain.setTargetAtTime(this.duck, ctx.currentTime, 0.25);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 节点与走带                                                           */
  /* ------------------------------------------------------------------ */

  private ensureNodes(): boolean {
    const ctx = this.core.context;
    const bus = this.core.musicBus;
    if (!ctx || !bus) return false;
    if (!this.duckGain) {
      const duck = ctx.createGain();
      duck.gain.value = this.duck;
      duck.connect(bus);
      this.duckGain = duck;
    }
    return true;
  }

  /**
   * 为当前曲目建立独立 transport 总线并淡出旧 transport：
   * 已提前调度的旧曲振荡器仍连在旧层增益 → 旧 transport 上，切歌时整体静音并断开，
   * 避免标题曲 pad/低音盖进局内开头。
   */
  private startTransport(): void {
    const ctx = this.core.context;
    const duck = this.duckGain;
    if (!ctx || !duck) return;
    const oldTransport = this.transportGain;
    if (oldTransport) {
      const now = ctx.currentTime;
      oldTransport.gain.cancelScheduledValues(now);
      oldTransport.gain.setTargetAtTime(0, now, 0.03);
      window.setTimeout(() => {
        try {
          oldTransport.disconnect();
        } catch {
          // 节点可能已随上下文关闭
        }
      }, 220);
    }
    const transport = ctx.createGain();
    transport.gain.value = 1;
    transport.connect(duck);
    const make = (v: number): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(transport);
      return g;
    };
    this.transportGain = transport;
    this.layerGains = {
      explore: make(1),
      combat: make(0),
      elite: make(0),
      boss: make(0),
    };
  }

  private applyLayerGains(
    explore: number,
    combat: number,
    elite: number,
    boss: number,
    timeConstant: number,
  ): void {
    const ctx = this.core.context;
    const layers = this.layerGains;
    if (!ctx || !layers) return;
    const t = ctx.currentTime;
    layers.explore.gain.setTargetAtTime(explore, t, timeConstant);
    layers.combat.gain.setTargetAtTime(combat, t, timeConstant);
    layers.elite.gain.setTargetAtTime(elite, t, timeConstant);
    layers.boss.gain.setTargetAtTime(boss, t, timeConstant);
  }

  private resetTransport(bpm: number): void {
    const ctx = this.core.context;
    if (!ctx) return;
    this.bpm = bpm;
    this.step = 0;
    this.bar = 0;
    this.nextStepTime = ctx.currentTime + 0.09;
  }

  private ensureScheduler(): void {
    if (this.timer !== null) return;
    this.timer = window.setInterval(() => this.tick(), SCHEDULER_MS);
  }

  private tick(): void {
    const ctx = this.core.context;
    if (!ctx || !this.layerGains || this.mode === "none") return;
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    // 切后台或卡顿后不补播旧拍，直接跟上当前时间
    if (this.nextStepTime < now) this.nextStepTime = now + 0.02;
    const stepDur = 60 / this.bpm / 4;
    let guard = 0;
    while (this.nextStepTime < now + LOOKAHEAD && guard < 16) {
      this.scheduleStep(this.step, this.nextStepTime, this.bar, stepDur);
      this.nextStepTime += stepDur;
      this.step += 1;
      if (this.step >= STEPS_PER_BAR) {
        this.step = 0;
        this.bar += 1;
      }
      guard += 1;
    }
  }

  private scheduleStep(
    step: number,
    time: number,
    bar: number,
    stepDur: number,
  ): void {
    if (this.mode === "title") {
      this.scheduleTitle(step, time, bar, stepDur);
      return;
    }
    if (this.mode !== "run") return;
    this.scheduleExplore(step, time, bar, stepDur);
    if (this.targets.combat > 0.01) {
      this.scheduleCombat(step, time, bar, stepDur);
    }
    if (this.targets.elite > 0.01) {
      this.scheduleElite(step, time, bar, stepDur);
    }
    if (this.targets.boss) this.scheduleBoss(step, time);
  }

  /* ------------------------------------------------------------------ */
  /* 编曲：标题                                                           */
  /* ------------------------------------------------------------------ */

  private scheduleTitle(
    step: number,
    time: number,
    bar: number,
    stepDur: number,
  ): void {
    const layers = this.layerGains;
    if (!layers) return;
    const chord = CHORDS[bar % CHORDS.length] as Chord;
    const barLen = stepDur * STEPS_PER_BAR;
    if (step === 0) {
      this.playPad(chord.notes, time, barLen * 0.98, layers.explore, 0.1);
      this.playSub(chord.bass, time, barLen * 0.98, layers.explore, 0.075);
    }
    const bellIdx = BELL_STEPS.indexOf(step);
    if (bellIdx >= 0) {
      const notes = TITLE_BELLS[bar % TITLE_BELLS.length] as readonly number[];
      this.playBell(
        notes[bellIdx] ?? (notes[0] as number),
        time,
        1.15,
        layers.explore,
        0.07,
      );
    }
  }

  /* ------------------------------------------------------------------ */
  /* 编曲：局内三层                                                       */
  /* ------------------------------------------------------------------ */

  private scheduleExplore(
    step: number,
    time: number,
    bar: number,
    stepDur: number,
  ): void {
    const layers = this.layerGains;
    if (!layers) return;
    const chord = CHORDS[bar % CHORDS.length] as Chord;
    const barLen = stepDur * STEPS_PER_BAR;
    if (step === 0) {
      this.playPad(chord.notes, time, barLen * 0.96, layers.explore, 0.075);
      this.playSub(chord.bass, time, barLen * 0.96, layers.explore, 0.07);
    }
    // 每两小节在弱拍落一个钟琴音，给探索层一点旋律记忆点
    if (step === 8 && bar % 2 === 1) {
      const notes = TITLE_BELLS[bar % TITLE_BELLS.length] as readonly number[];
      this.playBell(notes[2] ?? 440, time, 0.9, layers.explore, 0.055);
    }
  }

  private scheduleCombat(
    step: number,
    time: number,
    bar: number,
    stepDur: number,
  ): void {
    const layers = this.layerGains;
    if (!layers) return;
    const dest = layers.combat;
    const chord = CHORDS[bar % CHORDS.length] as Chord;
    const perc = this.combatPerc;
    if (perc.kickSteps.includes(step)) this.playKick(time, perc.kickGain, dest);
    if (perc.ghostKick && step === GHOST_KICK_STEP) {
      this.playKick(time, perc.kickGain * 0.44, dest);
    }
    if (perc.snareSteps.includes(step))
      this.playSnare(time, perc.snareGain, dest);
    if (perc.hatSteps.includes(step)) {
      this.playHat(time, perc.hatGain, dest);
    }

    const bassIdx = perc.bassSteps.indexOf(step);
    if (bassIdx >= 0) {
      // 6 / 14 步走五度，其余走根音
      const freq = step === 6 || step === 14 ? chord.bass * 1.4983 : chord.bass;
      this.playBass(freq, time, stepDur * 1.35, dest, perc.bassGain);
    }

    // 每 4 小节末拍加一段三连低鼓过门（后期平和段移除）
    if (
      perc.tomFill &&
      bar % 4 === 3 &&
      (step === 13 || step === 14 || step === 15)
    ) {
      const freq = step === 13 ? 118 : step === 14 ? 104 : 92;
      this.playTom(time, freq, 0.14, dest, 0.13);
    }
  }

  private scheduleElite(
    step: number,
    time: number,
    bar: number,
    stepDur: number,
  ): void {
    const layers = this.layerGains;
    if (!layers) return;
    const dest = layers.elite;
    const chord = CHORDS[bar % CHORDS.length] as Chord;
    const perc = this.elitePerc;
    if (perc.hatSteps.includes(step)) {
      this.playHat(time, perc.hatGain, dest, 6800);
    }
    if (perc.tomSteps.includes(step)) {
      this.playTom(time, 88, 0.2, dest, perc.tomGain);
    }
    if (step === 0) {
      this.playStab(
        [chord.notes[0] ?? 146.83, (chord.notes[0] ?? 146.83) * 1.0595],
        time,
        0.4,
        dest,
        perc.stabGain,
      );
    }
    if (step === 8) {
      this.playStab(
        [
          (chord.notes[1] ?? 174.61) * 2,
          (chord.notes[1] ?? 174.61) * 2 * 1.0595,
        ],
        time,
        stepDur * 1.6,
        dest,
        perc.stabGain * 0.8,
      );
    }
  }

  private scheduleBoss(step: number, time: number): void {
    const layers = this.layerGains;
    if (!layers) return;
    if (step % 4 !== 0) return;
    const chord = CHORDS[0] as Chord;
    this.playStab(
      [chord.bass, chord.bass * 1.4983, chord.notes[0] ?? 146.83],
      time,
      0.42,
      layers.boss,
      0.11,
      340,
    );
  }

  /* ------------------------------------------------------------------ */
  /* 合成基元                                                             */
  /* ------------------------------------------------------------------ */

  private playPad(
    freqs: readonly number[],
    start: number,
    dur: number,
    dest: AudioNode,
    gain: number,
  ): void {
    const ctx = this.core.context;
    if (!ctx) return;
    const t = start;
    const attack = Math.min(0.8, dur * 0.3);
    const releaseAt = t + Math.max(attack + 0.01, dur - dur * 0.3);
    const peak = gain / Math.sqrt(Math.max(1, freqs.length));
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, t);
      // 轻微失谐叠加让 pad 更厚
      const detune = ctx.createOscillator();
      detune.type = "sine";
      detune.frequency.setValueAtTime(f * 1.004, t);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(760, t);
      filter.Q.value = 0.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.setValueAtTime(peak, releaseAt);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      osc.connect(filter);
      detune.connect(filter);
      filter.connect(g);
      g.connect(dest);
      osc.start(t);
      detune.start(t);
      osc.stop(t + dur + 0.05);
      detune.stop(t + dur + 0.05);
    }
  }

  private playSub(
    freq: number,
    start: number,
    dur: number,
    dest: AudioNode,
    gain: number,
  ): void {
    const ctx = this.core.context;
    if (!ctx) return;
    const t = start;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    const attack = Math.min(0.5, dur * 0.25);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + Math.max(attack + 0.01, dur - dur * 0.25));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private playBell(
    freq: number,
    start: number,
    dur: number,
    dest: AudioNode,
    gain: number,
  ): void {
    const ctx = this.core.context;
    if (!ctx) return;
    const t = start;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, t);
    const harmonic = ctx.createOscillator();
    harmonic.type = "sine";
    harmonic.frequency.setValueAtTime(freq * 2.01, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.0001, t);
    hg.gain.linearRampToValueAtTime(gain * 0.35, t + 0.008);
    hg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.7);
    osc.connect(g);
    harmonic.connect(hg);
    g.connect(dest);
    hg.connect(dest);
    osc.start(t);
    harmonic.start(t);
    osc.stop(t + dur + 0.05);
    harmonic.stop(t + dur + 0.05);
  }

  private playBass(
    freq: number,
    start: number,
    dur: number,
    dest: AudioNode,
    gain: number,
  ): void {
    const ctx = this.core.context;
    if (!ctx) return;
    const t = start;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(420, t);
    filter.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(filter);
    filter.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private playKick(start: number, gain: number, dest: AudioNode): void {
    const ctx = this.core.context;
    if (!ctx) return;
    const t = start;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(128, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.15);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  private playSnare(start: number, gain: number, dest: AudioNode): void {
    const ctx = this.core.context;
    const buf = this.core.noise;
    if (!ctx || !buf) return;
    const t = start;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1750, t);
    filter.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + 0.17);

    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.07);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(gain * 0.5, t + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(og);
    og.connect(dest);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  private playHat(
    start: number,
    gain: number,
    dest: AudioNode,
    freq = 6400,
  ): void {
    const ctx = this.core.context;
    const buf = this.core.noise;
    if (!ctx || !buf) return;
    const t = start;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + 0.07);
  }

  private playTom(
    start: number,
    freq: number,
    dur: number,
    dest: AudioNode,
    gain: number,
  ): void {
    const ctx = this.core.context;
    if (!ctx) return;
    const t = start;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.55, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private playStab(
    freqs: readonly number[],
    start: number,
    dur: number,
    dest: AudioNode,
    gain: number,
    filterFreq = 1100,
  ): void {
    const ctx = this.core.context;
    if (!ctx) return;
    const t = start;
    const peak = gain / Math.sqrt(Math.max(1, freqs.length));
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f, t);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(filterFreq, t);
      filter.Q.value = 1.1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(filter);
      filter.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
  }
}
