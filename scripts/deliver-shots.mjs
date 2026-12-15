import { chromium } from "playwright";

const BASE = process.env.BASE || "https://harbour-fireworks-3d.vercel.app/";
const OUT = "/workspace/downloads";
const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-lcd-text"];
const browser = await chromium.launch({ args });

async function shoot(name, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}?test`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__fireworks?.ready), null, { timeout: 90_000 });
  await page.waitForTimeout(1500);
  await page.getByTestId("track-countdown").click();
  await page.getByTestId("start-button").click();
  await page.waitForTimeout(900);

  for (let i = 0; i < 16; i += 1) {
    const s = await page.evaluate(() => window.__fireworks.getState());
    if (!s.nextNote || s.phase !== "playing") break;
    const delta = s.nextNote.time - s.songTime - 0.01;
    if (delta > 0) await page.evaluate((d) => window.__fireworks.advance(d), delta);
    await page.getByTestId(`pad-${s.nextNote.lane}`).click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(80);
  }
  // let the last rockets burst and the shells open before the photo
  await page.evaluate(() => {
    window.__fireworks.advance(0.4);
    window.__fireworks.settle(0.75);
  });
  await page.waitForTimeout(350);

  const path = `${OUT}/${name}.png`;
  await page.screenshot({ path, timeout: 120_000 });
  const state = await page.evaluate(() => {
    const s = window.__fireworks.getState();
    return { phase: s.phase, score: s.score, combo: s.combo, perfect: s.perfect, great: s.great, miss: s.miss, notes: s.notes, fever: s.fever };
  });
  const sample = await page.evaluate(() => window.__fireworks.sampleFrame());
  await ctx.close();
  return { path, state, sample, errors };
}

const desktop = await shoot("harbour-fireworks-3d-live-desktop", { width: 1440, height: 900 });
const mobile = await shoot("harbour-fireworks-3d-live-mobile", { width: 390, height: 844 });
await browser.close();
console.log(JSON.stringify({ desktop, mobile }, null, 2));
