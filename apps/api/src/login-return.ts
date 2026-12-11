import { z } from "zod";

// Login may resume the editor, never an arbitrary external callback.
export const loginReturnSchema = z
  .string()
  .max(12000)
  .default("/")
  .refine((value) => {
    if (
      !value.startsWith("/") ||
      value.startsWith("//") ||
      /[\\\r\n]/.test(value)
    )
      return false;
    const url = new URL(value, "https://atlas.invalid");
    return (
      url.origin === "https://atlas.invalid" &&
      url.pathname === "/" &&
      !url.hash
    );
  }, "The sign-in return location must be the editor.");
export function loginReturn(payload: string): string {
  return loginReturnSchema.parse(JSON.parse(payload).returnTo);
}
