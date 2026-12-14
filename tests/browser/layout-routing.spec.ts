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
  const keep = page
    .locator("#auto-layout-options")
    .getByLabel("Keep manual bends and guided points");
  await expect(keep).not.toBeChecked();
  await keep.check();
  await apply.click();
  await expect
    .poll(async () => (await savedView()).nodes)
    .not.toEqual(before.nodes);
  const kept = await savedView();
  for (const i of [0, 1]) {
    expect(kept.connections[i].routing).toMatchObject({
      mode: before.connections[i].routing!.mode,
      points: before.connections[i].routing!.points,
      source: { mode: "auto" },
      target: { mode: "auto" },
    });
  }
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(savedView).toEqual(before);
  await openProjectMenu(page);
  await options.click();
  await keep.uncheck();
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

for (const scope of ["selected", "view"] as const) {
  test(
    "Reroute " + scope + " clears points by default and optionally keeps them",
    async ({ page }, info) => {
      await page.goto("/");
      await expect(page.locator(".archi-node")).toHaveCount(9);
      const model = sampleModel();
      const view = model.views[0];
      for (const [i, mode] of (["manual", "guided"] as const).entries()) {
        view.connections[i].routing = {
          mode,
          style: "polyline",
          points: [{ id: "p" + i, x: 300 + i * 100, y: 180 }],
          source: { mode: "side", side: "top" },
          target: { mode: "side", side: "bottom" },
        };
      }
      await loadModel(page, model);
      await expect(page.locator(".archi-node")).toHaveCount(9);
      const saved = async () => (await savedModel(page))!.views[0];
      const before = await saved();
      const mobile = info.project.name === "mobile";
      const open = async () => {
        if (scope === "selected")
          await page
            .locator(
              '.vue-flow__edge[data-id="' + view.connections[0].id + '"]',
            )
            .dispatchEvent("click");
        else {
          await openProjectMenu(page);
          await page
            .getByRole("button", { name: "Auto layout options" })
            .click();
          await expect(
            page.locator(".auto-layout-control .reroute-view"),
          ).toBeVisible();
        }
      };
      const keep = page.getByRole("checkbox", {
        name: "Keep manual bends and guided points",
      });
      const reroute = page.getByRole("button", {
        name: "Reroute " + scope,
        exact: true,
      });
      await open();
      await expect(keep).not.toBeChecked();
      await reroute.click();
      await expect
        .poll(async () => (await saved()).connections[0].routing?.mode)
        .toBe("automatic");
      const reset = await saved();
      for (const i of scope === "view" ? [0, 1] : [0]) {
        expect(reset.connections[i].routing).toMatchObject({
          mode: "automatic",
          points: [],
          source: { mode: "auto" },
          target: { mode: "auto" },
        });
      }
      if (scope === "selected")
        expect(reset.connections[1].routing?.points).toEqual(
          before.connections[1].routing?.points,
        );
      if (mobile && scope === "selected")
        await page.getByRole("button", { name: "Close properties" }).click();
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await expect.poll(saved).toEqual(before);
      if (mobile && scope === "selected")
        await page
          .getByRole("button", { name: "Properties", exact: true })
          .click();
      if (scope === "view" || !(await reroute.isVisible())) await open();
      await keep.check();
      await reroute.click();
      await expect
        .poll(async () => (await saved()).connections[0].routing?.source?.mode)
        .toBe("auto");
      const kept = await saved();
      for (const i of scope === "view" ? [0, 1] : [0]) {
        expect(kept.connections[i].routing).toMatchObject({
          mode: before.connections[i].routing!.mode,
          points: before.connections[i].routing!.points,
          source: { mode: "auto" },
          target: { mode: "auto" },
        });
      }
      await page.screenshot({ path: info.outputPath("preserve.png") });
    },
  );
}

test("auto layout fits an oversized group and undo restores its dimensions", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = sampleModel();
  const view = model.views[0];
  view.nodes.length = 1;
  view.connections = [];
  view.nodes[0].parentId = "team";
  view.nodes.unshift({
    id: "team",
    kind: "group",
    label: "Customer service",
    style: {},
    x: 20,
    y: 20,
    width: 800,
    height: 500,
  });
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(2);
  await openProjectMenu(page);
  await page.getByRole("button", { name: "Auto layout", exact: true }).click();
  const group = async () => (await savedModel(page))!.views[0].nodes[0];
  await expect.poll(group).toMatchObject({ width: 248, height: 172 });
  await page.screenshot({ path: info.outputPath("fitted.png") });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(group).toEqual(view.nodes[0]);
});
