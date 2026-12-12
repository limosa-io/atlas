import { loadModel } from "./recovery";
import { test, expect } from "@playwright/test";
import { crossingFixture } from "../../fixtures/crossings.js";

test("crossings have transparent underpasses while remaining selectable", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await loadModel(page, crossingFixture(true));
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
  await page.screenshot({
    path: `test-results/crossings-${info.project.name}-dark.png`,
    fullPage: true,
  });
});
