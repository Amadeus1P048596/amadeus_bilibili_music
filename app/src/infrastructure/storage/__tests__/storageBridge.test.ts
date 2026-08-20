import { describe, expect, it, vi } from "vitest";

import {
  StorageBridgeProtocolError,
  StorageCommandError,
  createStorageBridge,
} from "../storageBridge";
import type {
  ManifestDocument,
  OperationRecord,
  SnapshotDocument,
} from "../types";

const manifest: ManifestDocument = {
  schemaVersion: 1,
  datasetId: "dataset-a",
  currentSnapshot: null,
};

const snapshot: SnapshotDocument = {
  schemaVersion: 1,
  datasetId: "dataset-a",
  revision: 1,
  state: { schemaVersion: 1 },
};

const operation: OperationRecord = {
  schemaVersion: 1,
  operationId: "device-a-1",
  datasetId: "dataset-a",
  deviceId: "device-a",
  sequence: 1,
  observedVersionVector: { "device-a": 1 },
  logicalTime: 1,
  entityType: "playlist",
  entityId: "playlist-a",
  semanticOperation: "set_name",
  payload: { name: "通勤" },
  occurredAt: null,
};

const openedMusicLibrary = {
  status: {
    directoryPath: "/sync",
    schemaVersion: 1,
    datasetId: "dataset-a",
    snapshotCount: 1,
    operationLogCount: 1,
    operationCount: 1,
  },
  protocol: {
    directoryPath: "/sync",
    manifest,
    snapshots: [snapshot],
    operations: [operation],
  },
};

