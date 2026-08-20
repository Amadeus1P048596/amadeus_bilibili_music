import { describe, expect, it, vi } from "vitest";

import { testTrack } from "../../domain/__tests__/fixtures";
import type {
  SyncDeviceState,
  SyncDeviceStatePreference,
} from "../../infrastructure/storage/syncDeviceStatePreference";
import type {
  OperationRecord,
  ProtocolFiles,
  SnapshotDocument,
  StorageBridge,
} from "../../infrastructure/storage/storageBridge";
import { StorageCommandError } from "../../infrastructure/storage/storageBridge";
import type {
  SyncDirectoryConfiguration,
  SyncDirectoryPreference,
} from "../../infrastructure/storage/syncDirectoryPreference";
import {
  addPlaylistToAggregate,
  blockTrackInAggregate,
  deletePlaylistFromAggregate,
  importSearchTrackIntoPlaylist,
  setRecommendationExclusionInAggregate,
  unblockTrackInAggregate,
} from "../musicLibraryAggregate";
import { MusicLibraryOperationBatch } from "../musicLibraryOperationBatch";
import {
  LegacyMusicLibrarySnapshotUnsupportedError,
} from "../../sync/musicLibrarySyncSnapshot";
import {
  loadConfiguredMusicLibrary,
  loadOrInitializeDefaultMusicLibrary,
  MusicLibraryPersistenceWriteError,
  persistMusicLibraryAggregate,
  refreshPersistedMusicLibrarySession,
  type PersistedMusicLibrarySession,
} from "../musicLibraryPersistence";
import {
  appendPlaylistEntryMoveOperation,
  planPlaylistEntryMoveMutation,
} from "../../features/library/playlistEntryMoveMutation";
import { recommendationExclusionFromTrack, unblockRecommendationExclusion } from "../../domain/recommendationExclusion";

const configuration: SyncDirectoryConfiguration = {
  directoryPath: "/sync/amadeus",
  datasetId: "dataset-a",
};

