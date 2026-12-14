import { expect, it } from "vitest";
import { exportFile } from "../packages/adapters/src/index.js";
import { applyCommands } from "../packages/core/src/commands.js";
import { modelSchema } from "../packages/core/src/model.js";
import { sampleModel } from "../packages/core/src/sample.js";
import { figureStyle } from "../packages/diagram/src/notation.js";
import { projectDiagram } from "../packages/diagram/src/projection.js";
import { slideLayout } from "../packages/diagram/src/slide.js";
import { viewDrawing, viewSvg } from "../packages/diagram/src/svg.js";

it("keeps the presentation theme per view and honors authored styles and property colors", () => {
  const model = sampleModel();
  const view = model.views[0];
  view.nodes[1].style = { fillColor: "#efefef", fontColor: "#220033" };
  const themed = applyCommands(model, [
    { type: "setDiagramTheme", viewId: view.id, theme: "presentation" },
  ]);
  const saved = modelSchema.parse(JSON.parse(JSON.stringify(themed)));
  expect(saved.views[0].nodes).toEqual(view.nodes);
  expect(saved.views[0].connections).toEqual(view.connections);
  const figures = projectDiagram(saved, saved.views[0]).nodes.map((n) =>
    figureStyle(n.data),
  );
  expect(figures[0].fill).toBe("#ffd16a");
  expect(figures[1]).toMatchObject({ fill: "#efefef", text: "#220033" });
  expect(viewSvg(saved, saved.views[0])).toContain('fill="#195795"');
  expect(viewSvg(model, view)).toContain('fill="#bfe9f3"');
  expect(() => exportFile(saved, "exchange")).toThrow(/acknowledge/);
  expect(exportFile(saved, "exchange", true).issues.join(" ")).toContain(
    "diagram themes",
  );
  const reset = applyCommands(saved, [
    { type: "setDiagramTheme", viewId: view.id, theme: "standard" },
  ]);
  expect(reset).toEqual(model);
  saved.views[0].presentation = {
    enabled: true,
    property: "Status",
    labelProperty: "Owner",
    mutedValues: ["Current"],
  };
  const svg = viewSvg(saved, saved.views[0]);
  expect(svg).toContain('fill="#e4e9ed"');
  expect(svg).toContain("Customer");
  expect(svg).toContain("operations");
  expect(svg).toContain("Current (dimmed)");
  expect(svg).not.toContain('fill="#195795"');
});

it("fits a translated view, independent of the canvas origin, and keeps the slide title separate", () => {
  const model = sampleModel(),
    view = model.views[0];
  const before = viewDrawing(model, view, true);
  for (const node of view.nodes) {
    node.x += 20000;
    node.y -= 7000;
  }
  const after = viewDrawing(model, view, true);
  expect(after.width).toBe(before.width);
  expect(after.height).toBe(before.height);
  const { picture, heading, source, preview } = slideLayout(
    after,
    "R&D <Overview>",
  );
  expect(picture.y).toBeGreaterThan(heading.y + heading.h);
  expect(picture.x * 2 + picture.w).toBeCloseTo(1280);
  expect(picture.w / picture.h).toBeCloseTo(after.width / after.height);
  expect(preview).toContain("R&amp;D &lt;Overview&gt;");
  expect(source).not.toContain("Overview");
  expect(source).toContain("Customer portal");
  expect(slideLayout(after, "").picture.h).toBeGreaterThan(picture.h);
  const long = slideLayout(after, "W".repeat(90), 3400);
  expect((long.heading.size / 40) * 3400).toBeLessThanOrEqual(long.heading.w);
});

it("keeps wide and tall drawings within a 16:9 slide", () => {
  const model = sampleModel(),
    view = model.views[0];
  for (const [width, height] of [
    [3200, 120],
    [200, 4000],
  ]) {
    view.nodes = [{ ...view.nodes[0], width, height }];
    view.connections = [];
    const { picture, preview } = slideLayout(
      viewDrawing(model, view, true),
      "Example",
    );
    expect(picture.x).toBeGreaterThanOrEqual(43.99);
    expect(picture.y).toBeGreaterThanOrEqual(103.99);
    expect(picture.x + picture.w).toBeLessThanOrEqual(1236.01);
    expect(picture.y + picture.h).toBeLessThanOrEqual(688.01);
    expect(preview).toContain('viewBox="0 0 1280 720"');
  }
});
