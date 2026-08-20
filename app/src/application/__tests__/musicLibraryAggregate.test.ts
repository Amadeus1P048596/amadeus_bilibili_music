import { describe, expect, it } from "vitest";

import { LikedPlaylistCannotBeDeletedError } from "../../domain/playlist";
import { testTrack } from "../../domain/__tests__/fixtures";
import {
  addPlaylistToAggregate,
  blockTrackInAggregate,
  createMusicLibraryAggregate,
  deletePlaylistFromAggregate,
  importSearchTrackIntoPlaylist,
  removeTrackFromPlaylistAggregate,
  renamePlaylistInAggregate,
  replaceTrackInAggregate,
  toggleLikedTrackInAggregate,
} from "../musicLibraryAggregate";

const firstTrack = testTrack({ id: "track-a", bvid: "BV1same", cid: "100" });

describe("MusicLibraryAggregate commands", () => {
  it("creates, renames and deletes regular playlists without requiring unique names", () => {
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-a",
      name: "  通勤  ",
    });
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-b",
      name: "夜晚",
    });
    aggregate = renamePlaylistInAggregate(aggregate, {
      playlistId: "playlist-b",
      name: "通勤",
    });

    expect(aggregate.library.playlists.slice(1).map(({ name }) => name)).toEqual([
      "通勤",
      "通勤",
    ]);

    aggregate = deletePlaylistFromAggregate(aggregate, "playlist-a");
    expect(aggregate.library.playlists.map(({ id }) => id)).toEqual([
      "liked",
      "playlist-b",
    ]);
  });

  it("imports a search track once per playlist by bvid and cid", () => {
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-a",
      name: "通勤",
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-a",
      entryId: "entry-a",
      track: firstTrack,
    });

    const unchanged = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-a",
      entryId: "entry-duplicate",
      track: testTrack({ id: "track-duplicate", bvid: "BV1same", cid: "100" }),
    });

    expect(unchanged).toBe(aggregate);
    expect(unchanged.tracks).toEqual([firstTrack]);
    expect(unchanged.library.entries).toEqual([
      { id: "entry-a", playlistId: "playlist-a", trackId: "track-a" },
    ]);
  });

  it("reuses one Track when the same source is added to another playlist", () => {
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-a",
      name: "通勤",
    });
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-b",
      name: "夜晚",
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-a",
      entryId: "entry-a",
      track: firstTrack,
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-b",
      entryId: "entry-b",
      track: testTrack({ id: "track-other", bvid: "BV1same", cid: "100" }),
    });

    expect(aggregate.tracks).toEqual([firstTrack]);
    expect(aggregate.library.entries[aggregate.library.entries.length - 1]).toEqual({
      id: "entry-b",
      playlistId: "playlist-b",
      trackId: "track-a",
    });
  });

  it("toggles liked membership and never deletes the liked playlist", () => {
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-a",
      name: "通勤",
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-a",
      entryId: "entry-a",
      track: firstTrack,
    });

    aggregate = toggleLikedTrackInAggregate(aggregate, {
      trackId: "track-a",
      entryId: "liked-entry",
    });
    expect(aggregate.library.entries[aggregate.library.entries.length - 1]).toEqual({
      id: "liked-entry",
      playlistId: "liked",
      trackId: "track-a",
    });

    aggregate = toggleLikedTrackInAggregate(aggregate, {
      trackId: "track-a",
      entryId: "unused",
    });
    expect(
      aggregate.library.entries.some(({ playlistId }) => playlistId === "liked"),
    ).toBe(false);
    expect(() => deletePlaylistFromAggregate(aggregate, "liked")).toThrow(
      LikedPlaylistCannotBeDeletedError,
    );
  });

  it("removes only the selected playlist entry", () => {
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-a",
      name: "通勤",
    });
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-b",
      name: "夜晚",
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-a",
      entryId: "entry-a",
      track: firstTrack,
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-b",
      entryId: "entry-b",
      track: firstTrack,
    });

    const removed = removeTrackFromPlaylistAggregate(aggregate, {
      playlistId: "playlist-a",
      entryId: "entry-a",
    });

    expect(removed.library.entries).toEqual([
      { id: "entry-b", playlistId: "playlist-b", trackId: "track-a" },
    ]);
    expect(removed.tracks).toEqual([firstTrack]);
  });

  it("replaces only the selected playlist and keeps block state on the old track", () => {
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-a",
      name: "通勤",
    });
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-b",
      name: "夜晚",
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-a",
      entryId: "old-entry-a",
      track: firstTrack,
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-a",
      entryId: "anchor-entry",
      track: testTrack({ id: "anchor", bvid: "BV1anchor", cid: "200" }),
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-b",
      entryId: "old-entry-b",
      track: firstTrack,
    });
    aggregate = blockTrackInAggregate(aggregate, "track-a");

    const replaced = replaceTrackInAggregate(aggregate, {
      playlistId: "playlist-a",
      replacedEntryId: "old-entry-a",
      replacementEntryId: "replacement-entry",
      replacementTrack: testTrack({
        id: "replacement",
        bvid: "BV1replacement",
        cid: "300",
      }),
    });

    expect(
      replaced.library.entries
        .filter(({ playlistId }) => playlistId === "playlist-a")
        .map(({ trackId }) => trackId),
    ).toEqual(["anchor", "replacement"]);
    expect(
      replaced.library.entries
        .filter(({ playlistId }) => playlistId === "playlist-b")
        .map(({ trackId }) => trackId),
    ).toEqual(["track-a"]);
    expect(replaced.recommendationBlocklist.blockedTrackIds).toEqual([
      "track-a",
    ]);
  });

  it("returns the same aggregate when a track is blocked twice", () => {
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "liked",
      entryId: "liked-entry",
      track: firstTrack,
    });
    const blocked = blockTrackInAggregate(aggregate, firstTrack.id);
    const duplicate = blockTrackInAggregate(blocked, firstTrack.id);

    expect(blocked.recommendationBlocklist.blockedTrackIds).toEqual([
      firstTrack.id,
    ]);
    expect(duplicate).toBe(blocked);
  });
});
