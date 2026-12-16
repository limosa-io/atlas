import { projectIndex } from "./graph.js";
import { arrangeMessages } from "./sequence.js";
import { extraTypes } from "./languages.js";
import { catalogSchema, validateCatalog, validateFields } from "./catalog.js";
import { automaticReconnectionRouting } from "./routing-geometry.js";
import { fitChangedText } from "./text-sizing.js";
import { diagnostics } from "./diagnostics.js";
import { z } from "zod";
import {
  referenceSchema,
  connectionSchema,
  elementSchema,
  layers,
  type Model,
  modelSchema,
  occurrenceSchema,
  relationshipSchema,
  viewSchema,
} from "./schemas.js";
import { absolutePosition } from "./nesting.js";
import {
  relationshipDiagnostics,
  relationshipSignature,
} from "./relationships.js";
const id = z.string().min(1);
export const commandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("setCatalog"), catalog: catalogSchema }),
  z.object({
    type: z.literal("editPart"),
    document: id,
    part: id,
    name: z.string().optional(),
    text: z.string().optional(),
    hitPolicy: z
      .enum([
        "UNIQUE",
        "FIRST",
        "PRIORITY",
        "ANY",
        "COLLECT",
        "RULE ORDER",
        "OUTPUT ORDER",
      ])
      .optional(),
  }),
  z.object({ type: z.literal("putReference"), reference: referenceSchema }),
  z.object({ type: z.literal("removeReference"), id }),
  z.object({ type: z.literal("renameModel"), name: z.string().min(1) }),
  z.object({ type: z.literal("putElement"), element: elementSchema }),
  z.object({
    type: z.literal("putRelationship"),
    relationship: relationshipSchema,
  }),
  z.object({ type: z.literal("putView"), view: viewSchema }),
  z.object({
    type: z.literal("setDiagramTheme"),
    viewId: id,
    theme: viewSchema.shape.diagramTheme.unwrap(),
  }),
  z.object({
    type: z.literal("putOccurrence"),
    viewId: id,
    node: occurrenceSchema,
  }),
  z.object({
    type: z.literal("putConnection"),
    viewId: id,
    connection: connectionSchema,
  }),
  z.object({ type: z.literal("removeOccurrence"), viewId: id, id }),
  z.object({ type: z.literal("removeConnection"), viewId: id, id }),
  z.object({
    type: z.literal("deleteElement"),
    id,
    confirmed: z.literal(true),
  }),
  z.object({ type: z.literal("deleteRelationship"), id }),
  z.object({ type: z.literal("deleteView"), id }),
]);
export type Command = z.infer<typeof commandSchema>;
export class CommandError extends Error {
  constructor(
    public code: string,
    message: string,
    public details: unknown = [],
  ) {
    super(message);
  }
}
function put<T extends { id: string }>(list: T[], item: T) {
  const i = list.findIndex((e) => e.id === item.id);
  if (i < 0) list.push(item);
  else list[i] = item;
}
export function deletionImpact(model: Model, id: string) {
  const removed = new Set([id]);
  let count = -1;
  while (count !== removed.size) {
    count = removed.size;
    for (const r of model.relationships)
      if (removed.has(r.source) || removed.has(r.target)) removed.add(r.id);
  }
  return {
    relationships: model.relationships
      .filter((r) => removed.has(r.id))
      .map((r) => r.id),
    views: model.views
      .filter(
        (v) =>
          v.nodes.some((n) => n.elementId === id) ||
          v.connections.some((c) => removed.has(c.relationshipId ?? "")),
      )
      .map((v) => v.id),
    connections: model.views
      .flatMap((v) =>
        v.connections.filter((c) => removed.has(c.relationshipId ?? "")),
      )
      .map((c) => c.id),
    occurrences: model.views.flatMap((v) =>
      v.nodes.filter((n) => n.elementId === id).map((n) => n.id),
    ),
  };
}
export function applyCommands(input: Model, commands: unknown): Model {
  const batch = z.array(commandSchema).min(1).max(5000).parse(commands);
  const model = structuredClone(modelSchema.parse(input));
  const oldErrors = new Set(
    diagnostics(input)
      .filter((d) => d.severity === "error")
      .map((d) => `${d.code}:${d.objectId}`),
  );
  for (const c of batch) {
    const view =
      "viewId" in c ? model.views.find((v) => v.id === c.viewId) : undefined;
    if ("viewId" in c && !view)
      throw new CommandError("missing-view", "View does not exist.");
    switch (c.type) {
      case "setCatalog":
        validateCatalog(c.catalog);
        model.catalog = c.catalog;
        break;
      case "editPart": {
        const content = model.references?.find(
          (r) => r.id === c.document,
        )?.content;
        const part = content?.parts.find((p) => p.id === c.part);
        if (!part)
          throw new CommandError("missing-target", "Unknown document part.");
        if (c.text !== undefined) {
          if (
            part.type !== "text" ||
            part.children.some((child) => typeof child !== "string")
          )
            throw new CommandError(
              "invalid-model",
              "Choose a text expression.",
            );
          part.children = [c.text];
        }
        if (c.hitPolicy !== undefined && part.type !== "decisionTable")
          throw new CommandError("invalid-model", "Choose a decision table.");
        for (const key of ["name", "hitPolicy"] as const) {
          const value = c[key];
          if (value === undefined) continue;
          const attr = part.attributes.find((a) => a.name === key);
          if (attr) attr.value = value;
          else part.attributes.push({ name: key, value, namespace: "" });
        }
        break;
      }
      case "putReference": {
        const ref = c.reference;
        if (
          ref.elementIds.some(
            (id) => !model.elements.some((e) => e.id === id),
          ) ||
          ref.viewIds.some((id) => !model.views.some((v) => v.id === id))
        )
          throw new CommandError(
            "missing-target",
            "A linked element or view no longer exists.",
          );
        put((model.references ??= []), ref);
        break;
      }
      case "removeReference":
        for (const ref of model.references ?? [])
          if (ref.decisionLinks)
            ref.decisionLinks = ref.decisionLinks.filter(
              (l) => l.document !== c.id,
            );
        model.references = model.references?.filter((r) => r.id !== c.id);
        break;
      case "renameModel":
        model.name = c.name;
        break;
      case "putElement":
        if (
          !extraTypes.has(c.element.type) &&
          !Object.values(layers)
            .flat()
            .includes(c.element.type as any) &&
          input.elements.find((e) => e.id === c.element.id)?.type !==
            c.element.type
        )
          throw new CommandError(
            "unsupported-concept",
            "Choose a supported ArchiMate concept type. Unknown imported concepts may be preserved but not created.",
          );
        if (model.catalog?.fields.length)
          validateFields(
            model,
            c.element,
            model.elements.find((e) => e.id === c.element.id),
          );
        put(model.elements, c.element);
        break;
      case "putRelationship": {
        if (model.catalog?.fields.length)
          validateFields(
            model,
            c.relationship,
            model.relationships.find((e) => e.id === c.relationship.id),
          );
        put(model.relationships, c.relationship);
        break;
      }
      case "setDiagramTheme":
        if (c.theme === "standard") delete view!.diagramTheme;
        else view!.diagramTheme = c.theme;
        break;
      case "putView":
        put(model.views, c.view);
        break;
      case "putOccurrence":
        put(view!.nodes, c.node);
        break;
      case "putConnection":
        put(view!.connections, c.connection);
        break;
      case "removeConnection":
        view!.connections = view!.connections.filter(
          (connection) => connection.id !== c.id,
        );
        break;
      case "removeOccurrence": {
        const ids = new Set([c.id]);
        let count = 0;
        while (count !== ids.size) {
          count = ids.size;
          for (const n of view!.nodes)
            if (n.parentId && ids.has(n.parentId)) ids.add(n.id);
        }
        for (const connection of view!.connections)
          for (const point of connection.routing?.points ?? []) {
            if (point.frameId && ids.has(point.frameId)) {
              const origin = absolutePosition(view!, point.frameId);
              point.x += origin.x;
              point.y += origin.y;
              delete point.frameId;
            }
          }
        view!.nodes = view!.nodes.filter((n) => !ids.has(n.id));
        view!.connections = view!.connections.filter(
          (e) => !ids.has(e.source) && !ids.has(e.target),
        );
        break;
      }
      case "deleteElement": {
        for (const ref of model.references ?? [])
          ref.elementIds = ref.elementIds.filter((id) => id !== c.id);
        const impact = deletionImpact(model, c.id);
        model.elements = model.elements.filter((e) => e.id !== c.id);
        model.relationships = model.relationships.filter(
          (r) => !impact.relationships.includes(r.id),
        );
        for (const v of model.views) {
          const removed = new Set(
            v.nodes.filter((n) => n.elementId === c.id).map((n) => n.id),
          );
          const positions = new Map(
            v.nodes.map((n) => [n.id, absolutePosition(v, n.id)]),
          );
          v.nodes = v.nodes
            .filter((n) => !removed.has(n.id))
            .map((n) =>
              removed.has(n.parentId ?? "")
                ? {
                    ...n,
                    ...positions.get(n.id)!,
                    parentId: undefined,
                    nestingRelationshipId: undefined,
                  }
                : n,
            );
          v.connections = v.connections.filter(
            (e) =>
              !removed.has(e.source) &&
              !removed.has(e.target) &&
              !impact.relationships.includes(e.relationshipId ?? ""),
          );
        }
        break;
      }
      case "deleteRelationship": {
        const removed = new Set([c.id]);
        let count = -1;
        while (count !== removed.size) {
          count = removed.size;
          for (const r of model.relationships)
            if (removed.has(r.source) || removed.has(r.target))
              removed.add(r.id);
        }
        model.relationships = model.relationships.filter(
          (r) => !removed.has(r.id),
        );
        for (const v of model.views) {
          v.connections = v.connections.filter(
            (e) => !removed.has(e.relationshipId ?? ""),
          );
          for (const n of v.nodes)
            if (removed.has(n.nestingRelationshipId ?? ""))
              n.nestingRelationshipId = undefined;
        }
        break;
      }
      case "deleteView":
        for (const e of model.elements)
          if (e.detailViewId === c.id) delete e.detailViewId;
        for (const v of model.views)
          for (const n of v.nodes)
            if (n.viewRef === c.id) {
              delete n.viewRef;
              if (n.kind === "viewReference") n.kind = "text";
            }
        for (const ref of model.references ?? [])
          ref.viewIds = ref.viewIds.filter((id) => id !== c.id);
        if (model.views.length === 1)
          throw new CommandError("last-view", "Keep at least one view.");
        model.views = model.views.filter((v) => v.id !== c.id);
        break;
    }
  }
  if (
    model.references &&
    (model.references.length > 498 ||
      model.references.reduce((n, r) => n + r.data.length, 0) >
        28000000)
  )
    throw new CommandError(
      "references-limit",
      "Reference documents exceed the project limit.",
    );
  if (model.catalog) {
    const ids = new Set(
      [...model.elements, ...model.relationships, ...model.views].map(
        (e) => e.id,
      ),
    );
    for (const f of model.catalog.folders)
      f.items = f.items.filter((id) => ids.has(id));
    model.catalog.templates = model.catalog.templates.filter((id) =>
      model.views.some((v) => v.id === id),
    );
  }
  fitChangedText(input, model);
  for (const v of model.views) {
    if (
      v.notation === "uml" &&
      v.family === "Sequence" &&
      batch.some(
        (c) =>
          ("viewId" in c && c.viewId === v.id) ||
          (c.type === "putView" && c.view.id === v.id) ||
          (c.type === "putRelationship" &&
            v.connections.some(
              (x) => x.relationshipId === c.relationship.id,
            )) ||
          c.type === "deleteElement" ||
          c.type === "deleteRelationship",
      )
    )
      arrangeMessages(model, v);
  }
  if (
    batch.some((c) =>
      [
        "removeConnection",
        "removeOccurrence",
        "deleteElement",
        "deleteRelationship",
      ].includes(c.type),
    )
  ) {
    for (const v of model.views) {
      const prior = input.views.find((x) => x.id === v.id);
      if (!prior) continue;
      const removed = new Set(
        prior.connections
          .filter((c) => !v.connections.some((x) => x.id === c.id))
          .map((c) => c.id),
      );
      let count = -1;
      while (count !== removed.size) {
        count = removed.size;
        for (const c of v.connections)
          if (removed.has(c.source) || removed.has(c.target)) removed.add(c.id);
      }
      v.connections = v.connections.filter((c) => !removed.has(c.id));
    }
  }
  for (const oldView of input.views)
    for (const old of oldView.nodes) {
      const next = model.views
        .find((v) => v.id === oldView.id)
        ?.nodes.find((n) => n.id === old.id);
      if (
        old.locked &&
        next?.locked &&
        ["x", "y", "width", "height", "parentId"].some(
          (k) => old[k] !== next[k],
        )
      )
        throw new CommandError(
          "locked-geometry",
          "Unlock this object before changing its geometry.",
        );
    }
  const stable = (value: unknown) =>
    JSON.stringify(value, (_, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
            Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
          )
        : v,
    );
  // View-space pins travel with both endpoints when a subtree/selection translates.
  for (const v of model.views) {
    const old = input.views.find((x) => x.id === v.id);
    if (!old) continue;
    for (const c of v.connections) {
      const previous = old.connections.find((x) => x.id === c.id);
      if (!previous || stable(c.routing) !== stable(previous.routing)) continue;
      const a = absolutePosition(old, c.source),
        b = absolutePosition(v, c.source);
      const x = absolutePosition(old, c.target),
        y = absolutePosition(v, c.target);
      const dx = b.x - a.x,
        dy = b.y - a.y;
      if ((dx || dy) && dx === y.x - x.x && dy === y.y - x.y) {
        c.bendpoints = c.bendpoints.map((p) => ({ x: p.x + dx, y: p.y + dy }));
        if (c.routing) {
          c.routing.points = c.routing.points.map((p) =>
            p.frameId ? p : { ...p, x: p.x + dx, y: p.y + dy },
          );
          c.routing.resolved = c.routing.resolved?.map((p) => ({
            x: p.x + dx,
            y: p.y + dy,
          }));
          c.routing.signature = undefined;
        }
      }
    }
  }
  const priorRules = new Set(
    relationshipDiagnostics(input).map(
      (d) =>
        `${d.code}:${d.objectId}:${relationshipSignature(input, d.objectId)}`,
    ),
  );
  const ruleErrors = relationshipDiagnostics(model).filter(
    (d) =>
      !priorRules.has(
        `${d.code}:${d.objectId}:${relationshipSignature(model, d.objectId)}`,
      ),
  );
  if (ruleErrors.length)
    throw new CommandError(
      "invalid-relationship",
      ruleErrors[0].message,
      ruleErrors,
    );
  const errors = diagnostics(model).filter(
    (d) => d.severity === "error" && !oldErrors.has(`${d.code}:${d.objectId}`),
  );
  if (errors.length)
    throw new CommandError(
      "invalid-model",
      "Changes would create invalid references.",
      errors,
    );
  if (
    !oldErrors.size ||
    model.links ||
    model.models ||
    model.resources ||
    model.relationships.some((r) => r.endpoints)
  )
    projectIndex(model);
  return model;
}
/** Reconnect a model relationship and reconcile all its visual occurrences atomically. */
export function reconnectRelationship(
  model: Model,
  relationshipId: string,
  source: string,
  target: string,
): Command[] {
  const relationship = model.relationships.find((r) => r.id === relationshipId);
  if (!relationship)
    throw new CommandError(
      "missing-relationship",
      "Relationship does not exist.",
    );
  const commands: Command[] = [
    {
      type: "putRelationship",
      relationship: { ...structuredClone(relationship), source, target },
    },
  ];
  for (const view of model.views) {
    if (!view.connections.some((c) => c.relationshipId === relationshipId))
      continue;
    const connections = view.connections.flatMap((c) => {
      if (c.relationshipId !== relationshipId) return [c];
      // Swap the actual occurrences, even when a concept appears multiple times.
      if (source === relationship.target && target === relationship.source) {
        const route = c.routing;
        return [
          {
            ...c,
            source: c.target,
            target: c.source,
            sourceKind: c.targetKind,
            targetKind: c.sourceKind,
            bendpoints: c.bendpoints.slice().reverse(),
            routing: route && {
              ...route,
              source: route.target,
              target: route.source,
              points: route.points.slice().reverse(),
              label: route.label && { ...route.label, t: 1 - route.label.t },
              resolved: undefined,
              signature: undefined,
            },
          },
        ];
      }
      const occurrence = (concept: string, current: string) => {
        const candidates = [
          ...view.nodes.filter((n) => n.elementId === concept),
          ...view.connections.filter((e) => e.relationshipId === concept),
        ];
        const original = candidates.find((n) => n.id === current);
        if (original) return original;
        if (candidates.length > 1)
          throw new CommandError(
            "ambiguous-occurrence",
            "Choose endpoints in this view explicitly; the model concept has multiple occurrences.",
          );
        return candidates[0];
      };
      const a = occurrence(source, c.source),
        b = occurrence(target, c.target);
      return a && b
        ? [
            {
              ...c,
              source: a.id,
              target: b.id,
              sourceKind: view.nodes.some((n) => n.id === a.id)
                ? ("node" as const)
                : ("connection" as const),
              targetKind: view.nodes.some((n) => n.id === b.id)
                ? ("node" as const)
                : ("connection" as const),
              bendpoints: [],
              routing:
                a.id !== c.source || b.id !== c.target
                  ? {
                      ...automaticReconnectionRouting(c),
                      source: a.id === c.source ? c.routing?.source : undefined,
                      target: b.id === c.target ? c.routing?.target : undefined,
                      resolved: undefined,
                      signature: undefined,
                    }
                  : c.routing,
            },
          ]
        : [];
    });
    const removed = new Set(
      view.connections
        .filter((c) => !connections.some((e) => e.id === c.id))
        .map((c) => c.id),
    );
    let count = -1;
    while (count !== removed.size) {
      count = removed.size;
      for (const c of connections)
        if (removed.has(c.source) || removed.has(c.target)) removed.add(c.id);
    }
    commands.push({
      type: "putView",
      view: {
        ...structuredClone(view),
        nodes: view.nodes.map((n) =>
          n.nestingRelationshipId === relationshipId &&
          (n.elementId !== target ||
            view.nodes.find((p) => p.id === n.parentId)?.elementId !== source)
            ? { ...n, nestingRelationshipId: undefined }
            : structuredClone(n),
        ),
        connections: connections.filter((c) => !removed.has(c.id)),
      },
    });
  }
  return commands;
}
