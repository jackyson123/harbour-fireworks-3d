/**
 * Rhythm judging, combo, scoring and the Fever gauge.
 *
 * Pure logic, no DOM, no Three.js: every function here is unit tested, and the
 * engine only feeds it hit deltas and time.
 */

export const WINDOWS = {
  /** ±75 ms lands Perfect. */
  perfect: 0.075,
  /** ±160 ms lands Great; outside this a press is only a free firework. */
  great: 0.16,
} as const;

export type Judgement = "perfect" | "great" | "miss";

export interface JudgeCounts {
  perfect: number;
  great: number;
  miss: number;
}

export interface SessionOptions {
  /** Fever length in seconds (8 beats of the track). */
  feverDuration?: number;
  /** Passive gauge drain per second while not in Fever. */
  drainPerSecond?: number;
}

export interface HitResult {
  judgement: "perfect" | "great";
  points: number;
  combo: number;
  multiplier: number;
  gauge: number;
  feverNow: boolean;
  feverTriggered: boolean;
  bauhinia: boolean;
}

const BASE: Record<"perfect" | "great", number> = { perfect: 300, great: 150 };
const GAUGE_GAIN: Record<"perfect" | "great", number> = { perfect: 7.5, great: 5 };
const BAUHINIA_BONUS = 4500;
const GAUGE_MAX = 100;

export function classify(delta: number): "perfect" | "great" | null {
  const d = Math.abs(delta);
  if (d <= WINDOWS.perfect) return "perfect";
  if (d <= WINDOWS.great) return "great";
  return null;
}

export function comboMultiplier(combo: number): number {
  return 1 + Math.min(12, Math.floor(combo / 10)) * 0.25;
}

export function notePoints(
  judgement: "perfect" | "great",
  combo: number,
  feverMultiplier: number,
  bauhinia: boolean,
): number {
  const base = BASE[judgement] + (bauhinia ? BAUHINIA_BONUS : 0);
  return Math.round(base * comboMultiplier(combo) * feverMultiplier);
}

export class RhythmSession {
  score = 0;
  combo = 0;
  maxCombo = 0;
  counts: JudgeCounts = { perfect: 0, great: 0, miss: 0 };
  bauhiniaScore = 0;
  bauhiniaHits = 0;
  gauge = 0;
  feverActive = false;
  feverRemaining = 0;
  feverCount = 0;
  judged = 0;

  private readonly feverDuration: number;
  private readonly drainPerSecond: number;

  constructor(options: SessionOptions = {}) {
    this.feverDuration = Math.max(0.5, options.feverDuration ?? 3.5);
    this.drainPerSecond = Math.max(0, options.drainPerSecond ?? 2);
  }

  get feverMultiplier(): number {
    return this.feverActive ? 2 : 1;
  }

  get multiplier(): number {
    return comboMultiplier(this.combo) * this.feverMultiplier;
  }

  get accuracy(): number {
    if (this.judged === 0) return 1;
    return (this.counts.perfect + this.counts.great * 0.6) / this.judged;
  }

  get rank(): "S" | "A" | "B" | "C" | "D" {
    const acc = this.accuracy;
    if (this.judged >= 10 && acc >= 0.96) return "S";
    if (acc >= 0.9) return "A";
    if (acc >= 0.8) return "B";
    if (acc >= 0.65) return "C";
    return "D";
  }

  get feverRatio(): number {
    return Math.min(1, Math.max(0, this.gauge / GAUGE_MAX));
  }

  /** A press inside the hit window. */
  hit(delta: number, bauhinia: boolean): HitResult | null {
    const judgement = classify(delta);
    if (!judgement) return null;

    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.counts[judgement] += 1;
    this.judged += 1;

    const wasFever = this.feverActive;
    const points = notePoints(judgement, this.combo, this.feverMultiplier, bauhinia);
    this.score += points;
    if (bauhinia) {
      this.bauhiniaScore += points;
      this.bauhiniaHits += 1;
    }

    if (!this.feverActive) {
      this.gauge = Math.min(GAUGE_MAX, this.gauge + GAUGE_GAIN[judgement] + (bauhinia ? 18 : 0));
    }

    let feverTriggered = false;
    if (!this.feverActive && this.gauge >= GAUGE_MAX) {
      this.startFever();
      feverTriggered = true;
    }

    return {
      judgement,
      points,
      combo: this.combo,
      multiplier: comboMultiplier(this.combo) * (wasFever ? 2 : 1),
      gauge: this.gauge,
      feverNow: this.feverActive,
      feverTriggered,
      bauhinia,
    };
  }

  /** A note that slipped past its window, or a Fever-chain break. */
  miss(): void {
    this.combo = 0;
    this.counts.miss += 1;
    this.judged += 1;
    if (!this.feverActive) {
      this.gauge = Math.max(0, this.gauge - 14);
    } else {
      this.feverRemaining = Math.max(0, this.feverRemaining - 0.35);
    }
  }

  /** Advance Fever timers and passive drain. */
  update(dt: number): void {
    if (dt <= 0) return;
    if (this.feverActive) {
      this.feverRemaining -= dt;
      this.gauge = GAUGE_MAX * Math.max(0, this.feverRemaining / this.feverDuration);
      if (this.feverRemaining <= 0) {
        this.feverActive = false;
        this.feverRemaining = 0;
        this.gauge = 0;
      }
      return;
    }
    if (this.drainPerSecond > 0) {
      this.gauge = Math.max(0, this.gauge - this.drainPerSecond * dt);
    }
  }

  startFever(): void {
    this.feverActive = true;
    this.feverRemaining = this.feverDuration;
    this.gauge = GAUGE_MAX;
    this.feverCount += 1;
  }

  reset(): void {
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.counts = { perfect: 0, great: 0, miss: 0 };
    this.bauhiniaScore = 0;
    this.bauhiniaHits = 0;
    this.gauge = 0;
    this.feverActive = false;
    this.feverRemaining = 0;
    this.feverCount = 0;
    this.judged = 0;
  }
}
