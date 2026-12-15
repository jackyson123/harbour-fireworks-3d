import { expect, test } from "@playwright/test";
import { autoplay, boot, collectErrors, overflow, startRun, state } from "./helpers";

test.describe("stability", () => {
  test("survives three full runs without leaking GPU resources", async ({ page }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    await boot(page);
    await startRun(page, "neon");

    let first: Awaited<ReturnType<typeof state>> | null = null;
    for (let run = 0; run < 3; run += 1) {
      await autoplay(page, 400);
      await expect(page.getByTestId("result-screen")).toBeVisible({ timeout: 40_000 });
      if (run === 0) first = await state(page);
      if (run < 2) {
        await page.getByTestId("result-restart").click();
        await expect(page.getByTestId("hud")).toBeVisible();
      }
    }

    const last = await state(page);
    expect(last.phase).toBe("over");
    // geometry / texture counts must not creep between runs (object pooling works)
    expect(last.diagnostics.geometries).toBeLessThanOrEqual(first!.diagnostics.geometries + 4);
    expect(last.diagnostics.textures).toBeLessThanOrEqual(first!.diagnostics.textures + 2);
    expect(last.particles).toBeLessThan(2500);
    expect(errors, errors.join("\n")).toEqual([]);

    const size = await overflow(page);
    expect(size.scrollWidth).toBeLessThanOrEqual(size.clientWidth + 1);
  });

  test("keeps rendering while idle on the title screen", async ({ page }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await boot(page);
    const before = await page.evaluate(() => window.__fireworks!.sampleFrame());
    await page.waitForTimeout(12_000);
    const after = await page.evaluate(() => window.__fireworks!.sampleFrame());
    expect(after.nonBlack).toBeGreaterThan(0.2);
    expect(after.unique).toBeGreaterThan(40);
    expect(Math.abs(after.mean - before.mean)).toBeLessThan(30);
    const diag = await state(page);
    expect(diag.particles).toBeLessThan(2500);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
