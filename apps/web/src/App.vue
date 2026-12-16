<script setup lang="ts">
import ConnectionDirection from "./ConnectionDirection.vue";
import {fileFilter} from "../../../packages/processing/src/manifests.js";
import { defineAsyncComponent } from "vue";
import { useVueFlow } from "@vue-flow/core";
import {
  Activity,
  Menu,
  Group,
  Moon,
  Sun,
  Check,
  Cloud,
  Download,
  FilePlus,
  LayoutGrid,
  GalleryHorizontal,
  Link,
  MoreHorizontal,
  PanelLeft,
  Plus,
  Redo2,
  Scan,
  SlidersHorizontal,
  ChevronLeft,
  Undo2,
  Upload,
  X,
} from "lucide-vue-next";
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  toRefs,
  watch,
} from "vue";
import {
  duplicateView,
  presentationLegend,
  selectionFor,
} from "../../../packages/core/src/editor.js";
import type { LayoutStrategy } from "../../../packages/core/src/layout.js";
import type { QuickChoice } from "../../../packages/diagram/src/QuickConnectArrows.vue";
import { addOccurrence, createConnected } from "../../../packages/core/src/modeling.js";
import { defaultElementName } from "../../../packages/core/src/connection-defaults.js";
import AutoLayoutControl from "./AutoLayoutControl.vue";
import type { View } from "../../../packages/core/src/model.js";
import { theme, toggleTheme } from "./theme";
import AtlasBrand from "../../../packages/brand/AtlasBrand.vue";
import ArrangeControls from "./ArrangeControls.vue";
import ContextMenu from "./ContextMenu.vue";
import EditorCanvas from "./EditorCanvas.vue";
import EditorTools from "./EditorTools.vue";
const ExampleGallery = defineAsyncComponent(
  () => import("./ExampleGallery.vue"),
);
const CreateConnected = defineAsyncComponent(
  () => import("./CreateConnected.vue"),
);
import {
  languages,
  extraTypes,
} from "../../../packages/core/src/languages.js";
const family = ref("");
const processEditor = ref<InstanceType<typeof DocumentEditor>>();
const DocumentEditor = defineAsyncComponent(() => import("./DocumentEditor.vue"));
const CatalogDialog = defineAsyncComponent(() => import("./CatalogDialog.vue"));
import ImportGuide from "./ImportGuide.vue";
const FileDialogs = defineAsyncComponent(() => import("./FileDialogs.vue"));
import ModelNavigator from "./ModelNavigator.vue";

import PropertiesInspector from "./PropertiesInspector.vue";
const WorkspaceDialogs = defineAsyncComponent(
  () => import("./WorkspaceDialogs.vue"),
);
import { copyScope } from "../../../packages/core/src/clipboard.js";
import {
  selectionTarget,
  type ContextTarget,
  type MenuAction,
} from "./context-actions";
import { useCanvasEdits } from "./use-canvas-edits";
import { useClipboard } from "./use-clipboard";
import { useConnections } from "./use-connections";
import { useDiagramRendering } from "./use-diagram-rendering";
import { useEditorKeyboard } from "./use-editor-keyboard";
import { useViewHistory } from "./use-view-history";
import { useModelFiles } from "./use-model-files";
import { useNesting } from "./use-nesting";
import { storeToRefs } from "pinia";
import { useWorkspace } from "./use-workspace";
import {
  deletionImpact,
  type Command,
} from "../../../packages/core/src/commands.js";
import type { Point } from "../../../packages/core/src/model.js";
import {
  emptyModel,
  humanize,
  label,
  layers,
  uid,
  type Occurrence,
} from "../../../packages/core/src/model.js";
import {
  absolutePosition,
  dissolveContainer,
  orderedNodes,
} from "../../../packages/core/src/nesting.js";
import { viewSvg } from "./export";
import { plain, useEditor, work } from "./store";
import {
  isConnectableType,
  relationshipDescriptions,
} from "../../../packages/core/src/relationships.js";
const navigator = ref<InstanceType<typeof ModelNavigator>>();
const showOverview = ref(false);
const layoutPreview = ref<View>(),
  layoutBaseline = ref("");
const snapToGrid = ref(true);
const portEditing = ref(false);
const showNestingLines = ref(false),
  geometryEpoch = ref(0),
  groupName = ref("New group");
const paletteDragging = ref(false);
const canvasPane = ref<HTMLElement>();
const location = window.location;
const store = useEditor();
const { viewHistory, forwardHistory, crumbs, previousView, forwardView } =
  useViewHistory(store, openExploredView);
const compactScreen = window.matchMedia("(max-width: 1100px)");
const compact = ref(compactScreen.matches);
const projectMenu = ref<HTMLElement>();
const projectToggle = ref<HTMLButtonElement>();
function resizeWorkbench() {
  compact.value = compactScreen.matches;
}
compactScreen.addEventListener("change", resizeWorkbench);
onUnmounted(() => compactScreen.removeEventListener("change", resizeWorkbench));

function finishMenuAction(event: MouseEvent) {
  const button = (event.target as Element).closest("button");
  if (
    !compact.value ||
    !button ||
    button.matches(".project-name, .auto-layout-toggle")
  ) return;
  projectMenu.value?.hidePopover();
  projectToggle.value?.focus();
}

const {
  fitView,
  onNodesInitialized,
  dimensions,
  zoomIn,
  zoomOut,
  panBy,
  screenToFlowCoordinate,
  viewport,
  getSelectedNodes,
  getSelectedEdges,
} = useVueFlow();
// Vue Flow also snaps positions during mount. Preserve recovered coordinates
// and wait for measured node bounds before fitting the initial viewport.
const canvasReady = ref(false);
onNodesInitialized(() => {
  if (canvasReady.value) return;
  canvasReady.value = true;
  void fitView({ padding: 0.3 });
});
// Keep the same diagram point centered through rotation and drawer breakpoints.
watch(dimensions, (size, previous) => {
  if (!canvasReady.value || !previous.width || size.width === previous.width) return;
  panBy({
    x: (size.width - previous.width) / 2,
    y: (size.height - previous.height) / 2,
  });
});
const navigation = ref(false),
  inspector = ref(false),
  tab = ref<"model" | "palette">("model"),
  modal = ref(""),
  busy = ref(false),
  notice = ref(""),
  fileInput = ref<HTMLInputElement>(),
  connectMode = ref(false),
  connectStart = ref<string>(),
  localProjects = ref<any[]>([]),
  notation = ref("archimate"),
  usePresentationTheme = ref(false),
  processTarget = ref(""),
  processName = ref(""),
  viewName = ref(""),
  rename = ref(false);
