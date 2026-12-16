import {savedDocument} from "./recovery";
import { test, expect, type Page, type Locator } from "@playwright/test";
import { savedModel } from "./recovery";

async function hoverChoices(page: Page, arrow: Locator, target: string) {
  await arrow.hover();
  const panel = page.getByRole("group", { name: "Quick add", exact: true });
  await expect(panel.getByRole("button", { name: /^Add / })).toHaveCount(3);
  const choice = panel.getByRole("button", {
    name: "Add " + target,
    exact: true,
  });
  await expect(choice).toBeVisible();
  const b = (await choice.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 18 });
  await expect(choice).toBeVisible();
  await page.screenshot({ path: "/tmp/choices-" + target + ".png" });
  await choice.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(panel).toBeHidden();
}
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "Hover requires a mouse");
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
});
test("hover suggestions add a permitted ArchiMate element and relationship in one undo", async ({
  page,
}) => {
  const source = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Customer portal" });
  await source.hover();
  const arrow = source.getByRole("button", {
    name: "Add connected element to the right",
  });
  await arrow.hover();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: "Quick add" })).toBeHidden();
  await source.hover();
  await hoverChoices(page, arrow, "Application Function");
  await expect(page.locator(".archi-node")).toHaveCount(10);
  await expect
    .poll(async () => {
      const m = await savedModel(page);
      const newId = m?.elements.find(
        (e) => e.labels.en === "New application function",
      )?.id;
      return m?.relationships.find((r) => r.target === newId)?.type;
    })
    .toBe("Assignment");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
});
test("BPMN hover works without selection and reverses the flow from an end event", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Add view", exact: true }).click();
  await page.getByLabel("Notation").selectOption("bpmn");
  await page.getByRole("button", { name: "Create view", exact: true }).click();
  const pane = page.locator(".bpmn-surface"),
    shapes = pane.locator(".djs-shape:not(.djs-label)");
  await shapes.first().hover();
  await hoverChoices(
    page,
    pane.getByRole("button", { name: "Add connected element to the right" }),
    "End event",
  );
  await expect(shapes).toHaveCount(2);
  await hoverChoices(
    page,
    pane.getByRole("button", { name: "Add connected element below" }),
    "Task",
  );
  await expect(shapes).toHaveCount(3);
  await expect(pane.locator(".djs-connection")).toHaveCount(2);
  const end = await shapes.nth(1).getAttribute("data-element-id");
  await expect
    .poll(
      async () =>
        Buffer.from(
          await savedDocument(page,0),
          "base64",
        )
          .toString()
          .split('targetRef="' + end + '"').length,
    )
    .toBe(3);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(shapes).toHaveCount(2);
});
test("keyboard choices dismiss without moving the selected component", async ({
  page,
}) => {
  const source = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Customer portal" });
  await source.click();
  const arrow = source.getByRole("button", {
    name: "Add connected element above",
  });
  const before = await source.boundingBox();
  await arrow.focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("group", { name: "Quick add" }).getByRole("button").first(),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(arrow).toBeFocused();
  await expect(page.getByRole("group", { name: "Quick add" })).toHaveCount(0);
  expect(await source.boundingBox()).toEqual(before);
});
test("a narrow mouse viewport keeps the arrow clickable while choices are open", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Fit diagram", exact: true }).click();
  const source = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Customer portal" });
  await source.click();
  const arrow = source.getByRole("button", {
    name: "Add connected element to the right",
  });
  await arrow.hover();
  const panel = page.getByRole("group", { name: "Quick add", exact: true });
  await expect(panel).toBeVisible();
  const a = (await arrow.boundingBox())!,
    b = (await panel.boundingBox())!;
  expect(
    b.y + b.height <= a.y + 2 ||
      b.y >= a.y + a.height - 2 ||
      b.x + b.width <= a.x + 2 ||
      b.x >= a.x + a.width - 2,
  ).toBe(true);
  await arrow.click();
  await expect(
    page.getByRole("heading", { name: "Create and connect", exact: true }),
  ).toBeVisible();
});

for (const notation of ["ArchiMate", "BPMN"]) {
  test(`Other opens the full ${notation} chooser without creating a component`, async ({
    page,
  }) => {
    const bpm = notation === "BPMN";
    if (bpm) {
      await page.getByRole("button", { name: "Add view", exact: true }).click();
      await page.getByLabel("Notation").selectOption("bpmn");
      await page
        .getByRole("button", { name: "Create view", exact: true })
        .click();
    }
    const nodes = page.locator(
      bpm ? ".bpmn-surface .djs-shape" : ".archi-node",
    );
    const source = bpm
      ? nodes.first()
      : nodes.filter({ hasText: "Customer portal" });
    await source.hover();
    await page
      .getByRole("button", { name: "Add connected element to the right" })
      .hover();
    const panel = page.getByRole("group", { name: "Quick add" });
    const other = panel.getByRole("button", { name: "Other…", exact: true });
    const box = (await other.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
      steps: 18,
    });
    await other.click();
    await expect(panel).toBeHidden();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Create and connect" }),
    ).toBeVisible();
    if (!bpm) await expect(dialog).toContainText("Add to the right of");
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(nodes).toHaveCount(bpm ? 1 : 9);
  });
}
