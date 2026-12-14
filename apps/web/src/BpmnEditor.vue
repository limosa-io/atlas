<script setup lang="ts">
import { pinGatewayTips } from "../../../packages/core/src/gateway-routing";
import { bpmnTheme, styleProcess } from "./bpmn-theme";
import {
  shallowRef,
  onMounted,
  onBeforeUnmount,
  ref,
  watch,
  computed,
} from "vue";
import {
  PanelLeft,
  SlidersHorizontal,
  Minus,
  Plus,
  Scan,
  X,
  Trash2,
  Link,
} from "lucide-vue-next";
import Modeler from "bpmn-js/lib/Modeler";
import type Modeling from "bpmn-js/lib/features/modeling/Modeling";
import type { Element } from "bpmn-js/lib/model/Types";
import type Canvas from "diagram-js/lib/core/Canvas";
import type Palette from "diagram-js/lib/features/palette/Palette";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import "bpmn-js/dist/assets/diagram-js.css";
import "bpmn-js/dist/assets/bpmn-js.css";
import "bpmn-js/dist/assets/bpmn-font/css/bpmn.css";
import { decoded, encoded } from "../../../packages/adapters/src/xml.js";
import {
  routingSchema,
  referenceData,
  humanize,
  type ReferenceDocument,
} from "../../../packages/core/src/model.js";

import type { Shape, Connection, Parent } from "bpmn-js/lib/model/Types";
import type Factory from "bpmn-js/lib/features/modeling/ElementFactory";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type PopupMenu from "diagram-js/lib/features/popup-menu/PopupMenu";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type { LayoutStrategy } from "../../../packages/core/src/layout.js";
import {
  directionalRouting,
  connectedPosition,
  type ConnectionSide,
} from "../../../packages/core/src/modeling.js";
import type {
  View,
  Point,
  Routing,
  DiagramConnection,
} from "../../../packages/core/src/model.js";
import {
  routeIntent,
  absolutePins,
  rerouteConnection,
  connectionPath,
} from "../../../packages/core/src/routing-geometry.js";
import EndpointControls, {
  type EndpointMove,
} from "../../../packages/diagram/src/EndpointControls.vue";
import {
  editRoutePoint,
  nearestRoutePoint,
  editedRoute,
} from "../../../packages/core/src/route-editing.js";
import { bpmnTypes } from "./bpmn-types";
import QuickConnectArrows, {
  type QuickChoice,
} from "../../../packages/diagram/src/QuickConnectArrows.vue";
import RouteControls from "../../../packages/diagram/src/RouteControls.vue";
import { boundaryHit } from "../../../packages/diagram/src/boundary-hit";
import ContextMenu from "./ContextMenu.vue";
import type { MenuAction } from "./context-actions";
import BpmnConnected from "./BpmnConnected.vue";
import RoutingInspector from "./RoutingInspector.vue";
import { previewRoutes, routeDiagram } from "./routing-client";
import {
  portAttachment,
  attachPorts,
  projectDiagram,
  automatic,
  diagramPath,
  writePaths,
  type Routes,
} from "./bpmn-routing";
import { useEditor, work, plain } from "./store";

const modal = defineModel<string>("modal", { required: true });
const connectMode = defineModel<boolean>("connectMode", { required: true });
const preservePoints = defineModel<boolean>("preservePoints", {
  required: true,
});
let registry: ElementRegistry,
  routes: Routes = {},
  revision = 0,
  applying = false;
const view = shallowRef<View>();
const edge = computed(() =>
  selection.value?.count === 1
    ? view.value?.connections.find((c) => c.elementId === selection.value?.id)
    : undefined,
);
const camera = shallowRef({ x: 0, y: 0, zoom: 1, toWorld });
const hovered = ref(""),
  start = ref(""),
  preview = ref<Point[]>(),
  drag = ref<{ source: string; side: ConnectionSide }>();
