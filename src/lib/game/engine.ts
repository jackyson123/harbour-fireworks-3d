import {
  buildChart,
  getTrack,
  TRACKS,
  type Chart,
  type ChartNote,
  type Lane,
  type TrackId,
} from "@/lib/game/chart";
import { RhythmSession, WINDOWS, classify } from "@/lib/game/judge";
import { readBest, readMuted, submitScore, writeMuted } from "@/lib/game/storage";
import { HarbourAudio } from "@/lib/scene/audio";
import type { BurstKind } from "@/lib/scene/fireworks";
import { HarbourWorld, type Quality, type WorldDiagnostics } from "@/lib/scene/world";

export type Phase = "title" | "playing" | "paused" | "over";

export interface HudState {
  phase: Phase;
  trackId: TrackId;
  trackName: string;
  score: number;
  combo: number;
  maxCombo: number;
  multiplier: number;
  fever: number;
  feverActive: boolean;
  nextBeatIn: number;
  nextLane: number;
  nextBauhinia: boolean;
  beatFraction: number;
  bauhiniaBonus: number;
  progress: number;
  accuracy: number;
  perfect: number;
  great: number;
  miss: number;
  best: number;
  muted: boolean;
  rank: string;
  totalNotes: number;
  hitNotes: number;
  songTime: number;
}

export type UiEvent =
  | { kind: "toast"; text: string; sub?: string; color?: string; id: number }
  | { kind: "judgement"; judgement: "perfect" | "great" | "miss"; combo: number; points: number; id: number }
  | { kind: "fever"; id: number }
  | { kind: "flash"; color: string; strength: number; id: number }
  | {
      kind: "gameover";
      score: number;
      best: number;
      record: boolean;
      maxCombo: number;
      accuracy: number;
      rank: string;
      counts: { perfect: number; great: number; miss: number };
      bauhiniaHits: number;
      id: number;
    };

export interface EngineOptions {
  onHud?: (state: HudState) => void;
  onEvent?: (event: UiEvent) => void;
  reducedMotion?: boolean;
  quality?: Quality;
  /** Tests drive time by hand through advance(). */
  manualClock?: boolean;
  initialTrack?: TrackId;
}

const BURST_ROTATION: BurstKind[] = ["chrysanthemum", "ring", "palm", "double", "willow", "chrysanthemum"];

export class FireworksEngine {
  readonly world: HarbourWorld;
  readonly audio = new HarbourAudio();
  private chart: Chart | null = null;
  private session = new RhythmSession();
  private phase: Phase = "title";
  private songTime = 0;
  private elapsed = 0;
  private lastFrame = 0;
  private raf = 0;
  private hudTimer = 0;
  private eventId = 0;
  private trackId: TrackId;
  private resolved = new Set<number>();
  private missCursor = 0;
  private best = 0;
  private muted = false;
  private activeLane = -1;
  private activeLaneTimer = 0;
  private reducedMotion: boolean;
  private manualClock: boolean;
  private disposed = false;
  private burstCounter = 0;
  private readonly onHud?: (state: HudState) => void;
  private readonly onEvent?: (event: UiEvent) => void;

  constructor(canvas: HTMLCanvasElement, options: EngineOptions = {}) {
    this.manualClock = options.manualClock ?? false;
    this.reducedMotion = options.reducedMotion ?? false;
    this.onHud = options.onHud;
    this.onEvent = options.onEvent;
    this.trackId = options.initialTrack ?? "chill";
    this.best = readBest(this.trackId);
    this.muted = readMuted();

    this.world = new HarbourWorld(canvas, options.quality ?? "high", {
      onBurst: (kind, lane, radius) => {
        if (lane < 0) return;
        const power = kind === "bauhinia" ? 1.25 : kind === "willow" ? 0.8 : 1;
        this.audio.explosion(power, lane);
        this.world.impulse(this.reducedMotion ? 0.08 : Math.min(0.5, 0.18 + radius * 0.012));
        this.activeLane = lane;
        this.activeLaneTimer = 0.5;
      },
    });
    this.audio.setMuted(this.muted);
    this.session = new RhythmSession();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    this.emitHud(true);
  }

  // ------------------------------------------------------------- lifecycle --

