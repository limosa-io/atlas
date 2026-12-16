import { computed, ref, watch } from "vue";
import type { useEditor } from "./store";

export function useViewHistory(
  store: ReturnType<typeof useEditor>,
  open: (id: string) => Promise<void>,
) {
  const viewHistory = ref<string[]>([]),
    forwardHistory = ref<string[]>([]);
  const views = computed(() => new Map(store.model.views.map((v) => [v.id, v])));
  const crumbs = computed(() => viewHistory.value.slice(-3).flatMap((id) => views.value.get(id) ?? []));
  let destination = "";
  watch([() => store.model.id, () => store.view.id], ([project, id], [oldProject, old]) => {
    if (project !== oldProject) {
      viewHistory.value = [];
      forwardHistory.value = [];
    } else if (old && id !== destination) {
      viewHistory.value.push(old);
      forwardHistory.value = [];
    }
    destination = "";
  });
  function travel(from: string[], to: string[]) {
    while (from.length) {
      const id = from.pop()!;
      if (!views.value.has(id) || id === store.view.id) continue;
      to.push(store.view.id);
      destination = id;
      void open(id);
      break;
    }
  }
  return {
    viewHistory,
    forwardHistory,
    crumbs,
    previousView: () => travel(viewHistory.value, forwardHistory.value),
    forwardView: () => travel(forwardHistory.value, viewHistory.value),
  };
}
