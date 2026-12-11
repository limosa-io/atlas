import { z } from "zod";
import { applyCommands, CommandError, type Command } from "./commands.js";
import { label, type Model, type View } from "./model.js";

const id = z.string().min(1).max(200);
const named = {
  id,
  type: z.string().min(1).optional(),
  name: z.string().max(100000).optional(),
  documentation: z.string().max(100000).optional(),
  properties: z.record(z.string(), z.string().max(100000)).optional(),
};
/** An additive patch, never a replacement snapshot or a vendor file format. */
export const diagramPatchSchema = z.strictObject({
  format: z.literal("atlas-diagram/1"),
  view: z.strictObject({ id, name: z.string().max(1000).optional() }),
  elements: z.array(z.strictObject(named)).max(500).default([]),
  relationships: z
    .array(
      z.strictObject({
        ...named,
        source: id.optional(),
        target: id.optional(),
        accessType: z.enum(["Access", "Read", "Write", "ReadWrite"]).optional(),
        isDirected: z.boolean().optional(),
        influenceStrength: z.string().max(100).optional(),
      }),
    )
    .max(500)
    .default([]),
  nodes: z
    .array(
      z.strictObject({
        id,
        elementId: id.optional(),
        x: z.number().finite().optional(),
        y: z.number().finite().optional(),
        width: z.number().positive().max(100000).optional(),
        height: z.number().positive().max(100000).optional(),
      }),
    )
    .max(500)
    .default([]),
  connections: z
    .array(
      z.strictObject({
        id,
        relationshipId: id.optional(),
        source: id.optional(),
        target: id.optional(),
      }),
    )
    .max(500)
    .default([]),
});
export type DiagramPatch = z.infer<typeof diagramPatchSchema>;
const fail = (message: string): never => {
  throw new CommandError("invalid-diagram", message);
};

