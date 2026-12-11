import { test, expect } from "@playwright/test";

test("focused boxes move precisely with arrow keys and support undo and recovery", async ({
  page,
}) => {
  await page.goto("/");
  const node = page.locator(".vue-flow__node").first();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await node.click();
  await node.focus();
  const position = () =>
    node.evaluate((el) => {
      const matrix = new DOMMatrix(getComputedStyle(el).transform);
      return { x: matrix.m41, y: matrix.m42 };
    });
  const start = await position();
  await page.keyboard.press("ArrowRight");
  await expect.poll(position).toEqual({ x: start.x + 1, y: start.y });
  await page.keyboard.press("Shift+ArrowDown");
  await expect.poll(position).toEqual({ x: start.x + 1, y: start.y + 10 });
  await page.keyboard.press("Control+z");
  await expect.poll(position).toEqual({ x: start.x + 1, y: start.y });
  await expect(
    page.getByText("Saved on this device", { exact: true }).first(),
  ).toBeVisible();
  await page.reload();
  await expect.poll(position).toEqual({ x: start.x + 1, y: start.y });
});
