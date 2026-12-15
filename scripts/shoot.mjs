import { chromium } from "playwright";
import fs from "node:fs";

const PORT = process.env.PORT || 3433;
const OUT = process.env.OUT || "/workspace/downloads";
const QUERY = process.env.QUERY ?? "?low";
fs.mkdirSync(OUT, { recursive: true });

const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-lcd-text"];
const browser = await chromium.launch({ args });
const results = [];

async function shoot(name, viewport, steps) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${PORT}/${QUERY}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__fireworks?.ready), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  if (steps) await steps(page);
  const path = `${OUT}/${name}.png`;
  let captured = false;
  for (let attempt = 0; attempt < 4 && !captured; attempt += 1) {
    try {
      await page.screenshot({ path, timeout: 60000, animations: "allow", caret: "initial" });
      captured = true;
    } catch (error) {
      console.log(`retry ${name} ${attempt}: ${String(error).slice(0, 120)}`);
      await page.waitForTimeout(1500);
    }
  }
  if (!captured) throw new Error(`screenshot failed: ${name}`);
  const state = await page.evaluate(() => window.__fireworks?.getState());
  const overflow = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  const pixels = await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (!canvas) return null;
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    return { w: canvas.width, h: canvas.height, gl: Boolean(gl) };
  });
  results.push({ name, viewport, path, errors, overflow, state, pixels });
  await ctx.close();
}

const PLAY = async (page) => {
  await page.getByTestId("start-button").click();
  await page.waitForTimeout(900);
  // deterministic play through a few notes with the test hook
  for (let i = 0; i < 26; i += 1) {
    const next = await page.evaluate(() => window.__fireworks.getState().nextNote);
    if (!next) break;
    await page.evaluate((t) => window.__fireworks.advance(Math.max(0, t)), next.time - (await page.evaluate(() => window.__fireworks.getState().songTime)) - 0.02);
    await page.getByTestId(`pad-${next.lane}`).click();
    await page.waitForTimeout(320);
  }
  await page.waitForTimeout(500);
};

await shoot("hf-title-desktop", { width: 1440, height: 900 });
await shoot("hf-play-desktop", { width: 1440, height: 900 }, PLAY);
await shoot("hf-title-mobile", { width: 390, height: 844 });
await shoot("hf-play-mobile", { width: 390, height: 844 }, PLAY);
await shoot("hf-title-tablet", { width: 980, height: 1400 });
await shoot("hf-play-tablet", { width: 980, height: 1400 }, PLAY);

await browser.close();
console.log(JSON.stringify(results, null, 2));
