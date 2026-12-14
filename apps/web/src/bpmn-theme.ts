import type BaseViewer from "bpmn-js/lib/BaseViewer";
import type { Shape } from "bpmn-js/lib/model/Types";

export const bpmnTheme = {
  bpmnRenderer: {
    defaultStrokeColor: "#435970",
    defaultLabelColor: "#21374b",
  },
  textRenderer: {
    defaultStyle: { fontFamily: "system-ui, sans-serif", fontWeight: 500 },
  },
};

function palette(type: string) {
  if (type.endsWith("Gateway")) return ["#ffedbc", "#97600c"];
  if (type === "bpmn:StartEvent") return ["#cef3e5", "#137459"];
  if (type === "bpmn:EndEvent") return ["#ffe1df", "#b54346"];
  if (type.endsWith("Event")) return ["#ede7fc", "#654796"];
  if (type.endsWith("Task") || type === "bpmn:CallActivity")
    return ["#e1efff", "#285580"];
  if (type.endsWith("SubProcess")) return ["#f3f8ff", "#285580"];
}

// Supply render attributes only. Editing a label must never write the theme
// into the source diagram or change an author's imported colour scheme.
export function styleProcess(viewer: BaseViewer) {
  viewer.on(
    "render.shape",
    1500,
    (
      _event: unknown,
      context: {
        element: Shape;
        attrs: { fill?: string; stroke?: string };
      },
    ) => {
      const { element, attrs } = context;
      const colors = palette(element.type);
      if (!colors || !element.di || attrs.fill || attrs.stroke) return;
      if (
        [
          "color:background-color",
          "color:border-color",
          "bioc:fill",
          "bioc:stroke",
        ].some((key) => element.di.get(key))
      )
        return;
      [attrs.fill, attrs.stroke] = colors;
    },
  );
}
