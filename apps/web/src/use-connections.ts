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
import { placePicker, type Rect } from "./picker-placement";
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
  const pendingConnection = ref<{
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
    viewId: string;
    relationshipId: string;
    connectionId: string;
  }>();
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
    const id = hit?.closest(".vue-flow__node")?.getAttribute("data-id");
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
            targetHandle: handle?.dataset.handleid ?? null,
          }
        : {
            source: id,
            sourceHandle: null,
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
  async function reconnectEdge(
    { edge, connection: next }: Pick<EdgeUpdateEvent, "edge" | "connection">,
    preparations: Command[] = [],
  ) {
    if (reconnectDrag) reconnectDrag.handled = true;
    const current = store.view.connections.find((c) => c.id === edge.id);
    if (!current) return;
    if (current.source === next.source && current.target === next.target) {
      await safely(() =>
        store.apply([
          ...preparations,
          {
            type: "putConnection",
            viewId: store.view.id,
            connection: {
              ...plain(current),
              routing: {
                ...routeIntent(plain(current)),
                source: attachmentFromHandle(next.sourceHandle),
                target: attachmentFromHandle(next.targetHandle),
                resolved: undefined,
                signature: undefined,
              },
            },
          },
        ]),
      );
      return;
    }
    await safely(async () => {
      const a = store.view.nodes.find((n) => n.id === next.source),
        b = store.view.nodes.find((n) => n.id === next.target);
      if (!a?.elementId || !b?.elementId)
        throw Error(
          "Cannot reconnect to a note or visual group. Choose a model element.",
        );
      const r = store.model.relationships.find(
        (r) => r.id === current.relationshipId,
      )!;
      if (
        !permittedRelationships(
          store.model,
          a.elementId,
          b.elementId,
          r.id,
        ).includes(r.type)
      ) {
        throw Error(
          `Cannot reconnect: ${humanize(r.type)} is not supported from ${endpointName(a.id)} to ${endpointName(b.id)}. The original connection is unchanged.`,
        );
      }
      const commands = reconnectRelationship(
        plain(store.model),
        r.id,
        a.elementId,
        b.elementId,
      );
      // Keep the exact occurrence the user dropped onto, even when a concept appears twice.
      commands.push({
        type: "putConnection",
        viewId: store.view.id,
        connection: {
          ...plain(current),
          source: a.id,
          target: b.id,
          bendpoints: [],
          routing: {
            ...automaticReconnectionRouting(plain(current)),
            source: attachmentFromHandle(next.sourceHandle),
            target: attachmentFromHandle(next.targetHandle),
            resolved: undefined,
            signature: undefined,
          },
        },
      });
      // Relationship reconnection replaces affected views. Add the new point
      // after those snapshots, immediately before the final attachment command.
      await store.apply([
        ...commands.slice(0, -1),
        ...preparations,
        commands.at(-1)!,
      ]);
      store.selectEdge(edge.id);
    });
  }
  async function moveEndpoint(
    id: string,
    move: {
      end: "source" | "target";
      nodeId: string;
      side: "left" | "right" | "top" | "bottom";
      offset: number;
    },
  ) {
    const current = store.view.connections.find((c) => c.id === id);
    const node = store.view.nodes.find((n) => n.id === move.nodeId);
    if (!current || !node) return;
    if (!node.elementId) {
      store.error = "Choose a model element to attach this connector.";
      return;
    }
    const port = node.ports?.find(
      (p) => p.side === move.side && Math.abs(p.offset - move.offset) < 0.02,
    ) ?? {
      id: uid(),
      name: `Connection point ${(node.ports?.length ?? 0) + 1}`,
      side: move.side,
      offset: move.offset,
    };
    const preparations: Command[] = node.ports?.some((p) => p.id === port.id)
      ? []
      : [
          {
            type: "putOccurrence",
            viewId: store.view.id,
            node: { ...plain(node), ports: [...(node.ports ?? []), port] },
          },
        ];
    const next = {
      source: current.source,
      target: current.target,
      sourceHandle: attachmentHandle(current.routing?.source, "source") ?? null,
      targetHandle: attachmentHandle(current.routing?.target, "target") ?? null,
    };
    next[move.end] = node.id;
    next[move.end === "source" ? "sourceHandle" : "targetHandle"] =
      `${move.end}:${port.id}`;
    // Reuse relationship validation and commit the new point + attachment in
    // one routed history entry. The opposite endpoint retains its intent.
    const edge = {
      id,
      source: current.source,
      target: current.target,
    } as EdgeUpdateEvent["edge"];
    await reconnectEdge({ edge, connection: next }, preparations);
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
  async function connect(c: Connection) {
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
    pendingConnection.value = {
      source: c.source,
      target: c.target,
      sourceHandle: c.sourceHandle,
      targetHandle: c.targetHandle,
      viewId: store.view.id,
      relationshipId: uid(),
      connectionId: uid(),
    };
    await chooseRelationship("Association", false);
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
    await apply([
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
        connection: sameEndpoints
          ? existing!
          : {
              id: c.connectionId,
              relationshipId: id,
              routing: {
                mode: "automatic",
                style: "orthogonal",
                points: [],
                source: attachmentFromHandle(c.sourceHandle),
                target: attachmentFromHandle(c.targetHandle),
              },
              source: a.id,
              target: b.id,
              bendpoints: [],
              style: {},
            },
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
