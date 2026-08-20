import {
  createMusicLibraryAggregate,
  type MusicLibraryAggregate,
} from "./musicLibraryAggregate";
import type { CompletedMusicLibraryOperationBatch } from "./musicLibraryOperationBatch";
import { serializeMusicLibraryAggregateV1 } from "./musicLibrarySchemaV1";
import {
  musicLibraryOperationFromRecord,
  musicLibraryOperationToRecord,
} from "../infrastructure/storage/musicLibraryOperationRecord";
import type {
  SyncDeviceState,
  SyncDeviceStatePreference,
} from "../infrastructure/storage/syncDeviceStatePreference";
import type {
  JsonValue,
  MusicLibraryOpenResult,
  StorageBridge,
  SyncDirectoryStatus,
} from "../infrastructure/storage/storageBridge";
import type {
  SyncDirectoryConfiguration,
  SyncDirectoryPreference,
} from "../infrastructure/storage/syncDirectoryPreference";
import {
  MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
  type MusicLibraryRegisterValue,
} from "../sync/musicLibraryOperation";
import {
  replayMusicLibraryOperations,
} from "../sync/musicLibraryProjection";
import {
  deserializeMusicLibrarySyncSnapshotV1,
  serializeMusicLibrarySyncSnapshotV1,
} from "../sync/musicLibrarySyncSnapshot";
import type { SyncReplayState, VersionVector } from "../sync/protocol";
import { createEmptySyncState } from "../sync/replay";

const LIKED_PLAYLIST_ID = "liked";

export interface PersistedMusicLibrarySession {
  readonly configuration: SyncDirectoryConfiguration;
  readonly directoryStatus: SyncDirectoryStatus;
  /** Highest snapshot revision observed, including an orphaned failed write. */
  readonly revision: number;
  readonly likedPlaylistId: string;
  readonly replayState: SyncReplayState<MusicLibraryRegisterValue>;
  readonly deviceState: SyncDeviceState;
  readonly aggregate: MusicLibraryAggregate;
}

export type MusicLibraryStartup =
  | {
      readonly kind: "unconfigured";
      readonly aggregate: MusicLibraryAggregate;
    }
  | {
      readonly kind: "ready";
      readonly session: PersistedMusicLibrarySession;
    };

export type MusicLibraryRefreshResult =
  | {
      readonly kind: "refreshed";
      readonly session: PersistedMusicLibrarySession;
    }
  | {
      readonly kind: "read_failed";
      readonly session: PersistedMusicLibrarySession;
      readonly safeError: "同步目录刷新失败，已保留当前音乐库。";
    };

export class MusicLibraryPersistenceWriteError extends Error {
  readonly originalError: unknown;
  readonly recoveredSession?: PersistedMusicLibrarySession;

  constructor(
    originalError: unknown,
    recoveredSession?: PersistedMusicLibrarySession,
  ) {
    super(
      recoveredSession
        ? "Music-library persistence failed; durable state was reloaded"
        : "Music-library persistence failed and durable state could not be reloaded",
    );
    this.name = "MusicLibraryPersistenceWriteError";
    this.originalError = originalError;
    this.recoveredSession = recoveredSession;
  }
}

export class MusicLibraryOperationBatchMismatchError extends Error {
  constructor() {
    super("Music-library operations do not project to the requested aggregate");
    this.name = "MusicLibraryOperationBatchMismatchError";
  }
}

export async function loadConfiguredMusicLibrary(
  storage: StorageBridge,
  preference: SyncDirectoryPreference,
  devicePreference: SyncDeviceStatePreference,
): Promise<MusicLibraryStartup> {
  const configuration = preference.read();
  if (!configuration) {
    return {
      kind: "unconfigured",
      aggregate: createMusicLibraryAggregate(LIKED_PLAYLIST_ID),
    };
  }
  return {
    kind: "ready",
    session: await readConfiguredSession(
      storage,
      configuration,
      devicePreference,
      true,
    ),
  };
}

