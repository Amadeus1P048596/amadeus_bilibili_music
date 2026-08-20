import { describe, expect, it } from "vitest";

import {
  addPlaylistToAggregate,
  blockTrackInAggregate,
  createMusicLibraryAggregate,
  importSearchTrackIntoPlaylist,
  TrackIdConflictError,
} from "../../../application/musicLibraryAggregate";
import { MusicLibraryOperationBatch } from "../../../application/musicLibraryOperationBatch";
import { testTrack } from "../../../domain/__tests__/fixtures";
import {
  appendManualTrackReplacementOperations,
  planManualTrackReplacementMutation,
} from "../manualTrackReplacementMutation";

describe("manual track replacement mutation", () => {
  it("plans current-playlist-only replacement and persists Track before entry changes", () => {
    const oldTrack = testTrack({ id: "old", bvid: "BV1old", cid: "101" });
    const anchor = testTrack({ id: "anchor", bvid: "BV1anchor", cid: "201" });
    const replacement = testTrack({
      id: "replacement",
      bvid: "BV1replacement",
      cid: "301",
    });
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "current",
      name: "当前歌单",
    });
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "other",
      name: "其他歌单",
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "current",
      entryId: "old-current",
      track: oldTrack,
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "current",
      entryId: "anchor-entry",
      track: anchor,
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "other",
      entryId: "old-other",
      track: oldTrack,
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "liked",
      entryId: "old-liked",
      track: oldTrack,
    });
    aggregate = blockTrackInAggregate(aggregate, oldTrack.id);

    const mutation = planManualTrackReplacementMutation(aggregate, {
      playlistId: "current",
      replacedEntryId: "old-current",
      replacementEntryId: "replacement-entry",
      selectedSource: selected(replacement),
      replacementTrack: replacement,
    });

    expect(mutation.changed).toBe(true);
    if (!mutation.changed) throw new Error("expected changed mutation");
    expect(mutation.registeredTrack).toBe(replacement);
    expect(entries(mutation.aggregate, "current")).toEqual([
      "anchor",
      "replacement",
    ]);
    expect(entries(mutation.aggregate, "other")).toEqual(["old"]);
    expect(entries(mutation.aggregate, "liked")).toEqual(["old"]);
    expect(mutation.aggregate.recommendationBlocklist.blockedTrackIds).toEqual([
      "old",
    ]);

    const batch = operationBatch();
    appendManualTrackReplacementOperations(batch, mutation, "old-current");
    expect(
      batch.complete().operations.map(({ target }) => target),
    ).toEqual([
      { entityType: "track", entityId: "replacement", field: "value" },
      {
        entityType: "playlist_entry",
        entityId: "old-current",
        field: "tombstone",
      },
      {
        entityType: "playlist_entry",
        entityId: "replacement-entry",
        field: "playlistId",
      },
      {
        entityType: "playlist_entry",
        entityId: "replacement-entry",
        field: "trackId",
      },
      {
        entityType: "playlist_entry",
        entityId: "replacement-entry",
        field: "position",
      },
    ]);
  });

  it("reuses a canonical replacement already registered by another playlist", () => {
    const oldTrack = testTrack({ id: "old", bvid: "BV1old", cid: "101" });
    const canonical = testTrack({
      id: "canonical",
      bvid: "BV1replacement",
      cid: "301",
    });
    let aggregate = withPlaylists();
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "current",
      entryId: "old-current",
      track: oldTrack,
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "other",
      entryId: "canonical-other",
      track: canonical,
    });
    const incoming = testTrack({
      id: "incoming",
      bvid: canonical.bvid,
      cid: canonical.cid,
    });

    const mutation = planManualTrackReplacementMutation(aggregate, {
      playlistId: "current",
      replacedEntryId: "old-current",
      replacementEntryId: "replacement-entry",
      selectedSource: selected(incoming),
      replacementTrack: incoming,
    });

    expect(mutation.changed).toBe(true);
    if (!mutation.changed) throw new Error("expected changed mutation");
    expect(mutation.registeredTrack).toBeNull();
    expect(mutation.replacementEntry.trackId).toBe(canonical.id);
    const batch = operationBatch();
    appendManualTrackReplacementOperations(batch, mutation, "old-current");
    expect(batch.complete().operations[0].target).toEqual({
      entityType: "playlist_entry",
      entityId: "old-current",
      field: "tombstone",
    });
  });

  it("returns a typed no-op when the selected source is already in the current playlist", () => {
    const oldTrack = testTrack({ id: "old", bvid: "BV1old", cid: "101" });
    const replacement = testTrack({
      id: "replacement",
      bvid: "BV1replacement",
      cid: "301",
    });
    let aggregate = withPlaylists();
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "current",
      entryId: "old-current",
      track: oldTrack,
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "current",
      entryId: "replacement-existing",
      track: replacement,
    });

    const mutation = planManualTrackReplacementMutation(aggregate, {
      playlistId: "current",
      replacedEntryId: "old-current",
      replacementEntryId: "unused-entry",
      selectedSource: selected(replacement),
      replacementTrack: replacement,
    });

    expect(mutation).toEqual({
      changed: false,
      reason: "replacement_source_already_in_playlist",
      aggregate,
      replacementEntry: null,
      registeredTrack: null,
    });
  });

  it("preserves the aggregate TrackId conflict as a typed error", () => {
    const existing = testTrack({
      id: "conflict",
      bvid: "BV1existing",
      cid: "101",
    });
    const conflicting = testTrack({
      id: "conflict",
      bvid: "BV1different",
      cid: "301",
    });
    let aggregate = withPlaylists();
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "current",
      entryId: "old-current",
      track: existing,
    });

    expect(() =>
      planManualTrackReplacementMutation(aggregate, {
        playlistId: "current",
        replacedEntryId: "old-current",
        replacementEntryId: "replacement-entry",
        selectedSource: selected(conflicting),
        replacementTrack: conflicting,
      }),
    ).toThrow(TrackIdConflictError);
  });
});

function withPlaylists() {
  let aggregate = createMusicLibraryAggregate("liked");
  aggregate = addPlaylistToAggregate(aggregate, {
    id: "current",
    name: "当前歌单",
  });
  return addPlaylistToAggregate(aggregate, {
    id: "other",
    name: "其他歌单",
  });
}

function selected(track: ReturnType<typeof testTrack>) {
  return {
    selectionKind: "user_selected" as const,
    bvid: track.bvid,
    cid: track.cid,
  };
}

function entries(
  aggregate: ReturnType<typeof createMusicLibraryAggregate>,
  playlistId: string,
): readonly string[] {
  return aggregate.library.entries
    .filter((entry) => entry.playlistId === playlistId)
    .map(({ trackId }) => trackId);
}

function operationBatch(): MusicLibraryOperationBatch {
  return new MusicLibraryOperationBatch({
    deviceId: "device-a",
    datasetId: "dataset-a",
    sequence: 0,
    logicalTime: 0,
    versionVector: {},
  });
}
