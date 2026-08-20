import { open } from "@tauri-apps/plugin-dialog";

export interface SingleDirectoryDialogOptions {
  readonly directory: true;
  readonly multiple: false;
}

export type OpenDirectoryDialog = (
  options: SingleDirectoryDialogOptions,
) => Promise<unknown>;

const nativeOpenDirectoryDialog: OpenDirectoryDialog = (options) => open(options);

export class SyncDirectoryPickerContractError extends Error {
  readonly kind = "sync_directory_picker_contract";

  constructor() {
    super("The native directory picker returned an invalid path");
    this.name = "SyncDirectoryPickerContractError";
  }
}

export async function pickSyncDirectory(
  openDirectoryDialog: OpenDirectoryDialog = nativeOpenDirectoryDialog,
): Promise<string | null> {
  const selected = await openDirectoryDialog({
    directory: true,
    multiple: false,
  });
  if (selected === null) {
    return null;
  }
  if (typeof selected !== "string" || !isAbsoluteDesktopPath(selected)) {
    throw new SyncDirectoryPickerContractError();
  }
  return selected;
}

function isAbsoluteDesktopPath(path: string): boolean {
  return (
    path.startsWith("/") ||
    /^[A-Za-z]:[\\/]/.test(path) ||
    path.startsWith("\\\\")
  );
}
