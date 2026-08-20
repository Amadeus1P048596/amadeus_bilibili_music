import { StorageBridgeProtocolError } from "./errors";
import type {
  AtomicWriteResult,
  JsonValue,
  ManifestDocument,
  MusicLibraryOpenResult,
  OperationLogResult,
  OperationRecord,
  ProtocolFiles,
  RecoverySnapshotReference,
  SnapshotDocument,
  SnapshotReference,
  StorageError,
  SyncDirectoryRecoveryIssue,
  SyncDirectoryRecoveryStatus,
  SyncDirectoryStatus,
  SyncDirectoryWatchRegistration,
} from "./types";

export function guardSyncDirectoryStatus(
  value: unknown,
): SyncDirectoryStatus {
  const record = recordValue(value, "SyncDirectoryStatus");
  return {
    directoryPath: stringField(record, "directoryPath"),
    schemaVersion: numberField(record, "schemaVersion"),
    datasetId: stringField(record, "datasetId"),
    snapshotCount: numberField(record, "snapshotCount"),
    operationLogCount: numberField(record, "operationLogCount"),
    operationCount: numberField(record, "operationCount"),
  };
}

export function guardDefaultMusicLibraryDirectory(value: unknown): string {
  if (typeof value !== "string" || !isAbsoluteDesktopPath(value)) {
    protocolError(
      "Default music-library directory must be an absolute path",
      value,
    );
  }
  return value;
}

export function guardAtomicWriteResult(value: unknown): AtomicWriteResult {
  const record = recordValue(value, "AtomicWriteResult");
  return {
    relativePath: stringField(record, "relativePath"),
    sha256: stringField(record, "sha256"),
    bytesWritten: numberField(record, "bytesWritten"),
  };
}

export function guardOperationLogResult(value: unknown): OperationLogResult {
  const record = recordValue(value, "OperationLogResult");
  return {
    relativePath: stringField(record, "relativePath"),
    operationCount: numberField(record, "operationCount"),
    appended: booleanField(record, "appended"),
  };
}

export function guardProtocolFiles(value: unknown): ProtocolFiles {
  const record = recordValue(value, "ProtocolFiles");
  return {
    directoryPath: stringField(record, "directoryPath"),
    manifest: guardManifestDocument(record.manifest),
    snapshots: arrayField(record, "snapshots").map(guardSnapshotDocument),
    operations: arrayField(record, "operations").map(guardOperationRecord),
  };
}

export function guardMusicLibraryOpenResult(
  value: unknown,
): MusicLibraryOpenResult {
  const record = exactRecordValue(value, "MusicLibraryOpenResult", [
    "protocol",
    "status",
  ]);
  const status = guardSyncDirectoryStatus(record.status);
  const protocol = guardProtocolFiles(record.protocol);
  if (
    status.directoryPath !== protocol.directoryPath ||
    status.datasetId !== protocol.manifest.datasetId
  ) {
    protocolError("Music-library open result identities must match", value);
  }
  return { status, protocol };
}

export function guardSyncDirectoryRecoveryStatus(
  value: unknown,
): SyncDirectoryRecoveryStatus {
  const record = exactRecordValue(value, "SyncDirectoryRecoveryStatus", [
    "accessMode",
    "directoryPath",
    "issue",
    "recoverySnapshots",
  ]);
  const accessMode = stringField(record, "accessMode");
  if (accessMode !== "read_write" && accessMode !== "read_only") {
    protocolError("accessMode must be read_write or read_only", value);
  }
  return {
    directoryPath: stringField(record, "directoryPath"),
    accessMode,
    issue: record.issue === null
      ? null
      : guardSyncDirectoryRecoveryIssue(record.issue),
    recoverySnapshots: arrayField(record, "recoverySnapshots").map(
      guardRecoverySnapshotReference,
    ),
  };
}

function guardSyncDirectoryRecoveryIssue(
  value: unknown,
): SyncDirectoryRecoveryIssue {
  const record = exactRecordValue(value, "SyncDirectoryRecoveryIssue", [
    "kind",
    "message",
    "relativePath",
  ]);
  return {
    kind: nonEmptyStringField(record, "kind"),
    relativePath: nullableStringField(record, "relativePath"),
    message: nonEmptyStringField(record, "message"),
  };
}

