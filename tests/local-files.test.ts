import { afterEach, expect, it, vi } from "vitest";
import { chooseModelFile, saveLocalFile } from "../apps/web/src/local-files";
function browser(overrides = {}) {
  const host = { isSecureContext: true, ...overrides };
  Object.assign(host, { self: host, top: host });
  vi.stubGlobal("window", host);
  return host;
}
afterEach(() => vi.unstubAllGlobals());
it("opens a selected file and preserves its bytes", async () => {
  const file = new File(["model"], "model.xml");
  const picker = vi.fn().mockResolvedValue([{ getFile: async () => file }]);
  browser({ showOpenFilePicker: picker });
  const fallback = vi.fn();
  expect(await chooseModelFile(fallback)).toBe(file);
  expect(fallback).not.toHaveBeenCalled();
  expect(picker).toHaveBeenCalledWith(
    expect.objectContaining({ multiple: false }),
  );
});
it("uses the input fallback for unsupported, insecure and embedded pages", async () => {
  for (const kind of ["unsupported", "insecure", "embedded"]) {
    const host = browser(kind === "insecure" ? { isSecureContext: false } : {});
    if (kind === "embedded") Object.assign(host, { top: {} });
    const fallback = vi.fn();
    await chooseModelFile(fallback);
    expect(fallback).toHaveBeenCalledOnce();
  }
});
it("picker cancellation does not trigger a fallback or conversion", async () => {
  const cancel = vi
    .fn()
    .mockRejectedValue(new DOMException("Cancelled", "AbortError"));
  browser({ showOpenFilePicker: cancel, showSaveFilePicker: cancel });
  const fallback = vi.fn(),
    produce = vi.fn();
  expect(await chooseModelFile(fallback)).toBeUndefined();
  expect(
    await saveLocalFile("x.json", "application/json", ".json", produce),
  ).toBe(false);
  expect(fallback).not.toHaveBeenCalled();
  expect(produce).not.toHaveBeenCalled();
});
it("opens the save picker synchronously, then converts, writes and closes", async () => {
  const order: string[] = [];
  const writable = {
    write: vi.fn(async () => {
      order.push("write");
    }),
    close: vi.fn(async () => {
      order.push("close");
    }),
    abort: vi.fn(),
  };
  const picker = vi.fn(async () => {
    order.push("picker");
    return { createWritable: async () => writable };
  });
  browser({ showSaveFilePicker: picker });
  const result = saveLocalFile(
    "a/b.json",
    "application/json",
    ".json",
    async () => {
      order.push("convert");
      return "{}";
    },
  );
  expect(order).toEqual(["picker"]);
  expect(await result).toBe(true);
  expect(order).toEqual(["picker", "convert", "write", "close"]);
  expect(picker.mock.calls[0]).toEqual([
    expect.objectContaining({ suggestedName: "a-b.json" }),
  ]);
  expect(
    await (writable.write.mock.calls[0] as unknown as [Blob])[0].text(),
  ).toBe("{}");
});
it("does not open a writable stream when conversion fails", async () => {
  const createWritable = vi.fn();
  browser({ showSaveFilePicker: async () => ({ createWritable }) });
  await expect(
    saveLocalFile("x.xml", "application/xml", ".xml", () => {
      throw Error("conversion failed");
    }),
  ).rejects.toThrow("conversion failed");
  expect(createWritable).not.toHaveBeenCalled();
});
it("surfaces permission failures and aborts failed writes without downloading", async () => {
  const denied = new DOMException("Permission denied", "NotAllowedError");
  browser({
    showSaveFilePicker: async () => {
      throw denied;
    },
  });
  await expect(
    saveLocalFile("x.xml", "application/xml", ".xml", () => "xml"),
  ).rejects.toBe(denied);
  const writable = {
    write: vi.fn().mockRejectedValue(Error("disk full")),
    close: vi.fn(),
    abort: vi.fn().mockResolvedValue(undefined),
  };
  browser({
    showSaveFilePicker: async () => ({ createWritable: async () => writable }),
  });
  await expect(
    saveLocalFile("x.xml", "application/xml", ".xml", () => "xml"),
  ).rejects.toThrow("disk full");
  expect(writable.abort).toHaveBeenCalledOnce();
  expect(writable.close).not.toHaveBeenCalled();
});
