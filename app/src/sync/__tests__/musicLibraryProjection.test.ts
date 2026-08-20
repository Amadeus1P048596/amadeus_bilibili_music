import { describe, expect, it } from "vitest";

import { testTrack } from "../../domain/__tests__/fixtures";
import {
  assertMusicLibraryOperation,
  createBlockTrackOperation,
  createUnblockTrackOperation,
  createPlaylistEntryAppendPositionOperation,
  createPlaylistEntryMovePositionOperation,
  createPlaylistEntryPlaylistOperation,
  createPlaylistEntryTombstoneOperation,
  createPlaylistEntryTrackOperation,
  createPlaylistKindOperation,
  createPlaylistNameOperation,
  createPlaylistTombstoneOperation,
  createTrackValueOperation,
  createTrackTombstoneOperation,
  createRecommendationExclusionOperation,
  type MusicLibraryOperation,
  type MusicLibraryOperationMetadata,
  type MusicLibraryRegisterValue,
} from "../musicLibraryOperation";
import { recommendationExclusionFromTrack } from "../../domain/recommendationExclusion";
import type { LegacyPlaylistEntryPosition } from "../playlistEntryOrder";
import { replayMusicLibraryOperations } from "../musicLibraryProjection";
import { createEmptySyncState, replayOperations } from "../replay";

const DATASET_ID = "dataset-a";
const LIKED_PLAYLIST_ID = "liked";

