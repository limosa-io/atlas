import {savedDocument} from "./recovery";
import { test, expect, type Page } from "@playwright/test";
import { savedModel } from "./recovery";
import { projectAction } from "./project-menu";
import { readFileSync } from "node:fs";

async function openNavigation(page: Page) {
  if (
    page.viewportSize()!.width <= 1100 &&
    !(await page.getByLabel("Model navigation").isVisible())
  )
    await page.getByRole("button", { name: "Open navigation" }).click();
}
async function create(page: Page) {
  await page.goto("/");
  await openNavigation(page);
  await page.getByRole("button", { name: "Add view", exact: true }).click();
  await page.getByLabel("Notation").selectOption("bpmn");
  await page
    .getByRole("dialog")
    .getByLabel("View name", { exact: true })
    .fill("Order review");
  await page.getByRole("button", { name: "Create view", exact: true }).click();
  await expect(page.locator(".bpmn-surface .djs-shape")).toHaveCount(1);
}
test("create, connect, edit, undo and recover a process", async ({
  page,
}, info) => {
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined }),
  );
  await create(page);
  const shapes = page.locator(".bpmn-surface .djs-shape:not(.djs-label)");
  await shapes.first().click();
  await page
    .getByRole("button", { name: "Add connected element to the right" })
    .click();
  await page
    .getByRole("button", { name: "Create connection", exact: true })
    .click();
  await expect(shapes).toHaveCount(2);
  await expect(page.locator(".djs-connection")).toHaveCount(1);
  await page.screenshot({
    path: "test-results/bpmn-" + info.project.name + ".png",
  });
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Open properties" }).click();
  const name = page
    .getByLabel("BPMN properties")
    .getByLabel("Name", { exact: true });
  await name.fill("Verify address");
  await name.press("Enter");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await expect(page.locator(".bpmn-surface")).toContainText("Verify address");
  await page.keyboard.press("Control+z");
  await expect(page.locator(".bpmn-surface")).not.toContainText(
    "Verify address",
  );
  await expect(shapes).toHaveCount(2);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page.locator(".bpmn-surface")).toContainText("Verify address");
  await expect
    .poll(async () =>
      Buffer.from(
        await savedDocument(page,0),
        "base64",
      ).toString(),
    )
    .toContain("Verify address");
  await page.reload();
  await expect(page.locator(".bpmn-surface")).toContainText("Verify address");
  await projectAction(page, "Export");
  await expect(page.getByLabel("File format")).toHaveValue("bpmn");
  const downloading = page.waitForEvent("download");
  await page.getByText("Download export").click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe("Order review.bpmn");
  expect(readFileSync(await file.path(), "utf8")).toContain("Verify address");
  await openNavigation(page);
  await page.getByRole("button", { name: /^Service landscape/ }).click();
  await expect(page.locator(".vue-flow__node").first()).toBeVisible();
  await openNavigation(page);
  await page.getByRole("button", { name: "Order review BPMN" }).click();
  await expect(page.locator(".bpmn-surface")).toContainText("Verify address");
});
test("place, move and delete BPMN shapes with Atlas history", async ({
  page,
}, info) => {
  await create(page);
  const pane = page.locator(".bpmn-surface");
  const shapes = pane.locator(".djs-shape:not(.djs-label)");
  await openNavigation(page);
  const task = page.getByRole("button", { name: "Task", exact: true });
  const mobile = info.project.name === "mobile";
  if (mobile) await task.tap();
  else await task.click();
  const point = { x: 212, y: 330 };
  if (mobile) await pane.tap({ position: point });
  else await pane.click({ position: point });
  await expect(shapes).toHaveCount(2);
  await page.keyboard.press("Escape");
  if (!mobile) {
    const shape = shapes.last();
    const before = (await shape.boundingBox())!;
    await page.mouse.move(before.x + 20, before.y + 20);
    await page.mouse.down();
    await page.mouse.move(before.x + 135, before.y + 70, { steps: 10 });
    await page.mouse.up();
    await expect
      .poll(async () => (await shape.boundingBox())!.x)
      .toBeGreaterThan(before.x + 70);
  }
  // Moving a shape can already select it. A second click deselects it.
  if (
    !(await shapes
      .last()
      .evaluate((node) => node.classList.contains("selected")))
  )
    await shapes.last().click();
  if (mobile)
    await page.getByRole("button", { name: "Open properties" }).click();
  await page.getByRole("button", { name: "Delete selection" }).click();
  await expect(shapes).toHaveCount(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(shapes).toHaveCount(2);
});
test("edit an imported process and retain the original", async ({
  page,
}, info) => {
  await page.goto("/");
  await page
    .getByLabel("Import model file")
    .setInputFiles("fixtures/bizzdesign/review.bpmn");
  await page.getByRole("button", { name: "Attach and edit" }).click();
  await page.locator(".bpmn-surface .djs-shape").first().click();
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Open properties" }).click();
  const documentation = page
    .getByLabel("BPMN properties")
    .getByLabel("Documentation");
  await documentation.fill("Check availability");
  await documentation.blur();
  await expect
    .poll(async () =>
      Buffer.from(
        await savedDocument(page,0),
        "base64",
      ).toString(),
    )
    .toContain("Check availability");
  expect((await savedModel(page))?.references?.[0].data).toEqual(
    readFileSync("fixtures/bizzdesign/review.bpmn").toString("base64"),
  );
});
test("manage process views from the workspace", async ({ page }) => {
  await create(page);
  await openNavigation(page);
  await page
    .getByRole("button", { name: "Actions for view Order review" })
    .click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("View name").fill("Fulfilment");
  await dialog.getByRole("button", { name: "Rename" }).click();
  const actions = page.getByRole("button", {
    name: "Actions for view Fulfilment",
    exact: true,
  });
  await actions.click();
  await page.getByRole("menuitem", { name: "Duplicate view" }).click();
  await expect(
    page.getByRole("button", { name: "Fulfilment copy BPMN" }),
  ).toBeVisible();
  await actions.click();
  await page.getByRole("menuitem", { name: /Delete view/ }).click();
  await dialog.getByRole("button", { name: "Delete view" }).click();
  await expect(page.getByLabel("BPMN editor")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByLabel("BPMN editor")).toBeVisible();
});

test("drag an Atlas arrow to an existing BPMN task and adjust the saved route", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop pointer gesture");
  await create(page);
  const pane = page.locator(".bpmn-surface"),
    shapes = pane.locator(".djs-shape:not(.djs-label)");
  await page.getByRole("button", { name: "Task", exact: true }).click();
  await pane.click({ position: { x: 490, y: 198 } });
  await expect(shapes).toHaveCount(2);
  await page.keyboard.press("Escape");
  await shapes.first().click();
  const arrow = page.getByRole("button", {
    name: "Add connected element to the right",
  });
  const a = (await arrow.boundingBox())!,
    b = (await shapes.last().boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
  await expect(pane.locator(".process-preview polyline")).toHaveAttribute(
    "points",
    /156,198.*440,198/,
  );
  await page.mouse.up();
  await expect(pane.locator(".djs-connection")).toHaveCount(1);
  const inspector = page.getByLabel("Connector routing");
  await expect(inspector.getByLabel("Routing mode")).toHaveValue("automatic");
  const segment = page.getByRole("button", {
    name: "Move segment 1",
    exact: true,
  });
  await expect(segment).toBeVisible();
  const grip = (await segment.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 90, { steps: 6 });
  await page.mouse.up();
  await expect(inspector.getByLabel("Routing mode")).toHaveValue("guided");
  const route = async () =>
    Object.values(
      (await savedModel(page))?.references?.[0]?.bpmnRoutes ?? {},
    )[0] as { mode: string; points: unknown[] } | undefined;
  await expect.poll(async () => (await route())?.mode).toBe("guided");
  await page.getByRole("button", { name: "Reroute view" }).click();
  await expect.poll(async () => (await route())?.mode).toBe("automatic");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await route())?.mode).toBe("guided");
  await page.reload();
  await expect(pane.locator(".djs-connection")).toHaveCount(1);
  const xml = Buffer.from(
    await savedDocument(page,0),
    "base64",
  ).toString();
  expect(xml.match(/<di:waypoint/g)?.length).toBeGreaterThan(2);
});
test("use Connect, adjust an endpoint and lay out a process", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop layout toolbar");
  await create(page);
  const pane = page.locator(".bpmn-surface"),
    shapes = pane.locator(".djs-shape:not(.djs-label)");
  await page.getByRole("button", { name: "Task", exact: true }).click();
  await pane.click({ position: { x: 450, y: 198 } });
  await expect(shapes).toHaveCount(2);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await shapes.first().click();
  await shapes.last().click();
  const end = page.getByRole("button", {
    name: "Move target connection point",
  });
  await expect(end).toBeVisible();
  const a = (await end.boundingBox())!,
    b = (await shapes.last().boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 3, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByLabel("Target attachment")).toHaveValue(/^top-/);
  await page.getByRole("button", { name: "Auto layout", exact: true }).click();
  await expect
    .poll(async () => (await shapes.last().boundingBox())!.x)
    .not.toBe(b.x);
  await expect(pane.locator(".djs-connection")).toHaveCount(1);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("add and connect BPMN steps from the canvas menu", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop context menu");
  await create(page);
  const pane = page.locator(".bpmn-surface"),
    shapes = pane.locator(".djs-shape:not(.djs-label)");
  await pane.click({ button: "right", position: { x: 400, y: 310 } });
  await page.getByRole("menuitem", { name: "Add element…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Element name").fill("Assess request");
  await dialog
    .getByRole("button", { name: "Add element", exact: true })
    .click();
  await expect(shapes).toHaveCount(2);
  await shapes.last().click({ button: "right" });
  await page
    .getByRole("menuitem", { name: "Create connected element…" })
    .click();
  await dialog.getByRole("radio", { name: "End event" }).check();
  await dialog.getByRole("button", { name: "Create connection" }).click();
  await expect(shapes).toHaveCount(3);
  await expect(pane.locator(".djs-connection")).toHaveCount(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(shapes).toHaveCount(2);
  await expect(pane.locator(".djs-connection")).toHaveCount(0);
});
test("keep the BPMN type picker inside the screen", async ({ page }, info) => {
  await create(page);
  const pane = page.locator(".bpmn-surface");
  await pane.locator(".djs-shape").first().click();
  await page
    .getByRole("button", { name: "Add connected element to the right" })
    .click();
  await page
    .getByRole("button", { name: "Create connection", exact: true })
    .click();
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Open properties" }).click();
  await page.getByRole("button", { name: "Change type", exact: true }).click();
  const popup = page.locator(".djs-popup");
  await expect(popup).toBeVisible();
  const box = (await popup.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await popup.getByText("User task", { exact: true }).click();
  await expect
    .poll(async () =>
      Buffer.from(
        await savedDocument(page,0),
        "base64",
      ).toString(),
    )
    .toContain("bpmn:userTask");
});

test("BPMN colours and gateway tips on reroute", async ({ page }, info) => {
  await page.goto("/");
  await page
    .getByLabel("Import model file")
    .setInputFiles("fixtures/branching.bpmn");
  await page.getByRole("button", { name: "Attach and edit" }).click();
  const pane = page.locator(".bpmn-surface");
  const visual = (id: string) =>
    pane.locator(`[data-element-id="${id}"] .djs-visual`).first();
  await expect(visual("Choice").locator("polygon")).toHaveCSS(
    "fill",
    "rgb(255, 237, 188)",
  );
  await expect(visual("Approve").locator("rect").first()).toHaveCSS(
    "fill",
    "rgb(225, 239, 255)",
  );
  if (info.project.name === "desktop") {
    await page.getByRole("button", { name: "Reroute view" }).click();
    const routes = async () =>
      (await savedModel(page))?.references?.[0]?.bpmnRoutes;
    await expect
      .poll(async () => (await routes())?.ToApprove_di?.resolved?.[0])
      .toEqual({ x: 380, y: 200 });
    const result = await routes();
    expect(result?.ToChoice_di?.resolved?.at(-1)).toEqual({ x: 330, y: 200 });
    expect(result?.ToReturn_di?.resolved?.[0]).toEqual({ x: 355, y: 175 });
    expect(JSON.stringify(result)).not.toContain("gateway-");
    const xml = Buffer.from(
      await savedDocument(page,0),
      "base64",
    ).toString();
    expect(xml).toContain('waypoint x="380" y="200"');
    expect(xml).not.toMatch(/bioc:|color:background-color/);
    await page.reload();
    await expect(visual("Choice").locator("polygon")).toHaveCSS(
      "fill",
      "rgb(255, 237, 188)",
    );
  }
  await pane.screenshot({
    path: "test-results/branch-" + info.project.name + ".png",
  });
});

test("an edit preserves extension data, imported colours and untouched waypoints", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "XML round trip");
  const source = readFileSync("fixtures/branching.bpmn", "utf8")
    .replace(
      "<definitions ",
      '<definitions xmlns:vendor="urn:vendor" xmlns:bioc="http://bpmn.io/schema/bpmn/biocolor/1.0" ',
    )
    .replace(
      'name="Review order"/>',
      'name="Review order"><extensionElements><vendor:flag enabled="true"/></extensionElements></userTask>',
    )
    .replace('id="Review_di"', 'id="Review_di" bioc:fill="#ffeedd"');
  await page.goto("/");
  await page
    .getByLabel("Import model file")
    .setInputFiles({
      name: "vendor.bpmn",
      buffer: Buffer.from(source),
      mimeType: "application/xml",
    });
  await page.getByRole("button", { name: "Attach and edit" }).click();
  const task = page.locator('.bpmn-surface [data-element-id="Review"]');
  await expect(task.locator("rect")).toHaveCSS("fill", "rgb(255, 238, 221)");
  await task.click();
  const input = page
    .getByLabel("BPMN properties")
    .getByLabel("Name", { exact: true });
  await input.fill("Check & approve");
  await input.press("Enter");
  const edited = async () =>
    Buffer.from(
      await savedDocument(page,0),
      "base64",
    ).toString();
  await expect.poll(edited).toContain("Check &amp; approve");
  expect(await edited()).toContain('<vendor:flag enabled="true"');
  expect(await edited()).toContain('<di:waypoint x="367" y="212"');
});
