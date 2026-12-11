import { chromium } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
const url = process.argv[2] ?? "http://localhost:3002";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const page = await browser.newPage();
  // Headless smoke checks exercise the download fallback; native file pickers
  // require an interactive OS dialog and have separate browser coverage.
  await page.addInitScript(() => Object.assign(window, {
    showOpenFilePicker: undefined, showSaveFilePicker: undefined,
  }));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.locator(".archi-node").first().waitFor();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByLabel("File format").selectOption("exchange");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download export" }).click();
  await download;
  await page
    .getByLabel("Import model file")
    .setInputFiles(resolve("fixtures/nested.xml"));
  await page.getByRole("button", { name: "Open imported model" }).waitFor();
  if (
    !(await page.getByRole("dialog").innerText()).includes(
      "passed the pinned XSD",
    )
  )
    throw Error("Production WASM import validation did not pass.");
  await page.getByRole("button", { name: "Open imported model" }).click();
  await page.locator(".archi-node").first().waitFor();
  await page.screenshot({ path: "/tmp/atlas-production-smoke.png", fullPage: true });
  if (errors.length) throw Error(errors.join("\n"));
  console.log(
    "Compiled frontend: local editor, XSD-validated export and nested import passed.",
  );
} finally {
  await browser.close();
}
for (const root of ["dist/web", "dist/mcp"]) {
  const scan = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = resolve(dir, entry.name);
      if (entry.isDirectory()) scan(path);
      else if (/\.(js|html|css)$/.test(path)) {
        const body = readFileSync(path, "utf8");
        for (const secret of [
          "SESSION_SECRET",
          "GOOGLE_CLIENT_SECRET",
          "GITHUB_CLIENT_SECRET",
          "MICROSOFT_CLIENT_SECRET",
          "SCW_TEM_SECRET_KEY",
          "production-smoke-test-secret",
        ])
          if (body.includes(secret))
            throw Error(`Backend configuration leaked into ${path}: ${secret}`);
      }
    }
  };
  scan(root);
}
console.log(
  "Frontend bundles contain no backend credential variables or smoke-test secret.",
);
