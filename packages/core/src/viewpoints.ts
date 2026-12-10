import type { View } from "./schemas.js";
import { layerOf as typeLayer } from "./schemas.js";
export const viewpoints = [
  {
    name: "Layered",
    layers: [
      "Strategy",
      "Business",
      "Application",
      "Technology",
      "Implementation",
      "Motivation",
      "Other",
    ],
  },
  { name: "Application Cooperation", layers: ["Application", "Other"] },
  { name: "Application Usage", layers: ["Business", "Application", "Other"] },
  { name: "Technology", layers: ["Technology", "Other"] },
  { name: "Implementation and Migration", layers: ["Implementation", "Other"] },
  { name: "Motivation", layers: ["Motivation", "Other"] },
  { name: "Strategy", layers: ["Strategy", "Motivation", "Other"] },
];
// Guidance profiles, not mandatory restrictions on ArchiMate views.
export function inViewpoint(view: View, type: string) {
  const profile = viewpoints.find((p) => p.name === view.viewpoint);
  return !profile || profile.layers.includes(typeLayer(type));
}
