/** Browser I/O only. Conversion and model validation stay in shared packages. */
interface PickerType {
  description: string;
  accept: Record<string, string[]>;
}
interface PickerWindow extends Window {
  showOpenFilePicker?: (options: {
    multiple: boolean;
    types: PickerType[];
  }) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: PickerType[];
  }) => Promise<FileSystemFileHandle>;
}
function pickerWindow(): PickerWindow | undefined {
  if (typeof window === "undefined" || !window.isSecureContext) return;
  // Embedded editors use the broadly supported input/download path.
  if (window.self !== window.top) return;
  return window;
}
export function supportsFileSave() {
  return typeof pickerWindow()?.showSaveFilePicker === "function";
}
function cancelled(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
export async function chooseModelFile(
  fallback: () => void,
): Promise<File | undefined> {
  const host = pickerWindow();
  if (!host?.showOpenFilePicker) {
    fallback();
    return;
  }
  let handles: FileSystemFileHandle[];
  try {
    handles = await host.showOpenFilePicker({
      multiple: false,
      types: [
        {
          description: "Architecture models",
          accept: {
            "application/xml": [
              ".xml",
              ".archimate",
              ".xma",
              ".xmam",
              ".bpmn",
              ".bpmn2",
            ],
            "image/svg+xml": [".svg"],
            "image/png": [".png"],
            "application/json": [".json"],
            "application/octet-stream": [".qea", ".qeax"],
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
              [".xlsx"],
            "application/zip": [".zip"],
          },
        },
      ],
    });
  } catch (error) {
    if (cancelled(error)) return;
    throw error;
  }
  return handles[0]?.getFile();
}
export function download(data: BlobPart, mime: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName(name);
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
function safeName(name: string) {
  return name.replace(/[\\/:*?"<>|]/g, "-");
}
/** Invoke directly from a user gesture, before awaiting conversion or workers. */
export async function saveLocalFile(
  name: string,
  mime: string,
  extension: string,
  produce: () => BlobPart | Promise<BlobPart>,
): Promise<boolean> {
  const host = pickerWindow();
  let handle: FileSystemFileHandle | undefined;
  if (host?.showSaveFilePicker) {
    try {
      handle = await host.showSaveFilePicker({
        suggestedName: safeName(name),
        types: [
          {
            description: `${extension.slice(1).toUpperCase()} file`,
            accept: { [mime]: [extension] },
          },
        ],
      });
    } catch (error) {
      if (cancelled(error)) return false;
      throw error;
    }
  }
  // No writable stream is opened until conversion has completed successfully.
  const data = await produce();
  if (!handle) {
    download(data, mime, name);
    return true;
  }
  const writable = await handle.createWritable();
  try {
    await writable.write(new Blob([data], { type: mime }));
    await writable.close();
  } catch (error) {
    // Best effort cleanup; keep the original write/close error for the user.
    await writable.abort().catch(() => undefined);
    throw error;
  }
  return true;
}