const draft = ref<{ source: string; side: ConnectionSide; point?: Point }>();
const shape = (id: string) => registry.get(id) as Shape;
function isNode(e?: Element) {
  return (
    !!e && !e.labelTarget && e.businessObject?.$instanceOf("bpmn:FlowNode")
  );
}
function title(e: Shape) {
  return e.businessObject.name || humanize(e.type.slice(5));
}
function refresh() {
  if (!ready.value || disposed) return;
  const { x, y, scale } = canvas.viewbox();
  camera.value = { x: -x * scale, y: -y * scale, zoom: scale, toWorld };
}
function toWorld(p: Point) {
  const box = host.value!.getBoundingClientRect(),
    cam = camera.value;
  return {
    x: (p.x - box.left - cam.x) / cam.zoom,
    y: (p.y - box.top - cam.y) / cam.zoom,
  };
}
const current = computed(() => {
  if (
    !ready.value ||
    connectMode.value ||
    modal.value ||
    edge.value ||
    !view.value
  )
    return;
  const id =
    drag.value?.source ||
    hovered.value ||
    (selection.value?.count === 1 && selection.value.id);
  if (!id || !view.value.nodes.some((n) => n.id === id)) return;
  const s = shape(id);
  if (!isNode(s)) return;
  const { x, y, zoom } = camera.value;
  return {
    id,
    left: x + s.x * zoom,
    top: y + s.y * zoom,
    width: s.width * zoom,
    height: s.height * zoom,
  };
});
function hover(e: PointerEvent) {
  if ((e.target as HTMLElement).closest(".quick-suggestions")) return;
  if (
    !ready.value ||
    menu.value ||
    e.buttons ||
    drag.value ||
    e.pointerType === "touch"
  )
    return;
  const node = (e.target as HTMLElement)
    .closest(".djs-element")
    ?.getAttribute("data-element-id");
  if (node && isNode(shape(node))) {
    hovered.value = node;
    return;
  }
  const a = current.value,
    b = host.value!.getBoundingClientRect();
  if (
    !a ||
    e.clientX < b.left + a.left - 68 ||
    e.clientX > b.left + a.left + a.width + 68 ||
    e.clientY < b.top + a.top - 68 ||
    e.clientY > b.top + a.top + a.height + 68
  )
    hovered.value = "";
}
watch(connectMode, (on) => {
  if (!on) {
    start.value = "";
    connectingPointer = undefined;
  }
});
const menu = shallowRef<{ x: number; y: number; actions: MenuAction[] }>();
// diagram-js may consume the first click after dropping a palette item.
// Capture the pointer gesture on the Atlas surface before native tools run.
let connectingPointer: number | undefined;
function beginConnect(event: PointerEvent) {
  if (!connectMode.value || event.button !== 0 || !event.isPrimary) return;
  const id = (event.target as HTMLElement)
    .closest(".djs-element")
    ?.getAttribute("data-element-id");
  if (!id || !isNode(shape(id))) return;
  connectingPointer = event.pointerId;
  event.preventDefault();
  event.stopPropagation();
}
function finishConnect(event: PointerEvent) {
  if (connectingPointer !== event.pointerId || !connectMode.value) return;
  connectingPointer = undefined;
  const id = (event.target as HTMLElement)
    .closest(".djs-element")
    ?.getAttribute("data-element-id");
  if (!id || !isNode(shape(id))) return;
  if (!start.value) {
    start.value = id;
    modeler.get<Selection>("selection").select(shape(id));
  } else connect(shape(start.value), shape(id));
}
function context(event: MouseEvent) {
  if (!ready.value) return;
  const x = event.clientX,
    y = event.clientY;
  const id = (event.target as HTMLElement)
    .closest(".djs-element")
    ?.getAttribute("data-element-id");
  const target = id ? shape(id) : undefined;
  const actions: MenuAction[] = [];
  const selection = modeler.get<Selection>("selection");
  connectMode.value = false;
  if (target?.parent) {
    selection.select(target);
    actions.push({
      id: "properties",
      label: "Properties",
      run: () => {
        inspector.value = true;
        navigation.value = false;
      },
    });
    if (isNode(target)) {
      actions.push(
        {
          id: "create-connected",
          label: "Create connected element…",
          run: () => {
            draft.value = { source: target.id, side: "right" };
            modal.value = "bpmn-connected";
          },
        },
        {
          id: "connect",
          label: "Connect from here",
          run: () => {
            start.value = target.id;
            connectMode.value = true;
          },
        },
      );
    }
    const c = view.value?.connections.find((c) => c.elementId === target.id);
    if (c)
      actions.push({
        id: "reroute",
        label: "Reroute selected",
        run: () => reroute(c),
      });
    actions.push({
      id: "delete",
      label: "Delete selection",
      danger: true,
      separator: true,
      run: remove,
    });
  } else {
    selection.select([]);
    if (
      canvas
        .getRootElement()
        .businessObject.$instanceOf("bpmn:FlowElementsContainer")
    ) {
      actions.push({
        id: "new",
        label: "Add element…",
        run: () => {
          draft.value = { source: "", side: "right", point: toWorld({ x, y }) };
          modal.value = "bpmn-connected";
        },
      });
    }
    actions.push({ id: "fit", label: "Fit view", run: fit });
  }
  menu.value = { x, y, actions };
}