const {
  pendingNest,
  pendingNestModel,
  nestOptions,
  requestNest,
  finishNest,
  groupSelection,
} = useNesting(store, modal, groupName, safely);
const {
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
} = useCanvasEdits(store, {
  snapToGrid,
  viewport,
  geometryEpoch,
  apply,
  safely,
  requestNest,
});
const { copy, paste, duplicate, hasClipboard } = useClipboard(
  store,
  notice,
  apply,
);
const files = reactive(
  useModelFiles(store, {
    processSvg: () => processEditor.value?.exportSvg(),
    busy,
    modal,
    safely,
    fit: () => fitView({ padding: 0.2 }),
  }),
);
const { ack } = toRefs(files);
const { openFile, analysis } = files;
type ConnectionSide = "top" | "right" | "bottom" | "left";
const connectedDraft = ref<{
  sourceId: string;
  viewId: string;
  placementSide?: ConnectionSide;
  position?: Point;
  reverse?: boolean;
}>();
function openConnected(
  sourceId: string,
  position?: Point,
  reverse = false,
  placementSide?: ConnectionSide,
) {
  store.setSelection([sourceId]);
  connectedDraft.value = {
    sourceId,
    viewId: store.view.id,
    position,
    reverse,
    placementSide,
  };
  connectMode.value = false;
  connectStart.value = undefined;
  modal.value = "create-connected";
}
function quickConnect(sourceId: string, side: ConnectionSide, choice?: QuickChoice) {
  if (!choice) return openConnected(sourceId, undefined, false, side);
  void safely(async () => {
    const result = createConnected(plain(store.model), {
      viewId: store.view.id,
      sourceOccurrence: sourceId,
      placementSide: side,
      targetType: choice.id,
      name: defaultElementName(choice.id),
      relationshipType: choice.relationship,
    });
    await store.apply(result.commands);
    await finishConnected(result.occurrenceId, sourceId);
  });
}
async function finishConnected(id: string, sourceId = connectedDraft.value?.sourceId) {
  const zoom = viewport.value.zoom;
  modal.value = "";
  store.setSelection([id]);
  await nextTick();
  await fitView({
    nodes: [id, sourceId ?? id],
    padding: 0.3,
    minZoom: zoom,
    maxZoom: zoom,
    duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 360,
    // Linear spatial interpolation keeps zoom fixed; the transition still eases.
    interpolate: "linear",
  });
}
async function openExploredView(id: string) {
  store.viewId = id;
  store.setSelection();
  modal.value = "";
  await nextTick();
  await fitView({ padding: 0.2 });
}
const workspace = reactive(useWorkspace(store, modal, safely));
const { cloudDialog, openCloud } = workspace;
// Keep geometry scans off Vue's deep proxy graph; one snapshot per model revision.
const relationshipLabelPreview = ref<{ id: string; value: string }>();
const snapshot = computed(() => plain(store.model));
const renderModel = computed(() => {
  const model = snapshot.value, draft = relationshipLabelPreview.value;
  if (!draft) return model;
  const relationships = model.relationships.map(r =>
    r.id === draft.id ? { ...r, labels: { ...r.labels, en: draft.value } } : r,
  );
  return { ...model, relationships };
});
const renderView = computed(() =>
  renderModel.value.views.find((v) => v.id === store.view.id)!,
);
function endpointName(id: string) {
  const n = store.view.nodes.find((n) => n.id === id);
  const e = store.model.elements.find((e) => e.id === n?.elementId);
  return e ? label(e) || humanize(e.type) : n?.label || "Visual frame";
}
const {
  previewConnection,
  previewView,
  previewEndpoint,
  endpointPreview,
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
} = useConnections(store, {
  renderModel,
  renderView,
  canvasPane,
  viewport,
  nodes: () => nodes.value,
  notice,
  connectStart,
  connectMode,
  fitView,
  endpointName,
  apply,
  safely,
  createOnPane: (id, point, reverse) =>
    openConnected(id, screenToFlowCoordinate(point), reverse),
});
const { nodes, displayNodes, edges } = useDiagramRendering(store, {
  renderModel,
  renderView,
  geometryEpoch,
  showNestingLines,
  portEditing,
  snapToGrid,
  pendingConnection,
  pendingPath,
  previewView,
  previewEndpoint,
  endpointPreview,
  previewType,
  connectMode,
  connectStart,
});
const { selectedElement, relationship } = storeToRefs(store);
async function safely(action: () => unknown) {
  store.error = "";
  try {
    await action();
  } catch (e) {
    store.error = (e as Error).message;
  }
}
function apply(c: Parameters<typeof store.apply>[0]) {
  return safely(() => store.apply(c));
}
const contextMenu = ref<{
  x: number;
  y: number;
  target: ContextTarget;
  viewId: string;
  actions: MenuAction[];
  invoker: HTMLElement | null;
}>();
const placement = ref<{ point: Point; viewId: string }>();
const deleteElementId = ref<string>();
const deleteTarget = computed(() =>
  store.model.elements.find((e) => e.id === deleteElementId.value),
);
function requestDelete(id: string) {
  deleteElementId.value = id;
  modal.value = "delete";
}
function closeContext(restore = false) {
  const invoker = contextMenu.value?.invoker;
  contextMenu.value = undefined;
  if (restore) (invoker?.isConnected ? invoker : canvasPane.value)?.focus();
}
function showProperties(rename = false) {
  inspector.value = true;
  navigation.value = false;
  void nextTick(() => {
    const input = document.querySelector<HTMLInputElement>(
      ".inspector input:not([type=checkbox])",
    );
    if (rename) {
      input?.focus();
      input?.select();
    } else
      document
        .querySelector<HTMLElement>(".inspector button, .inspector input")
        ?.focus();
  });
}
function openArrange() {
  const details =
    document.querySelector<HTMLDetailsElement>(".arrange-controls");
  if (details) {
    details.open = true;
    details.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }
}
function openCreation(existing: boolean, point: Point) {
  placement.value = { point, viewId: store.view.id };
  tab.value = existing ? "model" : "palette";
  navigator.value?.resetFilters();
  navigation.value = true;
  inspector.value = false;
  void nextTick(() =>
    document.querySelector<HTMLInputElement>(".search input")?.focus(),
  );
}
function openContext(
  event: MouseEvent | KeyboardEvent | TouchEvent,
  target: ContextTarget,
) {
  if (
    (event.target as HTMLElement)?.closest(
      "input,textarea,select,[contenteditable=true]",
    )
  )
    return;
  if (modal.value || pendingConnection.value) return;
  event.preventDefault();
  event.stopPropagation();
  closeContext();
  connectMode.value = false;
  connectStart.value = undefined;
  const source = event.target as HTMLElement;
  const invoker =
    source.closest<HTMLElement>(
      "button,.vue-flow__node,.vue-flow__edge,.element-row,.view-row",
    ) ??
    canvasPane.value ??
    null;
  const rect = invoker?.getBoundingClientRect();
  const pointer = event instanceof MouseEvent && event.type === "contextmenu";
  const x = pointer ? event.clientX : (rect?.left ?? 0) + 16;
  const y = pointer ? event.clientY : (rect?.bottom ?? 0);
  const pane = canvasPane.value?.getBoundingClientRect();
  const point = screenToFlowCoordinate(
    pointer
      ? { x, y }
      : {
          x: (pane?.left ?? 0) + (pane?.width ?? 0) / 2,
          y: (pane?.top ?? 0) + (pane?.height ?? 0) / 2,
        },
  );
  if (target.kind === "node" && !store.selected.includes(target.id!))
    store.setSelection([target.id!]);
  if (target.kind === "edge")
    store.selectEdge(target.id!, store.selectedEdges.includes(target.id!));
  const actions: MenuAction[] = [];
  const item = (
    id: string,
    label: string,
    run: () => unknown,
    extra: Partial<MenuAction> = {},
  ) => actions.push({ id, label, run, ...extra });
  const properties = () => showProperties();
  if (target.kind === "pane") {
    item("new", "Add element…", () => openCreation(false, point));
    item("existing", "Add existing element…", () => openCreation(true, point));
    item("note", "Add note", () => addNote("note", point));
    item("group", "Add visual group", () => addNote("group", point));
    item("paste", "Paste here", () => paste(point), {
      separator: true,
      disabled: !hasClipboard(),
    });
    item("all", "Select all", () => selectMode("all"), {
      shortcut: "Ctrl/⌘ A",
    });
    item("fit", "Fit view", () => fitView({ padding: 0.2 }));
  } else if (target.kind === "bpmn") {
    const process = store.model.references?.find(
      (r) => ["bpmn", "dmn"].includes(r.format) && r.id === target.id,
    );
    if (!process) return;
    const open = () => {
      store.openBpmn(process.id);
      navigation.value = false;
    };
    item("open", "Open", open);
    item("rename", "Rename", () => {
      processTarget.value = process.id;
      processName.value = process.name;
      modal.value = "rename-bpmn";
    });
    item("duplicate", "Duplicate view", () =>
      store.apply([{type:"putReference",reference:{...process,id:uid(),name:process.name+" copy"}}]),
    );
    item("links", "ArchiMate links…", () => {
      open();
      modal.value = "references";
    });
    item("delete", "Delete view…", () => {
      processTarget.value = process.id;
      processName.value = process.name;
      modal.value = "delete-bpmn";
    }, {danger:true,separator:true});
  } else if (target.kind === "view") {
    const open = () => {
      store.viewId = target.id!;
      if (store.bpmnId) store.openBpmn();
      store.setSelection();
      navigation.value = false;
    };
    item("open", "Open", open);
    item("rename", "Rename", () => {
      open();
      showProperties(true);
    });
    item("duplicate", "Duplicate view", () =>
      apply(duplicateView(plain(store.model), target.id!)),
    );
  } else if (target.kind === "element") {
    const element = store.model.elements.find((e) => e.id === target.id);
    if (!element) return;
    item("add", "Add occurrence to current view", () =>
      add(element.type, element.id),
    );
    item("locate", "Locate in diagram", () => locate(element.id), {
      disabled: !store.model.views.some((v) =>
        v.nodes.some((n) => n.elementId === element.id),
      ),
    });
    item("analyze", "Analyze dependencies", () => analysis(element.id));
    item("delete", "Delete from model…", () => requestDelete(element.id), {
      danger: true,
      separator: true,
    });
  } else {
    const nodes = [...store.selected],
      edges = [...store.selectedEdges];
    const single = nodes.length + edges.length === 1;
    const node = single
      ? store.view.nodes.find((n) => n.id === nodes[0])
      : undefined;
    if (single) item("properties", "Properties", properties);
    if (node) {
      item("rename", "Rename", () => showProperties(true), { shortcut: "F2" });
      const element = store.model.elements.find((e) => e.id === node.elementId);
      if (element && isConnectableType(element.type))
        item("create-connected", "Create connected element…", () =>
          openConnected(node.id),
        );
      if (element && isConnectableType(element.type))
        item("connect", "Connect from here", () => {
          connectMode.value = true;
          connectStart.value = node.id;
          notice.value = "";
        });
      if (node.kind === "viewReference")
        item("open", "Open linked view", () => openViewReference(node.id));
      if (node.parentId)
        item("unnest", "Move out of container", () => requestNest([node.id]));
      if (store.view.nodes.some((n) => n.parentId === node.id)) {
        item(
          "collapse",
          node.collapsed ? "Expand container" : "Collapse container",
          () =>
            apply([
              {
                type: "putOccurrence",
                viewId: store.view.id,
                node: { ...plain(node), collapsed: !node.collapsed },
              },
            ]),
        );
        item("dissolve", "Dissolve container in view", () =>
          apply(dissolveContainer(plain(store.model), store.view.id, node.id)),
        );
      }
    }
    const scope = copyScope(store.view, nodes);
    if (
      nodes.length &&
      edges.every((id) => scope.connections.some((c) => c.id === id))
    ) {
      item("copy", "Copy", copy, { separator: true, shortcut: "Ctrl/⌘ C" });
      item(
        "duplicate",
        node?.elementId ? "Duplicate occurrence" : "Duplicate",
        duplicate,
        { shortcut: "Ctrl/⌘ D" },
      );
    }
    if (nodes.length && !edges.length) {
      if (nodes.length > 1)
        item("group", "Group selection…", () => {
          groupName.value = "New group";
          modal.value = "group";
        });
      item("arrange", "Arrange…", openArrange);
    }
    if (
      single &&
      edges.length &&
      store.view.connections.find((c) => c.id === edges[0])?.kind !==
        "annotation"
    )
      item("routing", "Routing…", () => {
        properties();
        void nextTick(() =>
          document
            .querySelector<HTMLElement>(
              ".routing-inspector input,.routing-inspector select,.routing-inspector button",
            )
            ?.focus(),
        );
      });
    const children = scope.nodes.filter((n) => !nodes.includes(n.id)).length;
    item(
      "remove",
      children
        ? `Remove from view (includes ${children} contained objects)`
        : "Remove from view",
      remove,
      { separator: true, shortcut: "Del" },
    );
    if (node?.elementId)
      item(
        "delete",
        "Delete from model…",
        () => requestDelete(node.elementId!),
        { danger: true },
      );
  }
  contextMenu.value = { x, y, target, actions, viewId: store.view.id, invoker };
}
function chooseContext(action: MenuAction) {
  if (
    !contextMenu.value ||
    contextMenu.value.viewId !== store.view.id ||
    action.disabled
  )
    return;
  const { target } = contextMenu.value;
  const exists =
    target.kind === "pane" ||
    (target.kind === "node" &&
      store.view.nodes.some((n) => n.id === target.id)) ||
    (target.kind === "edge" &&
      store.view.connections.some((c) => c.id === target.id)) ||
    (target.kind === "element" &&
      store.model.elements.some((e) => e.id === target.id)) ||
    (target.kind === "bpmn" &&
      store.model.references?.some(
        (r) => ["bpmn", "dmn"].includes(r.format) && r.id === target.id,
      )) ||
    (target.kind === "view" &&
      store.model.views.some((v) => v.id === target.id));
  closeContext(true);
  if (!exists) return;
  void safely(async () => {
    await action.run();
    await nextTick();
    if (document.activeElement === document.body && !modal.value)
      canvasPane.value?.focus();
  });
}
function contextKey(event: KeyboardEvent, target: ContextTarget) {
  if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
    openContext(event, target);
}
watch(
  () => store.model,
  () => closeContext(),
);
watch(
  () => store.viewId,
  () => {
    closeContext();
    placement.value = undefined;
  },
);
watch(viewport, () => closeContext(), { deep: true });
watch(modal, (value) => {
  if (value) closeContext();
});
watch(navigation, (value) => {
  if (!value) placement.value = undefined;
});

