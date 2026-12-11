import { test, expect } from "@playwright/test";
import { fanFixture } from "../../fixtures/fan-routing.js";
async function saved(page: any) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open("archimate-ai", 1);
      r.onsuccess = () => resolve(r.result);
    });
    const model = await new Promise<any>((resolve) => {
      const r = db
        .transaction("recovery")
        .objectStore("recovery")
        .get("active");
      r.onsuccess = () => resolve(r.result.model);
    });
    db.close();
    return model;
  });
}
test("move actual endpoints by dragging or click placement; cancel and undo preserve intent", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Dismiss MCP message" }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = fanFixture();
  model.views[0].connections[0].routing = {
    mode: "guided",
    style: "orthogonal",
    points: [{ id: "pin", x: 400, y: 120 }],
    source: { mode: "side", side: "right" },
    label: { t: 0.5, dx: 10, dy: 15 },
  };
  await page.evaluate(async (model) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("archimate-ai", 1);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction("recovery", "readwrite");
      t.objectStore("recovery").put(
        { model, viewId: "view", cloud: null, dirty: false },
        "active",
      );
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
    db.close();
  }, model);
  await page.reload();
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
    .poll(async () => (await saved(page)).views[0].nodes[0].ports?.[0]?.side)
    .toBe("top");
  const moved = await saved(page);
  expect(moved.views[0].connections[0].routing.mode).toBe("guided");
  expect(moved.views[0].nodes[0].ports[0].offset).toBeCloseTo(0.3, 1);
  expect(moved.views[0].connections[0].routing.target).toEqual({
    mode: "auto",
  });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () => (await saved(page)).views[0].nodes[0].ports?.length ?? 0)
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
  expect((await saved(page)).views[0].connections[0].target).toBe("target-0");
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
    .poll(async () => (await saved(page)).views[0].connections[0].target)
    .toBe("target-1");
  expect((await saved(page)).views[0].connections[0].routing.source).toEqual({
    mode: "side",
    side: "right",
  });
  const reconnected = (await saved(page)).views[0].connections[0];
  expect(reconnected.routing.mode).toBe("automatic");
  expect(reconnected.routing.points).toEqual([]);
  expect(reconnected.routing.label).toEqual({ t: 0.5, dx: 10, dy: 15 });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () => (await saved(page)).views[0].connections[0].routing.mode)
    .toBe("guided");
  expect((await saved(page)).views[0].connections[0].target).toBe("target-0");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect
    .poll(async () => (await saved(page)).views[0].connections[0].routing.mode)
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
