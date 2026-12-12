import { test, expect, type Page } from "@playwright/test";
import { fixture } from "../../fixtures/routing.js";
import { loadModel, savedModel } from "./recovery";

async function setup(page: Page, existing = false) {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = fixture(),
    view = model.views[0];
  model.relationships = [];
  view.connections = [];
  view.nodes.pop();
  view.nodes[1].width = 200;
  if (existing)
    view.nodes[1].ports = [{ id: "in", name: "In", side: "top", offset: 0.25 }];
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(2);
  return {
    source: page.locator('.vue-flow__node[data-id="a"]'),
    target: page.locator('.vue-flow__node[data-id="b"]'),
  };
}

for (const mode of ["handle", "arrow", "guided"]) {
  test("precise point with " + mode, async ({ page }, info) => {
    const mobile = info.project.name === "mobile";
    test.skip(mobile && mode !== "guided", "Mouse drag");
    const { source, target } = await setup(page);
    if (mode === "guided") {
      await page.getByRole("button", { name: "Connect", exact: true }).click();
      if (mobile) await source.tap();
      else await source.click();
    } else {
      await source.hover();
      await source
        .locator(
          mode === "handle"
            ? ".port-source-right"
            : ".quick-connect-arrow.right",
        )
        .hover();
      await page.mouse.down();
    }
    const box = (await target.boundingBox())!;
    const point = { x: box.x + box.width * 0.25, y: box.y + 2 };
    let preview: string | null = null;
    if (!mobile) {
      const indicator = target.locator(".creation-point");
      await page.mouse.move(box.x + box.width / 2 + 3, box.y + 2, { steps: 5 });
      await expect(indicator).toHaveClass(/snapped/);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect(indicator).toHaveCount(0);
      await page.mouse.move(point.x, point.y, { steps: 5 });
      await expect(indicator).toBeVisible();
      await expect(indicator).not.toHaveClass(/snapped/);
      const route = page.locator(
        ".connection-route-preview .vue-flow__edge-path",
      );
      await expect(route).toHaveAttribute("d", /L5[45][0-9](\.\d+)?,100$/);
      preview = await route.getAttribute("d");
      expect(
        (await savedModel(page))!.views[0].nodes[1].ports ?? [],
      ).toHaveLength(0);
      await page.screenshot({ path: info.outputPath("point.png") });
      if (mode === "guided") await page.mouse.click(point.x, point.y);
      else await page.mouse.up();
    } else await page.touchscreen.tap(point.x, point.y);
    await expect(
      page.getByRole("region", { name: "Choose relationship" }),
    ).toBeVisible();
    if (preview)
      await expect(
        page.locator(".relationship-preview .vue-flow__edge-path"),
      ).toHaveAttribute("d", preview);
    await page.keyboard.press("Escape");
    await expect
      .poll(async () => (await savedModel(page))?.views[0].connections.length)
      .toBe(1);
    const view = (await savedModel(page))!.views[0];
    expect(view.nodes[1].ports).toHaveLength(1);
    const port = view.nodes[1].ports![0];
    expect(port.side).toBe("top");
    expect(port.offset).toBeCloseTo(0.25, 1);
    expect(view.connections[0].routing?.target).toEqual({
      mode: "port",
      portId: port.id,
    });
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect
      .poll(async () => (await savedModel(page))?.views[0].connections.length)
      .toBe(0);
    expect(
      (await savedModel(page))!.views[0].nodes[1].ports ?? [],
    ).toHaveLength(0);
  });
}

for (const placement of ["midpoint", "interior", "existing point"]) {
  test("drop on " + placement, async ({ page }, info) => {
    test.skip(info.project.name === "mobile", "Mouse drag");
    const existing = placement === "existing point";
    const { source, target } = await setup(page, existing);
    await source.hover();
    await source.locator(".port-source-right").hover();
    await page.mouse.down();
    const box = (await target.boundingBox())!;
    await page.mouse.move(
      box.x + box.width * (existing ? 0.25 : 0.5) + 2,
      box.y + (placement === "interior" ? box.height / 2 : 2),
      { steps: 6 },
    );
    await page.mouse.up();
    await expect(
      page.getByRole("region", { name: "Choose relationship" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect
      .poll(
        async () =>
          (await savedModel(page))?.views[0].connections[0]?.routing?.target,
      )
      .toEqual(
        existing
          ? { mode: "port", portId: "in" }
          : placement === "midpoint"
            ? { mode: "side", side: "top" }
            : { mode: "auto" },
      );
    expect(
      (await savedModel(page))!.views[0].nodes[1].ports ?? [],
    ).toHaveLength(existing ? 1 : 0);
  });
}
