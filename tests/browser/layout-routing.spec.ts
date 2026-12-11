import { test, expect } from "@playwright/test";
import { sampleModel } from "../../packages/core/src/sample.js";

test("auto layout optionally resets routing and undoes both changes together", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = sampleModel();
  model.views[0].connections[0].routing = {
    mode: "manual",
    style: "polyline",
    points: [{ id: "bend", x: 300, y: 180 }],
  };
  model.views[0].connections[1].routing = {
    mode: "guided",
    style: "polyline",
    points: [{ id: "pin", x: 400, y: 250 }],
  };
  await page.evaluate(async (model) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open("archimate-ai", 1);
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise<void>((resolve) => {
      const t = db.transaction("recovery", "readwrite");
      t.objectStore("recovery").put(
        { model, viewId: model.views[0].id, cloud: null, dirty: false },
        "active",
      );
      t.oncomplete = () => resolve();
    });
    db.close();
  }, model);
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const savedView = () =>
    page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open("archimate-ai", 1);
        r.onsuccess = () => resolve(r.result);
      });
      const saved = await new Promise<any>((resolve) => {
        const r = db
          .transaction("recovery")
          .objectStore("recovery")
          .get("active");
        r.onsuccess = () => resolve(r.result);
      });
      db.close();
      return saved.model.views[0];
    });
  const before = await savedView();
  const options = page.getByRole("button", {
    name: "Auto layout options",
    exact: true,
  });
  const apply = page.getByRole("button", { name: "Auto layout", exact: true });
  const checkbox = page.getByRole("checkbox", {
    name: "Set all connections to Automatic routing",
  });
  await options.click();
  await expect(checkbox).toBeChecked();
  await checkbox.uncheck();
  await page
    .getByLabel("Auto layout strategy", { exact: true })
    .selectOption("grid");
  await apply.click();
  await expect
    .poll(async () => (await savedView()).nodes)
    .not.toEqual(before.nodes);
  expect(
    (await savedView()).connections.slice(0, 2).map((c: any) => c.routing.mode),
  ).toEqual(["manual", "guided"]);
  expect(
    (await savedView()).connections
      .slice(0, 2)
      .map((c: any) => c.routing.style),
  ).toEqual(["polyline", "polyline"]);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(savedView).toEqual(before);
  await options.click();
  await checkbox.check();
  await page.screenshot({
    path: `test-results/layout-routing-${info.project.name}.png`,
    fullPage: true,
  });
  await apply.click();
  await expect
    .poll(async () =>
      (await savedView()).connections.every(
        (c: any) =>
          c.routing?.mode === "automatic" &&
          c.routing.style === "orthogonal" &&
          c.routing.points.length === 0,
      ),
    )
    .toBe(true);
  const after = await savedView();
  expect(after.nodes).not.toEqual(before.nodes);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(savedView).toEqual(before);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(savedView).toEqual(after);
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  expect(await savedView()).toEqual(after);
});
