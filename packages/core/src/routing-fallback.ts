import { AvoidLib } from "libavoid-js";
import type { Point } from "./schemas.js";
import { crosses, inside, type Box, type sides } from "./routing-geometry.js";

type Endpoint = Point & { side: (typeof sides)[number] };
const same = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 0.1;
const clean = (path: Point[]) =>
  path.filter((p, i) => !i || !same(p, path[i - 1]));

/** Bounded retries for geometry only; never discard the user's saved intent. */
export function relaxedRoute(
  source: Endpoint,
  target: Endpoint,
  pins: Point[],
  boxes: Box[],
  sourceId: string,
  targetId: string,
): { points: Point[]; message: string } {
  const A = AvoidLib.getInstance();
  // First allow narrow gaps and points inside clearance margins. Then bypass
  // blocked checkpoints; finally ignore shapes covering another endpoint.
  const usablePins = pins.filter((p) => !boxes.some((b) => inside(p, b, 0)));
  for (const stage of [0, 1, 2]) {
    const activeBoxes =
      stage < 2
        ? boxes
        : boxes.filter(
            (b) =>
              b.id === sourceId ||
              b.id === targetId ||
              (!inside(source, b, 0) && !inside(target, b, 0)),
          );
    const checkpoints = stage === 0 ? pins : stage === 1 ? usablePins : [];
    if (checkpoints.some((p) => activeBoxes.some((b) => inside(p, b, 0))))
      continue;
    const router = new A.Router(A.RouterFlag.OrthogonalRouting);
    try {
      router.setRoutingParameter(A.RoutingParameter.shapeBufferDistance, 0);
      router.setRoutingParameter(A.RoutingParameter.segmentPenalty, 20);
      router.setRoutingOption(
        A.RoutingOption.nudgeOrthogonalSegmentsConnectedToShapes,
        false,
      );
      const shapes = new Map(
        activeBoxes.map((b) => [b.id, router.addShape(b)]),
      );
      const end = (p: Endpoint, id: string, pin: number) => {
        const box = activeBoxes.find((b) => b.id === id);
        const shape = shapes.get(id);
        const directions =
          stage === 2
            ? A.ConnDirFlag.ConnDirAll
            : p.side === "left"
              ? A.ConnDirFlag.ConnDirLeft
              : p.side === "right"
                ? A.ConnDirFlag.ConnDirRight
                : p.side === "top"
                  ? A.ConnDirFlag.ConnDirUp
                  : A.ConnDirFlag.ConnDirDown;
        // Permeable container bodies and synthetic anchors can put a boundary
        // attachment outside the protected routing box.
        if (
          !box ||
          !shape ||
          p.x < box.x ||
          p.x > box.x + box.width ||
          p.y < box.y ||
          p.y > box.y + box.height
        )
          return { ...p, directions };
        shape
          .addPin({
            classId: pin,
            x: (p.x - box.x) / box.width,
            y: (p.y - box.y) / box.height,
            directions,
          })
          .setExclusive(false);
        return { shape, pin };
      };
      const conn = router.addConnector(
        end(source, sourceId, 1),
        end(target, targetId, 2),
      );
      conn.setRoutingType(A.ConnType.ConnType_Orthogonal);
      conn.setRoutingCheckpoints(checkpoints);
      router.processTransaction();
      const points = clean(
        conn.displayRoute().map((p) => ({
          x: Math.round(p.x * 1000) / 1000,
          y: Math.round(p.y * 1000) / 1000,
        })),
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
      if (
        conn.hasValidRoute() &&
        points.length >= 2 &&
        same(points[0], source) &&
        same(points.at(-1)!, target) &&
        checkpoints.every(onPath) &&
        points
          .slice(1)
          .every(
            (p, i) =>
              (p.x === points[i].x || p.y === points[i].y) &&
              !activeBoxes.some((b) => crosses(points[i], p, b, 0)),
          )
      ) {
        return {
          points,
          message:
            stage === 0
              ? "Best-effort route: reduced shape and marker clearance."
              : stage === 1
                ? "Best-effort route: reduced clearance and bypassed blocked routing points."
                : "Best-effort route: reduced clearance, bypassed routing points and relaxed endpoint directions or overlapping obstacles.",
        };
      }
    } finally {
      router.delete();
    }
  }
  // Even overlapping boxes must have a fresh, attached path. Rank a bounded
  // set of orthogonal detours by shape crossings, then length and bend count.
  const left = Math.min(source.x, target.x, ...boxes.map((b) => b.x)) - 20;
  const right =
    Math.max(source.x, target.x, ...boxes.map((b) => b.x + b.width)) + 20;
  const top = Math.min(source.y, target.y, ...boxes.map((b) => b.y)) - 20;
  const bottom =
    Math.max(source.y, target.y, ...boxes.map((b) => b.y + b.height)) + 20;
  const options = [
    [source, { x: target.x, y: source.y }, target],
    [source, { x: source.x, y: target.y }, target],
    ...[left, right].map((x) => [
      source,
      { x, y: source.y },
      { x, y: target.y },
      target,
    ]),
    ...[top, bottom].map((y) => [
      source,
      { x: source.x, y },
      { x: target.x, y },
      target,
    ]),
  ]
    .map(clean)
    .filter((p) => p.length >= 2);
  const score = (path: Point[]) => ({
    crossings: boxes.filter((b) =>
      path.slice(1).some((p, i) => crosses(path[i], p, b, 0)),
    ).length,
    length: path
      .slice(1)
      .reduce(
        (sum, p, i) => sum + Math.hypot(p.x - path[i].x, p.y - path[i].y),
        0,
      ),
  });
  const ranked = options
    .map((points) => ({ points, ...score(points) }))
    .sort(
      (a, b) =>
        a.crossings - b.crossings ||
        a.length - b.length ||
        a.points.length - b.points.length,
    );
  return {
    points: ranked[0].points.map(({ x, y }) => ({ x, y })),
    message:
      "Best-effort route: unavoidable shape crossings; routing points, clearance and endpoint directions may be bypassed.",
  };
}
