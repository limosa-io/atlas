import { loadModel, savedModel } from "./recovery";
import { test, expect } from "@playwright/test";
import { fixture } from "../../fixtures/routing.js";
async function seed(page: any, facingSides = false) {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = fixture();
  // These drag scenarios need four corners around the obstacle. Free
  // endpoints can now take a two-corner route over the top instead.
  if (facingSides)
    model.views[0].connections[0].routing = {
      mode: "automatic",
      style: "orthogonal",
      points: [],
      source: { mode: "side", side: "right" },
    };
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(3);
}
test("routing inspector preserves points, fixed attachments and undo across reload", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await seed(page);
  const edge = page.locator(".vue-flow__edge");
  const mobile = info.project.name === "mobile";
  const closeInspector = async () => {
    if (mobile)
      await page.getByRole("button", { name: "Close properties" }).click();
  };
  const historyAction = async (name: "Undo" | "Redo") => {
    await closeInspector();
    await page.getByRole("button", { name, exact: true }).click();
    if (mobile)
      await page
        .getByRole("button", { name: "Properties", exact: true })
        .click();
  };
  await edge.dispatchEvent("click");
  await page
    .getByRole("button", { name: "Reroute selected", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Add routing point", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Routing mode" }),
  ).toHaveValue("guided");
  await expect(
    page.getByRole("group", { name: "Routing point 1", exact: true }),
  ).toBeVisible();
  const x = page
    .getByRole("group", { name: "Routing point 1", exact: true })
    .getByLabel("X", { exact: true });
  await x.fill("180");
  await x.press("Tab");
  // The number field changes before the routing worker commits the edit.
  await expect
    .poll(
      async () =>
        (await savedModel(page))?.views[0].connections[0].routing?.points[0]?.x,
    )
    .toBe(180);
  await historyAction("Undo");
  await expect(x).not.toHaveValue("180");
  await historyAction("Redo");
  await expect(x).toHaveValue("180");
  await page.waitForTimeout(500);
  await page.reload();
  await page.locator(".vue-flow__edge").dispatchEvent("click");
  await expect(
    page.getByRole("combobox", { name: "Routing mode" }),
  ).toHaveValue("guided");
  await expect(
    page
      .getByRole("group", { name: "Routing point 1", exact: true })
      .getByLabel("X", { exact: true }),
  ).toHaveValue("180");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.locator('.vue-flow__node[data-id="a"] .node-label').click();
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Properties", exact: true }).click();
  await page.locator(".port-inspector summary").click();
  await page
    .getByRole("button", { name: "Add connection point", exact: true })
    .click();
  await page.getByLabel("Point name").fill("Output");
  await page.getByLabel("Point name").press("Tab");
  await page.getByLabel("Side", { exact: true }).selectOption("top");
  await page.getByLabel("Position along side (%)").fill("25");
  await page.getByLabel("Position along side (%)").press("Tab");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.locator(".vue-flow__edge").dispatchEvent("click");
  await page
    .getByLabel("Source attachment")
    .selectOption({ label: "Output · top" });
  await expect(
    page.getByLabel("Source attachment").locator("option:checked"),
  ).toHaveText("Output · top");
  await page
    .getByRole("button", { name: "Reset to automatic", exact: true })
    .click();
  await expect(
    page.getByRole("group", { name: "Routing point 1", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Remove from view", exact: true })
    .click();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(0);
  await closeInspector();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(1);
  await page.locator(".vue-flow__edge").dispatchEvent("click");
  await page
    .getByRole("heading", { name: "Connector routing", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `.impeccable/review/routing-${info.project.name}.png`,
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("segment editing previews the saved path, cancels and undoes as one action", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile",
    "Pointer gestures on desktop; inspector alternatives covered on touch",
  );
  await seed(page, true);
  await page.locator(".vue-flow__edge").dispatchEvent("click");
  await page.getByLabel("Target attachment").selectOption("left");
  await expect(
    page.getByRole("button", { name: "Move bend 4", exact: true }),
  ).toBeVisible();
  const path = page.locator(".vue-flow__edge-path");
  const before = await path.getAttribute("d");
  const grip = page.getByRole("button", {
    name: "Move segment 3",
    exact: true,
  });
  const box = (await grip.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 60, { steps: 10 });
  await expect(path).not.toHaveAttribute("d", before!);
  const preview = await path.getAttribute("d");
  const release = await path.evaluateHandle((line) => {
    const changes = new Set<string>();
    const observer = new MutationObserver(() =>
      changes.add(line.getAttribute("d")!),
    );
    observer.observe(line, { attributes: true, attributeFilter: ["d"] });
    return () => {
      observer.disconnect();
      return [...changes];
    };
  });
  await page.mouse.up();
  await expect(page.getByLabel("Routing mode")).toHaveValue("guided");
  await expect(path).toHaveAttribute("d", preview!);
  expect(await release.evaluate((stop) => stop())).not.toContain(before);
  const count = await page.locator(".routing-inspector fieldset").count();
  const next = (await grip.boundingBox())!;
  await page.mouse.move(next.x + next.width / 2, next.y + next.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    next.x + next.width / 2,
    next.y + next.height / 2 + 40,
    { steps: 5 },
  );
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(path).toHaveAttribute("d", preview!);
  await grip.focus();
  await grip.press("ArrowDown");
  await expect(path).not.toHaveAttribute("d", preview!);
  await expect(page.locator(".routing-inspector fieldset")).toHaveCount(count);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(path).toHaveAttribute("d", preview!);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(path).toHaveAttribute("d", before!);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(path).toHaveAttribute("d", preview!);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator(".vue-flow__edge-path")).toHaveAttribute(
    "d",
    preview!,
  );
});

test("obstacle-crossing drags show feedback and preserve the original route", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Mouse drag regression");
  await seed(page, true);
  await page.locator(".vue-flow__edge").dispatchEvent("click");
  await page.getByLabel("Target attachment").selectOption("left");
  await expect(
    page.getByRole("button", { name: "Move bend 4", exact: true }),
  ).toBeVisible();
  const path = page.locator(".vue-flow__edge-path"),
    before = await path.getAttribute("d");
  const grip = page.getByRole("button", {
    name: "Move segment 3",
    exact: true,
  });
  const b = (await grip.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 70, {
    steps: 10,
  });
  await expect(page.locator(".route-feedback")).toContainText("crosses a box");
  await page.screenshot({
    path: ".impeccable/review/routing-invalid-preview.png",
  });
  await page.mouse.up();
  await expect(path).toHaveAttribute("d", before!);
  await expect(page.getByRole("alert")).toContainText("crosses a box");
});

test("dragging an automatic bend pins it without using the inspector", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile", "Mouse drag regression");
  await seed(page, true);
  await page.locator(".vue-flow__edge").dispatchEvent("click");
  await page.getByLabel("Target attachment").selectOption("left");
  await expect(
    page.getByRole("button", { name: "Move bend 4", exact: true }),
  ).toBeVisible();
  const bend = page.getByRole("button", { name: "Move bend 2", exact: true });
  const b = (await bend.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 - 35, b.y + b.height / 2 + 40, {
    steps: 10,
  });
  const preview = await page.locator(".vue-flow__edge-path").getAttribute("d");
  await page.mouse.up();
  await expect(page.getByLabel("Routing mode")).toHaveValue("guided");
  await expect(page.locator(".vue-flow__edge-path")).toHaveAttribute(
    "d",
    preview!,
  );
  await expect(
    page.getByRole("button", { name: "Routing point 1", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".routing-conflict")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByLabel("Routing mode")).toHaveValue("automatic");
  await page.screenshot({ path: ".impeccable/review/routing-drag-fix.png" });
});

test("adds points on the line and deletes only the selected point", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile",
    "Double-click and hardware keyboard interaction",
  );
  await seed(page, true);
  await page.locator(".vue-flow__edge").dispatchEvent("click");
  await page.getByLabel("Target attachment").selectOption("left");
  await expect(
    page.getByRole("button", { name: "Move bend 4", exact: true }),
  ).toBeVisible();
  const path = page.locator(".vue-flow__edge-path");
  const before = await path.getAttribute("d");
  const position = async (fraction: number) =>
    path.evaluate((el, f) => {
      const path = el as SVGPathElement,
        p = path.getPointAtLength(path.getTotalLength() * f);
      const point = new DOMPoint(p.x, p.y).matrixTransform(
        path.getScreenCTM()!,
      );
      return { x: point.x, y: point.y };
    }, fraction);
  const first = await position(0.4);
  await page.mouse.dblclick(first.x, first.y);
  await expect(
    page.getByRole("group", { name: "Routing point 1", exact: true }),
  ).toBeVisible();
  await expect(path).toHaveAttribute("d", before!);
  const second = await position(0.6);
  await page.mouse.dblclick(second.x, second.y);
  await expect(page.locator(".routing-point")).toHaveCount(2);
  await expect(path).toHaveAttribute("d", before!);
  const point = page.getByRole("button", {
    name: "Routing point 1",
    exact: true,
  });
  await point.click();
  await expect(point).toBeFocused();
  await page.screenshot({
    path: ".impeccable/review/inserted-routing-point.png",
  });
  await page.keyboard.press("Delete");
  await expect(page.locator(".routing-point")).toHaveCount(1);
  await expect(page.locator(".vue-flow__edge")).toHaveCount(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".routing-point")).toHaveCount(2);
  await point.click();
  const box = (await point.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 45, {
    steps: 8,
  });
  const preview = await path.getAttribute("d");
  await page.mouse.up();
  await expect(path).toHaveAttribute("d", preview!);
  expect(preview).not.toBe(before);
  await expect(page.locator(".routing-conflict")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(path).toHaveAttribute("d", before!);
});
