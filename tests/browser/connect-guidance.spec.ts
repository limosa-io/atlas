import { test, expect } from "@playwright/test";

test("Connect guides source and target selection and cancels without edits", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  // Close the unrelated assistant setup panel to use the mobile workspace.
  const connect = page.getByRole("button", { name: "Connect", exact: true });
  const guide = page.locator(".connection-guide");
  const source = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Customer portal" });
  const target = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Service desk" });
  const count = await page.locator(".vue-flow__edge").count();
  const pick = async (node: typeof source) =>
    info.project.name === "mobile" ? node.tap() : node.click();
  await connect.click();
  if (info.project.name === "mobile")
    await page
      .getByRole("button", { name: "Fit diagram", exact: true })
      .click();
  await expect(connect).toHaveAttribute("aria-pressed", "true");
  await expect(guide).toContainText("1. Select the source element");
  await page.screenshot({
    path: `test-results/connect-source-${info.project.name}.png`,
  });
  const heading = await page.locator(".canvas-heading").boundingBox();
  const guidance = await guide.boundingBox();
  if (info.project.name === "mobile")
    expect(guidance!.y + guidance!.height).toBeLessThanOrEqual(heading!.y);
  else expect(guidance!.y).toBeGreaterThanOrEqual(heading!.y + heading!.height - 1);
  await pick(source);
  await expect(guide).toContainText("2. Select the target element");
  await expect(guide).toContainText("Customer portal");
  await expect(source).toHaveClass(/connection-source/);
  if (info.project.name === "desktop") {
    await target.hover();
    await expect(target.locator(".connection-target")).toBeVisible();
    await expect(page.locator(".connection-route-preview")).toHaveCount(1);
    await source.hover();
    await expect(page.locator(".connection-route-preview")).toHaveCount(0);
  }
  await page.screenshot({
    path: `test-results/connect-target-${info.project.name}.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await guide.getByRole("button", { name: "Change source" }).click();
  await expect(guide).toContainText("1. Select the source element");
  await expect(page.locator(".connection-source")).toHaveCount(0);
  await pick(source);
  await guide.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(guide).toHaveCount(0);
  await expect(page.locator(".vue-flow__edge")).toHaveCount(count);
  await connect.click();
  await pick(source);
  if (info.project.name === "desktop") {
    await target.hover();
    await expect(page.locator(".connection-route-preview")).toHaveCount(1);
  }
  await page.keyboard.press("Escape");
  await expect(page.locator(".connection-route-preview")).toHaveCount(0);
  await expect(guide).toHaveCount(0);
  await expect(connect).toHaveAttribute("aria-pressed", "false");
  await connect.click();
  await pick(source);
  await expect(guide).toContainText("2. Select the target element");
  if (info.project.name === "mobile")
    await page
      .getByRole("button", { name: "Fit diagram", exact: true })
      .click();
  await pick(target);
  await expect(guide).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Choose relationship" }),
  ).toBeVisible();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(count + 1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(count);
});

test("selected element separates adding from connecting to an existing element", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  if (info.project.name === "mobile")
    await page
      .getByRole("button", { name: "Fit diagram", exact: true })
      .click();
  await page.waitForTimeout(500);
  const source = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Customer portal" });
  if (info.project.name === "mobile") await source.tap();
  else await source.click();
  const action = source.getByRole("button", {
    name: "Connect to existing",
    exact: true,
  });
  await expect(action).toBeVisible();
  for (const [side, arrow] of [
    ["top", "up"],
    ["right", "right"],
    ["bottom", "down"],
    ["left", "left"],
  ]) {
    await expect(
      source.locator(
        `.quick-connect-arrow.${side} .lucide-arrow-${arrow}-icon`,
      ),
    ).toBeVisible();
    const dot = (await source.locator(`.port-source-${side}`).boundingBox())!;
    const add = (await source
      .locator(`.quick-connect-arrow.${side}`)
      .boundingBox())!;
    const gap =
      side === "top"
        ? dot.y - add.y - add.height
        : side === "bottom"
          ? add.y - dot.y - dot.height
          : side === "left"
            ? dot.x - add.x - add.width
            : add.x - dot.x - dot.width;
    expect(gap).toBeGreaterThanOrEqual(17);
  }
  const handle = source.locator(".port-source-right");
  await expect(handle).toHaveAttribute("title", /Drag to connect/);
  const rect = (await handle.boundingBox())!;
  expect(rect.width).toBeGreaterThanOrEqual(
    info.project.name === "mobile" ? 7 : 11,
  );
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.classList.contains("vue-flow__handle"),
      { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
    ),
  ).toBe(true);
  await page.screenshot({
    path: `/tmp/connect-actions-${info.project.name}.png`,
  });
  await action.click();
  await expect(page.locator(".connection-guide")).toContainText(
    "2. Select the target element",
  );
  await expect(source.locator(".quick-connect-arrow")).toHaveCount(0);
  const target = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Service desk" });
  if (info.project.name === "mobile") await target.tap();
  else await target.click();
  await expect(
    page.getByRole("region", { name: "Choose relationship" }),
  ).toBeVisible();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(8);
});

test("quick-add stays reachable across off-center gaps on all four sides", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Requires mouse hover");
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const source = page
    .locator(".archi-node")
    .filter({ hasText: "Customer portal" });
  for (const [side, dx, dy] of [
    ["top", 0, -1],
    ["right", 1, 0],
    ["bottom", 0, 1],
    ["left", -1, 0],
  ] as const) {
    await source.hover();
    const button = source.locator(`.quick-connect-arrow.${side}`);
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    // Pause in the gap outside the narrow center strip, then approach diagonally.
    await page.mouse.move(x - dx * 30 + dy * 13, y - dy * 30 + dx * 13);
    expect(await source.evaluate((node) => node.matches(":hover"))).toBe(false);
    await page.waitForTimeout(400);
    await expect(button).toBeVisible();
    await page.mouse.move(x, y, { steps: 3 });
    expect(await button.evaluate((node) => node.matches(":hover"))).toBe(true);
    await page.mouse.move(1, 1);
    await expect(button).toBeHidden();
  }
});

for (const control of [".port-source-right", ".quick-connect-arrow.right"]) {
  test(`dragging from ${control} highlights only the current target`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "Requires mouse hover");
    await page.goto("/");
    await expect(page.locator(".archi-node")).toHaveCount(9);
    const nodes = page.locator(".vue-flow__node");
    const source = nodes.filter({ hasText: "Customer portal" });
    const target = nodes.filter({ hasText: "Service desk" });
    const cue = page.locator(".connection-target");
    const preview = page.locator(".connection-route-preview");
    // The obstacle detour has at least five segments, the initial path has four.
    const routedPreview = preview.locator(".vue-flow__edge-path");
    const paths = () =>
      page
        .locator(".vue-flow__edge")
        .evaluateAll((edges) =>
          Object.fromEntries(
            edges.map((edge) => [
              edge.getAttribute("data-id"),
              edge.querySelector(".vue-flow__edge-path")?.getAttribute("d"),
            ]),
          ),
        );
    const original = await paths();
    const reduced = control.includes("quick-connect");
    await page.emulateMedia({
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    await source.hover();
    await source.locator(control).hover();
    await page.mouse.down();
    const box = (await target.boundingBox())!;
    const hoverTarget = (steps = 8) =>
      page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
        steps,
      });
    await hoverTarget();
    await expect(target.locator(".connection-target")).toBeVisible();
    await expect(cue).toHaveCount(1);
    await expect(preview).toHaveCount(1);
    await expect(page.locator(".vue-flow__connectionline")).toBeHidden();
    await expect(routedPreview).toHaveAttribute("d", /(?:L[^L]*){5}/);
    await page.screenshot({ path: info.outputPath("hover.png") });
    await page.mouse.move(box.x + box.width / 2, box.y - 42);
    await expect(cue).toHaveCount(0);
    await expect.poll(paths).toEqual(original);
    const movement = await page.evaluateHandle(() => {
      const samples = new Set<string>();
      const line = document.querySelector(
        '[data-id="connection-3-4"] .vue-flow__edge-path',
      )!;
      const observer = new MutationObserver(() =>
        samples.add(line.getAttribute("d")!),
      );
      observer.observe(line, { attributes: true, attributeFilter: ["d"] });
      return { samples, observer };
    });
    // Jump directly to the body so the top port is not a separate target.
    await hoverTarget(1);
    await expect(cue).toBeVisible();
    await expect(routedPreview).toHaveAttribute("d", /(?:L[^L]*){5}/);
    // Allow existing lines to finish their transition before comparing geometry.
    if (!reduced) await page.waitForTimeout(200);
    const frames = await movement.evaluate(({ samples, observer }) => {
      observer.disconnect();
      return samples.size;
    });
    if (reduced) expect(frames).toBe(1);
    else expect(frames).toBeGreaterThan(1);
    const proposed = await paths();
    expect(
      Object.keys(original).some((id) => proposed[id] !== original[id]),
    ).toBe(true);
    await page.mouse.up();
    await expect(cue).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Choose relationship" }),
    ).toBeVisible();
    await expect.poll(paths).toEqual(proposed);
  });
}
