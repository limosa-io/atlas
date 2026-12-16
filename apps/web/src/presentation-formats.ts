import type { Model } from "../../../packages/core/src/model.js";
import type { slideLayout } from "../../../packages/diagram/src/slide.js";
import type { formats } from "../../../packages/processing/src/manifests.js";
interface RenderContext {
  model: Model;
  image: () => string | Promise<string>;
  slide?: ReturnType<typeof slideLayout>;
  title: string;
}
export const presentation: Partial<
  Record<
    keyof typeof formats,
    (context: RenderContext) => Promise<Blob | string>
  >
> = {
  html: async ({ model }) => (await import("./reports")).htmlReport(model),
  pdf: async ({ image }) =>
    (await import("./reports")).exportPdf(await image()),
  svg: async ({ image }) => image(),
  png: async ({ image }) => (await import("./export")).exportPng(image()),
  pptx: async ({ slide, title }) =>
    (await import("./powerpoint")).exportPowerPoint(slide!, title),
};
