import {savedDocument} from "./recovery";
import { test, expect, type Page } from "@playwright/test";
import { sampleModel } from "../../packages/core/src/sample.js";
import { newDecision } from "../../packages/adapters/src/dmn.js";
import { newProcess } from "../../packages/adapters/src/bpmn.js";
import { loadModel, savedModel } from "./recovery";
import { projectAction } from "./project-menu";
import { readFileSync } from "node:fs";
async function start(page: Page, notation: string) {
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined }),
  );
  await page.goto("/");
  if (page.viewportSize()!.width <= 1100)
    await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Add view", exact: true }).click();
  await page.getByLabel("Notation").selectOption(notation);
  await page
    .getByRole("dialog")
    .getByLabel("View name", { exact: true })
    .fill("Eligibility");
  await page.getByRole("button", { name: "Create view", exact: true }).click();
}
async function downloadXml(page: Page) {
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download export", exact: true })
    .click();
  const file = await pending;
  return readFileSync(await file.path(), "utf8");
}
test("create and reopen a DMN table", async ({ page }, info) => {
  await start(page, "dmn");
  await expect(page.locator(".decision-host .djs-shape").first()).toBeVisible();
  const select = page.getByLabel("Decision view", { exact: true });
  await select.selectOption({ label: "Eligibility" });
  await expect(page.locator(".decision-host table").first()).toBeVisible();
  await page.getByText("Unique", { exact: true }).click();
  await page.getByText("First", { exact: true }).click();
  await expect
    .poll(async () => (await savedModel(page))?.references?.at(-1)?.content?.parts.find(p=>p.type==="decisionTable")?.attributes.find(a=>a.name==="hitPolicy")?.value==="FIRST")
    .toBeTruthy();
  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(
      page.getByRole("button", { name: "Close navigation" }),
    ).toBeVisible();
  }
  await page.reload();
  await expect(page.locator(".decision-host .djs-shape").first()).toBeVisible();
  await projectAction(page, "Export");
  await expect(page.getByLabel("File format")).toHaveValue("dmn");
  const xml = await downloadXml(page);
  expect(xml).toContain('hitPolicy="FIRST"');
  await page.getByLabel("Import model file").setInputFiles({
    name: "rules.dmn",
    mimeType: "application/xml",
    buffer: Buffer.from(xml),
  });
  await page.getByRole("button", { name: "Open as new local project" }).click();
  await expect(page.locator(".decision-host .djs-shape").first()).toBeVisible();
  await select.selectOption({ label: "Eligibility" });
  await expect(page.getByText("First", { exact: true })).toBeVisible();
});
test("UML class shares the interactive canvas", async ({ page }, info) => {
  await start(page, "uml");
  const add = page.getByRole("button", { name: "Class", exact: true });
  if (!(await add.isVisible()) && info.project.name === "mobile")
    await page.getByRole("button", { name: "Open navigation" }).click();
  await add.click();
  const node = page
    .locator(".archi-node")
    .filter({ hasText: /class/i })
    .first();
  await expect(node).toBeVisible();
  const attributes = page.getByLabel("Attributes", { exact: true });
  await attributes.fill("credit : Integer");
  await attributes.blur();
  await expect(node).toContainText("credit");
  await expect
    .poll(
      async () =>
        (await savedModel(page))?.elements.at(-1)?.properties.Attributes,
    )
    .toBe("credit : Integer");

  await page.reload();
  await expect(
    page.locator(".archi-node").filter({ hasText: "credit" }),
  ).toHaveCount(1);
  await expect
    .poll(async () => (await savedModel(page))?.views.at(-1)?.notation)
    .toBe("uml");
  await projectAction(page, "Export");
  await expect(page.getByLabel("File format")).toHaveValue("uml");
  await page.getByLabel(/I understand that this export/).check();
  const xml = await downloadXml(page);
  expect(xml).toContain("ownedAttribute");
  await page.getByLabel("Import model file").setInputFiles({
    name: "design.xmi",
    mimeType: "application/xml",
    buffer: Buffer.from(xml),
  });
  await page.getByText("Open imported model").click();
  await expect(
    page.locator(".archi-node").filter({ hasText: "credit" }),
  ).toHaveCount(1);
  await expect
    .poll(async () => (await savedModel(page))?.source?.format)
    .toBe("uml");
});
test("native recovery via the default package review preserves bytes", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined }),
  );
  await page.goto("/");
  await page
    .getByLabel("Import model file")
    .setInputFiles("fixtures/bizzdesign/orders.xma");
  await page.getByText("Preview editable import").click();
  await page.getByText("Compare diagrams and improve layout").click();
  await expect(
    page.getByRole("img", { name: "Approximate diagram layout" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Proposed layout" }),
  ).toBeVisible();
  await page.getByText("Open imported model").click();
  await projectAction(page, "Export");
  await expect(page.getByLabel("Package action")).toHaveValue("update");
  const download = page.waitForEvent("download");
  await page.getByText("Save package .xma", { exact: true }).click();
  expect(readFileSync(await (await download).path())).toEqual(
    readFileSync("fixtures/bizzdesign/orders.xma"),
  );
});
for (const [notation, concept] of [
  ["uml", "Class"],
  ["generic", "Person"],
]) {
  test(
    notation + " supports pointer edits, routed connections and undo",
    async ({ page }, info) => {
      test.skip(info.project.name !== "desktop", "Desktop pointer controls");
      await page.emulateMedia({ colorScheme: "dark" });
      await start(page, notation);
      const add = page.getByRole("button", { name: concept, exact: true });
      await add.click();
      const nodes = page.locator(".vue-flow__node-archimate");
      await expect(nodes).toHaveCount(1);
      await add.click();
      await expect(nodes).toHaveCount(2);
      const view = async () => (await savedModel(page))?.views.at(-1);
      await expect.poll(async () => (await view())?.nodes.length).toBe(2);
      const first = (await view())!.nodes[0];
      const move = async (selector: string, dx: number, dy: number) => {
        const handle = nodes.first().locator(selector);
        await expect(handle).toBeVisible();
        const rect = (await handle.boundingBox())!;
        const x = rect.x + rect.width / 2,
          y = rect.y + rect.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy, { steps: 10 });
        await page.mouse.up();
      };
      await move(".archi-node", 10, 70);
      await expect
        .poll(async () => (await view())!.nodes[0].y)
        .toBeGreaterThan(first.y);
      await nodes.first().hover();
      await move(".box-resize-handle.bottom.right", 25, 25);
      await expect
        .poll(async () => (await view())!.nodes[0].width)
        .toBeGreaterThan(first.width);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await expect
        .poll(async () => (await view())!.nodes[0].width)
        .toBe(first.width);
      await page.getByRole("button", { name: "Connect", exact: true }).click();
      await nodes.first().click();
      await nodes.last().click();
      const picker = page.getByRole("region", { name: "Choose relationship" });
      await picker.getByRole("button", { name: /^Dependency/ }).click();
      await expect
        .poll(async () => (await savedModel(page))!.relationships.at(-1)?.type)
        .toBe("Dependency");
      await expect(
        page.locator(".vue-flow__edge-path").first(),
      ).toHaveAttribute("d", /L/);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await expect
        .poll(async () => (await savedModel(page))!.relationships.at(-1)?.type)
        .toBe("Association");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await expect.poll(async () => (await view())!.connections.length).toBe(0);
    },
  );
}
test("open a linked business rule task, choose a decision and return to the task", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const m = sampleModel(),
    process = newProcess("Assess"),
    decision = newDecision("Credit policy");
  delete process.content; // Simulate an existing project whose only revision is the imported BPMN.
  process.data = btoa(
    atob(process.data)
      .replaceAll("bpmn:startEvent", "bpmn:businessRuleTask")
      .replace('width="36"', 'width="120"')
      .replace('height="36"', 'height="80"'),
  );
  process.elementIds = [
    m.elements.find((e) => e.labels.en === "Customer portal")!.id,
  ];
  m.references = [process, decision];
  await loadModel(page, m);
  const mobile = info.project.name === "mobile";
  const properties = async () => {
    if (mobile)
      await page
        .getByRole("button", { name: "Open properties", exact: true })
        .click();
  };
  await page
    .locator(".archi-node")
    .filter({ hasText: "Customer portal" })
    .click();
  const open = page.getByRole("button", { name: "Open Assess", exact: true });
  if (mobile && !(await open.isVisible()))
    await page.getByRole("button", { name: "Properties", exact: true }).click();
  await open.click();
  await page
    .locator(".bpmn-surface .djs-shape:not(.djs-label)")
    .first()
    .click();
  const select = page.getByRole("combobox", {
    name: "DMN decision",
    exact: true,
  });
  if (mobile && !(await select.isVisible())) await properties();
  await select.selectOption({ index: 1 });
  await expect
    .poll(
      async () =>
        (await savedModel(page))?.references?.[0].decisionLinks?.[0].document,
    )
    .toBe(decision.id);
  await page
    .getByRole("button", { name: "Open decision", exact: true })
    .click();
  await expect(page.locator(".decision-host table").first()).toBeVisible();
  if (!mobile) {
    await page.getByRole("button", { name: "View DRD" }).click();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Delete");
    await expect(page.getByRole("alert")).toContainText("Unlink this decision");
    await expect(page.locator(".decision-host .djs-shape")).toHaveCount(1);
  }
  await page
    .getByRole("button", { name: "Back to Assess", exact: true })
    .click();
  await expect(page.locator(".bpmn-surface .djs-shape.selected")).toHaveCount(
    1,
  );
  if (mobile && !(await select.isVisible())) await properties();
  await expect(select).toHaveValue("0");
});

