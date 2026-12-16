<script setup lang="ts">

import { pinGatewayTips } from "../../../packages/core/src/gateway-routing";
import DocumentCanvas from "../../../packages/diagram/src/DocumentCanvas.vue";
import {
  setRequirement,
  append,
  attributes,
  children,
  setText,
  writePoints,
  type Shape,
} from "../../../packages/core/src/document-diagram";
import { languages } from "../../../packages/core/src/languages";
import { useDocument } from "./use-document";
import { nextTick, shallowRef, onMounted, onBeforeUnmount, ref, watch, computed } from "vue";
import { PanelLeft, SlidersHorizontal, Minus, Plus, Scan, X, Trash2, Link } from "lucide-vue-next";

import { humanize, type ReferenceDocument } from "../../../packages/core/src/model.js";

import type { LayoutStrategy } from "../../../packages/core/src/layout.js";
import {
  directionalRouting,
  connectedPosition,
  type ConnectionSide,
} from "../../../packages/core/src/modeling.js";
import type { View, Point, Routing, DiagramConnection } from "../../../packages/core/src/model.js";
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
import DmnLogic from "./DmnLogic.vue";
import { copyDecisionGraph } from "../../../packages/core/src/dmn-clipboard";
import { bpmnTypes } from "./bpmn-types";
import QuickConnectArrows, {
  type QuickChoice,
} from "../../../packages/diagram/src/QuickConnectArrows.vue";
import RouteControls from "../../../packages/diagram/src/RouteControls.vue";
import { boundaryHit } from "../../../packages/diagram/src/boundary-hit";
import ContextMenu from "./ContextMenu.vue";
import type { MenuAction } from "./context-actions";
import DocumentConnected from "./DocumentConnected.vue";
import RoutingInspector from "./RoutingInspector.vue";
import { previewRoutes } from "./routing-client";
import { portAttachment, attachPorts, automatic, diagramPath } from "../../../packages/core/src/document-routing";
import { work, plain } from "./store";

const modal = defineModel<string>("modal", { required: true });
const connectMode = defineModel<boolean>("connectMode", { required: true });
const preservePoints = defineModel<boolean>("preservePoints", {
  required: true,
});
const props = defineProps<{ document: ReferenceDocument }>();
const emit = defineEmits<{ links: [] }>();
const navigation = defineModel<boolean>("navigation", { required: true });
const inspector = defineModel<boolean>("inspector", { required: true });

const host = ref<HTMLDivElement>();

const editor = useDocument(props);
const { xml, warning, change, store, geometry, view, routeKey } = editor;
const snapToGrid = defineModel<boolean>("snapToGrid", { required: true });
const dmn = props.document.format === "dmn";
const language = dmn ? languages.dmn : languages.bpmn;

const types = dmn
  ? language.palette().map((t) => ({
      id: "dmn:" + t,
      name: humanize(t),
      icon:
        t === "InputData"
          ? "▭"
          : t === "KnowledgeSource"
            ? "▤"
            : t === "BusinessKnowledgeModel"
              ? "⬡"
              : "▢",
    }))
  : bpmnTypes;
const ids = ref<string[]>([]);
const selected = computed({
  get: () => (ids.value.length === 1 ? ids.value[0] : ""),
  set: (id: string) => {
    ids.value = id ? [id] : [];
  },
});
// A linked task can open directly in the table before the diagram has a viewport.
const initialLogic = dmn && !!store.bpmnPage;
const logic = computed(() => dmn && !!store.bpmnPage);
const decisionsList = computed(() =>
  Array.from(xml.value?.elements.values() ?? []).filter((e) => e.localName === "decision"),
);
if (initialLogic) watch(logic, () => nextTick(fit), { once: true });
function open(id: string) {
  connectMode.value = inspector.value = navigation.value = false;
  placing.value = hovered.value = "";
  if (id) selected.value = id;
  store.bpmnPage = id;
}
const backlinks = computed(() =>
  store.model.references?.flatMap((r) =>
    (r.decisionLinks ?? [])
      .filter((l) => l.document === props.document.id)
      .map((l) => ({ ...l, process: r.id, name: r.name })),
  ),
);

