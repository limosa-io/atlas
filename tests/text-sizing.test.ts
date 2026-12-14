import { expect, it } from "vitest";
import { sampleModel } from "../packages/core/src/sample.js";
import { History } from "../packages/core/src/commands.js";

it("fits renamed occurrences across views, respects manual sizes, and restores fitting on the next edit", () => {
  const model = sampleModel();
  model.views.push({ ...structuredClone(model.views[0]), id: "second" });
  const history = new History(model);
  const rename = (text: string) =>
    history.apply([
      {
        type: "putElement",
        element: { ...history.model.elements[0], labels: { en: text } },
      },
    ]);
  const text =
    "Limit unauthorized access to confidential architecture information across all applications";
  rename(text);
  for (const view of history.model.views)
    expect(view.nodes[0].height).toBeGreaterThan(
      model.views[0].nodes[0].height,
    );
  const grown = structuredClone(history.model);
  const node = { ...history.model.views[0].nodes[0], width: 90, height: 40 };
  history.apply([{ type: "putOccurrence", viewId: model.views[0].id, node }]);
  expect(history.model.views[0].nodes[0].height).toBe(40);
  rename(text); // Unchanged label must not undo the manual choice.
  expect(history.model.views[0].nodes[0].height).toBe(40);
  rename(text + " again");
  expect(history.model.views[0].nodes[0].height).toBeGreaterThan(40);
  history.undo();
  expect(history.model.views[0].nodes[0].height).toBe(40);
  history.redo();
  expect(history.model.views[0].nodes[0].height).toBeGreaterThan(40);
  expect(grown.views[0].nodes[0].x).toBe(model.views[0].nodes[0].x);
});

it("fits note line breaks and large fonts without shrinking on shorter text", () => {
  const model = sampleModel();
  const note = {
    ...model.views[0].nodes[0],
    id: "note",
    kind: "note" as const,
    elementId: undefined,
    label: "Note",
    width: 150,
    height: 40,
    style: { fontSize: 24 },
  };
  model.views[0].nodes.push(note);
  const history = new History(model);
  history.apply([
    {
      type: "putOccurrence",
      viewId: model.views[0].id,
      node: { ...note, label: "One\nTwo\nThree" },
    },
  ]);
  const fitted = history.model.views[0].nodes.at(-1)!;
  expect(fitted.height).toBeGreaterThanOrEqual(124);
  history.apply([
    {
      type: "putOccurrence",
      viewId: model.views[0].id,
      node: { ...fitted, label: "Short" },
    },
  ]);
  expect(history.model.views[0].nodes.at(-1)!.height).toBe(fitted.height);
});

it("fits new view contents even when the element arrives last in the batch", () => {
  const model = sampleModel();
  const element = {
    ...model.elements[0],
    id: "process",
    type: "BusinessProcess",
    labels: { nl: "Werkgeversmeldingen verwerken" },
  };
  const node = {
    ...model.views[0].nodes[0],
    id: "small",
    elementId: element.id,
    width: 220,
    height: 64,
    style: {},
  };
  const view = {
    ...model.views[0],
    id: "new-view",
    connections: [],
    nodes: [node, { ...node, id: "large", height: 180 }],
  };
  const history = new History(model);
  history.apply([
    { type: "putView", view },
    { type: "putElement", element },
  ]);
  const [small, large] = history.model.views.at(-1)!.nodes;
  expect(small.height).toBeGreaterThan(64);
  expect(large.height).toBe(180);
  expect(node.height).toBe(64);
});
