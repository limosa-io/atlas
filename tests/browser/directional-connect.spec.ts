import { test, expect } from "@playwright/test";
import { savedModel } from "./recovery";
for (const [side, wording] of [
  ["top", "above"],
  ["right", "to the right"],
  ["bottom", "below"],
  ["left", "to the left"],
]) {
  test(`directional creation ${side}`, async ({ page }, info) => {
    await page.goto("/");
    await expect(page.locator(".archi-node")).toHaveCount(9);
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
    if (info.project.name === "mobile") await arrow.tap();
    else await arrow.click();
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

test("dragging a directional button connects without opening creation", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const mobile = info.project.name === "mobile";
  await page.waitForTimeout(600);
  const source = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Case management" });
  const target = page.locator('.archi-node[aria-label="Customer"]');
  if (mobile) await source.tap();
  else await source.hover();
  const button = source.locator(".quick-connect-arrow.top");
  await expect(button).toBeVisible();
  const destination = mobile ? target : target.locator(".port-target-bottom");
  const a = (await button.boundingBox())!,
    b = (await destination.boundingBox())!;
  const from = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const edges = page.locator(".vue-flow__edge");
  const count = await edges.count();
  if (mobile) {
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [from],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: from.x - 18, y: from.y }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [to],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
  }
  await expect(page.locator(".relationship-picker")).toBeVisible();
  await expect(page.locator(".connect-dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Keep Association" }).click();
  await expect(edges).toHaveCount(count + 1);
  await expect
    .poll(
      async () =>
        (await savedModel(page))?.views[0].connections.at(-1)?.routing,
    )
    .toMatchObject({
      source: { mode: "side", side: "top" },
      target: mobile ? { mode: "auto" } : { mode: "side", side: "bottom" },
    });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(edges).toHaveCount(count);
});

test("phone controls fit and a cancelled drag leaves the diagram unchanged", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.waitForTimeout(500);
  const source = page.locator('.archi-node[aria-label="Customer portal"]');
  await source.tap();
  const buttons = source.locator(".quick-connect-arrow");
  for (const button of await buttons.all())
    await expect(button).toBeInViewport({ ratio: 0.99 });
  const rect = (await source
    .locator(".quick-connect-arrow.left")
    .boundingBox())!;
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: rect.x + 22, y: rect.y + 22 }],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: rect.x + 75, y: rect.y + 22 }],
  });
  await expect(source).toHaveClass(/connecting/);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchCancel",
    touchPoints: [],
  });
  await expect(source).not.toHaveClass(/connecting/);
  await expect(
    page.locator(".relationship-picker, .connect-dialog"),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeDisabled();
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height });
    for (const control of await page
      .locator(
        "#compact-bar button, .canvas-heading > button, .canvas-heading > details > summary",
      )
      .all()) {
      await expect(control).toBeInViewport({ ratio: 0.99 });
    }
  }
});
