import {
  assertMusicLibraryOperation,
  MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
  type MusicLibraryOperation,
  type MusicLibraryRegisterValue,
} from "./musicLibraryOperation";
import type { SyncReplayState, VersionVector } from "./protocol";
import { createEmptySyncState, replayOperations } from "./replay";

const SNAPSHOT_KIND = "music_library_lww" as const;

export interface MusicLibrarySyncSnapshotV1 {
  readonly kind: typeof SNAPSHOT_KIND;
  readonly schemaVersion: typeof MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION;
  readonly likedPlaylistId: string;
  readonly versionVector: VersionVector;
  readonly maxLogicalTime: number;
  readonly registerOperations: readonly MusicLibraryOperation[];
  readonly appliedOperationIds: readonly string[];
}

export interface RestoredMusicLibrarySyncSnapshot {
  readonly likedPlaylistId: string;
  readonly versionVector: VersionVector;
  readonly maxLogicalTime: number;
  readonly replayState: SyncReplayState<MusicLibraryRegisterValue>;
}

export class LegacyMusicLibrarySnapshotUnsupportedError extends Error {
  constructor() {
    super(
      "Legacy aggregate-only music-library snapshot cannot preserve LWW winner metadata",
    );
    this.name = "LegacyMusicLibrarySnapshotUnsupportedError";
  }
}

export class MusicLibrarySyncSnapshotValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MusicLibrarySyncSnapshotValidationError";
  }
}

export function serializeMusicLibrarySyncSnapshotV1(input: {
  readonly replayState: SyncReplayState<MusicLibraryRegisterValue>;
  readonly likedPlaylistId: string;
  readonly versionVector: VersionVector;
  readonly maxLogicalTime: number;
}): MusicLibrarySyncSnapshotV1 {
  const registerOperations = [...input.replayState.registers.values()]
    .map(({ operation }) => {
      assertMusicLibraryOperation(operation);
      return operation;
    })
    .sort((left, right) => compareText(registerKey(left), registerKey(right)));
  return {
    kind: SNAPSHOT_KIND,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    likedPlaylistId: input.likedPlaylistId,
    versionVector: sortedVersionVector(input.versionVector),
    maxLogicalTime: input.maxLogicalTime,
    registerOperations,
    appliedOperationIds: [...input.replayState.appliedOperationIds].sort(),
  };
}

export function deserializeMusicLibrarySyncSnapshotV1(
  value: unknown,
  datasetId: string,
): RestoredMusicLibrarySyncSnapshot {
  const snapshot = expectRecord(value, "snapshot state");
  if (snapshot.kind !== SNAPSHOT_KIND) {
    if (
      !("kind" in snapshot) &&
      "schemaVersion" in snapshot &&
      "tracks" in snapshot &&
      "playlists" in snapshot
    ) {
      throw new LegacyMusicLibrarySnapshotUnsupportedError();
    }
    invalid("snapshot kind is not music_library_lww");
  }
  assertExactKeys(snapshot, [
    "kind",
    "schemaVersion",
    "likedPlaylistId",
    "versionVector",
    "maxLogicalTime",
    "registerOperations",
    "appliedOperationIds",
  ]);
  if (snapshot.schemaVersion !== MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION) {
    invalid("snapshot schemaVersion must be 1");
  }
  const likedPlaylistId = expectNonEmptyString(
    snapshot.likedPlaylistId,
    "likedPlaylistId",
  );
  const versionVector = parseVersionVector(snapshot.versionVector);
  const maxLogicalTime = expectSafeInteger(
    snapshot.maxLogicalTime,
    "maxLogicalTime",
  );
  if (!Array.isArray(snapshot.registerOperations)) {
    invalid("registerOperations must be an array");
  }
  const registerOperations = snapshot.registerOperations.map((operation) => {
    assertMusicLibraryOperation(operation);
    if (operation.datasetId !== datasetId) {
      invalid("register operation dataset does not match snapshot dataset");
    }
    return operation;
  });
  const targetKeys = registerOperations.map(registerKey);
  if (new Set(targetKeys).size !== targetKeys.length) {
    invalid("snapshot contains multiple winners for one register");
  }
  if (!Array.isArray(snapshot.appliedOperationIds)) {
    invalid("appliedOperationIds must be an array");
  }
  const appliedOperationIds = snapshot.appliedOperationIds.map((operationId) =>
    expectNonEmptyString(operationId, "appliedOperationId"),
  );
  if (new Set(appliedOperationIds).size !== appliedOperationIds.length) {
    invalid("appliedOperationIds contains duplicates");
  }
  const appliedIds = new Set(appliedOperationIds);
  for (const operation of registerOperations) {
    if (!appliedIds.has(operation.operationId)) {
      invalid("register winner is missing from appliedOperationIds");
    }
    if ((versionVector[operation.deviceId] ?? 0) < operation.sequence) {
      invalid("versionVector is behind a register winner");
    }
    if (maxLogicalTime < operation.logicalTime) {
      invalid("maxLogicalTime is behind a register winner");
    }
  }

  const winners = replayOperations<MusicLibraryRegisterValue>(
    createEmptySyncState(datasetId),
    registerOperations,
  );
  return {
    likedPlaylistId,
    versionVector,
    maxLogicalTime,
    replayState: {
      ...winners,
      appliedOperationIds: appliedIds,
    },
  };
}

function registerKey(operation: MusicLibraryOperation): string {
  return JSON.stringify([
    operation.target.entityType,
    operation.target.entityId,
    operation.target.field,
  ]);
}

function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function sortedVersionVector(vector: VersionVector): VersionVector {
  return Object.fromEntries(
    Object.entries(vector).sort(([left], [right]) =>
      left === right ? 0 : left < right ? -1 : 1,
    ),
  );
}

function parseVersionVector(value: unknown): VersionVector {
  const record = expectRecord(value, "versionVector");
  return Object.fromEntries(
    Object.entries(record).map(([deviceId, sequence]) => [
      expectDeviceId(deviceId),
      expectSafeInteger(sequence, "versionVector sequence"),
    ]),
  );
}

function expectDeviceId(value: string): string {
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(value)) {
    invalid("versionVector deviceId is invalid");
  }
  return value;
}

function expectRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalid(`${path} must be an object`);
  }
  return value as Record<string, unknown>;
}

function assertExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
): void {
  const actual = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  if (
    actual.length !== sortedExpected.length ||
    actual.some((key, index) => key !== sortedExpected[index])
  ) {
    invalid("snapshot state contains unsupported fields");
  }
}

function expectNonEmptyString(value: unknown, path: string): string {
  if (typeof value !== "string" || !value) invalid(`${path} must be non-empty`);
  return value as string;
}

function expectSafeInteger(value: unknown, path: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    invalid(`${path} must be a non-negative safe integer`);
  }
  return value as number;
}

function invalid(message: string): never {
  throw new MusicLibrarySyncSnapshotValidationError(message);
}
