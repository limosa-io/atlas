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
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByRole("button", { name: "Open imported model" }).click();
  for (const format of ["json", "exchange", "archi", "zip", "svg", "png"]) {
    await page.getByRole("button", { name: "Export", exact: true }).click();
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
  expect(writes).toHaveLength(6);
  expect(JSON.parse(writes[0].text).id).toBe(model.id);
  expect(writes.every((w: { size: number }) => w.size > 0)).toBe(true);
  await page.getByRole("button", { name: "Export", exact: true }).click();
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
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Disk full");
  await expect(
    page.getByRole("button", { name: "Save export…", exact: true }),
  ).toBeEnabled();
  expect(
    await page.evaluate(() => (window as any).fileTest.writes.length),
  ).toBe(6);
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
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "fallback.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(sampleModel())),
  });
  await page.getByRole("button", { name: "Open imported model" }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByLabel("File format").selectOption("json");
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download export", exact: true })
    .click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
