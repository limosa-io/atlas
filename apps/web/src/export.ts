import type { Model, View } from "../../../packages/core/src/model.js";
import { viewSvg } from "../../../packages/diagram/src/svg.js";
export { viewSvg } from "../../../packages/diagram/src/svg.js";
export async function exportPng(model: Model, view: View) {
  const svg = viewSvg(model, view),
    url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(2, 8192 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("PNG rendering is unavailable in this browser.");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) =>
        b ? resolve(b) : reject(Error("PNG export failed.")),
      ),
    );
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Start the clipboard write during the click, before PNG decoding yields. */
export async function copyView(
  model: Model,
  view: View,
  format: "png" | "svg",
) {
  if (!navigator.clipboard)
    throw Error("Clipboard access is unavailable. Download the view instead.");
  if (format === "svg") {
    await navigator.clipboard.writeText(viewSvg(model, view));
    return;
  }
  if (!navigator.clipboard.write || typeof ClipboardItem === "undefined")
    throw Error(
      "Copying PNG is unavailable in this browser. Download the PNG instead.",
    );
  await navigator.clipboard.write([
    new ClipboardItem({ "image/png": exportPng(model, view) }),
  ]);
}
