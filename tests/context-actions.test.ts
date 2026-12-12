import { describe, expect, it } from "vitest";
import { copyOccurrences } from "../packages/core/src/commands";
import { sampleModel } from "../packages/core/src/sample";
describe("context paste placement", () => {
  it("moves a copied fragment without changing relative geometry or its source", () => {
    const model = sampleModel(),
      view = model.views[0];
    const commands = copyOccurrences(
      model,
      view.id,
      view.nodes.map((n) => n.id),
    );
    const before = JSON.stringify(model);
    const moved = copyOccurrences(
      model,
      view.id,
      view.nodes.map((n) => n.id),
      false,
      { x: 700, y: 900 },
    );
    const nodes = moved
      .filter((c) => c.type === "putOccurrence")
      .map((c) => c.node);
    expect(Math.min(...nodes.filter((n) => !n.parentId).map((n) => n.x))).toBe(
      700,
    );
    expect(Math.min(...nodes.filter((n) => !n.parentId).map((n) => n.y))).toBe(
      900,
    );
    expect(JSON.stringify(model)).toBe(before);
    const original = commands
      .filter((c) => c.type === "putOccurrence")
      .map((c) => c.node);
    expect(nodes[1].x - nodes[0].x).toBe(original[1].x - original[0].x);
  });
  it("keeps nested coordinates and frame-relative routing pins local", () => {
    const model = sampleModel(),
      view = model.views[0];
    view.nodes[1].parentId = view.nodes[0].id;
    view.nodes[1].x = 20;
    view.nodes[1].y = 30;
    const c = view.connections[0];
    c.bendpoints = [{ x: 100, y: 100 }];
    c.routing = {
      mode: "manual",
      style: "orthogonal",
      points: [
        { id: "p", x: 10, y: 20, frameId: view.nodes[0].id },
        { id: "q", x: 100, y: 100 },
      ],
    } as typeof c.routing;
    const moved = copyOccurrences(
      model,
      view.id,
      view.nodes.map((n) => n.id),
      false,
      { x: 700, y: 900 },
    );
    const nested = moved.find(
      (c) => c.type === "putOccurrence" && c.node.parentId,
    );
    expect(nested && nested.type === "putOccurrence" && nested.node.x).toBe(20);
    const edge = moved.find((c) => c.type === "putConnection");
    if (!edge || edge.type !== "putConnection")
      throw Error("Expected connection");
    const root = moved.find(
      (c) => c.type === "putOccurrence" && !c.node.parentId,
    );
    if (root?.type !== "putOccurrence") throw Error("Expected root");
    expect(edge.connection.routing?.points[0]).toMatchObject({
      x: 10,
      y: 20,
      frameId: root.node.id,
    });
    expect(edge.connection.bendpoints[0]).toEqual({ x: 720, y: 930 });
    expect(edge.connection.routing?.points[1].x).toBe(
      edge.connection.bendpoints[0].x,
    );
  });
});