export async function loadOrInitializeDefaultMusicLibrary(
  storage: StorageBridge,
  preference: SyncDirectoryPreference,
  devicePreference: SyncDeviceStatePreference,
  createDatasetId: () => string = () => crypto.randomUUID(),
): Promise<MusicLibraryStartup> {
  const configuration = preference.read();
  if (configuration && isDocumentsLocation(configuration.directoryPath)) {
    return {
      kind: "ready",
      session: await migrateMusicLibraryToDefaultLocation(
        storage,
        preference,
        devicePreference,
        configuration,
      ),
    };
  }
  if (configuration) {
    return loadConfiguredMusicLibrary(storage, preference, devicePreference);
  }

  const opened = await storage.openDefaultMusicLibrary(createDatasetId());
  const resolvedConfiguration = {
    directoryPath: opened.status.directoryPath,
    datasetId: opened.status.datasetId,
  };
  const session = await sessionFromOpenedMusicLibrary(
    storage,
    resolvedConfiguration,
    devicePreference,
    opened,
    true,
  );
  preference.write(resolvedConfiguration);
  return {
    kind: "ready",
    session,
  };
}

export async function configureMusicLibraryDirectory(
  storage: StorageBridge,
  preference: SyncDirectoryPreference,
  devicePreference: SyncDeviceStatePreference,
  configuration: SyncDirectoryConfiguration,
): Promise<PersistedMusicLibrarySession> {
  const opened = await storage.initializeMusicLibrary(
    configuration.directoryPath,
    configuration.datasetId,
  );
  const resolvedConfiguration = {
    directoryPath: opened.status.directoryPath,
    datasetId: opened.status.datasetId,
  };
  const session = await sessionFromOpenedMusicLibrary(
    storage,
    resolvedConfiguration,
    devicePreference,
    opened,
    true,
  );
  preference.write(resolvedConfiguration);
  return session;
}

export async function migrateMusicLibraryToDefaultLocation(
  storage: StorageBridge,
  preference: SyncDirectoryPreference,
  devicePreference: SyncDeviceStatePreference,
  currentConfiguration: SyncDirectoryConfiguration,
): Promise<PersistedMusicLibrarySession> {
  const opened = await storage.migrateMusicLibraryToDefault(
    currentConfiguration.directoryPath,
    currentConfiguration.datasetId,
  );
  const configuration = {
    directoryPath: opened.status.directoryPath,
    datasetId: opened.status.datasetId,
  };
  const session = await sessionFromOpenedMusicLibrary(
    storage,
    configuration,
    devicePreference,
    opened,
    false,
  );
  preference.write(configuration);
  return session;
}

function isDocumentsLocation(directoryPath: string): boolean {
  return directoryPath.replace(/\\/g, "/").split("/").includes("Documents");
}

export async function refreshPersistedMusicLibrarySession(
  storage: StorageBridge,
  devicePreference: SyncDeviceStatePreference,
  currentSession: PersistedMusicLibrarySession,
): Promise<MusicLibraryRefreshResult> {
  try {
    return {
      kind: "refreshed",
      session: await readConfiguredSession(
        storage,
        currentSession.configuration,
        devicePreference,
        false,
      ),
    };
  } catch {
    return {
      kind: "read_failed",
      session: currentSession,
      safeError: "同步目录刷新失败，已保留当前音乐库。",
    };
  }
}

export async function persistMusicLibraryAggregate(
  storage: StorageBridge,
  devicePreference: SyncDeviceStatePreference,
  session: PersistedMusicLibrarySession,
  aggregate: MusicLibraryAggregate,
  batch: CompletedMusicLibraryOperationBatch,
): Promise<PersistedMusicLibrarySession> {
  assertBatchBelongsToSession(session, batch);
  const projected = replayMusicLibraryOperations(
    session.replayState,
    batch.operations,
    session.likedPlaylistId,
  );
  if (!aggregatesEqual(projected.aggregate, aggregate)) {
    throw new MusicLibraryOperationBatchMismatchError();
  }

  // The device log and snapshot are separate atomic files, not one atomic
  // transaction. Log first: if snapshot publication fails, startup replays the
  // durable operations over the previous winner snapshot.
  try {
    for (const operation of batch.operations) {
      await storage.appendOperation(
        session.configuration.directoryPath,
        musicLibraryOperationToRecord(operation),
      );
    }

    const revision = session.revision + 1;
    const nextSession: PersistedMusicLibrarySession = {
      ...session,
      revision,
      replayState: projected.replayState,
      deviceState: batch.deviceState,
      aggregate: projected.aggregate,
    };
    await storage.writeSnapshot(session.configuration.directoryPath, {
      schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
      datasetId: session.configuration.datasetId,
      revision,
      state: snapshotStateToJson(nextSession),
    });
    try {
      devicePreference.write(batch.deviceState);
    } catch (error) {
      throw new MusicLibraryPersistenceWriteError(error, nextSession);
    }
    return nextSession;
  } catch (error) {
    if (error instanceof MusicLibraryPersistenceWriteError) throw error;
    const recoveredSession = await recoverDurableSession(
      storage,
      session.configuration,
      devicePreference,
    );
    throw new MusicLibraryPersistenceWriteError(error, recoveredSession);
  }
}

