import { z } from "zod";

// Children are ordered. IDs are local to the containing document.
const name = z
  .string()
  .min(1)
  .max(1000)
  .regex(/^[^\s<>"'=/]+$/u);
const part = z.object({
  id: z.string().min(1),
  type: name,
  namespace: z.string(),
  prefix: z.string().optional(),
  attributes: z.array(
    z.object({ name, namespace: z.string(), value: z.string() }),
  ),
  children: z.array(
    z.union([
      z.string(),
      z.object({ part: z.string() }),
      z.object({ comment: z.string() }),
      z.object({ instruction: name, value: z.string() }),
    ]),
  ),
});
export const contentSchema = z
  .object({
    language: z.enum(["bpmn", "dmn"]),
    root: z.string(),
    parts: z.array(part).min(1).max(500000),
  })
  .superRefine((tree, ctx) => {
    const byId = new Map(tree.parts.map((p) => [p.id, p]));
    const seen = new Set<string>(),
      external = new Set<string>();
    function visit(id: string, depth: number): boolean {
      const p = byId.get(id);
      if (!p || seen.has(id) || depth > 256) return false;
      seen.add(id);
      const key = p.attributes.find((a) => a.name === "id")?.value;
      if (key) {
        if (external.has(key)) return false;
        external.add(key);
      }
      return p.children.every(
        (c) =>
          typeof c === "string" || !("part" in c) || visit(c.part, depth + 1),
      );
    }
    const root = byId.get(tree.root);
    if (
      root?.type !== "definitions" ||
      !root.namespace.includes("/" + tree.language.toUpperCase() + "/") ||
      !visit(tree.root, 1) ||
      seen.size !== tree.parts.length
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Invalid document language, duplicate ID or invalid containment.",
      });
  });
export type StructuredContent = z.infer<typeof contentSchema>;
export type Part = StructuredContent["parts"][number];
export function decisionTables(content: StructuredContent) {
  const parts = new Map(content.parts.map((p) => [p.id, p]));
  const children = (p: Part, type: string) =>
    p.children.flatMap((c) => {
      const item =
        typeof c !== "string" && "part" in c ? parts.get(c.part) : undefined;
      return item?.type === type && item.namespace === p.namespace
        ? [item]
        : [];
    });
  const field = (p: Part, name: string) =>
    p.attributes.find((a) => a.name === name)?.value;
  const expression = (p: Part) => ({
    language:
      field(p, "expressionLanguage") ??
      field(parts.get(content.root)!, "expressionLanguage") ??
      "FEEL",
    text: children(p, "text")
      .flatMap((t) => t.children.filter((c) => typeof c === "string"))
      .join(""),
  });
  return content.parts
    .filter((p) => p.type === "decisionTable")
    .map((t) => ({
      id: t.id,
      hitPolicy: field(t, "hitPolicy") ?? "UNIQUE",
      inputs: children(t, "input").flatMap((i) =>
        children(i, "inputExpression").map(expression),
      ),
      outputs: children(t, "output").map(
        (o) => field(o, "name") ?? field(o, "label"),
      ),
      rules: children(t, "rule").map((r) => ({
        id: r.id,
        inputs: children(r, "inputEntry").map(expression),
        outputs: children(r, "outputEntry").map(expression),
      })),
    }));
}