describe("music-library operation projection", () => {
  it("resolves a concurrent rename and delete by deterministic LWW", () => {
    const common: MusicLibraryOperation[] = [
      createPlaylistKindOperation(
        metadata("device-z", 1, 1),
        "playlist-a",
        "regular",
      ),
      createPlaylistNameOperation(
        metadata("device-z", 2, 2),
        "playlist-a",
        "旧名称",
      ),
    ];
    const deleteWins: MusicLibraryOperation[] = [
      ...common,
      createPlaylistNameOperation(
        metadata("device-a", 3, 10),
        "playlist-a",
        "并发改名",
      ),
      createPlaylistTombstoneOperation(
        metadata("device-b", 1, 10),
        "playlist-a",
      ),
    ];

    const forward = project(deleteWins);
    const reversed = project([...deleteWins].reverse());

    expect(forward.library.playlists).toEqual([
      { id: "liked", kind: "liked", name: "我喜欢的音乐" },
    ]);
    expect(reversed).toEqual(forward);

    const renameWins = project([
      ...common,
      createPlaylistTombstoneOperation(
        metadata("device-a", 4, 10),
        "playlist-a",
      ),
      createPlaylistNameOperation(
        metadata("device-b", 2, 10),
        "playlist-a",
        "并发改名",
      ),
    ]);
    expect(renameWins.library.playlists[1]).toEqual({
      id: "playlist-a",
      kind: "regular",
      name: "并发改名",
    });
  });

  it("orders concurrent cross-device appends by stable append position", () => {
    const trackA = testTrack({ id: "track-a", bvid: "BV1a", cid: "100" });
    const trackB = testTrack({ id: "track-b", bvid: "BV1b", cid: "200" });
    const operations: MusicLibraryOperation[] = [
      createTrackValueOperation(metadata("device-a", 1, 1), trackA),
      createTrackValueOperation(metadata("device-a", 2, 2), trackB),
      createPlaylistKindOperation(
        metadata("device-a", 3, 3),
        "playlist-a",
        "regular",
      ),
      createPlaylistNameOperation(
        metadata("device-a", 4, 4),
        "playlist-a",
        "通勤",
      ),
      ...entryOperations("device-a", "entry-a", "track-a", 5, 10),
      ...entryOperations("device-b", "entry-b", "track-b", 1, 10),
    ];

    const aggregate = project([
      ...operations.slice(6),
      ...operations.slice(0, 6),
    ]);

    expect(
      aggregate.library.entries.map(({ id, trackId }) => ({ id, trackId })),
    ).toEqual([
      { id: "entry-a", trackId: "track-a" },
      { id: "entry-b", trackId: "track-b" },
    ]);
  });

  it("moves one entry by absolute fractional position and converges for every arrival order", () => {
    const operations = orderedPlaylistFixture();
    const move = createPlaylistEntryMovePositionOperation(
      metadata("device-move", 1, 40),
      "entry-c",
      { after: null, before: legacyPosition("device-a", 8, 10) },
    );

    const forward = project([...operations, move]);
    const reversed = project([move, ...operations].reverse());

    expect(forward.library.entries.map(({ id }) => id)).toEqual([
      "entry-c",
      "entry-a",
      "entry-b",
    ]);
    expect(reversed).toEqual(forward);
  });

  it("uses LWW for concurrent moves of one entry and remains deterministic", () => {
    const operations = orderedPlaylistFixture();
    const moveBeforeFirst = createPlaylistEntryMovePositionOperation(
      metadata("device-a", 20, 50),
      "entry-b",
      { after: null, before: legacyPosition("device-a", 8, 10) },
    );
    const moveToEnd = createPlaylistEntryMovePositionOperation(
      metadata("device-b", 20, 50),
      "entry-b",
      { after: legacyPosition("device-a", 14, 30), before: null },
    );
    const all = [...operations, moveBeforeFirst, moveToEnd];

    const expected = project(all);
    expect(expected.library.entries.map(({ id }) => id)).toEqual([
      "entry-a",
      "entry-c",
      "entry-b",
    ]);
    for (const arrival of [
      all,
      [...all].reverse(),
      [...all.slice(7), ...all.slice(0, 7)],
    ]) {
      expect(project(arrival)).toEqual(expected);
    }
  });

  it("keeps newer playlist and entry tombstones when old writes arrive later", () => {
    const track = testTrack({ id: "track-a", bvid: "BV1a", cid: "100" });
    const oldOperations: MusicLibraryOperation[] = [
      createTrackValueOperation(metadata("device-a", 1, 1), track),
      createPlaylistKindOperation(
        metadata("device-a", 2, 2),
        "playlist-a",
        "regular",
      ),
      createPlaylistNameOperation(
        metadata("device-a", 3, 3),
        "playlist-a",
        "通勤",
      ),
      ...entryOperations("device-a", "entry-a", "track-a", 4, 6),
    ];
    const tombstones: MusicLibraryOperation[] = [
      createPlaylistEntryTombstoneOperation(
        metadata("device-b", 1, 20),
        "entry-a",
      ),
      createPlaylistTombstoneOperation(
        metadata("device-b", 2, 21),
        "playlist-a",
      ),
    ];

    const deletedState = replayOperations<MusicLibraryRegisterValue>(
      createEmptySyncState(DATASET_ID),
      tombstones,
    );
    const result = replayMusicLibraryOperations(
      deletedState,
      [...oldOperations, ...oldOperations],
      LIKED_PLAYLIST_ID,
    );

    expect(result.aggregate.library.playlists).toHaveLength(1);
    expect(result.aggregate.library.entries).toEqual([]);
    expect(result.replayState.appliedOperationIds.size).toBe(
      oldOperations.length + tombstones.length,
    );
  });

  it("converges for every permutation of conflicting fields and blocklist", () => {
    const track = testTrack({ id: "track-a", bvid: "BV1a", cid: "100" });
    const operations: MusicLibraryOperation[] = [
      createTrackValueOperation(metadata("device-a", 1, 1), track),
      createPlaylistKindOperation(
        metadata("device-a", 2, 2),
        "playlist-a",
        "regular",
      ),
      createPlaylistNameOperation(
        metadata("device-a", 3, 8),
        "playlist-a",
        "名称 A",
      ),
      createPlaylistNameOperation(
        metadata("device-b", 1, 8),
        "playlist-a",
        "名称 B",
      ),
      createBlockTrackOperation(metadata("device-b", 2, 9), "track-a"),
    ];
    const expected = project(operations);

    for (const permutation of permutations(operations)) {
      expect(project(permutation)).toEqual(expected);
    }
    expect(expected.library.playlists[1]?.name).toBe("名称 B");
    expect(expected.recommendationBlocklist.blockedTrackIds).toEqual([
      "track-a",
    ]);
  });

  it("projects the newest blocklist boolean so unblock wins older block operations", () => {
    const track = testTrack({ id: "track-a", bvid: "BV1a", cid: "100" });
    const registered = createTrackValueOperation(
      metadata("device-a", 1, 1),
      track,
    );
    const olderBlock = createBlockTrackOperation(
      metadata("device-a", 2, 2),
      track.id,
    );
    const newerUnblock = createUnblockTrackOperation(
      metadata("device-b", 1, 3),
      track.id,
    );

    for (const arrival of [
      [registered, olderBlock, newerUnblock],
      [newerUnblock, olderBlock, registered],
      [olderBlock, registered, newerUnblock, olderBlock],
    ]) {
      const result = project(arrival);
      expect(result.recommendationBlocklist.blockedTrackIds).toEqual([]);
      expect(result.tracks).toEqual([track]);
    }

    const latestBlock = project([
      registered,
      newerUnblock,
      createBlockTrackOperation(metadata("device-a", 3, 4), track.id),
    ]);
    expect(latestBlock.recommendationBlocklist.blockedTrackIds).toEqual([
      track.id,
    ]);
  });

  it("projects a hidden exclusion after deleting its orphan legacy Track", () => {
    const track = testTrack({ id: "blocked", bvid: "BV-blocked", cid: "300" });
    const exclusion = recommendationExclusionFromTrack(
      track,
      "2026-08-18T00:00:00.000Z",
    );
    const result = project([
      createTrackValueOperation(metadata("device-a", 1, 1), track),
      createBlockTrackOperation(metadata("device-a", 2, 2), track.id),
      createRecommendationExclusionOperation(metadata("device-a", 3, 3), exclusion),
      createUnblockTrackOperation(metadata("device-a", 4, 4), track.id),
      createTrackTombstoneOperation(metadata("device-a", 5, 5), track.id),
    ]);

    expect(result.tracks).toEqual([]);
    expect(result.recommendationExclusions).toEqual([exclusion]);
    expect(result.recommendationBlocklist.blockedTrackIds).toEqual([track.id]);
  });

  it("projects only persistent Track fields into operation payloads", () => {
    const track = {
      ...testTrack({ id: "track-a", bvid: "BV1a", cid: "100" }),
      audioUrl: "https://temporary.invalid/audio",
      baseUrl: "https://temporary.invalid/base",
      backupUrls: ["https://temporary.invalid/backup"],
      cookie: "secret",
      apiKey: "api-secret",
      authorization: "Bearer auth-secret",
      refreshToken: "refresh-secret",
      qrCodeKey: "qr-secret",
    };

    const operation = createTrackValueOperation(
      metadata("device-a", 1, 1),
      track,
    );
    const serialized = JSON.stringify(operation);

    expect(serialized).not.toContain("audioUrl");
    expect(serialized).not.toContain("temporary.invalid");
    expect(serialized).not.toContain("cookie");
    expect(serialized).not.toContain("secret");
    expect(serialized).not.toContain("authorization");
    expect(serialized).not.toContain("refreshToken");
    expect(serialized).not.toContain("qrCodeKey");
  });

  it("rejects unsupported fields at the operation trust boundary", () => {
    const operation = createTrackValueOperation(
      metadata("device-a", 1, 1),
      testTrack({ id: "track-a", bvid: "BV1a", cid: "100" }),
    );
    const value =
      operation.mutation.kind === "set" &&
      typeof operation.mutation.value === "object" &&
      operation.mutation.value !== null
        ? operation.mutation.value
        : {};
    const invalid = {
      ...operation,
      mutation: {
        ...operation.mutation,
        value: {
          ...value,
          audioUrl: "https://temporary.invalid/audio",
        },
      },
    };

    expect(() => assertMusicLibraryOperation(invalid)).toThrow(
      "track contains unsupported fields",
    );
  });
});