function add(
  type: string,
  elementId?: string,
  position?: { x: number; y: number },
) {
  position ??=
    placement.value?.viewId === store.view.id
      ? placement.value.point
      : undefined;
  placement.value = undefined;
  const point = position
    ? { x: Math.round((position.x - 100) / 10) * 10, y: Math.round((position.y - 42) / 10) * 10 }
    : type === "UML.Lifeline"
      ? { x: 60 + store.view.nodes.length * 240, y: 60 }
      : undefined;
  const { node, commands } = addOccurrence(
    store.model, store.view, type, defaultElementName(type), elementId, point,
  );
  const parent = position
    ? store.view.nodes
        .filter(
          (n) =>
            n.kind !== "note" &&
            n.width >= node.width + 48 &&
            n.height >= node.height + 88,
        )
        .filter((n) => {
          const p = absolutePosition(store.view, n.id);
          return (
            position.x > p.x &&
            position.x < p.x + n.width &&
            position.y > p.y + 48 &&
            position.y < p.y + n.height
          );
        })
        .sort((a, b) => a.width * a.height - b.width * b.height)[0]
    : undefined;
  void safely(async () => {
    await store.apply(commands);
    store.setSelection([node.id]);
    navigation.value = false;
    inspector.value = true;
    if (parent) requestNest([node.id], parent.id);
  });
}
function addNote(kind: "note" | "group", position?: Point) {
  const node: Occurrence = {
    id: uid(),
    kind,
    label: kind === "note" ? "Add a note" : "Group",
    x: position?.x ?? 120,
    y: position?.y ?? 120,
    width: kind === "group" ? 500 : 200,
    height: kind === "group" ? 300 : 100,
    style: {},
  };
  void apply([{ type: "putOccurrence", viewId: store.view.id, node }]);
  store.setSelection([node.id]);
}
function selectCanvasObjects() {
  store.setSelection(
    getSelectedNodes.value
      .filter((n) => n.type !== "connectionAnchor")
      .map((n) => n.id),
    getSelectedEdges.value.map((e) => e.id),
  );
}
function select(id: string, shift = false) {
  if (!shift && connectMode.value) store.selectedEdges = [];
  if (connectMode.value) {
    const node = store.view.nodes.find((n) => n.id === id);
    if (
      !isConnectableType(
        store.model.elements.find((e) => e.id === node?.elementId)?.type ?? "",
      )
    ) {
      notice.value =
        "Select a model element, rather than a note or visual group.";
      return;
    }
    if (!connectStart.value) {
      connectStart.value = id;
      notice.value = "";
    } else {
      void connect({
        source: connectStart.value,
        target: id,
        sourceHandle: null,
        targetHandle: null,
      });
      connectStart.value = undefined;
      connectMode.value = false;
      notice.value = "";
    }
    return;
  }
  store.setSelection(
    shift ? [...new Set([...store.selected, id])] : [id],
    shift ? store.selectedEdges : [],
  );
  if (!shift && window.matchMedia("(pointer: coarse)").matches)
    void nextTick(() => revealConnectionButtons(id));
}

