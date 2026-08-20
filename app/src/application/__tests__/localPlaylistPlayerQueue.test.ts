import { describe, expect, it } from "vitest";

import { testTrack } from "../../domain/__tests__/fixtures";
import type { Track } from "../../domain/track";
import {
  advanceLocalPlaylistAfterNaturalEnd,
  LocalPlaylistQueueCurrentTrackError,
  LocalPlaylistQueueTrackReferenceError,
  LocalPlaylistQueueTrackResolutionError,
  buildLocalPlaylistPlayerQueue,
  resolveLocalPlaylistQueueTrack,
} from "../localPlaylistPlayerQueue";
import type { MusicLibraryAggregate } from "../musicLibraryAggregate";
import {
  selectAdjacentTrack,
  setPlaybackMode,
  type QueueRandomSource,
} from "../playerQueue";

describe("local playlist player queue", () => {
  it("uses PlaylistEntry order, resolves TrackId and never wraps adjacent controls", () => {
    const first = testTrack({ id: "first", bvid: "BV1first", cid: "101" });
    const second = testTrack({ id: "second", bvid: "BV1second", cid: "201" });
    const third = testTrack({ id: "third", bvid: "BV1third", cid: "301" });
    const queue = buildLocalPlaylistPlayerQueue(
      library(
        [third, first, second],
        [
          { id: "entry-first", playlistId: "playlist", trackId: first.id },
          { id: "entry-second", playlistId: "playlist", trackId: second.id },
          { id: "entry-third", playlistId: "playlist", trackId: third.id },
        ],
      ),
      { playlistId: "playlist", currentTrackId: second.id },
    );

    expect(queue.state.trackIds).toEqual(["first", "second", "third"]);
    expect(resolveLocalPlaylistQueueTrack(queue, "second")).toBe(second);
    expect(selectAdjacentTrack(queue.state, -1).selectedTrackId).toBe("first");
    expect(selectAdjacentTrack(queue.state, 1).selectedTrackId).toBe("third");
    const firstState = selectAdjacentTrack(queue.state, -1).state;
    expect(selectAdjacentTrack(firstState, -1).selectedTrackId).toBeNull();
    expect(() => resolveLocalPlaylistQueueTrack(queue, "outside")).toThrow(
      LocalPlaylistQueueTrackResolutionError,
    );
  });

  it("keeps non-available tracks in queue order and reports their source facts", () => {
    const unavailable = withAvailability(
      testTrack({ id: "unavailable", bvid: "BV1missing", cid: "101" }),
      "unavailable",
      "视频已下架",
    );
    const available = testTrack({ id: "available", bvid: "BV1ok", cid: "201" });
    const queue = buildLocalPlaylistPlayerQueue(
      library(
        [unavailable, available],
        [
          {
            id: "unavailable-entry",
            playlistId: "playlist",
            trackId: unavailable.id,
          },
          {
            id: "available-entry",
            playlistId: "playlist",
            trackId: available.id,
          },
        ],
      ),
      { playlistId: "playlist", currentTrackId: unavailable.id },
    );

    expect(queue.state.trackIds).toEqual(["unavailable", "available"]);
    expect(queue.diagnostics).toEqual([
      {
        kind: "track_unavailable_for_automatic_playback",
        playlistEntryId: "unavailable-entry",
        trackId: "unavailable",
        availability: "unavailable",
        reason: "视频已下架",
      },
    ]);
  });

  it("skips confirmed unavailable tracks without guessing that unknown means unavailable", () => {
    const current = testTrack({ id: "current", bvid: "BV1current", cid: "101" });
    const unavailable = withAvailability(
      testTrack({ id: "unavailable", bvid: "BV1missing", cid: "201" }),
      "unavailable",
      "视频已下架",
    );
    const unknown = withAvailability(
      testTrack({ id: "unknown", bvid: "BV1unknown", cid: "301" }),
      "unknown",
      "尚未重新匹配",
    );
    const available = testTrack({ id: "available", bvid: "BV1ok", cid: "401" });
    const queue = buildLocalPlaylistPlayerQueue(
      library(
        [current, unavailable, unknown, available],
        [current, unavailable, unknown, available].map((track) => ({
          id: `entry-${track.id}`,
          playlistId: "playlist",
          trackId: track.id,
        })),
      ),
      { playlistId: "playlist", currentTrackId: current.id },
    );

    expect(
      advanceLocalPlaylistAfterNaturalEnd(queue, randomSource(0)),
    ).toEqual({
      state: { ...queue.state, currentIndex: 2 },
      selectedTrackId: "unknown",
      skippedTracks: [
        {
          trackId: "unavailable",
          availability: "unavailable",
          reason: "视频已下架",
        },
      ],
      stopReason: null,
    });
  });

  it("uses the same availability report for automatic shuffle continuation", () => {
    const current = testTrack({ id: "current", bvid: "BV1current", cid: "101" });
    const unavailable = withAvailability(
      testTrack({ id: "unavailable", bvid: "BV1missing", cid: "201" }),
      "unavailable",
      "视频已下架",
    );
    const available = testTrack({ id: "available", bvid: "BV1ok", cid: "301" });
    const queue = buildLocalPlaylistPlayerQueue(
      library(
        [current, unavailable, available],
        [current, unavailable, available].map((track) => ({
          id: `entry-${track.id}`,
          playlistId: "playlist",
          trackId: track.id,
        })),
      ),
      { playlistId: "playlist", currentTrackId: current.id },
    );
    const shuffleQueue = {
      ...queue,
      state: setPlaybackMode(queue.state, "shuffle"),
    };

    const selection = advanceLocalPlaylistAfterNaturalEnd(
      shuffleQueue,
      randomSource(0, 0),
    );

    expect(selection.selectedTrackId).toBe("available");
    expect(selection.skippedTracks).toEqual([
      {
        trackId: "unavailable",
        availability: "unavailable",
        reason: "视频已下架",
      },
    ]);
  });

  it("raises typed errors for dangling entries and a current track outside the playlist", () => {
    const track = testTrack({ id: "track", bvid: "BV1track", cid: "101" });
    const dangling = library(
      [track],
      [{ id: "dangling", playlistId: "playlist", trackId: "deleted" }],
    );

    expect(() =>
      buildLocalPlaylistPlayerQueue(dangling, {
        playlistId: "playlist",
        currentTrackId: track.id,
      }),
    ).toThrow(LocalPlaylistQueueTrackReferenceError);
    expect(() =>
      buildLocalPlaylistPlayerQueue(library([track], []), {
        playlistId: "playlist",
        currentTrackId: track.id,
      }),
    ).toThrow(LocalPlaylistQueueCurrentTrackError);
  });
});

function library(
  tracks: readonly Track[],
  entries: MusicLibraryAggregate["library"]["entries"],
): MusicLibraryAggregate {
  return {
    tracks,
    library: {
      playlists: [
        { id: "liked", kind: "liked", name: "我喜欢的音乐" },
        { id: "playlist", kind: "regular", name: "本地歌单" },
      ],
      entries,
    },
    recommendationBlocklist: { blockedTrackIds: [] },
  };
}

function withAvailability(
  track: Track,
  availability: Track["availability"],
  unavailableReason: string | null,
): Track {
  return { ...track, availability, unavailableReason };
}

function randomSource(...values: readonly number[]): QueueRandomSource {
  let index = 0;
  return {
    nextUnit() {
      const value = values[index];
      index += 1;
      return value ?? 0;
    },
  };
}
