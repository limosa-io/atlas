import { languageOf } from "./languages.js";
import { applyCommands, type Command } from "./commands.js";
import { absolutePosition } from "./nesting.js";
import { fitNodeText } from "./text-sizing.js";
import { nextOccurrencePosition } from "./editor.js";
import { permittedRelationships } from "./relationships.js";
import { uid, type Model, type Point, type View, type Port } from "./model.js";

export type ConnectionSide = Port["side"];
const oppositeSide: Record<ConnectionSide, ConnectionSide> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

export function directionalRouting(side: ConnectionSide, reverse = false) {
  return {
    mode: "automatic" as const,
    style: "orthogonal" as const,
    points: [],
    source: {
      mode: "side" as const,
      side: reverse ? oppositeSide[side] : side,
    },
    target: {
      mode: "side" as const,
      side: reverse ? side : oppositeSide[side],
    },
  };
}
type Bounds = Point & { width: number; height: number };
export function connectedPosition(
  source: Bounds,
  size: Pick<Bounds, "width" | "height">,
  side: ConnectionSide,
  obstacles: Bounds[],
) {
  const node = { width: size.width, height: size.height, x: 0, y: 0 };
  node.x = source.x + (source.width - node.width) / 2;
  node.y = source.y + (source.height - node.height) / 2;
  if (side === "left") node.x = source.x - node.width - 100;
  if (side === "right") node.x = source.x + source.width + 100;
  if (side === "top") node.y = source.y - node.height - 100;
  if (side === "bottom") node.y = source.y + source.height + 100;
  // Move outward past occupied space, preserving alignment and all existing nodes.
  for (let i = 0; i <= obstacles.length; i++) {
    const hit = obstacles.find(
      (n) =>
        node.x < n.x + n.width + 24 &&
        node.x + node.width + 24 > n.x &&
        node.y < n.y + n.height + 24 &&
        node.y + node.height + 24 > n.y,
    );
    if (!hit) break;
    if (side === "left") node.x = hit.x - node.width - 100;
    if (side === "right") node.x = hit.x + hit.width + 100;
    if (side === "top") node.y = hit.y - node.height - 100;
    if (side === "bottom") node.y = hit.y + hit.height + 100;
  }
  return { x: node.x, y: node.y };
}

/** Prepare the semantic element and its occurrence as one undoable edit. */
export function addOccurrence(
  model: Model,
  view: View,
  type: string,
  name: string,
  elementId?: string,
  position?: Point,
) {
  const element = elementId
    ? model.elements.find((e) => e.id === elementId)
    : {
        id: uid(),
        type,
        labels: { en: name },
        documentation: {},
        properties: {},
      };
  if (!element) throw Error("The selected element no longer exists.");
  const node = {
    id: uid(),
    kind: "element" as const,
    elementId: element.id,
    x: 0,
    y: 0,
    ...languageOf(element.type).dimensions(element.type),
    style: {},
  };
  fitNodeText(node, element);
  Object.assign(node, position ?? nextOccurrencePosition(view, node));
  const commands: Command[] = [];
  if (!elementId) commands.push({ type: "putElement", element });
  commands.push({ type: "putOccurrence", viewId: view.id, node });
  return { node, element, commands };
}

/** A model relationship and its diagram occurrence must share one identifier. */
export function connectOccurrences(
  viewId: string,
  type: string,
  source: View["nodes"][number],
  target: View["nodes"][number],
  connection?: View["connections"][number],
): Command[] {
  if (!source.elementId || !target.elementId)
    throw Error("Choose two model elements.");
  const id = connection?.relationshipId ?? uid();
  return [
    {
      type: "putRelationship",
      relationship: {
        id,
        type,
        source: source.elementId,
        target: target.elementId,
        labels: {},
        documentation: {},
        properties: {},
      },
    },
    {
      type: "putConnection",
      viewId,
      connection: connection ?? {
        id: uid(),
        relationshipId: id,
        source: source.id,
        target: target.id,
        bendpoints: [],
        style: {},
      },
    },
  ];
}