describe("music library LWW persistence", () => {
  it("keeps an explicitly configured music-library directory", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(configuration);

    const startup = await loadOrInitializeDefaultMusicLibrary(
      harness.bridge,
      directoryPreference,
      devicePreference("device-a"),
    );

    expect(startup.kind).toBe("ready");
    expect(harness.bridge.openDefaultMusicLibrary).not.toHaveBeenCalled();
    expect(directoryPreference.read()).toEqual(configuration);
  });

  it("initializes the default application-data music library when no preference exists", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(null);
    const localDevice = devicePreference("device-a");
    const startup = await loadOrInitializeDefaultMusicLibrary(
      harness.bridge,
      directoryPreference,
      localDevice,
      () => "dataset-default",
    );

    expect(startup.kind).toBe("ready");
    expect(harness.bridge.openDefaultMusicLibrary).toHaveBeenCalledWith(
      "dataset-default",
    );
    expect(directoryPreference.read()).toEqual({
      directoryPath: "/Users/demo/Library/Application Support/app.amadeus.music/Amadeus Library",
      datasetId: "dataset-default",
    });
  });

  it("reuses an existing default music-library dataset", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(null);
    const localDevice = devicePreference("device-a");
    vi.mocked(harness.bridge.openDefaultMusicLibrary).mockResolvedValueOnce({
      status: {
        directoryPath: "C:\\Users\\demo\\AppData\\Local\\app.amadeus.music\\Amadeus Library",
        schemaVersion: 1,
        datasetId: "dataset-existing",
        snapshotCount: 0,
        operationLogCount: 0,
        operationCount: 0,
      },
      protocol: {
        directoryPath: "C:\\Users\\demo\\AppData\\Local\\app.amadeus.music\\Amadeus Library",
        manifest: { schemaVersion: 1, datasetId: "dataset-existing", currentSnapshot: null },
        snapshots: [],
        operations: [],
      },
    });

    await loadOrInitializeDefaultMusicLibrary(
      harness.bridge,
      directoryPreference,
      localDevice,
      () => "must-not-be-used",
    );

    expect(harness.bridge.openDefaultMusicLibrary).toHaveBeenCalledWith(
      "must-not-be-used",
    );
    expect(directoryPreference.read()?.datasetId).toBe("dataset-existing");
  });

  it("does not persist a fallback when default initialization fails", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(null);
    const localDevice = devicePreference("device-a");
    vi.mocked(harness.bridge.openDefaultMusicLibrary).mockRejectedValueOnce(
      new StorageCommandError({
        kind: "permission_denied",
        operation: "create_directory",
        path: "/Users/demo/Library/Application Support/app.amadeus.music/Amadeus Library",
      }),
    );

    await expect(
      loadOrInitializeDefaultMusicLibrary(
        harness.bridge,
        directoryPreference,
        localDevice,
        () => "dataset-default",
      ),
    ).rejects.toBeInstanceOf(StorageCommandError);
    expect(directoryPreference.read()).toBeNull();
  });

  it("migrates a configured Documents library through one native call before opening", async () => {
    const harness = storageHarness();
    const directoryPreference = preference({
      directoryPath: "/Users/demo/Documents/amadeus",
      datasetId: "dataset-a",
    });

    const startup = await loadOrInitializeDefaultMusicLibrary(
      harness.bridge,
      directoryPreference,
      devicePreference("device-a"),
    );

    expect(startup.kind).toBe("ready");
    expect(harness.bridge.migrateMusicLibraryToDefault).toHaveBeenCalledOnce();
    expect(harness.bridge.migrateMusicLibraryToDefault).toHaveBeenCalledWith(
      "/Users/demo/Documents/amadeus",
      "dataset-a",
    );
    expect(harness.bridge.openDefaultMusicLibrary).not.toHaveBeenCalled();
    expect(harness.bridge.openMusicLibrary).not.toHaveBeenCalled();
    expect(directoryPreference.read()?.directoryPath).toBe(
      "/Users/demo/Library/Application Support/app.amadeus.music/Amadeus Library",
    );
  });

  it("persists one entry position move and restores the same playlist order", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(configuration);
    const localDevice = devicePreference("device-a");
    let session = await ready(harness.bridge, directoryPreference, localDevice);
    session = await persistPlaylist(
      harness.bridge,
      localDevice,
      session,
      "playlist-a",
      "通勤",
    );
    for (const [suffix, cid] of [["a", "100"], ["b", "200"], ["c", "300"]] as const) {
      const pending = addTrackBatch(
        session,
        `entry-${suffix}`,
        testTrack({ id: `track-${suffix}`, bvid: `BV1${suffix}`, cid }),
      );
      session = await persistMusicLibraryAggregate(
        harness.bridge,
        localDevice,
        session,
        pending.aggregate,
        pending.batch,
      );
    }
    const mutation = planPlaylistEntryMoveMutation(
      session.aggregate,
      session.replayState,
      {
        playlistId: "playlist-a",
        entryId: "entry-c",
        beforeEntryId: "entry-a",
      },
    );
    if (!mutation) throw new Error("expected move mutation");
    const batch = new MusicLibraryOperationBatch(session.deviceState);
    appendPlaylistEntryMoveOperation(batch, mutation);

    await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      session,
      mutation.aggregate,
      batch.complete(),
    );
    const restored = await ready(
      harness.bridge,
      directoryPreference,
      localDevice,
    );

    expect(restored.aggregate.library.entries.map(({ id }) => id)).toEqual([
      "entry-c",
      "entry-a",
      "entry-b",
    ]);
    const appended = vi.mocked(harness.bridge.appendOperation).mock.calls;
    expect(appended[appended.length - 1]?.[1]).toMatchObject({
      entityType: "playlist_entry",
      entityId: "entry-c",
      semanticOperation: "position",
      payload: { mutation: { kind: "set", value: { kind: "order_path_v1" } } },
    });
  });

  it("explicitly refreshes all device logs and advances the local high-water state", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(configuration);
    const deviceA = devicePreference("device-a");
    const deviceB = devicePreference("device-b");
    let creator = await ready(harness.bridge, directoryPreference, deviceA);
    creator = await persistPlaylist(
      harness.bridge,
      deviceA,
      creator,
      "playlist-a",
      "通勤",
    );
    const staleA = await ready(harness.bridge, directoryPreference, deviceA);
    const sessionB = await ready(harness.bridge, directoryPreference, deviceB);
    const pendingB = addTrackBatch(
      sessionB,
      "entry-b",
      testTrack({ id: "track-b", bvid: "BV1b", cid: "200" }),
    );
    const persistedB = await persistMusicLibraryAggregate(
      harness.bridge,
      deviceB,
      sessionB,
      pendingB.aggregate,
      pendingB.batch,
    );

    const result = await refreshPersistedMusicLibrarySession(
      harness.bridge,
      deviceA,
      staleA,
    );

    expect(result.kind).toBe("refreshed");
    if (result.kind !== "refreshed") throw new Error("expected refresh");
    expect(
      result.session.aggregate.library.entries.map(({ trackId }) => trackId),
    ).toEqual(["track-b"]);
    expect(result.session.deviceState.versionVector["device-b"]).toBe(
      persistedB.deviceState.sequence,
    );
    expect(result.session.deviceState.logicalTime).toBeGreaterThanOrEqual(
      persistedB.deviceState.logicalTime,
    );
  });

  it("returns the exact durable session with a safe error when refresh reading fails", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(configuration);
    const deviceA = devicePreference("device-a");
    const current = await ready(
      harness.bridge,
      directoryPreference,
      deviceA,
    );
    vi.mocked(harness.bridge.openMusicLibrary).mockRejectedValueOnce(
      new Error("sensitive path and remote details"),
    );

    const result = await refreshPersistedMusicLibrarySession(
      harness.bridge,
      deviceA,
      current,
    );

    expect(result).toEqual({
      kind: "read_failed",
      session: current,
      safeError: "同步目录刷新失败，已保留当前音乐库。",
    });
    expect(result.session).toBe(current);
    expect(JSON.stringify(result)).not.toContain(
      "sensitive path and remote details",
    );
  });

  it("replays two device logs after a concurrent snapshot conflict", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(configuration);
    const deviceA = devicePreference("device-a");
    const deviceB = devicePreference("device-b");

    let creator = await ready(harness.bridge, directoryPreference, deviceA);
    creator = await persistPlaylist(
      harness.bridge,
      deviceA,
      creator,
      "playlist-a",
      "通勤",
    );

    const sessionA = await ready(harness.bridge, directoryPreference, deviceA);
    const sessionB = await ready(harness.bridge, directoryPreference, deviceB);
    const pendingA = addTrackBatch(sessionA, "entry-a", testTrack({
      id: "track-a",
      bvid: "BV1a",
      cid: "100",
    }));
    const pendingB = addTrackBatch(sessionB, "entry-b", testTrack({
      id: "track-b",
      bvid: "BV1b",
      cid: "200",
    }));

    await persistMusicLibraryAggregate(
      harness.bridge,
      deviceA,
      sessionA,
      pendingA.aggregate,
      pendingA.batch,
    );
    const conflict = await persistMusicLibraryAggregate(
      harness.bridge,
      deviceB,
      sessionB,
      pendingB.aggregate,
      pendingB.batch,
    ).catch((error: unknown) => error);

    expect(conflict).toBeInstanceOf(MusicLibraryPersistenceWriteError);
    const recovered = (conflict as MusicLibraryPersistenceWriteError)
      .recoveredSession;
    expect(
      recovered?.aggregate.library.entries.map(({ trackId }) => trackId),
    ).toEqual(["track-a", "track-b"]);

    harness.transformOperations = (operations) => [
      ...operations.slice().reverse(),
      operations[0]!,
    ];
    const restarted = await ready(
      harness.bridge,
      directoryPreference,
      deviceA,
    );
    expect(
      restarted.aggregate.library.entries.map(({ trackId }) => trackId),
    ).toEqual(["track-a", "track-b"]);
    expect(restarted.deviceState.deviceId).toBe("device-a");
  });

  it("recovers the logged aggregate when snapshot publication fails", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(configuration);
    const localDevice = devicePreference("device-a");
    const session = await ready(
      harness.bridge,
      directoryPreference,
      localDevice,
    );
    const next = addPlaylistToAggregate(session.aggregate, {
      id: "playlist-a",
      name: "通勤",
    });
    const operationBatch = new MusicLibraryOperationBatch(session.deviceState);
    operationBatch.createPlaylist("playlist-a", "通勤");
    harness.failNextSnapshot = true;

    const failure = await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      session,
      next,
      operationBatch.complete(),
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(MusicLibraryPersistenceWriteError);
    expect(
      (failure as MusicLibraryPersistenceWriteError).recoveredSession
        ?.aggregate.library.playlists[1]?.name,
    ).toBe("通勤");
    const restarted = await ready(
      harness.bridge,
      directoryPreference,
      localDevice,
    );
    expect(restarted.aggregate.library.playlists[1]?.name).toBe("通勤");
  });

  it("reloads a partial log failure and continues with recovered counters", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(configuration);
    const localDevice = devicePreference("device-a");
    const session = await ready(
      harness.bridge,
      directoryPreference,
      localDevice,
    );
    const next = addPlaylistToAggregate(session.aggregate, {
      id: "playlist-a",
      name: "通勤",
    });
    const operationBatch = new MusicLibraryOperationBatch(session.deviceState);
    operationBatch.createPlaylist("playlist-a", "通勤");
    harness.failAppendCall = 2;

    const failure = await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      session,
      next,
      operationBatch.complete(),
    ).catch((error: unknown) => error);
    const recovered = (failure as MusicLibraryPersistenceWriteError)
      .recoveredSession;

    expect(recovered?.aggregate.library.playlists).toHaveLength(1);
    expect(recovered?.deviceState.sequence).toBe(1);
    if (!recovered) throw new Error("Expected recovered session");

    const retryBatch = new MusicLibraryOperationBatch(recovered.deviceState);
    retryBatch.createPlaylist("playlist-a", "通勤");
    const persisted = await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      recovered,
      next,
      retryBatch.complete(),
    );
    expect(persisted.aggregate.library.playlists[1]?.name).toBe("通勤");
    expect(persisted.deviceState.sequence).toBe(3);
  });

  it("writes entry tombstones before deleting a regular playlist", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(configuration);
    const localDevice = devicePreference("device-a");
    let session = await ready(
      harness.bridge,
      directoryPreference,
      localDevice,
    );
    session = await persistPlaylist(
      harness.bridge,
      localDevice,
      session,
      "playlist-a",
      "通勤",
    );
    const pending = addTrackBatch(session, "entry-a", testTrack({
      id: "track-a",
      bvid: "BV1a",
      cid: "100",
    }));
    session = await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      session,
      pending.aggregate,
      pending.batch,
    );
    const aggregate = deletePlaylistFromAggregate(
      session.aggregate,
      "playlist-a",
    );
    const batch = new MusicLibraryOperationBatch(session.deviceState);
    batch.deletePlaylist("playlist-a", ["entry-a"]);

    const deleted = await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      session,
      aggregate,
      batch.complete(),
    );

    expect(deleted.aggregate.library.playlists).toHaveLength(1);
    const appended = vi.mocked(harness.bridge.appendOperation).mock.calls
      .slice(-2)
      .map(([, operation]) => ({
        entityType: operation.entityType,
        semanticOperation: operation.semanticOperation,
      }));
    expect(appended).toEqual([
      { entityType: "playlist_entry", semanticOperation: "tombstone" },
      { entityType: "playlist", semanticOperation: "tombstone" },
    ]);
  });

  it("persists a hidden exclusion without registering a library Track", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(configuration);
    const localDevice = devicePreference("device-a");
    let session = await ready(harness.bridge, directoryPreference, localDevice);
    const candidate = testTrack({ id: "hidden", bvid: "BV-hidden", cid: "900" });
    const exclusion = recommendationExclusionFromTrack(
      candidate,
      "2026-08-18T00:00:00.000Z",
    );
    const blockedAggregate = setRecommendationExclusionInAggregate(session.aggregate, exclusion);
    const blockBatch = new MusicLibraryOperationBatch(session.deviceState);
    blockBatch.setRecommendationExclusion(exclusion);
    session = await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      session,
      blockedAggregate,
      blockBatch.complete(),
    );

    let restarted = await ready(harness.bridge, directoryPreference, localDevice);
    expect(restarted.aggregate.tracks).toEqual([]);
    expect(restarted.aggregate.recommendationExclusions).toEqual([exclusion]);
    expect(restarted.aggregate.recommendationBlocklist.blockedTrackIds).toEqual([candidate.id]);

    const unblocked = unblockRecommendationExclusion(exclusion);
    const unblockedAggregate = setRecommendationExclusionInAggregate(restarted.aggregate, unblocked);
    const unblockBatch = new MusicLibraryOperationBatch(restarted.deviceState);
    unblockBatch.setRecommendationExclusion(unblocked);
    await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      restarted,
      unblockedAggregate,
      unblockBatch.complete(),
    );
    restarted = await ready(harness.bridge, directoryPreference, localDevice);
    expect(restarted.aggregate.recommendationBlocklist.blockedTrackIds).toEqual([]);
    expect(restarted.aggregate.recommendationExclusions).toEqual([unblocked]);
  });

  it("persists legacy block and unblock winners without deleting library content", async () => {
    const harness = storageHarness();
    const directoryPreference = preference(configuration);
    const localDevice = devicePreference("device-a");
    let session = await ready(
      harness.bridge,
      directoryPreference,
      localDevice,
    );
    session = await persistPlaylist(
      harness.bridge,
      localDevice,
      session,
      "playlist-a",
      "通勤",
    );
    const pending = addTrackBatch(
      session,
      "entry-a",
      testTrack({ id: "track-a", bvid: "BV1block", cid: "100" }),
    );
    session = await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      session,
      pending.aggregate,
      pending.batch,
    );

    const libraryBeforeBlocklistChanges = session.aggregate.library;
    const tracksBeforeBlocklistChanges = session.aggregate.tracks;
    const blockedAggregate = blockTrackInAggregate(session.aggregate, "track-a");
    const blockBatch = new MusicLibraryOperationBatch(session.deviceState);
    blockBatch.blockTrack("track-a");
    session = await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      session,
      blockedAggregate,
      blockBatch.complete(),
    );

    let appendCalls = vi.mocked(harness.bridge.appendOperation).mock.calls;
    expect(appendCalls[appendCalls.length - 1]?.[1]).toMatchObject({
      entityType: "blocklist",
      entityId: "track-a",
      semanticOperation: "blocked",
      payload: { mutation: { kind: "set", value: true } },
    });

    const unblockedAggregate = unblockTrackInAggregate(
      session.aggregate,
      "track-a",
    );
    const unblockBatch = new MusicLibraryOperationBatch(session.deviceState);
    unblockBatch.unblockTrack("track-a");
    await persistMusicLibraryAggregate(
      harness.bridge,
      localDevice,
      session,
      unblockedAggregate,
      unblockBatch.complete(),
    );

    appendCalls = vi.mocked(harness.bridge.appendOperation).mock.calls;
    expect(appendCalls[appendCalls.length - 1]?.[1]).toMatchObject({
      entityType: "blocklist",
      entityId: "track-a",
      semanticOperation: "blocked",
      payload: { mutation: { kind: "set", value: false } },
    });

    const restarted = await ready(
      harness.bridge,
      directoryPreference,
      localDevice,
    );
    expect(restarted.aggregate.recommendationBlocklist.blockedTrackIds).toEqual([]);
    expect(restarted.aggregate.tracks).toEqual(tracksBeforeBlocklistChanges);
    expect(restarted.aggregate.library).toEqual(libraryBeforeBlocklistChanges);
  });

  it("rejects an aggregate-only development snapshot explicitly", async () => {
    const harness = storageHarness();
    harness.installSnapshot({
      schemaVersion: 1,
      datasetId: configuration.datasetId,
      revision: 1,
      state: {
        schemaVersion: 1,
        tracks: [],
        playlists: [
          { id: "liked", kind: "liked", name: "我喜欢的音乐" },
        ],
        entries: [],
        recommendationBlocklist: { blockedTrackIds: [] },
      },
    });

    await expect(
      loadConfiguredMusicLibrary(
        harness.bridge,
        preference(configuration),
        devicePreference("device-a"),
      ),
    ).rejects.toBeInstanceOf(LegacyMusicLibrarySnapshotUnsupportedError);
  });
});

