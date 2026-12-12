import { loadModel, savedModel } from "./recovery";
import { test, expect } from "@playwright/test";
import { fanFixture } from "../../fixtures/fan-routing.js";
test("move actual endpoints by dragging or click placement; cancel and undo preserve intent", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = fanFixture();
  model.views[0].connections[0].routing = {
    mode: "guided",
    style: "orthogonal",
    points: [{ id: "pin", x: 400, y: 120 }],
    source: { mode: "side", side: "right" },
    label: { t: 0.5, dx: 10, dy: 15 },
  };
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(4);
  const select = async () => {
    await page.locator(".vue-flow__edge").first().dispatchEvent("click");
    await page
      .getByRole("button", {
        name: "Move connection points on canvas",
        exact: true,
      })
      .click();
  };
  await select();
  const source = page.getByRole("button", {
    name: "Move source connection point",
    exact: true,
  });
  await expect(source).toBeVisible();
  const box = await page.locator('.vue-flow__node[data-id="a"]').boundingBox();
  const handle = await source.boundingBox();
  await page.mouse.move(
    handle!.x + handle!.width / 2,
    handle!.y + handle!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width * 0.3, box!.y, { steps: 10 });
  await expect(page.locator(".endpoint-drop")).toBeVisible();
  await page.screenshot({
    path: `test-results/endpoint-preview-${info.project.name}.png`,
    fullPage: true,
  });
  await page.mouse.up();
  await expect
    .poll(
      async () => (await savedModel(page))!.views[0].nodes[0].ports?.[0]?.side,
    )
    .toBe("top");
  const moved = (await savedModel(page))!;
  expect(moved.views[0].connections[0].routing?.mode).toBe("guided");
  expect(moved.views[0].nodes[0].ports?.[0].offset).toBeCloseTo(0.3, 1);
  expect(moved.views[0].connections[0].routing?.target).toEqual({
    mode: "auto",
  });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await savedModel(page))!.views[0].nodes[0].ports?.length ?? 0,
    )
    .toBe(0);
  await select();
  const target = page.getByRole("button", {
    name: "Move target connection point",
    exact: true,
  });
  if (info.project.name === "mobile") await target.tap();
  else await target.click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".endpoint-instruction")).toHaveCount(0);
  expect((await savedModel(page))!.views[0].connections[0].target).toBe(
    "target-0",
  );
  const targetHandle = await target.boundingBox();
  const other = await page
    .locator('.vue-flow__node[data-id="target-1"]')
    .boundingBox();
  await page.mouse.move(
    targetHandle!.x + targetHandle!.width / 2,
    targetHandle!.y + targetHandle!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(other!.x, other!.y + other!.height * 0.7, {
    steps: 10,
  });
  await page.mouse.up();
  await expect
    .poll(async () => (await savedModel(page))!.views[0].connections[0].target)
    .toBe("target-1");
  expect(
    (await savedModel(page))!.views[0].connections[0].routing?.source,
  ).toEqual({
    mode: "side",
    side: "right",
  });
  const reconnected = (await savedModel(page))!.views[0].connections[0];
  expect(reconnected.routing?.mode).toBe("automatic");
  expect(reconnected.routing?.points).toEqual([]);
  expect(reconnected.routing?.label).toEqual({ t: 0.5, dx: 10, dy: 15 });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await savedModel(page))!.views[0].connections[0].routing?.mode,
    )
    .toBe("guided");
  expect((await savedModel(page))!.views[0].connections[0].target).toBe(
    "target-0",
  );
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await savedModel(page))!.views[0].connections[0].routing?.mode,
    )
    .toBe("automatic");
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(4);
  await select();
  await expect(
    page.getByRole("button", {
      name: "Move target connection point",
      exact: true,
    }),
  ).toBeVisible();
});
