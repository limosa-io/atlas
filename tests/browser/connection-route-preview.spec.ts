import { test, expect } from "@playwright/test";

for (const finish of [
  "choose type",
  "dismiss",
  "escape",
  "outside click",
] as const) {
  test(`initial connection route stays fixed on ${finish}`, async ({
    page,
  }, info) => {
    await page.goto("/");
    await expect(page.locator(".archi-node")).toHaveCount(9);
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    if (info.project.name === "mobile")
      await page
        .getByRole("button", { name: "Fit diagram", exact: true })
        .click();
    const pick = async (name: string) => {
      const node = page.locator(".vue-flow__node").filter({ hasText: name });
      if (info.project.name === "mobile") await node.tap();
      else await node.click();
    };
    await pick("Customer portal");
    await expect(page.locator(".connection-guide")).toContainText(
      "2. Select the target",
    );
    await pick("Service desk");
    const picker = page.getByRole("region", { name: "Choose relationship" });
    await expect(picker).toBeVisible();
    const preview = page.locator(".relationship-preview");
    const path = preview.locator(".vue-flow__edge-path");
    await expect(path).toHaveAttribute("d", /.+/);
    const id = await preview.getAttribute("data-id");
    const route = await path.getAttribute("d");
    expect(id).not.toBe("pending-relationship-preview");
    // The middle component is an obstacle, so the accepted path must detour.
    expect((route!.match(/L/g) ?? []).length).toBeGreaterThan(1);
    if (finish === "choose type") {
      await picker.getByRole("button", { name: /^Composition/ }).hover();
      await expect(path).toHaveAttribute("d", route!);
      await page.screenshot({
        path: `test-results/initial-route-${info.project.name}.png`,
      });
      await picker.getByRole("button", { name: /^Composition/ }).click();
    } else if (finish === "dismiss") {
      await picker
        .getByRole("button", { name: "Keep Association", exact: true })
        .click();
    } else if (finish === "outside click") {
      await picker.getByRole("button", { name: /^Flow/ }).focus();
      await expect(path).toHaveCSS("stroke-dasharray", "6px, 4px");
      const header = page.locator(".topbar:visible");
      const position = { x: 4, y: 4 };
      if (info.project.name === "mobile") await header.tap({ position });
      else await header.click({ position });
      await expect(preview).toHaveCount(0);
      const edge = page.locator(
        `.vue-flow__edge[data-id="${id}"] .vue-flow__edge-path`,
      );
      await expect(edge).toHaveCSS("stroke-dasharray", "none");
      await expect(edge).not.toHaveAttribute("marker-end", /.+/);
    } else {
      await page.keyboard.press("Escape");
    }
    await expect(picker).toHaveCount(0);
    await expect(
      page.locator(`.vue-flow__edge[data-id="${id}"] .vue-flow__edge-path`),
    ).toHaveAttribute("d", route!);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}