describe("StorageBridge", () => {
  it("resolves the native default music-library directory", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValue("/Users/demo/Library/Application Support/app.amadeus.music/Amadeus Library");
    const storage = createStorageBridge(invoke);

    await expect(storage.defaultMusicLibraryDirectory()).resolves.toBe(
      "/Users/demo/Library/Application Support/app.amadeus.music/Amadeus Library",
    );
    expect(invoke).toHaveBeenCalledWith(
      "storage_default_music_library_directory",
      {},
    );
  });

  it("rejects a malformed default music-library directory", async () => {
    const storage = createStorageBridge(
      vi.fn().mockResolvedValue("relative/path"),
    );

    await expect(storage.defaultMusicLibraryDirectory()).rejects.toBeInstanceOf(
      StorageBridgeProtocolError,
    );
  });

  it("opens default, migrates, initializes, and opens music libraries in one command each", async () => {
    const invoke = vi.fn().mockResolvedValue(openedMusicLibrary);
    const storage = createStorageBridge(invoke);

    await expect(storage.openDefaultMusicLibrary("candidate-a")).resolves.toEqual(openedMusicLibrary);
    await expect(storage.migrateMusicLibraryToDefault("/Users/demo/Documents/amadeus", "dataset-a")).resolves.toEqual(openedMusicLibrary);
    await expect(storage.initializeMusicLibrary("/sync", "dataset-a")).resolves.toEqual(openedMusicLibrary);
    await expect(storage.openMusicLibrary("/sync", "dataset-a")).resolves.toEqual(openedMusicLibrary);

    expect(invoke.mock.calls).toEqual([
      ["storage_open_default_music_library", { candidateDatasetId: "candidate-a" }],
      ["storage_migrate_music_library_to_default", { sourceDirectoryPath: "/Users/demo/Documents/amadeus", expectedDatasetId: "dataset-a" }],
      ["storage_initialize_music_library", { directoryPath: "/sync", datasetId: "dataset-a" }],
      ["storage_open_music_library", { directoryPath: "/sync", expectedDatasetId: "dataset-a" }],
    ]);
  });

  it("rejects mismatched status and protocol identities from an open command", async () => {
    const storage = createStorageBridge(vi.fn().mockResolvedValue({
      ...openedMusicLibrary,
      protocol: { ...openedMusicLibrary.protocol, directoryPath: "/other" },
    }));

    await expect(storage.openMusicLibrary("/sync", "dataset-a"))
      .rejects.toBeInstanceOf(StorageBridgeProtocolError);
  });

  it("uses the exact Rust command names and camelCase argument shapes", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({
        directoryPath: "/sync",
        schemaVersion: 1,
        datasetId: "dataset-a",
        snapshotCount: 0,
        operationLogCount: 0,
        operationCount: 0,
      })
      .mockResolvedValueOnce({
        relativePath: "manifest.json",
        sha256: "abc",
        bytesWritten: 10,
      })
      .mockResolvedValueOnce({
        relativePath: "snapshots/snapshot-1.json",
        sha256: "def",
        bytesWritten: 20,
      })
      .mockResolvedValueOnce({
        relativePath: "operations/device-a.jsonl",
        operationCount: 1,
        appended: true,
      });
    const storage = createStorageBridge(invoke);

    await storage.initializeSyncDirectory("/sync", "dataset-a");
    await storage.writeManifest("/sync", manifest);
    await storage.writeSnapshot("/sync", snapshot);
    await storage.appendOperation("/sync", operation);

    expect(invoke.mock.calls).toEqual([
      ["storage_initialize_sync_directory", {
        directoryPath: "/sync",
        datasetId: "dataset-a",
      }],
      ["storage_write_manifest", { directoryPath: "/sync", manifest }],
      ["storage_write_snapshot", { directoryPath: "/sync", snapshot }],
      ["storage_append_operation", { directoryPath: "/sync", operation }],
    ]);
  });

  it("guards and returns protocol files from Rust", async () => {
    const invoke = vi.fn().mockResolvedValue({
      directoryPath: "/sync",
      manifest,
      snapshots: [snapshot],
      operations: [operation],
    });
    const storage = createStorageBridge(invoke);

    await expect(storage.readProtocolFiles("/sync")).resolves.toEqual({
      directoryPath: "/sync",
      manifest,
      snapshots: [snapshot],
      operations: [operation],
    });
    expect(invoke).toHaveBeenCalledWith("storage_read_protocol_files", {
      directoryPath: "/sync",
    });
  });

  it("exposes read-only inspection and explicit snapshot recovery commands", async () => {
    const selected = {
      schemaVersion: 1,
      datasetId: "dataset-a",
      revision: 7,
      fileName: "snapshot-7.json",
      sha256: "a".repeat(64),
    };
    const readOnly = {
      directoryPath: "/sync",
      accessMode: "read_only",
      issue: {
        kind: "corrupt_protocol_file",
        relativePath: "manifest.json",
        message: "explicit recovery required",
      },
      recoverySnapshots: [selected],
    };
    const readWrite = {
      directoryPath: "/sync",
      accessMode: "read_write",
      issue: null,
      recoverySnapshots: [selected],
    };
    const invoke = vi.fn()
      .mockResolvedValueOnce(readOnly)
      .mockResolvedValueOnce(readWrite);
    const storage = createStorageBridge(invoke);

    await expect(storage.inspectSyncDirectoryRecovery("/sync")).resolves.toEqual(
      readOnly,
    );
    await expect(storage.restoreSelectedSnapshot("/sync", selected)).resolves.toEqual(
      readWrite,
    );
    expect(invoke.mock.calls).toEqual([
      ["storage_inspect_sync_directory_recovery", { directoryPath: "/sync" }],
      ["storage_restore_selected_snapshot", {
        directoryPath: "/sync",
        selected,
      }],
    ]);
  });

  it("preserves the tagged Rust storage error", async () => {
    const invoke = vi.fn().mockRejectedValue({
      kind: "dataset_mismatch",
      expected: "dataset-a",
      found: "dataset-b",
    });
    const storage = createStorageBridge(invoke);

    const error = await storage.validateSyncDirectory("/sync").catch((value) => value);
    expect(error).toBeInstanceOf(StorageCommandError);
    expect(error.storageError).toEqual({
      kind: "dataset_mismatch",
      expected: "dataset-a",
      found: "dataset-b",
    });
  });

  it("rejects a malformed success payload at the IPC boundary", async () => {
    const invoke = vi.fn().mockResolvedValue({ directoryPath: "/sync" });
    const storage = createStorageBridge(invoke);

    await expect(storage.validateSyncDirectory("/sync")).rejects.toBeInstanceOf(
      StorageBridgeProtocolError,
    );
  });

  it("starts and stops the single native sync directory watcher", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({ watchId: "watch-1", datasetId: "dataset-a" })
      .mockResolvedValueOnce(null);
    const storage = createStorageBridge(invoke);

    await expect(storage.startSyncDirectoryWatch("/sync")).resolves.toEqual({
      watchId: "watch-1",
      datasetId: "dataset-a",
    });
    await expect(storage.stopSyncDirectoryWatch()).resolves.toBeUndefined();
    expect(invoke.mock.calls).toEqual([
      ["storage_start_sync_directory_watch", { directoryPath: "/sync" }],
      ["storage_stop_sync_directory_watch", {}],
    ]);
  });

  it("preserves typed watcher errors and rejects extra error fields", async () => {
    const unavailable = createStorageBridge(
      vi.fn().mockRejectedValue({ kind: "watch_unavailable" }),
    );
    const malformed = createStorageBridge(
      vi.fn().mockRejectedValue({
        kind: "watch_failed",
        operation: "watch_directory",
        message: "failed",
        directoryPath: "/must-not-cross",
      }),
    );

    await expect(
      unavailable.startSyncDirectoryWatch("/sync"),
    ).rejects.toMatchObject({
      storageError: { kind: "watch_unavailable" },
    });
    await expect(malformed.startSyncDirectoryWatch("/sync")).rejects.toBeInstanceOf(
      StorageBridgeProtocolError,
    );
  });

  it("does not retain or echo values from malformed Rust payloads", async () => {
    const secret = "SESSDATA=must-not-cross-the-storage-boundary";
    const malformedError = createStorageBridge(
      vi.fn().mockRejectedValue({
        kind: "sensitive_data_rejected",
        field_path: "payload",
        category: "credential",
        cookie: secret,
      }),
    );
    const malformedSuccess = createStorageBridge(
      vi.fn().mockResolvedValue({
        directoryPath: "/sync",
        cookie: secret,
      }),
    );

    for (const result of [
      await malformedError.validateSyncDirectory("/sync").catch((value) => value),
      await malformedSuccess.validateSyncDirectory("/sync").catch((value) => value),
    ]) {
      expect(result).toBeInstanceOf(StorageBridgeProtocolError);
      expect(result).not.toHaveProperty("payload");
      expect(String(result)).not.toContain(secret);
      expect(JSON.stringify(result)).not.toContain(secret);
    }
  });
});
