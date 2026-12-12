import { test, expect } from "@playwright/test";
import path from "node:path";
// These scenarios verify the download fallback; native pickers have dedicated coverage.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", {
      value: undefined,
      configurable: true,
    });
  });
});

test("auto layout moves nodes and supports undo and repeated layouts", async ({
  page,
}) => {
  await page.goto("/");
  const nodes = page.locator(".vue-flow__node");
  await expect(nodes).toHaveCount(9);
  const positions = () =>
    nodes.evaluateAll((items) =>
      items.map((item) => (item as HTMLElement).style.transform),
    );
  const before = await positions();
  const layout = page.getByRole("button", { name: "Auto layout", exact: true });
  await layout.click();
  await expect.poll(positions).not.toEqual(before);
  await expect(layout).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  const arranged = await positions();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(positions).toEqual(before);
  await layout.click();
  await expect.poll(positions).toEqual(arranged);
  await expect(layout).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("local editing, recovery, analysis and export work on desktop and phone", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await expect(
    page.getByText("Saved on this device", { exact: true }).first(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Add elements", exact: true }).click();
  await page.getByRole("button", { name: /^Business actor$/i }).click();
  await expect(page.locator(".archi-node")).toHaveCount(10);
  await page
    .locator(".inspector")
    .getByLabel("Name", { exact: true })
    .fill("Customer success team");
  await page
    .locator(".inspector")
    .getByLabel("Name", { exact: true })
    .press("Tab");
  await expect(
    page.locator(".archi-node").filter({ hasText: "Customer success team" }),
  ).toHaveCount(1);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.locator(".archi-node").filter({ hasText: "Customer success team" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(
    page.locator(".archi-node").filter({ hasText: "Customer success team" }),
  ).toHaveCount(1);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(10);
  await page.getByRole("button", { name: "Analyze", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Model analysis" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download export" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.xml$/);
  await page.screenshot({
    path: `.impeccable/review/${info.project.name}.png`,
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("imports a local fixture without a cloud upload", async ({ page }) => {
  const uploads: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/projects"))
      uploads.push(r.url());
  });
  await page.goto("/");
  await page
    .getByLabel("Import model file")
    .setInputFiles(path.resolve("fixtures/sample.xml"));
  await expect(
    page.getByRole("button", { name: "Open imported model" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open imported model" }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Download export" }),
  ).toBeDisabled();
  await page.getByRole("checkbox", { name: "I understand" }).check();
  await expect(
    page.getByRole("button", { name: "Download export" }),
  ).toBeEnabled();
  expect(uploads).toEqual([]);
});
test("dialogs contain keyboard focus and Escape works from input fields", async ({
  page,
}) => {
  await page.goto("/");
  if (test.info().project.name === "mobile")
    await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Add view", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("dialog")
    .getByLabel("View name", { exact: true })
    .fill("Another view");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Add view", exact: true }),
  ).toBeFocused();
});
test("embedded MCP App negotiates with a host and sends revision-checked edits", async ({
  page,
}) => {
  const { readFileSync } = await import("node:fs");
  const { sampleModel } = await import("../../packages/core/src/sample.js");
  const project = { id: "cloud-project", revision: 4, model: sampleModel(), permissions: { canWrite: true } };
  await page.route("**/mcp-test-app", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: readFileSync("dist/mcp/index.html", "utf8"),
    }),
  );
  await page.goto("/");
  await page.evaluate((project) => {
    document.body.innerHTML =
      '<iframe title="Embedded editor" src="/mcp-test-app" style="width:100%;height:650px;border:0"></iframe>';
    const iframe = document.querySelector("iframe")!;
    (window as any).mcpRequests = [];
    window.addEventListener("message", (event) => {
      if (event.source !== iframe.contentWindow) return;
      const m = event.data;
      if (m?.method === "ui/initialize") {
        iframe.contentWindow!.postMessage(
          {
            jsonrpc: "2.0",
            id: m.id,
            result: {
              protocolVersion: "2026-01-26",
              hostInfo: { name: "Test host", version: "1" },
              hostCapabilities: { serverTools: {}, serverResources: {} },
              hostContext: {
                theme: "light",
                displayMode: "inline",
                availableDisplayModes: ["inline"],
              },
            },
          },
          "*",
        );
      } else if (m?.method === "ui/notifications/initialized") {
        iframe.contentWindow!.postMessage(
          {
            jsonrpc: "2.0",
            method: "ui/notifications/tool-result",
            params: { content: [], structuredContent: project },
          },
          "*",
        );
      } else if (m?.method === "tools/call") {
        (window as any).mcpRequests.push(m.params);
        const result = {
          ...project,
          revision: 5,
          model: {
            ...project.model,
            elements: project.model.elements.map(
              (e) =>
                m.params.arguments.commands?.find(
                  (c: any) => c.type === "putElement" && c.element.id === e.id,
                )?.element ?? e,
            ),
          },
        };
        iframe.contentWindow!.postMessage(
          {
            jsonrpc: "2.0",
            id: m.id,
            result: { content: [], structuredContent: result },
          },
          "*",
        );
      }
    });
  }, project);
  const frame = page.frameLocator("iframe");
  await expect(frame.locator(".archi-node")).toHaveCount(9);
  await frame.locator(".archi-node").first().click();
  await frame.getByLabel("Element name").fill("Edited through MCP");
  await frame.getByLabel("Element name").press("Tab");
  await expect(frame.locator(".archi-node").first()).toContainText(
    "Edited through MCP",
  );
  expect(
    await page.evaluate(
      () => (window as any).mcpRequests[0].arguments.expectedRevision,
    ),
  ).toBe(4);
});
test("denied browser storage leaves editing and file export available", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", {
      get() {
        throw new DOMException("Storage denied", "SecurityError");
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText(
    "Local recovery is unavailable",
  );
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download export" }).click();
  await download;
});
test("unconfigured sign-in reports an error without leaving the local model", async ({
  page,
}) => {
  await page.route("**/api/session", route => route.fulfill({json:{email:null}}));
  await page.route("**/api/auth/google?format=json*", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        message:
          "Google sign-in is not configured. Local editing is available.",
      }),
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact:true }).click();
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "not configured",
  );
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
});

test("connection picker changes the default Association type", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page
    .locator(".vue-flow__node")
    .filter({ hasText: "Customer portal" })
    .click();
  await page
    .locator(".vue-flow__node")
    .filter({ hasText: "Service desk" })
    .click();
  const picker = page.getByRole("region", { name: "Choose relationship" });
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("button", { name: /Access/ })).toHaveCount(0);
  await expect(
    picker.getByRole("button", { name: /Composition/ }),
  ).toBeVisible();
  const before = await page
    .locator(".vue-flow__edge:not(.relationship-preview)")
    .count();
  await page.screenshot({
    path: `.impeccable/review/relationships-${info.project.name}.png`,
  });
  await picker.getByRole("button", { name: /Composition/ }).click();
  await expect(picker).toHaveCount(0);
  await expect(page.locator(".vue-flow__edge")).toHaveCount(before + 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(before + 1);
});
test("palette and model elements drop at the pointer without duplicating reused elements", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile",
    "Native desktop drag; touch add is covered separately",
  );
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.getByRole("button", { name: "Add elements", exact: true }).click();
  const palette = page.getByRole("button", { name: /^Business actor$/i });
  const pane = page.locator(".vue-flow__pane");
  const bounds = await pane.boundingBox();
  const x = bounds!.x + bounds!.width / 2,
    y = bounds!.y + bounds!.height / 2;
  const dt = await page.evaluateHandle(() => new DataTransfer());
  await palette.dispatchEvent("dragstart", { dataTransfer: dt });
  await pane.dispatchEvent("dragover", {
    dataTransfer: dt,
    clientX: x,
    clientY: y,
  });
  await pane.dispatchEvent("drop", {
    dataTransfer: dt,
    clientX: x,
    clientY: y,
  });
  await expect(page.locator(".archi-node")).toHaveCount(10);
  const node = page
    .locator(".vue-flow__node")
    .filter({ hasText: "New business actor" });
  const box = await node.boundingBox();
  expect(Math.abs(box!.x + box!.width / 2 - x)).toBeLessThan(12);
  expect(Math.abs(box!.y + box!.height / 2 - y)).toBeLessThan(12);
  await page.getByRole("button", { name: "Model", exact: true }).click();
  const row = page
    .locator(".element-row")
    .filter({ hasText: "Customer portal" });
  await row.dispatchEvent("dragstart", { dataTransfer: dt });
  await pane.dispatchEvent("drop", {
    dataTransfer: dt,
    clientX: x + 90,
    clientY: y + 90,
  });
  await expect(page.locator(".archi-node")).toHaveCount(11);
  await expect(
    page.locator(".element-row").filter({ hasText: "Customer portal" }),
  ).toHaveCount(1);
});

