import { computed, ref, type Ref } from "vue";
import {
  applyCommands,
  type Command,
} from "../../../packages/core/src/commands.js";
import {
  groupOccurrences,
  nestingOptions,
  nestOccurrences,
} from "../../../packages/core/src/nesting.js";
import { plain } from "./snapshot";
import type { useEditor } from "./store";
export function useNesting(
  store: ReturnType<typeof useEditor>,
  modal: Ref<string>,
  groupName: Ref<string>,
  safely: (action: () => unknown) => Promise<void>,
) {
  const pendingNest = ref<{
    ids: string[];
    parentId: string;
    viewId: string;
    moves: Command[];
  }>();
  const pendingNestModel = computed(() =>
    pendingNest.value
      ? applyCommands(
          plain(store.model),
          pendingNest.value.moves.length
            ? pendingNest.value.moves
            : [{ type: "putView", view: plain(store.view) }],
        )
      : store.model,
  );
  const nestOptions = computed(() =>
    pendingNest.value
      ? nestingOptions(
          pendingNestModel.value,
          pendingNest.value.viewId,
          pendingNest.value.parentId,
          pendingNest.value.ids,
        )
      : [],
  );
  function requestNest(
    ids: string[],
    parentId?: string,
    moves: Command[] = [],
  ) {
    if (!parentId) {
      void safely(() =>
        store.apply([
          ...moves,
          ...nestOccurrences(
            moves.length
              ? applyCommands(plain(store.model), moves)
              : plain(store.model),
            store.view.id,
            ids,
          ),
        ]),
      );
      return;
    }
    pendingNest.value = { ids, parentId, viewId: store.view.id, moves };
    store.error = "";
    modal.value = "nest";
  }
  async function finishNest(type?: string) {
    const request = pendingNest.value;
    if (!request) return;
    await safely(async () => {
      await store.apply([
        ...request.moves,
        ...nestOccurrences(
          plain(pendingNestModel.value),
          request.viewId,
          request.ids,
          request.parentId,
          type,
        ),
      ]);
      store.setSelection([...request.ids]);
      modal.value = "";
      pendingNest.value = undefined;
    });
  }
  async function groupSelection(
    kind: "visual" | "Aggregation" | "Composition",
  ) {
    await safely(async () => {
      await store.apply(
        groupOccurrences(
          plain(store.model),
          store.view.id,
          store.selected,
          kind,
          groupName.value.trim() || "New group",
        ),
      );
      modal.value = "";
    });
  }
  return {
    pendingNest,
    pendingNestModel,
    nestOptions,
    requestNest,
    finishNest,
    groupSelection,
  };
}
