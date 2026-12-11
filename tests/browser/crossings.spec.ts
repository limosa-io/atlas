import { test, expect } from "@playwright/test";
import { crossingFixture } from "../../fixtures/crossings.js";

test("crossings have transparent underpasses while remaining selectable", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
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
  }, crossingFixture(true));
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(4);
  const under = page.locator(".vue-flow__edge-path#c");
  await expect(under).toHaveAttribute("mask", "url(#c-crossings)");
  await expect(page.locator("mask#c-crossings circle")).toHaveAttribute(
    "cx",
    "300",
  );
  await expect(
    page.locator(".vue-flow__edge-path#vertical"),
  ).not.toHaveAttribute("mask");
  await expect(page.locator(".vue-flow__edge-path#vertical")).toHaveAttribute(
    "d",
    /C292,234 292,246 300,246/,
  );
  await expect(page.locator(".vue-flow__edge-path#vertical")).toHaveCSS(
    "stroke-dasharray",
    "6px, 4px",
  );
  const interaction = page.locator(
    '.vue-flow__edge[data-id="c"] .vue-flow__edge-interaction',
  );
  await expect(interaction).not.toHaveAttribute("mask");
  await interaction.dispatchEvent("click");
  await expect(page.locator('.vue-flow__edge[data-id="c"]')).toHaveClass(
    /selected/,
  );
  await page.getByRole("button", { name: "Dismiss MCP message" }).click();
  await page.locator(".vue-flow__pane").dispatchEvent("click");
  await page.screenshot({
    path: `test-results/crossings-${info.project.name}-light.png`,
    fullPage: true,
  });
  await page.evaluate(() => {
    localStorage.setItem("atlas-theme", "dark");
  });
  await page.reload();
  await expect(under).toHaveAttribute("mask", "url(#c-crossings)");
  const dismiss = page.getByRole("button", { name: "Dismiss MCP message" });
  if (await dismiss.isVisible()) await dismiss.click();
  await page.screenshot({
    path: `test-results/crossings-${info.project.name}-dark.png`,
    fullPage: true,
  });
});