test("dragging a connection handle defaults to Association on Escape", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile",
    "Handle drag is desktop; tap Connect is covered on phone",
  );
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const source = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Customer portal" })
    .locator('.vue-flow__handle[data-handleid="source:right"]');
  const target = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Service desk" })
    .locator('.vue-flow__handle[data-handleid="target:left"]');
  await source.dragTo(target);
  await expect(
    page.getByRole("region", { name: "Choose relationship" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("region", { name: "Choose relationship" }),
  ).toHaveCount(0);
  await expect(page.locator(".vue-flow__edge")).toHaveCount(9);
  await expect(
    page.getByText("Saved on this device", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(9);
  await page.getByRole("button", { name: "Add elements", exact: true }).click();
  await page.getByRole("button", { name: "Note", exact: true }).click();
  await expect(page.locator(".archi-node.note .vue-flow__handle")).toHaveCount(
    0,
  );
});

test("dropping a connector on a box opens relationship choices", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile",
    "Handle drag is desktop; tap Connect is covered on phone",
  );
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const source = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Customer portal" })
    .locator('.vue-flow__handle[data-handleid="source:right"]');
  const target = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Service desk" });
  await source.dragTo(target);
  await expect(
    page.getByRole("region", { name: "Choose relationship" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("region", { name: "Choose relationship" }),
  ).toHaveCount(0);
  await expect(page.locator(".vue-flow__edge")).toHaveCount(9);
  await expect(
    page.getByText("Saved on this device", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(9);
  await page.getByRole("button", { name: "Add elements", exact: true }).click();
  await page.getByRole("button", { name: "Note", exact: true }).click();
  await expect(page.locator(".archi-node.note .vue-flow__handle")).toHaveCount(
    0,
  );
});

test("reconnects either endpoint and reports unsupported drops without changing the connector", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile",
    "Mouse endpoint dragging; phone has endpoint selectors",
  );
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const node = (name: string) =>
    page.locator(".vue-flow__node").filter({ hasText: name });
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await node("Customer portal").click();
  await node("Service desk").click();
  await page
    .getByRole("region", { name: "Choose relationship" })
    .getByRole("button", { name: /^Serving/ })
    .click();
  const edge = page.locator(".vue-flow__edge").last();
  await edge.dispatchEvent("click");
  await expect(page.getByRole("button", { name: "Move target connection point", exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Move target connection point", exact: true })
    .dragTo(node("Customer support"));
  await edge.dispatchEvent("click");
  await expect(
    page.getByRole("combobox", { name: "Target element", exact: true }),
  ).toHaveValue("element-1");
  await page
    .getByRole("button", { name: "Move source connection point", exact: true })
    .dragTo(
      node("Service desk").locator(
        '.vue-flow__handle[data-handleid="source:right"]',
      ),
    );
  await expect(
    page.getByRole("combobox", { name: "Source element", exact: true }),
  ).toHaveValue("element-5");
  await page.screenshot({ path: ".impeccable/review/reconnect-desktop.png" });
  await page
    .getByRole("button", { name: "Move target connection point", exact: true })
    .dragTo(node("Case records"));
  await expect(page.getByRole("alert")).toContainText(
    "Cannot reconnect: Serving is not supported",
  );
  await expect(
    page.getByRole("combobox", { name: "Target element", exact: true }),
  ).toHaveValue("element-1");
  await expect(page.locator(".vue-flow__edge")).toHaveCount(9);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Source element", exact: true }),
  ).toHaveValue("element-3");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Target element", exact: true }),
  ).toHaveValue("element-5");
});

test("type picker follows the connector and previews hovered or focused types without saving", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const node = (name: string) =>
    page.locator(".vue-flow__node").filter({ hasText: name });
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await node("Customer portal").click();
  await node("Service desk").click();
  const picker = page.getByRole("region", { name: "Choose relationship" });
  await expect(picker).toBeVisible();
  const preview = page.locator(".relationship-preview");
  await expect(preview).toHaveCount(1);
  const bounds = await picker.boundingBox(),
    canvas = await page
      .getByRole("region", { name: "Diagram editor", exact: true })
      .boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(canvas!.x);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(
    canvas!.x + canvas!.width + 1,
  );
  expect(bounds!.y).toBeGreaterThanOrEqual(canvas!.y);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(
    canvas!.y + canvas!.height + 1,
  );
  if (info.project.name === "desktop") {
    const a = await node("Customer portal").boundingBox(),
      b = await node("Service desk").boundingBox();
    expect(
      Math.abs(bounds!.x + bounds!.width / 2 - (a!.x + a!.width + b!.x) / 2),
    ).toBeLessThan(20);
  }
  await picker.getByRole("button", { name: /^Flow/ }).hover();
  await expect(preview.locator(".vue-flow__edge-path")).toHaveCSS(
    "stroke-dasharray",
    "6px, 4px",
  );
  await expect(
    page.locator(".edge-label").filter({ hasText: /Preview/ }),
  ).toHaveCount(0);
  await picker.getByRole("button", { name: /^Specialization/ }).focus();
  await expect(
    page.locator(".edge-label").filter({ hasText: /Preview/ }),
  ).toHaveCount(0);
  await expect(
    preview.locator("marker").first().locator("path"),
  ).toHaveAttribute("fill", "white");
  await expect(
    page.locator(".vue-flow__edge:not(.relationship-preview)"),
  ).toHaveCount(8);
  await page.screenshot({
    path: `.impeccable/review/preview-${info.project.name}.png`,
  });
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await expect(page.locator(".vue-flow__edge")).toHaveCount(9);
});

test("type picker avoids the rendered connector and both endpoints, including reverse direction", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const node = (name: string) =>
    page.locator(".vue-flow__node").filter({ hasText: name });
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await node("Customer portal").click();
  await node("Customer support").click();
  const picker = page.getByRole("region", { name: "Choose relationship" });
  await expect(picker).toBeVisible();
  async function clearRoute() {
    await expect
      .poll(() =>
        page.evaluate(() => {
          const box = document
            .querySelector(".relationship-picker")!
            .getBoundingClientRect();
          const path = document.querySelector<SVGPathElement>(
            ".relationship-preview .vue-flow__edge-path",
          )!;
          const length = path.getTotalLength(),
            matrix = path.getScreenCTM()!;
          for (let i = 0; i <= 200; i++) {
            const p = path
              .getPointAtLength((length * i) / 200)
              .matrixTransform(matrix);
            const gap = i === 0 || i === 200 ? 24 : 8;
            if (
              p.x > box.left - gap &&
              p.x < box.right + gap &&
              p.y > box.top - gap &&
              p.y < box.bottom + gap
            )
              return false;
          }
          return true;
        }),
      )
      .toBe(true);
  }
  await clearRoute();
  await picker.getByRole("button", { name: "Reverse direction" }).click();
  await clearRoute();
  await page.screenshot({
    path: `.impeccable/review/picker-clear-${info.project.name}.png`,
  });
});

test("groups selected objects semantically, copies the subtree and dissolves the frame", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const node = (name: string) =>
    page.locator(".vue-flow__node").filter({ hasText: name });
  await node("Customer portal").click();
  if (info.project.name !== "mobile")
    await node("Service desk").click({ modifiers: ["Shift"] });
  await page
    .getByRole("button", { name: "Group selection", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  if (info.project.name === "mobile") {
    await dialog.getByText(/Choose objects/).click();
    await dialog
      .getByRole("checkbox", { name: "Service desk", exact: true })
      .check();
  }
  await dialog
    .getByRole("textbox", { name: "Group name" })
    .fill("Applications");
  await dialog
    .getByRole("button", { name: "Grouping with Aggregation", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".archi-node")).toHaveCount(10);
  const group = node("Applications");
  await expect(group).toHaveCount(1);
  const groupBox = await group.boundingBox(),
    child = await node("Customer portal").boundingBox();
  expect(child!.x).toBeGreaterThan(groupBox!.x);
  expect(child!.y).toBeGreaterThan(groupBox!.y);
  await group.locator(".node-label").click();
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Properties", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Contained objects" }),
  ).toBeVisible();
  await page.screenshot({
    path: `.impeccable/review/nesting-${info.project.name}.png`,
  });
  await page.getByRole("button", { name: "Duplicate", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(13);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Close properties" }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(10);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Properties", exact: true }).click();
  await page
    .getByRole("button", { name: "Dissolve container in view", exact: true })
    .click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
});
test("nests through supported relationship choices and restores lines when moving out", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const child = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Service desk" });
  await child.click();
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Properties", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Container", exact: true })
    .selectOption("node-3");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Access/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: /^Composition/ }).click();
  await expect(
    page.getByText("Composition from Customer portal", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(8);
  await page
    .getByRole("checkbox", { name: "Show nested relationship lines" })
    .check();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(9);
  await page
    .getByRole("checkbox", { name: "Show nested relationship lines" })
    .uncheck();
  await page.getByRole("button", { name: "Move out of container" }).click();
  await expect(page.locator(".vue-flow__edge")).toHaveCount(9);
  await expect(
    page.getByRole("combobox", { name: "Container", exact: true }),
  ).toHaveValue("");
});