function guardRecoverySnapshotReference(
  value: unknown,
): RecoverySnapshotReference {
  const record = exactRecordValue(value, "RecoverySnapshotReference", [
    "datasetId",
    "fileName",
    "revision",
    "schemaVersion",
    "sha256",
  ]);
  return {
    schemaVersion: numberField(record, "schemaVersion"),
    datasetId: nonEmptyStringField(record, "datasetId"),
    revision: numberField(record, "revision"),
    fileName: nonEmptyStringField(record, "fileName"),
    sha256: nonEmptyStringField(record, "sha256"),
  };
}

export function guardSyncDirectoryWatchRegistration(
  value: unknown,
): SyncDirectoryWatchRegistration {
  const record = exactRecordValue(
    value,
    "SyncDirectoryWatchRegistration",
    ["datasetId", "watchId"],
  );
  return {
    watchId: nonEmptyStringField(record, "watchId"),
    datasetId: nonEmptyStringField(record, "datasetId"),
  };
}

export function guardStorageUnitResult(value: unknown): void {
  if (value !== null) {
    protocolError("Storage unit command must return null", value);
  }
}

export function guardManifestDocument(value: unknown): ManifestDocument {
  const record = recordValue(value, "ManifestDocument");
  return {
    schemaVersion: numberField(record, "schemaVersion"),
    datasetId: stringField(record, "datasetId"),
    currentSnapshot:
      record.currentSnapshot === null
        ? null
        : guardSnapshotReference(record.currentSnapshot),
  };
}

export function guardSnapshotDocument(value: unknown): SnapshotDocument {
  const record = recordValue(value, "SnapshotDocument");
  return {
    schemaVersion: numberField(record, "schemaVersion"),
    datasetId: stringField(record, "datasetId"),
    revision: numberField(record, "revision"),
    state: jsonField(record, "state"),
  };
}

export function guardOperationRecord(value: unknown): OperationRecord {
  const record = recordValue(value, "OperationRecord");
  const vector = recordValue(
    record.observedVersionVector,
    "OperationRecord.observedVersionVector",
  );
  const observedVersionVector: Record<string, number> = {};
  for (const [deviceId, sequence] of Object.entries(vector)) {
    if (!isUnsignedInteger(sequence)) {
      protocolError(
        `OperationRecord.observedVersionVector.${deviceId} must be a number`,
        value,
      );
    }
    observedVersionVector[deviceId] = sequence;
  }

  return {
    schemaVersion: numberField(record, "schemaVersion"),
    operationId: stringField(record, "operationId"),
    datasetId: stringField(record, "datasetId"),
    deviceId: stringField(record, "deviceId"),
    sequence: numberField(record, "sequence"),
    observedVersionVector,
    logicalTime: numberField(record, "logicalTime"),
    entityType: stringField(record, "entityType"),
    entityId: stringField(record, "entityId"),
    semanticOperation: stringField(record, "semanticOperation"),
    payload: jsonField(record, "payload"),
    occurredAt: nullableStringField(record, "occurredAt"),
  };
}

export function parseStorageError(value: unknown): StorageError | undefined {
  if (!isRecord(value) || typeof value.kind !== "string") {
    return undefined;
  }

  switch (value.kind) {
    case "invalid_path":
    case "dangerous_path":
    case "internal":
      return hasExactStringFields(value, ["message"])
        ? value as StorageError
        : undefined;
    case "not_found":
    case "not_directory":
      return hasExactStringFields(value, ["path"])
        ? value as StorageError
        : undefined;
    case "permission_denied":
      return hasExactStringFields(value, ["operation", "path"])
        ? value as StorageError
        : undefined;
    case "io":
      return hasExactStringFields(value, ["operation", "path", "message"])
        ? value as StorageError
        : undefined;
    case "corrupt_file":
      return hasExactStringFields(
        value,
        ["relative_path", "message"],
        ["line"],
      ) &&
        (value.line === null || isUnsignedInteger(value.line))
        ? value as StorageError
        : undefined;
    case "schema_incompatible":
      return hasExactStringFields(
        value,
        ["relative_path"],
        ["found", "supported"],
      ) &&
        isUnsignedInteger(value.found) &&
        isUnsignedInteger(value.supported)
        ? value as StorageError
        : undefined;
    case "dataset_mismatch":
      return hasExactStringFields(value, ["expected", "found"])
        ? value as StorageError
        : undefined;
    case "invalid_identifier":
      return hasExactStringFields(value, ["field", "message"])
        ? value as StorageError
        : undefined;
    case "sensitive_data_rejected":
      return hasExactStringFields(value, ["field_path", "category"])
        ? value as StorageError
        : undefined;
    case "operation_conflict":
      return hasExactStringFields(value, ["operation_id", "message"])
        ? value as StorageError
        : undefined;
    case "snapshot_conflict":
      return isUnsignedInteger(value.revision) &&
        hasExactStringFields(value, ["message"], ["revision"])
        ? value as StorageError
        : undefined;
    case "input_budget_exceeded":
      return hasExactStringFields(
        value,
        ["relative_path", "resource"],
        ["actual", "limit"],
      ) && isUnsignedInteger(value.actual) && isUnsignedInteger(value.limit)
        ? value as StorageError
        : undefined;
    case "read_only_recovery_required":
      return hasExactStringFields(value, ["message", "reason"])
        ? value as StorageError
        : undefined;
    case "watch_unavailable":
      return hasExactKeys(value, ["kind"])
        ? { kind: "watch_unavailable" }
        : undefined;
    case "watch_failed": {
      if (!hasExactKeys(value, ["kind", "message", "operation"])) {
        return undefined;
      }
      const operation = value.operation;
      const message = value.message;
      if (typeof operation !== "string" || typeof message !== "string") {
        return undefined;
      }
      return { kind: "watch_failed", operation, message };
    }
    default:
      return undefined;
  }
}

