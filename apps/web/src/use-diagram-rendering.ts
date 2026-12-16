import { propertyText } from "../../../packages/core/src/schemas.js";
import type { Edge } from "@vue-flow/core";
import { computed, type Ref } from "vue";
import { inViewpoint } from "../../../packages/core/src/editor.js";
import {
  label,
  type Model,
  type Point,
  type View,
} from "../../../packages/core/src/model.js";
import { quickAddChoices } from "../../../packages/core/src/quick-add.js";
import { isConnectableType } from "../../../packages/core/src/relationships.js";
import { routeEditIssue } from "../../../packages/core/src/route-editing.js";
import {
  absolutePins,
  routeIntent,
} from "../../../packages/core/src/routing-geometry.js";
import { projectDiagram } from "../../../packages/diagram/src/projection.js";
import type { useEditor } from "./store";
import type { useConnections } from "./use-connections";
export function useDiagramRendering(
  store: ReturnType<typeof useEditor>,
  options: {
    renderModel: Ref<Model>;
    renderView: Ref<View>;
    geometryEpoch: Ref<number>;
    showNestingLines: Ref<boolean>;
    portEditing: Ref<boolean>;
    snapToGrid: Ref<boolean>;
    pendingConnection: ReturnType<typeof useConnections>["pendingConnection"];
    previewEndpoint: ReturnType<typeof useConnections>["previewEndpoint"];
    endpointPreview: ReturnType<typeof useConnections>["endpointPreview"];
    previewView: Ref<View | undefined>;
    pendingPath: Ref<{ id: string; points: Point[] } | undefined>;
    previewType: Ref<string | undefined>;
    connectMode: Ref<boolean>;
    connectStart: Ref<string | undefined>;
  },
) {
  const {
    renderModel,
    renderView,
    geometryEpoch,
    showNestingLines,
    portEditing,
    snapToGrid,
    pendingConnection,
    previewEndpoint,
    endpointPreview,
    previewView,
    pendingPath,
    previewType,
    connectMode,
    connectStart,
  } = options;
  const projection = computed(
    () => (
      geometryEpoch.value,
      projectDiagram(
        renderModel.value,
        renderView.value,
        showNestingLines.value,
      )
    ),
  );
  const nodes = computed(() =>
    projection.value.nodes.map((base) => {
      const n = projection.value.occurrences.get(base.id)!;
      const e = projection.value.elements.get(n.elementId ?? "");
      return {
        ...base,
        class: connectMode.value
          ? n.id === connectStart.value
            ? "connection-source"
            : isConnectableType(e?.type ?? "")
              ? "connection-candidate"
              : "connection-unavailable"
          : undefined,
        draggable: connectMode.value ? false : base.draggable,
        zIndex:
          projection.value.children.has(n.id) || n.kind === "group"
            ? 0
            : 20 + Number(n.style.zOrder ?? 0),
        style: {
          ...base.style,
          opacity:
            (renderView.value.ghostOutsideViewpoint &&
              e &&
              !inViewpoint(renderView.value, e.type)) ||
            (renderView.value.presentation?.enabled &&
              renderView.value.presentation.mutedValues?.includes(
                propertyText(e?.properties[renderView.value.presentation.property]),
              ))
              ? 0.35
              : 1,
        },
        selected: store.selected.includes(n.id),
        connectable: isConnectableType(e?.type ?? ""),
        data: {
          ...base.data,
          connectingElements: connectMode.value,
          singleSelected: store.selected.length === 1,
          quickChoices: e
            ? () => quickAddChoices(store.model, e, store.view.family)
            : undefined,
          canQuickConnect:
            !!e &&
            isConnectableType(e.type) &&
            !connectMode.value &&
            !pendingConnection.value &&
            !portEditing.value,
          primary: store.selected.length > 1 && store.selected[0] === n.id,
          editPorts: portEditing.value && store.selected.includes(n.id),
          minimumWidth: Math.max(
            /Junction$|^UML\./.test(e?.type ?? "") ? 24 : 100,
            ...(projection.value.children.get(n.id) ?? []).map(
              (c) => c.x + c.width + 24,
            ),
          ),
          minimumHeight: Math.max(
            /Junction$/.test(e?.type ?? "")
              ? 24
              : /^UML\./.test(e?.type ?? "")
                ? 16
                : 50,
            ...(projection.value.children.get(n.id) ?? []).map(
              (c) => c.y + c.height + 24,
            ),
          ),
          label: e
            ? label(e) +
              (renderView.value.presentation?.enabled &&
              renderView.value.presentation.labelProperty &&
              e.properties[renderView.value.presentation.labelProperty]
                ? "\n" +
                  e.properties[renderView.value.presentation.labelProperty]
                : "")
            : n.label,
        },
        dragHandle: ".archi-node",
      };
    }),
  );
  const displayNodes = computed(() => [
    ...nodes.value,
    ...projection.value.anchors,
  ]);
  const edgeProjection = computed(() =>
    previewView.value
      ? projectDiagram(
          renderModel.value,
          previewView.value,
          showNestingLines.value,
        )
      : projection.value,
  );
  const movingId = computed(() => endpointPreview.value?.id);
  const edges = computed<Edge[]>(() => {
    const saved = edgeProjection.value.edges.map((base) => {
      const c = edgeProjection.value.connections.get(base.id)!;
      const r = edgeProjection.value.relationships.get(c.relationshipId ?? "");
      const proposed =
        !!previewView.value && !projection.value.connections.has(c.id);
      const movingEndpoint = movingId.value === c.id;
      // The preview port exists only in the draft. Keep Vue Flow anchored to
      // the saved handles so the active drag control stays mounted.
      const savedEdge = movingEndpoint
        ? projection.value.edges.find((e) => e.id === c.id)
        : undefined;
      return {
        ...(savedEdge ?? base),
        // A newly placed port is only in the worker draft. Anchor Vue Flow
        // to an existing handle until the actual port is committed.
        ...(proposed
          ? { sourceHandle: "source:right", targetHandle: "target:left" }
          : {}),
        // Vue Flow merges updates by ID, so explicitly clear preview overrides.
        class: proposed ? "connection-route-preview" : "",
        selectable: !proposed,
        focusable: !proposed,
        selected: proposed || store.selectedEdges.includes(c.id),
        // Visible handles follow accepted geometry; native updaters sit at side centres.
        updatable: false,
        zIndex: 10,
        data: {
          ...base.data,
          routing: {
            ...routeIntent(c),
            resolved: base.data.displayPoints,
          },
          canEdit: !proposed,
          pendingPath:
            pendingPath.value?.id === c.id
              ? pendingPath.value.points
              : undefined,
          previewEndpoint: (move?: Parameters<typeof previewEndpoint>[1]) =>
            previewEndpoint(c.id, move),
          endpointOrigin: savedEdge?.data.displayPoints,
          previewRouting: !!previewView.value && !proposed && !movingEndpoint,
          gridSize: snapToGrid.value ? (renderView.value.gridSize ?? 10) : 0,
          routeIssue: (path: Point[]) =>
            routeEditIssue(renderView.value, c, path),
          pins: absolutePins(renderView.value, routeIntent(c)),
          concept: proposed
            ? "Association"
            : c.kind === "annotation"
              ? "Annotation"
              : r?.type,
          label: r
            ? [label(r), r.type === "Influence" ? r.influenceStrength : ""]
                .filter(Boolean)
                .join(" ")
            : String(c.label ?? ""),
        },
      };
    });
    const c = pendingConnection.value;
    if (!c || c.viewId !== renderView.value.id) return saved;
    // The creation command already routes the connector. Keep that accepted
    // geometry throughout the picker; only preview the relationship notation.
    return saved.map((edge) =>
      edge.id !== c.connectionId
        ? edge
        : {
            ...edge,
            selectable: false,
            updatable: false,
            focusable: false,
            selected: true,
            class: "relationship-preview",
            data: {
              ...edge.data,
              concept: previewType.value ?? edge.data.concept,
              canEdit: false,
            },
          },
    );
  });
  return { nodes, displayNodes, edges };
}
