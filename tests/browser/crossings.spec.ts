import { instantiateExample } from "../../packages/examples/src/index.js";
import { loadModel } from "./recovery";
import { test, expect } from "@playwright/test";
import {
  automaticCrossingFixture,
  crossingFixture,
  sharedSideFixture,
  crowdedRequirementFixture,
  mixedTurnsFixture,
  denseFixture,
} from "../../fixtures/crossings.js";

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

test("automatic rerouting moves attachments and removes the crossing on the canvas", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await loadModel(page, automaticCrossingFixture());
  await expect(page.locator(".archi-node")).toHaveCount(4);
  await page.locator('.vue-flow__edge[data-id="c"]').dispatchEvent("click");
  await page
    .getByRole("button", { name: "Reroute selected", exact: true })
    .click();
  const edge = page.locator(".vue-flow__edge-path#c");
  // Wait for the worker result. The unsolved preview can have several
  // collinear legs that still intersect the vertical connector.
  await expect(edge).toHaveAttribute(
    "d",
    /M\d+,200 L\d+,-\d+ L\d+,-\d+ L\d+,200/,
  );
  await expect(edge).not.toHaveAttribute("mask");
  await expect(
    page.locator(".vue-flow__edge-path#vertical"),
  ).not.toHaveAttribute("d", /C/);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.screenshot({ path: info.outputPath("optimized.png") });
});

test("shared-side turns reach their box in order without bridges", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = sharedSideFixture();
  model.views[0].connections[3].routing!.target = { mode: "auto" };
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(3);
  await page.locator('.vue-flow__edge[data-id="lane3"]').dispatchEvent("click");
  await page.getByLabel("Target attachment").selectOption("left");
  await expect(page.locator(".vue-flow__edge-path#lane3")).toHaveAttribute(
    "d",
    "M576,441 L576,751 L648,751",
  );
  await expect(page.locator(".vue-flow__edge-path[mask]")).toHaveCount(0);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.screenshot({ path: info.outputPath("turns.png") });
});

test("incoming lines and the dashed return line share a side without crossing", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = mixedTurnsFixture();
  model.views[0].connections[3].routing!.target = { mode: "auto" };
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(6);
  await page.locator('.vue-flow__edge[data-id="e3"]').dispatchEvent("click");
  await page.getByLabel("Target attachment").selectOption("left");
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".vue-flow__edge-path#e3")).toHaveAttribute(
    "d",
    /^M564,488 L564,\d+ L648,\d+$/,
  );
  await expect(page.locator(".vue-flow__edge-path[mask]")).toHaveCount(0);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.screenshot({ path: info.outputPath("mixed.png") });
});

test("Cloud migration reroutes both connectors without a bridge", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await loadModel(page, instantiateExample("cloud-migration"));
  const edge = page.locator(
    '.vue-flow__edge[data-id="overview-relationship-14"]',
  );
  await edge.dispatchEvent("click");
  await page
    .getByRole("button", { name: "Reroute selected", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".vue-flow__edge-path")).toHaveCount(8);
  await expect(page.locator(".vue-flow__edge-path[mask]")).toHaveCount(0);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.screenshot({ path: info.outputPath("migration.png") });
});

test("the dense grid shows the accepted group of routes", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await loadModel(page, denseFixture(11));
  await expect(page.locator(".archi-node")).toHaveCount(12);
  await page.locator('.vue-flow__edge[data-id="e0"]').dispatchEvent("click");
  await page
    .getByRole("button", { name: "Reroute selected", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".vue-flow__edge-path")).toHaveCount(15);
  await expect
    .poll(() => page.locator("mask[id$='-crossings'] circle").count())
    .toBeLessThanOrEqual(2);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.screenshot({ path: info.outputPath("dense.png") });
});

test("the seven connections beside a requirement have no overlapping bridges", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = crowdedRequirementFixture();
  model.views[0].connections[3].routing!.target = { mode: "auto" };
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(7);
  await page.locator('.vue-flow__edge[data-id="e3"]').dispatchEvent("click");
  await page.getByLabel("Target attachment").selectOption("left");
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".vue-flow__edge-path#e3")).toHaveAttribute(
    "d",
    /^M76,38 L76,363\.333 L184,363\.333$/,
  );
  const gaps = await page
    .locator("mask[id$='-crossings'] circle")
    .evaluateAll((nodes) => nodes.map((n) => Number(n.getAttribute("cy"))));
  expect(gaps.every((y) => y < 330)).toBe(true);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.screenshot({ path: info.outputPath("crowded.png") });
});
