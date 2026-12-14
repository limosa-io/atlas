import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { projectAction } from "./project-menu";
import { sampleModel } from "../../packages/core/src/sample";
import { importFile } from "../../packages/adapters/src/index";
import { loadModel, savedModel } from "./recovery";

test("open standalone BPMN, export editable XML and complete images, then reimport", async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined }),
  );
  await page.goto("/");
  const input = page.getByLabel("Import model file");
  await input.setInputFiles("fixtures/branching.bpmn");
  await page.getByRole("button", { name: "Open as new local project" }).click();
  await expect(page.locator(".bpmn-surface")).toContainText("Request changes");
  await expect
    .poll(async () => (await savedModel(page))?.name)
    .toBe("branching");
  expect((await savedModel(page))?.elements).toHaveLength(0);
  for (const format of ["svg", "png", "bpmn"]) {
    await projectAction(page, "Export");
    const chooser = page.getByLabel("File format");
    await expect(chooser).toHaveValue("bpmn");
    await chooser.selectOption(format);
    if (format !== "bpmn") {
      await page
        .getByRole("button", {
          name: `Copy ${format.toUpperCase()} to clipboard`,
        })
        .click();
      await expect(page.getByRole("status")).toContainText(
        "copied to clipboard",
      );
    }
    if (format === "svg")
      await page.screenshot({
        path: `test-results/diagram-export-${info.project.name}.png`,
      });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download export" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("branching." + format);
    const buffer = await readFile(await file.path());
    if (format === "svg") {
      expect(buffer.toString()).toContain("ToReview");
      expect(buffer.toString()).toContain("Approve");
      expect(buffer.toString()).not.toMatch(/DOCTYPE|djs-hit|djs-outline/);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        buffer.toString(),
      );
    }
    if (format === "bpmn")
      expect(buffer.equals(await readFile("fixtures/branching.bpmn"))).toBe(
        true,
      );
    await input.setInputFiles({
      name: file.suggestedFilename(),
      mimeType: "application/octet-stream",
      buffer,
    });
    if (format === "bpmn") {
      await page.getByRole("button", { name: "Attach and edit" }).click();
      await expect(
        page.locator(".bpmn-surface .djs-connection .djs-visual > path"),
      ).toHaveCount(5);
      await expect(
        page.locator('.bpmn-surface [data-element-id="ToReturn"]'),
      ).toBeVisible();
    } else {
      await expect
        .poll(() =>
          page
            .locator(".reference-preview img")
            .evaluateAll(
              (images) => (images[0] as HTMLImageElement)?.naturalWidth ?? 0,
            ),
        )
        .toBeGreaterThan(300);
      await page.keyboard.press("Escape");
    }
  }
});

test("open the selected BPMN diagram and export the entire document", async ({
  page,
}) => {
  const xml = await readFile("fixtures/bizzdesign/review.bpmn", "utf8");
  const second = xml
    .slice(xml.indexOf("<process"), xml.indexOf("</definitions>"))
    .replace(/(id|bpmnElement)="/g, '$1="Second')
    .replace("Review order", "Second task");
  const buffer = Buffer.from(
    xml.replace("</definitions>", second + "</definitions>"),
  );
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined }),
  );
  await page.goto("/");
  await page.getByLabel("Import model file").setInputFiles({
    name: "Orders.bpmn2",
    mimeType: "application/xml",
    buffer,
  });
  await page
    .getByRole("dialog")
    .getByRole("combobox", { name: "Diagram" })
    .selectOption("SecondDiagram");
  await expect(page.locator(".reference-preview")).toContainText("Second task");
  await page.getByRole("button", { name: "Attach and edit" }).click();
  await expect(page.locator(".bpmn-surface")).toContainText("Second task");
  await projectAction(page, "Export");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download export" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Orders.bpmn");
  expect((await readFile(await file.path())).equals(buffer)).toBe(true);
});

test("export a different ArchiMate view without switching the editor", async ({
  page,
}) => {
  const model = sampleModel();
  model.views.push({
    ...model.views[0],
    id: "view-detail",
    labels: { en: "Detail" },
    nodes: [{ ...model.views[0].nodes[0], id: "customer-detail" }],
    connections: [],
  });
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined }),
  );
  await page.goto("/");
  await loadModel(page, model);
  for (const format of ["exchange", "archi", "svg"]) {
    await projectAction(page, "Export");
    await page.getByLabel("File format").selectOption(format);
    if (format !== "svg") await page.getByLabel("Only this view").check();
    const view = page
      .getByRole("dialog")
      .getByRole("combobox", { name: "ArchiMate view", exact: true });
    await expect(view).toHaveValue("0");
    await view.selectOption({ label: "Detail" });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download export" }).click();
    const xml = await readFile(await (await download).path(), "utf8");
    expect(xml).toContain("Customer");
    expect(xml).not.toContain("Customer portal");
    if (format !== "svg") {
      const imported = importFile(xml).model;
      expect(imported.views.map((v) => v.id)).toEqual(["view-detail"]);
      expect(imported.elements).toHaveLength(1);
    }
  }
});