function quickChoices() {
  const source = current.value!.id;
  const reverse = shape(source).type === "bpmn:EndEvent";
  const preferred = reverse
    ? ["Task", "ExclusiveGateway", "UserTask"]
    : ["Task", "ExclusiveGateway", "EndEvent"];
  const choices: QuickChoice[] = [];
  for (const backwards of [reverse, !reverse]) {
    for (const type of new Set([
      ...preferred.map((t) => "bpmn:" + t),
      ...bpmnTypes.map((t) => t.id),
    ])) {
      if (choices.some((item) => item.id === type)) continue;
      const relationship = allowed(type, backwards, false, source);
      if (!relationship) continue;
      choices.push({
        ...bpmnTypes.find((t) => t.id === type)!,
        relationship: backwards ? relationship + " · incoming" : relationship,
        reverse: backwards,
      });
      if (choices.length === 3) return choices;
    }
  }
  return choices;
}
function quickConnect(side: ConnectionSide, choice?: QuickChoice) {
  if (!choice) return choose(side);
  if (!current.value) return;
  draft.value = { source: current.value.id, side };
  create(choice.id, "", !!choice.reverse, false);
}
function choose(side: ConnectionSide, point?: Point) {
  if (!current.value) return;
  draft.value = { source: current.value.id, side, point };
  modal.value = "bpmn-connected";
}
function relation(a: Element, b: Element) {
  if (!a || !b || a === b) return;
  const result = modeler
    .get<{
      canConnect: (a: Element, b: Element) => { type: string } | null | false;
    }>("bpmnRules")
    .canConnect(a, b);
  if (
    result &&
    (!isNode(a) || !isNode(b) || result.type !== "bpmn:Association")
  )
    return humanize(result.type.slice(5));
}
function allowed(
  id: string,
  reverse: boolean,
  existing: boolean,
  source = draft.value!.source,
) {
  if (!source) return "New element";
  const s = shape(source);
  const t = existing
    ? shape(id)
    : ({
        type: id,
        businessObject: modeler
          .get<{ create: (id: string) => object }>("moddle")
          .create(id),
        parent: s.parent,
      } as Shape);
  return reverse ? relation(t, s) : relation(s, t);
}
function connect(a: Shape, b: Shape, routing = automatic()) {
  if (!relation(a, b)) {
    store.error = "These elements cannot be connected in this direction.";
    return;
  }
  nextRoute = routing;
  try {
    const c = modeling.connect(a, b);
    modeler.get<Selection>("selection").select(c);
  } finally {
    nextRoute = undefined;
  }
  connectMode.value = false;
}
function create(id: string, name: string, reverse: boolean, existing: boolean) {
  const { source, side, point } = draft.value!;
  if (!source && point) {
    const t = modeler.get<Factory>("elementFactory").createShape({ type: id });
    if (name) t.businessObject.name = name;
    modal.value = "";
    const added = modeling.createShape(
      t,
      point,
      canvas.getRootElement() as Parent,
    );
    modeler.get<Selection>("selection").select(added);
    return;
  }
  const s = shape(source);
  if (!allowed(id, reverse, existing)) return;
  modal.value = "";
  if (existing) {
    const t = shape(id);
    connect(reverse ? t : s, reverse ? s : t);
    return;
  }
  const t = modeler.get<Factory>("elementFactory").createShape({ type: id });
  if (name) t.businessObject.name = name;
  const pos = connectedPosition(
    s,
    t,
    side,
    view
      .value!.nodes.map((n) => shape(n.id))
      .filter((n) => n.parent === s.parent),
  );
  const center = point ?? { x: pos.x + t.width / 2, y: pos.y + t.height / 2 };
  nextRoute = point ? automatic() : directionalRouting(side, reverse);
  let added: Shape;
  try {
    added = modeling.appendShape(
      s,
      t,
      center,
      s.parent as Parent,
      reverse ? { connectionTarget: s } : {},
    );
  } finally {
    nextRoute = undefined;
  }
  modeler.get<Selection>("selection").select(added);
  canvas.scrollToElement(added, { top: 112, right: 84, bottom: 84, left: 84 });
}
let previewId = 0,
  nextRoute: Routing | undefined;
