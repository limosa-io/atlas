import { test, expect } from "@playwright/test";
for (const [side, wording] of [
  ["top", "above"],
  ["right", "to the right"],
  ["bottom", "below"],
  ["left", "to the left"],
]) {
  test(`directional creation ${side}`, async ({ page }, info) => {
    await page.goto("/");
    await expect(page.locator(".archi-node")).toHaveCount(9);
    const dismiss = page.getByRole("button", { name: "Dismiss MCP message" });
    if (await dismiss.isVisible()) await dismiss.click();
    if (info.project.name === "mobile")
      await page
        .getByRole("button", { name: "Fit diagram", exact: true })
        .click();
    await page.waitForTimeout(600); // Allow the initial fit animation to settle before hover.
    const source = page
      .locator(".vue-flow__node")
      .filter({ hasText: "Customer portal" });
    if (info.project.name === "mobile") await source.tap();
    else await source.hover();
    const arrow = source.getByRole("button", {
      name: `Add connected element ${wording}`,
      exact: true,
    });
    await expect(arrow).toBeVisible();
    if (side === "right")
      await page.screenshot({
        path: `/tmp/directional-${info.project.name}.png`,
      });
    if (info.project.name === "desktop") {
      const bounds = (await arrow.boundingBox())!;
      await page.mouse.move(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2,
        { steps: 12 },
      );
      await expect(arrow).toBeVisible();
    }
    await arrow.click();
    await expect(
      page.getByRole("heading", { name: "Create and connect", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.locator(".archi-node")).toHaveCount(9);
    await expect(arrow).toBeVisible();
    if (side === "top" && info.project.name === "desktop") {
      await arrow.focus();
      await page.keyboard.press("Enter");
    } else await arrow.click();
    await page.evaluate(() => {
      const samples: number[] = [];
      (window as any).__creationPanSamples = [];
      (window as any).__creationZoomSamples = samples;
      const sample = () => {
        const pane = document.querySelector(".vue-flow__transformationpane")!;
        const transform = new DOMMatrixReadOnly(
          getComputedStyle(pane).transform,
        );
        samples.push(transform.a);
        (window as any).__creationPanSamples.push(
          `${transform.e},${transform.f}`,
        );
        if (samples.length < 120)
          (window as any).__creationZoomFrame = requestAnimationFrame(sample);
      };
      sample();
    });
    const zoomBefore = await page
      .locator(".vue-flow__transformationpane")
      .evaluate(
        (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a,
      );
    await page
      .getByRole("button", { name: "Create connection", exact: true })
      .click();
    await expect(page.locator(".archi-node")).toHaveCount(10);
    const target = page
      .locator(".vue-flow__node")
      .filter({ hasText: "New application service" });
    await expect(target).toBeVisible();
    await expect
      .poll(() =>
        page
          .locator(".vue-flow__transformationpane")
          .evaluate(
            (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a,
          ),
      )
      .toBe(zoomBefore);
    await page.waitForTimeout(450); // Include the complete eased pan in the zoom check.
    const zoomSamples = await page.evaluate(() => {
      cancelAnimationFrame((window as any).__creationZoomFrame);
      return (window as any).__creationZoomSamples as number[];
    });
    for (const zoom of zoomSamples) expect(zoom).toBeCloseTo(zoomBefore, 5);
    expect(
      await page.evaluate(
        () => new Set((window as any).__creationPanSamples).size,
      ),
    ).toBeGreaterThan(2);
    const a = (await source.boundingBox())!,
      b = (await target.boundingBox())!;
    if (side === "top") expect(b.y + b.height).toBeLessThan(a.y);
    if (side === "bottom") expect(b.y).toBeGreaterThan(a.y + a.height);
    if (side === "left") expect(b.x + b.width).toBeLessThan(a.x);
    if (side === "right") expect(b.x).toBeGreaterThan(a.x + a.width);
    await expect(
      target.getByRole("button", {
        name: "Add connected element above",
        exact: true,
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.locator(".archi-node")).toHaveCount(9);
  });
}
