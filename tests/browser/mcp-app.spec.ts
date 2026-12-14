import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { sampleModel } from "../../packages/core/src/sample.js";
import { applyCommands } from "../../packages/core/src/commands.js";

async function host(page: Page, writable = true) {
  let project = {
    id: "cloud-project",
    revision: 4,
    model: sampleModel(),
    permissions: { canWrite: writable },
  };
  await page.exposeFunction("mcpTool", (params: any) => {
    if (params.name === "read_project")
      return { structuredContent: project, content: [] };
    if (params.arguments.expectedRevision !== project.revision)
      return {
        isError: true,
        structuredContent: {
          error: {
            code: "revision-conflict",
            message: "A newer revision exists.",
          },
        },
        content: [],
      };
    project = {
      ...project,
      revision: project.revision + 1,
      model: applyCommands(project.model, params.arguments.commands),
    };
    return { structuredContent: project, content: [] };
  });
  await page.route("**/mcp-test-app", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: readFileSync("dist/mcp/index.html", "utf8"),
    }),
  );
  // Keep the host separate from the web editor and its development reloads.
  await page.route("**/mcp-test-host", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0">',
    }),
  );
  await page.goto("/mcp-test-host");
  await page.evaluate((project) => {
    document.body.innerHTML =
      '<iframe title="Embedded editor" src="/mcp-test-app" style="width:100%;height:100vh;border:0"></iframe>';
    const iframe = document.querySelector("iframe")!;
    const send = (payload: any) =>
      iframe.contentWindow!.postMessage({ jsonrpc: "2.0", ...payload }, "*");
    (window as any).sendMcpResult = (data: any, _meta?: any) =>
      send({
        method: "ui/notifications/tool-result",
        params: { structuredContent: data, content: [], _meta },
      });
    (window as any).mcpRequests = [];
    (window as any).mcpContext = [];
    window.addEventListener("message", async (event) => {
      if (event.source !== iframe.contentWindow) return;
      const m = event.data;
      if (m.method === "ui/initialize")
        send({
          id: m.id,
          result: {
            protocolVersion: "2026-01-26",
            hostInfo: { name: "Test host", version: "1" },
            hostCapabilities: { serverTools: {} },
            hostContext: {
              theme: "light",
              displayMode: "inline",
              availableDisplayModes: ["inline", "fullscreen"],
            },
          },
        });
      else if (m.method === "ui/notifications/initialized")
        (window as any).sendMcpResult(project);
      else if (m.method === "ui/request-display-mode") {
        send({ id: m.id, result: { mode: m.params.mode } });
        send({
          method: "ui/notifications/host-context-changed",
          params: { displayMode: m.params.mode, theme: "dark" },
        });
      } else if (m.method === "tools/call") {
        (window as any).mcpRequests.push(m.params);
        send({ id: m.id, result: await (window as any).mcpTool(m.params) });
      } else if (m.method === "ui/update-model-context") {
        (window as any).mcpContext.push(m.params);
        send({ id: m.id, result: {} });
      }
    });
  }, project);
  return { frame: page.frameLocator("iframe"), project };
}

test("MCP app creates concepts and connections, removes only occurrences and shares selection", async ({
  page,
}, info) => {
  const { frame } = await host(page);
  await expect(frame.locator(".archi-node")).toHaveCount(9);
  await frame.getByRole("button", { name: "Edit", exact: true }).click();
  await frame.getByLabel("Name", { exact: true }).fill("Agent component");
  await frame.getByRole("button", { name: "Add element", exact: true }).click();
  await expect(frame.locator(".archi-node")).toHaveCount(10);
  await frame
    .locator(".archi-node")
    .filter({ hasText: "Agent component" })
    .click();
  await frame.getByLabel("Connect to", { exact: true }).selectOption("node-3");
  await frame
    .getByLabel("Relationship", { exact: true })
    .selectOption("Serving");
  await frame.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(frame.getByRole("status")).toContainText("Revision 6");
  await expect(frame.locator(".vue-flow__edge")).toHaveCount(9);
  await page.screenshot({
    path: `.impeccable/review/mcp-${info.project.name}.png`,
    fullPage: true,
  });
  expect(
    await frame.locator("body").evaluate((el) => el.scrollWidth <= innerWidth),
  ).toBe(true);
  await frame.getByRole("button", { name: "Remove from view" }).click();
  await expect(frame.locator(".archi-node")).toHaveCount(9);
  const requests = await page.evaluate(() => (window as any).mcpRequests);
  expect(requests[2].arguments.commands[0].type).toBe("removeOccurrence");
  expect(
    await page.evaluate(() => (window as any).mcpContext.length),
  ).toBeGreaterThan(0);
  await frame.getByRole("button", { name: "Add view", exact: true }).click();
  await expect(
    frame.getByLabel("View", { exact: true }).locator("option"),
  ).toHaveCount(2);
  await expect(frame.locator(".archi-node")).toHaveCount(0);
});

