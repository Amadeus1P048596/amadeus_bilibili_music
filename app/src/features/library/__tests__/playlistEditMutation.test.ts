import { describe, expect, it } from "vitest";

import { MusicLibraryOperationBatch } from "../../../application/musicLibraryOperationBatch";
import { testTrack } from "../../../domain/__tests__/fixtures";
import type { SyncDeviceState } from "../../../infrastructure/storage/syncDeviceStatePreference";
import { replayMusicLibraryOperations } from "../../../sync/musicLibraryProjection";
import { createEmptySyncState } from "../../../sync/replay";
import {
  appendPlaylistEditOperations,
  planPlaylistEditMutation,
  PlaylistEditOrderError,
} from "../playlistEditMutation";

describe("playlist edit mutation", () => {
  it("commits removals and the final order in one operation batch", () => {
    const setup = fixture();
    const mutation = planPlaylistEditMutation(setup.aggregate, {
      playlistId: "playlist-a",
      orderedEntryIds: ["entry-c", "entry-a"],
      removedEntryIds: ["entry-b"],
    });
    if (!mutation) throw new Error("expected an edit mutation");
    const batch = new MusicLibraryOperationBatch(setup.deviceState);
    appendPlaylistEditOperations(batch, mutation);
    const completed = batch.complete();

    expect(completed.operations).toHaveLength(3);
    expect(completed.operations[0]).toMatchObject({
      target: { entityType: "playlist_entry", entityId: "entry-b", field: "tombstone" },
    });
    expect(completed.operations.slice(1).map(({ target }) => target)).toEqual([
      { entityType: "playlist_entry", entityId: "entry-c", field: "position" },
      { entityType: "playlist_entry", entityId: "entry-a", field: "position" },
    ]);

    const projected = replayMusicLibraryOperations(
      setup.replayState,
      completed.operations,
      "liked",
    );
    expect(projected.aggregate).toEqual(mutation.aggregate);
    expect(projected.aggregate.library.entries.map(({ id }) => id)).toEqual([
      "entry-c",
      "entry-a",
    ]);
  });

  it("does not rewrite positions for removal-only edits", () => {
    const setup = fixture();
    const mutation = planPlaylistEditMutation(setup.aggregate, {
      playlistId: "playlist-a",
      orderedEntryIds: ["entry-a", "entry-c"],
      removedEntryIds: ["entry-b"],
    });
    if (!mutation) throw new Error("expected a removal mutation");
    const batch = new MusicLibraryOperationBatch(setup.deviceState);
    appendPlaylistEditOperations(batch, mutation);

    expect(batch.complete().operations).toHaveLength(1);
  });

  it("rejects a confirmed order that loses a remaining entry", () => {
    const setup = fixture();
    expect(() => planPlaylistEditMutation(setup.aggregate, {
      playlistId: "playlist-a",
      orderedEntryIds: ["entry-a"],
      removedEntryIds: ["entry-b"],
    })).toThrow(PlaylistEditOrderError);
  });
});

function fixture() {
  const batch = new MusicLibraryOperationBatch(deviceState());
  for (const [id, bvid, cid] of [
    ["track-a", "BV1a", "100"],
    ["track-b", "BV1b", "200"],
    ["track-c", "BV1c", "300"],
  ] as const) {
    batch.addTrack(testTrack({ id, bvid, cid }));
  }
  batch.createPlaylist("playlist-a", "通勤");
  for (const [id, trackId] of [
    ["entry-a", "track-a"],
    ["entry-b", "track-b"],
    ["entry-c", "track-c"],
  ] as const) {
    batch.appendPlaylistEntry({ id, playlistId: "playlist-a", trackId });
  }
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
