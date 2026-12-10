import { AvoidLib, type ShapeRef, type ConnRef } from "libavoid-js";
import type { View, Model, Point, DiagramConnection } from "./schemas.js";
import { absolutePosition, isNestedConnection } from "./nesting.js";
import {
  routeIntent,
  attachmentPoint,
  absolutePins,
  inside,
  crosses,
  type Box,
  vectors,
  pathLabel,
} from "./routing-geometry.js";
let ready: Promise<void> | undefined;
export const initializeRouter = (wasm?: string) =>
  (ready ??= AvoidLib.load(wasm));
const clearance = 10;
function routePlainView(
  input: View,
  forceIds?: string[],
  solidContainers = new Set<string>(),
): View {
  const view = structuredClone(input),
    A = AvoidLib.getInstance();
  const router = new A.Router(
    A.RouterFlag.OrthogonalRouting | A.RouterFlag.PolyLineRouting,
  );
  router.setRoutingParameter(A.RoutingParameter.shapeBufferDistance, clearance);
  router.setRoutingParameter(A.RoutingParameter.segmentPenalty, 20);
  router.setRoutingParameter(A.RoutingParameter.crossingPenalty, 100);
  router.setRoutingParameter(A.RoutingParameter.idealNudgingDistance, 8);
  const boxes: Box[] = view.nodes.map((n) => ({
    ...absolutePosition(view, n.id),
    id: n.id,
    width: n.width,
    height:
      !solidContainers.has(n.id) && view.nodes.some((c) => c.parentId === n.id)
        ? Math.min(40, n.height)
        : n.height,
  }));
  const shapes = new Map<string, ShapeRef>();
  const cells = new Map<string, Box[]>();
  const broad: Box[] = [];
  for (const b of boxes) {
    if ((b.width / 200 + 2) * (b.height / 200 + 2) > 10000) {
      broad.push(b);
      continue;
    }
    for (
      let x = Math.floor((b.x - clearance) / 200);
      x <= Math.floor((b.x + b.width + clearance) / 200);
      x++
    )
      for (
        let y = Math.floor((b.y - clearance) / 200);
        y <= Math.floor((b.y + b.height + clearance) / 200);
        y++
      ) {
        const key = `${x},${y}`;
        const list = cells.get(key) ?? [];
        list.push(b);
        cells.set(key, list);
      }
  }
  const candidates = (a: Point, b: Point) => {
    const found = new Set<Box>(broad);
    if (
      (Math.abs(a.x - b.x) / 200 + 2) * (Math.abs(a.y - b.y) / 200 + 2) >
      10000
    )
      return boxes;
    for (
      let x = Math.floor(Math.min(a.x, b.x) / 200);
      x <= Math.floor(Math.max(a.x, b.x) / 200);
      x++
    )
      for (
        let y = Math.floor(Math.min(a.y, b.y) / 200);
        y <= Math.floor(Math.max(a.y, b.y) / 200);
        y++
      )
        for (const box of cells.get(`${x},${y}`) ?? []) found.add(box);
    return [...found];
  };
  const clear = (points: Point[], c: DiagramConnection) =>
    !points
      .slice(1)
      .some((p, i) =>
        candidates(points[i], p).some((b) =>
          crosses(
            points[i],
            p,
            b,
            b.id === c.source || b.id === c.target ? 0 : clearance - 0.1,
          ),
        ),
      );
  const pairs = new Map<string, string[]>();
  for (const c of view.connections) {
    const key = [c.source, c.target].sort().join(":");
    pairs.set(key, [...(pairs.get(key) ?? []), c.id]);
  }
  let sceneCreated = false;
  const jobs: {
    c: DiagramConnection;
    conn: ConnRef;
    signature: string;
    pins: Point[];
  }[] = [];
  try {
    let pinId = 1;
    const pinIds = new Map<string, number>();
    for (const c of view.connections) {
      if (
        isNestedConnection(view, c) ||
        !view.nodes.some((n) => n.id === c.source) ||
        !view.nodes.some((n) => n.id === c.target)
      )
        continue;
      const r = structuredClone(routeIntent(c));
      c.routing = r;
      const source = attachmentPoint(view, c, "source"),
        target = attachmentPoint(view, c, "target"),
        pins = absolutePins(view, r);
      const obstacles = boxes.filter(
        (b) => b.id !== c.source && b.id !== c.target,
      );
      const signature = JSON.stringify([source, target, r.mode, r.style, pins]);
      const conflict = pins.some((p) =>
        boxes.some((b) => inside(p, b, clearance)),
      );
      const setConflict = (message: string) => {
        r.status = "conflict";
        r.message = message;
        r.resolved = r.resolved ?? [source, ...pins, target];
      };
      if (conflict) {
        setConflict(
          "A routing point is inside a shape or its clearance. Move the point or change the route.",
        );
        continue;
      }
      if (r.mode === "manual") {
        r.resolved = [source, ...pins, target];
        r.signature = signature;
        r.status = r.resolved
          .slice(1)
          .some((p, i) => obstacles.some((b) => crosses(r.resolved![i], p, b)))
          ? "conflict"
          : "ok";
        r.message =
          r.status === "conflict"
            ? "The manual route crosses a shape. Move its routing points or use Guided mode."
            : undefined;
        c.bendpoints = pins;
        continue;
      }
      if (
        r.signature === signature &&
        r.status === "ok" &&
        r.resolved?.length &&
        !forceIds?.includes(c.id) &&
        clear(r.resolved, c)
      )
        continue;
      // Fast visibility check for a clear dogleg. Never accept it without obstacle validation.
      if (r.mode === "automatic" && !pins.length && c.source !== c.target) {
        const peers = pairs.get([c.source, c.target].sort().join(":"))!,
          lane =
            peers.length > 1
              ? (peers.indexOf(c.id) - (peers.length - 1) / 2) * 12
              : 0;
        const av = vectors[source.side],
          bv = vectors[target.side],
          a = { x: source.x + av.x * 20, y: source.y + av.y * 20 },
          b = { x: target.x + bv.x * 20, y: target.y + bv.y * 20 };
        let middle: Point[];
        if (av.x && bv.x) {
          const y = (a.y + b.y) / 2 + lane;
          middle = [
            { x: a.x, y },
            { x: b.x, y },
          ];
        } else if (av.y && bv.y) {
          const x = (a.x + b.x) / 2 + lane;
          middle = [
            { x, y: a.y },
            { x, y: b.y },
          ];
        } else middle = av.x ? [{ x: b.x, y: a.y }] : [{ x: a.x, y: b.y }];
        let path: Point[] = [
          { x: source.x, y: source.y },
          a,
          ...middle,
          b,
          { x: target.x, y: target.y },
        ];
        path = path.filter(
          (p, i) => !i || p.x !== path[i - 1].x || p.y !== path[i - 1].y,
        );
        if (clear(path, c)) {
          // Remove collinear bends without changing the route.
          path = path.filter(
            (p, i) =>
              !i ||
              i === path.length - 1 ||
              !(
                (path[i - 1].x === p.x && p.x === path[i + 1].x) ||
                (path[i - 1].y === p.y && p.y === path[i + 1].y)
              ),
          );
          r.resolved = path;
          r.signature = signature;
          r.status = "ok";
          r.message = undefined;
          c.bendpoints = path.slice(1, -1);
          continue;
        }
      }
      if (!sceneCreated) {
        for (const box of boxes) shapes.set(box.id, router.addShape(box));
        sceneCreated = true;
      }
      const end = (key: "source" | "target", point: typeof source) => {
        const n = view.nodes.find((n) => n.id === c[key])!,
          box = boxes.find((b) => b.id === n.id)!;
        const dir =
          point.side === "left"
            ? A.ConnDirFlag.ConnDirLeft
            : point.side === "right"
              ? A.ConnDirFlag.ConnDirRight
              : point.side === "top"
                ? A.ConnDirFlag.ConnDirUp
                : A.ConnDirFlag.ConnDirDown;
        if (box.height !== n.height) return { ...point, directions: dir };
        const shape = shapes.get(n.id)!,
          pinKey = JSON.stringify([n.id, point.x, point.y, dir]);
        let id = pinIds.get(pinKey);
        if (id === undefined) {
          id = pinId++;
          pinIds.set(pinKey, id);
          shape
            .addPin({
              classId: id,
              x: (point.x - box.x) / n.width,
              y: (point.y - box.y) / n.height,
              directions: dir,
            })
            .setExclusive(false);
        }
        return { shape, pin: id };
      };
      const conn = router.addConnector(
        end("source", source),
        end("target", target),
      );
      conn.setRoutingType(
        r.style === "polyline"
          ? A.ConnType.ConnType_PolyLine
          : A.ConnType.ConnType_Orthogonal,
      );
      conn.setRoutingCheckpoints(pins);
      jobs.push({ c, conn, signature, pins });
    }
    if (jobs.length) router.processTransaction();
    for (const { c, conn, signature, pins } of jobs) {
      const r = c.routing!,
        points = conn.displayRoute().map((p) => ({
          x: Math.round(p.x * 1000) / 1000,
          y: Math.round(p.y * 1000) / 1000,
        }));
      const obstacles = boxes.filter(
        (b) => b.id !== c.source && b.id !== c.target,
      );
      const onPath = (p: Point) =>
        points.slice(1).some((b, i) => {
          const a = points[i];
          return (
            Math.abs(
              Math.hypot(p.x - a.x, p.y - a.y) +
                Math.hypot(b.x - p.x, b.y - p.y) -
                Math.hypot(b.x - a.x, b.y - a.y),
            ) < 0.1
          );
        });
      const a = attachmentPoint(view, c, "source"),
        b = attachmentPoint(view, c, "target");
      const valid =
        points.length >= 2 &&
        Math.hypot(points[0].x - a.x, points[0].y - a.y) < 0.1 &&
        Math.hypot(points.at(-1)!.x - b.x, points.at(-1)!.y - b.y) < 0.1 &&
        pins.every(onPath) &&
        clear(points, c);
      r.status = valid ? "ok" : "conflict";
      r.message = valid
        ? undefined
        : "No route satisfies these points and obstacle clearance. Adjust the points or attachment.";
      if (valid) {
        r.resolved = points;
        r.signature = signature;
        c.bendpoints = points.slice(1, -1);
      } else
        r.resolved ??= [
          attachmentPoint(view, c, "source"),
          ...pins,
          attachmentPoint(view, c, "target"),
        ];
    }
    return view;
  } finally {
    router.delete();
  }
}
export function routeModel(model: Model): Model {
  return { ...model, views: model.views.map((v) => routeView(v)) };
}

