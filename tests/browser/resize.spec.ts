import { test, expect } from "@playwright/test";

test("resize grips preview geometry, preserve connections and undo in one step", async ({
  page,
}, info) => {
  await page.goto("/");
  const node = page.locator(".vue-flow__node-archimate").first();
  if (info.project.name === "mobile") await node.tap();
  const closeProperties = page.getByRole("button", {
    name: "Close properties",
  });
  if (await closeProperties.isVisible()) await closeProperties.click();
  // Closing the mobile inspector can refit the canvas; measure after it settles.
  await page.waitForTimeout(600);
  const figure = node.locator(".node-figure");
  const original = {
    width: Number(await figure.getAttribute("width")),
    height: Number(await figure.getAttribute("height")),
  };
  const grip = node.locator(".box-resize-handle.bottom.right");
  if (info.project.name === "desktop") {
    await node.hover();
    await expect(grip).toBeVisible();
    await expect(node.locator(".archi-node")).not.toHaveClass(/selected/);
    await page.mouse.move(0, 0);
    await expect(grip).toHaveCount(0);
    await node.hover();
  }
  await expect(grip).toBeVisible();
  const rect = (await grip.boundingBox())!;
  expect(rect.width).toBeGreaterThanOrEqual(23);
  const box = (await node.boundingBox())!;
  expect(Math.abs(rect.x + rect.width / 2 - box.x - box.width)).toBeLessThan(2);
  expect(Math.abs(rect.y + rect.height / 2 - box.y - box.height)).toBeLessThan(
    2,
  );
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2, {
    steps: 10,
  });
  await page.mouse.down();
  await page.mouse.move(
    rect.x + rect.width / 2 + 40,
    rect.y + rect.height / 2 + 30,
    { steps: 8 },
  );
  await expect(node.locator(".resize-dimensions")).toBeVisible();
  expect(Number(await figure.getAttribute("width"))).toBeGreaterThan(
    original.width,
  );
  expect(Number(await figure.getAttribute("height"))).toBeGreaterThan(
    original.height,
  );
  await page.screenshot({ path: `/tmp/atlas-resize-${info.project.name}.png` });
  // An eventual size assertion misses a flash while routing is in flight.
  const release = await figure.evaluateHandle((svg) => {
    const size = () => [svg.getAttribute("width"), svg.getAttribute("height")];
    const preview = size();
    const changes: (string | null)[][] = [];
    const observer = new MutationObserver(() => changes.push(size()));
    observer.observe(svg, { attributeFilter: ["width", "height"] });
    return () => {
      observer.disconnect();
      return { preview, sizes: [...changes, size()] };
    };
  });
  await page.mouse.up();
  await expect(node.locator(".resize-dimensions")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeEnabled();
  const { preview, sizes } = await release.evaluate((finish) => finish());
  for (const size of sizes) expect(size).toEqual(preview);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(figure).toHaveAttribute("width", String(original.width));
  await expect(figure).toHaveAttribute("height", String(original.height));
  // The center of each side still belongs to connection handles.
  const source = node.locator(".port-source-right");
  const port = (await source.boundingBox())!;
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.classList.contains("vue-flow__handle"),
      { x: port.x + port.width / 2, y: port.y + port.height / 2 },
    ),
  ).toBe(true);
  await expect(page.getByRole("alert")).toHaveCount(0);
});
