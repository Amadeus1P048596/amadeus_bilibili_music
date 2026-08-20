export type OperationId = string;
export type DeviceId = string;
export type DatasetId = string;

export type VersionVector = Readonly<Record<DeviceId, number>>;

/**
 * Generic LWW register address. The application chooses field granularity;
 * this core does not freeze business entity schemas.
 */
export interface SyncRegisterTarget {
  readonly entityType: string;
  readonly entityId: string;
  readonly field: string;
}

export type SyncMutation<Value> =
  | { readonly kind: "set"; readonly value: Value }
  | { readonly kind: "tombstone" };

export interface SyncOperation<Value> {
  readonly operationId: OperationId;
  readonly datasetId: DatasetId;
  readonly deviceId: DeviceId;
  readonly sequence: number;
  readonly logicalTime: number;
  readonly observedVersionVector: VersionVector;
  readonly occurredAt: string;
  readonly target: SyncRegisterTarget;
  readonly mutation: SyncMutation<Value>;
}

/**
 * In-memory protocol shape only. Concrete manifest JSON field encodings remain
 * a v1 schema review item.
 */
export interface SyncManifest<SchemaVersion, SnapshotReference, Integrity> {
  readonly schemaVersion: SchemaVersion;
  readonly datasetId: DatasetId;
  readonly currentSnapshot: SnapshotReference;
  readonly integrity: Integrity;
}

export interface DeviceOperationLog<Value> {
  readonly deviceId: DeviceId;
  readonly operations: readonly SyncOperation<Value>[];
}

export interface SyncSnapshot<Value> {
  readonly datasetId: DatasetId;
  readonly state: SyncReplayState<Value>;
}

export interface AppliedRegister<Value> {
  readonly target: SyncRegisterTarget;
  readonly mutation: SyncMutation<Value>;
  readonly operation: SyncOperation<Value>;
}

export interface SyncReplayState<Value> {
  readonly datasetId: DatasetId;
  readonly registers: ReadonlyMap<string, AppliedRegister<Value>>;
  readonly appliedOperationIds: ReadonlySet<OperationId>;
}

// TODO(sync-protocol): define recovery for the same operationId carrying
// conflicting content after the corrupted-log/quarantine policy is confirmed.
// The pure core assumes an operationId always identifies identical content.

// TODO(sync-protocol): tombstone TTL, log compaction, snapshot retention and
// backup counts stay outside this model until their product questions close.
