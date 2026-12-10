import type { Command } from "../../../packages/core/src/commands";
import type { Point } from "../../../packages/core/src/model";
export interface MenuAction {
  id: string;
  label: string;
  run: () => unknown;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  shortcut?: string;
}
/** Translate a copied fragment as a unit. Nested and frame-relative coordinates stay local. */
export function placeCopiedCommands(
  commands: Command[],
  point: Point,
): Command[] {
  const roots = commands.filter(
    (c) => c.type === "putOccurrence" && !c.node.parentId,
  );
  if (!roots.length) return commands;
  const dx =
    point.x -
    Math.min(
      ...roots.map((c) => (c.type === "putOccurrence" ? c.node.x : Infinity)),
    );
  const dy =
    point.y -
    Math.min(
      ...roots.map((c) => (c.type === "putOccurrence" ? c.node.y : Infinity)),
    );
  const move = <T extends Point>(p: T): T => ({
    ...p,
    x: p.x + dx,
    y: p.y + dy,
  });
  return commands.map((c) => {
    if (c.type === "putOccurrence" && !c.node.parentId)
      return { ...c, node: move(c.node) };
    if (c.type === "putConnection")
      return {
        ...c,
        connection: {
          ...c.connection,
          bendpoints: c.connection.bendpoints.map(move),
          routing: c.connection.routing
            ? {
                ...c.connection.routing,
                signature: undefined,
                resolved: c.connection.routing.resolved?.map(move),
                points: c.connection.routing.points.map((p) =>
                  p.frameId ? p : move(p),
                ),
              }
            : undefined,
        },
      };
    return c;
  });
}

export type ContextTarget = {
  kind: "node" | "edge" | "pane" | "element" | "view";
  id?: string;
};
