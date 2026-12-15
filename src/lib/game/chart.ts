import { hashString, mulberry32 } from "@/lib/game/rng";

/**
 * 3-lane rhythm charts for the three harbour tracks.
 *
 * Everything here is pure and deterministic: the same track id always produces
 * the same notes, which is what lets the unit tests and the Playwright hooks
 * reason about hits, misses and scores.
 */

export type Lane = 0 | 1 | 2;
export type TrackId = "chill" | "countdown" | "neon";

export interface ChartNote {
  id: number;
  lane: Lane;
  /** Beat offset from the first beat of the chart (count-in excluded). */
  beat: number;
  /** Seconds from song start. */
  time: number;
  bauhinia: boolean;
}

export interface TrackPreset {
  id: TrackId;
  titleCn: string;
  titleEn: string;
  bpm: number;
  bars: number;
  /** 1 = 輕鬆, 2 = 標準, 3 = 高手 */
  difficulty: 1 | 2 | 3;
  accent: string;
  tagline: string;
  patterns: PatternName[];
}

export interface Chart {
  track: TrackPreset;
  notes: ChartNote[];
  secondsPerBeat: number;
  countInBeats: number;
  totalBeats: number;
  /** Length of the run in seconds, including a short outro tail. */
  duration: number;
  bauhiniaCount: number;
  downbeatTimes: number[];
}

type PatternName = "walk" | "mirror" | "bounce" | "double" | "roll" | "burst" | "breathe" | "sync" | "chase";

/** One bar of four beats; each entry is [beatOffset, lane]. */
const BAR_PATTERNS: Record<PatternName, Array<[number, Lane]>> = {
  walk: [
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 1],
  ],
  mirror: [
    [0, 2],
    [1, 1],
    [2, 0],
    [3, 1],
  ],
  bounce: [
    [0, 0],
    [1, 2],
    [2, 1],
    [3, 2],
  ],
  double: [
    [0, 0],
    [1, 0],
    [2, 1],
    [3, 2],
  ],
  roll: [
    [0, 0],
    [0.5, 1],
    [1, 2],
    [1.5, 1],
    [2, 0],
    [2.5, 2],
  ],
  burst: [
    [0, 1],
    [1, 0],
    [1.5, 1],
    [2, 2],
    [2.5, 1],
    [3, 1],
  ],
  breathe: [
    [0, 1],
    [2, 0],
    [3, 2],
  ],
  sync: [
    [0, 1],
    [1, 0],
    [2, 2],
    [3, 1],
    [3.5, 2],
  ],
  chase: [
    [0, 0],
    [0.5, 0],
    [1, 1],
    [1.5, 2],
    [2, 2],
    [3, 1],
  ],
};

export const TRACKS: TrackPreset[] = [
  {
    id: "chill",
    titleCn: "維港夜韻",
    titleEn: "Chill Harbour",
    bpm: 95,
    bars: 24,
    difficulty: 1,
    accent: "#ffc15e",
    tagline: "慢拍夜色，一朵一朵放",
    patterns: ["walk", "breathe", "mirror", "bounce", "double", "walk"],
  },
  {
    id: "countdown",
    titleCn: "倒數煙花",
    titleEn: "Countdown",
    bpm: 120,
    bars: 26,
    difficulty: 2,
    accent: "#ff5fb4",
    tagline: "標準倒數節奏，左右開弓",
    patterns: ["walk", "mirror", "roll", "bounce", "double", "burst", "sync"],
  },
  {
    id: "neon",
    titleCn: "霓虹狂熱",
    titleEn: "Neon Fever",
    bpm: 138,
    bars: 28,
    difficulty: 3,
    accent: "#4fe3ff",
    tagline: "最快 138 BPM，密集連發",
    patterns: ["roll", "burst", "sync", "double", "chase", "mirror", "walk"],
  },
];

export const BEAUTY_BONUS = 6000;
const COUNT_IN_BEATS = 4;
const BAUHINIA_EVERY_BARS = 4;

export function getTrack(id: TrackId): TrackPreset {
  const found = TRACKS.find((t) => t.id === id);
  if (!found) throw new Error(`Unknown track: ${id}`);
  return found;
}

export function buildChart(track: TrackPreset): Chart {
  const rng = mulberry32(hashString(`harbour-fireworks:${track.id}:v1`));
  const secondsPerBeat = 60 / track.bpm;
  const notes: ChartNote[] = [];
  let lastPattern: PatternName | null = null;

  for (let bar = 0; bar < track.bars; bar += 1) {
    const bauhiniaBar = bar > 0 && bar % BAUHINIA_EVERY_BARS === 2;
    let pattern = track.patterns[Math.floor(rng() * track.patterns.length)];
    if (pattern === lastPattern && track.patterns.length > 1) {
      pattern = track.patterns[(track.patterns.indexOf(pattern) + 1) % track.patterns.length];
    }
    lastPattern = pattern;

    for (const [offset, lane] of BAR_PATTERNS[pattern]) {
      // Beat 2 of a bauhinia bar is reserved for the bonus bloom.
      if (bauhiniaBar && offset === 2) continue;
      notes.push({
        id: 0,
        lane,
        beat: bar * 4 + offset,
        time: 0,
        bauhinia: false,
      });
    }

    if (bauhiniaBar) {
      notes.push({ id: 0, lane: 1, beat: bar * 4 + 2, time: 0, bauhinia: true });
    }
  }

  notes.sort((a, b) => a.beat - b.beat || a.lane - b.lane);

  const offset = COUNT_IN_BEATS;
  let previousBeat = -1;
  for (let i = 0; i < notes.length; i += 1) {
    const note = notes[i];
    // Two notes may share a beat on different lanes; keep ids stable and ordered.
    const beat = note.beat === previousBeat ? note.beat : note.beat;
    previousBeat = beat;
    note.id = i;
    note.beat = beat;
    note.time = round4((beat + offset) * secondsPerBeat);
  }

  const totalBeats = track.bars * 4 + offset;
  const duration = round4((totalBeats + 2) * secondsPerBeat);
  const downbeatTimes: number[] = [];
  for (let beat = 0; beat <= totalBeats; beat += 1) {
    downbeatTimes.push(round4((beat + offset) * secondsPerBeat));
  }

  return {
    track,
    notes,
    secondsPerBeat,
    countInBeats: COUNT_IN_BEATS,
    totalBeats,
    duration,
    bauhiniaCount: notes.filter((n) => n.bauhinia).length,
    downbeatTimes,
  };
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/** Notes that have not been judged yet and whose window is still ahead of `time`. */
export function upcomingNotes(chart: Chart, time: number, horizon: number): ChartNote[] {
  const out: ChartNote[] = [];
  for (const note of chart.notes) {
    if (note.time < time - 0.3) continue;
    if (note.time > time + horizon) break;
    out.push(note);
  }
  return out;
}

export function nextNote(chart: Chart, time: number, resolved: Set<number>): ChartNote | null {
  for (const note of chart.notes) {
    if (note.time < time - 0.32) continue;
    if (resolved.has(note.id)) continue;
    return note;
  }
  return null;
}
