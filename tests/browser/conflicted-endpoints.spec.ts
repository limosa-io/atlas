import { test, expect } from "@playwright/test";
import { fixture } from "../../fixtures/routing.js";

test("recovered red routes stay attached after a pointer drag", async ({
  page,
}, info) => {
  const model = fixture();
  const view = model.views[0];
  view.nodes[0].y = 240;
  view.connections[0].routing = {
    mode: "guided",
    style: "orthogonal",
    points: [{ id: "blocked", x: 280, y: 130 }],
    status: "conflict",
    message: "A routing point is inside a shape or its clearance.",
    resolved: [
      { x: 100, y: 140 },
      { x: 180, y: 140 },
      { x: 180, y: 20 },
      { x: 420, y: 20 },
      { x: 420, y: 140 },
      { x: 500, y: 140 },
    ],
  };
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.evaluate(async (model) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("archimate-ai", 1);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction("recovery", "readwrite");
      t.objectStore("recovery").put(
        { model, viewId: "view", cloud: null, dirty: false },
        "active",
      );
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
    db.close();
    localStorage.setItem("atlas-theme", "dark");
  }, model);
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(3);
  const dismiss = page.getByRole("button", { name: "Dismiss MCP message" });
  if (await dismiss.isVisible()) await dismiss.click();
  const edge = page.locator(".vue-flow__edge-path#c");
  await expect(edge).toHaveCSS("stroke", "rgb(167, 53, 53)");
  const attached = () =>
    page.evaluate(() => {
      const path = document.querySelector<SVGPathElement>(
        ".vue-flow__edge-path#c",
      )!;
      return ["a", "b"].every((id, i) => {
        const rect = document
          .querySelector(`.vue-flow__node[data-id="${id}"]`)!
          .getBoundingClientRect();
        const p = path
          .getPointAtLength(i ? path.getTotalLength() : 0)
          .matrixTransform(path.getScreenCTM()!);
        return (
          p.x >= rect.left - 2 &&
          p.x <= rect.right + 2 &&
          p.y >= rect.top - 2 &&
          p.y <= rect.bottom + 2 &&
          Math.min(
            Math.abs(p.x - rect.left),
            Math.abs(p.x - rect.right),
            Math.abs(p.y - rect.top),
            Math.abs(p.y - rect.bottom),
          ) < 2
        );
      });
    });
  await expect.poll(attached).toBe(true);
  const before = await edge.getAttribute("d");
  const box = await page.locator('.vue-flow__node[data-id="a"]').boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    box!.x + box!.width / 2 + 35,
    box!.y + box!.height / 2 + 45,
    { steps: 10 },
  );
  await page.mouse.up();
  await expect(edge).not.toHaveAttribute("d", before!);
  await expect.poll(attached).toBe(true);
  // A failed solve now builds a fresh orthogonal route, not stale diagonal tails.
  const path = await edge.getAttribute("d");
  const coords = [...path!.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
  }));
  expect(coords.length).toBeGreaterThanOrEqual(2);
  expect(
    coords.slice(1).every((p, i) => p.x === coords[i].x || p.y === coords[i].y),
  ).toBe(true);
  await expect(edge).toHaveCSS("stroke", "rgb(167, 53, 53)");
  await page.screenshot({
    path: `test-results/conflicted-endpoints-${info.project.name}.png`,
    fullPage: true,
  });
});
