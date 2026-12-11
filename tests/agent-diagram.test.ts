import { describe, expect, it } from "vitest";
import {
  compileDiagramPatch,
  inspectDiagram,
} from "../packages/core/src/agent-diagram.js";
import { applyCommands } from "../packages/core/src/commands.js";
import { emptyModel } from "../packages/core/src/model.js";
import { modelingGuide } from "../apps/api/src/mcp-modeling.js";
import { exportFile, importFile } from "../packages/adapters/src/index.js";

const example = modelingGuide.example;
describe("agent diagram patches", () => {
  it("creates a diagram through canonical commands and round trips IDs through Archi XML", () => {
    const source = emptyModel();
    const model = applyCommands(source, compileDiagramPatch(source, example));
    expect(source.elements).toHaveLength(0);
    expect(model.elements).toHaveLength(2);
    const imported = importFile(exportFile(model, "archi", true).xml).model;
    expect(imported.elements.map((e) => e.id)).toEqual(["portal", "api"]);
    const view = imported.views.find((v) => v.id === example.view.id)!;
    expect(view.nodes.map((n) => n.elementId)).toEqual(["portal", "api"]);
    expect(view.connections[0]).toMatchObject({
      relationshipId: "api-serves-portal",
      source: "api-node",
      target: "portal-node",
    });
  });
  it("merges patches without erasing translations, properties, geometry or extensions", () => {
    const model = applyCommands(
      emptyModel(),
      compileDiagramPatch(emptyModel(), example),
    );
    model.elements[0].labels.nl = "Portaal";
    model.elements[0].properties.owner = "Team";
    model.elements[0].vendorExtension = "preserve";
    const view = model.views.find((v) => v.id === example.view.id)!;
    view.nodes[0].style = { fillColor: "#123456" };
    const edited = applyCommands(
      model,
      compileDiagramPatch(model, {
        format: "atlas-diagram/1",
        view: { id: view.id },
        elements: [{ id: "portal", name: "Renamed" }],
        nodes: [{ id: "portal-node", x: 400 }],
      }),
    );
    expect(edited.elements[0]).toMatchObject({
      labels: { en: "Renamed", nl: "Portaal" },
      properties: { owner: "Team" },
      vendorExtension: "preserve",
    });
    expect(edited.views.find((v) => v.id === view.id)!.nodes[0]).toMatchObject({
      x: 400,
      y: view.nodes[0].y,
      style: { fillColor: "#123456" },
    });
    expect(edited.relationships).toEqual(model.relationships);
  });
  it("rejects ambiguous IDs, missing references, invalid relationships and misspelled fields atomically", () => {
    const model = emptyModel();
    for (const patch of [
      { ...example, elements: [example.elements[0], example.elements[0]] },
      { ...example, nodes: [{ id: "bad", elementId: "missing" }] },
      {
        ...example,
        relationships: [{ ...example.relationships[0], type: "Access" }],
      },
      {
        ...example,
        elements: [{ id: "portal", typo: "ApplicationComponent" }],
      },
      {
        ...example,
        connections: [{ ...example.connections[0], source: "portal" }],
      },
    ])
      expect(() => compileDiagramPatch(model, patch)).toThrow();
    expect(model.elements).toHaveLength(0);
  });
  it("inspection omits source XML and image bytes while retaining occurrence identity", () => {
    const model = applyCommands(
      emptyModel(),
      compileDiagramPatch(emptyModel(), example),
    );
    model.source = {
      format: "archi",
      xml: "SECRET SOURCE",
      assets: {},
      issues: [],
    };
    const result = inspectDiagram(model, example.view.id);
    expect(result.nodes[0]).toMatchObject({
      id: "portal-node",
      elementId: "portal",
    });
    expect(JSON.stringify(result)).not.toContain("SECRET SOURCE");
    expect(() => inspectDiagram(model, "missing")).toThrow();
  });
});