function candidate(event: PointerEvent) {
  const { source, side } = drag.value!,
    s = shape(source);
  const p = toWorld({ x: event.clientX, y: event.clientY });
  const target = view
    .value!.nodes.map((n) => shape(n.id))
    .reverse()
    .find(
      (t) =>
        p.x >= t.x &&
        p.x <= t.x + t.width &&
        p.y >= t.y &&
        p.y <= t.y + t.height &&
        isNode(t),
    );
  const routing = automatic();
  routing.source = { mode: "side", side };
  if (target) {
    const hit = boundaryHit(
      target.id,
      registry.getGraphics(target).getBoundingClientRect(),
      event,
      camera.value.zoom,
    );
    if (hit.distance < 10)
      routing.target = target.type.endsWith("Gateway")
        ? { mode: "side", side: hit.side }
        : portAttachment(hit);
  }
  return { s, target, routing, p };
}
function draw(event: PointerEvent, side: ConnectionSide) {
  if (!current.value) return;
  drag.value ??= { source: current.value.id, side };
  const { s, target, routing, p } = candidate(event),
    token = ++previewId;
  const origin = {
    x: s.x + s.width * (side === "left" ? 0 : side === "right" ? 1 : 0.5),
    y: s.y + s.height * (side === "top" ? 0 : side === "bottom" ? 1 : 0.5),
  };
  if (!target || !relation(s, target)) {
    preview.value = [origin, p];
    return;
  }
  const v = plain(view.value!);
  const c = {
    id: "preview-" + token,
    source: s.id,
    target: target.id,
    routing,
    bendpoints: [],
    style: {},
  };
  v.connections.push(c);
  attachPorts(v);
  pinGatewayTips(v);
  preview.value = diagramPath(v, c);
  void previewRoutes(v)
    .then((solved) => {
      if (token === previewId)
        preview.value = diagramPath(
          solved,
          solved.connections.find((item) => item.id === c.id)!,
        );
    })
    .catch(() => {});
}
function drop(event?: PointerEvent) {
  ++previewId;
  preview.value = undefined;
  if (event && drag.value) {
    const { s, target, routing, p } = candidate(event);
    if (target && target !== s) connect(s, target, routing);
    else if (!target) choose(drag.value.side, p);
  }
  drag.value = undefined;
}
function cancelDrag(e: KeyboardEvent) {
  if (e.key === "Escape") drop();
}
function targets() {
  return view
    .value!.nodes.filter((n) => isNode(shape(n.id)))
    .map((n) => ({
      id: n.id,
      rect: registry.getGraphics(shape(n.id)).getBoundingClientRect(),
    }));
}
function endpoint(move: EndpointMove, apply: boolean) {
  const c = edge.value;
  if (!c || !view.value) return false;
  const { end, nodeId } = move;
  const source = shape(end === "source" ? nodeId : c.source),
    target = shape(end === "target" ? nodeId : c.target);
  const native = registry.get(String(c.elementId)) as Connection;
  const changed = nodeId !== c[end];
  if (changed && relation(source, target) !== humanize(native.type.slice(5)))
    return false;
  const routing: Routing = {
    ...(changed ? automatic() : routeIntent(c)),
    [end]: shape(nodeId).type.endsWith("Gateway")
      ? { mode: "side", side: move.side }
      : portAttachment(move),
    signature: undefined,
    resolved: undefined,
  };
  if (apply) {
    if (!changed) changeRoute(routing);
    else {
      nextRoute = routing;
      try {
        const center = {
          x: shape(nodeId).x + shape(nodeId).width / 2,
          y: shape(nodeId).y + shape(nodeId).height / 2,
        };
        if (end === "source") modeling.reconnectStart(native, source, center);
        else modeling.reconnectEnd(native, target, center);
      } finally {
        nextRoute = undefined;
      }
    }
  } else {
    const v = plain(view.value);
    const e = v.connections.find((item) => item.id === c.id)!;
    e[end] = nodeId;
    e.routing = routing;
    attachPorts(v);
    pinGatewayTips(v);
    preview.value = diagramPath(v, e);
    const token = ++previewId;
    void previewRoutes(v)
      .then((solved) => {
        if (token === previewId)
          preview.value = diagramPath(
            solved,
            solved.connections.find((item) => item.id === c.id)!,
          );
      })
      .catch(() => {});
  }
  return true;
}
function previewMove(move?: EndpointMove) {
  ++previewId;
  preview.value = undefined;
  return move ? endpoint(move, false) : false;
}
function changeRoute(value: Routing) {
  if (!edge.value) return;
  routes[edge.value.id] = plain(value);
  commit({ trigger: "route" });
}
function reroute(single?: DiagramConnection) {
  if (!ready.value || !view.value) return;
  for (const c of single ? [single] : view.value.connections)
    routes[c.id] = rerouteConnection(c, {
      preservePoints: preservePoints.value,
      orthogonal: true,
    }).routing!;
  commit({ trigger: "route" });
}
function edit(
  event:
    | { kind: "path"; points: Point[] }
    | { kind: "point" | "insert"; index: number; point: Point },
) {
  const c = edge.value!,
    v = view.value!;
  try {
    if (event.kind === "path") changeRoute(editedRoute(v, c, event.points));
    else {
      const routing = editRoutePoint(v, c, event);
      if (routing) changeRoute(routing);
    }
  } catch (e) {
    store.error = (e as Error).message;
  }
}
async function layout(
  strategy: LayoutStrategy,
  direction: string,
  automaticRouting: boolean,
) {
  if (!ready.value || !view.value) return;
  const before = revision;
  if (view.value.nodes.some((n) => n.parentId || shape(n.id).host))
    throw Error(
      "Auto layout supports flat processes. Use reroute for pools, lanes and attached events.",
    );
  const result = await work({
    type: "layout",
    view: plain(view.value),
    strategy,
    direction,
    automaticRouting,
    preservePoints: preservePoints.value,
    elements: [],
  });
  if (disposed || before !== revision) return;
  applying = true;
  try {
    for (const n of result.nodes) {
      const s = shape(n.id);
      modeling.moveShape(s, { x: n.x - s.x, y: n.y - s.y }, s.parent as Parent);
    }
    if (automaticRouting)
      for (const c of result.connections)
        routes[c.id] = c.routing ?? automatic();
  } finally {
    applying = false;
  }
  commit({ trigger: "layout" });
  fit();
}
async function exportSvg() {
  if (!ready.value || disposed)
    throw Error("Wait for the BPMN diagram to finish loading.");
  const { svg } = await modeler.saveSVG();
  // Omit the external DTD and diagram-js interaction layers from standalone images.
  const doc = new DOMParser().parseFromString(
    svg.slice(svg.indexOf("<svg ")),
    "image/svg+xml",
  );
  if (doc.documentElement.localName !== "svg")
    throw Error("Could not export this BPMN diagram.");
  doc
    .querySelectorAll(".djs-outline, .djs-hit, .djs-resizer")
    .forEach((node) => node.remove());
  return new XMLSerializer().serializeToString(doc.documentElement);
}
defineExpose({
  exportSvg,
  layout,
  reroute,
  hasConnections: computed(() => !!view.value?.connections.length),
});
function bindCanvas() {
  registry = modeler.get<ElementRegistry>("elementRegistry");
  modeler.on("canvas.viewbox.changed", refresh);
  modeler.on("root.set", () => {
    if (ready.value && !disposed) {
      view.value = projectDiagram(registry, canvas, routes);
      refresh();
    }
  });
  modeler.on("element.mousedown", 2000, ({ element }: { element: Element }) => {
    if (edge.value?.elementId === element.id) return false;
  });
  modeler.on(
    "element.dblclick",
    2000,
    ({
      element,
      originalEvent,
    }: {
      element: Element;
      originalEvent: MouseEvent;
    }) => {
      const c = view.value?.connections.find((c) => c.elementId === element.id);
      if (!c || !ready.value) return;
      modeler.get<Selection>("selection").select(element);
      const p = nearestRoutePoint(
        connectionPath(view.value!, c),
        toWorld({ x: originalEvent.clientX, y: originalEvent.clientY }),
      );
      const routing = editRoutePoint(view.value!, c, { kind: "insert", ...p });
      if (routing) changeRoute(routing);
      return false;
    },
  );
  modeler.on(
    "commandStack.connection.create.executed",
    ({ context }: { context: { connection: Connection } }) => {
      if (ready.value && !applying) {
        const c = context.connection;
        routes[c.di.id || c.id] = nextRoute ?? automatic();
      }
    },
  );
  modeler.on(
    "commandStack.connection.reconnect.executed",
    ({ context }: { context: { connection: Connection } }) => {
      if (ready.value && !applying) {
        const c = context.connection;
        routes[c.di.id || c.id] = nextRoute ?? automatic();
      }
    },
  );
  modeler.on(
    "commandStack.connection.delete.preExecute",
    ({ context }: { context: { connection: Connection } }) => {
      if (ready.value && !applying) {
        const c = context.connection;
        delete routes[c.di.id || c.id];
      }
    },
  );
  window.addEventListener("keydown", cancelDrag);
}