export function compileDiagramPatch(model: Model, input: unknown): Command[] {
  const patch = diagramPatchSchema.parse(input);
  for (const key of [
    "elements",
    "relationships",
    "nodes",
    "connections",
  ] as const) {
    const ids = patch[key].map((item) => item.id);
    if (new Set(ids).size !== ids.length) fail(`Duplicate IDs in ${key}.`);
  }
  const commands: Command[] = [];
  const existingView = model.views.find((v) => v.id === patch.view.id);
  const view: View = existingView ?? {
    id: patch.view.id,
    labels: { en: patch.view.name ?? "Diagram" },
    documentation: {},
    viewpoint: "",
    nodes: [],
    connections: [],
  };
  if (!existingView || patch.view.name !== undefined)
    commands.push({
      type: "putView",
      view: {
        ...view,
        labels: {
          ...view.labels,
          ...(patch.view.name !== undefined ? { en: patch.view.name } : {}),
        },
      },
    });
  for (const item of patch.elements) {
    const old = model.elements.find((e) => e.id === item.id);
    const { name, documentation, properties, ...fields } = item;
    commands.push({
      type: "putElement",
      element: {
        ...old,
        ...fields,
        type:
          item.type ?? old?.type ?? fail(`Element ${item.id} needs a type.`),
        labels: { ...old?.labels, ...(name !== undefined ? { en: name } : {}) },
        documentation: {
          ...old?.documentation,
          ...(documentation !== undefined ? { en: documentation } : {}),
        },
        properties: { ...old?.properties, ...properties },
      },
    });
  }
  for (const item of patch.relationships) {
    const old = model.relationships.find((r) => r.id === item.id);
    const { name, documentation, properties, ...fields } = item;
    commands.push({
      type: "putRelationship",
      relationship: {
        ...old,
        ...fields,
        type:
          item.type ??
          old?.type ??
          fail(`Relationship ${item.id} needs a type.`),
        source:
          item.source ??
          old?.source ??
          fail(`Relationship ${item.id} needs a source element ID.`),
        target:
          item.target ??
          old?.target ??
          fail(`Relationship ${item.id} needs a target element ID.`),
        labels: { ...old?.labels, ...(name !== undefined ? { en: name } : {}) },
        documentation: {
          ...old?.documentation,
          ...(documentation !== undefined ? { en: documentation } : {}),
        },
        properties: { ...old?.properties, ...properties },
      },
    });
  }
  for (const [index, item] of patch.nodes.entries()) {
    const old = view.nodes.find((n) => n.id === item.id);
    if (old && old.kind !== "element")
      fail(`Node ${item.id} is a ${old.kind}; use apply_commands to edit it.`);
    commands.push({
      type: "putOccurrence",
      viewId: view.id,
      node: {
        kind: "element",
        x: 60 + ((view.nodes.length + index) % 4) * 260,
        y: 60 + Math.floor((view.nodes.length + index) / 4) * 160,
        width: 200,
        height: 84,
        style: {},
        ...old,
        ...item,
        elementId:
          item.elementId ??
          old?.elementId ??
          fail(`Node ${item.id} needs an elementId.`),
      },
    });
  }
  for (const item of patch.connections) {
    const old = view.connections.find((c) => c.id === item.id);
    if (
      old &&
      (old.kind === "annotation" ||
        old.sourceKind === "connection" ||
        old.targetKind === "connection")
    )
      fail(`Connection ${item.id} requires apply_commands.`);
    commands.push({
      type: "putConnection",
      viewId: view.id,
      connection: {
        bendpoints: [],
        style: {},
        ...old,
        ...item,
        relationshipId:
          item.relationshipId ??
          old?.relationshipId ??
          fail(`Connection ${item.id} needs a relationshipId.`),
        source:
          item.source ??
          old?.source ??
          fail(`Connection ${item.id} needs a source occurrence ID.`),
        target:
          item.target ??
          old?.target ??
          fail(`Connection ${item.id} needs a target occurrence ID.`),
      },
    });
  }
  if (!commands.length) fail("The patch contains no changes.");
  // Use exactly the editor's atomic validation, including endpoint and relationship rules.
  applyCommands(model, commands);
  return commands;
}

/** Focused read projection. Unknown fields and source XML stay in the canonical model. */
export function inspectDiagram(model: Model, viewId: string) {
  const view = model.views.find((v) => v.id === viewId);
  if (!view) throw new CommandError("missing-view", "View does not exist.");
  const elementIds = new Set(
    view.nodes.flatMap((n) => (n.elementId ? [n.elementId] : [])),
  );
  const relationshipIds = new Set(
    view.connections.flatMap((c) =>
      c.relationshipId ? [c.relationshipId] : [],
    ),
  );
  const compact = (item: Model["elements"][number]) => ({
    id: item.id,
    type: item.type,
    name: label(item),
    ...(Object.keys(item.documentation).length
      ? { documentation: item.documentation }
      : {}),
    ...(Object.keys(item.properties).length
      ? { properties: item.properties }
      : {}),
  });
  return {
    view: { id: view.id, name: label(view), viewpoint: view.viewpoint },
    elements: model.elements.filter((e) => elementIds.has(e.id)).map(compact),
    relationships: model.relationships
      .filter(
        (r) =>
          relationshipIds.has(r.id) ||
          (elementIds.has(r.source) && elementIds.has(r.target)),
      )
      .map((r) => ({
        ...compact(r),
        source: r.source,
        target: r.target,
        accessType: r.accessType,
        isDirected: r.isDirected,
        influenceStrength: r.influenceStrength,
      })),
    nodes: view.nodes.map(({ imageData, style, ...node }) => ({
      ...node,
      ...(imageData ? { hasImage: true } : {}),
    })),
    connections: view.connections.map(({ style, routing, ...connection }) => ({
      ...connection,
      ...(routing ? { routingMode: routing.mode } : {}),
    })),
  };
}