const canvas = ref<InstanceType<typeof DocumentCanvas>>();
const placing = ref(""),
  popup = ref(false);
const diagrams = computed(() => xml.value?.diagrams.map((d) => d.id) ?? []);
const diagram = computed(() => xml.value?.active.id);
const shape = (id: string) => xml.value?.nodes.get(id)!;
const selection = computed(() => {
  const e = xml.value?.elements.get(selected.value);
  if (e)
    return {
      id: e.id,
      name: e.getAttribute("name") ?? "",
      type: humanize(e.localName[0].toUpperCase() + e.localName.slice(1)),
      documentation: children(e, dmn ? "description" : "documentation")[0]?.textContent ?? "",
    };
});
watch(
  () => store.bpmnPage,
  (page) => {
    if (dmn) {
      if (page) selected.value = page;
      return;
    }
    selected.value = page.startsWith("task:") ? page.slice(5) : "";
  },
  { immediate: true },
);
watch(xml, (d) => {
  if (!dmn || !d) return;
  ids.value = ids.value.filter((id) => d.elements.has(id));
  if (start.value && !d.nodes.has(start.value)) connectMode.value = false;
  if (logic.value && !d.elements.has(store.bpmnPage)) open("");
});
function isNode(s?: Shape) {
  if (dmn) return !!s && types.some((t) => t.id === s.type);
  return !!s && /Task$|Event$|Gateway$|SubProcess$|CallActivity$/.test(s.type);
}
function title(s: Shape) {
  return s.name || humanize(s.type.split(":").at(-1)!);
}
function rect(s: Shape) {
  const { x, y, zoom } = camera.value,
    box = host.value!.getBoundingClientRect();
  return new DOMRect(
    box.left + x + s.x * zoom,
    box.top + y + s.y * zoom,
    s.width * zoom,
    s.height * zoom,
  );
}
function fit() {
  canvas.value?.fit();
}
function zoom(factor: number) {
  canvas.value?.zoom(factor);
}
async function exportSvg() {
  if (!canvas.value) throw Error("Diagram unavailable");
  return canvas.value.exportSvg();
}
function switchDiagram(event: Event) {
  store.bpmnPage = (event.target as HTMLSelectElement).value;
}
function activate(id: string) {
  placing.value = id;
  navigation.value = false;
  connectMode.value = false;
}
function place(point: Point) {
  hovered.value = selected.value = "";
  if (!placing.value) return;
  draft.value = { source: "", side: "right", point };
  create(placing.value, "", false, false);
  placing.value = "";
}
function select(id: string, shift = false) {
  if (dmn && shift && !connectMode.value) {
    ids.value = ids.value.includes(id) ? ids.value.filter((key) => key !== id) : [...ids.value, id];
    return;
  }
  popup.value = false;
  if (connectMode.value && isNode(shape(id))) {
    if (start.value) connect(shape(start.value), shape(id));
    else start.value = selected.value = id;
  } else selected.value = id;
}
function update(field: string, event: Event) {
  const id = selected.value,
    value = (event.target as HTMLInputElement).value;
  void change((d) => {
    const el = d.elements.get(id)!;
    if (field === "name") {
      el.setAttribute(field, value);
      if (dmn) children(el, "variable")[0]?.setAttribute("name", value);
    } else setText(el, field, value);
  });
}
function replaceType(type: string) {
  popup.value = false;
  const id = selected.value;
  void change((d, reference) => {
    const old = d.elements.get(id)!,
      tag = type.slice(5);
    if (reference.decisionLinks?.some((l) => l.task === id) && tag !== "BusinessRuleTask")
      throw Error("Unlink the decision before changing task type.");
    if (
      d.edges.some(
        (e) => (e.source === id && tag === "EndEvent") || (e.target === id && tag === "StartEvent"),
      )
    )
      throw Error("This type conflicts with an existing flow.");
    const next = append(old.parentElement!, tag[0].toLowerCase() + tag.slice(1));
    for (const attr of Array.from(old.attributes))
      next.setAttributeNS(attr.namespace, attr.name, attr.value);
    next.append(...Array.from(old.childNodes));
    old.replaceWith(next);
  });
}
const selectedNodes = computed(() => ids.value.filter((id) => xml.value?.nodes.has(id)));
let clipboard: ReturnType<typeof copyDecisionGraph> | undefined;
function copy() {
  if (xml.value && selectedNodes.value.length)
    clipboard = copyDecisionGraph(xml.value, new Set(selectedNodes.value));
}
function paste() {
  const insert = clipboard;
  if (insert)
    void change((d) => {
      ids.value = insert(d);
    });
}
function duplicate() {
  if (selectedNodes.value.length) {
    copy();
    paste();
  }
}
function remove() {
  const keys = new Set(ids.value);
  if (!keys.size) return;
  void change((d, r) => {
    if (dmn && backlinks.value?.some((l) => keys.has(l.decision)))
      throw Error("Unlink this decision from its business rule tasks before deleting it.");
    const routes = r[routeKey];
    for (const id of d.remove(keys)) if (routes) delete routes[id];
    if (!dmn) r.decisionLinks = r.decisionLinks?.filter((l) => !keys.has(l.task));
    selected.value = hovered.value = "";
    inspector.value = false;
  });
}
function move(id: string, delta: Point, size?: { width: number; height: number }) {
  const moving = new Set(!size && ids.value.includes(id) ? selectedNodes.value : [id]);
  void geometry((d, routes) => {
    for (const key of moving) {
      const s = d.nodes.get(key)!;
      attributes(s.bounds, { x: s.x + delta.x, y: s.y + delta.y, ...size });
    }
    for (const c of d.edges) {
      if (!moving.has(c.source) && !moving.has(c.target)) continue;
      const key = c.graphic.id || c.id;
      if (dmn && moving.has(c.source) && moving.has(c.target) && !size) {
        const route = routes[key];
        if (!route) {
          writePoints(
            c.graphic,
            c.points.map((p) => ({ x: p.x + delta.x, y: p.y + delta.y })),
          );
          continue;
        }
        for (const pin of route.points)
          if (!pin.frameId) {
            pin.x += delta.x;
            pin.y += delta.y;
          }
      }
      routes[key] ??= automatic();
    }
  });
}
function bounds(field: "x" | "y" | "width" | "height", event: Event) {
  const n = shape(selected.value),
    input = event.target as HTMLInputElement;
  const value = input.valueAsNumber;
  if (!Number.isFinite(value) || ((field === "width" || field === "height") && value < 32)) {
    input.value = String(n[field]);
    return;
  }
  const next = { ...n, [field]: value };
  move(n.id, { x: next.x - n.x, y: next.y - n.y }, { width: next.width, height: next.height });
}
const edge = computed(() => view.value?.connections.find((c) => c.elementId === selected.value));
const edgePoints = computed(() =>
  view.value && edge.value ? connectionPath(view.value, edge.value) : [],
);
const camera = shallowRef({ x: 0, y: 0, zoom: 1, toWorld });
const hovered = ref(""),
  start = ref(""),
  preview = ref<Point[]>(),
  drag = ref<{ source: string; side: ConnectionSide }>();
