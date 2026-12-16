import type { Model } from "../../core/src/model.js";
export interface Manifest {
  id: string;
  name: string;
  extensions: string[];
  mime: string;
  languages: string[];
  scopes: ("project" | "model" | "view" | "document")[];
  runtime: "shared" | "browser";
  options: string[];
  directions: ("import" | "export")[];
}
export interface Probe {
  name: string;
  head: string;
  bytes: Uint8Array;
  entries: ReadonlySet<string>;
}
export interface Warning {
  message: string;
  objectId?: string;
}
export interface ExportOptions {
  acknowledgeLoss?: boolean;
  viewIds?: string[];
  documentId?: string;
}
export interface FormatPlugin<
  Context,
  Review,
  Options extends ExportOptions = ExportOptions,
> {
  manifest: Manifest;
  detect?: (probe: Probe) => number;
  inspect?: (context: Context) => Promise<Review>;
  analyzeExport?: (project: Readonly<Model>, options: Options) => Warning[];
  export?: (
    project: Readonly<Model>,
    options: Options,
  ) => Promise<string | Uint8Array>;
}
