import type { NodeDragEvent, ViewportTransform } from "@vue-flow/core";
import { ref, shallowRef, type Ref } from "vue";
import {
  applyCommands,
  type Command,
} from "../../../packages/core/src/commands.js";
import {
  alignToGuides,
  type AlignmentGuide,
} from "../../../packages/core/src/guides.js";
import {
  uid,
  type Point,
  type Routing,
} from "../../../packages/core/src/model.js";
import {
  absolutePosition,
  descendants,
  nestOccurrences,
} from "../../../packages/core/src/nesting.js";
import { editedRoute } from "../../../packages/core/src/route-editing.js";
import {
  absolutePins,
  rerouteConnection,
  attachmentPoint,
  connectionPath,
  insertRoutePoints,
  moveRoutePoint,
  routeIntent,
} from "../../../packages/core/src/routing-geometry.js";
import { plain } from "./snapshot";
import type { useEditor } from "./store";
export function useCanvasEdits(
  store: ReturnType<typeof useEditor>,
  options: {
    snapToGrid: Ref<boolean>;
    viewport: Ref<ViewportTransform>;
    geometryEpoch: Ref<number>;
    apply: (commands: Command[]) => Promise<void>;
    safely: (action: () => unknown) => Promise<void>;
    requestNest: (ids: string[], parentId?: string, moves?: Command[]) => void;
  },
) {
  const { snapToGrid, viewport, geometryEpoch, apply, safely, requestNest } =
    options;
  const guides = shallowRef<AlignmentGuide[]>([]);
  const cancelledNodeDrag = ref(false);
  function dragPreview(event: NodeDragEvent) {
    if (cancelledNodeDrag.value || event.nodes.length !== 1) {
      guides.value = [];
      return;
    }
    const n = event.node;
    const result = alignToGuides(
      store.view,
      n.id,
      n.position.x,
      n.position.y,
      snapToGrid.value ? 0 : 6 / viewport.value.zoom,
    );
    guides.value = result.guides;
  }
  function drag(event: NodeDragEvent) {
    guides.value = [];
    if (cancelledNodeDrag.value) {
      cancelledNodeDrag.value = false;
      geometryEpoch.value++;
      return;
    }
    if (!snapToGrid.value && event.nodes.length === 1) {
      const n = event.nodes[0];
      const result = alignToGuides(
        store.view,
        n.id,
        n.position.x,
        n.position.y,
        6 / viewport.value.zoom,
      );
      n.position = { x: result.x, y: result.y };
    }

    const moves: Command[] = event.nodes
      .filter((n) => !store.view.nodes.find((x) => x.id === n.id)?.locked)
      .map((n) => ({
        type: "putOccurrence",
        viewId: store.view.id,
        node: {
          ...plain(store.view.nodes.find((x) => x.id === n.id)!),
          x: n.position.x,
          y: n.position.y,
        },
      }));
    if (!moves.length) return;
    if (event.nodes.length === 1) {
      const id = event.nodes[0].id;
      const draft = applyCommands(plain(store.model), moves),
        view = draft.views.find((v) => v.id === store.view.id)!,
        child = view.nodes.find((n) => n.id === id)!,
        point = absolutePosition(view, id);
      const excluded = descendants(view, [id]);
      const parent = view.nodes
        .filter((n) => !excluded.has(n.id) && n.kind !== "note")
        .filter((n) => {
          const p = absolutePosition(view, n.id);
          return (
            point.x >= p.x &&
            point.y >= p.y + 48 &&
            point.x + child.width <= p.x + n.width &&
            point.y + child.height <= p.y + n.height
          );
        })
        .sort((a, b) => a.width * a.height - b.width * b.height)[0];
      if (parent && parent.id !== child.parentId) {
        requestNest([id], parent.id, moves);
        return;
      }
      if (!parent && child.parentId) {
        void safely(() =>
          store.apply([...moves, ...nestOccurrences(draft, view.id, [id])]),
        );
        return;
      }
    }
    void apply(moves);
  }

  function resize(id: string, event: any) {
    const n = store.view.nodes.find((n) => n.id === id)!;
    if (n.locked) return;
    const p = event.params ?? event;
    void apply([
      {
        type: "putOccurrence",
        viewId: store.view.id,
        node: {
          ...plain(n),
          x: p.x ?? n.x,
          y: p.y ?? n.y,
          width: Math.max(
            p.width,
            ...store.view.nodes
              .filter((c) => c.parentId === id)
              .map((c) => c.x + c.width + 24),
          ),
          height: Math.max(
            p.height,
            ...store.view.nodes
              .filter((c) => c.parentId === id)
              .map((c) => c.y + c.height + 24),
          ),
        },
      },
    ]);
  }
  function movePort(id: string, port: any) {
    const node = store.view.nodes.find((n) => n.id === id);
    if (!node) return;
    apply([
      {
        type: "putOccurrence",
        viewId: store.view.id,
        node: {
          ...plain(node),
          ports: node.ports?.map((p) =>
            p.id === port.id
              ? { ...p, side: port.side, offset: port.offset }
              : p,
          ),
        },
      },
    ]);
  }
  function addPort(id: string, port: any) {
    const node = store.view.nodes.find((n) => n.id === id);
    if (!node) return;
    apply([
      {
        type: "putOccurrence",
        viewId: store.view.id,
        node: {
          ...plain(node),
          ports: [
            ...(node.ports ?? []),
            {
              id: uid(),
              name: `Point ${(node.ports?.length ?? 0) + 1}`,
              side: port.side,
              offset: port.offset,
            },
          ],
        },
      },
    ]);
  }
  function setRouting(id: string, routing: Routing) {
    const c = store.view.connections.find((c) => c.id === id);
    if (!c) return;
    return apply([
      {
        type: "putConnection",
        viewId: store.view.id,
        connection: { ...plain(c), routing: plain(routing) },
      },
    ]);
  }
  function setLabelPosition(id: string, label: Routing["label"]) {
    const c = store.view.connections.find((c) => c.id === id);
    if (c) setRouting(id, { ...routeIntent(c), label });
  }
  const pendingPath = shallowRef<{ id: string; points: Point[] }>();
  async function editRoute(
    id: string,
    event:
      | { kind: "point" | "insert"; index: number; point: Point }
      | { kind: "path"; points: Point[] },
  ) {
    const c = store.view.connections.find((c) => c.id === id);
    if (!c) return;
    if (event.kind === "path") {
      try {
        const routing = editedRoute(plain(store.view), plain(c), event.points);
        store.error = "";
        // The drag grip clears its local preview on release. Keep the validated
        // path visible until the history transaction supplies the accepted one.
        const submitted = { id, points: event.points };
        pendingPath.value = submitted;
        try {
          await setRouting(id, routing);
        } finally {
          if (pendingPath.value === submitted) pendingPath.value = undefined;
        }
      } catch (e) {
        store.error = (e as Error).message;
      }
      return;
    }
    if (event.kind === "point") {
      const r = Number.isFinite(event.point.x)
        ? moveRoutePoint(plain(store.view), plain(c), event.index, event.point)
        : {
            ...routeIntent(plain(c)),
            points: routeIntent(plain(c)).points.filter(
              (_, i) => i !== event.index,
            ),
            resolved: undefined,
          };
      setRouting(id, r);
      return;
    }
    const view = plain(store.view),
      connection = plain(c);
    const path = connectionPath(view, connection);
    const existing = absolutePins(view, routeIntent(connection));
    if (
      [path[0], path.at(-1)!, ...existing].some(
        (p) => Math.hypot(p.x - event.point.x, p.y - event.point.y) < 1,
      )
    )
      return;
    const routing = insertRoutePoints(view, connection, event.index, [
      event.point,
    ]);
    // Inserting a constraint on the line must not change its geometry.
    routing.resolved = path;
    routing.signature = JSON.stringify([
      attachmentPoint(view, connection, "source"),
      attachmentPoint(view, connection, "target"),
      routing.mode,
      routing.style,
      absolutePins(view, routing),
    ]);
    routing.status = connection.routing?.status ?? "ok";
    setRouting(id, routing);
  }
  function reroute(preservePoints: boolean, id?: string) {
    if (id !== undefined) {
      const c = store.view.connections.find((edge) => edge.id === id);
      if (c)
        return apply([
          {
            type: "putConnection",
            viewId: store.view.id,
            connection: rerouteConnection(plain(c), { preservePoints }),
          },
        ]);
      return;
    }
    const view = plain(store.view);
    view.connections = view.connections.map((c) =>
      rerouteConnection(c, { preservePoints }),
    );
    apply([{ type: "putView", view }]);
  }
  return {
    guides,
    cancelledNodeDrag,
    dragPreview,
    drag,
    resize,
    movePort,
    addPort,
    setRouting,
    setLabelPosition,
    editRoute,
    pendingPath,
    reroute,
  };
}