test("MCP app respects read-only grants and ignores older revisions", async ({
  page,
}) => {
  const { frame, project } = await host(page, false);
  await expect(frame.getByRole("status")).toContainText("Read only");
  await expect(frame.getByRole("button", { name: "Add element" })).toHaveCount(
    0,
  );
  await frame.locator(".archi-node").first().click();
  await expect(frame.getByLabel("Selection", { exact: true })).toBeVisible();
  await page.evaluate(
    (project) =>
      (window as any).sendMcpResult({
        ...project,
        revision: 3,
        model: { ...project.model, name: "Stale response" },
      }),
    project,
  );
  await expect(frame.getByRole("status")).toContainText("Revision 4");
  await expect(frame.locator("header strong")).not.toContainText(
    "Stale response",
  );
  expect(await page.evaluate(() => (window as any).mcpRequests)).toHaveLength(
    0,
  );
});

test("MCP app opens compact tool results and preserves saved state after a tool error", async ({
  page,
}) => {
  const { frame, project } = await host(page);
  await expect(frame.locator(".archi-node")).toHaveCount(9);
  await page.evaluate(
    (id) =>
      (window as any).sendMcpResult({
        projectId: id,
        revision: 4,
        dryRun: false,
      }),
    project.id,
  );
  await expect
    .poll(() => page.evaluate(() => (window as any).mcpRequests.length))
    .toBe(1);
  await page.evaluate(() => {
    document.querySelector("iframe")!.contentWindow!.postMessage(
      {
        jsonrpc: "2.0",
        method: "ui/notifications/tool-result",
        params: {
          isError: true,
          structuredContent: { error: { message: "Revision conflict" } },
          content: [],
        },
      },
      "*",
    );
  });
  await expect(frame.getByRole("alert")).toContainText("Revision conflict");
  await expect(frame.locator(".archi-node")).toHaveCount(9);
});

test("Explore shares a focused selection and previews stay isolated", async ({
  page,
}, info) => {
  const { frame, project } = await host(page);
  await expect(frame.locator(".archi-node")).toHaveCount(9);
  await expect(frame.getByLabel("Name", { exact: true })).toHaveCount(0);
  await frame
    .locator("main")
    .screenshot({ path: `.impeccable/review/atlas-${info.project.name}.png` });
  await frame.getByRole("button", { name: "Explore" }).click();
  await frame.getByLabel("Find in view").fill("case management");
  await frame.getByRole("button", { name: /Case management/ }).click();
  await expect(frame.getByText("Customer operations")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse((window as any).mcpContext.at(-1).content[0].text)
            .elementId,
      ),
    )
    .toBe("element-4");
  await page.evaluate((project) => {
    project.model.name = "Proposed design";
    (window as any).sendMcpResult(
      {
        projectId: project.id,
        revision: 4,
        dryRun: true,
        view: { id: "view-service" },
      },
      { atlasDiagram: project.model },
    );
  }, project);
  await expect(frame.getByRole("status")).toContainText("Unsaved preview");
  await expect(frame.getByText("Proposed design")).toBeVisible();
  await expect(frame.getByRole("button", { name: "Edit" })).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).mcpRequests)).toHaveLength(
    0,
  );
  await frame.getByRole("button", { name: "Open saved project" }).click();
  await expect(frame.getByText(project.model.name)).toBeVisible();
});

