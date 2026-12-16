# Adding a bundled format

Use a trusted TypeScript module. Register its descriptor in the array in `packages/processing/src/extensions.ts`. Restart the build or development server after changing the bundle. Registration supplies the picker, import guide and general export menu. The browser owns presentation rendering and file access. MCP exposes only formats declared for its XML contract.

1. Choose a unique ID, MIME type and dotted extensions. The first extension is the suggested download suffix. Declare supported directions, languages, scopes, options and runtime.
2. Implement synchronous detection against the first 4 KiB and names of bounded archive entries. Return zero for no match. The worker asks the user to choose if the highest scores tie. Treat the probe as a hint. Validate the complete input during inspection.
3. Lazy-load the converter in `inspect`. Use the shared XML and archive safeguards. Return a review with a model and diagnostics, a reference, a mapping or a native selection. The application opens a project after review. Avoid browser APIs inside shared plugins.
4. Implement `analyzeExport` with affected object IDs for a lossy conversion. The worker requires acknowledgement before calling the exporter. Use the provided immutable snapshot. Return a string or bytes. Validate output before returning it.
5. Exercise malformed files, edit and reimport, and removal. Removing the registration and module must leave the canonical project editable. The executable example in `tests/project-v3.test.ts` also tests bounded detection and acknowledgement.

For example, this export-only plugin requires a single registration in the extensions array.

```ts
import type { BundledFormat } from "./extensions.js"

export const names: BundledFormat = {
  manifest: {
    id: "element-names", name: "Element names", mime: "text/plain",
    extensions: [".txt"], languages: ["*"], scopes: ["project"],
    runtime: "shared", directions: ["export"], options: []
  },
  analyzeExport: () => [{ message: "Only element names are included." }],
  export: async project => {
    const { label } = await import("../../core/src/model.js")
    return project.elements.map(label).join("\n")
  }
}
```

The existing format registrations are in `manifests.ts`. Shared readers and writers are in `review.ts` and `writers.ts`. Some built-in formats still share the existing XML dispatcher, composite vendor converters and specialist dialogs. Adding a new kind of interactive review or a new MCP response shape requires application integration. Plugins cannot install code at runtime.
