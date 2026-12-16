import { label, type Model } from "../../../packages/core/src/model.js";
import { escapeXml as esc } from "../../../packages/diagram/src/notation.js";
import { raster, viewSvg } from "./export";

export function htmlReport(model: Model) {
  const names = new Map(model.elements.map((e) => [e.id, label(e)]));
  const diagrams = model.views
    .map(
      (v) =>
        `<section><h2>${esc(label(v))}</h2><img alt="${esc(label(v))}" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(viewSvg(model, v))}"></section>`,
    )
    .join("");
  const rows = model.elements
    .map(
      (e) =>
        `<tr><td>${esc(label(e))}</td><td>${esc(e.type)}</td><td>${esc(e.documentation.en)}</td><td>${Object.entries(
          e.properties,
        )
          .map(([k, v]) => esc(k) + " = " + esc(v))
          .join("<br>")}</td></tr>`,
    )
    .join("");
  const links = model.relationships
    .map(
      (r) =>
        `<li>${esc(names.get(r.source))} → ${esc(names.get(r.target))} · ${esc(r.type)} ${esc(label(r))}</li>`,
    )
    .join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${esc(model.name)}</title><style>body{max-width:70rem;margin:4% auto;padding:1rem;font:16px/1.5 system-ui;color:#203449}img{width:100%}td,th{padding:.5rem;text-align:left;border-bottom:1px solid #ccc;vertical-align:top}table{width:100%;border-collapse:collapse;overflow-wrap:anywhere}section{break-inside:avoid}</style><h1>${esc(model.name)}</h1>${diagrams}<h2>Objects</h2><table><tr><th>Name</th><th>Type</th><th>Documentation</th><th>Properties</th></tr>${rows}</table><h2>Relationships</h2><ul>${links}</ul><h2>Documents</h2><ul>${model.references?.map((r) => "<li>" + esc(r.name) + " · " + esc(r.format) + "</li>").join("") ?? ""}</ul></html>`;
}

// Single page with an embedded JPEG. All offsets are byte offsets, including
// the image stream, which is never converted to a JavaScript string.
export async function exportPdf(svg: string) {
  const canvas = await raster(svg);
  const ctx = canvas.getContext("2d")!;
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const image = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error("Image encoding failed.")),
      "image/jpeg",
      0.97,
    ),
  );
  const size = 842 / Math.max(canvas.width, canvas.height);
  const w = (canvas.width * size).toFixed(2),
    h = (canvas.height * size).toFixed(2);
  const parts: BlobPart[] = [],
    offsets: number[] = [];
  let position = 0;
  function append(part: string | Blob) {
    parts.push(part);
    position += typeof part === "string" ? part.length : part.size;
  }
  function object(...content: (string | Blob)[]) {
    offsets.push(position);
    append(offsets.length + " 0 obj\n");
    content.forEach(append);
    append("\nendobj\n");
  }
  append("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Count 1 /Kids [3 0 R] >>");
  object(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Diagram 4 0 R >> >> /Contents 5 0 R >>`,
  );
  object(
    `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.size} >>\nstream\n`,
    image,
    "\nendstream",
  );
  const command = `q ${w} 0 0 ${h} 0 0 cm /Diagram Do Q\n`;
  object(`<< /Length ${command.length} >>\nstream\n${command}endstream`);
  const start = position;
  append("xref\n0 6\n0000000000 65535 f \n");
  for (const offset of offsets)
    append(String(offset).padStart(10, "0") + " 00000 n \n");
  append(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
