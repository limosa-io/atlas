import { nextTick, onMounted, onUnmounted, type Ref } from "vue";
import type { Command } from "../../../packages/core/src/commands.js";
import { moveSelection } from "../../../packages/core/src/editor.js";
import type { ContextTarget } from "./context-actions";
import { plain } from "./snapshot";
import type { useEditor } from "./store";
export function useEditorKeyboard(
  store: ReturnType<typeof useEditor>,
  options: {
    modal: Ref<string>;
    selectedEdges: Ref<string[]>;
    contextMenuOpen: () => boolean;
    connectionPending: () => boolean;
    hasSelectedNode: () => boolean;
    openContext: (event: KeyboardEvent, target: ContextTarget) => void;
    cancelInteractions: (event: KeyboardEvent) => void;
    openInspector: () => void;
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
    selectedEdges,
    contextMenuOpen,
    connectionPending,
    hasSelectedNode,
    openContext,
    cancelInteractions,
    openInspector,
    selectMode,
    apply,
    copy,
    paste,
    duplicate,
    remove,
  } = options;
  function keydown(e: KeyboardEvent) {
    if (e.defaultPrevented || contextMenuOpen()) return;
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
            : store.selected.length
              ? { kind: "node", id: store.selected[0] }
              : selectedEdges.value.length
                ? { kind: "edge", id: selectedEdges.value[0] }
                : { kind: "pane" },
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
    if (e.key === "F2" && hasSelectedNode()) {
      e.preventDefault();
      openInspector();
      nextTick(() => {
        const input =
          document.querySelector<HTMLInputElement>(".inspector input");
        input?.focus();
        input?.select();
      });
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
    if (e.key.startsWith("Arrow")) keydown(e);
  }
  onMounted(() => window.addEventListener("keydown", captureArrow, true));
  onUnmounted(() => window.removeEventListener("keydown", captureArrow, true));
  onMounted(() => window.addEventListener("keydown", keydown));
  onUnmounted(() => window.removeEventListener("keydown", keydown));
}
