import { readProject } from "./project.js";
import { strToU8, strFromU8, zipSync } from "fflate";
import { type Model } from "../../core/src/model.js";
import { MAX } from "./archive.js";
import { decoded, encoded } from "./xml.js";
export function projectArchive(model: Model) {
  model = readProject(model);
  const files: Record<string, Uint8Array> = {};
  const references = model.references?.map(({ data, ...r }, i) => {
    const path = "documents/" + i + "." + r.format;
    files[path] = decoded(data);

    return { ...r, path };
  });
  files["project.json"] = strToU8(JSON.stringify({ ...model, references }));
  files["manifest.json"] = strToU8(
    JSON.stringify({
      version: 3,
      format: "limosa-atlas-migration",
      project: "project.json",
    }),
  );
  if (
    Object.values(files).reduce((n, b) => n + b.length, 0) > MAX ||
    Object.keys(files).length > 500
  )
    throw Error("Project exceeds the ZIP limits. Use Editor JSON.");
  const zip = zipSync(files);
  if (zip.length > MAX) throw Error("Project exceeds the ZIP size limit.");
  return zip;
}
export function readProjectArchive(files: Record<string, Uint8Array>) {
  if (!files["manifest.json"]) return;
  const meta = JSON.parse(strFromU8(files["manifest.json"]));
  if (
    meta?.version !== 3 ||
    meta.format !== "limosa-atlas-migration" ||
    meta.project !== "project.json"
  )
    throw Error("Invalid Atlas manifest or unsupported package version.");
  if (!files["project.json"]) throw Error("Missing Atlas project.");
  const project = JSON.parse(strFromU8(files["project.json"]));
  const paths = new Set(["manifest.json", "project.json"]);
  for (const [i, r] of (project.references ?? []).entries()) {
    if (r.path !== "documents/" + i + "." + r.format || !files[r.path])
      throw Error("Missing project document.");
    paths.add(r.path);
    r.data = encoded(files[r.path]);
    delete r.path;
  }
  if (paths.size !== Object.keys(files).length)
    throw Error("Unlisted project files.");
  const model = readProject(project);
  const elements = new Set(model.elements.map((e) => e.id)),
    views = new Set(model.views.map((v) => v.id));
  for (const r of model.references ?? [])
    if (
      r.elementIds.some((id) => !elements.has(id)) ||
      r.viewIds.some((id) => !views.has(id)) ||
      r.decisionLinks?.some(
        (l) =>
          !model.references?.some(
            (d) => d.id === l.document && d.format === "dmn",
          ),
      )
    )
      throw Error("Unresolved project links.");
  return model;
}
