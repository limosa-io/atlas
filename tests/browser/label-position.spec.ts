import { test, expect } from "@playwright/test";
import { initializeRouter, routeView } from "../../packages/core/src/router.js";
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
test("relationship labels drag, cancel, persist, undo and reset", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Dismiss MCP message" }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await initializeRouter();
  const model = fanFixture();
  model.views[0] = routeView(model.views[0]);
  model.relationships[0].labels = { en: "Data transfer" };
  await page.evaluate(async (model) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open("archimate-ai", 1);
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise<void>((resolve) => {
      const t = db.transaction("recovery", "readwrite");
      t.objectStore("recovery").put(
        { model, viewId: "view", cloud: null, dirty: false },
        "active",
      );
      t.oncomplete = () => resolve();
    });
    db.close();
  }, model);
  await page.reload();
  const label = page.getByRole("button", {
    name: "Move label: Data transfer",
    exact: true,
  });
  await expect(label).toBeVisible();
  await page.waitForTimeout(600); // Wait for the initial fit-view animation.
  const before = await label.boundingBox();
  await page.mouse.move(
    before!.x + before!.width / 2,
    before!.y + before!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    before!.x + before!.width / 2 + 35,
    before!.y + before!.height / 2 + 45,
    { steps: 8 },
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await saved(page)).views[0].connections[0].routing.label)
    .toBeTruthy();
  const moved = (await saved(page)).views[0].connections[0].routing.label;
  const after = await label.boundingBox();
  expect(Math.abs(after!.x - before!.x - 35)).toBeLessThan(1.5);
  expect(Math.abs(after!.y - before!.y - 45)).toBeLessThan(1.5);
  await page.screenshot({
    path: `test-results/label-position-${info.project.name}.png`,
    fullPage: true,
  });
  await page.mouse.move(
    after!.x + after!.width / 2,
    after!.y + after!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(after!.x + 80, after!.y + 60, { steps: 5 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect((await saved(page)).views[0].connections[0].routing.label).toEqual(
    moved,
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () => (await saved(page)).views[0].connections[0].routing.label)
    .toBeUndefined();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect
    .poll(async () => (await saved(page)).views[0].connections[0].routing.label)
    .toEqual(moved);
  await page.reload();
  await expect(label).toBeVisible();
  await label.focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect
    .poll(
      async () => (await saved(page)).views[0].connections[0].routing.label.dx,
    )
    .toBeCloseTo(moved.dx + 10);
  await page.locator(".vue-flow__edge").first().dispatchEvent("click");
  const input = page.getByRole("textbox", {
    name: "Relationship label",
    exact: true,
  });
  await input.fill("");
  await expect(
    page.getByRole("button", {
      name: "Move label: Data transfer",
      exact: true,
    }),
  ).toHaveCount(0);
  await input.pressSequentially("Live label");
  await expect(
    page.getByRole("button", { name: "Move label: Live label", exact: true }),
  ).toHaveCount(1);
  await expect(input).toBeFocused();
  // Preview does not create one history entry per character.
  expect((await saved(page)).relationships[0].labels.en).toBe("Data transfer");
  await input.blur();
  await expect
    .poll(async () => (await saved(page)).relationships[0].labels.en)
    .toBe("Live label");
  if (info.project.name === "mobile") {
    await page
      .getByRole("button", {
        name: "Move connection points on canvas",
        exact: true,
      })
      .click();
  }
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () => (await saved(page)).relationships[0].labels.en)
    .toBe("Data transfer");
  await page.locator(".vue-flow__edge").first().dispatchEvent("click");
  await page.getByText(/Label position ·/).click();
  await page
    .getByRole("button", { name: "Reset label to automatic", exact: true })
    .click();
  await expect
    .poll(async () => (await saved(page)).views[0].connections[0].routing.label)
    .toBeUndefined();
});
