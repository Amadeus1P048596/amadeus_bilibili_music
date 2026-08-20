import { describe, expect, it } from "vitest";

import { MusicLibraryOperationBatch } from "../../../application/musicLibraryOperationBatch";
import { testTrack } from "../../../domain/__tests__/fixtures";
import type { SyncDeviceState } from "../../../infrastructure/storage/syncDeviceStatePreference";
import {
  replayMusicLibraryOperations,
} from "../../../sync/musicLibraryProjection";
import {
  deserializeMusicLibrarySyncSnapshotV1,
  serializeMusicLibrarySyncSnapshotV1,
} from "../../../sync/musicLibrarySyncSnapshot";
import { createEmptySyncState } from "../../../sync/replay";
import {
  appendPlaylistEntryMoveOperation,
  planPlaylistEntryMoveMutation,
} from "../playlistEntryMoveMutation";

describe("playlist entry move persistence mutation", () => {
  it("writes only the moved entry position and projects the requested order", () => {
    const setup = fixture();
    const mutation = planPlaylistEntryMoveMutation(
      setup.aggregate,
      setup.replayState,
      {
        playlistId: "playlist-a",
        entryId: "entry-c",
        beforeEntryId: "entry-a",
      },
    );
    if (!mutation) throw new Error("expected a move mutation");
    const batch = new MusicLibraryOperationBatch(setup.deviceState);
    appendPlaylistEntryMoveOperation(batch, mutation);
    const completed = batch.complete();

    expect(completed.operations).toHaveLength(1);
    expect(completed.operations[0]).toMatchObject({
      target: {
        entityType: "playlist_entry",
        entityId: "entry-c",
        field: "position",
      },
      mutation: { kind: "set", value: { kind: "order_path_v1" } },
    });
    const projected = replayMusicLibraryOperations(
      setup.replayState,
      completed.operations,
      "liked",
    );
    expect(projected.aggregate).toEqual(mutation.aggregate);
    expect(projected.aggregate.library.entries.map(({ id }) => id)).toEqual([
      "entry-c",
      "entry-a",
      "entry-b",
    ]);
    expect(projected.aggregate.tracks).toEqual(setup.aggregate.tracks);
  });

  it("round-trips mixed legacy append and path move registers in a v1 snapshot", () => {
    const setup = fixture();
    const mutation = planPlaylistEntryMoveMutation(
      setup.aggregate,
      setup.replayState,
      {
        playlistId: "playlist-a",
        entryId: "entry-a",
        beforeEntryId: null,
      },
    );
    if (!mutation) throw new Error("expected a move mutation");
    const batch = new MusicLibraryOperationBatch(setup.deviceState);
    appendPlaylistEntryMoveOperation(batch, mutation);
    const completed = batch.complete();
    const moved = replayMusicLibraryOperations(
      setup.replayState,
      completed.operations,
      "liked",
    );
    const snapshot = serializeMusicLibrarySyncSnapshotV1({
      replayState: moved.replayState,
      likedPlaylistId: "liked",
      versionVector: completed.deviceState.versionVector,
      maxLogicalTime: completed.deviceState.logicalTime,
    });
    const restored = deserializeMusicLibrarySyncSnapshotV1(snapshot, "dataset-a");

    expect(
      replayMusicLibraryOperations(restored.replayState, [], "liked").aggregate,
    ).toEqual(moved.aggregate);
  });

  it("does not emit an operation for an already-satisfied order", () => {
    const setup = fixture();

    expect(
      planPlaylistEntryMoveMutation(setup.aggregate, setup.replayState, {
        playlistId: "playlist-a",
        entryId: "entry-a",
        beforeEntryId: "entry-b",
      }),
    ).toBeNull();
  });
});

function fixture() {
  const batch = new MusicLibraryOperationBatch(deviceState());
  const tracks = [
    testTrack({ id: "track-a", bvid: "BV1a", cid: "100" }),
    testTrack({ id: "track-b", bvid: "BV1b", cid: "200" }),
    testTrack({ id: "track-c", bvid: "BV1c", cid: "300" }),
  ];
  for (const track of tracks) batch.addTrack(track);
  batch.createPlaylist("playlist-a", "通勤");
  batch.appendPlaylistEntry({
    id: "entry-a",
    playlistId: "playlist-a",
    trackId: "track-a",
  });
  batch.appendPlaylistEntry({
    id: "entry-b",
    playlistId: "playlist-a",
    trackId: "track-b",
  });
  batch.appendPlaylistEntry({
    id: "entry-c",
    playlistId: "playlist-a",
    trackId: "track-c",
  });
  const completed = batch.complete();
  const projected = replayMusicLibraryOperations(
    createEmptySyncState("dataset-a"),
    completed.operations,
    "liked",
  );
  return {
    aggregate: projected.aggregate,
    replayState: projected.replayState,
    deviceState: completed.deviceState,
  };
}

function deviceState(): SyncDeviceState {
  return {
    deviceId: "device-a",
    datasetId: "dataset-a",
    sequence: 0,
    logicalTime: 0,
    versionVector: {},
  };
}
