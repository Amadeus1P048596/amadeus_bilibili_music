import { describe, expect, it } from "vitest";

import {
  LikedPlaylistCannotBeDeletedError,
  LikedPlaylistCannotBeRenamedError,
  PlaylistNameCannotBeEmptyError,
  addRegularPlaylist,
  appendTrackToPlaylist,
  createMusicLibrary,
  deletePlaylist,
  entriesForPlaylist,
  isTrackLiked,
  movePlaylistEntry,
  PlaylistEntryCannotMoveBeforeItselfError,
  renamePlaylist,
  replaceTrackInPlaylist,
  toggleLikedTrack,
} from "../playlist";

describe("MusicLibrary playlists", () => {
  it("creates the non-deletable liked playlist", () => {
    const library = createMusicLibrary({ likedPlaylistId: "liked" });

    expect(library.playlists).toEqual([
      { id: "liked", kind: "liked", name: "我喜欢的音乐" },
    ]);
    expect(() => deletePlaylist(library, "liked")).toThrow(
      LikedPlaylistCannotBeDeletedError,
    );
  });

  it("toggles liked membership without a second liked flag", () => {
    const library = createMusicLibrary({ likedPlaylistId: "liked" });

    const liked = toggleLikedTrack(library, {
      trackId: "track-a",
      entryId: "liked-entry-a",
    });
    expect(isTrackLiked(liked, "track-a")).toBe(true);

    const unliked = toggleLikedTrack(liked, {
      trackId: "track-a",
      entryId: "unused-when-removing",
    });
    expect(isTrackLiked(unliked, "track-a")).toBe(false);
    expect(entriesForPlaylist(unliked, "liked")).toEqual([]);
  });

  it("trims non-empty regular playlist names and allows duplicate names", () => {
    let library = createMusicLibrary({ likedPlaylistId: "liked" });
    library = addRegularPlaylist(library, {
      id: "playlist-a",
      name: "  通勤  ",
    });
    library = addRegularPlaylist(library, {
      id: "playlist-b",
      name: "通勤",
    });

    expect(library.playlists.slice(1).map(({ name }) => name)).toEqual([
      "通勤",
      "通勤",
    ]);
    expect(() =>
      addRegularPlaylist(library, { id: "playlist-c", name: " \n\t " }),
    ).toThrow(PlaylistNameCannotBeEmptyError);
  });

  it("renames only regular playlists with a trimmed non-empty name", () => {
    let library = createMusicLibrary({ likedPlaylistId: "liked" });
    library = addRegularPlaylist(library, {
      id: "playlist-a",
      name: "通勤",
    });
    library = addRegularPlaylist(library, {
      id: "playlist-b",
      name: "夜晚",
    });

    library = renamePlaylist(library, {
      playlistId: "playlist-b",
      name: "  通勤  ",
    });

    expect(library.playlists.map(({ name }) => name)).toEqual([
      "我喜欢的音乐",
      "通勤",
      "通勤",
    ]);
    expect(() =>
      renamePlaylist(library, { playlistId: "playlist-a", name: "  " }),
    ).toThrow(PlaylistNameCannotBeEmptyError);
    expect(() =>
      renamePlaylist(library, { playlistId: "liked", name: "其他名称" }),
    ).toThrow(LikedPlaylistCannotBeRenamedError);
  });

  it("deletes a regular playlist and its entries", () => {
    let library = createMusicLibrary({ likedPlaylistId: "liked" });
    library = addRegularPlaylist(library, {
      id: "playlist-a",
      name: "通勤",
    });
    library = appendTrackToPlaylist(library, {
      playlistId: "playlist-a",
      trackId: "track-a",
      entryId: "entry-a",
    });

    const deleted = deletePlaylist(library, "playlist-a");

    expect(deleted.playlists).toEqual([
      { id: "liked", kind: "liked", name: "我喜欢的音乐" },
    ]);
    expect(deleted.entries).toEqual([]);
  });

  it("appends ordinary additions to the end of their target playlist", () => {
    let library = createMusicLibrary({ likedPlaylistId: "liked" });
    library = addRegularPlaylist(library, {
      id: "playlist-a",
      name: "通勤",
    });
    library = appendTrackToPlaylist(library, {
      playlistId: "playlist-a",
      trackId: "track-a",
      entryId: "entry-a",
    });
    library = appendTrackToPlaylist(library, {
      playlistId: "playlist-a",
      trackId: "track-b",
      entryId: "entry-b",
    });

    expect(entriesForPlaylist(library, "playlist-a").map(({ trackId }) => trackId)).toEqual([
      "track-a",
      "track-b",
    ]);
  });

  it("replaces only the selected playlist entry and appends the replacement", () => {
    let library = createMusicLibrary({ likedPlaylistId: "liked" });
    library = addRegularPlaylist(library, {
      id: "playlist-a",
      name: "通勤",
    });
    library = addRegularPlaylist(library, {
      id: "playlist-b",
      name: "夜晚",
    });

    library = appendTrackToPlaylist(library, {
      playlistId: "playlist-a",
      trackId: "old-track",
      entryId: "old-entry-a",
    });
    library = appendTrackToPlaylist(library, {
      playlistId: "playlist-a",
      trackId: "anchor-track",
      entryId: "anchor-entry",
    });
    library = appendTrackToPlaylist(library, {
      playlistId: "playlist-b",
      trackId: "old-track",
      entryId: "old-entry-b",
    });
    library = toggleLikedTrack(library, {
      trackId: "old-track",
      entryId: "liked-old-entry",
    });

    const replaced = replaceTrackInPlaylist(library, {
      playlistId: "playlist-a",
      replacedEntryId: "old-entry-a",
      replacementTrackId: "new-track",
      replacementEntryId: "new-entry-a",
    });

    expect(entriesForPlaylist(replaced, "playlist-a").map(({ trackId }) => trackId)).toEqual([
      "anchor-track",
      "new-track",
    ]);
    expect(entriesForPlaylist(replaced, "playlist-b").map(({ trackId }) => trackId)).toEqual([
      "old-track",
    ]);
    expect(isTrackLiked(replaced, "old-track")).toBe(true);
    expect(isTrackLiked(replaced, "new-track")).toBe(false);
  });

  it.each(["liked", "playlist-a"])(
    "moves one entry before a target or to the end in %s without rebuilding entries",
    (playlistId) => {
      let library = createMusicLibrary({ likedPlaylistId: "liked" });
      library = addRegularPlaylist(library, {
        id: "playlist-a",
        name: "通勤",
      });
      for (const suffix of ["a", "b", "c"]) {
        library = appendTrackToPlaylist(library, {
          playlistId,
          trackId: `track-${suffix}`,
          entryId: `${playlistId}-${suffix}`,
        });
      }

      const before = movePlaylistEntry(library, {
        playlistId,
        entryId: `${playlistId}-c`,
        beforeEntryId: `${playlistId}-a`,
      });
      expect(entriesForPlaylist(before, playlistId).map(({ id }) => id)).toEqual([
        `${playlistId}-c`,
        `${playlistId}-a`,
        `${playlistId}-b`,
      ]);

      const atEnd = movePlaylistEntry(before, {
        playlistId,
        entryId: `${playlistId}-a`,
        beforeEntryId: null,
      });
      expect(entriesForPlaylist(atEnd, playlistId).map(({ id }) => id)).toEqual([
        `${playlistId}-c`,
        `${playlistId}-b`,
        `${playlistId}-a`,
      ]);
      expect(atEnd.entries).toHaveLength(library.entries.length);
    },
  );

  it("rejects a self target and treats an already-satisfied move as a no-op", () => {
    let library = createMusicLibrary({ likedPlaylistId: "liked" });
    library = appendTrackToPlaylist(library, {
      playlistId: "liked",
      trackId: "track-a",
      entryId: "entry-a",
    });
    library = appendTrackToPlaylist(library, {
      playlistId: "liked",
      trackId: "track-b",
      entryId: "entry-b",
    });

    expect(
      movePlaylistEntry(library, {
        playlistId: "liked",
        entryId: "entry-a",
        beforeEntryId: "entry-b",
      }),
    ).toBe(library);
    expect(() =>
      movePlaylistEntry(library, {
        playlistId: "liked",
        entryId: "entry-a",
        beforeEntryId: "entry-a",
      }),
    ).toThrow(PlaylistEntryCannotMoveBeforeItselfError);
  });
});
