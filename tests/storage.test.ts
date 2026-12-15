import { describe, expect, it } from "vitest";
import { readAllBest, readBest, readMuted, submitScore, writeMuted } from "@/lib/game/storage";

function fakeStore(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe("high scores", () => {
  it("starts empty", () => {
    const store = fakeStore();
    expect(readBest("chill", store)).toBe(0);
    expect(readAllBest(store)).toEqual({});
  });

  it("stores a new best per track", () => {
    const store = fakeStore();
    expect(submitScore("chill", 1200, store)).toEqual({ best: 1200, record: true });
    expect(submitScore("neon", 900, store)).toEqual({ best: 900, record: true });
    expect(readBest("chill", store)).toBe(1200);
    expect(readBest("neon", store)).toBe(900);
    expect(readAllBest(store)).toEqual({ chill: 1200, neon: 900 });
  });

  it("never overwrites a higher score", () => {
    const store = fakeStore();
    submitScore("chill", 5000, store);
    expect(submitScore("chill", 4200, store)).toEqual({ best: 5000, record: false });
  });

  it("survives corrupted JSON", () => {
    const store = fakeStore({ "harbour-fireworks-3d.best.v1": "not-json" });
    expect(readBest("chill", store)).toBe(0);
    expect(submitScore("chill", 300, store)).toEqual({ best: 300, record: true });
  });

  it("ignores negative and non-numeric values", () => {
    const store = fakeStore({ "harbour-fireworks-3d.best.v1": JSON.stringify({ chill: -20, neon: "100" }) });
    expect(readBest("chill", store)).toBe(0);
    expect(readBest("neon", store)).toBe(0);
  });

  it("round-trips the mute setting", () => {
    const store = fakeStore();
    expect(readMuted(store)).toBe(false);
    writeMuted(true, store);
    expect(readMuted(store)).toBe(true);
    writeMuted(false, store);
    expect(readMuted(store)).toBe(false);
  });
});