function revealConnectionButtons(id: string) {
  const canvas = canvasPane.value?.querySelector(".vue-flow");
  const controls = canvas?.querySelectorAll(
    `.vue-flow__node[data-id="${CSS.escape(id)}"] .quick-connect-arrows > button`,
  );
  if (!canvas || !controls?.length) return;
  const area = canvas.getBoundingClientRect();
  const buttons = Array.from(controls, (button) => button.getBoundingClientRect());
  // Avoid moving a large box if both opposite controls cannot fit at this zoom.
  function shift(start: number, end: number, low: "left" | "top", high: "right" | "bottom") {
    const min = start + 4 - Math.min(...buttons.map(b => b[low]));
    const max = end - 4 - Math.max(...buttons.map(b => b[high]));
    return min > max ? 0 : Math.max(min, Math.min(0, max));
  }
  panBy({
    x: shift(area.left, area.right, "left", "right"),
    y: shift(area.top, area.bottom, "top", "bottom"),
  });
}
function paletteOver(event: DragEvent) {
  if (event.dataTransfer?.types.includes("Files") || event.dataTransfer?.types.includes("application/x-archimate-element")) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }
}
function dropElement(event: DragEvent) {
  const file=event.dataTransfer?.files[0];
  if(file){event.preventDefault();void files.readFile(file);return;}
  const data = event.dataTransfer?.getData("application/x-archimate-element");
  paletteDragging.value = false;
  if (!data) return;
  event.preventDefault();
  try {
    const payload = JSON.parse(data);
    if (payload.elementId) {
      if (
        !store.model.elements.some(
          (e) => e.id === payload.elementId && e.type === payload.type,
        )
      )
        return;
    } else if (
      !extraTypes.has(payload.type) &&
      !Object.values(layers).flat().includes(payload.type)
    )
      return;
    add(
      payload.type,
      payload.elementId,
      screenToFlowCoordinate({ x: event.clientX, y: event.clientY }),
    );
  } catch {
    store.error = "Could not add this element. Try dragging it again.";
  }
}
function remove() {
  const commands: Command[] = store.selectedEdges.map((id) => ({
    type: "removeConnection",
    viewId: store.view.id,
    id,
  }));
  commands.push(
    ...store.selected.map((id) => ({
      type: "removeOccurrence" as const,
      viewId: store.view.id,
      id,
    })),
  );
  const result = commands.length ? apply(commands) : Promise.resolve();
  store.setSelection();
  return result;
}

const layoutStrategy = ref<LayoutStrategy>("flow");
const layoutDirection = ref("RIGHT");
const layoutAutomaticRouting = ref(true);
const preservePoints = ref(false);
async function layout() {
  busy.value = true;
  await safely(async () => {
    if(store.bpmn) return processEditor.value?.layout(layoutStrategy.value,layoutDirection.value,layoutAutomaticRouting.value);
    const view = await work({
      type: "layout",
      view: store.view,
      strategy: layoutStrategy.value,
      automaticRouting: layoutAutomaticRouting.value,
      preservePoints: preservePoints.value,
      direction: layoutDirection.value,
      elements: store.model.elements,
    });
    await store.apply([{ type: "putView", view }]);
    await nextTick();
    fitView({ padding: 0.2 });
  });
  busy.value = false;
}
async function previewLayout(
  direction: string,
  selected: boolean,
  strategy: LayoutStrategy,
) {
  busy.value = true;
  await safely(async () => {
    if (selected && !store.selected.length)
      throw Error("Select objects to lay out.");
    layoutBaseline.value = JSON.stringify(plain(store.view));
    layoutPreview.value = await work({
      type: "layout",
      view: store.view,
      direction,
      strategy,
      automaticRouting: layoutAutomaticRouting.value,
      preservePoints: preservePoints.value,
      elements: store.model.elements,
      ids: selected ? store.selected : undefined,
    });
    modal.value = "layout-preview";
  });
  busy.value = false;
}
async function acceptLayout() {
  if (layoutBaseline.value !== JSON.stringify(plain(store.view))) {
    store.error = "The view changed. Preview the layout again.";
    return;
  }
  if (layoutPreview.value)
    await apply([{ type: "putView", view: plain(layoutPreview.value) }]);
  modal.value = "";
  layoutPreview.value = undefined;
}
function renameOccurrence(id: string, name: string) {
  const node = store.view.nodes.find((n) => n.id === id);
  if (!node) return;
  const element = store.model.elements.find((e) => e.id === node.elementId);
  void apply(
    element
      ? [
          {
            type: "putElement",
            element: {
              ...plain(element),
              labels: { ...element.labels, en: name },
            },
          },
        ]
      : [
          {
            type: "putOccurrence",
            viewId: store.view.id,
            node: { ...plain(node), label: name },
          },
        ],
  );
}
function selectMode(mode: "all" | "similar" | "complete" | "neighbors") {
  const selection = selectionFor(store.view, store.model, store.selected, mode);
  store.setSelection(selection.nodes, selection.edges);
}
async function locateOccurrence(id: string, kind = "node") {
  let target =
    kind === "connection"
      ? store.view.connections.find((c) => c.id === id)?.source
      : id;
  const visited = new Set<string>();
  while (
    target &&
    !store.view.nodes.some((n) => n.id === target) &&
    !visited.has(target)
  ) {
    visited.add(target);
    target = store.view.connections.find((c) => c.id === target)?.source;
  }
  const ancestors: Command[] = [];
  let n = store.view.nodes.find((n) => n.id === target);
  while (n?.parentId) {
    n = store.view.nodes.find((p) => p.id === n!.parentId);
    if (n?.collapsed)
      ancestors.push({
        type: "putOccurrence",
        viewId: store.view.id,
        node: { ...plain(n), collapsed: false },
      });
  }
  if (ancestors.length) await apply(ancestors);
  if (kind === "connection") store.selectEdge(id);
  else store.setSelection([id]);
  await nextTick();
  fitView({ nodes: target ? [target] : [], padding: 0.4 });
}
function openViewReference(id: string) {
  const n = store.view.nodes.find((n) => n.id === id);
  const target=n?.viewRef??store.model.elements.find(e=>e.id===n?.elementId)?.detailViewId;
  if(target&&store.model.views.some(v=>v.id===target))void openExploredView(target);
}
const overviewBounds = computed(() => {
  const points = store.view.nodes.map((n) => ({
    ...absolutePosition(store.view, n.id),
    w: n.width,
    h: n.height,
  }));
  const x = Math.min(0, ...points.map((p) => p.x)) - 20,
    y = Math.min(0, ...points.map((p) => p.y)) - 20;
  return `${x} ${y} ${Math.max(500, ...points.map((p) => p.x + p.w)) - x + 20} ${Math.max(300, ...points.map((p) => p.y + p.h)) - y + 20}`;
});
const legendItems = computed(() => presentationLegend(store.model, store.view));
function toggleLegend(value: string) {
  const p = store.view.presentation;
  if (!p) return;
  const muted = new Set(p.mutedValues ?? []);
  muted.has(value) ? muted.delete(value) : muted.add(value);
  void apply([
    {
      type: "putView",
      view: {
        ...plain(store.view),
        presentation: { ...plain(p), mutedValues: [...muted] },
      },
    },
  ]);
}
function locate(id: string, viewId?: string) {
  for (const v of store.model.views.filter((v) => !viewId || v.id === viewId)) {
    if (v.id === id) {
      store.viewId = v.id;
      modal.value = "";
      inspector.value = true;
      return;
    }
    const c = v.connections.find((c) => c.id === id || c.relationshipId === id);
    if (c) {
      store.viewId = v.id;
      modal.value = "";
      inspector.value = !compact.value;
      void nextTick(() => locateOccurrence(c.id, "connection"));
      return;
    }
    const n = v.nodes.find((n) => n.id === id || n.elementId === id);
    if (n) {
      store.viewId = v.id;
      modal.value = "";
      void nextTick(() => locateOccurrence(n.id));
      return;
    }
  }
  notice.value = "This object has no visual occurrence in a view.";
}
async function changeProcess(remove = false) {
  const process = store.model.references?.find(
    (r) => ["bpmn", "dmn"].includes(r.format) && r.id === processTarget.value,
  );
  if (!process || busy.value || (!remove && !processName.value.trim())) return;
  busy.value = true;
  await safely(async () => {
    await store.apply([remove
      ? {type:"removeReference",id:process.id}
      : {type:"putReference",reference:{...process,name:processName.value.trim()}}]);
    modal.value = "";
  });
  busy.value = false;
}
watch(()=>store.bpmn?.id,()=>{
  inspector.value=navigation.value=connectMode.value=false;
  if(store.bpmn&&layoutStrategy.value==="archimate")layoutStrategy.value="flow";
  pendingConnection.value=undefined;
  connectStart.value=placement.value=undefined;
  closeContext();
});
async function newView() {
  if (busy.value) return;
  if (["bpmn", "dmn"].includes(notation.value)) {
    busy.value = true;
    await safely(async () => {
      const { newProcess } =
        await import("../../../packages/adapters/src/bpmn.js");
      const reference =
        notation.value === "dmn"
          ? (await import("../../../packages/adapters/src/dmn.js")).newDecision(
              viewName.value.trim() || "New decision",
            )
          : newProcess(viewName.value.trim() || "New process");
      await store.apply([{ type: "putReference", reference }]);
      store.openBpmn(reference.id);
      modal.value=viewName.value="";
    });
    busy.value=false;
    return;
  }
  store.openBpmn();
  const v = emptyModel().views[0];
  if (notation.value === "uml" || notation.value === "generic") {
    v.notation = notation.value;
    v.family = family.value || languages[notation.value].families[0];
    tab.value = "palette";
  }
  v.labels.en = viewName.value.trim() || v.family || "New view";
  if (usePresentationTheme.value) v.diagramTheme = "presentation";
  await apply([{ type: "putView", view: v }]);
  store.viewId = v.id;
  viewName.value = "";
  modal.value = "";
}
useEditorKeyboard(store, {
  modal,
  contextMenuOpen: () => !!contextMenu.value,
  connectionPending: () => !!pendingConnection.value,
  openContext,
  renameSelection: () => showProperties(true),
  selectMode,
  apply,
  copy,
  paste,
  duplicate,
  remove,
  cancelInteractions(e) {
    if (compact.value && projectMenu.value?.matches(":popover-open")) return;
    cancelledNodeDrag.value = true;
    guides.value = [];
    geometryEpoch.value++;
    pendingConnection.value = undefined;
    paletteDragging.value = false;
    e.preventDefault();
    if (modal.value) {
      closeDialog();
      return;
    }
    navigation.value = false;
    inspector.value = false;
    connectMode.value = false;
    connectStart.value = undefined;
    notice.value = "";
    placement.value = undefined;
  },
});
const projectName = ref("");
const library = computed(() => modal.value === "cloud" && !!store.session.email);
const fromLibrary = ref(false);
async function createProject() {
  if (busy.value) return;
  busy.value = true;
  await safely(async () => {
    await store.startProject(emptyModel(projectName.value.trim() || undefined));
    projectName.value = "";
    modal.value = "";
  });
  busy.value = false;
}
const importPreference = "atlas-skip-import-guide";
const skipImportGuide = ref(false);
let skipForSession = false;

