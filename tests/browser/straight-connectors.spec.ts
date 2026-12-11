import { test, expect } from "@playwright/test";
import { fanFixture } from "../../fixtures/fan-routing.js";

test("straightens slightly offset components without a dogleg", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.evaluate(
    async (model) => {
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
    },
    (() => {
      const model = fanFixture();
      model.views[0].nodes = model.views[0].nodes.slice(0, 2);
      model.views[0].nodes[1].y = model.views[0].nodes[0].y + 7;
      model.views[0].connections = model.views[0].connections.slice(0, 1);
      return model;
    })(),
  );
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(2);
  await page.locator(".vue-flow__edge").first().dispatchEvent("click");
  await page
    .getByRole("button", { name: "Reroute selected", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeEnabled();
  const paths = () =>
    page
      .locator(".vue-flow__edge .vue-flow__edge-path")
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("d")));
  const accepted = await paths();
  expect(accepted).toHaveLength(1);
  const numbers = accepted[0]!.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  expect(numbers).toHaveLength(4);
  expect(numbers[1]).toBe(numbers[3]);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(2);
  expect(await paths()).toEqual(accepted);
  await page.screenshot({
    path: `test-results/straight-connector-${info.project.name}.png`,
    fullPage: true,
  });
});
