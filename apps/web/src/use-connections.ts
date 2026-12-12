import type {
  Connection,
  EdgeMouseEvent,
  EdgeUpdateEvent,
  Node,
  useVueFlow,
  ViewportTransform,
} from "@vue-flow/core";
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import {
  reconnectRelationship,
  type Command,
} from "../../../packages/core/src/commands.js";
import {
  humanize,
  uid,
  type DiagramConnection,
  type Model,
  type View,
} from "../../../packages/core/src/model.js";
import {
  allowedRelationshipTypes,
  permittedRelationships,
} from "../../../packages/core/src/relationships.js";
import {
  automaticReconnectionRouting,
  attachmentFromHandle,
  attachmentHandle,
  routeIntent,
} from "../../../packages/core/src/routing-geometry.js";
import { connectionHit, type ConnectionPick } from "./connection-hit";
import type { BoundaryHit } from "../../../packages/diagram/src/boundary-hit.js";
import type { EndpointMove } from "../../../packages/diagram/src/EndpointControls.vue";
import { placePicker, type Rect } from "./picker-placement";
import { prepareRoutePreview, previewRoutes } from "./routing-client";
import { plain } from "./snapshot";
import type { useEditor } from "./store";
export function useConnections(
  store: ReturnType<typeof useEditor>,
  options: {
    renderModel: Ref<Model>;
    renderView: Ref<View>;
    canvasPane: Ref<HTMLElement | undefined>;
    viewport: Ref<ViewportTransform>;
    nodes: () => Node[];
    notice: Ref<string>;
    connectStart: Ref<string | undefined>;
    connectMode: Ref<boolean>;
    fitView: ReturnType<typeof useVueFlow>["fitView"];
    endpointName: (id: string) => string;
    apply: (commands: Command[]) => Promise<void>;
    safely: (action: () => unknown) => Promise<void>;
    createOnPane: (
      source: string,
      point: { x: number; y: number },
      reverse: boolean,
    ) => void;
  },
) {
  const {
    renderModel,
    renderView,
    canvasPane,
    viewport,
    nodes,
    notice,
    connectStart,
    connectMode,
    fitView,
    endpointName,
    apply,
    safely,
  } = options;
  type Candidate = ConnectionPick & {
    updated?: View["nodes"][number];
    viewId: string;
    relationshipId: string;
    connectionId: string;
  };
  const pendingConnection = ref<Candidate>();
  const hover = shallowRef<Candidate>();
  const previewView = shallowRef<View>();
  function portAt(
    node: View["nodes"][number],
    move: BoundaryHit,
    portId?: string,
  ) {
    const existing = node.ports?.find(
      (p) => p.side === move.side && Math.abs(p.offset - move.offset) < 0.02,
    );
    const port = existing ?? {
      id: portId ?? uid(),
      name: `Connection point ${(node.ports?.length ?? 0) + 1}`,
      side: move.side,
      offset: move.offset,
    };
    return {
      port,
      updated: existing
        ? undefined
        : { ...node, ports: [...(node.ports ?? []), port] },
    };
  }
  function newCandidate(c: ConnectionPick): Candidate {
    const last = hover.value;
    const previous =
      last && last.source === c.source && last.target === c.target
        ? last
        : undefined;
    const candidate: Candidate = {
      ...c,
      viewId: renderView.value.id,
      relationshipId: previous?.relationshipId ?? uid(),
      connectionId: previous?.connectionId ?? uid(),
    };
    const hit = c.boundary;
    if (!hit) return candidate;
    const end = hit.nodeId === c.target ? "target" : "source";
    const key = end === "target" ? "targetHandle" : "sourceHandle";
    const node = renderView.value.nodes.find((n) => n.id === hit.nodeId);
    if (!node || c[key]) return candidate;
    if (hit.offset === 0.5) {
      candidate[key] = end + ":" + hit.side;
    } else {
      const { port, updated } = portAt(
        node,
        hit,
        previous?.updated?.ports?.at(-1)?.id,
      );
      candidate[key] = end + ":" + port.id;
      candidate.updated = updated;
    }
    return candidate;
  }
  function newConnection(c: Candidate): View["connections"][number] {
    return {
      id: c.connectionId,
      relationshipId: c.relationshipId,
      routing: {
        mode: "automatic",
        style: "orthogonal",
        points: [],
        source: attachmentFromHandle(c.sourceHandle),
        target: attachmentFromHandle(c.targetHandle),
      },
      source: c.source,
      target: c.target,
      bendpoints: [],
      style: {},
    };
  }
  watch(
    () => store.selectedEdges[0],
    (id) => {
      if (id) prepareRoutePreview();
    },
  );
  watch(connectStart, (source) => {
    if (source) prepareRoutePreview();
    else if (!pendingConnection.value) hover.value = undefined;
  });
  function previewConnection(c?: ConnectionPick) {
    if (!pendingConnection.value) hover.value = c ? newCandidate(c) : undefined;
  }
  const endpointDraft = shallowRef<{
    id: string;
    nodeId: string;
    view: View;
    original: View;
  }>();
  const endpointPreview = computed(() =>
    endpointDraft.value?.original === renderView.value
      ? endpointDraft.value
      : undefined,
  );
  const draftView = computed(() => {
    if (endpointPreview.value) return endpointPreview.value.view;
    const c = hover.value,
      view = renderView.value;
    if (
      !c ||
      c.viewId !== view.id ||
      view.connections.some((e) => e.id === c.connectionId)
    )
      return;
    return {
      ...view,
      nodes: c.updated
        ? view.nodes.map((n) => (n.id === c.updated!.id ? c.updated! : n))
        : view.nodes,
      connections: [...view.connections, newConnection(c)],
    };
  });
  // Keep the worker warm and coalesce pointer updates. Only a complete solve
  // for the current gesture can replace the last displayed geometry.
  let solving = false;
  let queued: View | undefined;
  async function solveLatest() {
    if (solving) return;
    solving = true;
    try {
      while (queued) {
        const input = queued;
        queued = undefined;
        try {
          const result = await previewRoutes(input);
          if (draftView.value === input) previewView.value = result;
        } catch {
          if (draftView.value === input) previewView.value = undefined;
        }
      }
    } finally {
      solving = false;
    }
  }
  watch(draftView, (draft, previous) => {
    queued = draft;
    // Retain a solved route while sliding on the same destination. Never
    // display the previous target's line under a different target highlight.
    const id = endpointPreview.value?.id ?? hover.value?.connectionId;
    const before = previous?.connections.find((c) => c.id === id);
    const after = draft?.connections.find((c) => c.id === id);
    if (
      !before ||
      !after ||
      before.source !== after.source ||
      before.target !== after.target
    )
      previewView.value = undefined;
    if (draft) void solveLatest();
  });
  onUnmounted(() => {
    queued = undefined;
  });
  const previewType = ref<string>();
  const pickerDocked = ref(false);
  const pickerStyle = ref<Record<string, string>>({ visibility: "hidden" });
  function connectionOptions(c: { source: string; target: string }) {
    const a = store.view.nodes.find((n) => n.id === c.source),
      b = store.view.nodes.find((n) => n.id === c.target);
    return a?.elementId && b?.elementId
      ? permittedRelationships(renderModel.value, a.elementId, b.elementId)
      : [];
  }
  const pendingOptions = computed(() =>
    pendingConnection.value ? connectionOptions(pendingConnection.value) : [],
  );
  function isValidConnection(c: Connection) {
    // Vue Flow probes this for every rendered handle. Full graph validation belongs
    // in the explicit picker/command, not in this per-frame hit-test predicate.
    const view = renderView.value,
      model = renderModel.value;
    const a = model.elements.find(
      (e) => e.id === view.nodes.find((n) => n.id === c.source)?.elementId,
    );
    const b = model.elements.find(
      (e) => e.id === view.nodes.find((n) => n.id === c.target)?.elementId,
    );
    return !!a && !!b && allowedRelationshipTypes(a.type, b.type).length > 0;
  }
  let connectionDrag:
    { nodeId: string; handleId: string | null; handleType: string } | undefined;
  function startConnection({
    nodeId,
    handleId,
    handleType,
  }: {
    nodeId: string | null;
    handleId: string | null;
    handleType: string | null;
  }) {
    prepareRoutePreview();
    connectionDrag =
      nodeId && handleType ? { nodeId, handleId, handleType } : undefined;
  }
  function endConnection(event?: MouseEvent | TouchEvent) {
    const drag = connectionDrag;
    connectionDrag = undefined;
    if (!drag || reconnectDrag || !event) return;
    const point = "changedTouches" in event ? event.changedTouches[0] : event;
    if (!point) return;
    const hit = document.elementFromPoint(point.clientX, point.clientY);
    // Vue Flow handles native handle drops itself. The directional buttons
    // use pointer capture, so resolve their explicit target here too.
    const handle = hit?.closest<HTMLElement>(".vue-flow__handle");
    if (
      handle &&
      (event.type !== "pointerup" || !handle.classList.contains("target"))
    )
      return;
    const pick = connectionHit(
      point,
      viewport.value.zoom,
      hover.value?.boundary,
      true,
    );
    const id = pick?.id;
    if (!id) {
      if (
        hit?.closest(".vue-flow__pane") &&
        renderView.value.nodes.some((n) => n.id === drag.nodeId && n.elementId)
      )
        options.createOnPane(
          drag.nodeId,
          { x: point.clientX, y: point.clientY },
          drag.handleType === "target",
        );
      return;
    }
    void connect(
      drag.handleType === "source"
        ? {
            source: drag.nodeId,
            sourceHandle: drag.handleId,
            target: id,
            targetHandle: pick.handle ?? null,
            boundary: pick.boundary,
          }
        : {
            source: id,
            sourceHandle: pick.handle ?? null,
            boundary: pick.boundary,
            target: drag.nodeId,
            targetHandle: drag.handleId,
          },
    );
  }
  let reconnectDrag:
    { edgeId: string; side: "source" | "target"; handled: boolean } | undefined;
  function startReconnect({ event, edge }: EdgeMouseEvent) {
    const side = (event.target as Element)?.closest(
      ".vue-flow__edgeupdater-source",
    )
      ? "source"
      : "target";
    if (side !== "source" && side !== "target") return;
    reconnectDrag = { edgeId: edge.id, side, handled: false };
    store.error = "";
  }
  function relationshipChanges(current: DiagramConnection, next: Connection) {
    if (current.source === next.source && current.target === next.target)
      return [];
    const view = renderView.value,
      model = renderModel.value;
    const a = view.nodes.find((n) => n.id === next.source),
      b = view.nodes.find((n) => n.id === next.target);
    if (!a?.elementId || !b?.elementId)
      throw Error(
        "Cannot reconnect to a note or visual group. Choose a model element.",
      );
    const r = model.relationships.find((r) => r.id === current.relationshipId);
    if (!r)
      throw Error("This connector has no model relationship to reconnect.");
    if (
      !permittedRelationships(model, a.elementId, b.elementId, r.id).includes(
        r.type,
      )
    )
      throw Error(
        `Cannot reconnect: ${humanize(r.type)} is not supported from ${endpointName(a.id)} to ${endpointName(b.id)}. The original connection is unchanged.`,
      );
    return reconnectRelationship(model, r.id, a.elementId, b.elementId);
  }
  function reattached(
    current: DiagramConnection,
    next: Connection,
  ): DiagramConnection {
    const changed =
      current.source !== next.source || current.target !== next.target;
    return {
      ...current,
      source: next.source,
      target: next.target,
      bendpoints: changed ? [] : current.bendpoints,
      routing: {
        ...(changed
          ? automaticReconnectionRouting(current)
          : routeIntent(current)),
        source: attachmentFromHandle(next.sourceHandle),
        target: attachmentFromHandle(next.targetHandle),
        resolved: undefined,
        signature: undefined,
      },
    };
  }
  async function reconnectEdge(
    { edge, connection: next }: Pick<EdgeUpdateEvent, "edge" | "connection">,
    preparations: Command[] = [],
  ) {
    if (reconnectDrag) reconnectDrag.handled = true;
    const current = renderView.value.connections.find((c) => c.id === edge.id);
    if (!current) return;
    await safely(async () => {
      const changes = relationshipChanges(current, next);
      // Reconnection replaces affected views. Install the port afterwards,
      // then use the exact occurrence selected on the canvas.
      await store.apply([
        ...changes,
        ...preparations,
        {
          type: "putConnection",
          viewId: store.view.id,
          connection: reattached(current, next),
        },
      ]);
      if (changes.length) store.selectEdge(edge.id);
    });
  }
  function placement(id: string, move: EndpointMove) {
    const current = renderView.value.connections.find((c) => c.id === id);
    const node = renderView.value.nodes.find((n) => n.id === move.nodeId);
    if (!current || !node?.elementId) return;
    const { port, updated } = portAt(node, move);
    const next = {
      source: current.source,
      target: current.target,
      sourceHandle: attachmentHandle(current.routing?.source, "source") ?? null,
      targetHandle: attachmentHandle(current.routing?.target, "target") ?? null,
    };
    next[move.end] = node.id;
    next[move.end === "source" ? "sourceHandle" : "targetHandle"] =
      `${move.end}:${port.id}`;
    return {
      current,
      next,
      updated,
    };
  }
  // Validate once per box, not for each pixel along its boundary.
  let checked:
    | {
        original: View;
        id: string;
        source: string;
        target: string;
        view?: View;
      }
    | undefined;
  let committingEndpoint = false;
  function previewEndpoint(id: string, move?: EndpointMove) {
    if (committingEndpoint) return false;
    const original = renderView.value;
    const placementResult = move && placement(id, move);
    if (!placementResult) {
      checked = undefined;
      endpointDraft.value = undefined;
      return false;
    }
    const { current, next, updated } = placementResult;
    if (
      checked?.original !== original ||
      checked.id !== id ||
      checked.source !== next.source ||
      checked.target !== next.target
    ) {
      checked = { original, id, source: next.source, target: next.target };
      try {
        const changes = relationshipChanges(current, next);
        const replacement = changes.find(
          (c) => c.type === "putView" && c.view.id === original.id,
        );
        checked.view =
          replacement?.type === "putView" ? replacement.view : original;
      } catch {
        // The drop handler reports the specific validation error if released.
      }
    }
    const view = checked.view;
    if (!view) {
      endpointDraft.value = undefined;
      return false;
    }
    endpointDraft.value = {
      id,
      nodeId: move.nodeId,
      original,
      view: {
        ...view,
        nodes: updated
          ? view.nodes.map((n) => (n.id === updated.id ? updated : n))
          : view.nodes,
        connections: view.connections.map((c) =>
          c.id === id ? reattached(current, next) : c,
        ),
      },
    };
    return true;
  }
  async function moveEndpoint(id: string, move: EndpointMove) {
    const result = placement(id, move);
    if (!result) {
      store.error = "Choose a model element to attach this connector.";
      return;
    }
    const { current, next, updated } = result;
    const edge = {
      id,
      source: current.source,
      target: current.target,
    } as EdgeUpdateEvent["edge"];
    committingEndpoint = true;
    try {
      await reconnectEdge(
        { edge, connection: next },
        updated
          ? [{ type: "putOccurrence", viewId: store.view.id, node: updated }]
          : [],
      );
    } finally {
      committingEndpoint = false;
      previewEndpoint(id);
    }
  }
  function endReconnect({ event, edge }: EdgeMouseEvent) {
    const drag = reconnectDrag;
    reconnectDrag = undefined;
    if (!drag || drag.handled || drag.edgeId !== edge.id) return;
    const point = "changedTouches" in event ? event.changedTouches[0] : event;
    if (!point) return;
    const node = document
      .elementFromPoint(point.clientX, point.clientY)
      ?.closest(".vue-flow__node");
    const id = node?.getAttribute("data-id");
    if (id)
      void reconnectEdge({
        edge,
        connection: {
          source: drag.side === "source" ? id : edge.source,
          target: drag.side === "target" ? id : edge.target,
          sourceHandle:
            drag.side === "source" ? null : (edge.sourceHandle ?? null),
          targetHandle:
            drag.side === "target" ? null : (edge.targetHandle ?? null),
        },
      });
  }
  function positionRelationshipPicker() {
    const c = pendingConnection.value,
      pane = canvasPane.value;
    if (!c || !pane) return;
    const diagram = pane.querySelector(".vue-flow")?.getBoundingClientRect();
    const bounds = pane.getBoundingClientRect();
    const box = (id: string) =>
      Array.from(pane.querySelectorAll<HTMLElement>(".vue-flow__node"))
        .find((n) => n.dataset.id === id)
        ?.getBoundingClientRect();
    const a = box(c.source),
      b = box(c.target);
    if (!diagram || !a || !b) return;
    if (pickerDocked.value) return;
    const path = pane.querySelector<SVGPathElement>(
      ".relationship-preview .vue-flow__edge-path",
    );
    const matrix = path?.getScreenCTM();
    if (!path || !matrix) {
      schedulePickerPosition();
      return;
    }
    const obstacles: Rect[] = [];
    const length = path.getTotalLength(),
      steps = Math.max(
        1,
        Math.ceil((length * Math.hypot(matrix.a, matrix.b)) / 6),
      );
    let previous: DOMPoint | undefined;
    for (let i = 0; i <= steps; i++) {
      const point = path
        .getPointAtLength((length * i) / steps)
        .matrixTransform(matrix);
      if (previous)
        obstacles.push({
          x: Math.min(previous.x, point.x) - 12,
          y: Math.min(previous.y, point.y) - 12,
          width: Math.abs(point.x - previous.x) + 24,
          height: Math.abs(point.y - previous.y) + 24,
        });
      previous = point;
    }
    const endpointClearance = Math.max(24, 32 * Math.hypot(matrix.a, matrix.b));
    // Leave room for arrowheads, diamonds and both connection handles.
    for (const point of [
      { x: a.right, y: a.top + a.height / 2 },
      { x: b.left, y: b.top + b.height / 2 },
    ])
      obstacles.push({
        x: point.x - endpointClearance,
        y: point.y - endpointClearance,
        width: endpointClearance * 2,
        height: endpointClearance * 2,
      });
    const middle = path.getPointAtLength(length / 2).matrixTransform(matrix);
    const placement = placePicker(
      {
        x: diagram.left + 8,
        y: diagram.top + 8,
        width: diagram.width - 16,
        height: diagram.height - 16,
      },
      obstacles,
      middle,
    );
    if (!placement) {
      // On a cramped canvas, reserve a separate tray instead of covering the route.
      pickerDocked.value = true;
      pickerStyle.value = {
        position: "relative",
        left: "auto",
        top: "auto",
        width: "auto",
        height: "180px",
        maxHeight: "180px",
        flex: "0 0 180px",
        margin: "8px",
        visibility: "visible",
      };
      void nextTick(() => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (pendingConnection.value === c && pickerDocked.value)
              void fitView({
                nodes: [c.source, c.target],
                padding: 0.35,
                duration: 0,
              });
          }),
        );
      });
      return;
    }
    pickerStyle.value = {
      left: `${placement.x - bounds.left}px`,
      top: `${placement.y - bounds.top}px`,
      width: `${placement.width}px`,
      maxHeight: `${placement.height}px`,
      visibility: "visible",
    };
  }
  let pickerFrame = 0;
  function schedulePickerPosition() {
    cancelAnimationFrame(pickerFrame);
    pickerFrame = requestAnimationFrame(positionRelationshipPicker);
  }
  let paneObserver: ResizeObserver;
  async function connect(c: ConnectionPick) {
    connectionDrag = undefined;
    if (!isValidConnection(c)) {
      notice.value =
        "Choose two supported model elements. Notes and visual groups cannot be connected.";
      return;
    }
    connectMode.value = false;
    connectStart.value = undefined;
    previewType.value = undefined;
    pickerDocked.value = false;
    pendingConnection.value = newCandidate(c);
    try {
      await chooseRelationship("Association", false);
    } finally {
      hover.value = undefined;
    }
    await nextTick();
    (
      document.querySelector(
        ".relationship-picker .relationship-choice",
      ) as HTMLElement
    )?.focus();
  }
  async function chooseRelationship(type: string, dismiss = true) {
    const c = pendingConnection.value;
    if (
      !c ||
      c.viewId !== store.view.id ||
      !connectionOptions(c).includes(type)
    )
      return;
    const a = store.view.nodes.find((n) => n.id === c.source)!,
      b = store.view.nodes.find((n) => n.id === c.target)!;
    const id = c.relationshipId;
    const existing = store.view.connections.find(
      (edge) => edge.id === c.connectionId,
    );
    const sameEndpoints =
      existing?.source === a.id && existing?.target === b.id;
    const commands: Command[] = [];
    if (!existing && c.updated)
      commands.push({
        type: "putOccurrence",
        viewId: store.view.id,
        node: c.updated,
      });
    await apply([
      ...commands,
      {
        type: "putRelationship",
        relationship: {
          id,
          type,
          source: a.elementId!,
          target: b.elementId!,
          labels: {},
          documentation: {},
          properties: {},
        },
      },
      {
        type: "putConnection",
        viewId: store.view.id,
        connection: sameEndpoints ? existing! : newConnection(c),
      },
    ]);
    if (dismiss) pendingConnection.value = undefined;
  }
  async function reverseConnection() {
    const c = pendingConnection.value;
    if (!c) return;
    pendingConnection.value = {
      ...c,
      source: c.target,
      target: c.source,
      sourceHandle: c.targetHandle,
      targetHandle: c.sourceHandle,
    };
    await chooseRelationship("Association", false);
  }
  watch(
    () => store.viewId,
    () => {
      pendingConnection.value = undefined;
      hover.value = undefined;
      connectStart.value = undefined;
      connectMode.value = false;
    },
  );

  function dismissOutsidePicker(event: PointerEvent) {
    if (
      pendingConnection.value &&
      event.target instanceof Element &&
      !event.target.closest(".relationship-picker")
    )
      pendingConnection.value = undefined;
  }

  onMounted(() => {
    window.addEventListener("pointerdown", dismissOutsidePicker, true);
    watch(
      [pendingConnection, viewport, nodes],
      () => {
        if (!pendingConnection.value) {
          previewType.value = undefined;
          pickerDocked.value = false;
          pickerStyle.value = { visibility: "hidden" };
        } else {
          if (
            previewType.value &&
            !pendingOptions.value.includes(previewType.value)
          )
            previewType.value = undefined;
          schedulePickerPosition();
        }
      },
      { deep: true, flush: "post" },
    );

    paneObserver = new ResizeObserver(schedulePickerPosition);
    if (canvasPane.value) paneObserver.observe(canvasPane.value);
  });
  onUnmounted(() => {
    window.removeEventListener("pointerdown", dismissOutsidePicker, true);
    paneObserver?.disconnect();
    cancelAnimationFrame(pickerFrame);
  });
  return {
    previewEndpoint,
    endpointPreview,
    previewConnection,
    previewView,
    pendingConnection,
    previewType,
    pickerDocked,
    pickerStyle,
    pendingOptions,
    isValidConnection,
    startReconnect,
    reconnectEdge,
    moveEndpoint,
    endReconnect,
    startConnection,
    endConnection,
    connect,
    chooseRelationship,
    reverseConnection,
  };
}
