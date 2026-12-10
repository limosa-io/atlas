import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { XMLParser } from "fast-xml-parser";
import {
  allowedRelationshipTypes,
  permittedRelationships,
  relationshipDiagnostics,
} from "../packages/core/src/relationships.js";
import { relationshipKeys } from "../packages/core/src/relationship-matrix.js";
import { emptyModel, type Model } from "../packages/core/src/model.js";
import { applyCommands } from "../packages/core/src/commands.js";
const element = (id: string, type: string) => ({
  id,
  type,
  labels: {},
  documentation: {},
  properties: {},
});
const relation = (
  id: string,
  type: string,
  source: string,
  target: string,
) => ({
  id,
  type,
  source,
  target,
  labels: {},
  documentation: {},
  properties: {},
});
function model(types: string[]): Model {
  const m = emptyModel();
  m.elements = types.map((t, i) => element(String(i), t));
  return m;
}
describe("ArchiMate 3.2 relationships", () => {
  it("matches every pinned matrix pair and supports all eleven types", () => {
    const xml = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "",
    }).parse(readFileSync("fixtures/archi-rules/relationships.xml", "utf8"));
    const found = new Set<string>();
    for (const source of xml.relationships.source)
      for (const target of source.target) {
        if (
          source.concept === "Relationship" ||
          target.concept === "Relationship"
        )
          continue;
        const expected = [...target.relations]
          .map((c) => relationshipKeys[c])
          .sort();
        expect(
          allowedRelationshipTypes(source.concept, target.concept).sort(),
        ).toEqual(expected);
        for (const t of expected) found.add(t);
      }
    expect(found.size).toBe(11);
  });
  it("rejects unknown elements and accepts the junction aliases", () => {
    expect(allowedRelationshipTypes("note", "BusinessActor")).toEqual([]);
    expect(allowedRelationshipTypes("AndJunction", "BusinessActor")).toEqual(
      allowedRelationshipTypes("OrJunction", "BusinessActor"),
    );
  });
  it("validates all eleven types through atomic commands", () => {
    const types = [
      "BusinessActor",
      "BusinessRole",
      "BusinessProcess",
      "BusinessService",
      "BusinessObject",
      "ApplicationComponent",
      "DataObject",
      "Goal",
      "Outcome",
      "Requirement",
      "Node",
      "Artifact",
    ];
    const found = new Set<string>();
    for (const a of types)
      for (const b of types)
        for (const type of allowedRelationshipTypes(a, b)) {
          if (found.has(type)) continue;
          const m = model([a, b]);
          expect(
            applyCommands(m, [
              {
                type: "putRelationship",
                relationship: relation("r", type, "0", "1"),
              },
            ]).relationships,
          ).toHaveLength(1);
          found.add(type);
        }
    expect(found.size).toBe(11);
  });
  it("enforces junction homogeneity and indirect endpoints", () => {
    const m = model([
      "BusinessActor",
      "AndJunction",
      "BusinessRole",
      "DataObject",
    ]);
    m.relationships = [relation("a", "Assignment", "0", "1")];
    expect(permittedRelationships(m, "1", "2")).toEqual(["Assignment"]);
    expect(permittedRelationships(m, "1", "3")).toEqual([]);
    expect(() =>
      applyCommands(m, [
        {
          type: "putRelationship",
          relationship: relation("b", "Association", "1", "2"),
        },
      ]),
    ).toThrow("same type");
    expect(() =>
      applyCommands(m, [
        {
          type: "putRelationship",
          relationship: relation("b", "Assignment", "1", "3"),
        },
      ]),
    ).toThrow();
  });
  it("rejects an endpoint type change invalidating an existing relationship", () => {
    const m = model(["BusinessActor", "BusinessRole"]);
    m.relationships = [relation("r", "Assignment", "0", "1")];
    expect(relationshipDiagnostics(m)).toEqual([]);
    expect(() =>
      applyCommands(m, [
        { type: "putElement", element: element("1", "DataObject") },
      ]),
    ).toThrow("not allowed");
  });
  it("preserves imported invalid relationships but rejects new invalid ones", () => {
    const m = model(["BusinessActor", "BusinessActor"]);
    m.relationships = [relation("r", "Access", "0", "1")];
    expect(
      applyCommands(m, [
        {
          type: "putElement",
          element: { ...m.elements[0], labels: { en: "Renamed" } },
        },
      ]).relationships,
    ).toHaveLength(1);
    expect(() =>
      applyCommands(m, [
        {
          type: "putRelationship",
          relationship: relation("new", "Access", "0", "1"),
        },
      ]),
    ).toThrow();
  });
});

import { exportFile, importFile } from "../packages/adapters/src/index.js";
it("round trips every access mode between exchange and native Archi", () => {
  for (const accessType of ["Access", "Read", "Write", "ReadWrite"]) {
    const m = model(["ApplicationComponent", "DataObject"]);
    m.relationships = [{ ...relation("r", "Access", "0", "1"), accessType }];
    const native = importFile(exportFile(m, "archi").xml).model;
    expect(native.relationships[0].accessType).toBe(accessType);
    expect(
      importFile(exportFile(native, "exchange", true).xml).model
        .relationships[0].accessType,
    ).toBe(accessType);
  }
});
