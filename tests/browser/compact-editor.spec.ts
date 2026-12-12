import { expect, test } from "@playwright/test";

test("compact editor keeps the diagram clear and restores desktop tools", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile");
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [667, 375],
    [900, 1024],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(button("Export")).toBeHidden();
    await expect(button("Connect")).toBeInViewport();
    const canvas = await page.locator(".canvas-pane > .vue-flow").boundingBox();
    expect(canvas!.height).toBeGreaterThanOrEqual(height - 120);
    await expect(
      page.locator('.archi-node[aria-label="Case management"]'),
    ).toBeInViewport();
    await button("Project menu").tap();
    for (const name of ["Import", "Export", "New local model", "Sign in"]) {
      await expect(button(name)).toBeInViewport({ ratio: 0.99 });
    }
    await page.keyboard.press("Escape");
    await expect(button("Export")).toBeHidden();
  }
  await button("Add element").tap();
  await expect(
    page.getByRole("button", { name: /^Business actor$/i }),
  ).toBeVisible();
  await button("Close navigation").tap();
  await button("Project menu").tap();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(button("Project menu")).toBeHidden();
  await expect(button("Export")).toBeVisible();
  await expect(button("Connect")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(button("Export")).toBeHidden();
  await button("Connect").tap();
  await expect(page.locator(".connection-guide")).toBeVisible();
});
