import { shortJogFixture } from "../../fixtures/routing.js";
import { loadModel } from "./recovery";
import { test, expect } from "@playwright/test";
import { fanFixture } from "../../fixtures/fan-routing.js";

test("straightens slightly offset components without a dogleg", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = fanFixture();
  model.views[0].nodes = model.views[0].nodes.slice(0, 2);
  model.views[0].nodes[1].y = model.views[0].nodes[0].y + 7;
  model.views[0].connections = model.views[0].connections.slice(0, 1);
  await loadModel(page, model);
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

test("automatic routing removes a small step alongside the target box", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await loadModel(page, shortJogFixture());
  await expect(page.locator(".archi-node")).toHaveCount(2);
  await page.locator(".vue-flow__edge").dispatchEvent("click");
  await page
    .getByRole("button", { name: "Reroute selected", exact: true })
    .click();
  await expect(page.locator(".vue-flow__edge-path")).toHaveAttribute(
    "d",
    "M50,80 L50,292 L128,292 L128,260",
  );
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.screenshot({ path: info.outputPath("short-jog.png") });
});
