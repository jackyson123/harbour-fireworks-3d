import { chromium } from "playwright";

const BASE = process.env.BASE || "https://harbour-fireworks-3d.vercel.app/";
const OUT = "/workspace/downloads";
const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-lcd-text"];
const browser = await chromium.launch({ args });
const report = [];

for (const [name, viewport] of [
  ["desktop", { width: 1440, height: 900 }],
  ["tablet", { width: 980, height: 1400 }],
  ["mobile", { width: 390, height: 844 }],
]) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e)}`));

  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__fireworks?.ready), null, { timeout: 90_000 });
  await page.waitForTimeout(2500);

  const titleShot = `${OUT}/harbour-fireworks-3d-live-${name}-title.png`;
  await page.screenshot({ path: titleShot, timeout: 120_000 });
  const bootSample = await page.evaluate(() => window.__fireworks.sampleFrame());

  await page.getByTestId("track-countdown").click();
  await page.getByTestId("start-button").click();
  await page.waitForTimeout(1200);

  for (let i = 0; i < 12; i += 1) {
    const s = await page.evaluate(() => window.__fireworks.getState());
    if (!s.nextNote || s.phase !== "playing") break;
    const delta = s.nextNote.time - s.songTime - 0.02;
    if (delta > 0) await page.evaluate((d) => window.__fireworks.advance(d), delta);
    await page.getByTestId(`pad-${s.nextNote.lane}`).click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(90);
  }
  await page.evaluate(() => {
    window.__fireworks.advance(0.05);
    window.__fireworks.settle(0.85);
  });
  await page.waitForTimeout(400);

  const playShot = `${OUT}/harbour-fireworks-3d-live-${name}.png`;
  await page.screenshot({ path: playShot, timeout: 120_000 });
  const sample = await page.evaluate(() => window.__fireworks.sampleFrame());
  const state = await page.evaluate(() => {
    const s = window.__fireworks.getState();
    return { phase: s.phase, score: s.score, combo: s.combo, perfect: s.perfect, great: s.great, miss: s.miss, notes: s.notes };
  });
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }));

  report.push({ name, viewport, titleShot, playShot, bootSample, sample, state, overflow, errors });
  await ctx.close();
}

await browser.close();
console.log(JSON.stringify(report, null, 2));