function startImport() {
  if (!skipForSession) {
    try {
      skipForSession = localStorage.getItem(importPreference) === "true";
    } catch {
      // The guide still works when browser storage is blocked.
    }
  }
  if (skipForSession) chooseImportFile();
  else {
    skipImportGuide.value = false;
    modal.value = "import-guide";
  }
}

function chooseImportFile(file?: File) {
  if (modal.value === "import-guide") {
    if (skipImportGuide.value) {
      skipForSession = true;
      try {
        localStorage.setItem(importPreference, "true");
      } catch {
        // Keep the preference for this session.
      }
    }
    closeDialog();
  }
  if (file) void files.readFile(file);
  else void files.chooseFile(() => fileInput.value?.click());
}

function closeDialog() {
  if (["oauth-login", "consent"].includes(modal.value))
    void workspace.cancelAuthorization();
  else modal.value = fromLibrary.value ? "cloud" : "";
}
let previousFocus: HTMLElement | null = null;
watch(modal, async (value, old) => {
  if (old === "cloud" && value && store.session.email) fromLibrary.value = true;
  if (!value || value === "cloud") fromLibrary.value = false;
  if (old === "nest" && value !== "nest") {
    pendingNest.value = undefined;
    geometryEpoch.value++;
  }
  if (value) {
    if (!old) previousFocus = document.activeElement as HTMLElement;
    await nextTick();
    (
      document.querySelector(
        ".dialog input:not([type=hidden]),.dialog button",
      ) as HTMLElement
    )?.focus();
  } else {
    await nextTick();
    previousFocus?.focus();
  }
});
const authorizeQuery = new URLSearchParams(location.search).get("authorize");
onMounted(async () => {
  await store.loadSession();
  if (authorizeQuery) await workspace.loadConsent(authorizeQuery);
  else {
    const authError = new URLSearchParams(location.search).get("authError");
    if (authError || new URLSearchParams(location.search).has("cloud") || (store.session.email && !modal.value && !store.dirty && !store.error)) {
      history.replaceState(history.state, "", location.pathname);
      await workspace.cloudDialog();
      if (authError) store.error = authError;
    }
  }
});
</script>
<template>
  <ContextMenu
    v-if="contextMenu"
    :x="contextMenu.x"
    :y="contextMenu.y"
    :actions="contextMenu.actions"
    @close="closeContext"
    @choose="chooseContext"
  />
  <div class="workbench">
    <header id="compact-bar" class="topbar" :inert="!!modal">
      <button
        ref="projectToggle"
        popovertarget="project-menu"
        aria-label="Project menu"
      >
        <Menu :size="21" />
      </button>
      <button v-if="viewHistory.length&&!store.bpmn" aria-label="Back" @click="previousView">
        <ChevronLeft :size="20" />
      </button>
      <div class="project-heading">
        <strong>{{ store.bpmn?.name??label(store.view) }}</strong>
        <span v-if="compact" class="compact-status"
          ><span class="status-dot" />
          <span
            v-if="store.presence && !busy && !store.dirty && !store.error"
            class="live-status"
            role="status"
            >{{ store.presence }}</span
          >
          <template v-else>{{ busy ? "Working…" : store.status }}</template>
        </span>
      </div>
    </header>
    <div
      id="project-menu"
      ref="projectMenu"
      :popover="compact ? 'auto' : undefined"
      :inert="!!modal"
      @click.capture="finishMenuAction"
    >
      <header class="topbar">
        <AtlasBrand />
        <div class="project-heading">
          <input
            v-if="rename"
            :value="store.model.name"
            aria-label="Model name"
            @change="
              apply([
                {
                  type: 'renameModel',
                  name: ($event.target as HTMLInputElement).value,
                },
              ]);
              rename = false;
            "
            @blur="rename = false"
          /><button
            v-else
            class="project-name quiet"
            @click="rename = true"
            title="Rename model"
          >
            {{ store.model.name }}</button
          ><span class="save-state"
            ><span class="status-dot" />
            <span v-if="store.presence" class="live-status" role="status">{{
              store.presence
            }}</span>
            <span v-else>{{
              store.cloud ? "Cloud project" : "Local project"
            }}</span>
            <span class="save-detail"> · {{ store.status }}</span>
          </span>
        </div>
        <button
          v-if="compact"
          class="quiet close-project"
          aria-label="Close project menu"
        >
          <X :size="18" />
        </button>
        <button
          class="theme-toggle quiet"
          :aria-label="
            theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
          "
          :title="
            theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
          "
          @click="toggleTheme"
        >
          <Sun v-if="theme === 'dark'" :size="17" aria-hidden="true" />
          <Moon v-else :size="17" aria-hidden="true" />
          <span>{{ theme === "dark" ? "Light mode" : "Dark mode" }}</span>
        </button>
        <button
          class="account"
          :title="
            store.session.email ||
            'Save diagrams in the cloud and connect an MCP assistant'
          "
          aria-haspopup="dialog"
          @click="cloudDialog"
        >
          <Cloud :size="17" /><span>{{
            store.session.email ? "Cloud & account" : "Sign in"
          }}</span>
        </button>
      </header>

      <div class="toolbar" :inert="!!modal">
        <div class="toolbar-group">
          <button :disabled="busy" @click="startImport">
            <Upload :size="16" /><span>Import</span></button
          ><button
            @click="
              modal = 'export';
              ack = false;
            "
          >
            <Download :size="16" /><span>Export</span></button
          ><input
            ref="fileInput"
            class="sr-only"
            type="file"
            :accept="fileFilter"
            aria-label="Import model file"
            @change="openFile"
          /><button
            v-if="store.model.references?.length"
            @click="modal = 'references'"
          >
            References ({{ store.model.references.length }})
          </button>
          <button @click="modal = 'examples'">
            <GalleryHorizontal v-if="compact" :size="16" />Examples
          </button>
          <button
            class="icon-button"
            :title="store.session.email ? 'New cloud model' : 'New local model'"
            :aria-label="
              store.session.email ? 'New cloud model' : 'New local model'
            "
            @click="modal = 'new'"
          >
            <FilePlus :size="17" /><span class="mobile-only">New model</span>
          </button>
        </div>
        <Teleport defer to="#compact-bar" :disabled="!compact">
          <div class="toolbar-group">
            <button
              class="icon-button"
              :disabled="!store.canUndo"
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              @click="store.undo"
            >
              <Undo2 :size="17" /></button
            ><button
              class="icon-button"
              :disabled="!store.canRedo"
              aria-label="Redo"
              title="Redo (Ctrl+Shift+Z)"
              @click="store.redo"
            >
              <Redo2 :size="17" />
            </button>
          </div>
        </Teleport>
        <div
          v-if="store.bpmn?.format !== 'dmn' || !store.bpmnPage"
          class="toolbar-group canvas-tools"
        >
          <Teleport defer to="#compact-bar" :disabled="!compact">
            <button
              class="connect-toggle"
              aria-label="Connect"
              :class="{ active: connectMode }"
              :aria-pressed="connectMode"
              title="Connect elements: choose a source, then a target"
              @click="
                connectMode = !connectMode;
                connectStart = undefined;
                pendingConnection = undefined;
                notice = '';
              "
            >
              <Link :size="16" /><span>Connect</span>
            </button>
          </Teleport>
          <AutoLayoutControl :bpmn="!!store.bpmn"
            v-model:strategy="layoutStrategy"
            v-model:direction="layoutDirection"
            v-model:preserve-points="preservePoints"
            v-model:automatic-routing="layoutAutomaticRouting"
            :busy="busy"
            :has-connections="store.bpmn ? !!processEditor?.hasConnections : store.view.connections.length > 0"
            @reroute="store.bpmn ? processEditor?.reroute() : reroute(preservePoints)"
            @apply="layout"
          />
          <button v-if="!store.bpmn" @click="analysis()"><Activity :size="16" />Analyze</button>
          <button
            v-if="!store.bpmn" aria-label="Group selection"
            :disabled="!store.selected.length"
            @click="
              groupName = 'New group';
              modal = 'group';
            "
          >
            <Group v-if="compact" :size="16" />Group<span class="selection-word"
              >selection</span
            >
          </button>
        </div>
      </div>
    </div>
    <div v-if="store.error" class="message error" role="alert">
      <span>{{ store.error }}</span><template v-if="store.conflict"
        ><button @click="openCloud(store.cloud!.id)">Reload cloud</button
        ><button @click="store.saveCloud(true)">Save as copy</button></template
      ><button
        class="icon-button"
        aria-label="Dismiss error"
        @click="store.error = ''"
      >
        <X :size="16" />
      </button>
    </div>
    <div v-if="notice" class="message" role="status">
      {{ notice
      }}<button
        class="icon-button"
        aria-label="Dismiss message"
        @click="notice = ''"
      >
        <X :size="16" />
      </button>
    </div>
    <button
      v-if="store.routingBusy"
      class="cancel-routing"
      @click="store.cancelPendingRouting"
    >
      Cancel routing
    </button>
    <main class="editor-body" :inert="!!modal">
      <div
        v-if="navigation || inspector"
        class="drawer-scrim"
        @click="
          navigation = false;
          inspector = false;
        "
      />
      <ModelNavigator
        ref="navigator"
        v-model:open="navigation"
        v-model:tab="tab"
        v-model:dragging="paletteDragging"
        :placement="placement"
        :context-target="contextMenu?.target"
        :open-context="openContext"
        :context-key="contextKey"
        :locate="locate"
        :add="add"
        :add-note="addNote"
        @view="notation='archimate';usePresentationTheme=false;modal = 'view'"
        @inventory="navigation=false;modal=$event"
        @local="
          safely(async () => {
            localProjects = await store.listLocal();
            modal = 'local';
          })
        "
      />

      <DocumentEditor
        ref="processEditor"
        v-model:connect-mode="connectMode"
        v-model:modal="modal"
        v-model:preserve-points="preservePoints"
        v-if="store.bpmn" v-model:snap-to-grid="snapToGrid"
        :key="store.bpmn.id"
        :document="store.bpmn"
        v-model:navigation="navigation"
        v-model:inspector="inspector"
        @links="modal = 'references'"
      />
      <section
        v-show="!store.bpmn"
        ref="canvasPane"
        tabindex="-1"
        class="canvas-pane"
        aria-label="Diagram editor"
      >
        <div class="canvas-heading">
          <div>
            <button
              class="mobile-only icon-button"
              aria-label="Open navigation"
              @click="
                tab = 'model';
                navigation = true;
                inspector = false;
              "
            >
              <PanelLeft :size="19" /><span>Model</span></button
            ><template v-if="!compact"><button v-for="v in crumbs" class="crumb" @click="openExploredView(v.id)">{{label(v)}} ›</button></template><span>{{ label(store.view) }}</span
            ><span class="view-label">Diagram view</span>
          </div>
          <button
            v-if="!compact"
            class="quiet previous-view"
            aria-label="Back"
            :disabled="!viewHistory.length"
            @click="previousView"
          >
            <ChevronLeft :size="18" /><span>Back</span>
          </button>
          <button v-if="forwardHistory.length" aria-label="Forward" class="quiet" @click="forwardView">→</button>
          <button
            v-if="compact"
            class="add-element"
            aria-label="Add element"
            @click="
              tab = 'palette';
              navigation = true;
              inspector = false;
            "
          >
            <Plus :size="20" /><span>Add</span>
          </button>
          <EditorTools
            v-model:preserve-points="preservePoints"
            v-model:automatic-routing="layoutAutomaticRouting"
            :model="store.model"
            :view="store.view"
            :ids="store.selected"
            :edge-ids="store.selectedEdges"
            @change="apply"
            @select="selectMode"
            @locate="locateOccurrence"
            @fit="fitView({ nodes: store.selected, padding: 0.3 })"
            @error="store.error = $event"
            @zoom-in="zoomIn()"
            @zoom-out="zoomOut()"
            @overview="showOverview = !showOverview"
            @powerpoint="files.exportFormat = 'pptx'; modal = 'export'; ack = false"
            @layout="previewLayout"
          />
          <button
            aria-haspopup="menu"
            aria-label="Canvas actions"
            :aria-expanded="
              !!contextMenu &&
              ['pane', 'node', 'edge'].includes(contextMenu.target.kind)
            "
            @click="
              openContext(
                $event,
                selectionTarget(store.selected, store.selectedEdges),
              )
            "
          >
            <MoreHorizontal :size="16" /><span>Actions</span>
          </button>
          <ArrangeControls
            :view="store.view"
            :ids="store.selected"
            @change="apply"
            @error="store.error = $event"
          />
          <button
            v-if="compact"
            aria-label="Fit diagram"
            @click="fitView({ padding: 0.3 })"
          >
            <Scan :size="18" /><span>Fit</span>
          </button>
          <button
            class="quiet"
            aria-label="Properties"
            @click="
              inspector = !inspector;
              navigation = false;
            "
          >
            <SlidersHorizontal :size="16" /><span>Properties</span>
          </button>
        </div>
        <div
          v-if="connectMode"
          class="connection-guide"
          aria-label="Connect elements"
        >
          <div
            class="connection-instruction"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <strong>{{
              connectStart
                ? "2. Select the target element"
                : "1. Select the source element"
            }}</strong>
            <span v-if="connectStart"
              >From <b>{{ endpointName(connectStart) }}</b> — choose the target’s
              outline for a precise point or its interior for automatic placement.</span
            >
            <span v-else
              >Select an element on the canvas, then select the element to
              connect it to.</span
            >
          </div>
          <div class="connection-guide-actions">
            <button
              v-if="connectStart"
              class="quiet"
              @click="openConnected(connectStart)"
            >
              Create connected element…
            </button>
            <button
              v-if="connectStart"
              class="quiet"
              @click="
                connectStart = undefined;
                notice = '';
              "
            >
              Change source
            </button>
            <button
              class="quiet"
              title="Cancel connection (Esc)"
              @click="
                connectMode = false;
                connectStart = undefined;
                notice = '';
              "
            >
              Cancel
            </button>
          </div>
        </div>
        <EditorCanvas
          @connect-existing="
            (id) => {
              connectMode = true;
              connectStart = id;
              notice = '';
            }
          "
          @quick-connect="quickConnect"
          @selection-context-menu="
            ({ event }) =>
              openContext(
                event,
                selectionTarget(store.selected, store.selectedEdges),
              )
          "
          @node-context-menu="
            ({ node, event }) =>
              openContext(event, { kind: 'node', id: node.id })
          "
          @edge-context-menu="
            ({ edge, event }) =>
              openContext(event, { kind: 'edge', id: edge.id })
          "
          @pane-context-menu="(event) => openContext(event, { kind: 'pane' })"
          @move-start="closeContext()"
          :nodes="displayNodes"
          :connecting="connectMode"
          :connect-start="connectStart"
          :endpoint-target="endpointPreview?.nodeId"
          :is-valid-connection="isValidConnection"
          @dragover="paletteOver"
          @drop="dropElement"
          :class="{
            'drop-ready': paletteDragging,
            'connecting-elements': connectMode,
          }"
          :edges="edges"
          :snap-to-grid="canvasReady && snapToGrid"
          @node-click="({ node, event }) => select(node.id, event.shiftKey)"
          @touch-node-select="select($event)"
          @node-double-click="({ node }) => openViewReference(node.id)"
          @selection-end="selectCanvasObjects"
          @edge-click="
            ({ edge, event }) => {
              store.selectEdge(edge.id, event.shiftKey);
              inspector = true;
            }
          "
          @pane-click="store.setSelection()"
          @node-drag-start="cancelledNodeDrag = false"
          @node-drag="dragPreview"
          @node-drag-stop="drag"
          @preview-connection="previewConnection"
          @connect="connect"
          @connect-start="startConnection"
          @connect-end="endConnection"
          @edge-update-start="startReconnect"
          @edge-update="reconnectEdge"
          @edge-update-end="endReconnect"
          :grid-size="store.view.gridSize"
          @rename="renameOccurrence"
          @port-move="movePort"
          @port-add="addPort"
          :commit-resize="resize"
          @route-edit="editRoute"
          @label-change="setLabelPosition"
          @endpoint-move="moveEndpoint"
        />
        <div
          v-if="legendItems.length"
          class="diagram-legend"
          aria-label="Presentation legend"
        >
          <strong>{{ store.view.presentation?.property }}</strong><button
            v-for="entry in legendItems"
            :key="entry.value"
            :aria-pressed="!entry.muted"
            @click="toggleLegend(entry.value)"
          >
            <span :style="{ background: entry.color }" />{{
              entry.value || "No value"
            }}{{ entry.muted ? " (dimmed)" : "" }}
          </button>
        </div>
        <svg
          v-if="guides.length"
          class="alignment-guides"
          aria-hidden="true"
          :style="{
            top: `${canvasPane?.querySelector<HTMLElement>('.vue-flow')?.offsetTop ?? 0}px`,
          }"
        >
          <g
            :transform="`translate(${viewport.x},${viewport.y}) scale(${viewport.zoom})`"
          >
            <line
              v-for="g in guides"
              :key="g.axis"
              :data-axis="g.axis"
              :x1="g.axis === 'x' ? g.position : g.start - 14 / viewport.zoom"
              :x2="g.axis === 'x' ? g.position : g.end + 14 / viewport.zoom"
              :y1="g.axis === 'y' ? g.position : g.start - 14 / viewport.zoom"
              :y2="g.axis === 'y' ? g.position : g.end + 14 / viewport.zoom"
              stroke="var(--alignment-guide)"
              vector-effect="non-scaling-stroke"
              stroke-width="2"
              stroke-dasharray="6 3"
            />
          </g>
        </svg>
        <svg
          v-if="showOverview"
          class="diagram-overview"
          :viewBox="overviewBounds"
          role="group"
          aria-label="Diagram overview"
        >
          <rect
            v-for="n in store.view.nodes"
            :key="n.id"
            :x="absolutePosition(store.view, n.id).x"
            :y="absolutePosition(store.view, n.id).y"
            :width="n.width"
            :height="n.height"
            fill="#bfe9f3"
            stroke="#245c52"
            tabindex="0"
            role="button"
            :aria-label="`Locate ${endpointName(n.id)}`"
            @click="locateOccurrence(n.id)"
            @keydown.enter="locateOccurrence(n.id)"
          />
          <rect
            :x="-viewport.x / viewport.zoom"
            :y="-viewport.y / viewport.zoom"
            :width="(canvasPane?.clientWidth ?? 500) / viewport.zoom"
            :height="((canvasPane?.clientHeight ?? 300) - 60) / viewport.zoom"
            fill="none"
            stroke="#a73535"
            stroke-width="3"
            pointer-events="none"
          />
        </svg>
        <section
          v-if="pendingConnection"
          class="relationship-picker"
          :style="pickerStyle"
          :class="{ 'picker-docked': pickerDocked }"
          aria-label="Choose relationship"
        >
          <div class="picker-heading">
            <strong>Choose relationship</strong
            ><button
              class="icon-button"
              aria-label="Keep Association"
              @click="pendingConnection = undefined"
            >
              <X :size="18" />
            </button>
          </div>
          <ConnectionDirection
            :from="endpointName(pendingConnection.source)"
            :to="endpointName(pendingConnection.target)"
            @reverse="reverseConnection"
          />
          <div class="relationship-options">
            <button
              v-for="type in pendingOptions"
              :key="type"
              class="relationship-choice"
              :class="{ previewing: previewType === type }"
              @mouseenter="previewType = type"
              @focus="previewType = type"
              @click="chooseRelationship(type)"
            >
              <strong>{{ humanize(type) }}</strong><span>{{
                relationshipDescriptions[type]
              }}</span>
            </button>
          </div>
          <p v-if="!pendingOptions.length">
            No supported relationships in this direction.
          </p>
        </section>
        <div v-if="!store.view.nodes.length" class="canvas-empty">
          <LayoutGrid :size="30" />
          <h2>Give this view a starting point</h2>
          <p>
            Add an element from the palette, reuse one from your model, or
            import a file.
          </p>
          <button
            class="primary"
            @click="
              tab = 'palette';
              navigation = true;
            "
          >
            Add an element
          </button>
        </div>
        <div class="canvas-caption">
          {{ store.view.nodes.length }} occurrences <span>·</span>
          {{ store.view.connections.length }} connections <span>·</span>
          {{ connectMode ? "Esc to cancel" : "Drag to move · Shift to select" }}
        </div>
      </section>
      <PropertiesInspector v-if="!store.bpmn"
        v-model:preserve-points="preservePoints"
        v-model:open="inspector"
        v-model:nesting-lines="showNestingLines"
        v-model:port-editing="portEditing"
        v-model:snap-to-grid="snapToGrid"
        :apply="apply"
        :endpoint-name="endpointName"
        :request-nest="requestNest"
        :open-view-reference="openViewReference"
        :duplicate="duplicate"
        :remove="remove"
        :analysis="analysis"
        :request-delete="requestDelete"
        :set-routing="setRouting"
        :reroute="reroute"
        @create-connected="openConnected($event)"
        @relationship-label-preview="relationshipLabelPreview = $event"
        @dialog="modal = $event"
      />
    </main>
    <footer v-if="!compact" class="statusbar">
      <span><Check :size="13" />{{ busy ? "Working…" : store.status }}</span
      ><span
        >Limosa Atlas
        <span class="desktop-only">· Local-first model workbench</span></span
      >
    </footer>
    <div v-if="modal" class="modal-overlay" :class="{ fullscreen: library }" @click.self="closeDialog">
      <section
        class="dialog"
        :class="{
          'import-guide': modal === 'import-guide',
          'inventory-dialog':['inventory','folders','relations'].includes(modal),
          'analysis-dialog': ['analysis', 'references', 'native'].includes(modal),
          'connect-dialog': modal === 'create-connected' || modal === 'bpmn-connected',
        }"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="modal === 'import-guide' ? 'import-title' : undefined"
        :aria-label="modal === 'cloud' ? 'Cloud storage' : modal"
        tabindex="-1"
      >
        <button
          v-if="!library" class="dialog-close icon-button"
          aria-label="Close dialog"
          @click="closeDialog"
        >
          <X :size="20" />
        </button>
        <p v-if="store.error && !library" role="alert" class="danger">{{ store.error }}</p>
        <template v-if="modal === 'layout-preview' && layoutPreview"
          ><h2>Preview layout</h2>
          <p>
            Locked objects and objects outside the selection remain in place.
          </p>
          <div
            class="layout-preview"
            v-html="viewSvg(store.model, layoutPreview)"
          ></div>
          <button @click="acceptLayout">Apply layout</button
          ><button
            @click="
              modal = '';
              layoutPreview = undefined;
            "
          >
            Cancel
          </button></template
        >
        <template v-if="modal === 'delete-relationship' && relationship">
          <h2>Delete relationship from model?</h2>
          <p>
            This removes
            {{
              deletionImpact(store.model, relationship.id).relationships.length
            }}
            relationships (including dependents) and
            {{
              deletionImpact(store.model, relationship.id).connections.length
            }}
            connections across
            {{ deletionImpact(store.model, relationship.id).views.length }}
            views.
          </p>
          <ul>
            <li
              v-for="v in store.model.views.filter((v) =>
                v.connections.some((c) =>
                  deletionImpact(
                    store.model,
                    relationship!.id,
                  ).relationships.includes(c.relationshipId ?? ''),
                ),
              )"
            >
              {{ label(v) }} ·
              {{
                v.connections.filter((c) =>
                  deletionImpact(
                    store.model,
                    relationship!.id,
                  ).relationships.includes(c.relationshipId ?? ""),
                ).length
              }}
              connections
            </li>
          </ul>
          <button @click="modal = ''">Cancel</button
          ><button
            class="danger"
            @click="
              apply([{ type: 'deleteRelationship', id: relationship.id }]);
              modal = '';
              store.setSelection();
            "
          >
            Delete relationship from model
          </button>
        </template>
        <template v-if="modal === 'group'">
          <h2>Group selected objects</h2>
          <label>Group name<input v-model="groupName" /></label>
          <details class="group-selection">
            <summary>
              Choose objects ({{ store.selected.length }} selected)
            </summary>
            <div>
              <label v-for="n in orderedNodes(store.view)" :key="n.id"
                ><input
                  type="checkbox"
                  v-model="store.selected"
                  :value="n.id"
                />{{ endpointName(n.id) }}</label
              >
            </div>
          </details>
          <p>
            Choose whether this is a visual frame or a Grouping element with
            model relationships.
          </p>
          <button
            :disabled="!store.selected.length"
            @click="groupSelection('visual')"
          >
            Visual frame
          </button>
          <button
            :disabled="
              !store.selected.length ||
              store.selected.some(
                (id) => !store.view.nodes.find((n) => n.id === id)?.elementId,
              )
            "
            @click="groupSelection('Aggregation')"
          >
            Grouping with Aggregation
          </button>
          <button
            :disabled="
              !store.selected.length ||
              store.selected.some(
                (id) => !store.view.nodes.find((n) => n.id === id)?.elementId,
              )
            "
            @click="groupSelection('Composition')"
          >
            Grouping with Composition
          </button>
          <p class="muted">
            Aggregation allows shared members. Composition gives each member a
            single whole.
          </p>
        </template>
        <template v-if="modal === 'nest' && pendingNest">
          <h2>Nest objects in {{ endpointName(pendingNest.parentId) }}</h2>
          <p>
            Choose the relationship represented by containment. The relationship
            stays in the model; its line is hidden while nested.
          </p>
          <button
            v-for="type in nestOptions"
            :key="type"
            class="report-row"
            @click="finishNest(type)"
          >
            <strong>{{ type }}</strong><span>{{
              relationshipDescriptions[type]
            }}</span>
          </button>
          <p v-if="!nestOptions.length">
            No supported semantic nesting relationship for these objects.
          </p>
          <button @click="finishNest()">Visual containment only</button>
          <p class="muted">
            Moving an object out restores its connection line without deleting
            the relationship.
          </p>
        </template>
        <template v-if="modal === 'local'"
          ><h2>Local projects</h2>
          <p>
            Saved on this device. These copies remain available when you sign
            out.
          </p>
          <button
            v-for="p in localProjects"
            :key="p.id"
            class="report-row"
            @click="
              safely(async () => {
                await store.openLocal(p.id);
                modal = '';
              })
            "
          >
            {{ p.name }}<span>{{ p.cloud ? "Cloud copy" : "Local" }}</span>
          </button>
          <p v-if="!localProjects.length">No saved projects yet.</p></template
        >
        <ExampleGallery v-if="modal === 'examples'" @close="modal = ''" />
        <template v-if="modal === 'new'"
          ><h2>{{store.session.email ? "New cloud design" : "Create a local model"}}</h2>
          <label>Design name<input v-model="projectName" maxlength="1000" placeholder="Untitled model" @keyup.enter="createProject"/></label>
          <button @click="modal = 'examples'">Browse examples</button>
          <p>{{ store.session.email ? "Changes save automatically to your account." : "Your current project remains in local recovery storage." }}</p>
          <button
            class="primary"
            :disabled="busy" @click="createProject"
          >
            Create model
          </button></template
        >
        <template v-if="modal === 'delete-view'"
          ><h2>Delete {{ label(store.view) }}?</h2>
          <p>Model elements and relationships remain available in the model.</p>
          <button
            class="danger"
            @click="
              apply([{ type: 'deleteView', id: store.view.id }]);
              store.viewId = store.model.views[0]?.id ?? '';
              modal = '';
            "
          >
            Delete view
          </button></template
        >
        <template v-if="modal === 'rename-bpmn'">
          <h2>Rename {{store.model.references?.find(r=>r.id===processTarget)?.format.toUpperCase()}} view</h2>
          <label>View name<input v-model="processName" maxlength="1000" @keyup.enter="changeProcess()"/></label>
          <button class="primary" :disabled="busy || !processName.trim()" @click="changeProcess()">Rename</button>
        </template>
        <template v-if="modal === 'delete-bpmn'">
          <h2>Delete {{ processName }}?</h2>
          <p>This removes the document, its diagrams and its links from the project. Linked elements and views stay in place.</p>
          <button @click="closeDialog">Cancel</button>
          <button class="danger" :disabled="busy" @click="changeProcess(true)">Delete view</button>
        </template>
        <template v-if="modal === 'view'"
          ><h2>Add a view</h2>
          <label
            >Notation
            <select v-model="notation" @change="family = ''">
              <option value="archimate">ArchiMate</option>
              <option value="bpmn">BPMN process</option>
              <option value="dmn">DMN decision</option>
              <option value="uml">UML</option>
              <option value="generic">Generic diagram</option>
            </select>
          </label>
          <label v-if="notation === 'uml' || notation === 'generic'"
            >Diagram type
            <select
              :value="family || languages[notation].families[0]"
              @change="family = ($event.target as HTMLSelectElement).value"
            >
              <option v-for="name in languages[notation].families" :key="name">
                {{ name }}
              </option>
            </select>
          </label>
          <label
            >View name<input
              v-model="viewName" maxlength="1000"
              autofocus
              @keyup.enter="newView" /></label
          >
          <label v-if="notation === 'archimate'" class="check-label">
            <input type="checkbox" v-model="usePresentationTheme" />
            Use presentation theme
          </label>
          <button class="primary" :disabled="busy" @click="newView">
            Create view
          </button></template
        >
        <div v-if="modal==='bpmn-connected'" id="bpmn-connected" style="display:contents"/>
        <CreateConnected
          v-if="modal === 'create-connected' && connectedDraft"
          v-bind="connectedDraft"
          @saved="finishConnected"
          @cancel="closeDialog"
        />
        <ImportGuide
          v-if="modal === 'import-guide'"
          v-model="skipImportGuide"
          :busy="busy"
          @choose="chooseImportFile"
        />
        <CatalogDialog v-if="['inventory','folders','relations'].includes(modal)" :initial="modal==='folders'?'Folders':modal==='relations'?'Relationships':'Elements'" @open="openExploredView"/>
        <FileDialogs
          @native-saved="modal = $event ? 'cloud' : ''"
          @explored="openExploredView"
          :modal="modal"
          :busy="busy"
          :files="files"
          :selected-element="selectedElement"
          :locate="locate"
        />
        <template v-if="modal === 'delete' && deleteTarget"
          ><h2>Delete {{ label(deleteTarget) }}?</h2>
          <p>
            This removes the element,
            {{
              deletionImpact(store.model, deleteTarget.id).relationships.length
            }}
            relationships and
            {{
              deletionImpact(store.model, deleteTarget.id).occurrences.length
            }}
            occurrences across
            {{ deletionImpact(store.model, deleteTarget.id).views.length }}
            views.
          </p>
          <button
            class="danger"
            @click="
              apply([
                {
                  type: 'deleteElement',
                  id: deleteTarget!.id,
                  confirmed: true,
                },
              ]);
              store.setSelection();
              modal = '';
            "
          >
            Delete from model
          </button></template
        >
        <WorkspaceDialogs
          @import="startImport"
          @export="files.exportProject"
          v-model:modal="modal"
          v-model:notice="notice"
          :workspace="workspace"
          :safely="safely"
        />
      </section>
    </div>
  </div>
</template>

<style src="./editor.css"></style>
