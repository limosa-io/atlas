import { escapeXml as esc, figureStyle } from "./notation.js";
import { humanize } from "../../core/src/model.js";

export function umlFigure(
  data: {
    concept: string;
    label?: string;
    properties?: Record<string, string>;
  },
  w: number,
  h: number,
) {
  const kind = data.concept.slice(4),
    p = data.properties ?? {},
    s = figureStyle(data);
  const x = w / 2,
    y = h / 2,
    name = data.label ?? "",
    ink = s.stroke;
  const line = (d: string) => `<path d="${d}" fill="none" stroke="${ink}"/>`;
  const text = (value: string, cy: number, cx = x, bold = false) =>
    `<text fill="${s.text}" stroke="none" font-family="system-ui,sans-serif" font-size="${s.size}" font-weight="${bold ? 600 : 400}" x="${cx}" y="${cy}" text-anchor="${cx === x ? "middle" : "start"}">${esc(value.slice(0, Math.max(3, Math.floor(((w - 12) / s.size) * 1.65))))}</text>`;
  const rect = (height = h, r = 0) =>
    `<rect width="${w}" height="${height}" rx="${r}"/>`;
  let body = "";
  switch (kind) {
    case "Actor":
      body =
        `<circle cx="${x}" cy="14" r="12"/>` +
        line(
          `M${x} 26V${h - 48}M${x - 26} 40h52M${x - 22} ${h - 23}L${x} ${h - 48}l22 25`,
        ) +
        text(name, h - 5);
      break;
    case "UseCase":
      body =
        `<ellipse cx="${x}" cy="${y}" rx="${x}" ry="${y}"/>` +
        text(name, y + 5);
      break;
    case "Lifeline":
      body =
        rect(46) +
        text(name, 28, x, true) +
        `<path d="M${x} 46V${h}" stroke-dasharray="6 4"/>`;
      break;
    case "Port":
    case "ExecutionSpecification":
      body = rect();
      break;
    case "ForkNode":
    case "JoinNode":
      body = `<rect width="${w}" height="${h}" fill="${ink}"/>`;
      break;
    case "Choice":
    case "DecisionNode":
    case "MergeNode":
      body = `<path d="M${x} 0L${w} ${y} ${x} ${h} 0 ${y}Z"/>`;
      break;
    case "InitialNode":
    case "Pseudostate":
    case "FinalState":
    case "ActivityFinalNode":
      body =
        `<circle cx="${x}" cy="${y}" r="${Math.min(x, y) * 0.62}" fill="${ink}"/>` +
        (kind.includes("Final")
          ? `<circle cx="${x}" cy="${y}" r="${Math.min(x, y) - 1}" fill="none"/>`
          : "");
      break;
    case "Class":
    case "Interface":
    case "InstanceSpecification":
    case "Enumeration": {
      const top = kind === "Class" ? 32 : 48;
      body =
        rect() +
        (kind !== "Class" ? text("«" + humanize(kind) + "»", 17) : "") +
        text(name, top - 10, x, true);
      let row = top;
      for (const field of kind === "Enumeration"
        ? ["Literals"]
        : kind === "InstanceSpecification"
          ? ["Slots"]
          : ["Attributes", "Operations"]) {
        if (row >= h) break;
        body += line("M0 " + row + "H" + w);
        for (const member of (p[field] ?? "").split("\n")) {
          row += s.size + 5;
          if (row < h - 2) body += text(member, row, 8);
        }
        row += 9;
      }
      break;
    }
    case "Package":
      body =
        `<path d="M0 0H${x}v19H${w}V${h}H0Z"/>` +
        line("M0 19H" + x) +
        text(name, 40, x, true);
      break;
    case "Node":
    case "Device":
    case "ExecutionEnvironment":
      body =
        `<path d="M0 16L16 0H${w}V${h - 16}L${w - 16} ${h}H0Z"/>` +
        line(`M0 16H${w - 16}L${w} 0M${w - 16} 16V${h}`) +
        text("«" + humanize(kind) + "»", 38) +
        text(name, 60, x, true);
      break;
    default:
      body =
        rect(h, ["Action", "State", "CompositeState"].includes(kind) ? 16 : 0) +
        text("«" + humanize(kind) + "»", 20) +
        text(name, 42, x, true);
      if (
        ["ActivityPartition", "CombinedFragment", "SystemBoundary"].includes(
          kind,
        )
      )
        body += line("M0 54H" + w);
  }
  return `<g stroke="${ink}" fill="${s.fill}" stroke-width="${s.lineWidth}">${body}</g>`;
}
