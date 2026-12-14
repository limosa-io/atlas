import PptxGenJS from "pptxgenjs";
import type { slideLayout } from "../../../packages/diagram/src/slide.js";
import { exportPng } from "./export";

function inches({
  x,
  y,
  w,
  h,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
}) {
  return { x: x / 96, y: y / 96, w: w / 96, h: h / 96 };
}

export async function exportPowerPoint(
  layout: ReturnType<typeof slideLayout>,
  viewName: string,
) {
  const { picture, heading, source } = layout;
  const png = await exportPng(source, 1);
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(png);
  });
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  deck.author = deck.company = "Limosa Atlas";
  deck.title = heading.text || viewName;
  const slide = deck.addSlide();
  if (heading.text) {
    slide.addText(heading.text, {
      ...inches(heading),
      objectName: "Slide title",
      fontFace: "Arial",
      fontSize: (heading.size * 72) / 96,
      bold: true,
      color: heading.color,
      margin: 0,
      align: "left",
      valign: "middle",
      wrap: false,
      fit: "shrink",
    });
  }
  slide.addImage({
    ...inches(picture),
    data,
    objectName: "Diagram",
    altText: viewName,
  });
  return (await deck.write({ outputType: "blob" })) as Blob;
}
