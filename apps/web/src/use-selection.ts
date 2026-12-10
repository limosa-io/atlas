import { computed, type Ref } from "vue";
import type { useEditor } from "./store";
export function useSelection(
  store: ReturnType<typeof useEditor>,
  selectedEdge: Ref<string | undefined>,
) {
  const selectedNode = computed(() =>
    store.view.nodes.find((n) => n.id === store.selected[0]),
  );
  const selectedElement = computed(() =>
    store.model.elements.find((e) => e.id === selectedNode.value?.elementId),
  );
  const connection = computed(() =>
    store.view.connections.find((c) => c.id === selectedEdge.value),
  );
  const relationship = computed(() =>
    store.model.relationships.find(
      (r) => r.id === connection.value?.relationshipId,
    ),
  );
  return { selectedNode, selectedElement, connection, relationship };
}
