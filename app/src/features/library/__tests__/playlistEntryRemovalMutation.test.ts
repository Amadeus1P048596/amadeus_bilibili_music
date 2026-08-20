import { describe, expect, it } from "vitest";

import {
  addPlaylistToAggregate,
  createMusicLibraryAggregate,
  importSearchTrackIntoPlaylist,
  TrackNotFoundError,
} from "../../../application/musicLibraryAggregate";
import { MusicLibraryOperationBatch } from "../../../application/musicLibraryOperationBatch";
import { testTrack } from "../../../domain/__tests__/fixtures";
import { PlaylistEntryNotFoundError } from "../../../domain/playlist";
import {
  appendPlaylistEntryRemovalOperation,
  appendPlaylistEntriesRemovalOperations,
  DuplicatePlaylistEntryRemovalError,
  planPlaylistEntryRemovalMutation,
  planPlaylistEntriesRemovalMutation,
  PlaylistEntryRemovalSelectionCannotBeEmptyError,
} from "../playlistEntryRemovalMutation";

describe("playlist entry removal mutation", () => {
  it.each(["liked", "regular"])("removes one %s entry with only a tombstone and keeps its Track", (playlistId) => {
    const track = testTrack({ id: "track-a", bvid: "BV1track", cid: "101" });
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "regular",
      name: "普通歌单",
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId,
      entryId: `${playlistId}-entry`,
      track,
    });

    const mutation = planPlaylistEntryRemovalMutation(aggregate, {
      playlistId,
      entryId: `${playlistId}-entry`,
    });

    expect(mutation.aggregate.library.entries).toEqual([]);
    expect(mutation.aggregate.tracks).toEqual([track]);
    const batch = operationBatch();
    appendPlaylistEntryRemovalOperation(batch, mutation);
    expect(batch.complete().operations.map(({ target }) => target)).toEqual([
      {
        entityType: "playlist_entry",
        entityId: `${playlistId}-entry`,
        field: "tombstone",
      },
    ]);
  });

  it("raises typed errors for a wrong playlist and repeated removal", () => {
    const track = testTrack({ id: "track-a", bvid: "BV1track", cid: "101" });
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "regular",
      name: "普通歌单",
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "regular",
      entryId: "entry-a",
      track,
    });

    expect(() =>
      planPlaylistEntryRemovalMutation(aggregate, {
        playlistId: "liked",
        entryId: "entry-a",
      }),
    ).toThrow(PlaylistEntryNotFoundError);
    const removed = planPlaylistEntryRemovalMutation(aggregate, {
      playlistId: "regular",
      entryId: "entry-a",
    });
    expect(() =>
      planPlaylistEntryRemovalMutation(removed.aggregate, {
        playlistId: "regular",
        entryId: "entry-a",
      }),
    ).toThrow(PlaylistEntryNotFoundError);
  });

  it("rejects a dangling entry instead of tombstoning it silently", () => {
    const aggregate = {
      ...createMusicLibraryAggregate("liked"),
      library: {
        ...createMusicLibraryAggregate("liked").library,
        entries: [
          { id: "dangling", playlistId: "liked", trackId: "missing-track" },
        ],
      },
    };

    expect(() =>
      planPlaylistEntryRemovalMutation(aggregate, {
        playlistId: "liked",
        entryId: "dangling",
      }),
    ).toThrow(TrackNotFoundError);
  });

  it("removes several entries from only the explicit playlist in one operation batch", () => {
    const tracks = [
      testTrack({ id: "track-a", bvid: "BV1a", cid: "101" }),
      testTrack({ id: "track-b", bvid: "BV1b", cid: "102" }),
      testTrack({ id: "track-c", bvid: "BV1c", cid: "103" }),
    ];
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
      entryId: "entry-a",
      track: tracks[0],
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "current",
      entryId: "entry-b",
      track: tracks[1],
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "current",
      entryId: "entry-c",
      track: tracks[2],
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "other",
      entryId: "other-entry",
      track: tracks[0],
    });

    const mutation = planPlaylistEntriesRemovalMutation(aggregate, {
      playlistId: "current",
      entryIds: ["entry-a", "entry-b"],
    });
    const batch = operationBatch();
    appendPlaylistEntriesRemovalOperations(batch, mutation);
    const completed = batch.complete();

    expect(mutation.removedEntries.map(({ id }) => id)).toEqual([
      "entry-a",
      "entry-b",
    ]);
    expect(mutation.aggregate.library.entries.map(({ id }) => id)).toEqual([
      "entry-c",
      "other-entry",
    ]);
    expect(mutation.aggregate.tracks).toEqual(aggregate.tracks);
    expect(mutation.aggregate.recommendationBlocklist).toEqual(
      aggregate.recommendationBlocklist,
    );
    expect(completed.operations.map(({ target }) => target)).toEqual([
      {
        entityType: "playlist_entry",
        entityId: "entry-a",
        field: "tombstone",
      },
      {
        entityType: "playlist_entry",
        entityId: "entry-b",
        field: "tombstone",
      },
    ]);
  });

  it("rejects an empty or duplicate batch with typed errors", () => {
    const aggregate = createMusicLibraryAggregate("liked");

    expect(() =>
      planPlaylistEntriesRemovalMutation(aggregate, {
        playlistId: "liked",
        entryIds: [],
      }),
    ).toThrow(PlaylistEntryRemovalSelectionCannotBeEmptyError);
    expect(() =>
      planPlaylistEntriesRemovalMutation(aggregate, {
        playlistId: "liked",
        entryIds: ["entry-a", "entry-a"],
      }),
    ).toThrow(DuplicatePlaylistEntryRemovalError);
  });

  it("validates every selected entry and track before any tombstone can be appended", () => {
    const track = testTrack({ id: "track-a", bvid: "BV1a", cid: "101" });
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "current",
      name: "当前歌单",
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "current",
      entryId: "entry-a",
      track,
    });

    expect(() =>
      planPlaylistEntriesRemovalMutation(aggregate, {
        playlistId: "current",
        entryIds: ["entry-a", "missing-entry"],
      }),
    ).toThrow(PlaylistEntryNotFoundError);

    const danglingAggregate = {
      ...aggregate,
      library: {
        ...aggregate.library,
        entries: [
          ...aggregate.library.entries,
          {
            id: "dangling-entry",
            playlistId: "current",
            trackId: "missing-track",
          },
        ],
      },
    };
    expect(() =>
      planPlaylistEntriesRemovalMutation(danglingAggregate, {
        playlistId: "current",
        entryIds: ["entry-a", "dangling-entry"],
      }),
    ).toThrow(TrackNotFoundError);
  });
});

function operationBatch(): MusicLibraryOperationBatch {
  return new MusicLibraryOperationBatch({
    deviceId: "device-a",
    datasetId: "dataset-a",
    sequence: 0,
    logicalTime: 0,
    versionVector: {},
  });
}
