import { ref, watch, type Ref } from "vue";
import type { ProjectLocation } from "../../../packages/core/src/project.js";
import type { Session } from "./cloud-sync";

export function projectEvents(
  cloud: Ref<ProjectLocation | null>,
  session: Ref<Session>,
  refresh: () => Promise<void>,
  conflict: Ref<boolean>,
) {
  const presence = ref("");
  let stop: (() => void) | undefined;

  function start() {
    stop?.();
    stop = watch(
      [() => session.value.email, () => cloud.value?.id],
      ([email, id], _, cleanup) => {
        if (!email || !id) return;
        let source: EventSource | undefined;
        let expiry: ReturnType<typeof setTimeout>;
        let watchdog: ReturnType<typeof setTimeout>;
        let retry: ReturnType<typeof setTimeout>;
        let pending = false;
        let closed = false;
        let revision = 0;

        async function catchUp(force = false) {
          if (closed || pending || !cloud.value || cloud.value.id !== id)
            return;
          if (!force && revision <= cloud.value.revision) return;
          pending = true;
          const before = revision;
          try {
            await refresh();
          } finally {
            pending = false;
            if (
              !closed &&
              !conflict.value &&
              revision > (cloud.value?.revision ?? 0)
            ) {
              clearTimeout(retry);
              retry = setTimeout(catchUp, revision > before ? 0 : 1500);
            }
          }
        }

        function connect() {
          clearTimeout(watchdog);
          watchdog = setTimeout(fallback, 10000);
          if (typeof EventSource === "undefined") return;
          source = new EventSource(`/api/projects/${id}/events`);
          source.onerror = () => {
            source?.close();
            presence.value = "";
            clearTimeout(expiry);
            clearTimeout(watchdog);
            watchdog = setTimeout(fallback, 10000);
          };
          source.onmessage = (event) => {
            const data = JSON.parse(event.data);
            clearTimeout(watchdog);
            watchdog = setTimeout(fallback, 25000);
            clearTimeout(expiry);
            const browsers = data.others > 0 ? "Live · another browser" : "";
            if (data.mcpMs > 0) {
              presence.value = "Live · recent MCP activity";
              expiry = setTimeout(() => {
                presence.value = browsers;
              }, data.mcpMs);
            } else presence.value = browsers;
            revision = data.revision;
            void catchUp();
          };
        }
        function fallback() {
          source?.close();
          presence.value = "";
          clearTimeout(expiry);
          void catchUp(true);
          connect();
        }
        cleanup(() => {
          closed = true;
          source?.close();
          clearTimeout(watchdog);
          clearTimeout(expiry);
          clearTimeout(retry);
          presence.value = "";
        });
        connect();
      },
      { immediate: true },
    );
  }
  return { start, presence, dispose: () => stop?.() };
}