test("Relationship exploration updates host context, zoom and fullscreen work", async ({
  page,
}) => {
  const { frame } = await host(page, false);
  await frame.getByRole("button", { name: "Explore" }).click();
  await frame.getByRole("button", { name: "Relationships" }).click();
  await frame
    .getByRole("button", { name: /Customer portal \/ Case management/ })
    .click();
  await expect(
    frame.getByText("Source Customer portal · Target Case management"),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse((window as any).mcpContext.at(-1).content[0].text)
            .relationshipId,
      ),
    )
    .toBe("relationship-3-4");
  const node = frame.locator(".archi-node").first();
  const width = (await node.boundingBox())!.width;
  await frame.getByRole("button", { name: "Zoom in" }).click();
  await expect
    .poll(async () => (await node.boundingBox())!.width)
    .toBeGreaterThan(width);
  await frame.getByRole("button", { name: "Fullscreen" }).click();
  await expect(frame.locator("html")).toHaveAttribute("data-theme", "dark");
  await frame.getByRole("button", { name: "Exit fullscreen" }).click();
  await expect(frame.locator("main")).not.toHaveClass(/fullscreen/);
});

test("Opening the saved project keeps the requested diagram", async ({
  page,
}) => {
  const { frame, project } = await host(page);
  await expect(frame.locator(".archi-node")).toHaveCount(9);
  const saved = structuredClone(project);
  saved.model.views.unshift({
    ...saved.model.views[0],
    id: "first",
    labels: { en: "Other view" },
    nodes: [],
    connections: [],
  });
  await page.evaluate(
    ({ project, saved }) => {
      (window as any).sendMcpResult(
        { projectId: project.id, revision: 4, view: { id: "view-service" } },
        { atlasDiagram: project.model },
      );
      (window as any).sendMcpResult(saved);
    },
    { project, saved },
  );
  await expect(frame.getByLabel("View", { exact: true })).toHaveValue(
    "view-service",
  );
  await expect(frame.locator(".archi-node")).toHaveCount(9);
});

test("Shift selection supports analysis, group dragging and view-only removal", async ({
  page,
}) => {
  const { frame } = await host(page);
  const nodes = frame.locator(".archi-node");
  await nodes.nth(0).click();
  await nodes.nth(1).click({ modifiers: ["Shift"] });
  await expect(frame.locator(".archi-node.selected")).toHaveCount(2);
  await expect(
    frame.getByText("Customer → Association → Customer support"),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse((window as any).mcpContext.at(-1).content[0].text)
            .selections,
      ),
    )
    .toEqual([
      { occurrenceId: "node-0", elementId: "element-0" },
      { occurrenceId: "node-1", elementId: "element-1" },
    ]);
  await nodes.nth(1).click({ modifiers: ["Shift"] });
  await expect(frame.locator(".archi-node.selected")).toHaveCount(1);
  await nodes.nth(1).click({ modifiers: ["Shift"] });
  await frame.getByRole("button", { name: "Edit", exact: true }).click();
  await frame.getByRole("button", { name: "Zoom out" }).click();
  const box = (await nodes.first().boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 18, y + 28, { steps: 8 });
  await page.mouse.up();
  await expect(frame.getByRole("status")).toContainText("Revision 5");
  expect((await nodes.first().boundingBox())!.width).toBeCloseTo(box.width);
  const batch = await page.evaluate(
    () => (window as any).mcpRequests[0].arguments.commands,
  );
  expect(batch.map((c: any) => c.node.id)).toEqual(["node-0", "node-1"]);
  expect(batch[0].node.y).toBeGreaterThan(70);
  expect(batch[1].node.y).toBeCloseTo(batch[0].node.y);
  await frame.getByRole("button", { name: "Remove from view" }).click();
  await expect(nodes).toHaveCount(7);
  expect(
    await page.evaluate(() =>
      (window as any).mcpRequests[1].arguments.commands.map((c: any) => c.type),
    ),
  ).toEqual(["removeOccurrence", "removeOccurrence"]);
});

