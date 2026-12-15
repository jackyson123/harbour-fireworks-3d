import { expect, test } from "@playwright/test";
import { boot, collectErrors, overflow, playNotes, startRun, state } from "./helpers";

test.describe("gameplay", () => {
  test("starts a run, scores on-beat pads and shows judgement", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);
    await startRun(page, "countdown");

    const played = await playNotes(page, 8);
    expect(played).toBeGreaterThan(4);

    const after = await state(page);
    expect(after.phase).toBe("playing");
    expect(after.score).toBeGreaterThan(0);
    expect(after.perfect + after.great).toBeGreaterThanOrEqual(5);
    expect(after.combo).toBeGreaterThan(0);
    expect(after.rings).toBeGreaterThan(0);

    await expect(page.getByTestId("score")).not.toHaveText("0");
    await expect(page.getByTestId("combo")).toContainText(`${after.combo}`);

    const size = await overflow(page);
    expect(size.scrollWidth).toBeLessThanOrEqual(size.clientWidth + 1);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("counts a miss when a note slips past", async ({ page }) => {
    await boot(page);
    await startRun(page, "countdown");
    const before = await state(page);
    await page.evaluate((t) => window.__fireworks!.advance(t), Math.max(1, before.nextNote ? before.nextNote.time - before.songTime + 0.6 : 3));
    const after = await state(page);
    expect(after.miss).toBeGreaterThan(0);
    expect(after.combo).toBe(0);
  });

  test("pauses and resumes from the HUD", async ({ page }) => {
    await boot(page);
    await startRun(page, "countdown");
    await page.getByTestId("pause-button").click();
    await expect(page.getByTestId("pause-overlay")).toBeVisible();
    expect((await state(page)).phase).toBe("paused");
    await page.getByTestId("resume-button").click();
    await expect(page.getByTestId("hud")).toBeVisible();
    expect((await state(page)).phase).toBe("playing");
  });

  test("keyboard launches fireworks from every lane", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);
    await startRun(page, "countdown");
    for (const key of ["a", "s", "d", "1", "2", "3", "ArrowLeft", "ArrowDown", "ArrowRight"]) {
      await page.keyboard.press(key);
      await page.waitForTimeout(40);
    }
    await page.waitForTimeout(500);
    const after = await state(page);
    expect(after.phase).toBe("playing");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("every pad is tappable and inside the viewport", async ({ page }) => {
    await boot(page);
    await startRun(page, "countdown");
    for (const lane of [0, 1, 2]) {
      const pad = page.getByTestId(`pad-${lane}`);
      await expect(pad).toBeVisible();
      const box = await pad.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(48);
      expect(box!.height).toBeGreaterThan(48);
      expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
    }
  });
});
