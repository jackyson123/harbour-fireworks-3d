import { expect, type Page } from "@playwright/test";

export interface FireworksState {
  phase: string;
  trackId: string;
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
  diagnostics: {
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    post: boolean;
    dpr: number;
    width: number;
    height: number;
  };
}

declare global {
  interface Window {
    __fireworks?: {
      ready: boolean;
      getState: () => FireworksState;
      start: (track?: string) => void;
      hit: (lane: number) => void;
      advance: (seconds: number) => void;
      pause: () => void;
      resume: () => void;
      restart: () => void;
      quit: () => void;
      setMuted: (value: boolean) => void;
      toggleMute: () => void;
      diagnostics: () => FireworksState["diagnostics"];
      getHud: () => unknown;
      sampleFrame: () => { mean: number; nonBlack: number; unique: number; width: number; height: number };
    };
  }
}

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${String(err)}`));
  return errors;
}

export async function boot(page: Page): Promise<void> {
  await page.goto("/?test&low", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__fireworks?.ready), null, { timeout: 90_000 });
  await page.waitForTimeout(1200);
}

export async function state(page: Page): Promise<FireworksState> {
  return page.evaluate(() => window.__fireworks!.getState());
}

export async function startRun(page: Page, track = "countdown"): Promise<void> {
  await page.getByTestId(`track-${track}`).click();
  await page.getByTestId("start-button").click();
  await expect(page.getByTestId("hud")).toBeVisible();
  await expect(page.getByTestId("launch-pads")).toBeVisible();
}

/** Play `count` upcoming notes through the real DOM pads. */
export async function playNotes(page: Page, count: number): Promise<number> {
  let played = 0;
  for (let i = 0; i < count; i += 1) {
    const current = await state(page);
    if (!current.nextNote || current.phase !== "playing") break;
    const delta = current.nextNote.time - current.songTime - 0.015;
    if (delta > 0) await page.evaluate((d) => window.__fireworks!.advance(d), delta);
    await page.getByTestId(`pad-${current.nextNote.lane}`).click();
    played += 1;
    await page.waitForTimeout(60);
  }
  return played;
}

/** Fast auto-play used by the long stability and full-run specs. */
export async function autoplay(page: Page, maxNotes = 400): Promise<void> {
  await page.evaluate((limit) => {
    const hook = window.__fireworks!;
    for (let i = 0; i < limit; i += 1) {
      const s = hook.getState();
      if (s.phase !== "playing" || !s.nextNote) break;
      const delta = s.nextNote.time - s.songTime - 0.02;
      if (delta > 0) hook.advance(delta);
      hook.hit(s.nextNote.lane);
    }
    hook.advance(0.2);
  }, maxNotes);
}

export async function overflow(page: Page): Promise<{ scrollWidth: number; clientWidth: number }> {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
}