const props = defineProps<{ document: ReferenceDocument }>();
const emit = defineEmits<{ links: [] }>();
const navigation = defineModel<boolean>("navigation", { required: true });
const inspector = defineModel<boolean>("inspector", { required: true });
const store = useEditor();
const host = ref<HTMLDivElement>();
const ready = ref(false),
  warning = ref(""),
  diagram = ref(""),
  diagrams = ref<string[]>([]);
const tools = ref<{ id: string; icon?: string; name: string }[]>([]);
const selection = ref<{
  id: string;
  type: string;
  name: string;
  documentation: string;
  count: number;
}>();
let modeler: Modeler, canvas: Canvas, modeling: Modeling, palette: Palette;
let disposed = false;
const data = computed(() => referenceData(props.document));
let rendered = "",
  loadQueue = Promise.resolve(),
  loadGeneration = 0;
function selected(): Element[] {
  return modeler.get<Selection>("selection").get();
}
function inspect() {
  hovered.value = "";
  const items = selected();
  const el = items[0];
  const obj = el?.businessObject;
  selection.value = el
    ? {
        id: obj.id,
        type: humanize(obj.$type.replace("bpmn:", "")),
        name: obj.name ?? obj.text ?? "",
        documentation: obj.documentation?.[0]?.text ?? "",
        count: items.length,
      }
    : undefined;
}
function update(field: "name" | "documentation", event: Event) {
  const el = selected()[0];
  if (!el || !ready.value) return;
  const value = (event.target as HTMLInputElement).value;
  if (field === "name") modeling.updateLabel(el, value);
  else {
    const docs = el.businessObject.documentation ?? [];
    if (docs.length)
      modeling.updateModdleProperties(el, docs[0], { text: value });
    else
      modeling.updateProperties(el, {
        documentation: [
          modeler
            .get<{ create: (type: string, props: object) => object }>("moddle")
            .create("bpmn:Documentation", { text: value }),
        ],
      });
  }
}
function rename(event: Event) {
  const name = (event.target as HTMLInputElement).value.trim();
  if (!name) {
    (event.target as HTMLInputElement).value = props.document.name;
    return;
  }
  const id = props.document.id;
  void store
    .apply((m) => {
      const r = m.references?.find((item) => item.id === id);
      if (!r) throw Error("The BPMN diagram is no longer available.");
      return [{ type: "putReference", reference: { ...r, name } }];
    })
    .catch(() => {
      (event.target as HTMLInputElement).value = props.document.name;
    });
}
function activate(id: string, event: Event) {
  navigation.value = false;
  palette.triggerEntry(
    id,
    event.type === "dragstart" ? "dragstart" : "click",
    event,
  );
}
function replaceType() {
  inspector.value = false;
  const el = selected()[0],
    box = registry.getGraphics(el).getBoundingClientRect(),
    width = Math.min(300, window.innerWidth - 24);
  // diagram-js flips the popup around its anchor when either side overflows.
  // On phones there may be too little room on both sides of the shape.
  const x = Math.max(12, Math.min(box.left, window.innerWidth - width - 12));
  const y =
    window.innerWidth < 600
      ? 64
      : Math.max(12, Math.min(box.bottom + 8, window.innerHeight - 12));
  modeler
    .get<PopupMenu>("popupMenu")
    .open(
      el,
      "bpmn-replace",
      { x, y },
      { title: "Change type", search: true, width: width + "px" },
    );
}
function remove() {
  modeler.get<EditorActions>("editorActions").trigger("removeSelection", {});
  inspector.value = false;
}
function fit() {
  const scale = canvas.zoom("fit-viewport");
  // Leave the origin alone for small diagrams. Fitted diagrams otherwise
  // lose half the stroke of the outermost events at the viewport edge.
  if (scale < 1) {
    const { inner, outer } = canvas.viewbox();
    const padded = Math.min(
      (outer.width - 32) / inner.width,
      (outer.height - 32) / inner.height,
    );
    if (padded > 0)
      canvas.viewbox({
        x: inner.x + (inner.width - outer.width / padded) / 2,
        y: inner.y + (inner.height - outer.height / padded) / 2,
        width: outer.width / padded,
        height: outer.height / padded,
      });
  }
}
function zoom(factor: number) {
  canvas.zoom(Math.min(4, Math.max(0.15, canvas.zoom() * factor)));
}

