/**
 * All sound is synthesised at runtime with the Web Audio API — no audio files,
 * no network. A lookahead scheduler lays down a harbour-night beat (kick, clap,
 * hats, sub bass, pad, arp), and the gameplay layer triggers the launch whoosh,
 * the deep explosion and the judgement chimes.
 *
 * If the browser gives us no AudioContext the whole game still runs: the engine
 * falls back to a wall-clock timer.
 */

export type MusicStyle = "chill" | "countdown" | "neon";

const STEPS_PER_BEAT = 4;

export class HarbourAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted = false;
  private style: MusicStyle = "countdown";
  private secondsPerBeat = 0.5;
  private schedulerId: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private songStart = 0;
  private running = false;
  private barCount = 0;

  get isMuted(): boolean {
    return this.muted;
  }

  get isRunning(): boolean {
    return this.running && this.ctx !== null && this.ctx.state === "running";
  }

  /** Seconds since the track started, from the audio clock (null when unavailable). */
  get songTime(): number | null {
    if (!this.ctx || !this.running || this.ctx.state !== "running") return null;
    return this.ctx.currentTime - this.songStart;
  }

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.85;
      master.connect(ctx.destination);
      const music = ctx.createGain();
      music.gain.value = 0.55;
      music.connect(master);
      const sfx = ctx.createGain();
      sfx.gain.value = 0.95;
      sfx.connect(master);

      this.ctx = ctx;
      this.master = master;
      this.musicBus = music;
      this.sfxBus = sfx;
      this.noise = this.makeNoise(2.4);
      if (ctx.state === "suspended") void ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  /** Freeze the audio clock with the music (used by pause). */
  suspend(): void {
    try {
      void this.ctx?.suspend();
    } catch {
      /* ignore */
    }
  }

  resume(): void {
    try {
      void this.ctx?.resume();
    } catch {
      /* ignore */
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.04);
    }
  }

  private makeNoise(seconds: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < len; i += 1) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      data[i] = (s / 4294967296) * 2 - 1;
    }
    return buffer;
  }

  startMusic(style: MusicStyle, bpm: number): void {
    this.init();
    if (!this.ctx || !this.musicBus) return;
    this.style = style;
    this.secondsPerBeat = 60 / bpm;
    this.nextStepTime = this.ctx.currentTime + 0.08;
    this.step = 0;
    this.barCount = 0;
    this.songStart = this.nextStepTime;
    this.running = true;
    if (this.schedulerId === null) {
      this.schedulerId = window.setInterval(() => this.schedule(), 25);
    }
  }

  stopMusic(): void {
    this.running = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  dispose(): void {
    this.stopMusic();
    try {
      void this.ctx?.close();
    } catch {
      /* ignore */
    }
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.running) return;
    const stepDur = this.secondsPerBeat / STEPS_PER_BEAT;
    while (this.nextStepTime < ctx.currentTime + 0.2) {
      this.playStep(this.step, this.nextStepTime);
      this.step += 1;
      this.nextStepTime += stepDur;
    }
  }

  private playStep(step: number, when: number): void {
    const inBar = step % (STEPS_PER_BEAT * 4);
    const bar = Math.floor(step / (STEPS_PER_BEAT * 4));
    const beat = Math.floor(inBar / STEPS_PER_BEAT);
    const sub = inBar % STEPS_PER_BEAT;
    const style = this.style;
    if (bar !== this.barCount) this.barCount = bar;

    // kick
    const kickOn =
      style === "neon" ? sub === 0 || sub === 2 : style === "countdown" ? (beat === 0 || beat === 2) && sub === 0 : beat === 0 && sub === 0;
    if (kickOn) this.kick(when);

    // clap / snare
    if (style !== "chill" && sub === 0 && (beat === 1 || beat === 3)) this.clap(when);
    if (style === "chill" && sub === 0 && beat === 2) this.clap(when, 0.18);

    // hats
    if (style === "neon") {
      if (sub === 2) this.hat(when, 0.16);
      else if (sub === 1 || sub === 3) this.hat(when, 0.07);
    } else if (sub === 2) {
      this.hat(when, style === "chill" ? 0.06 : 0.1);
    }

    // bass on the bar's downbeat and mid-beat
    const chordRoots = [110, 87.31, 130.81, 98];
    const root = chordRoots[bar % chordRoots.length];
    if (sub === 0) this.bass(when, root / 2, this.secondsPerBeat * 1.4);
    if (style !== "chill" && sub === 2 && beat === 2) this.bass(when, root / 2, this.secondsPerBeat * 0.5);
    if (style === "neon" && sub === 0 && beat === 3) this.bass(when, (root / 2) * 1.5, this.secondsPerBeat * 0.45);

    // pad at the top of each bar
    if (inBar === 0) {
      const chords: number[][] = [
        [220, 261.63, 329.63],
        [174.61, 220, 261.63],
        [261.63, 329.63, 392],
        [196, 246.94, 293.66],
      ];
      const chord = chords[bar % chords.length];
      chord.forEach((freq) => this.pad(when, freq, this.secondsPerBeat * 4, style === "chill" ? 0.045 : 0.038));
    }

    // arp sparkle on the faster tracks
    if (style !== "chill" && (sub === 1 || sub === 3)) {
      const scale = [440, 523.25, 587.33, 659.25, 783.99];
      const idx = (step + bar) % scale.length;
      this.pluck(when, scale[idx], 0.06);
    }
  }

  private envGain(when: number, peak: number, attack: number, decay: number, bus: GainNode | null): GainNode | null {
    const ctx = this.ctx;
    if (!ctx || !bus) return null;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
    gain.connect(bus);
    return gain;
  }

  private kick(when: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, when);
    osc.frequency.exponentialRampToValueAtTime(46, when + 0.16);
    const gain = this.envGain(when, 0.85, 0.004, 0.22, this.musicBus);
    if (!gain) return;
    osc.connect(gain);
    osc.start(when);
    osc.stop(when + 0.3);
  }

  private clap(when: number, level = 0.34): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1.4;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1750;
    bp.Q.value = 1.1;
    const gain = this.envGain(when, level, 0.004, 0.16, this.musicBus);
    if (!gain) return;
    src.connect(bp).connect(gain);
    src.start(when);
    src.stop(when + 0.24);
  }

  private hat(when: number, level: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 2.2;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7200;
    const gain = this.envGain(when, level, 0.002, 0.05, this.musicBus);
    if (!gain) return;
    src.connect(hp).connect(gain);
    src.start(when);
    src.stop(when + 0.1);
  }

  private bass(when: number, freq: number, dur: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = freq;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(620, when);
    lp.frequency.exponentialRampToValueAtTime(220, when + dur);
    lp.Q.value = 6;
    const gain = this.envGain(when, 0.24, 0.02, dur, this.musicBus);
    if (!gain) return;
    osc.connect(lp).connect(gain);
    osc.start(when);
    osc.stop(when + dur + 0.1);
  }

  private pad(when: number, freq: number, dur: number, level: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    for (let d = -1; d <= 1; d += 1) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = freq * (1 + d * 0.004);
      const gain = this.envGain(when, level, dur * 0.35, dur * 0.7, this.musicBus);
      if (!gain) continue;
      osc.connect(gain);
      osc.start(when);
      osc.stop(when + dur);
    }
  }

  private pluck(when: number, freq: number, level: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = freq;
    const gain = this.envGain(when, level, 0.006, 0.18, this.musicBus);
    if (!gain) return;
    osc.connect(gain);
    osc.start(when);
    osc.stop(when + 0.25);
  }

  // ---------------------------------------------------------------- SFX ----

  launchWhoosh(lane: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noise) return;
    const when = ctx.currentTime + 0.01;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1.1;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(320 + lane * 60, when);
    bp.frequency.exponentialRampToValueAtTime(3200 + lane * 300, when + 0.34);
    bp.Q.value = 1.4;
    const gain = this.envGain(when, 0.22, 0.02, 0.36, this.sfxBus);
    if (!gain) return;
    src.connect(bp).connect(gain);
    src.start(when);
    src.stop(when + 0.5);

    const whistle = ctx.createOscillator();
    whistle.type = "sine";
    whistle.frequency.setValueAtTime(190, when);
    whistle.frequency.exponentialRampToValueAtTime(780 + lane * 90, when + 0.4);
    const wg = this.envGain(when, 0.1, 0.02, 0.4, this.sfxBus);
    if (!wg) return;
    whistle.connect(wg);
    whistle.start(when);
    whistle.stop(when + 0.48);
  }

  explosion(power = 1, lane = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noise) return;
    const when = ctx.currentTime + 0.01;

    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(96 + lane * 6, when);
    sub.frequency.exponentialRampToValueAtTime(30, when + 0.62);
    const subGain = this.envGain(when, 0.55 * power, 0.01, 0.68, this.sfxBus);
    if (subGain) {
      sub.connect(subGain);
      sub.start(when);
      sub.stop(when + 0.8);
    }

    const body = ctx.createBufferSource();
    body.buffer = this.noise;
    body.playbackRate.value = 0.9;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1400, when);
    lp.frequency.exponentialRampToValueAtTime(320, when + 0.5);
    const bodyGain = this.envGain(when, 0.32 * power, 0.008, 0.55, this.sfxBus);
    if (bodyGain) {
      body.connect(lp).connect(bodyGain);
      body.start(when);
      body.stop(when + 0.7);
    }

    // crackle tail
    const crackle = ctx.createBufferSource();
    crackle.buffer = this.noise;
    crackle.playbackRate.value = 2.6;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2600;
    const crackleGain = this.envGain(when + 0.1, 0.09 * power, 0.02, 0.5, this.sfxBus);
    if (crackleGain) {
      crackle.connect(hp).connect(crackleGain);
      crackle.start(when + 0.1);
      crackle.stop(when + 0.8);
    }
  }

  judge(kind: "perfect" | "great" | "miss" | "bauhinia"): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const when = ctx.currentTime + 0.005;
    if (kind === "miss") {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(180, when);
      osc.frequency.exponentialRampToValueAtTime(90, when + 0.18);
      const gain = this.envGain(when, 0.12, 0.006, 0.2, this.sfxBus);
      if (gain) {
        osc.connect(gain);
        osc.start(when);
        osc.stop(when + 0.26);
      }
      return;
    }
    const notes =
      kind === "perfect"
        ? [1046.5, 1567.98]
        : kind === "bauhinia"
          ? [783.99, 1046.5, 1318.51, 1567.98]
          : [880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = kind === "perfect" ? "sine" : "triangle";
      osc.frequency.value = freq;
      const gain = this.envGain(when + i * 0.055, kind === "perfect" ? 0.16 : 0.12, 0.005, 0.28, this.sfxBus);
      if (gain) {
        osc.connect(gain);
        osc.start(when + i * 0.055);
        osc.stop(when + i * 0.055 + 0.34);
      }
    });
  }

  uiClick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const when = ctx.currentTime + 0.005;
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.setValueAtTime(880, when);
    osc.frequency.exponentialRampToValueAtTime(440, when + 0.06);
    const gain = this.envGain(when, 0.06, 0.003, 0.07, this.sfxBus);
    if (gain) {
      osc.connect(gain);
      osc.start(when);
      osc.stop(when + 0.1);
    }
  }
}
