import { onMounted, onUnmounted, type Ref } from "vue";
import type { Command } from "../../../packages/core/src/commands.js";
import { moveSelection } from "../../../packages/core/src/editor.js";
import { selectionTarget, type ContextTarget } from "./context-actions";
import { plain } from "./snapshot";
import type { useEditor } from "./store";
export function useEditorKeyboard(
  store: ReturnType<typeof useEditor>,
  options: {
    modal: Ref<string>;
    contextMenuOpen: () => boolean;
    connectionPending: () => boolean;
    openContext: (event: KeyboardEvent, target: ContextTarget) => void;
    cancelInteractions: (event: KeyboardEvent) => void;
    renameSelection: () => void;
    selectMode: (mode: "all") => void;
    apply: (commands: Command[]) => Promise<void>;
    copy: () => void;
    paste: () => void;
    duplicate: () => void;
    remove: () => unknown;
  },
) {
  const {
    modal,
    contextMenuOpen,
    connectionPending,
    openContext,
    cancelInteractions,
    renameSelection,
    selectMode,
    apply,
    copy,
    paste,
    duplicate,
    remove,
  } = options;
  function keydown(e: KeyboardEvent) {
    if (e.defaultPrevented || contextMenuOpen()) return;
    if (store.bpmn && !modal.value && e.key !== "Escape") return;
    if (
      (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) &&
      (e.target as HTMLElement)?.closest(".canvas-pane")
    ) {
      const node = (e.target as HTMLElement).closest<HTMLElement>(
        ".vue-flow__node",
      );
      const edge = (e.target as HTMLElement).closest<HTMLElement>(
        ".vue-flow__edge",
      );
      openContext(
        e,
        node
          ? { kind: "node", id: node.dataset.id }
          : edge
            ? { kind: "edge", id: edge.dataset.id }
            : selectionTarget(store.selected, store.selectedEdges),
      );
      return;
    }
    if (e.key === "Escape") {
      for (const menu of document.querySelectorAll<HTMLDetailsElement>(
        ".editor-tools[open],.arrange-controls[open]",
      )) {
        menu.open = false;
        menu.querySelector<HTMLElement>("summary")?.focus();
      }
      cancelInteractions(e);
      return;
    }
    if (connectionPending()) return;
    if (modal.value) {
      if (e.key === "Tab") {
        const focusable = Array.from(
          document.querySelectorAll<HTMLElement>(
            ".dialog button:not(:disabled),.dialog a[href],.dialog input:not(:disabled),.dialog select,.dialog textarea",
          ),
        ).filter((el) => el.offsetParent !== null);
        const first = focusable[0],
          last = focusable.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
      return;
    }
    if (
      (e.target as HTMLElement)?.closest(
        "input,textarea,select,[contenteditable=true],.movable-label",
      )
    )
      return;
    if (
      !(e.target as HTMLElement)?.closest(".canvas-pane, .vue-flow") &&
      document.activeElement !== document.body
    )
      return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      selectMode("all");
      return;
    }
    if (e.key === "F2" && store.selectedNode) {
      e.preventDefault();
      renameSelection();
      return;
    }
    if (e.key.startsWith("Arrow") && store.selected.length) {
      e.preventDefault();
      e.stopPropagation();
      const step = e.shiftKey ? 10 : 1;
      const commands = moveSelection(
        plain(store.view),
        store.selected,
        e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0,
        e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0,
      );
      if (commands.length) void apply(commands);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.shiftKey ? store.redo() : store.undo();
    }
    if (
      (e.ctrlKey || e.metaKey) &&
      ["c", "v", "d"].includes(e.key.toLowerCase())
    ) {
      e.preventDefault();
      if (e.key.toLowerCase() === "c") copy();
      else if (e.key.toLowerCase() === "v") paste();
      else duplicate();
    }
    if (["Delete", "Backspace"].includes(e.key)) {
      e.preventDefault();
      remove();
    }
  }
  // Own arrow movement before Vue Flow handles focused nodes locally.
  // All movement must pass through canonical commands for persistence and undo.
  function captureArrow(e: KeyboardEvent) {
    if (
      store.bpmn &&
      !modal.value &&
      (e.ctrlKey || e.metaKey) &&
      ["z", "y"].includes(e.key.toLowerCase()) &&
      !(e.target as HTMLElement)?.closest(
        "input,textarea,select,[contenteditable=true]",
      )
    ) {
      e.preventDefault();
      e.stopPropagation();
      void (e.shiftKey || e.key.toLowerCase() === "y"
        ? store.redo()
        : store.undo());
      return;
    }
    if (
      e.key.startsWith("Arrow") &&
      !(e.target as HTMLElement)?.closest(".quick-connect-arrows")
    )
      keydown(e);
  }
  onMounted(() => window.addEventListener("keydown", captureArrow, true));
  onUnmounted(() => window.removeEventListener("keydown", captureArrow, true));
  onMounted(() => window.addEventListener("keydown", keydown));
  onUnmounted(() => window.removeEventListener("keydown", keydown));
}