// Capture each completed gesture before enqueueing. Later gestures must not
// mutate a pending XML snapshot or overwrite links edited in another command.
function commit({ trigger }: { trigger: string }) {
  if (applying || !ready.value || disposed || trigger === "clear") return;
  inspect();
  const id = props.document.id;
  const activeRoot = canvas.getRootElement();
  const generation = ++revision;
  view.value = projectDiagram(registry, canvas, routes);
  const projected = plain(view.value),
    intents = plain(routes);
  const snapshot = modeler.saveXML({ format: true });
  void store
    .apply(async (m) => {
      const r = m.references?.find(
        (item) => item.id === id && item.format === "bpmn",
      );
      if (!r) throw Error("The BPMN diagram is no longer available.");
      const { xml } = await snapshot;
      if (!xml) throw Error("Could not serialize BPMN.");
      const paths = new Map<string, Point[]>();
      if (projected.connections.some((c) => intents[c.id])) {
        const restore = pinGatewayTips(projected);
        const result = restore(await routeDiagram(projected));
        for (const c of result.connections) {
          if (!intents[c.id]) continue;
          intents[c.id] = routingSchema.parse(routeIntent(c));
          paths.set(c.id, diagramPath(result, c));
        }
        if (
          !disposed &&
          generation === revision &&
          canvas.getRootElement() === activeRoot
        ) {
          applying = true;
          try {
            for (const c of result.connections) {
              const path = paths.get(c.id);
              if (path)
                modeling.updateWaypoints(
                  registry.get(String(c.elementId)) as Connection,
                  path,
                );
            }
            routes = intents;
            view.value = result;
          } finally {
            applying = false;
          }
        }
      }
      rendered = encoded(new TextEncoder().encode(writePaths(xml, paths)));
      renderedRoutes = JSON.stringify(intents);
      return [
        {
          type: "putReference",
          reference: { ...r, bpmnEdit: rendered, bpmnRoutes: intents },
        },
      ];
    })
    .catch(() => {
      if (!disposed) load(data.value);
    });
}
let renderedRoutes = "";
function load(source: string, page = diagram.value) {
  revision++;
  drop();
  start.value = "";
  menu.value = undefined;
  connectMode.value = false;
  const request = ++loadGeneration;
  ready.value = false;
  loadQueue = loadQueue.then(async () => {
    if (disposed || request !== loadGeneration) return;
    const box = rendered ? canvas.viewbox() : undefined;
    warning.value = "";
    try {
      const result = await modeler.importXML(
        new TextDecoder().decode(decoded(source)),
        page || undefined,
      );
      if (disposed || request !== loadGeneration) return;
      rendered = source;
      diagrams.value = (modeler.getDefinitions()?.diagrams ?? []).map(
        (d: { id: string }) => d.id,
      );
      diagram.value = page || diagrams.value[0];
      if (box) canvas.viewbox(box);
      else fit();
      tools.value = Object.entries(palette.getEntries())
        .filter(([id, t]) => !t.separator && id !== "global-connect-tool")
        .map(([id, t]) => ({
          id,
          icon: t.className,
          name: (t.title ?? id)
            .replace(/^(Create |Activate )/, "")
            .replace(/^./, (s) => s.toUpperCase()),
        }));
      inspect();
      if (result.warnings.length)
        warning.value =
          "Some BPMN content could not be displayed. Editing may omit unsupported details. The original remains available in References.";
      routes = plain(props.document.bpmnRoutes ?? {});
      renderedRoutes = JSON.stringify(routes);
      view.value = projectDiagram(registry, canvas, routes);
      ready.value = true;
      refresh();
    } catch (e) {
      if (!disposed)
        warning.value =
          "Could not open this BPMN diagram. " + (e as Error).message;
    }
  });
}
function switchDiagram(event: Event) {
  const id = (event.target as HTMLSelectElement).value;
  store.bpmnPage = id;
}
watch(
  () => store.bpmnPage,
  (page) => {
    if (store.bpmnId !== props.document.id || disposed) return;
    rendered = "";
    load(data.value, page);
  },
);
watch([data, () => props.document.bpmnRoutes], ([source, r]) => {
  if (
    modeler &&
    (!ready.value ||
      source !== rendered ||
      JSON.stringify(r ?? {}) !== renderedRoutes)
  )
    load(source);
});
onMounted(() => {
  modeler = new Modeler({ container: host.value!, ...bpmnTheme });
  styleProcess(modeler);
  canvas = modeler.get<Canvas>("canvas");
  palette = modeler.get<Palette>("palette");
  modeling = modeler.get<Modeling>("modeling");
  bindCanvas();
  modeler.on("selection.changed", inspect);
  modeler.on("commandStack.changed", commit);
  load(data.value, store.bpmnPage);
});
onBeforeUnmount(() => {
  disposed = true;
  window.removeEventListener("keydown", cancelDrag);
  modeler?.destroy();
});
</script>
<template>
  <Teleport v-if="ready" to="#bpmn-tools">
    <div class="process-tools">
      <h3>Process tools</h3>
      <div class="tool-row">
        <button
          v-for="tool in tools.filter((t) => !t.id.startsWith('create.'))"
          :key="tool.id"
          :aria-label="tool.name"
          :title="tool.name"
          class="icon-button"
          @click="activate(tool.id, $event)"
        >
          <i aria-hidden="true" :class="tool.icon" />
        </button>
      </div>
      <h3>Add elements</h3>
      <button
        v-for="tool in tools.filter((t) => t.id.startsWith('create.'))"
        :key="tool.id"
        draggable="true"
        @dragstart="activate(tool.id, $event)"
        @click="activate(tool.id, $event)"
      >
        <i aria-hidden="true" :class="tool.icon" />{{ tool.name }}
      </button>
    </div>
  </Teleport>
  <section class="canvas-pane process-pane" aria-label="BPMN editor">
    <div class="canvas-heading">
      <div>
        <button
          class="mobile-only icon-button"
          aria-label="Open navigation"
          @click="
            navigation = true;
            inspector = false;
          "
        >
          <PanelLeft :size="18" />Model
        </button>
        <span>{{ document.name }}</span><span class="view-label">BPMN 2.0</span>
      </div>
      <select
        v-if="diagrams.length > 1"
        :value="diagram"
        aria-label="BPMN diagram"
        @change="switchDiagram"
      >
        <option v-for="id in diagrams" :key="id">{{ id }}</option>
      </select>
      <div v-if="ready" class="process-zoom">
        <button
          class="icon-button"
          title="Zoom out"
          aria-label="Zoom out"
          @click="zoom(0.8)"
        >
          <Minus :size="16" />
        </button>
        <button
          class="icon-button"
          title="Fit diagram"
          aria-label="Fit diagram"
          @click="fit"
        >
          <Scan :size="16" />
        </button>
        <button
          class="icon-button"
          title="Zoom in"
          aria-label="Zoom in"
          @click="zoom(1.25)"
        >
          <Plus :size="16" />
        </button>
      </div>
      <button
        class="mobile-only icon-button"
        aria-label="Open properties"
        @click="
          inspector = true;
          navigation = false;
        "
      >
        <SlidersHorizontal :size="17" />Properties
      </button>
    </div>
    <p v-if="warning" class="message" role="status">{{ warning }}</p>
    <ContextMenu
      v-if="menu"
      v-bind="menu"
      @close="menu = undefined"
      @choose="
        menu = undefined;
        $event.run();
      "
    />
    <div
      @contextmenu.prevent="context"
      @pointerdown.capture="beginConnect"
      @pointerup.capture="finishConnect"
      @pointercancel="connectingPointer = undefined"
      class="bpmn-surface"
      @pointermove="hover"
      @pointerleave="hovered = ''"
    >
      <div
        ref="host"
        class="process-canvas"
        :class="{ 'atlas-actions': current || edge, 'atlas-route': edge }"
        :inert="!ready"
        :aria-busy="!ready"
      />
      <div
        v-if="current"
        :key="current.id"
        class="process-arrows"
        :style="{
          left: current.left + 'px',
          top: current.top + 'px',
          width: current.width + 'px',
          height: current.height + 'px',
        }"
      >
        <QuickConnectArrows
          external
          :node-id="current.id"
          :show-connect="selection?.id === current.id"
          :suggestions="quickChoices"
          @choose="quickConnect"
          @drag="draw"
          @drop="drop"
          @connect-existing="
            start = current.id;
            connectMode = true;
          "
        />
      </div>
      <svg v-if="preview" class="process-preview" width="100%" height="100%">
        <defs>
          <marker
            id="process-tip"
            orient="auto"
            markerWidth="7"
            markerHeight="7"
            refX="7"
            refY="3.5"
          >
            <path d="M0 0 L7 3.5 L0 7Z" fill="var(--accent)" />
          </marker>
        </defs>
        <polyline
          :points="
            preview
              .map((p) =>
                [
                  camera.x + p.x * camera.zoom,
                  camera.y + p.y * camera.zoom,
                ].join(','),
              )
              .join(' ')
          "
          fill="none"
          stroke="var(--accent)"
          stroke-width="2"
          marker-end="url(#process-tip)"
        />
      </svg>
      <EndpointControls
        v-if="
          edge &&
          view &&
          ready &&
          isNode(shape(edge.source)) &&
          isNode(shape(edge.target))
        "
        :key="'ep' + edge.id"
        :camera="camera"
        :points="diagramPath(view, edge)"
        :targets="targets"
        :preview-move="previewMove"
        @move="endpoint($event, true)"
      />
      <RouteControls
        v-if="edge && view && ready"
        :key="edge.id"
        :camera="camera"
        :points="connectionPath(view, edge)"
        :endpoints="[
          connectionPath(view, edge)[0],
          connectionPath(view, edge).at(-1)!,
        ]"
        :pins="absolutePins(view, routeIntent(edge))"
        :orthogonal="
          routeIntent(edge).mode !== 'manual' &&
          routeIntent(edge).style === 'orthogonal'
        "
        @preview="preview = $event"
        @edit="edit"
      />
      <div v-if="connectMode" class="connection-guide">
        <strong role="status">{{
          start
            ? "2. Select the target element"
            : "1. Select the source element"
        }}</strong><button @click="connectMode = false">Cancel</button>
      </div>
    </div>
    <Teleport
      defer
      v-if="modal === 'bpmn-connected' && draft && view"
      to="#bpmn-connected"
      ><BpmnConnected
        :source="draft.source && title(shape(draft.source))"
        :reverse="
          !!draft.source && shape(draft.source).type === 'bpmn:EndEvent'
        "
        :existing="
          view.nodes
            .filter((n) => n.id !== draft?.source && isNode(shape(n.id)))
            .map((n) => ({ id: n.id, name: title(shape(n.id)) }))
        "
        :can-connect="allowed"
        @cancel="modal = ''"
        @create="create"
    /></Teleport>
  </section>
  <aside
    class="inspector"
    :class="{ open: inspector }"
    aria-label="BPMN properties"
  >
    <div class="pane-heading">
      <h2>Properties</h2>
      <button
        class="mobile-only icon-button"
        aria-label="Close properties"
        @click="inspector = false"
      >
        <X :size="17" />
      </button>
    </div>
    <template v-if="selection">
      <div class="selection-kind">
        {{
          selection.count === 1 ? selection.type : selection.count + " selected"
        }}
      </div>
      <template v-if="selection.count === 1">
        <label
          >Name<input
            :value="selection.name"
            @change="update('name', $event)"
            @keydown.enter="($event.target as HTMLInputElement).blur()"
        /></label>
        <label
          >Documentation<textarea
            :value="selection.documentation"
            rows="5"
            @change="update('documentation', $event)"
          />
        </label>
        <RoutingInspector
          v-if="edge && view"
          bpmn
          :view="view"
          :connection="edge"
          v-model:preserve-points="preservePoints"
          @change="changeRoute"
          @reroute="reroute(edge)"
        />
        <button
          v-if="
            ready &&
            modeler.get<ContextPad>('contextPad').getEntries(selected()[0])
              ?.replace
          "
          @click="replaceType"
        >
          Change type
        </button>
        <label>Element ID<input readonly :value="selection.id" /></label>
      </template>
      <button @click="remove"><Trash2 :size="15" />Delete selection</button>
    </template>
    <template v-else>
      <div class="selection-kind">BPMN process</div>
      <label
        >View name<input
          :value="document.name"
          maxlength="1000"
          @change="rename"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
      /></label>
      <button @click="emit('links')">
        <Link :size="15" />ArchiMate links ({{
          document.viewIds.length + document.elementIds.length
        }})
      </button>
      <div class="inspector-empty">
        <h3>Build a process</h3>
        <p>
          Select a step and click an arrow to add the next step. Drag the arrow
          to connect to an existing step. Double-click a shape to edit its
          label.
        </p>
        <p>
          Drag elements from the sidebar, or choose one and click the canvas to
          place it.
        </p>
      </div>
    </template>
  </aside>
