import { expect, it } from "vitest";
import { buildApp } from "../apps/api/src/app.js";
import { configSchema } from "../apps/api/src/config.js";
import { hash } from "../apps/api/src/auth.js";
import { emptyModel } from "../packages/core/src/model.js";
import { modelingGuide } from "../apps/api/src/mcp-modeling.js";

it("MCP discovery, compact edits, dry runs, permissions and resource schemas work over HTTP", async () => {
  const { app, repo } = await buildApp(
    configSchema.parse({
      DATABASE_PATH: ":memory:",
      NODE_ENV: "test",
      PUBLIC_URL: "https://atlas.example.org",
    }),
  );
  try {
    repo.db
      .prepare("INSERT INTO accounts VALUES(?,?)")
      .run("owner", "owner@example.org");
    const project = repo.create("owner", emptyModel());
    const privateProject = repo.create("owner", emptyModel());
    repo.db
      .prepare("INSERT INTO oauth_clients VALUES(?,?,?)")
      .run("client", "Client", "[]");
    for (const [id, scopes] of [
      ["writer", "projects:read projects:write"],
      ["reader", "projects:read"],
    ]) {
      repo.db
        .prepare("INSERT INTO oauth_grants VALUES(?,?,?,?,?,0)")
        .run(id, "owner", "client", JSON.stringify([project.id]), scopes);
      repo.db
        .prepare("INSERT INTO oauth_tokens VALUES(?,?,?)")
        .run(hash(id), id, Date.now() + 120000);
    }
    async function rpc(method: string, params = {}, token = "writer") {
      const response = await app.inject({
        method: "POST",
        url: "/mcp",
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/json, text/event-stream",
        },
        payload: { jsonrpc: "2.0", id: 1, method, params },
      });
      expect(response.statusCode).toBe(200);
      const body = response.body.startsWith("event:")
        ? JSON.parse(
            response.body
              .split("\n")
              .find((l) => l.startsWith("data:"))!
              .slice(5),
          )
        : response.json();
      expect(body.error).toBeUndefined();
      return body.result;
    }
    const call = (name: string, args: any, token = "writer") =>
      rpc("tools/call", { name, arguments: args }, token);
    const { serverInfo } = await rpc("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(serverInfo).toMatchObject({
      title: "Limosa Atlas",
      websiteUrl: "https://atlas.example.org",
      icons: [
        {
          src: "https://atlas.example.org/brand/atlas-mark.png",
          mimeType: "image/png",
          sizes: ["512x512"],
        },
        {
          src: "https://atlas.example.org/brand/atlas-mark.svg",
          mimeType: "image/svg+xml",
          sizes: ["any"],
        },
      ],
    });
    const discovery = await rpc("tools/list");
    expect(discovery.tools.map((t: any) => t.name)).toEqual(
      expect.arrayContaining([
        "apply_diagram",
        "read_diagram",
        "get_modeling_guide",
        "get_relationship_options",
      ]),
    );
    expect(
      (await call("get_modeling_guide", {})).structuredContent.example,
    ).toEqual(modelingGuide.example);
    for (const uri of [
      "atlas://modeling/diagram-schema",
      "atlas://modeling/command-schema",
      "atlas://modeling/guide",
      "ui://archimate/editor.html",
    ]) {
      const resource = await rpc("resources/read", { uri });
      expect(resource.contents[0].uri).toBe(uri);
      expect(resource.contents[0].text.length).toBeGreaterThan(50);
    }
    expect(
      (await call("read_model_summary", { projectId: privateProject.id }))
        .isError,
    ).toBe(true);
    expect(
      (await call("read_project", { projectId: project.id }, "reader"))
        .structuredContent.permissions.canWrite,
    ).toBe(false);
    const args = {
      projectId: project.id,
      expectedRevision: 1,
      diagram: {
        ...modelingGuide.example,
        elements: [
          {
            ...modelingGuide.example.elements[0],
            name: "Werkgeversportaal · eHerkenning",
          },
          modelingGuide.example.elements[1],
        ],
        nodes: [
          { ...modelingGuide.example.nodes[0], width: 220, height: 64 },
          modelingGuide.example.nodes[1],
        ],
      },
      layout: true,
    };
    expect((await call("apply_diagram", args, "reader")).isError).toBe(true);
    const preview = await call("apply_diagram", { ...args, dryRun: true });
    expect(preview.isError, JSON.stringify(preview)).toBeUndefined();
    expect(preview._meta.canEditDiagram).toBeUndefined();
    expect(preview._meta.atlasDiagram.views).toHaveLength(1);
    expect(preview._meta.atlasDiagram.source).toBeUndefined();
    expect(preview.structuredContent._meta).toBeUndefined();
    expect(preview.content[0].text).not.toContain("atlasDiagram");
    expect(preview.structuredContent.nodes).toHaveLength(2);
    const portal = preview.structuredContent.nodes.find(
      (n: any) => n.id === "portal-node",
    );
    expect(portal.height).toBeGreaterThan(64);
    expect(repo.get("owner", project.id).revision).toBe(1);
    expect(repo.get("owner", project.id).model.elements).toHaveLength(0);
    const saved = await call("apply_diagram", args);
    expect(saved.isError).toBeUndefined();
    expect(saved.structuredContent.revision).toBe(2);
    expect(
      (await call("apply_diagram", args)).structuredContent.error.code,
    ).toBe("revision-conflict");
    const diagram = await call("read_diagram", {
      projectId: project.id,
      viewId: modelingGuide.example.view.id,
    });
    expect(
      discovery.tools.find((t: any) => t.name === "read_diagram")._meta.ui
        .resourceUri,
    ).toBe("ui://archimate/editor.html");
    expect(diagram.structuredContent.nodes).toContainEqual(
      expect.objectContaining({ id: "portal-node", height: portal.height }),
    );
    expect(diagram._meta.canEditDiagram).toBe(true);
    const readOnly = await call(
      "read_diagram",
      { projectId: project.id, viewId: modelingGuide.example.view.id },
      "reader",
    );
    expect(readOnly._meta.canEditDiagram).toBe(false);
    expect(diagram._meta.atlasDiagram.views[0].id).toBe(
      modelingGuide.example.view.id,
    );
    expect(diagram.structuredContent.connections[0].source).toBe("api-node");
    const options = await call("get_relationship_options", {
      projectId: project.id,
      source: "api",
      target: "portal",
    });
    expect(options.structuredContent.options.map((o: any) => o.type)).toContain(
      "Serving",
    );
    expect(
      (await call("export_model", { projectId: project.id, format: "archi" }))
        .structuredContent.xml,
    ).toContain("api-serves-portal");
    const native = { projectId: project.id, format: "xma" };
    const review = (await call("export_model", native)).structuredContent;
    expect(review.warnings.length).toBeGreaterThan(0);
    expect(review.xml).toBeUndefined();
    const exported = (
      await call("export_model", { ...native, acknowledgeLoss: true })
    ).structuredContent;
    expect(exported.xml).toContain("<MM_Document");
    const invalid = await call("apply_diagram", {
      ...args,
      expectedRevision: 2,
      diagram: {
        ...modelingGuide.example,
        relationships: [
          { id: "bad", type: "Access", source: "api", target: "portal" },
        ],
      },
    });
    expect(invalid.isError).toBe(true);
    expect(repo.get("owner", project.id).revision).toBe(2);
  } finally {
    await app.close();
  }
}, 30000);
