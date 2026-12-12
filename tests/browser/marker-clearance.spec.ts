import { loadModel } from "./recovery";
import { test, expect } from "@playwright/test";
import { fixture } from "../../fixtures/routing.js";

test("keeps selected arrowheads clear of endpoint bends", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = fixture();
  model.relationships[0].type = "Realization";
  model.views[0].nodes = model.views[0].nodes.slice(0, 2);
  model.views[0].nodes[1].y = 350;
  model.views[0].connections[0].routing = {
    mode: "automatic",
    style: "orthogonal",
    points: [],
    source: { mode: "side", side: "right" },
    target: { mode: "side", side: "right" },
  };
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
  expect(numbers.length).toBeGreaterThan(4);
  expect(
    Math.hypot(numbers[2] - numbers[0], numbers[3] - numbers[1]),
  ).toBeGreaterThanOrEqual(32);
  const end = numbers.slice(-4);
  expect(Math.hypot(end[2] - end[0], end[3] - end[1])).toBeGreaterThanOrEqual(
    32,
  );
  await expect(page.locator(".vue-flow__edge-path")).toHaveAttribute(
    "marker-end",
    /url/,
  );
  await page.screenshot({
    path: `test-results/marker-clearance-selected-${info.project.name}.png`,
    fullPage: true,
  });
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(2);
  expect(await paths()).toEqual(accepted);
  await page.screenshot({
    path: `test-results/marker-clearance-${info.project.name}.png`,
    fullPage: true,
  });
});