test("Edit loads the saved diagram and connects a pair selected without a keyboard", async ({
  page,
}) => {
  const { frame, project } = await host(page);
  await expect(frame.locator(".archi-node")).toHaveCount(9);
  await page.evaluate(
    (project) =>
      (window as any).sendMcpResult(
        { projectId: project.id, revision: 4, view: { id: "view-service" } },
        { atlasDiagram: project.model, canEditDiagram: true },
      ),
    project,
  );
  await expect(
    frame.getByRole("button", { name: "Open saved project" }),
  ).toBeVisible();
  await frame.getByRole("button", { name: "Select multiple" }).click();
  await frame.locator(".archi-node").nth(3).click();
  await frame.locator(".archi-node").nth(5).click();
  await frame.getByRole("button", { name: "Edit", exact: true }).click();
  await frame.getByRole("button", { name: "Reverse direction" }).click();
  await frame
    .getByLabel("Relationship", { exact: true })
    .selectOption("Association");
  await frame.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(frame.getByRole("status")).toContainText("Revision 5");
  const requests = await page.evaluate(() => (window as any).mcpRequests);
  expect(requests.map((r: any) => r.name)).toEqual([
    "read_project",
    "apply_commands",
  ]);
  expect(requests[1].arguments.commands[1].connection).toMatchObject({
    source: "node-5",
    target: "node-3",
  });
  await frame.getByRole("button", { name: "Add view", exact: true }).click();
  await frame.getByLabel("Add to view").selectOption("element-4");
  await frame.getByRole("button", { name: "Place element" }).click();
  await expect(frame.locator(".archi-node")).toHaveCount(1);
  expect(
    await page.evaluate(
      () => (window as any).mcpRequests.at(-1).arguments.commands,
    ),
  ).toEqual([
    expect.objectContaining({
      type: "putOccurrence",
      node: expect.objectContaining({ elementId: "element-4" }),
    }),
  ]);
});

test("Inspect neighbors and toggle a connection alongside an element", async ({
  page,
}) => {
  const { frame } = await host(page, false);
  const nodes = frame.locator(".archi-node");
  await nodes.first().click();
  await frame.getByRole("button", { name: "Select neighbors" }).click();
  await expect(frame.locator(".archi-node.selected")).toHaveCount(2);
  await nodes.first().click();
  const line = frame.locator(".vue-flow__edge-interaction").first();
  // Horizontal SVG paths have a zero-height bounding box.
  const bounds = (await line.boundingBox())!;
  await page.keyboard.down("Shift");
  await page.mouse.click(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.keyboard.up("Shift");
  await expect(frame.getByText("2 selected")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse((window as any).mcpContext.at(-1).content[0].text)
            .selections,
      ),
    )
    .toEqual([
      { occurrenceId: "node-0", elementId: "element-0" },
      { connectionId: "connection-0-1", relationshipId: "relationship-0-1" },
    ]);
  await frame.getByRole("button", { name: "Clear selection" }).click();
  await expect(frame.locator(".archi-node.selected")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).mcpRequests)).toHaveLength(
    0,
  );
});

test("Renaming and removing a connection preserves its underlying relationship", async ({
  page,
}) => {
  const { frame } = await host(page);
  await frame.getByRole("button", { name: "Edit", exact: true }).click();
  await frame.getByRole("button", { name: "Explore" }).click();
  await frame.getByRole("button", { name: "Relationships" }).click();
  await frame
    .getByRole("button", { name: /Customer portal \/ Case management/ })
    .click();
  const field = frame.getByLabel("Relationship name");
  await field.fill("Case lookup");
  await field.press("Enter");
  await expect(frame.getByRole("status")).toContainText("Revision 5");
  await expect(field).toHaveValue("Case lookup");
  await frame.getByRole("button", { name: "Remove from view" }).click();
  await expect(frame.locator(".vue-flow__edge")).toHaveCount(7);
  const requests = await page.evaluate(() => (window as any).mcpRequests);
  expect(requests[1].arguments.commands).toEqual([
    { type: "removeConnection", id: "connection-3-4", viewId: "view-service" },
  ]);
});
