import { projectAction } from "./project-menu";
import { expect, test } from "@playwright/test";
import { sampleModel } from "../../packages/core/src/sample.js";

test("native import and every export format, cancellation and write failure", async ({
  page,
}, info) => {
  const model = sampleModel();
  model.name = "Native local file";
  await page.addInitScript((json) => {
    const state = {
      mode: "ok",
      writes: [] as { name: string; size: number; text: string }[],
      pending: null as Blob | null,
    };
    Object.assign(window, {
      fileTest: state,
      showOpenFilePicker: async () => [
        {
          getFile: async () =>
            new File([json], "model.json", { type: "application/json" }),
        },
      ],
      showSaveFilePicker: async ({
        suggestedName,
      }: {
        suggestedName: string;
      }) => {
        if (state.mode === "cancel")
          throw new DOMException("Cancelled", "AbortError");
        return {
          createWritable: async () => ({
            write: async (blob: Blob) => {
              if (state.mode === "fail")
                throw Error("Disk full. Choose another location.");
              state.pending = blob;
            },
            close: async () => {
              state.writes.push({
                name: suggestedName,
                size: state.pending!.size,
                text: await state.pending!.text(),
              });
            },
            abort: async () => {
              state.pending = null;
            },
          }),
        };
      },
    });
  }, JSON.stringify(model));
  await page.goto("/");
  await projectAction(page, "Import");
  await page.getByRole("button", { name: "Choose file…" }).click();
  await page.getByRole("button", { name: "Open imported model" }).click();
  for (const format of ["json", "exchange", "archi", "zip", "svg", "png", "pptx"]) {
    await projectAction(page, "Export");
    await page.getByLabel("File format").selectOption(format);
    if (format === "json")
      await page.screenshot({
        path: `test-results/local-files-${info.project.name}.png`,
        fullPage: true,
      });
    await page
      .getByRole("button", { name: "Save export…", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  const writes = await page.evaluate(() => (window as any).fileTest.writes);
  expect(writes).toHaveLength(7);
  expect(writes[6].name).toMatch(/\.pptx$/);
  expect(JSON.parse(writes[0].text).id).toBe(model.id);
  expect(writes.every((w: { size: number }) => w.size > 0)).toBe(true);
  await projectAction(page, "Export");
  await page.getByLabel("File format").selectOption("json");
  await page.evaluate(() => {
    (window as any).fileTest.mode = "cancel";
  });
  await page.getByRole("button", { name: "Save export…", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => {
    (window as any).fileTest.mode = "fail";
  });
  await page.getByRole("button", { name: "Save export…", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Disk full",
  );
  await expect(
    page.getByRole("button", { name: "Save export…", exact: true }),
  ).toBeEnabled();
  expect(
    await page.evaluate(() => (window as any).fileTest.writes.length),
  ).toBe(7);
});

test("unsupported browsers use file input and real downloads", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.assign(window, {
      showOpenFilePicker: undefined,
      showSaveFilePicker: undefined,
    }),
  );
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await projectAction(page, "Import");
  await page.getByRole("button", { name: "Choose file…" }).click();
  await (
    await chooser
  ).setFiles({
    name: "fallback.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(sampleModel())),
  });
  await page.getByRole("button", { name: "Open imported model" }).click();
  await projectAction(page, "Export");
  await page.getByLabel("File format").selectOption("json");
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download export", exact: true })
    .click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("import guidance can be skipped across reloads only after continuing", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    Object.assign(window, { showOpenFilePicker: undefined });
  });
  await page.goto("/");
  const guide = page.getByRole("dialog", { name: "Import a model" });
  const skip = guide.getByRole("checkbox", { name: "Don’t show me next time" });
  await projectAction(page, "Import");
  const formats = guide.getByRole("table", { name: "Supported imports" });
  for (const [name, extensions] of [
    ["ArchiMate Model Exchange", ".xml"],
    ["Archi", ".archimate .zip"],
    ["Bizzdesign Enterprise Studio", ".xma .xmam"],
    ["BlueDolphin", ".xml .zip"],
    ["Sparx Enterprise Architect", ".xml .qea .qeax"],
    ["SAP LeanIX", ".xlsx"],
    ["Limosa Atlas", ".json"],
    ["BPMN 2.0", ".bpmn .bpmn2 .xml"],
    ["Reference images", ".svg .png"],
  ]) {
    const row = formats
      .getByRole("rowheader", { name: new RegExp("^" + name + "\\b") })
      .locator("..");
    await expect(row.locator("code")).toHaveText(extensions.split(" "));
  }
  expect(await guide.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await guide.screenshot({
    path: `test-results/import-guide-${info.project.name}.png`,
  });
  await skip.check();
  await guide.getByRole("button", { name: "Close dialog" }).click();
  await projectAction(page, "Import");
  await expect(skip).not.toBeChecked();
  await skip.check();
  const first = page.waitForEvent("filechooser");
  await guide.getByRole("button", { name: "Choose file…" }).click();
  await (await first).setFiles([]);
  await page.reload();
  const next = page.waitForEvent("filechooser");
  await projectAction(page, "Import");
  await (await next).setFiles([]);
  await expect(guide).toHaveCount(0);
});

test("drop a file in the import guide to review it", async ({ page }) => {
  await page.goto("/");
  await projectAction(page, "Import");
  await page.locator(".file-drop").evaluate((el, json) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([json], "architecture.json"));
    el.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true }));
  }, JSON.stringify(sampleModel()));
  await expect(
    page.getByRole("button", { name: "Open imported model" }),
  ).toBeVisible();
});
