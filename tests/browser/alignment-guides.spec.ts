import { sampleModel } from "../../packages/core/src/sample";
import { loadModel } from "./recovery";
import { expect, test } from "@playwright/test";

test("grid drags show horizontal and vertical alignment and clear on drop", async ({
  page,
}) => {
  await page.goto("/");
  const node = page.locator('.vue-flow__node[data-id="node-0"]');
  await expect(node).toBeVisible();
  await node.hover();
  const box = (await node.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const lines = page.locator(".alignment-guides line");
  await page.mouse.move(x, y);
  await page.mouse.down();
  const offset = box.width * 0.3;
  // Vue Flow anchors the drag at the first movement past its threshold.
  await page.mouse.move(x + offset / 3, y);
  await page.mouse.move(x + offset, y, { steps: 6 });
  await expect(lines).toHaveCount(1);
  const horizontal = (await lines.boundingBox())!;
  expect(Math.abs(horizontal.y + horizontal.height / 2 - box.y)).toBeLessThan(
    1,
  );
  expect(horizontal.width).toBeGreaterThan(box.width);
  await page.mouse.move(x + offset, y + offset);
  await expect(lines).toHaveCount(0);
  await page.mouse.move(x + offset / 3, y + offset);
  await expect(lines).toHaveCount(1);
  const vertical = (await lines.boundingBox())!;
  expect(Math.abs(vertical.x + vertical.width / 2 - box.x)).toBeLessThan(1);
  expect(vertical.height).toBeGreaterThan(box.height);
  await page.mouse.up();
  await expect(lines).toHaveCount(0);
});

test("both guides meet where a column and row intersect", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = sampleModel();
  Object.assign(model.views[0].nodes[0], { x: 140, y: 140 });
  await loadModel(page, model);
  const node = (index: number) =>
    page.locator(`.vue-flow__node[data-id="node-${index}"]`);
  await node(0).hover();
  const box = (await node(0).boundingBox())!;
  const row = (await node(1).boundingBox())!;
  const column = (await node(3).boundingBox())!;
  const dx = box.width * 0.6;
  const dy = box.height / 2;
  await page.mouse.move(box.x + box.width / 2, box.y + dy);
  await page.mouse.down();
  await page.mouse.move(box.x + dx, box.y + dy);
  await page.mouse.move(column.x + dx, row.y + dy, { steps: 10 });
  const lines = page.locator(".alignment-guides line");
  await expect(lines).toHaveCount(2);
  const vertical = (await page
    .locator('.alignment-guides [data-axis="x"]')
    .boundingBox())!;
  const horizontal = (await page
    .locator('.alignment-guides [data-axis="y"]')
    .boundingBox())!;
  expect(Math.abs(vertical.x + vertical.width / 2 - column.x)).toBeLessThan(1);
  expect(Math.abs(horizontal.y + horizontal.height / 2 - row.y)).toBeLessThan(
    1,
  );
  expect(vertical.y).toBeLessThan(horizontal.y);
  expect(horizontal.x).toBeLessThan(vertical.x);
  await page.screenshot({ path: info.outputPath("intersection.png") });
  await page.mouse.up();
  await expect(lines).toHaveCount(0);
  const placed = (await node(0).boundingBox())!;
  expect(Math.abs(placed.x - column.x)).toBeLessThan(1);
  expect(Math.abs(placed.y - row.y)).toBeLessThan(1);
});
