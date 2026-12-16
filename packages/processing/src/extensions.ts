import type { FormatPlugin } from "../../format-sdk/src/index.js";
import type { Review } from "./index.js";
import type { ImportContext } from "./review.js";

// Registration is static. Implementations can be loaded on the first conversion.
export type BundledFormat = FormatPlugin<ImportContext, Review>;
export const extensions: BundledFormat[] = [];
