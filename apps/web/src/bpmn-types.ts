import { languages } from "../../../packages/core/src/languages";
export const bpmnTypes = languages.bpmn.palette().map((id) => ({
  id,
  name: id
    .slice(5)
    .replace("ThrowEvent", "Event")
    .replace(/[a-z][A-Z]/g, (p) => p[0] + " " + p[1].toLowerCase()),
  icon: id.endsWith("Gateway") ? "◇" : id.endsWith("Event") ? "○" : "▢",
}));
