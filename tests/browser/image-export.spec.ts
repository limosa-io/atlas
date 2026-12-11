import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("current view downloads and real PNG/SVG clipboard writes", async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined }),
  );
  await page.goto("/");
  for (const format of ["svg", "png"]) {
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByLabel("File format").selectOption(format);
    await page
      .getByRole("button", {
        name: `Copy ${format.toUpperCase()} to clipboard`,
      })
      .click();
    await expect(page.getByRole("status")).toContainText("copied to clipboard");
    if (format === "svg") {
      const svg = await page.evaluate(() => navigator.clipboard.readText());
      expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
      expect(svg).toContain("</svg>");
    } else {
      const png = await page.evaluate(async () => {
        const items = await navigator.clipboard.read();
        const blob = await items[0].getType("image/png");
        return Array.from(new Uint8Array(await blob.arrayBuffer()).slice(0, 8));
      });
      expect(png).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      await page.screenshot({
        path: `test-results/image-export-${info.project.name}.png`,
        fullPage: true,
      });
    }
    const download = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download export", exact: true })
      .click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`));
    const bytes = await readFile((await file.path())!);
    if (format === "png")
      expect([...bytes.subarray(0, 8)]).toEqual([
        137, 80, 78, 71, 13, 10, 26, 10,
      ]);
    else expect(bytes.toString()).toContain("</svg>");
  }
});

test("clipboard denial is actionable and does not leave export busy", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          throw new DOMException("Denied", "NotAllowedError");
        },
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByLabel("File format").selectOption("svg");
  const copy = page.getByRole("button", { name: "Copy SVG to clipboard" });
  await copy.click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Clipboard access was denied",
  );
  await expect(copy).toBeEnabled();
  await expect(page.getByRole("status")).toHaveCount(0);
});