// Proprietary package definitions are provided locally by the test operator.
const corpusFile = process.env.ATLAS_BIAN_FILE;
if (corpusFile)
  test("retain the BIAN original across immediate reload of a large import", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "Large repository benchmark");
    test.setTimeout(180000);
    const { createHash } = await import("node:crypto");
    const hash = (path: string) =>
      createHash("sha256").update(readFileSync(path)).digest("hex");
    const expected =
      "f35c96d12d4f282a6dafda9d24b7b81afc321b0b30b84e503440d7c741edc9ef";
    expect(hash(corpusFile)).toBe(expected);
    await page.goto("/");
    await page.getByLabel("Import model file").setInputFiles(corpusFile);
    await page.getByText("Preview editable import").click();
    await page.getByText("Open imported model").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    const rows = page.locator(".workspace-views .view-row");
    await expect(rows).toHaveCount(592, { timeout: 30000 });
    expect(await page.locator(".element-row").count()).toBeLessThan(600);
    // Do not wait for another save or animation before reloading.
    await page.reload();
    await expect(rows).toHaveCount(592, { timeout: 30000 });
    await projectAction(page, "Export");
    const mode = page.getByLabel("Package action");
    await expect(mode).toHaveValue("update", { timeout: 30000 });
    await mode.selectOption("original");
    const pending = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Save package .xmam", exact: true })
      .click();
    expect(hash(await (await pending).path())).toBe(expected);
  });