/** A single semantic edit, shared by browser and programmatic callers. */
export function createConnected(
  model: Model,
  request: {
    viewId: string;
    sourceOccurrence: string;
    targetType?: string;
    targetId?: string;
    name?: string;
    relationshipType: string;
    reverse?: boolean;
    position?: Point;
    placementSide?: ConnectionSide;
  },
) {
  const view = model.views.find((v) => v.id === request.viewId);
  const source = view?.nodes.find((n) => n.id === request.sourceOccurrence);
  if (!view || !source?.elementId)
    throw Error("Choose a model element in the current view.");
  if (!request.targetId && (!request.targetType || !request.name?.trim()))
    throw Error("Choose a type and enter a name.");
  const origin = absolutePosition(view, source.id);
  const { node, element, commands } = addOccurrence(
    model,
    view,
    request.targetType ?? "",
    request.name?.trim() ?? "",
    request.targetId,
    request.position ?? { x: origin.x + source.width + 100, y: origin.y },
  );
  const candidate = request.targetId
    ? model
    : { ...model, elements: [...model.elements, element] };
  const [a, b] = request.reverse
    ? [element.id, source.elementId]
    : [source.elementId, element.id];
  if (
    !permittedRelationships(candidate, a, b).includes(request.relationshipType)
  )
    throw Error("This relationship is not permitted for these elements.");
  const side = request.placementSide;
  if (side) {
    const obstacles = view.nodes.map((n) => ({
      ...n,
      ...absolutePosition(view, n.id),
    }));
    Object.assign(
      node,
      connectedPosition({ ...source, ...origin }, node, side, obstacles),
    );
  }
  const [from, to] = request.reverse ? [node, source] : [source, node];
  commands.push(
    ...connectOccurrences(view.id, request.relationshipType, from, to, {
      id: uid(),
      relationshipId: uid(),
      source: from.id,
      target: to.id,
      bendpoints: [],
      style: {},
      ...(side ? { routing: directionalRouting(side, request.reverse) } : {}),
    }),
  );
  applyCommands(model, commands);
  return { commands, occurrenceId: node.id };
}

export type ExploreOptions = {
  root: string;
  direction: "incoming" | "outgoing" | "both";
  depth: number;
  relationshipType?: string;
  collapsed?: string[];
  limit?: number;
};
/** Bounded graph traversal. This does not derive ArchiMate relationships. */
export function exploreDependencies(model: Model, options: ExploreOptions) {
  const ids = new Set(model.elements.map((e) => e.id));
  if (!ids.has(options.root))
    return {
      elements: [] as string[],
      relationships: [] as string[],
      depths: {} as Record<string, number>,
      parents: {} as Record<string, { element: string; relationship: string }>,
      truncated: false,
    };
  const limit = Math.max(
    1,
    Math.min(150, Math.floor(options.limit ?? 100) || 100),
  );
  const depth = Math.max(0, Math.min(6, Math.floor(options.depth) || 0));
  const collapsed = new Set(options.collapsed);
  const depths: Record<string, number> = Object.create(null);
  depths[options.root] = 0;
  const parents: Record<string, { element: string; relationship: string }> =
    Object.create(null);
  const queue = [options.root];
  let truncated = false;
  const adjacency = new Map<
    string,
    { element: string; relationship: string }[]
  >();
  const relations = model.relationships.filter(
    (r) =>
      ids.has(r.source) &&
      ids.has(r.target) &&
      (!options.relationshipType || r.type === options.relationshipType),
  );
  const add = (a: string, b: string, r: string) => {
    const edges = adjacency.get(a) ?? [];
    edges.push({ element: b, relationship: r });
    adjacency.set(a, edges);
  };
  for (const r of relations) {
    if (options.direction !== "incoming") add(r.source, r.target, r.id);
    if (options.direction !== "outgoing") add(r.target, r.source, r.id);
  }
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (depths[id] >= depth || collapsed.has(id)) continue;
    for (const edge of adjacency.get(id) ?? []) {
      if (Object.hasOwn(depths, edge.element)) continue;
      if (queue.length >= limit) {
        truncated = true;
        continue;
      }
      depths[edge.element] = depths[id] + 1;
      parents[edge.element] = { element: id, relationship: edge.relationship };
      queue.push(edge.element);
    }
  }
  return {
    elements: queue,
    relationships: relations
      .filter(
        (r) =>
          Object.hasOwn(depths, r.source) && Object.hasOwn(depths, r.target),
      )
      .map((r) => r.id),
    depths,
    parents,
    truncated,
  };
}

export function explorationView(
  model: Model,
  options: ExploreOptions,
  name = "Dependency exploration",
): View {
  const graph = exploreDependencies(model, options);
  const mapping = new Map(graph.elements.map((id) => [id, uid()]));
  const rows = new Map<number, number>();
  return {
    id: uid(),
    labels: { en: name },
    documentation: {},
    viewpoint: "",
    nodes: graph.elements.map((id) => {
      const level = graph.depths[id],
        row = rows.get(level) ?? 0;
      rows.set(level, row + 1);
      return {
        id: mapping.get(id)!,
        elementId: id,
        kind: "element",
        x: 40 + level * 300,
        y: 40 + row * 130,
        width: 200,
        height: 84,
        style: {},
      };
    }),
    connections: model.relationships
      .filter((r) => graph.relationships.includes(r.id))
      .map((r) => ({
        id: uid(),
        relationshipId: r.id,
        source: mapping.get(r.source)!,
        target: mapping.get(r.target)!,
        bendpoints: [],
        style: {},
      })),
  };
}
