import {
  fixture,
  parallelLaneFixture,
  shortJogFixture,
} from "../../fixtures/routing.js";
import { loadModel, savedModel } from "./recovery";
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
  const model = shortJogFixture();
  model.views[0].connections[0].routing!.target = { mode: "auto" };
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(2);
  await page.locator(".vue-flow__edge").dispatchEvent("click");
  await page.getByLabel("Target attachment").selectOption("bottom-b");
  await expect(page.locator(".vue-flow__edge-path")).toHaveAttribute(
    "d",
    "M50,80 L50,292 L128,292 L128,260",
  );
  await page
    .getByRole("button", { name: "Reroute selected", exact: true })
    .click();
  await expect(page.getByLabel("Source attachment")).toHaveValue("auto");
  await expect(page.getByLabel("Target attachment")).toHaveValue("auto");
  await expect
    .poll(async () => (await savedModel(page))?.views[0].connections[0].routing)
    .toMatchObject({ source: { mode: "auto" }, target: { mode: "auto" } });
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.screenshot({ path: info.outputPath("short-jog.png") });
});

test("Reroute view replaces a saved dogleg with one elbow and supports undo", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = fixture();
  const v = model.views[0];
  v.nodes.pop();
  v.nodes[1].y = 300;
  const edge = v.connections[0];
  edge.bendpoints = [
    { x: 300, y: 140 },
    { x: 300, y: 340 },
  ];
  edge.routing = {
    mode: "automatic",
    style: "orthogonal",
    points: [],
    source: { mode: "side", side: "right" },
    target: { mode: "side", side: "left" },
    status: "ok",
    resolved: [{ x: 100, y: 140 }, ...edge.bendpoints, { x: 500, y: 340 }],
  };
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(2);
  const path = page.locator(".vue-flow__edge-path");
  await expect(path).toHaveAttribute(
    "d",
    "M100,140 L300,140 L300,340 L500,340",
  );
  const mobile = info.project.name === "mobile";
  if (mobile)
    await page.getByRole("button", { name: "Properties", exact: true }).click();
  await page.getByRole("button", { name: "Reroute view", exact: true }).click();
  if (mobile)
    await page.getByRole("button", { name: "Close properties" }).click();
  await expect(path).toHaveAttribute("d", "M100,140 L550,140 L550,300");
  await expect
    .poll(
      async () => (await savedModel(page))?.views[0].connections[0].bendpoints,
    )
    .toEqual([{ x: 550, y: 140 }]);
  expect(
    (await savedModel(page))?.views[0].connections[0].routing,
  ).toMatchObject({ source: { mode: "auto" }, target: { mode: "auto" } });
  await page.screenshot({ path: info.outputPath("rerouted-view.png") });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(path).toHaveAttribute(
    "d",
    "M100,140 L300,140 L300,340 L500,340",
  );
  await expect
    .poll(async () => (await savedModel(page))?.views[0].connections[0].routing)
    .toMatchObject({
      source: edge.routing.source,
      target: edge.routing.target,
    });
});

test("parallel connectors share straight lanes with an extra incoming turn", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await loadModel(page, parallelLaneFixture());
  await expect(page.locator(".archi-node")).toHaveCount(3);
  await page.locator('.vue-flow__edge[data-id="lane1"]').dispatchEvent("click");
  await page
    .getByRole("button", { name: "Reroute selected", exact: true })
    .click();
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  const check = async () => {
    for (const [i, y] of [132, 148, 164].entries()) {
      const [x1, x2] = i ? [200, 298] : [298, 200];
      await expect(
        page.locator(".vue-flow__edge-path#lane" + i),
      ).toHaveAttribute("d", `M${x1},${y} L${x2},${y}`);
    }
  };
  await check();
  await expect
    .poll(
      async () =>
        (await savedModel(page))?.views[0].connections[0].routing?.resolved
          ?.length,
    )
    .toBe(2);
  await page.reload();
  await check();
  await page.screenshot({ path: info.outputPath("parallel.png") });
});