test("decision table cells, added rules and literal expressions persist", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "XML round trip");
  await start(page, "dmn");
  const select = page.getByLabel("Decision view", { exact: true });
  await select.selectOption({ label: "Eligibility" });
  await page.getByRole("button", { name: "Add rule" }).click();
  const cell = page.getByLabel("Rule 2 column 1");
  await cell.fill("> 42");
  await cell.blur();
  await page.getByRole("button", { name: "View DRD" }).click();
  await page.getByRole("button", { name: "Decision", exact: true }).click();
  await page
    .locator(".decision-host .vue-flow__pane")
    .click({ position: { x: 400, y: 310 } });
  await page.getByRole("button", { name: "Edit logic" }).click();
  const expression = page.getByLabel("Literal expression");
  await expression.fill("amount * 2");
  await expression.blur();
  await expect
    .poll(async () =>
      Buffer.from(
        await savedDocument(page,-1),
        "base64",
      ).toString(),
    )
    .toContain("amount * 2");
  await page.reload();
  await select.selectOption({ label: "Eligibility" });
  await expect(cell).toHaveValue("> 42");
  await select.selectOption({ label: "Decision" });
  await expect(expression).toHaveValue("amount * 2");
});

test("DMN selection, logic, connected creation and properties survive navigation", async ({
  page,
}, info) => {
  await start(page, "dmn");
  const mobile = info.project.name === "mobile";
  const shapes = page.locator(".decision-host .djs-shape");
  const properties = page.getByLabel("DMN properties");
  if (mobile) await shapes.first().tap();
  else await shapes.first().click();
  await expect(shapes.first()).toHaveClass(/selected/);
  if (mobile) await page.getByLabel("Open properties", { exact: true }).click();
  await expect(properties.getByLabel("Name", { exact: true })).toHaveValue(
    "Eligibility",
  );
  await properties.getByRole("button", { name: "Edit logic" }).click();
  await page.getByRole("button", { name: "View DRD" }).click();
  await expect(shapes.first()).toHaveClass(/selected/);
  await page
    .getByRole("button", { name: "Add connected element to the right" })
    .click();
  await page
    .getByRole("button", { name: "Create connection", exact: true })
    .click();
  await expect(shapes).toHaveCount(2);
  await expect(page.locator(".decision-host .djs-connection")).toHaveCount(1);
  await page.screenshot({
    path: "/tmp/atlas-drd-" + info.project.name + ".png",
  });
  if (mobile) await page.getByLabel("Open properties", { exact: true }).click();
  const name = properties.getByLabel("Name", { exact: true });
  await name.fill("Approval");
  await name.press("Enter");
  await expect(shapes.last()).toContainText("Approval");
  if (mobile) await page.getByLabel("Close properties").click();
  await page.keyboard.press("Control+z");
  await expect(shapes.last()).not.toContainText("Approval");
  await page.keyboard.press("Control+y");
  await expect(shapes.last()).toContainText("Approval");
  await expect
    .poll(async () =>
      Object.keys(
        (await savedModel(page))?.references?.at(-1)?.dmnRoutes ?? {},
      ),
    )
    .toHaveLength(1);
  await expect
    .poll(async () =>
      Buffer.from(
        await savedDocument(page,-1),
        "base64",
      ).toString(),
    )
    .toContain("Approval");
  await page.reload();
  await expect(shapes.last()).toContainText("Approval");
});

