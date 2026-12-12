import type { Page } from "@playwright/test";

export async function openProjectMenu(page: Page) {
  if (page.viewportSize()!.width > 1100) return;
  if (!(await page.locator("#project-menu").isVisible()))
    await page.getByRole("button", { name: "Project menu" }).click();
}

export async function projectAction(page: Page, name: string) {
  await openProjectMenu(page);
  await page.getByRole("button", { name, exact: true }).click();
}