test("dragging into a container offers nesting, and moving the container carries its children", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile",
    "Pointer drag; Container selector covers touch",
  );
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const node = (name: string) =>
    page.locator(".vue-flow__node").filter({ hasText: name });
  await node("Customer portal").click();
  await page
    .getByRole("button", { name: "Group selection", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Group name", exact: true })
    .fill("Frame");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Visual frame", exact: true })
    .click();
  // The child's quick-connect button can overlap the middle of the header.
  await node("Frame").locator(".node-label").click({ position: { x: 25, y: 5 } });
  await page.getByRole("spinbutton", { name: /^width$/i }).fill("600");
  await page.getByRole("spinbutton", { name: /^width$/i }).press("Tab");
  await page.getByRole("spinbutton", { name: /^height$/i }).fill("380");
  await page.getByRole("spinbutton", { name: /^height$/i }).press("Tab");
  const frame = await node("Frame").boundingBox();
  const desk = await node("Service desk").boundingBox();
  await page.mouse.move(desk!.x + desk!.width / 2, desk!.y + desk!.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    frame!.x + frame!.width * 0.68,
    frame!.y + frame!.height * 0.7,
    { steps: 10 },
  );
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("button", { name: "Visual containment only", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Container", exact: true }),
  ).not.toHaveValue("");
  const before = await node("Service desk").boundingBox();
  const header = await node("Frame").locator(".node-label").boundingBox();
  await page.mouse.move(header!.x + 25, header!.y + 5);
  await page.mouse.down();
  await page.mouse.move(header!.x + 55, header!.y + 35, { steps: 10 });
  await page.mouse.up();
  const after = await node("Service desk").boundingBox();
  expect(after!.x - before!.x).toBeGreaterThan(20);
  expect(after!.y - before!.y).toBeGreaterThan(20);
});

test("layout strategies can be selected and undone", async ({ page }, info) => {
  await page.goto("/");
  const nodes = page.locator(".vue-flow__node");
  await expect(nodes).toHaveCount(9);
  const positions = () =>
    nodes.evaluateAll((items) =>
      items.map((item) => (item as HTMLElement).style.transform),
    );
  const before = await positions();
  const strategy = page.getByLabel("Auto layout strategy", { exact: true });
  for (const choice of ["archimate", "grid", "flow"]) {
    await page
      .getByRole("button", { name: "Auto layout options", exact: true })
      .click();
    await strategy.selectOption(choice);
    if (choice === "archimate") {
      await page.screenshot({
        path: `.impeccable/review/layout-options-${info.project.name}.png`,
        fullPage: true,
      });
      await page.keyboard.press("Escape");
      await expect(strategy).toBeHidden();
      await expect(
        page.getByRole("button", { name: "Auto layout options", exact: true }),
      ).toBeFocused();
    }
    if (choice === "flow")
      await page
        .getByLabel("Auto layout direction", { exact: true })
        .selectOption("DOWN");
    await page
      .getByRole("button", { name: "Auto layout", exact: true })
      .click();
    await expect.poll(positions).not.toEqual(before);
    await expect(
      page.getByRole("button", { name: "Auto layout", exact: true }),
    ).toBeEnabled();
    await expect(page.getByRole("alert")).toHaveCount(0);
    if (choice === "archimate")
      await page.screenshot({
        path: `.impeccable/review/layout-${info.project.name}.png`,
        fullPage: true,
      });
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(positions).toEqual(before);
  }
  await page.getByText("Edit view", { exact: true }).click();
  await page.getByText("Layout and viewpoint", { exact: true }).click();
  await page
    .getByLabel("Layout strategy", { exact: true })
    .selectOption("archimate");
  await page
    .getByRole("button", { name: "Preview layout", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Preview layout" }),
  ).toBeVisible();
  expect(await positions()).toEqual(before);
  await page.getByRole("button", { name: "Apply layout", exact: true }).click();
  await expect.poll(positions).not.toEqual(before);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(positions).toEqual(before);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