test("DMN pointer edits, keyboard, clipboard and XML preserve the graph", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop keyboard");
  await start(page, "dmn");
  const pane = page.locator(".decision-host .vue-flow__pane");
  const shapes = page.locator(".decision-host .djs-shape");
  const inspector = page.getByLabel("DMN properties");
  await shapes.first().dblclick();
  await expect(page.locator(".decision-host table")).toBeVisible();
  await page.getByRole("button", { name: "View DRD" }).click();
  await page.getByRole("button", { name: "Input Data", exact: true }).click();
  await pane.click({ position: { x: 270, y: 390 } });
  await expect(shapes).toHaveCount(2);
  const handle = shapes.last().locator('[data-corner="se"]');
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + 45, box.y + 25, { steps: 5 });
  await page.mouse.up();
  await expect(inspector.getByLabel("Width")).toHaveValue("200");
  await page.keyboard.press("F2");
  await page.keyboard.type("Income");
  await page.keyboard.press("Enter");
  await expect(shapes.last()).toContainText("Income");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await shapes.last().click();
  await shapes.first().click();
  const edge = page.locator(".decision-host .djs-connection");
  await expect(edge).toHaveCount(1);
  await expect(inspector).toContainText("Information Requirement");
  await pane.click({ position: { x: 30, y: 30 } });
  await expect(page.locator(".decision-host .selected")).toHaveCount(0);
  const hit = await edge
    .locator("path.hit")
    .evaluate((path: SVGPathElement) => {
      const point = path
        .getPointAtLength(path.getTotalLength() / 2)
        .matrixTransform(path.getScreenCTM()!);
      return { x: point.x, y: point.y };
    });
  await page.mouse.click(hit.x, hit.y);
  await expect(inspector.getByLabel("Source", { exact: true })).toHaveValue(
    "Income",
  );
  await shapes.first().click();
  await shapes.last().click({ modifiers: ["Shift"] });
  await expect(inspector).toContainText("2 selected");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(shapes.first()).toHaveAttribute(
    "transform",
    "translate(190 120)",
  );
  await page.keyboard.press("Control+d");
  await expect(shapes).toHaveCount(4);
  await expect(edge).toHaveCount(2);
  await page.keyboard.press("Delete");
  await expect(shapes).toHaveCount(2);
  await expect(edge).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(shapes).toHaveCount(4);
  await projectAction(page, "Export");
  const xml = await downloadXml(page);
  expect(xml.match(/<requiredInput /g)).toHaveLength(2);
  expect(xml.match(/<decisionTable /g)).toHaveLength(2);
  await page.getByLabel("Import model file").setInputFiles({
    name: "copy.dmn",
    mimeType: "application/xml",
    buffer: Buffer.from(xml),
  });
  await page.getByRole("button", { name: "Open as new local project" }).click();
  await expect(
    page.getByRole("button", { name: "copy.dmn DMN", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Input Data", exact: true }),
  ).toBeVisible();
  await expect(shapes).toHaveCount(4);
  await expect(edge).toHaveCount(2);
  await shapes.first().click({ position: { x: 18, y: 18 } });
  await page.keyboard.press("Control+a");
  await expect(inspector).toContainText("6 selected");
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Delete");
  await expect(shapes).toHaveCount(0);
  await page.keyboard.press("Control+v");
  await expect(shapes).toHaveCount(4);
  await expect(edge).toHaveCount(2);
});

