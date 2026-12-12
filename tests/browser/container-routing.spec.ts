import { test, expect } from "@playwright/test";
import { fanFixture } from "../../fixtures/fan-routing.js";
import { loadModel, savedModel } from "./recovery";

test("container and child connectors meet their own visible borders", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const model = fanFixture();
  const view = model.views[0];
  const [parent, child, left, right] = view.nodes;
  Object.assign(parent, { x: 60, y: 30, width: 400, height: 220 });
  Object.assign(child, { parentId: parent.id, x: 140, y: 65 });
  Object.assign(left, { x: 40, y: 420 });
  Object.assign(right, { x: 400, y: 420 });
  view.connections.shift();
  model.relationships.shift();
  view.connections[0].source = child.id;
  model.relationships[0].source = child.elementId!;
  for (const c of view.connections)
    c.routing!.source = { mode: "side", side: "bottom" };
  await loadModel(page, model);
  await expect(page.locator(".archi-node")).toHaveCount(4);
  const figure = (id: string) =>
    page.locator(`.vue-flow__node[data-id="${id}"] .node-figure`);
  const edge = (id: string) => page.locator(`.vue-flow__edge[data-id="${id}"]`);
  for (const [i, node] of [child, parent].entries()) {
    const path = edge(view.connections[i].id).locator(".vue-flow__edge-path");
    await expect(path).toHaveAttribute("d", /^M/);
    await expect
      .poll(async () => {
        const box = (await figure(node.id).boundingBox())!;
        const start = await path.evaluate((el) => {
          const line = el as SVGPathElement;
          return line.getPointAtLength(0).matrixTransform(line.getScreenCTM()!)
            .y;
        });
        return Math.abs(start - box.y - box.height);
      })
      .toBeLessThan(1);
  }
  await edge(view.connections[0].id).dispatchEvent("click");
  await page
    .getByRole("button", {
      name: "Move connection points on canvas",
      exact: true,
    })
    .click();
  const source = page.getByRole("button", {
    name: "Move source connection point",
    exact: true,
  });
  await expect(source).toBeVisible();
  const start = (await source.boundingBox())!;
  const box = (await figure(child.id).boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height + 4, {
    steps: 10,
  });
  await expect(page.locator(".endpoint-drop")).toBeVisible();
  await page.mouse.up();
  await expect
    .poll(
      async () =>
        (await savedModel(page))?.views[0].nodes.find((n) => n.id === child.id)
          ?.ports?.[0]?.side,
    )
    .toBe("bottom");
  expect((await savedModel(page))!.views[0].connections[0].source).toBe(
    child.id,
  );
});
