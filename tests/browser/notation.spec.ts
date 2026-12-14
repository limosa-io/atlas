import { test, expect } from "@playwright/test";
import { layers, humanize } from "../../packages/core/src/model";
import { figureSvg } from "../../packages/diagram/src/notation";

const types = Object.values(layers).flat();
const figures = types.map((concept) => {
  const label = humanize(concept);
  const box = figureSvg(
    { concept, label, style: { showType: false } },
    192,
    72,
  );
  const symbol = figureSvg(
    { concept, label: "Aa", style: { notation: "symbol" } },
    84,
    72,
  );
  return `<svg width="192" height="72">${box}</svg><svg width="84" height="72">${symbol}</svg>`;
});

test("concept palette, box and standalone symbol gallery", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  if (isMobile)
    await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Add elements", exact: true }).click();
  await page
    .locator(".palette details")
    .evaluateAll((items) =>
      items.forEach((el) => ((el as HTMLDetailsElement).open = true)),
    );
  const palette = page.locator(".palette-concept-icon");
  await expect(palette).toHaveCount(types.length);
  const errors = await palette.evaluateAll(
    (items, names) =>
      items.flatMap((item, i) => {
        const issues: string[] = [];
        if (
          item.parentElement?.textContent?.trim() !== names[i] ||
          getComputedStyle(item).position === "absolute" ||
          !item.clientWidth ||
          !item.childElementCount
        )
          issues.push(names[i]);
        for (const path of item.querySelectorAll("path")) {
          const { x, y, width, height } = path.getBBox();
          const pad = getComputedStyle(path).stroke === "none" ? 0 : 0.75;
          if (
            x < pad ||
            y < pad ||
            x + width > 28 - pad ||
            y + height > 24 - pad ||
            !path.getTotalLength()
          )
            issues.push(names[i] + " " + [x, y, width, height].join(","));
        }
        return issues;
      }),
    types.map(humanize),
  );
  expect(errors).toEqual([]);
  if (isMobile) return;
  // Keep the live palette icons and the app's theme styles. Render the same
  // SVG fragments used by ArchiNode and the export next to each icon.
  await palette.evaluateAll((items, figures) => {
    const gallery = document.createElement("section");
    gallery.id = "notation-gallery";
    gallery.style.cssText =
      "position:absolute;inset:0 auto auto 0;z-index:9999;display:grid;grid-template-columns:repeat(4,336px);background:var(--canvas);padding:8px;gap:6px";
    items.forEach((item, i) => {
      const row = document.createElement("div");
      row.style.cssText =
        "display:flex;align-items:center;justify-content:space-evenly;padding:6px 0;background:var(--panel)";
      row.innerHTML = figures[i];
      row.prepend(item.cloneNode(true));
      gallery.append(row);
    });
    document.body.append(gallery);
  }, figures);
  for (const theme of ["light", "dark"]) {
    await page.evaluate(
      (theme) => (document.documentElement.dataset.theme = theme),
      theme,
    );
    await expect(page.locator("#notation-gallery")).toHaveScreenshot(
      `notation-${theme}.png`,
      { animations: "disabled" },
    );
  }
});