test("DMN rectangle selection, drag connections, routing, reroute and layout", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop controls");
  await start(page, "dmn");
  const pane = page.locator(".decision-host .vue-flow__pane");
  const nodes = page.locator(".decision-host .djs-shape");
  await page
    .getByRole("button", { name: "Business Knowledge Model", exact: true })
    .click();
  await pane.click({ position: { x: 600, y: 160 } });
  await expect(nodes).toHaveCount(2);
  const rect = (await pane.boundingBox())!;
  const drag = async (x: number, y: number, toX: number, toY: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(toX, toY, { steps: 10 });
    await page.mouse.up();
  };
  await page.keyboard.down("Shift");
  await drag(rect.x + 50, rect.y + 50, rect.x + 740, rect.y + 280);
  await page.keyboard.up("Shift");
  await expect(page.locator(".decision-host .djs-shape.selected")).toHaveCount(
    2,
  );
  await drag(rect.x + 270, rect.y + 160, rect.x + 300, rect.y + 230);
  await expect(nodes.first()).toHaveAttribute(
    "transform",
    "translate(210 190)",
  );
  await expect(nodes.last()).toHaveAttribute("transform", "translate(550 195)");
  await nodes.last().click();
  const arrow = page.getByRole("button", {
    name: "Add connected element to the left",
  });
  const a = (await arrow.boundingBox())!,
    b = (await nodes.first().boundingBox())!;
  await drag(
    a.x + a.width / 2,
    a.y + a.height / 2,
    b.x + b.width / 2,
    b.y + b.height / 2,
  );
  await expect(page.getByLabel("DMN properties")).toContainText(
    "Knowledge Requirement",
  );
  const grip = (await page
    .getByRole("button", { name: "Move segment 1", exact: true })
    .boundingBox())!;
  await drag(
    grip.x + grip.width / 2,
    grip.y + grip.height / 2,
    grip.x + grip.width / 2,
    grip.y + 80,
  );
  const mode = page.getByLabel("Routing mode");
  await expect(mode).toHaveValue("guided");
  await page.getByRole("button", { name: "Reroute view" }).click();
  await expect(mode).toHaveValue("automatic");
  const ep = (await page
    .getByRole("button", { name: "Move target connection point" })
    .boundingBox())!;
  await drag(
    ep.x + ep.width / 2,
    ep.y + ep.height / 2,
    b.x + b.width / 2,
    b.y + 2,
  );
  await expect(page.getByLabel("Target attachment")).toHaveValue(/^top-/);
  await page.getByRole("button", { name: "Auto layout", exact: true }).click();
  await expect(nodes.first()).not.toHaveAttribute(
    "transform",
    "translate(210 190)",
  );
  await expect(page.locator(".decision-host .djs-connection")).toHaveCount(1);
});

test("DMN rejects incompatible targets and stores authority requirements", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop palette");
  await start(page, "dmn");
  const nodes = page.locator(".decision-host .djs-shape");
  const pane = page.locator(".decision-host .vue-flow__pane");
  const connect = page.getByRole("button", { name: "Connect", exact: true });
  await page.getByRole("button", { name: "Input Data", exact: true }).click();
  await pane.click({ position: { x: 270, y: 390 } });
  await connect.click();
  await nodes.first().click();
  await nodes.last().click();
  await expect(page.getByRole("alert")).toContainText(
    "Input data cannot receive",
  );
  await expect(page.locator(".decision-host .djs-connection")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Knowledge Source", exact: true })
    .click();
  await pane.click({ position: { x: 580, y: 390 } });
  await expect(nodes).toHaveCount(3);
  await connect.click();
  await nodes.last().click();
  await nodes.first().click();
  await expect(page.getByLabel("DMN properties")).toContainText(
    "Authority Requirement",
  );
  await expect
    .poll(async () =>
      Buffer.from(
        await savedDocument(page,-1),
        "base64",
      ).toString(),
    )
    .toContain("<requiredAuthority");
});

test("UML multiplicities update at the corresponding ends of an unnamed association", async ({ page }) => {
  const model = sampleModel();
  model.views[0].notation = "uml";
  model.views[0].family = "Class";
  model.elements.forEach((element) => (element.type = "UML.Class"));
  await page.goto("/");
  await page.locator(".archi-node").first().waitFor();
  await loadModel(page, model);
  const edge = page.locator('.vue-flow__edge[data-id="connection-0-1"]');
  await edge.dispatchEvent("click");
  const source = page.getByLabel("Source multiplicity");
  const target = page.getByLabel("Target multiplicity");
  await source.fill("3");
  await source.blur();
  await target.fill("4");
  await target.blur();
  const labels = edge.locator(".uml-multiplicity");
  await expect(labels).toHaveText(["3", "4"]);
  const [left, right] = await labels.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().x),
  );
  expect(left).toBeLessThan(right);
  await source.fill("");
  await source.blur();
  await expect(labels).toHaveText(["4"]);
});
