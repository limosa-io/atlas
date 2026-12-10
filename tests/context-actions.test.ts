import { describe, expect, it } from "vitest";
import { placeCopiedCommands } from "../apps/web/src/context-actions";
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
    const before = JSON.stringify(commands);
    const moved = placeCopiedCommands(commands, { x: 700, y: 900 });
    const nodes = moved
      .filter((c) => c.type === "putOccurrence")
      .map((c) => c.node);
    expect(Math.min(...nodes.filter((n) => !n.parentId).map((n) => n.x))).toBe(
      700,
    );
    expect(Math.min(...nodes.filter((n) => !n.parentId).map((n) => n.y))).toBe(
      900,
    );
    expect(JSON.stringify(commands)).toBe(before);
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
    const commands = copyOccurrences(
      model,
      view.id,
      view.nodes.map((n) => n.id),
    );
    const c = commands.find((c) => c.type === "putConnection");
    if (!c || c.type !== "putConnection") throw Error("Expected connection");
    c.connection.bendpoints = [{ x: 100, y: 100 }];
    c.connection.routing = {
      mode: "manual",
      style: "orthogonal",
      points: [
        { id: "p", x: 10, y: 20, frameId: "frame" },
        { id: "q", x: 100, y: 100 },
      ],
    } as typeof c.connection.routing;
    const moved = placeCopiedCommands(commands, { x: 700, y: 900 });
    const nested = moved.find(
      (c) => c.type === "putOccurrence" && c.node.parentId,
    );
    expect(nested && nested.type === "putOccurrence" && nested.node.x).toBe(20);
    const edge = moved.find((c) => c.type === "putConnection");
    if (!edge || edge.type !== "putConnection")
      throw Error("Expected connection");
    expect(edge.connection.routing?.points[0]).toEqual(
      c.connection.routing?.points[0],
    );
    expect(edge.connection.routing?.points[1].x).toBe(
      edge.connection.bendpoints[0].x,
    );
  });
});
