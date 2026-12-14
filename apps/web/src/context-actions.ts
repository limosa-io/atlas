export interface MenuAction {
  id: string;
  label: string;
  run: () => unknown;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  shortcut?: string;
}
export type ContextTarget = {
  kind: "node" | "edge" | "pane" | "element" | "view" | "bpmn";
  id?: string;
};

export function selectionTarget(
  nodes: string[],
  edges: string[],
): ContextTarget {
  if (nodes.length) return { kind: "node", id: nodes[0] };
  if (edges.length) return { kind: "edge", id: edges[0] };
  return { kind: "pane" };
}
