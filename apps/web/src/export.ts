export { viewSvg } from "../../../packages/diagram/src/svg.js";
export async function raster(source: string | Promise<string>, maxScale = 2) {
  const svg = await source;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(
      maxScale,
      8192 / Math.max(img.width, img.height),
      Math.sqrt(50_000_000 / (img.width * img.height)),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(img.width * scale));
    canvas.height = Math.max(1, Math.floor(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("PNG rendering is unavailable in this browser.");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function exportPng(
  source: string | Promise<string>,
  maxScale = 2,
) {
  const canvas = await raster(source, maxScale);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) =>
      b ? resolve(b) : reject(Error("PNG export failed.")),
    ),
  );
  return blob;
}

/** Start the clipboard write during the click, before PNG decoding yields. */
export async function copyView(
  svg: string | Promise<string>,
  format: "png" | "svg",
) {
  if (!navigator.clipboard)
    throw Error("Clipboard access is unavailable. Download the view instead.");
  if (format === "svg") {
    await navigator.clipboard.writeText(await svg);
    return;
  }
  if (!navigator.clipboard.write || typeof ClipboardItem === "undefined")
    throw Error(
      "Copying PNG is unavailable in this browser. Download the PNG instead.",
    );
  await navigator.clipboard.write([
    new ClipboardItem({ "image/png": exportPng(svg) }),
  ]);
}
