import { describe, expect, it } from "vitest";
import { RhythmSession, WINDOWS, classify, comboMultiplier, notePoints } from "@/lib/game/judge";

describe("timing windows", () => {
  it("classifies perfect, great and outside", () => {
    expect(classify(0)).toBe("perfect");
    expect(classify(-0.05)).toBe("perfect");
    expect(classify(WINDOWS.perfect)).toBe("perfect");
    expect(classify(WINDOWS.perfect + 0.001)).toBe("great");
    expect(classify(-WINDOWS.great)).toBe("great");
    expect(classify(WINDOWS.great + 0.001)).toBeNull();
    expect(classify(1.2)).toBeNull();
  });
});

describe("combo multiplier", () => {
  it("steps every ten hits and caps at 4x", () => {
    expect(comboMultiplier(0)).toBe(1);
    expect(comboMultiplier(9)).toBe(1);
    expect(comboMultiplier(10)).toBe(1.25);
    expect(comboMultiplier(40)).toBe(2);
    expect(comboMultiplier(120)).toBe(4);
    expect(comboMultiplier(400)).toBe(4);
  });
});

describe("score maths", () => {
  it("scales base points by combo and fever", () => {
    expect(notePoints("perfect", 0, 1, false)).toBe(300);
    expect(notePoints("great", 0, 1, false)).toBe(150);
    expect(notePoints("perfect", 10, 1, false)).toBe(375);
    expect(notePoints("perfect", 10, 2, false)).toBe(750);
    expect(notePoints("perfect", 0, 1, true)).toBe(4800);
  });
});

describe("RhythmSession", () => {
  it("tracks score, combo and counts", () => {
    const s = new RhythmSession();
    s.hit(0.01, false);
    s.hit(-0.03, false);
    expect(s.combo).toBe(2);
    expect(s.maxCombo).toBe(2);
    expect(s.counts.perfect).toBe(2);
    expect(s.score).toBe(600);
    expect(s.accuracy).toBe(1);
  });

  it("breaks the combo on a miss and drains the gauge", () => {
    const s = new RhythmSession();
    for (let i = 0; i < 4; i += 1) s.hit(0, false);
    const gaugeBefore = s.gauge;
    s.miss();
    expect(s.combo).toBe(0);
    expect(s.counts.miss).toBe(1);
    expect(s.gauge).toBeLessThan(gaugeBefore);
    expect(s.accuracy).toBeLessThan(1);
  });

  it("fills Fever on hits and gives a 2x multiplier", () => {
    const s = new RhythmSession({ feverDuration: 2 });
    let triggered = false;
    for (let i = 0; i < 30 && !triggered; i += 1) {
      const result = s.hit(0, false);
      triggered = Boolean(result?.feverTriggered);
    }
    expect(triggered).toBe(true);
    expect(s.feverActive).toBe(true);
    expect(s.feverMultiplier).toBe(2);
    expect(s.feverRatio).toBe(1);
  });

  it("lets Fever expire and reset the gauge", () => {
    const s = new RhythmSession({ feverDuration: 1 });
    s.startFever();
    s.update(1.2);
    expect(s.feverActive).toBe(false);
    expect(s.gauge).toBe(0);
  });

  it("drains the gauge passively", () => {
    const s = new RhythmSession({ feverDuration: 2, drainPerSecond: 10 });
    s.hit(0, false);
    const before = s.gauge;
    s.update(1);
    expect(s.gauge).toBeCloseTo(Math.max(0, before - 10), 4);
  });

  it("awards extra points and tracks bauhinia bonuses", () => {
    const s = new RhythmSession();
    const result = s.hit(0, true);
    expect(result?.bauhinia).toBe(true);
    expect(s.bauhiniaHits).toBe(1);
    expect(s.bauhiniaScore).toBe(result?.points);
    expect(s.score).toBe(result?.points);
  });

  it("grades a clean run as S and an empty run as D", () => {
    const s = new RhythmSession();
    for (let i = 0; i < 12; i += 1) s.hit(0, false);
    expect(s.rank).toBe("S");
    const poor = new RhythmSession();
    for (let i = 0; i < 12; i += 1) poor.miss();
    expect(poor.rank).toBe("D");
  });

  it("resets cleanly", () => {
    const s = new RhythmSession();
    s.hit(0, true);
    s.reset();
    expect(s.score).toBe(0);
    expect(s.combo).toBe(0);
    expect(s.judged).toBe(0);
    expect(s.bauhiniaHits).toBe(0);
  });
});
