import { expect, test } from "@playwright/test";
import { boot, collectErrors, overflow } from "./helpers";

test.describe("boot", () => {
  test("renders the 3D harbour title screen without errors", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);

    await expect(page.getByTestId("title-screen")).toBeVisible();
    await expect(page.getByTestId("track-chill")).toBeVisible();
    await expect(page.getByTestId("track-countdown")).toBeVisible();
    await expect(page.getByTestId("track-neon")).toBeVisible();
    await expect(page.getByTestId("start-button")).toBeVisible();

    const canvas = page.locator("canvas.game-canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(200);
    expect(box?.height ?? 0).toBeGreaterThan(200);

    // the framebuffer really contains a lit scene, not a blank canvas
    const sample = await page.evaluate(() => window.__fireworks!.sampleFrame());
    expect(sample.width).toBeGreaterThan(200);
    expect(sample.mean).toBeGreaterThan(4);
    expect(sample.nonBlack).toBeGreaterThan(0.2);
    expect(sample.unique).toBeGreaterThan(40);

    const size = await overflow(page);
    expect(size.scrollWidth).toBeLessThanOrEqual(size.clientWidth + 1);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("keeps the title screen inside the viewport", async ({ page }) => {
    await boot(page);
    const clipped = await page.evaluate(() => {
      const start = document.querySelector('[data-testid="start-button"]');
      if (!start) return null;
      const r = start.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: window.innerWidth, h: window.innerHeight };
    });
    expect(clipped).not.toBeNull();
    expect(clipped!.left).toBeGreaterThanOrEqual(-1);
    expect(clipped!.right).toBeLessThanOrEqual(clipped!.w + 1);
    expect(clipped!.top).toBeGreaterThanOrEqual(-1);
    expect(clipped!.bottom).toBeLessThanOrEqual(clipped!.h + 1);
  });
});
