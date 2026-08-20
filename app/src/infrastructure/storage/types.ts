export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  | JsonPrimitive
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export interface SnapshotReference {
  readonly revision: number;
  readonly fileName: string;
  readonly sha256: string;
}

export interface ManifestDocument {
  readonly schemaVersion: number;
  readonly datasetId: string;
  readonly currentSnapshot: SnapshotReference | null;
}

export interface SnapshotDocument {
  readonly schemaVersion: number;
  readonly datasetId: string;
  readonly revision: number;
  readonly state: JsonValue;
}

export interface OperationRecord {
  readonly schemaVersion: number;
  readonly operationId: string;
  readonly datasetId: string;
  readonly deviceId: string;
  readonly sequence: number;
  readonly observedVersionVector: Readonly<Record<string, number>>;
  readonly logicalTime: number;
  readonly entityType: string;
  readonly entityId: string;
  readonly semanticOperation: string;
  readonly payload: JsonValue;
  readonly occurredAt: string | null;
}

export interface SyncDirectoryStatus {
  readonly directoryPath: string;
  readonly schemaVersion: number;
  readonly datasetId: string;
  readonly snapshotCount: number;
  readonly operationLogCount: number;
  readonly operationCount: number;
}

export interface AtomicWriteResult {
  readonly relativePath: string;
  readonly sha256: string;
  readonly bytesWritten: number;
}

export interface OperationLogResult {
  readonly relativePath: string;
  readonly operationCount: number;
  readonly appended: boolean;
}

export interface ProtocolFiles {
  readonly directoryPath: string;
  readonly manifest: ManifestDocument;
  readonly snapshots: readonly SnapshotDocument[];
  readonly operations: readonly OperationRecord[];
}

export interface MusicLibraryOpenResult {
  readonly status: SyncDirectoryStatus;
  readonly protocol: ProtocolFiles;
}

export interface RecoverySnapshotReference {
  readonly schemaVersion: number;
  readonly datasetId: string;
  readonly revision: number;
  readonly fileName: string;
  readonly sha256: string;
}

export interface SyncDirectoryRecoveryIssue {
  readonly kind: string;
  readonly relativePath: string | null;
  readonly message: string;
}

export interface SyncDirectoryRecoveryStatus {
  readonly directoryPath: string;
  readonly accessMode: "read_write" | "read_only";
  readonly issue: SyncDirectoryRecoveryIssue | null;
  readonly recoverySnapshots: readonly RecoverySnapshotReference[];
}

export interface SyncDirectoryWatchRegistration {
  readonly watchId: string;
  readonly datasetId: string;
}

export interface SyncProtocolChangedEvent {
  readonly watchId: string;
  readonly datasetId: string;
  readonly kind: "protocol_changed";
}

export type StorageError =
  | { readonly kind: "invalid_path"; readonly message: string }
  | { readonly kind: "dangerous_path"; readonly message: string }
  | { readonly kind: "not_found"; readonly path: string }
  | { readonly kind: "not_directory"; readonly path: string }
  | {
      readonly kind: "permission_denied";
      readonly operation: string;
      readonly path: string;
    }
  | {
      readonly kind: "io";
      readonly operation: string;
      readonly path: string;
      readonly message: string;
    }
  | {
      readonly kind: "corrupt_file";
      readonly relative_path: string;
      readonly line: number | null;
      readonly message: string;
    }
  | {
      readonly kind: "schema_incompatible";
      readonly relative_path: string;
      readonly found: number;
      readonly supported: number;
    }
  | {
      readonly kind: "dataset_mismatch";
      readonly expected: string;
      readonly found: string;
    }
  | {
      readonly kind: "invalid_identifier";
      readonly field: string;
      readonly message: string;
    }
  | {
      readonly kind: "sensitive_data_rejected";
      readonly field_path: string;
      readonly category: string;
    }
  | {
      readonly kind: "operation_conflict";
      readonly operation_id: string;
      readonly message: string;
    }
  | {
      readonly kind: "snapshot_conflict";
      readonly revision: number;
      readonly message: string;
    }
  | {
      readonly kind: "input_budget_exceeded";
      readonly resource: string;
      readonly relative_path: string;
      readonly limit: number;
      readonly actual: number;
    }
  | {
      readonly kind: "read_only_recovery_required";
      readonly reason: string;
      readonly message: string;
    }
  | { readonly kind: "watch_unavailable" }
  | {
      readonly kind: "watch_failed";
      readonly operation: string;
      readonly message: string;
    }
  | { readonly kind: "internal"; readonly message: string };

export type StorageInvoker = (
  command: string,
  args?: Record<string, unknown>,
) => Promise<unknown>;
