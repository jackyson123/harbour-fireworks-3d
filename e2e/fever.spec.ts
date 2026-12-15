import { expect, test } from "@playwright/test";
import { autoplay, boot, collectErrors, playNotes, startRun, state } from "./helpers";

test.describe("fever and bauhinia", () => {
  test("fills the Fever meter and enters 璀璨連鎖", async ({ page }) => {
    await boot(page);
    await startRun(page, "countdown");

    const result = await page.evaluate(() => {
      const hook = window.__fireworks!;
      let feverSeen = false;
      let hits = 0;
      let bestGauge = 0;
      for (let i = 0; i < 90; i += 1) {
        const s = hook.getState();
        if (s.phase !== "playing" || !s.nextNote) break;
        const delta = s.nextNote.time - s.songTime - 0.02;
        if (delta > 0) hook.advance(delta);
        hook.hit(s.nextNote.lane);
        hits += 1;
        const after = hook.getState();
        bestGauge = Math.max(bestGauge, after.fever);
        if (after.feverActive) {
          feverSeen = true;
          break;
        }
      }
      return { feverSeen, hits, bestGauge };
    });
    expect(result.hits).toBeGreaterThan(10);
    expect(result.feverSeen).toBe(true);

    const during = await state(page);
    expect(during.feverActive).toBe(true);
    expect(during.multiplier).toBeGreaterThanOrEqual(2);

    const width = await page.getByTestId("fever-fill").evaluate((el) => (el as HTMLElement).style.width);
    expect(parseFloat(width)).toBeGreaterThan(40);
  });

  test("hits the bauhinia bonus notes", async ({ page }) => {
    await boot(page);
    await startRun(page, "countdown");

    let bonus = 0;
    for (let i = 0; i < 40 && bonus === 0; i += 1) {
      const current = await state(page);
      if (current.nextNote?.bauhinia) {
        await page.evaluate((d) => window.__fireworks!.advance(d), Math.max(0, current.nextNote.time - current.songTime - 0.01));
        await page.evaluate((lane) => window.__fireworks!.hit(lane), current.nextNote.lane);
        bonus = 1;
      } else {
        await playNotes(page, 1);
      }
    }
    expect(bonus).toBe(1);
    const after = await state(page);
    expect(after.score).toBeGreaterThan(4000);
    await expect(page.getByTestId("bauhinia-bonus")).not.toHaveText("—");
  });

  test("completes a full track and stores a high score", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);
    await startRun(page, "chill");
    await autoplay(page, 400);

    await expect(page.getByTestId("result-screen")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("rank")).toBeVisible();
    const finalScore = await page.getByTestId("final-score").innerText();
    expect(Number(finalScore.replace(/,/g, ""))).toBeGreaterThan(1000);

    const stored = await page.evaluate(() => window.localStorage.getItem("harbour-fireworks-3d.best.v1"));
    expect(stored).toContain("chill");

    const after = await state(page);
    expect(after.phase).toBe("over");
    expect(after.miss).toBeLessThan(after.notes);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