async function readConfiguredSession(
  storage: StorageBridge,
  configuration: SyncDirectoryConfiguration,
  devicePreference: SyncDeviceStatePreference,
  initializeMissingSnapshot: boolean,
): Promise<PersistedMusicLibrarySession> {
  const opened = await storage.openMusicLibrary(
    configuration.directoryPath,
    configuration.datasetId,
  );
  return sessionFromOpenedMusicLibrary(
    storage,
    configuration,
    devicePreference,
    opened,
    initializeMissingSnapshot,
  );
}

async function sessionFromOpenedMusicLibrary(
  storage: StorageBridge,
  configuration: SyncDirectoryConfiguration,
  devicePreference: SyncDeviceStatePreference,
  opened: MusicLibraryOpenResult,
  initializeMissingSnapshot: boolean,
): Promise<PersistedMusicLibrarySession> {
  const directoryStatus = opened.status;
  const protocol = opened.protocol;
  const highestRevision = protocol.snapshots.reduce(
    (highest, snapshot) => Math.max(highest, snapshot.revision),
    0,
  );

  let likedPlaylistId = LIKED_PLAYLIST_ID;
  let replayState = createEmptySyncState<MusicLibraryRegisterValue>(
    configuration.datasetId,
  );
  let versionVector: VersionVector = {};
  let maxLogicalTime = 0;
  const currentReference = protocol.manifest.currentSnapshot;
  if (currentReference) {
    const snapshot = protocol.snapshots.find(
      ({ revision }) => revision === currentReference.revision,
    );
    if (!snapshot) {
      throw new Error(
        `Current music-library snapshot revision ${currentReference.revision} was not returned by storage`,
      );
    }
    const restored = deserializeMusicLibrarySyncSnapshotV1(
      snapshot.state,
      configuration.datasetId,
    );
    likedPlaylistId = restored.likedPlaylistId;
    replayState = restored.replayState;
    versionVector = restored.versionVector;
    maxLogicalTime = restored.maxLogicalTime;
  }

  const operations = protocol.operations.map(musicLibraryOperationFromRecord);
  const replayed = replayMusicLibraryOperations(
    replayState,
    operations,
    likedPlaylistId,
  );
  for (const operation of operations) {
    versionVector = mergeVersionVectors(
      versionVector,
      operation.observedVersionVector,
      { [operation.deviceId]: operation.sequence },
    );
    maxLogicalTime = Math.max(maxLogicalTime, operation.logicalTime);
  }
  const storedDeviceState = devicePreference.read();
  const deviceId = storedDeviceState?.deviceId ?? crypto.randomUUID();
  const storedForDataset =
    storedDeviceState?.datasetId === configuration.datasetId
      ? storedDeviceState
      : undefined;
  versionVector = mergeVersionVectors(
    versionVector,
    storedForDataset?.versionVector ?? {},
  );
  const deviceState: SyncDeviceState = {
    deviceId,
    datasetId: configuration.datasetId,
    sequence: Math.max(
      storedForDataset?.sequence ?? 0,
      versionVector[deviceId] ?? 0,
    ),
    logicalTime: Math.max(
      storedForDataset?.logicalTime ?? 0,
      maxLogicalTime,
    ),
    versionVector,
  };
  devicePreference.write(deviceState);

  let session: PersistedMusicLibrarySession = {
    configuration,
    directoryStatus,
    revision: highestRevision,
    likedPlaylistId,
    replayState: replayed.replayState,
    deviceState,
    aggregate: replayed.aggregate,
  };
  if (!currentReference && initializeMissingSnapshot) {
    const revision = highestRevision + 1;
    session = { ...session, revision };
    await storage.writeSnapshot(configuration.directoryPath, {
      schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
      datasetId: configuration.datasetId,
      revision,
      state: snapshotStateToJson(session),
    });
  }
  return session;
}

