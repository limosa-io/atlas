import { expect, it } from "vitest";
import { layers } from "../packages/core/src/model.js";
import { figureSvg, symbolConcepts } from "../packages/diagram/src/notation.js";

it("offers standalone symbols for every non-junction, retaining boxes for containers", () => {
  const elements = Object.values(layers)
    .flat()
    .filter((type) => !type.endsWith("Junction"));
  expect([...symbolConcepts].sort()).toEqual(elements.sort());
  for (const concept of elements) {
    const data = {
      concept,
      label: "A & B",
      style: { notation: "symbol", lineColor: "#abcdef", fontColor: "#fedcba" },
    };
    const symbol = figureSvg(data, 160, 80);
    expect(symbol).toContain("scale(");
    expect(symbol).toContain("A &amp; B");
    expect(symbol).toContain('stroke="#abcdef"');
    expect(symbol).toContain('fill="#fedcba"');
    expect(symbol).not.toContain("symbol-default");
    expect(figureSvg({ ...data, container: true }, 160, 80)).toContain(
      'viewBox="0 0 28 24"',
    );
  }
});
it("distinguishes behavior, motivation and semantic grouping frames", () => {
  const draw = (concept: string) => figureSvg({ concept }, 180, 80);
  for (const concept of layers.Motivation)
    expect(draw(concept)).toMatch(/^<path /);
  for (const concept of [
    "Capability",
    "CourseOfAction",
    "BusinessEvent",
    "TechnologyEvent",
    "ApplicationEvent",
    "ImplementationEvent",
  ])
    expect(draw(concept)).toContain('rx="14"');
  expect(draw("Grouping")).toContain('stroke-dasharray="5 3"');
  expect(draw("Location")).not.toContain("stroke-dasharray");
});
