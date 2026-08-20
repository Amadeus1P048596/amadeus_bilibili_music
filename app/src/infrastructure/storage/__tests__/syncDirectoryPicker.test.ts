import { describe, expect, it, vi } from "vitest";

import {
  pickSyncDirectory,
  SyncDirectoryPickerContractError,
} from "../syncDirectoryPicker";

describe("pickSyncDirectory", () => {
  it("opens a single-directory picker without inventing defaults", async () => {
    const openDirectory = vi.fn().mockResolvedValue("/Users/demo/Amadeus Sync");

    await expect(pickSyncDirectory(openDirectory)).resolves.toBe(
      "/Users/demo/Amadeus Sync",
    );
    expect(openDirectory).toHaveBeenCalledWith({
      directory: true,
      multiple: false,
    });
  });

  it("returns null when the user cancels", async () => {
    const openDirectory = vi.fn().mockResolvedValue(null);

    await expect(pickSyncDirectory(openDirectory)).resolves.toBeNull();
  });

  it("accepts an absolute Windows directory path", async () => {
    const openDirectory = vi.fn().mockResolvedValue("C:\\Amadeus\\Sync");

    await expect(pickSyncDirectory(openDirectory)).resolves.toBe(
      "C:\\Amadeus\\Sync",
    );
  });

  it("rejects a relative path without echoing it", async () => {
    const marker = "relative-secret-marker";
    const openDirectory = vi.fn().mockResolvedValue(marker);

    const error = await pickSyncDirectory(openDirectory).catch((value) => value);
    expect(error).toBeInstanceOf(SyncDirectoryPickerContractError);
    expect((error as Error).message).not.toContain(marker);
  });

  it("rejects an unexpected multi-selection response", async () => {
    const openDirectory = vi.fn().mockResolvedValue(["/sync-a", "/sync-b"]);

    await expect(pickSyncDirectory(openDirectory)).rejects.toBeInstanceOf(
      SyncDirectoryPickerContractError,
    );
  });
});