function guardSnapshotReference(value: unknown): SnapshotReference {
  const record = recordValue(value, "SnapshotReference");
  return {
    revision: numberField(record, "revision"),
    fileName: stringField(record, "fileName"),
    sha256: stringField(record, "sha256"),
  };
}

function recordValue(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    protocolError(`${label} must be an object`, value);
  }
  return value;
}

function exactRecordValue(
  value: unknown,
  label: string,
  expectedKeys: readonly string[],
): Record<string, unknown> {
  const record = recordValue(value, label);
  if (!hasExactKeys(record, expectedKeys)) {
    protocolError(`${label} has an invalid field set`, value);
  }
  return record;
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string") {
    protocolError(`${key} must be a string`, record);
  }
  return value;
}

function nonEmptyStringField(
  record: Record<string, unknown>,
  key: string,
): string {
  const value = stringField(record, key);
  if (!value || value.length > 512 || [...value].some(isControlCharacter)) {
    protocolError(`${key} must be a bounded non-empty string`, record);
  }
  return value;
}

function nullableStringField(
  record: Record<string, unknown>,
  key: string,
): string | null {
  const value = record[key];
  if (value !== null && typeof value !== "string") {
    protocolError(`${key} must be a string or null`, record);
  }
  return value;
}

function numberField(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (!isUnsignedInteger(value)) {
    protocolError(`${key} must be an unsigned integer`, record);
  }
  return value;
}

function booleanField(record: Record<string, unknown>, key: string): boolean {
  const value = record[key];
  if (typeof value !== "boolean") {
    protocolError(`${key} must be a boolean`, record);
  }
  return value;
}

function arrayField(
  record: Record<string, unknown>,
  key: string,
): readonly unknown[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    protocolError(`${key} must be an array`, record);
  }
  return value;
}

function jsonField(record: Record<string, unknown>, key: string): JsonValue {
  const value = record[key];
  if (!isJsonValue(value)) {
    protocolError(`${key} must be valid JSON`, record);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isJsonNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isUnsignedInteger(value: unknown): value is number {
  return isJsonNumber(value) && Number.isInteger(value) && value >= 0;
}

function isJsonValue(value: unknown): value is JsonValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    isJsonNumber(value)
  ) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every(isJsonValue);
  }
  return isRecord(value) && Object.values(value).every(isJsonValue);
}

function hasExactStringFields(
  record: Record<string, unknown>,
  stringFields: readonly string[],
  otherFields: readonly string[] = [],
): boolean {
  return hasExactKeys(record, ["kind", ...stringFields, ...otherFields]) &&
    stringFields.every((key) => typeof record[key] === "string");
}

function hasExactKeys(
  record: Record<string, unknown>,
  expectedKeys: readonly string[],
): boolean {
  const actual = Object.keys(record).sort();
  const expected = [...expectedKeys].sort();
  return (
    actual.length === expected.length &&
    actual.every((key, index) => key === expected[index])
  );
}

function isControlCharacter(character: string): boolean {
  return character.charCodeAt(0) <= 31 || character.charCodeAt(0) === 127;
}

function isAbsoluteDesktopPath(path: string): boolean {
  return (
    path.startsWith("/") ||
    /^[A-Za-z]:[\\/]/.test(path) ||
    path.startsWith("\\\\")
  );
}

function protocolError(message: string, _payload: unknown): never {
  throw new StorageBridgeProtocolError(message);
}
