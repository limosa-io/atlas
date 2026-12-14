import { expect, it } from "vitest";
import { pinGatewayTips } from "../packages/core/src/gateway-routing.js";
import { viewSchema } from "../packages/core/src/schemas.js";

function fan(count: number) {
  const branches = Array.from({ length: count }, (_, i) => "task" + i);
  return viewSchema.parse({
    id: "process",
    labels: {},
    nodes: [
      {
        id: "gateway",
        bpmnType: "bpmn:ParallelGateway",
        x: 0,
        y: 0,
        width: 50,
        height: 50,
      },
      ...branches.map((id, i) => ({
        id,
        x: 400,
        y: i * 100 - 200,
        width: 100,
        height: 80,
      })),
    ],
    connections: branches.map((target) => ({
      id: "to" + target,
      source: "gateway",
      target,
      routing: { mode: "automatic", style: "orthogonal", points: [] },
    })),
  });
}

it("uses four distinct tips before allowing a fifth slot and releases temporary ports", () => {
  const view = fan(5);
  const restore = pinGatewayTips(view);
  expect(view.nodes[0].ports?.map((p) => p.side).sort()).toEqual([
    "bottom",
    "left",
    "right",
    "top",
  ]);
  expect(
    view.connections.filter((c) => c.routing?.source?.mode === "port"),
  ).toHaveLength(4);
  const saved = restore(structuredClone(view));
  expect(saved.nodes[0].ports).toEqual([]);
  expect(saved.connections.every((c) => !c.routing?.source)).toBe(true);
});

it("avoids a blocked tip and honours an explicitly selected side", () => {
  const view = fan(2);
  view.nodes.push({ ...view.nodes[1], id: "block", x: 55, y: 0 });
  view.connections[0].routing!.source = { mode: "side", side: "bottom" };
  const restore = pinGatewayTips(view);
  expect(view.nodes[0].ports?.map((p) => p.side)).toEqual(["bottom", "top"]);
  expect(restore(view).connections[0].routing?.source).toEqual({
    mode: "side",
    side: "bottom",
  });
});
