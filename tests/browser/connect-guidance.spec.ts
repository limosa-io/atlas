import { test, expect } from "@playwright/test";

test("Connect guides source and target selection and cancels without edits", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  // Close the unrelated assistant setup panel to use the mobile workspace.
  const dismiss = page.getByRole("button", { name: "Dismiss MCP message" });
  if (await dismiss.isVisible()) await dismiss.click();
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
  expect(guidance!.y).toBeGreaterThanOrEqual(heading!.y + heading!.height - 1);
  await pick(source);
  await expect(guide).toContainText("2. Select the target element");
  await expect(guide).toContainText("Customer portal");
  await expect(source).toHaveClass(/connection-source/);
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
  await page.keyboard.press("Escape");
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
  const dismiss = page.getByRole("button", { name: "Dismiss MCP message" });
  if (await dismiss.isVisible()) await dismiss.click();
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
  await expect(
    source.locator(".quick-connect-arrow .lucide-plus-icon"),
  ).toHaveCount(4);
  for (const side of ["top", "right", "bottom", "left"]) {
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
