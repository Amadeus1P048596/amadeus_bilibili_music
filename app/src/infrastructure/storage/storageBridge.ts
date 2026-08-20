import { invoke } from "@tauri-apps/api/core";

import { StorageBridgeProtocolError, StorageCommandError } from "./errors";
import {
  guardAtomicWriteResult,
  guardDefaultMusicLibraryDirectory,
  guardMusicLibraryOpenResult,
  guardOperationLogResult,
  guardProtocolFiles,
  guardSyncDirectoryRecoveryStatus,
  guardStorageUnitResult,
  guardSyncDirectoryStatus,
  guardSyncDirectoryWatchRegistration,
  parseStorageError,
} from "./guards";
import type {
  AtomicWriteResult,
  ManifestDocument,
  MusicLibraryOpenResult,
  OperationLogResult,
  OperationRecord,
  ProtocolFiles,
  RecoverySnapshotReference,
  SnapshotDocument,
  StorageInvoker,
  SyncDirectoryRecoveryStatus,
  SyncDirectoryStatus,
  SyncDirectoryWatchRegistration,
} from "./types";

export { StorageBridgeProtocolError, StorageCommandError } from "./errors";
export type * from "./types";

export interface StorageBridge {
  defaultMusicLibraryDirectory(): Promise<string>;
  openDefaultMusicLibrary(
    candidateDatasetId: string,
  ): Promise<MusicLibraryOpenResult>;
  migrateMusicLibraryToDefault(
    sourceDirectoryPath: string,
    expectedDatasetId: string,
  ): Promise<MusicLibraryOpenResult>;
  initializeMusicLibrary(
    directoryPath: string,
    datasetId: string,
  ): Promise<MusicLibraryOpenResult>;
  openMusicLibrary(
    directoryPath: string,
    expectedDatasetId: string,
  ): Promise<MusicLibraryOpenResult>;
  initializeSyncDirectory(
    directoryPath: string,
    datasetId: string,
  ): Promise<SyncDirectoryStatus>;
  validateSyncDirectory(directoryPath: string): Promise<SyncDirectoryStatus>;
  writeManifest(
    directoryPath: string,
    manifest: ManifestDocument,
  ): Promise<AtomicWriteResult>;
  writeSnapshot(
    directoryPath: string,
    snapshot: SnapshotDocument,
  ): Promise<AtomicWriteResult>;
  appendOperation(
    directoryPath: string,
    operation: OperationRecord,
  ): Promise<OperationLogResult>;
  readProtocolFiles(directoryPath: string): Promise<ProtocolFiles>;
  inspectSyncDirectoryRecovery(
    directoryPath: string,
  ): Promise<SyncDirectoryRecoveryStatus>;
  restoreSelectedSnapshot(
    directoryPath: string,
    selected: RecoverySnapshotReference,
  ): Promise<SyncDirectoryRecoveryStatus>;
  startSyncDirectoryWatch(
    directoryPath: string,
  ): Promise<SyncDirectoryWatchRegistration>;
  stopSyncDirectoryWatch(): Promise<void>;
}

const tauriInvoker: StorageInvoker = (command, args) =>
  invoke<unknown>(command, args);

export function createStorageBridge(
  invokeCommand: StorageInvoker = tauriInvoker,
): StorageBridge {
  return {
    async defaultMusicLibraryDirectory() {
      return callStorageCommand(
        invokeCommand,
        "storage_default_music_library_directory",
        {},
        guardDefaultMusicLibraryDirectory,
      );
    },

    async openDefaultMusicLibrary(candidateDatasetId) {
      return callStorageCommand(
        invokeCommand,
        "storage_open_default_music_library",
        { candidateDatasetId },
        guardMusicLibraryOpenResult,
      );
    },

    async migrateMusicLibraryToDefault(
      sourceDirectoryPath,
      expectedDatasetId,
    ) {
      return callStorageCommand(
        invokeCommand,
        "storage_migrate_music_library_to_default",
        { sourceDirectoryPath, expectedDatasetId },
        guardMusicLibraryOpenResult,
      );
    },

    async initializeMusicLibrary(directoryPath, datasetId) {
      return callStorageCommand(
        invokeCommand,
        "storage_initialize_music_library",
        { directoryPath, datasetId },
        guardMusicLibraryOpenResult,
      );
    },

    async openMusicLibrary(directoryPath, expectedDatasetId) {
      return callStorageCommand(
        invokeCommand,
        "storage_open_music_library",
        { directoryPath, expectedDatasetId },
        guardMusicLibraryOpenResult,
      );
    },

    async initializeSyncDirectory(directoryPath, datasetId) {
      return callStorageCommand(
        invokeCommand,
        "storage_initialize_sync_directory",
        { directoryPath, datasetId },
        guardSyncDirectoryStatus,
      );
    },

    async validateSyncDirectory(directoryPath) {
      return callStorageCommand(
        invokeCommand,
        "storage_validate_sync_directory",
        { directoryPath },
        guardSyncDirectoryStatus,
      );
    },

    async writeManifest(directoryPath, manifest) {
      return callStorageCommand(
        invokeCommand,
        "storage_write_manifest",
        { directoryPath, manifest },
        guardAtomicWriteResult,
      );
    },

    async writeSnapshot(directoryPath, snapshot) {
      return callStorageCommand(
        invokeCommand,
        "storage_write_snapshot",
        { directoryPath, snapshot },
        guardAtomicWriteResult,
      );
    },

    async appendOperation(directoryPath, operation) {
      return callStorageCommand(
        invokeCommand,
        "storage_append_operation",
        { directoryPath, operation },
        guardOperationLogResult,
      );
    },

    async readProtocolFiles(directoryPath) {
      return callStorageCommand(
        invokeCommand,
        "storage_read_protocol_files",
        { directoryPath },
        guardProtocolFiles,
      );
    },

    async inspectSyncDirectoryRecovery(directoryPath) {
      return callStorageCommand(
        invokeCommand,
        "storage_inspect_sync_directory_recovery",
        { directoryPath },
        guardSyncDirectoryRecoveryStatus,
      );
    },

    async restoreSelectedSnapshot(directoryPath, selected) {
      return callStorageCommand(
        invokeCommand,
        "storage_restore_selected_snapshot",
        { directoryPath, selected },
        guardSyncDirectoryRecoveryStatus,
      );
    },

    async startSyncDirectoryWatch(directoryPath) {
      return callStorageCommand(
        invokeCommand,
        "storage_start_sync_directory_watch",
        { directoryPath },
        guardSyncDirectoryWatchRegistration,
      );
    },

    async stopSyncDirectoryWatch() {
      return callStorageCommand(
        invokeCommand,
        "storage_stop_sync_directory_watch",
        {},
        guardStorageUnitResult,
      );
    },
  };
}

async function callStorageCommand<Result>(
  invokeCommand: StorageInvoker,
  command: string,
  args: Record<string, unknown>,
  guard: (value: unknown) => Result,
): Promise<Result> {
  let result: unknown;
  try {
    result = await invokeCommand(command, args);
  } catch (error) {
    const storageError = parseStorageError(error);
    if (storageError) {
      throw new StorageCommandError(storageError);
    }
    throw new StorageBridgeProtocolError(
      `Storage command ${command} rejected with an invalid error payload`,
    );
  }
  return guard(result);
}
