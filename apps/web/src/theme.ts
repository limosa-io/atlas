import { ref } from "vue";

type Theme = "light" | "dark";
const key = "atlas-theme";
const system = window.matchMedia("(prefers-color-scheme: dark)");
let preference: Theme | undefined;
try {
  const saved = localStorage.getItem(key);
  if (saved === "light" || saved === "dark") preference = saved;
} catch {
  /* Local editing also works when storage is unavailable. */
}
export const theme = ref<Theme>(
  preference ?? (system.matches ? "dark" : "light"),
);
function applyTheme() {
  document.documentElement.dataset.theme = theme.value;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme.value === "dark" ? "#141c23" : "#f6f7f8");
}
export function toggleTheme() {
  preference = theme.value === "dark" ? "light" : "dark";
  theme.value = preference;
  try {
    localStorage.setItem(key, preference);
  } catch {
    /* Keep the session choice. */
  }
  applyTheme();
}
system.addEventListener("change", () => {
  if (!preference) {
    theme.value = system.matches ? "dark" : "light";
    applyTheme();
  }
});
applyTheme();