async function ready(
  storage: StorageBridge,
  directoryPreference: SyncDirectoryPreference,
  localDevicePreference: SyncDeviceStatePreference,
): Promise<PersistedMusicLibrarySession> {
  const startup = await loadConfiguredMusicLibrary(
    storage,
    directoryPreference,
    localDevicePreference,
  );
  if (startup.kind !== "ready") throw new Error("Expected ready session");
  return startup.session;
}

async function persistPlaylist(
  storage: StorageBridge,
  localDevicePreference: SyncDeviceStatePreference,
  session: PersistedMusicLibrarySession,
  playlistId: string,
  name: string,
): Promise<PersistedMusicLibrarySession> {
  const aggregate = addPlaylistToAggregate(session.aggregate, {
    id: playlistId,
    name,
  });
  const batch = new MusicLibraryOperationBatch(session.deviceState);
  batch.createPlaylist(playlistId, name);
  return persistMusicLibraryAggregate(
    storage,
    localDevicePreference,
    session,
    aggregate,
    batch.complete(),
  );
}

function addTrackBatch(
  session: PersistedMusicLibrarySession,
  entryId: string,
  track: ReturnType<typeof testTrack>,
) {
  const aggregate = importSearchTrackIntoPlaylist(session.aggregate, {
    playlistId: "playlist-a",
    entryId,
    track,
  });
  const batch = new MusicLibraryOperationBatch(session.deviceState);
  batch.addTrack(track);
  batch.appendPlaylistEntry({
    id: entryId,
    playlistId: "playlist-a",
    trackId: track.id,
  });
  return { aggregate, batch: batch.complete() };
}

