import { computed } from "vue";
import {
  routingSchema,
  type ReferenceDocument,
} from "../../../packages/core/src/model";
import {
  projectDocument,
  writePoints,
  readDiagram,
  type DocumentDiagram,
} from "../../../packages/core/src/document-diagram";
import { routeIntent } from "../../../packages/core/src/routing-geometry";
import { pinGatewayTips } from "../../../packages/core/src/gateway-routing";
import {
  projectDiagram,
  diagramPath,
  type Routes,
} from "../../../packages/core/src/document-routing";
import { routeDiagram } from "./routing-client";
import { useEditor, plain } from "./store";

export function useDocument(props: { document: ReferenceDocument }) {
  const store = useEditor();
  const routeKey = props.document.format === "dmn" ? "dmnRoutes" : "bpmnRoutes";
  // A decision ID selects a logic panel. It does not change the active DMNDI diagram.
  const page = computed(() =>
    props.document.format === "dmn" ? "" : store.bpmnPage,
  );
  const parsed = computed(() => {
    try {
      return { xml: readDiagram(props.document, page.value) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  });
  const xml = computed(() => parsed.value.xml);
  const warning = computed(
    () =>
      parsed.value.error ??
      (xml.value?.incomplete
        ? "Some diagram details are preserved in XML only."
        : ""),
  );
  function change(
    edit: (d: DocumentDiagram, r: ReferenceDocument) => void | Promise<void>,
  ) {
    const id = props.document.id,
      active = page.value;
    return store
      .apply(async (model) => {
        const current = model.references?.find((r) => r.id === id);
        if (!current) throw Error("Diagram is no longer available.");
        const reference = plain(current);
        const d = readDiagram(current, active);
        await edit(d, reference);
        reference.content = d.doc.snapshot();
        return [{ type: "putReference", reference }];
      })
      .catch((e) => {
        store.error = e.message;
      });
  }
  const view = computed(
    () =>
      xml.value &&
      projectDiagram(xml.value, plain(props.document[routeKey] ?? {})),
  );
  function geometry(edit: (d: DocumentDiagram, routes: Routes) => void) {
    return change(async (d, r) => {
      const routes = (r[routeKey] ??= {});
      edit(d, routes);
      const doc = projectDocument(d.doc, d.active.id);
      const v = projectDiagram(doc, routes);
      if (!v.connections.some((c) => routes[c.id])) return;
      const restore = pinGatewayTips(v),
        result = restore(await routeDiagram(v));
      const graphics = new Map(
        doc.edges.map((e) => [e.graphic.id || e.id, e.graphic]),
      );
      for (const c of result.connections)
        if (routes[c.id]) {
          routes[c.id] = routingSchema.parse(routeIntent(c));
          writePoints(graphics.get(c.id)!, diagramPath(result, c));
        }
    });
  }
  return { store, xml, warning, change, geometry, view, routeKey } as const;
}
