import type { Model, View } from "../../../packages/core/src/model.js";
import { viewSvg } from "../../../packages/diagram/src/svg.js";
export { viewSvg } from "../../../packages/diagram/src/svg.js";
export function download(data: BlobPart, mime: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|]/g, "-");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function exportPng(model: Model, view: View) {
  const svg = viewSvg(model, view),
    url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(2, 8192 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) =>
        b ? resolve(b) : reject(Error("PNG export failed.")),
      ),
    );
    download(blob, "image/png", `${model.name}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