function preference(
  value: SyncDirectoryConfiguration | null,
): SyncDirectoryPreference {
  let current = value;
  return {
    read: () => current,
    write: (next) => {
      current = next;
    },
    clear: () => {
      current = null;
    },
  };
}

function devicePreference(deviceId: string): SyncDeviceStatePreference {
  let current: SyncDeviceState | null = {
    deviceId,
    datasetId: configuration.datasetId,
    sequence: 0,
    logicalTime: 0,
    versionVector: {},
  };
  return {
    read: () => current,
    write: (next) => {
      current = next;
    },
  };
}

function storageHarness() {
  let currentDirectoryPath = configuration.directoryPath;
  let manifest: ProtocolFiles["manifest"] = {
    schemaVersion: 1,
    datasetId: configuration.datasetId,
    currentSnapshot: null,
  };
  const snapshots: SnapshotDocument[] = [];
  const operations: OperationRecord[] = [];
  let appendCalls = 0;
  const harness = {
    failNextSnapshot: false,
    failAppendCall: 0,
    transformOperations: (values: readonly OperationRecord[]) => [...values],
    installSnapshot(snapshot: SnapshotDocument) {
      snapshots.push(snapshot);
      manifest = {
        ...manifest,
        currentSnapshot: {
          revision: snapshot.revision,
          fileName: `snapshot-${snapshot.revision}.json`,
          sha256: "a".repeat(64),
        },
      };
    },
    bridge: {} as StorageBridge,
  };
  const status = () => ({
    directoryPath: currentDirectoryPath,
    schemaVersion: 1,
    datasetId: manifest.datasetId,
    snapshotCount: snapshots.length,
    operationLogCount: new Set(operations.map(({ deviceId }) => deviceId)).size,
    operationCount: operations.length,
  });
  const protocol = () => ({
    directoryPath: currentDirectoryPath,
    manifest,
    snapshots: [...snapshots],
    operations: harness.transformOperations(operations),
  });
  const opened = () => ({ status: status(), protocol: protocol() });
  harness.bridge = {
    defaultMusicLibraryDirectory: vi.fn().mockResolvedValue(
      "/Users/demo/Library/Application Support/app.amadeus.music/Amadeus Library",
    ),
    initializeSyncDirectory: vi.fn().mockImplementation(
      async (directoryPath, datasetId) => {
        currentDirectoryPath = directoryPath;
        manifest = { ...manifest, datasetId };
        return status();
      },
    ),
    openDefaultMusicLibrary: vi.fn().mockImplementation(async (candidateDatasetId) => {
      currentDirectoryPath = "/Users/demo/Library/Application Support/app.amadeus.music/Amadeus Library";
      manifest = { ...manifest, datasetId: candidateDatasetId };
      return opened();
    }),
    migrateMusicLibraryToDefault: vi.fn().mockImplementation(async (_sourceDirectoryPath, expectedDatasetId) => {
      currentDirectoryPath = "/Users/demo/Library/Application Support/app.amadeus.music/Amadeus Library";
      manifest = { ...manifest, datasetId: expectedDatasetId };
      return opened();
    }),
    initializeMusicLibrary: vi.fn().mockImplementation(async (directoryPath, datasetId) => {
      currentDirectoryPath = directoryPath;
      manifest = { ...manifest, datasetId };
      return opened();
    }),
    openMusicLibrary: vi.fn().mockImplementation(async () => opened()),
    validateSyncDirectory: vi.fn().mockImplementation(async () => status()),
    writeManifest: vi.fn(),
    writeSnapshot: vi.fn().mockImplementation(async (_path, snapshot) => {
      if (harness.failNextSnapshot) {
        harness.failNextSnapshot = false;
        throw new Error("snapshot write failed");
      }
      const existing = snapshots.find(
        ({ revision }) => revision === snapshot.revision,
      );
      if (existing && JSON.stringify(existing) !== JSON.stringify(snapshot)) {
        throw new Error("snapshot revision conflict");
      }
      if (!existing) snapshots.push(snapshot);
      manifest = {
        ...manifest,
        currentSnapshot: {
          revision: snapshot.revision,
          fileName: `snapshot-${snapshot.revision}.json`,
          sha256: "b".repeat(64),
        },
      };
      return {
        relativePath: `snapshots/snapshot-${snapshot.revision}.json`,
        sha256: "b".repeat(64),
        bytesWritten: 100,
      };
    }),
    appendOperation: vi.fn().mockImplementation(async (_path, operation) => {
      appendCalls += 1;
      if (harness.failAppendCall === appendCalls) {
        throw new Error("operation append failed");
      }
      const existing = operations.find(
        ({ operationId }) => operationId === operation.operationId,
      );
      if (existing) {
        if (JSON.stringify(existing) !== JSON.stringify(operation)) {
          throw new Error("operation conflict");
        }
        return {
          relativePath: `operations/${operation.deviceId}.jsonl`,
          operationCount: operations.length,
          appended: false,
        };
      }
      operations.push(operation);
      return {
        relativePath: `operations/${operation.deviceId}.jsonl`,
        operationCount: operations.length,
        appended: true,
      };
    }),
    readProtocolFiles: vi.fn().mockImplementation(async () => protocol()),
    inspectSyncDirectoryRecovery: vi.fn().mockImplementation(
      async (directoryPath) => ({
        directoryPath,
        accessMode: "read_write" as const,
        issue: null,
        recoverySnapshots: [],
      }),
    ),
    restoreSelectedSnapshot: vi.fn().mockImplementation(
      async (directoryPath, _selected) => ({
        directoryPath,
        accessMode: "read_write" as const,
        issue: null,
        recoverySnapshots: [],
      }),
    ),
    startSyncDirectoryWatch: vi.fn().mockResolvedValue({
      watchId: "test-watch",
      datasetId: configuration.datasetId,
    }),
    stopSyncDirectoryWatch: vi.fn().mockResolvedValue(undefined),
  };
  return harness;
}
