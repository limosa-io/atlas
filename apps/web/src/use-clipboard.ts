import type { Ref } from "vue";
import {
  copyOccurrences,
  type Command,
} from "../../../packages/core/src/commands.js";
import type { Model, Point } from "../../../packages/core/src/model.js";
import { placeCopiedCommands } from "./context-actions";
import { plain } from "./snapshot";
import type { useEditor } from "./store";
export function useClipboard(
  store: ReturnType<typeof useEditor>,
  notice: Ref<string>,
  apply: (commands: Command[]) => Promise<void>,
) {
  let clipboard: { model: Model; viewId: string; ids: string[] } | null = null;
  function copy() {
    clipboard = {
      model: plain(store.model),
      viewId: store.view.id,
      ids: [...store.selected],
    };
    notice.value = `Copied ${store.selected.length} occurrences.`;
  }
  function paste(position?: Point) {
    if (!clipboard) return;
    let commands = copyOccurrences(
      clipboard.model,
      clipboard.viewId,
      clipboard.ids,
    ).map((c) => ("viewId" in c ? { ...c, viewId: store.view.id } : c));
    if (position) commands = placeCopiedCommands(commands, position);
    if (commands.length) void apply(commands);
  }
  function duplicate() {
    const c = copyOccurrences(
      plain(store.model),
      store.view.id,
      store.selected,
    );
    if (c.length) void apply(c);
  }
  return {
    copy,
    paste,
    duplicate,
    hasClipboard: () => !!clipboard?.ids.length,
  };
}
