import { describe, expect, it } from "vitest";
import { buildChart, getTrack, TRACKS, upcomingNotes, nextNote } from "@/lib/game/chart";

describe("buildChart", () => {
  it("is deterministic per track", () => {
    const a = buildChart(getTrack("countdown"));
    const b = buildChart(getTrack("countdown"));
    expect(a.notes.map((n) => [n.lane, n.time, n.bauhinia])).toEqual(b.notes.map((n) => [n.lane, n.time, n.bauhinia]));
  });

  it("produces ordered notes on valid lanes", () => {
    for (const track of TRACKS) {
      const chart = buildChart(track);
      expect(chart.notes.length).toBeGreaterThan(40);
      let previous = -1;
      for (const note of chart.notes) {
        expect(note.lane).toBeGreaterThanOrEqual(0);
        expect(note.lane).toBeLessThanOrEqual(2);
        expect(note.time).toBeGreaterThan(previous);
        previous = note.time;
        expect(note.time).toBeCloseTo((note.beat + chart.countInBeats) * chart.secondsPerBeat, 3);
      }
    }
  });

  it("gives every track a count-in and a sensible run length", () => {
    for (const track of TRACKS) {
      const chart = buildChart(track);
      expect(chart.countInBeats).toBe(4);
      expect(chart.notes[0].time).toBeGreaterThanOrEqual(4 * chart.secondsPerBeat - 0.001);
      expect(chart.duration).toBeGreaterThan(40);
      expect(chart.duration).toBeLessThan(75);
    }
  });

  it("places bauhinia bonus blooms on the centre lane", () => {
    const chart = buildChart(getTrack("countdown"));
    const blooms = chart.notes.filter((n) => n.bauhinia);
    expect(blooms.length).toBeGreaterThanOrEqual(4);
    expect(blooms.every((n) => n.lane === 1)).toBe(true);
    expect(chart.bauhiniaCount).toBe(blooms.length);
  });

  it("gets denser as the BPM rises", () => {
    const chill = buildChart(getTrack("chill"));
    const neon = buildChart(getTrack("neon"));
    expect(neon.notes.length / neon.duration).toBeGreaterThan(chill.notes.length / chill.duration);
  });

  it("exposes upcoming and next notes", () => {
    const chart = buildChart(getTrack("chill"));
    const first = chart.notes[0];
    const window = upcomingNotes(chart, first.time - 2, 3);
    expect(window.length).toBeGreaterThan(0);
    expect(window[0].id).toBe(first.id);
    expect(nextNote(chart, 0, new Set())?.id).toBe(first.id);
    expect(nextNote(chart, first.time + 0.5, new Set())).not.toBeNull();
    expect(nextNote(chart, first.time - 1, new Set())?.id).toBe(first.id);
    expect(nextNote(chart, first.time - 1, new Set([first.id]))?.id).not.toBe(first.id);
  });
});