</template>
<style scoped>
.bpmn-surface {
  flex: 1;
  min-height: 0;
  position: relative;
  background-color: #fff;
  background-image: radial-gradient(#e5ebf0 1px, transparent 1px);
  background-size: 20px 20px;
  color: #243443;
  overflow: hidden;
}
.process-canvas,
.process-preview {
  position: absolute;
  inset: 0;
}
.process-preview,
.process-arrows {
  pointer-events: none;
  position: absolute;
  z-index: 5;
}
.atlas-actions :deep(.djs-context-pad),
.atlas-route :deep(.djs-bendpoint:not(.djs-bendpoint-endpoint)),
.atlas-route :deep(.djs-segment-dragger),
.bpmn-surface :deep(.djs-palette) {
  display: none;
}
.bpmn-surface :deep(.djs-direct-editing-content) {
  color: #172836;
}
.process-tools {
  padding: 0 12px;
}
.process-tools h3 {
  margin: 18px 6px 8px;
  font-size: 12px;
  color: var(--muted);
}
.process-tools > button {
  width: 100%;
  justify-content: flex-start;
  text-align: left;
  border: none;
  background: transparent;
  font-size: 12px;
  padding: 8px 6px;
  gap: 12px;
}
.process-tools > button:hover {
  background: var(--hover);
}
.process-tools i {
  font-size: 21px;
  font-style: normal;
}
.tool-row {
  display: flex;
  gap: 4px;
}
.process-zoom {
  gap: 4px;
}
.process-pane select {
  max-width: 28%;
}
</style>