function project(operations: readonly MusicLibraryOperation[]) {
  return replayMusicLibraryOperations(
    createEmptySyncState<MusicLibraryRegisterValue>(DATASET_ID),
    operations,
    LIKED_PLAYLIST_ID,
  ).aggregate;
}

function entryOperations(
  deviceId: string,
  entryId: string,
  trackId: string,
  firstSequence: number,
  positionLogicalTime: number,
): readonly MusicLibraryOperation[] {
  return [
    createPlaylistEntryPlaylistOperation(
      metadata(deviceId, firstSequence, positionLogicalTime - 2),
      entryId,
      "playlist-a",
    ),
    createPlaylistEntryTrackOperation(
      metadata(deviceId, firstSequence + 1, positionLogicalTime - 1),
      entryId,
      trackId,
    ),
    createPlaylistEntryAppendPositionOperation(
      metadata(deviceId, firstSequence + 2, positionLogicalTime),
      entryId,
    ),
  ];
}

function orderedPlaylistFixture(): readonly MusicLibraryOperation[] {
  const tracks = [
    testTrack({ id: "track-a", bvid: "BV1a", cid: "100" }),
    testTrack({ id: "track-b", bvid: "BV1b", cid: "200" }),
    testTrack({ id: "track-c", bvid: "BV1c", cid: "300" }),
  ];
  return [
    createTrackValueOperation(metadata("device-a", 1, 1), tracks[0]),
    createTrackValueOperation(metadata("device-a", 2, 2), tracks[1]),
    createTrackValueOperation(metadata("device-a", 3, 3), tracks[2]),
    createPlaylistKindOperation(
      metadata("device-a", 4, 4),
      "playlist-a",
      "regular",
    ),
    createPlaylistNameOperation(
      metadata("device-a", 5, 5),
      "playlist-a",
      "通勤",
    ),
    ...entryOperations("device-a", "entry-a", "track-a", 6, 10),
    ...entryOperations("device-a", "entry-b", "track-b", 9, 20),
    ...entryOperations("device-a", "entry-c", "track-c", 12, 30),
  ];
}

function legacyPosition(
  deviceId: string,
  sequence: number,
  logicalTime: number,
): LegacyPlaylistEntryPosition {
  return {
    logicalTime,
    deviceId,
    operationId: `${deviceId}-${sequence}`,
  };
}

function metadata(
  deviceId: string,
  sequence: number,
  logicalTime: number,
): MusicLibraryOperationMetadata {
  return {
    operationId: `${deviceId}-${sequence}`,
    datasetId: DATASET_ID,
    deviceId,
    sequence,
    logicalTime,
    observedVersionVector: {},
    occurredAt: "2026-08-11T00:00:00.000Z",
  };
}

function permutations<Value>(values: readonly Value[]): readonly Value[][] {
  if (values.length <= 1) return [[...values]];
  return values.flatMap((value, index) =>
    permutations(values.filter((_, candidateIndex) => candidateIndex !== index))
      .map((tail) => [value, ...tail]),
  );
}
