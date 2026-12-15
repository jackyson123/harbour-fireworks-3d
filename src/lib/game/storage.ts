import type { TrackId } from "@/lib/game/chart";

/** Local best score and mute preference, per track. */

const BEST_KEY = "harbour-fireworks-3d.best.v1";
const MUTE_KEY = "harbour-fireworks-3d.mute.v1";

type Store = Pick<Storage, "getItem" | "setItem">;

function safeStore(store?: Store | null): Store | null {
  if (store) return store;
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function readMap(store?: Store | null): Partial<Record<TrackId, number>> {
  const s = safeStore(store);
  if (!s) return {};
  try {
    const raw = s.getItem(BEST_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Partial<Record<TrackId, number>> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
        out[key as TrackId] = Math.floor(value);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function readBest(track: TrackId, store?: Store | null): number {
  return readMap(store)[track] ?? 0;
}

export function readAllBest(store?: Store | null): Partial<Record<TrackId, number>> {
  return readMap(store);
}

/** Returns the stored best and whether this run set a new record. */
export function submitScore(
  track: TrackId,
  score: number,
  store?: Store | null,
): { best: number; record: boolean } {
  const map = readMap(store);
  const current = map[track] ?? 0;
  const value = Math.max(0, Math.floor(score));
  if (value <= current) return { best: current, record: false };
  const s = safeStore(store);
  map[track] = value;
  try {
    s?.setItem(BEST_KEY, JSON.stringify(map));
  } catch {
    /* a blocked storage must never break the game */
  }
  return { best: value, record: true };
}

export function readMuted(store?: Store | null): boolean {
  const s = safeStore(store);
  if (!s) return false;
  try {
    return s.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeMuted(muted: boolean, store?: Store | null): void {
  const s = safeStore(store);
  try {
    s?.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    /* ignore */
  }
}
