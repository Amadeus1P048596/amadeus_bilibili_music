import { describe, expect, it } from "vitest";

import { MusicLibraryOperationBatch } from "../../../application/musicLibraryOperationBatch";
import { testTrack } from "../../../domain/__tests__/fixtures";
import type { SyncDeviceState } from "../../../infrastructure/storage/syncDeviceStatePreference";
import { replayMusicLibraryOperations } from "../../../sync/musicLibraryProjection";
import { createEmptySyncState } from "../../../sync/replay";
import {
  appendPlaylistEntryTransferOperations,
  planPlaylistEntryTransferMutation,
} from "../playlistEntryTransferMutation";

describe("playlist entry transfer mutation", () => {
  it("copies only missing sources to the target in selection order", () => {
    const setup = fixture();
    const mutation = planPlaylistEntryTransferMutation(setup.aggregate, {
      sourcePlaylistId: "source",
      targetPlaylistId: "target",
      entryIds: ["source-a", "source-b"],
      mode: "copy",
      newEntryIds: { "source-a": "copy-a", "source-b": "copy-b" },
    });

    expect(mutation.duplicateEntries.map(({ id }) => id)).toEqual(["source-a"]);
    expect(mutation.addedEntries.map(({ id }) => id)).toEqual(["copy-b"]);
    expect(mutation.removedEntries).toEqual([]);
    expect(mutation.aggregate.library.entries.filter(({ playlistId }) => playlistId === "source").map(({ id }) => id)).toEqual(["source-a", "source-b"]);
    expect(mutation.aggregate.library.entries.filter(({ playlistId }) => playlistId === "target").map(({ trackId }) => trackId)).toEqual(["track-a", "track-b"]);
  });

  it("moves duplicate sources by removing the source copy and commits one batch", () => {
    const setup = fixture();
    const mutation = planPlaylistEntryTransferMutation(setup.aggregate, {
      sourcePlaylistId: "source",
      targetPlaylistId: "target",
      entryIds: ["source-a", "source-b"],
      mode: "move",
      newEntryIds: { "source-a": "move-a", "source-b": "move-b" },
    });
    const batch = new MusicLibraryOperationBatch(setup.deviceState);
    appendPlaylistEntryTransferOperations(batch, mutation);
    const completed = batch.complete();
    const projected = replayMusicLibraryOperations(setup.replayState, completed.operations, "liked");

    expect(completed.operations).toHaveLength(5);
    expect(mutation.removedEntries.map(({ id }) => id)).toEqual(["source-a", "source-b"]);
    expect(projected.aggregate).toEqual(mutation.aggregate);
    expect(projected.aggregate.library.entries.filter(({ playlistId }) => playlistId === "source")).toEqual([]);
  });
});

function fixture() {
  const batch = new MusicLibraryOperationBatch(deviceState());
  batch.addTrack(testTrack({ id: "track-a", bvid: "BV1a", cid: "100" }));
  batch.addTrack(testTrack({ id: "track-b", bvid: "BV1b", cid: "200" }));
  batch.createPlaylist("source", "来源");
  batch.createPlaylist("target", "目标");
  batch.appendPlaylistEntry({ id: "source-a", playlistId: "source", trackId: "track-a" });
  batch.appendPlaylistEntry({ id: "source-b", playlistId: "source", trackId: "track-b" });
  batch.appendPlaylistEntry({ id: "target-a", playlistId: "target", trackId: "track-a" });
  const completed = batch.complete();
  const projected = replayMusicLibraryOperations(createEmptySyncState("dataset-a"), completed.operations, "liked");
  return { aggregate: projected.aggregate, replayState: projected.replayState, deviceState: completed.deviceState };
}

function deviceState(): SyncDeviceState {
  return { deviceId: "device-a", datasetId: "dataset-a", sequence: 0, logicalTime: 0, versionVector: {} };
}
