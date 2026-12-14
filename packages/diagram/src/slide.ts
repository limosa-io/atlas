import { escapeXml } from "./notation.js";
import type { viewDrawing } from "./svg.js";

// Layout in 96 dpi pixels. The picture and title have separate, non-overlapping
// boxes so the user can reposition either object in PowerPoint.
export function slideLayout(
  drawing: ReturnType<typeof viewDrawing>,
  title: string,
  titleWidthAt40?: number,
) {
  const width = 1280,
    height = 720;
  const margin = 44;
  const text = title.trim();
  const top = text ? 104 : 32;
  const scale = Math.min(
    (width - 2 * margin) / drawing.width,
    (height - top - 32) / drawing.height,
  );
  const w = drawing.width * scale,
    h = drawing.height * scale;
  const picture = {
    x: (width - w) / 2,
    y: top + (height - top - 32 - h) / 2,
    w,
    h,
  };
  const heading = {
    x: margin,
    y: 20,
    w: width - 2 * margin,
    h: 64,
    text,
    color: "18364A",
    size: Math.max(
      1,
      Math.min(
        40,
        Math.floor(
          (40 * (width - 2 * margin)) /
            Math.max(1, titleWidthAt40 ?? text.length * 26),
        ),
      ),
    ),
  };
  const svg = (attrs: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" ${attrs} viewBox="${drawing.viewBox}">${drawing.content}</svg>`;
  const preview = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="${heading.x}" y="${heading.y + heading.h / 2}" dominant-baseline="central" font-family="Arial, sans-serif" font-weight="700" font-size="${heading.size}" fill="#${heading.color}">${escapeXml(text)}</text>${svg(`x="${picture.x}" y="${picture.y}" width="${w}" height="${h}"`)}</svg>`;
  // Rasterize the vector drawing at four times the slide's display size.
  const source = svg(
    `width="${Math.ceil(w * 4)}" height="${Math.ceil(h * 4)}"`,
  );
  return { picture, heading, source, preview };
}
