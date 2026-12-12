import { denseFixture } from "../../fixtures/crossings.js";
import { openProjectMenu } from "./project-menu";
import { loadModel, savedModel } from "./recovery";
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
    source: { mode: "side", side: "top" },
    target: { mode: "side", side: "bottom" },
    style: "polyline",
    points: [{ id: "bend", x: 300, y: 180 }],
  };
  model.views[0].connections[1].routing = {
    mode: "guided",
    style: "polyline",
    points: [{ id: "pin", x: 400, y: 250 }],
  };
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const savedView = async () => (await savedModel(page))!.views[0];
  const before = await savedView();
  const options = page.getByRole("button", {
    name: "Auto layout options",
    exact: true,
  });
  const apply = page.getByRole("button", { name: "Auto layout", exact: true });
  const checkbox = page.getByRole("checkbox", {
    name: "Set all connections to Automatic routing",
  });
  await openProjectMenu(page);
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
  expect((await savedView()).connections[0].routing).toMatchObject({
    source: { mode: "side", side: "top" },
    target: { mode: "side", side: "bottom" },
  });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(savedView).toEqual(before);
  await openProjectMenu(page);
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
  expect(
    after.connections.every(
      (c) =>
        c.routing?.source?.mode === "auto" &&
        c.routing?.target?.mode === "auto",
    ),
  ).toBe(true);
  expect(after.connections.every((c) => c.routing?.status === "ok")).toBe(true);
  expect(after.nodes).not.toEqual(before.nodes);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(savedView).toEqual(before);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(savedView).toEqual(after);
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  expect(await savedView()).toEqual(after);
});

test("layer layout finds clear routes for a crowded row", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await loadModel(page, denseFixture(12));
  await expect(page.locator(".archi-node")).toHaveCount(12);
  await openProjectMenu(page);
  await page
    .getByRole("button", { name: "Auto layout options", exact: true })
    .click();
  await page
    .getByLabel("Auto layout strategy", { exact: true })
    .selectOption("archimate");
  await page.getByRole("button", { name: "Auto layout", exact: true }).click();
  await expect
    .poll(async () => {
      const view = (await savedModel(page))!.views[0];
      return new Set(view.nodes.map((n) => n.y)).size;
    })
    .toBe(1);
  const view = (await savedModel(page))!.views[0];
  expect(view.connections).toHaveLength(15);
  expect(view.connections.every((c) => c.routing?.status === "ok")).toBe(true);
});