async function recoverDurableSession(
  storage: StorageBridge,
  configuration: SyncDirectoryConfiguration,
  devicePreference: SyncDeviceStatePreference,
): Promise<PersistedMusicLibrarySession | undefined> {
  try {
    return await readConfiguredSession(
      storage,
      configuration,
      devicePreference,
      false,
    );
  } catch {
    return undefined;
  }
}

function snapshotStateToJson(
  session: PersistedMusicLibrarySession,
): JsonValue {
  return JSON.parse(
    JSON.stringify(
      serializeMusicLibrarySyncSnapshotV1({
        replayState: session.replayState,
        likedPlaylistId: session.likedPlaylistId,
        versionVector: session.deviceState.versionVector,
        maxLogicalTime: session.deviceState.logicalTime,
      }),
    ),
  ) as JsonValue;
}

function assertBatchBelongsToSession(
  session: PersistedMusicLibrarySession,
  batch: CompletedMusicLibraryOperationBatch,
): void {
  if (
    batch.deviceState.deviceId !== session.deviceState.deviceId ||
    batch.deviceState.datasetId !== session.configuration.datasetId ||
    batch.operations.some(
      (operation) =>
        operation.deviceId !== session.deviceState.deviceId ||
        operation.datasetId !== session.configuration.datasetId,
    )
  ) {
    throw new MusicLibraryOperationBatchMismatchError();
  }
}

function aggregatesEqual(
  left: MusicLibraryAggregate,
  right: MusicLibraryAggregate,
): boolean {
  return (
    serializeMusicLibraryAggregateV1(canonicalAggregate(left)) ===
    serializeMusicLibraryAggregateV1(canonicalAggregate(right))
  );
}

function canonicalAggregate(
  aggregate: MusicLibraryAggregate,
): MusicLibraryAggregate {
  const playlistOrder = new Map(
    [...aggregate.library.playlists]
      .sort((left, right) => {
        if (left.kind !== right.kind) return left.kind === "liked" ? -1 : 1;
        return compareText(left.id, right.id);
      })
      .map((playlist, index) => [playlist.id, index]),
  );
  const entryOrder = new Map(
    aggregate.library.entries.map((entry, index) => [entry.id, index]),
  );
  return {
    tracks: [...aggregate.tracks].sort((left, right) =>
      compareText(left.id, right.id),
    ),
    library: {
      playlists: [...aggregate.library.playlists].sort(
        (left, right) =>
          (playlistOrder.get(left.id) ?? 0) -
          (playlistOrder.get(right.id) ?? 0),
      ),
      entries: [...aggregate.library.entries].sort((left, right) => {
        const playlistComparison =
          (playlistOrder.get(left.playlistId) ?? 0) -
          (playlistOrder.get(right.playlistId) ?? 0);
        return playlistComparison !== 0
          ? playlistComparison
          : (entryOrder.get(left.id) ?? 0) - (entryOrder.get(right.id) ?? 0);
      }),
    },
    recommendationBlocklist: {
      blockedTrackIds: [
        ...aggregate.recommendationBlocklist.blockedTrackIds,
      ].sort(compareText),
    },
    recommendationExclusions: [...(aggregate.recommendationExclusions ?? [])]
      .sort((left, right) => compareText(left.id, right.id)),
  };
}

function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function mergeVersionVectors(
  ...vectors: readonly VersionVector[]
): VersionVector {
  const merged: Record<string, number> = {};
  for (const vector of vectors) {
    for (const [deviceId, sequence] of Object.entries(vector)) {
      merged[deviceId] = Math.max(merged[deviceId] ?? 0, sequence);
    }
  }
  return merged;
}