/** Route endpoint dependencies in order. Synthetic point boxes exist only during routing. */
export function routeView(input: View, forceIds?: string[]): View {
  const nodeIds = new Set(input.nodes.map((n) => n.id));
  const independent = input.connections.filter(
    (c) =>
      nodeIds.has(c.source) &&
      nodeIds.has(c.target) &&
      c.routing?.containerPolicy !== "avoid",
  );
  const result = routePlainView(
    { ...input, connections: independent },
    forceIds,
  );
  const pending = input.connections
    .filter((c) => !independent.includes(c))
    .map((c) => structuredClone(c));
  while (pending.length) {
    const i = pending.findIndex((c) =>
      [c.source, c.target].every(
        (id) => nodeIds.has(id) || result.connections.some((e) => e.id === id),
      ),
    );
    if (i < 0) throw Error("Connection endpoints are missing or cyclic.");
    const c = pending.splice(i, 1)[0];
    const anchors = [c.source, c.target]
      .filter((id) => !nodeIds.has(id))
      .map((id) => {
        const edge = result.connections.find((e) => e.id === id)!;
        const p = pathLabel(edge.routing?.resolved ?? []);
        return {
          id,
          kind: "note" as const,
          x: p.x - 0.5,
          y: p.y - 0.5,
          width: 1,
          height: 1,
          style: {},
        };
      });
    const solid = new Set<string>();
    if (c.routing?.containerPolicy === "avoid") {
      const permitted = new Set([c.source, c.target]);
      for (const id of [c.source, c.target]) {
        let n = result.nodes.find((n) => n.id === id);
        while (n?.parentId) {
          permitted.add(n.parentId);
          n = result.nodes.find((p) => p.id === n!.parentId);
        }
      }
      for (const n of result.nodes)
        if (
          !permitted.has(n.id) &&
          result.nodes.some((child) => child.parentId === n.id)
        )
          solid.add(n.id);
    }
    const routed = routePlainView(
      { ...result, nodes: [...result.nodes, ...anchors], connections: [c] },
      forceIds,
      solid,
    );
    result.connections.push(routed.connections[0]);
  }
  result.connections.sort(
    (a, b) =>
      input.connections.findIndex((c) => c.id === a.id) -
      input.connections.findIndex((c) => c.id === b.id),
  );
  return result;
}