  start(trackId?: TrackId): void {
    if (trackId) this.trackId = trackId;
    const track = getTrack(this.trackId);
    this.chart = buildChart(track);
    this.session = new RhythmSession({ feverDuration: 8 * (60 / track.bpm) });
    this.resolved.clear();
    this.missCursor = 0;
    this.songTime = 0;
    this.best = readBest(this.trackId);
    this.phase = "playing";
    this.world.fireworks.clearRings();
    this.audio.init();
    this.audio.setMuted(this.muted);
    this.audio.startMusic(track.id, track.bpm);
    this.emitHud(true);
  }

  pause(): void {
    if (this.phase !== "playing") return;
    this.phase = "paused";
    this.audio.suspend();
    this.emitHud(true);
  }

  resume(): void {
    if (this.phase !== "paused") return;
    this.phase = "playing";
    this.audio.resume();
    this.lastFrame = 0;
    this.emitHud(true);
  }

  togglePause(): void {
    if (this.phase === "playing") this.pause();
    else if (this.phase === "paused") this.resume();
  }

  quitToTitle(): void {
    this.audio.stopMusic();
    this.phase = "title";
    this.songTime = 0;
    this.world.fireworks.clearRings();
    this.emitHud(true);
  }

  restart(): void {
    this.audio.resume();
    this.start(this.trackId);
  }

  selectTrack(trackId: TrackId): void {
    this.trackId = trackId;
    this.best = readBest(trackId);
    this.emitHud(true);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.audio.setMuted(muted);
    writeMuted(muted);
    this.emitHud(true);
  }

  toggleMute(): void {
    this.setMuted(!this.muted);
  }

  setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.audio.dispose();
    this.world.dispose();
  }

  // ----------------------------------------------------------------- input --

  hit(lane: Lane | number): void {
    if (this.phase !== "playing" || !this.chart) return;
    const laneIndex = Math.max(0, Math.min(2, lane)) as Lane;
    const note = this.bestCandidate(laneIndex);
    if (note) {
      const delta = this.songTime - note.time;
      const judgement = classify(delta);
      if (judgement) {
        this.resolveHit(note);
        return;
      }
    }
    // A press with nothing in the window is still a firework, just no points.
    this.world.launch(laneIndex, { free: true, kind: "chrysanthemum", radius: 7.5 });
    this.audio.launchWhoosh(laneIndex);
    this.activeLane = laneIndex;
    this.activeLaneTimer = 0.35;
    this.onEvent?.({ kind: "flash", color: ["#ffb43c", "#ff4fa8", "#37d7ff"][laneIndex], strength: 0.1, id: ++this.eventId });
  }

  private bestCandidate(lane: Lane): ChartNote | null {
    if (!this.chart) return null;
    let bestNote: ChartNote | null = null;
    let bestDelta = Infinity;
    for (const note of this.chart.notes) {
      if (note.lane !== lane) continue;
      if (this.resolved.has(note.id)) continue;
      const delta = Math.abs(note.time - this.songTime);
      if (delta > WINDOWS.great) continue;
      if (delta < bestDelta) {
        bestDelta = delta;
        bestNote = note;
      }
    }
    return bestNote;
  }

  private resolveHit(note: ChartNote): void {
    const result = this.session.hit(this.songTime - note.time, note.bauhinia);
    if (!result) return;
    this.resolved.add(note.id);
    this.world.fireworks.hitRing(note.id);
    const kind: BurstKind = note.bauhinia
      ? "bauhinia"
      : result.feverNow
        ? "double"
        : BURST_ROTATION[this.burstCounter % BURST_ROTATION.length];
    this.burstCounter += 1;
    this.world.launch(note.lane, {
      kind,
      radius: note.bauhinia ? 16 : result.judgement === "perfect" ? 13.5 : 11,
      travel: 0.36,
    });
    this.audio.launchWhoosh(note.lane);
    this.audio.judge(note.bauhinia ? "bauhinia" : result.judgement);
    this.activeLane = note.lane;
    this.activeLaneTimer = 0.4;

    this.onEvent?.({
      kind: "judgement",
      judgement: result.judgement,
      combo: result.combo,
      points: result.points,
      id: ++this.eventId,
    });
    this.onEvent?.({
      kind: "flash",
      color: note.bauhinia ? "#ff6fc4" : ["#ffb43c", "#ff4fa8", "#37d7ff"][note.lane],
      strength: result.judgement === "perfect" ? 0.22 : 0.14,
      id: ++this.eventId,
    });

    if (note.bauhinia) {
      this.onEvent?.({
        kind: "toast",
        text: "洋紫荊 BONUS",
        sub: `+${result.points.toLocaleString("en-US")}`,
        color: "#ff8ad0",
        id: ++this.eventId,
      });
    } else if (result.judgement === "perfect" && result.combo > 0 && result.combo % 10 === 0) {
      this.onEvent?.({
        kind: "toast",
        text: `${result.combo} COMBO`,
        sub: `×${result.multiplier.toFixed(2)}`,
        color: "#ffd98a",
        id: ++this.eventId,
      });
    }

    if (result.feverTriggered) {
      this.onEvent?.({ kind: "fever", id: ++this.eventId });
      this.onEvent?.({
        kind: "toast",
        text: "FEVER 璀璨連鎖",
        sub: "雙倍得分",
        color: "#ff9ede",
        id: ++this.eventId,
      });
      this.world.impulse(this.reducedMotion ? 0.1 : 0.7);
    } else if (result.feverNow) {
      this.world.fireworks.feverBurst();
    }

    this.emitHud(true);
  }

  // ------------------------------------------------------------------ loop --

  private loop(timestamp: number): void {
    if (this.disposed) return;
    const last = this.lastFrame || timestamp;
    let dt = (timestamp - last) / 1000;
    if (!Number.isFinite(dt) || dt <= 0) dt = 1 / 60;
    dt = Math.min(0.05, dt);
    this.lastFrame = timestamp;

    if (this.phase === "playing") {
      if (!this.manualClock) {
        // the audio clock is authoritative; wall time is only the fallback
        const audioTime = this.audio.songTime;
        this.songTime = audioTime !== null ? Math.max(this.songTime, audioTime) : this.songTime + dt;
      }
      this.step(dt);
    }
    if (this.phase !== "playing") this.world.fireworks.attract(dt);
    this.elapsed += dt;
    this.activeLaneTimer = Math.max(0, this.activeLaneTimer - dt);
    if (this.activeLaneTimer <= 0) this.activeLane = -1;
    this.hudTimer += dt;
    if (this.hudTimer >= 0.09) {
      this.hudTimer = 0;
      this.emitHud();
    }

    const renderNow = this.phase === "title" ? this.elapsed : this.songTime;
    this.world.render(dt, this.elapsed, renderNow, this.session.feverRatio, this.activeLane);
    this.raf = requestAnimationFrame(this.loop);
  }

  private step(dt: number): void {
    if (!this.chart) return;
    this.session.update(dt);

    const notes = this.chart.notes;
    while (this.missCursor < notes.length && notes[this.missCursor].time + WINDOWS.great < this.songTime) {
      const note = notes[this.missCursor];
      if (!this.resolved.has(note.id)) {
        this.resolved.add(note.id);
        this.session.miss();
        this.world.fireworks.missRing(note.id);
        this.onEvent?.({
          kind: "judgement",
          judgement: "miss",
          combo: 0,
          points: 0,
          id: ++this.eventId,
        });
      }
      this.missCursor += 1;
    }

    const horizon = this.songTime + 2.2;
    for (const note of notes) {
      if (note.time < this.songTime - 0.3) continue;
      if (note.time > horizon) break;
      if (this.resolved.has(note.id)) continue;
      this.world.fireworks.ensureRing(note.id, note.lane, note.bauhinia, note.time);
    }

    if (this.songTime >= this.chart.duration) this.finish();
  }

  private finish(): void {
    if (!this.chart) return;
    this.phase = "over";
    this.audio.stopMusic();
    const result = submitScore(this.trackId, this.session.score);
    this.best = result.best;
    this.world.fireworks.finale(2.4);
    this.world.impulse(this.reducedMotion ? 0.1 : 0.6);
    this.onEvent?.({
      kind: "gameover",
      score: this.session.score,
      best: result.best,
      record: result.record,
      maxCombo: this.session.maxCombo,
      accuracy: this.session.accuracy,
      rank: this.session.rank,
      counts: { ...this.session.counts },
      bauhiniaHits: this.session.bauhiniaHits,
      id: ++this.eventId,
    });
    this.emitHud(true);
  }

  // ------------------------------------------------------------------- hud --

  private emitHud(force = false): void {
    if (!this.onHud) return;
    if (!force && this.phase !== "playing") return;
    const chart = this.chart;
    const track = getTrack(this.trackId);
    const spb = chart?.secondsPerBeat ?? 60 / track.bpm;
    let nextNote: ChartNote | null = null;
    if (chart) {
      for (const note of chart.notes) {
        if (note.time < this.songTime - 0.3) continue;
        if (this.resolved.has(note.id)) continue;
        nextNote = note;
        break;
      }
    }
    this.onHud({
      phase: this.phase,
      trackId: this.trackId,
      trackName: `${track.titleCn} · ${track.titleEn}`,
      score: this.session.score,
      combo: this.session.combo,
      maxCombo: this.session.maxCombo,
      multiplier: this.session.multiplier,
      fever: this.session.feverRatio,
      feverActive: this.session.feverActive,
      nextBeatIn: nextNote ? Math.max(0, nextNote.time - this.songTime) : 0,
      nextLane: nextNote ? nextNote.lane : 1,
      nextBauhinia: nextNote ? nextNote.bauhinia : false,
      beatFraction: ((this.songTime / spb) % 1 + 1) % 1,
      bauhiniaBonus: this.session.bauhiniaScore,
      progress: chart ? Math.min(1, this.songTime / chart.duration) : 0,
      accuracy: this.session.accuracy,
      perfect: this.session.counts.perfect,
      great: this.session.counts.great,
      miss: this.session.counts.miss,
      best: this.best,
      muted: this.muted,
      rank: this.session.rank,
      totalNotes: chart ? chart.notes.length : 0,
      hitNotes: this.session.counts.perfect + this.session.counts.great,
      songTime: this.songTime,
    });
  }

  // ------------------------------------------------------------- test hooks --

  /** Advance the simulation by hand (Playwright / deterministic checks). */
  advance(seconds: number): void {
    const chunk = 1 / 60;
    const steps = Math.max(1, Math.round(seconds / chunk));
    for (let i = 0; i < steps; i += 1) {
      if (this.phase !== "playing") break;
      this.songTime += chunk;
      this.elapsed += chunk;
      this.activeLaneTimer = Math.max(0, this.activeLaneTimer - chunk);
      this.step(chunk);
    }
    // Rendering stays with the animation frame loop: advance() only moves time,
    // which keeps long headless runs fast.
    this.emitHud(true);
  }

  /** Step the visuals forward without moving the song clock (headless screenshots). */
  settleVisuals(seconds: number): void {
    const frames = Math.max(1, Math.min(600, Math.round(seconds * 60)));
    for (let i = 0; i < frames; i += 1) {
      this.elapsed += 1 / 60;
      this.activeLaneTimer = Math.max(0, this.activeLaneTimer - 1 / 60);
      this.world.render(1 / 60, this.elapsed, this.songTime, this.session.feverRatio, this.activeLane);
    }
  }

  getState(): {
    phase: Phase;
    trackId: TrackId;
    score: number;
    combo: number;
    maxCombo: number;
    multiplier: number;
    fever: number;
    feverActive: boolean;
    judged: number;
    perfect: number;
    great: number;
    miss: number;
    songTime: number;
    duration: number;
    notes: number;
    nextNote: { id: number; lane: number; time: number; bauhinia: boolean } | null;
    rings: number;
    particles: number;
    diagnostics: WorldDiagnostics;
  } {
    let nextNote: { id: number; lane: number; time: number; bauhinia: boolean } | null = null;
    if (this.chart) {
      for (const note of this.chart.notes) {
        if (note.time < this.songTime - 0.3) continue;
        if (this.resolved.has(note.id)) continue;
        nextNote = { id: note.id, lane: note.lane, time: note.time, bauhinia: note.bauhinia };
        break;
      }
    }
    return {
      phase: this.phase,
      trackId: this.trackId,
      score: this.session.score,
      combo: this.session.combo,
      maxCombo: this.session.maxCombo,
      multiplier: this.session.multiplier,
      fever: this.session.feverRatio,
      feverActive: this.session.feverActive,
      judged: this.session.judged,
      perfect: this.session.counts.perfect,
      great: this.session.counts.great,
      miss: this.session.counts.miss,
      songTime: this.songTime,
      duration: this.chart?.duration ?? 0,
      notes: this.chart?.notes.length ?? 0,
      nextNote,
      rings: this.world.fireworks.diagnostics.rings,
      particles: this.world.fireworks.diagnostics.particles,
      diagnostics: this.world.diagnostics,
    };
  }

  get tracks(): typeof TRACKS {
    return TRACKS;
  }

  get currentBest(): number {
    return this.best;
  }
}
