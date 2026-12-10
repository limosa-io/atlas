import { test, expect, type Locator } from "@playwright/test";
async function rightClick(
  target: Locator,
  point = { clientX: 300, clientY: 300 },
) {
  await target.evaluate(
    (element, position) =>
      element.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          ...position,
        }),
      ),
    point,
  );
}
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await expect(
    page.getByText("Saved on this device", { exact: true }).first(),
  ).toBeVisible();
});
test("right-click targets an object; removal is undoable and keeps the model concept", async ({
  page,
}) => {
  const node = page.locator(".vue-flow__node").first();
  await rightClick(node, { clientX: 350, clientY: 250 });
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Duplicate occurrence", exact: true }),
  ).toBeVisible();
  await page.getByRole("menuitem", { name: /^Remove from view/ }).click();
  await expect(page.locator(".archi-node")).toHaveCount(8);
  await expect(page.locator(".element-row")).toHaveCount(9);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
});
test("keyboard menu navigation restores focus and does not nudge objects", async ({
  page,
}) => {
  const node = page.locator(".vue-flow__node").first();
  await node.focus();
  const before = await node.getAttribute("style");
  await node.press("Shift+F10");
  await expect(
    page.getByRole("menuitem", { name: "Properties", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("End");
  await expect(
    page.getByRole("menuitem", { name: "Delete from model…", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: "Rename", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(node).toBeFocused();
  expect(await node.getAttribute("style")).toBe(before);
});
test("canvas actions work by tap and menus stay within the viewport", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Canvas actions" }).click();
  await expect(
    page.getByRole("menuitem", { name: "Paste here" }),
  ).toHaveAttribute("aria-disabled", "true");
  const box = await page.getByRole("menu").boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  await page.getByRole("menuitem", { name: "Add note", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(10);
});
test("navigator model deletion uses an explicit target and confirmation", async ({
  page,
}, info) => {
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("button", { name: /^Actions for element/ })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Delete from model…" }).click();
  await expect(page.locator(".dialog")).toContainText("relationships");
  await expect(page.locator(".dialog")).toContainText("occurrences across");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page
    .locator(".dialog")
    .getByRole("button", { name: "Delete from model", exact: true })
    .click();
  await expect(page.locator(".element-row")).toHaveCount(8);
});
test("right-click preserves the full node and connection selection", async ({
  page,
}) => {
  await page.locator(".canvas-pane").focus();
  await page.keyboard.press("Control+a");
  await rightClick(page.locator(".vue-flow__node").first());
  await expect(
    page.getByRole("menuitem", { name: "Delete from model…" }),
  ).toHaveCount(0);
  await page.getByRole("menuitem", { name: /^Remove from view/ }).click();
  await expect(page.locator(".archi-node")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
});
test("native text context menu is not intercepted and navigator view duplication works", async ({
  page,
}, info) => {
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Open navigation" }).click();
  await rightClick(page.getByLabel("Search elements"));
  await expect(page.getByRole("menu")).toHaveCount(0);
  const before = await page.locator(".view-row").count();
  await page
    .getByRole("button", { name: /^Actions for view/ })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Duplicate view" }).click();
  await expect(page.locator(".view-row")).toHaveCount(before + 1);
});

test("paste here uses diagram coordinates and preserves the source after viewport changes", async ({
  page,
}) => {
  const node = page.locator(".vue-flow__node").first();
  await rightClick(node);
  await page.getByRole("menuitem", { name: "Copy", exact: true }).click();
  const flow = page.locator(".vue-flow__pane");
  await flow.dispatchEvent("wheel", {
    deltaY: -120,
    clientX: 250,
    clientY: 350,
  });
  const viewport = page.viewportSize()!;
  const point = {
    clientX: Math.round(viewport.width * 0.6),
    clientY: Math.round(viewport.height * 0.65),
  };
  await rightClick(flow, point);
  await page.getByRole("menuitem", { name: "Paste here" }).click();
  await expect(page.locator(".archi-node")).toHaveCount(10);
  const pasted = page.locator(".vue-flow__node").last();
  await expect
    .poll(async () => Math.abs((await pasted.boundingBox())!.x - point.clientX))
    .toBeLessThan(7);
  await expect
    .poll(async () => Math.abs((await pasted.boundingBox())!.y - point.clientY))
    .toBeLessThan(7);
  await expect(page.locator(".element-row")).toHaveCount(9);
});

test("connection menus target routing and removal without deleting model elements", async ({
  page,
}) => {
  const edge = page.locator(".vue-flow__edge").first();
  const count = await page.locator(".vue-flow__edge").count();
  await rightClick(edge);
  await expect(page.getByRole("menuitem", { name: "Routing…" })).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Copy", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("menuitem", { name: /^Remove from view/ }).click();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(count - 1);
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(count);
});