const draft = ref<{ source: string; side: ConnectionSide; point?: Point }>();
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
    ids.value.length > 1 ||
    !xml.value ||
    connectMode.value ||
    modal.value ||
    edge.value ||
    !view.value
  )
    return;
  const id = drag.value?.source || hovered.value || selection.value?.id;
  if (!id) return;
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
  if (!xml.value || menu.value || e.buttons || drag.value || e.pointerType === "touch") return;
  const node = (e.target as HTMLElement).closest(".djs-element")?.getAttribute("data-element-id");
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
  if (on) placing.value = "";
  if (!on) {
    start.value = "";
  }
});
const menu = shallowRef<{ x: number; y: number; actions: MenuAction[] }>();
function context(event: MouseEvent) {
  if (!xml.value) return;
  const x = event.clientX,
    y = event.clientY;
  const id = (event.target as HTMLElement).closest(".djs-element")?.getAttribute("data-element-id");
  const target = id ? shape(id) : undefined;
  const actions: MenuAction[] = [];

  connectMode.value = false;
  if (id) {
    if (!ids.value.includes(id)) selected.value = id;
    if (dmn && target?.type === "dmn:Decision")
      actions.push({ id: "logic", label: "Edit logic", run: () => open(id) });
    if (dmn && target)
      actions.push(
        { id: "copy", label: "Copy", run: copy },
        { id: "duplicate", label: "Duplicate", run: duplicate },
      );
    actions.push({
      id: "properties",
      label: "Properties",
      run: () => {
        inspector.value = true;
        navigation.value = false;
      },
    });
    if (target && isNode(target)) {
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
    const c = view.value?.connections.find((c) => c.elementId === id);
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
    selected.value = "";
    if (dmn && clipboard) actions.push({ id: "paste", label: "Paste", run: paste });
    if (dmn || xml.value?.owner?.localName === "process") {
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
  if (dmn)
    return types.flatMap((t) => {
      const a = shape(source),
        b = { type: t.id };
      const outgoing = relation(a, b),
        incoming = relation(b, a);
      const relationship = outgoing || incoming;
      return relationship
        ? [
            {
              ...t,
              relationship: relationship + (outgoing ? "" : " · incoming"),
              reverse: !outgoing,
            },
          ]
        : [];
    });
  const reverse = shape(source).type === "bpmn:EndEvent";
  const preferred = reverse
    ? ["Task", "ExclusiveGateway", "UserTask"]
    : ["Task", "ExclusiveGateway", "EndEvent"];
  return preferred.map((name) => ({
    ...bpmnTypes.find((t) => t.id === "bpmn:" + name)!,
    relationship: reverse ? "Sequence Flow · incoming" : "Sequence Flow",
    reverse,
  }));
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

function relation(a: Pick<Shape, "type">, b: Pick<Shape, "type">) {
  if (a && b && a !== b) return language.rules!.relationships(a.type, b.type)[0];
}
function allowed(id: string, reverse: boolean, existing: boolean) {
  const source = draft.value!.source;
  if (!source) return "New element";
  const s = shape(source),
    t = existing ? shape(id) : { type: id };
  return reverse ? relation(t, s) : relation(s, t);
}
function connect(a: Shape, b: Shape, routing = automatic()) {
  if (!relation(a, b) || a.element.parentElement !== b.element.parentElement) {
    store.error = dmn
      ? "Choose a different target. Input data cannot receive requirements. Decisions accept information, knowledge and authority."
      : "These elements cannot be connected in this direction.";
    return;
  }
  connectMode.value = false;
  void geometry((d, routes) => {
    const { flow, graphic } = d.connect(d.elements.get(a.id)!, d.elements.get(b.id)!);
    routes[graphic.id] = routing;
    selected.value = flow.id;
  });
}
function create(id: string, name: string, reverse: boolean, existing: boolean) {
  const { source, side, point } = draft.value!;
  if (!allowed(id, reverse, existing)) return;
  modal.value = "";
  const s = shape(source);
  if (existing) {
    const t = shape(id);
    connect(reverse ? t : s, reverse ? s : t);
    return;
  }
  const { width, height } = language.dimensions(id);
  const pos = point
    ? { x: point.x - width / 2, y: point.y - height / 2 }
    : connectedPosition(s, { width, height }, side, xml.value!.shapes);
  hovered.value = "";
  void geometry((d, routes) => {
    const from = d.elements.get(source);
    const added = d.add(
      id,
      name || (dmn ? humanize(id.slice(4)) : ""),
      { ...pos, width, height },
      from?.parentElement ?? d.owner,
    );
    selected.value = added.id;
    if (from) {
      const { graphic } = d.connect(reverse ? added : from, reverse ? from : added);
      routes[graphic.id] = point ? automatic() : directionalRouting(side, reverse);
    }
  }).then(() => {
    if (source) fit();
  });
}
const hitOrder = computed(() => xml.value?.shapes.slice().reverse() ?? []);
let previewId = 0;
function candidate(event: PointerEvent) {
  const { source, side } = drag.value!,
    s = shape(source);
  const p = toWorld({ x: event.clientX, y: event.clientY });
  const target = hitOrder.value.find(
    (t) => p.x >= t.x && p.x <= t.x + t.width && p.y >= t.y && p.y <= t.y + t.height && isNode(t),
  );
  const routing = automatic();
  routing.source = { mode: "side", side };
  if (target) {
    const hit = boundaryHit(target.id, rect(target), event, camera.value.zoom);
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
  previewPath(v, c, token);
}
function previewPath(v: View, c: DiagramConnection, token: number) {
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
function targets() {
  return xml.value!.shapes.filter(isNode).map((s) => ({ id: s.id, rect: rect(s) }));
}
function endpoint(move: EndpointMove, apply: boolean) {
  const c = edge.value;
  if (!c || !view.value) return false;
  const { end, nodeId } = move;
  const source = shape(end === "source" ? nodeId : c.source),
    target = shape(end === "target" ? nodeId : c.target);

  const changed = nodeId !== c[end];
  if (
    changed &&
    (!relation(source, target) || source.element.parentElement !== target.element.parentElement)
  )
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
      void geometry((d, routes) => {
        const flow = d.elements.get(String(c.elementId))!;
        if (dmn) {
          setRequirement(d.elements.get(source.id)!, d.elements.get(target.id)!, flow);
          routes[c.id] = routing;
          return;
        }
        flow.setAttribute(end + "Ref", nodeId);
        const key = end === "source" ? "outgoing" : "incoming";
        for (const e of children(d.elements.get(c[end])!, key))
          if (e.textContent === flow.id) d.elements.get(nodeId)!.append(e);
        routes[c.id] = routing;
      });
    }
  } else {
    const v = plain(view.value);
    const e = v.connections.find((item) => item.id === c.id)!;
    e[end] = nodeId;
    e.routing = routing;
    previewPath(v, e, ++previewId);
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

  const id = edge.value.id;
  void geometry((_, routes) => {
    routes[id] = plain(value);
  });
}
function reroute(single?: DiagramConnection) {
  const list = single ? [single] : (view.value?.connections ?? []);
  void geometry((_, routes) => {
    for (const c of list)
      routes[c.id] = rerouteConnection(c, {
        preservePoints: preservePoints.value,
        orthogonal: true,
      }).routing!;
  });
}
function edit(
  event: { kind: "path"; points: Point[] } | { kind: "point" | "insert"; index: number; point: Point },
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
async function layout(strategy: LayoutStrategy, direction: string, automaticRouting: boolean) {
  if (!xml.value || !view.value) return;

  const before = xml.value;
  if (before?.shapes.some((s) => /Participant|Lane|BoundaryEvent|SubProcess/.test(s.type)))
    throw Error("Auto layout supports flat processes.");
  const result = await work({
    type: "layout",
    view: plain(view.value),
    strategy,
    direction,
    automaticRouting,
    preservePoints: preservePoints.value,
    elements: [],
  });

  if (before !== xml.value) return;
  await geometry((d, routes) => {
    for (const { id, x, y } of result.nodes) attributes(d.nodes.get(id)!.bounds, { x, y });
    for (const c of result.connections) routes[c.id] = c.routing ?? automatic();
  });
  fit();
}
defineExpose({
  exportSvg,
  layout,
  reroute,
  hasConnections: computed(() => !!view.value?.connections.length),
});
const decisions = computed(
  () =>
    store.model.references
      ?.filter((r) => r.format === "dmn")
      .flatMap((r) => {
        return r.content?.parts.filter(p=>p.type==="decision").flatMap(p=>{
        const attr=(k:string)=>p.attributes.find(a=>a.name===k)?.value;
        const id=attr("id");
        return id?[{document:r.id,decision:id,label:r.name+" · "+(attr("name")||id)}]:[]
        })??[];
      }) ?? [],
);
const linkedDecision = computed(() =>
  props.document.decisionLinks?.find((l) => l.task === selection.value?.id),
);
function linkDecision(index: number) {
  const task = selection.value?.id;
  if (!task) return;
  const decisionLinks = (props.document.decisionLinks ?? []).filter((l) => l.task !== task);
  const target = decisions.value[index];
  if (target)
    decisionLinks.push({
      task,
      document: target.document,
      decision: target.decision,
    });
  const id = props.document.id;
  void store.apply((model) => [
    {
      type: "putReference",
      reference: {
        ...model.references!.find((r) => r.id === id)!,
        decisionLinks,
      },
    },
  ]);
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
      if (!r) throw Error("The diagram is no longer available.");
      return [{ type: "putReference", reference: { ...r, name } }];
    })
    .catch(() => {
      (event.target as HTMLInputElement).value = props.document.name;
    });
}

function keyboard(e: KeyboardEvent) {
  if (
    logic.value ||
    menu.value ||
    modal.value ||
    (e.target as HTMLElement)?.closest?.("input,textarea,select,[contenteditable]")
  )
    return;
  if (e.key === "Escape") {
    placing.value = "";
    popup.value = false;
    connectMode.value = false;
    drop();
    if (dmn) {
      selected.value = hovered.value = "";
      canvas.value?.cancel();
    }
  }
  if (dmn && xml.value) {
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && ["a", "c", "d", "v"].includes(key)) {
      e.preventDefault();
      if (key === "a") ids.value = [...xml.value.nodes.keys(), ...xml.value.edges.map((c) => c.id)];
      if (key === "c") copy();
      if (key === "v") paste();
      if (key === "d") duplicate();
      return;
    }
    if (e.key === "F2" && selected.value && shape(selected.value)) {
      e.preventDefault();
      editName(selected.value);
      return;
    }
    if (e.key.startsWith("Arrow") && selectedNodes.value.length) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      move(selectedNodes.value[0], {
        x: key === "arrowleft" ? -step : key === "arrowright" ? step : 0,
        y: key === "arrowup" ? -step : key === "arrowdown" ? step : 0,
      });
    }
  }
  if (e.key === "Delete" || e.key === "Backspace") remove();
}
function pin(e: MouseEvent) {
  if (!edge.value || !view.value || !(e.target as Element).closest(".djs-connection")) return;
  const hit = nearestRoutePoint(
    diagramPath(view.value, edge.value),
    toWorld({ x: e.clientX, y: e.clientY }),
  );
  edit({ kind: "insert", ...hit });
}
function editName(id: string) {
  selected.value = id;
  inspector.value = true;
  nextTick(() => document.querySelector<HTMLInputElement>(".inspector input")?.select());
}
onMounted(() => window.addEventListener("keydown", keyboard));
onBeforeUnmount(() => window.removeEventListener("keydown", keyboard));
</script>
<template>
  <Teleport defer v-if="xml && !logic" to="#bpmn-tools">
    <div class="process-tools">
      <h3>Add elements</h3>
      <button
        v-for="tool in types"
        :key="tool.id"
        draggable="true"
        :aria-pressed="placing === tool.id"
        @dragstart="activate(tool.id)"
        @click="activate(tool.id)"
      >
        <span aria-hidden="true">{{ tool.icon }}</span>{{ tool.name }}
      </button>
    </div>
  </Teleport>
  <section
    class="canvas-pane process-pane"
    :class="{ 'decision-host': dmn, 'logic-open': logic }"
    :aria-label="dmn ? 'DMN editor' : 'BPMN editor'"
  >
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
        <span>{{ document.name }}</span><span class="view-label">{{ dmn ? "DMN" : "BPMN 2.0" }}</span>
      </div>
      <select
        v-if="dmn"
        aria-label="Decision view"
        :value="store.bpmnPage"
        @change="open(($event.target as HTMLSelectElement).value)"
      >
        <option value="">Decision requirements</option>
        <option v-for="e in decisionsList" :key="e.id" :value="e.id">
          {{ e.getAttribute("name") || e.id }}
        </option>
      </select>
      <select
        v-else-if="diagrams.length > 1"
        :value="diagram"
        aria-label="BPMN diagram"
        @change="switchDiagram"
      >
        <option v-for="id in diagrams" :key="id">{{ id }}</option>
      </select>
      <div v-if="xml && !logic" class="process-zoom">
        <button class="icon-button" title="Zoom out" aria-label="Zoom out" @click="zoom(0.8)">
          <Minus :size="16" />
        </button>
        <button class="icon-button" title="Fit diagram" aria-label="Fit diagram" @click="fit">
          <Scan :size="16" />
        </button>
        <button class="icon-button" title="Zoom in" aria-label="Zoom in" @click="zoom(1.25)">
          <Plus :size="16" />
        </button>
      </div>
      <button
        class="mobile-only icon-button"
        v-if="!logic"
        aria-label="Open properties"
        @click="
          inspector = true;
          navigation = false;
        "
      >
        <SlidersHorizontal :size="17" />Properties
      </button>
    </div>
    <div v-if="dmn && backlinks?.length" class="backlinks">
      <button
        v-for="link in backlinks"
        :key="link.process + link.task"
        @click="store.openBpmn(link.process, 'task:' + link.task)"
      >
        Back to {{ link.name }}
      </button>
    </div>
    <DmnLogic v-if="logic" :key="store.bpmnPage" :editor="editor" @back="open('')" />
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
      v-show="!logic"
      @contextmenu.prevent="context"
      @dblclick="pin"
      @dragover.prevent
      @drop.prevent="place(toWorld({ x: $event.clientX, y: $event.clientY }))"
      class="bpmn-surface"
      @pointermove="hover"
      @pointerleave="hovered = ''"
    >
      <div ref="host" class="process-canvas">
        <DocumentCanvas
          v-if="xml"
          ref="canvas"
          :diagram="xml"
          :selected="ids"
          :view="dmn ? view : undefined"
          :grid="snapToGrid ? 10 : 0"
          :connecting="connectMode"
          @box="ids = $event"
          @select="select"
          @move="move"
          @edit="dmn && shape($event).type === 'dmn:Decision' ? open($event) : editName($event)"
          @place="place"
          @camera="camera = { ...$event, toWorld }"
        />
      </div>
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
          <marker id="process-tip" orient="auto" markerWidth="7" markerHeight="7" refX="7" refY="3.5">
            <path d="M0 0 L7 3.5 L0 7Z" fill="var(--accent)" />
          </marker>
        </defs>
        <polyline
          :points="
            preview
              .map((p) => [camera.x + p.x * camera.zoom, camera.y + p.y * camera.zoom].join(','))
              .join(' ')
          "
          fill="none"
          stroke="var(--accent)"
          stroke-width="2"
          marker-end="url(#process-tip)"
        />
      </svg>
      <EndpointControls
        v-if="edge && view && isNode(shape(edge.source)) && isNode(shape(edge.target))"
        :key="'ep' + edge.id"
        :camera="camera"
        :points="diagramPath(view, edge)"
        :targets="targets"
        :preview-move="previewMove"
        @move="endpoint($event, true)"
      />
      <RouteControls
        v-if="edge && view"
        :key="edge.id"
        :camera="camera"
        :points="edgePoints"
        :endpoints="[edgePoints[0], edgePoints.at(-1)!]"
        :pins="absolutePins(view, routeIntent(edge))"
        :orthogonal="routeIntent(edge).mode !== 'manual' && routeIntent(edge).style === 'orthogonal'"
        @preview="preview = $event"
        @edit="edit"
      />
      <div v-if="connectMode" class="connection-guide">
        <strong role="status">{{
          start ? "2. Select the target element" : "1. Select the source element"
        }}</strong><button @click="connectMode = false">Cancel</button>
      </div>
    </div>
    <Teleport defer v-if="modal === 'bpmn-connected' && draft && view" to="#bpmn-connected"
      ><DocumentConnected
        :types="types"
        :compatible-only="dmn"
        :source="draft.source && title(shape(draft.source))"
        :reverse="!!draft.source && shape(draft.source).type === 'bpmn:EndEvent'"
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
    v-if="!logic"
    class="inspector"
    :class="{ open: inspector }"
    :aria-label="dmn ? 'DMN properties' : 'BPMN properties'"
  >
    <div class="pane-heading">
      <h2>Properties</h2>
      <button class="mobile-only icon-button" aria-label="Close properties" @click="inspector = false">
        <X :size="17" />
      </button>
    </div>
    <template v-if="ids.length > 1">
      <strong>{{ ids.length }} selected</strong>
      <button v-if="selectedNodes.length" @click="duplicate">Duplicate</button>
      <button @click="remove">Delete selection</button>
    </template>
    <template v-else-if="selection">
      <div class="selection-kind">
        {{ selection.type }}
      </div>

      <label v-if="!dmn || !edge"
        >Name<input
          :value="selection.name"
          @change="update('name', $event)"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
      /></label>
      <label
        >{{ dmn ? "Description" : "Documentation"
        }}<textarea
          :value="selection.documentation"
          rows="5"
          @change="update(dmn ? 'description' : 'documentation', $event)"
        />
      </label>
      <template v-if="dmn">
        <button v-if="shape(selected)?.type === 'dmn:Decision'" @click="open(selected)">
          Edit logic
        </button>
        <h3 v-if="shape(selected)">Position and size</h3>
        <div v-if="shape(selected)" class="geometry">
          <label v-for="field in ['x', 'y', 'width', 'height'] as const" :key="field"
            >{{ field[0].toUpperCase() + field.slice(1) }}
            <input type="number" :value="shape(selected)[field]" @change="bounds(field, $event)" />
          </label>
        </div>
        <template v-if="edge">
          <h3>Endpoints</h3>
          <label>Source<input readonly :value="title(shape(edge.source))" /></label>
          <label>Target<input readonly :value="title(shape(edge.target))" /></label>
        </template>
      </template>
      <RoutingInspector
        v-if="edge && view"
        bpmn
        :view="view"
        :connection="edge"
        v-model:preserve-points="preservePoints"
        @change="changeRoute"
        @reroute="reroute(edge)"
      />
      <button v-if="!dmn && isNode(shape(selection.id))" @click="popup = !popup">Change type</button>
      <div v-if="popup" class="djs-popup">
        <button v-for="t in bpmnTypes" :key="t.id" @click="replaceType(t.id)">
          {{ t.name }}
        </button>
      </div>
      <template v-if="selection.type === 'Business Rule Task'">
        <label
          >DMN decision<select
            :value="
              decisions.findIndex(
                (d) =>
                  d.document === linkedDecision?.document && d.decision === linkedDecision.decision,
              )
            "
            @change="linkDecision(Number(($event.target as HTMLSelectElement).value))"
          >
            <option value="-1">None</option>
            <option v-for="(d, i) in decisions" :key="i" :value="i">
              {{ d.label }}
            </option>
          </select></label
        >
        <button
          v-if="linkedDecision"
          @click="store.openBpmn(linkedDecision.document, linkedDecision.decision)"
        >
          Open decision
        </button>
      </template>
      <h3>Element</h3>
      <label>Element ID<input readonly :value="selection.id" /></label>
      <button @click="remove"><Trash2 :size="15" />Delete selection</button>
    </template>
    <template v-else>
      <div class="selection-kind">
        {{ dmn ? "Decision requirements" : "BPMN process" }}
      </div>
      <label
        >View name<input
          :value="document.name"
          maxlength="1000"
          @change="rename"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
      /></label>
      <button @click="emit('links')">
        <Link :size="15" />ArchiMate links ({{ document.viewIds.length + document.elementIds.length }})
      </button>
      <div class="inspector-empty">
        <h3>{{ dmn ? "Build a decision diagram" : "Build a process" }}</h3>
        <p v-if="dmn">
          Select a shape to edit its properties. Double-click a decision to edit logic. Click an arrow
          to add a related element or drag it to connect.
        </p>
        <p v-else>
          Select a step and click an arrow to add the next step. Drag the arrow to connect to an
          existing step. Double-click a shape to edit its label.
        </p>
        <p>Drag elements from the sidebar, or choose one and click the canvas to place it.</p>
      </div>
    </template>
    <label v-if="dmn" class="grid-toggle"
      ><input type="checkbox" v-model="snapToGrid" />Snap to grid</label
    >
  </aside>
</template>
<style scoped>
.logic-open {
  grid-column: 2/-1;
}
.inspector .grid-toggle {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
}
.geometry {
  margin-top: 12px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.backlinks {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
}
@media (max-width: 900px) {
  .logic-open {
    grid-column: 1/-1;
  }
}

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
.process-canvas {
  isolation: isolate;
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
.djs-popup {
  display: grid;
  max-height: 40vh;
  overflow: auto;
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
.process-zoom {
  gap: 4px;
}
.process-pane select {
  max-width: 28%;
}
</style>
