import { createApp } from "vue";
import { createPinia } from "pinia";
import { useEditor } from "./store";
import App from "./App.vue";
import "@vue-flow/core/dist/style.css";
import "@vue-flow/core/dist/theme-default.css";
import "@vue-flow/controls/dist/style.css";
import "@vue-flow/node-resizer/dist/style.css";
import "./theme.css";
import "./style.css";
import "./theme";
const app = createApp(App).use(createPinia());
// Mount once the local model is ready. Network requests never block editing.
await useEditor().init();
app.mount("#app");
