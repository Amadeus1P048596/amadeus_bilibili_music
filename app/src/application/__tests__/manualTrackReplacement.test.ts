import { describe, expect, it } from "vitest";

import { testTrack } from "../../domain/__tests__/fixtures";
import {
  addPlaylistToAggregate,
  blockTrackInAggregate,
  createMusicLibraryAggregate,
  importSearchTrackIntoPlaylist,
} from "../musicLibraryAggregate";
import {
  InvalidManualTrackReplacementSelectionError,
  LikedPlaylistTrackReplacementNotAllowedError,
  applyUserSelectedTrackReplacement,
} from "../manualTrackReplacement";

describe("applyUserSelectedTrackReplacement", () => {
  it("replaces only the current playlist at the end without inheriting state", () => {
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
    const playbackHistoryByTrackId = new Map([
      [oldTrack.id, { completed: 7 }],
    ]);
    const recommendationFeedbackByTrackId = new Map([
      [oldTrack.id, { skipped: true }],
    ]);

    const result = applyUserSelectedTrackReplacement(
      {
        aggregate,
        playbackHistoryByTrackId,
        recommendationFeedbackByTrackId,
      },
      {
        playlistId: "current",
        replacedEntryId: "old-current",
        replacementEntryId: "replacement-entry",
        selectedSource: {
          selectionKind: "user_selected",
          bvid: replacement.bvid,
          cid: replacement.cid,
        },
        replacementTrack: replacement,
      },
    );

    expect(entries(result.aggregate, "current")).toEqual([
      "anchor",
      "replacement",
    ]);
    expect(entries(result.aggregate, "other")).toEqual(["old"]);
    expect(entries(result.aggregate, "liked")).toEqual(["old"]);
    expect(result.aggregate.tracks.map(({ id }) => id)).toContain("old");
    expect(result.aggregate.recommendationBlocklist.blockedTrackIds).toEqual([
      "old",
    ]);
    expect(result.playbackHistoryByTrackId).toBe(playbackHistoryByTrackId);
    expect(result.playbackHistoryByTrackId.has("replacement")).toBe(false);
    expect(result.recommendationFeedbackByTrackId).toBe(
      recommendationFeedbackByTrackId,
    );
    expect(result.recommendationFeedbackByTrackId.has("replacement")).toBe(
      false,
    );
  });

  it("rejects applying a Track that differs from the explicit user selection", () => {
    const replacement = testTrack({
      id: "replacement",
      bvid: "BV1replacement",
      cid: "301",
    });
    const aggregate = addPlaylistToAggregate(
      createMusicLibraryAggregate("liked"),
      {
        id: "regular",
        name: "普通歌单",
      },
    );

    expect(() =>
      applyUserSelectedTrackReplacement(
        {
          aggregate,
          playbackHistoryByTrackId: new Map(),
          recommendationFeedbackByTrackId: new Map(),
        },
        {
          playlistId: "regular",
          replacedEntryId: "unused",
          replacementEntryId: "replacement-entry",
          selectedSource: {
            selectionKind: "user_selected",
            bvid: "BV1different",
            cid: replacement.cid,
          },
          replacementTrack: replacement,
        },
      ),
    ).toThrow(InvalidManualTrackReplacementSelectionError);
  });

  it("rejects replacement inside the liked playlist so the new Track cannot inherit liked membership", () => {
    const oldTrack = testTrack({ id: "old", bvid: "BV1old", cid: "101" });
    const replacement = testTrack({
      id: "replacement",
      bvid: "BV1replacement",
      cid: "301",
    });
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "liked",
      entryId: "old-liked",
      track: oldTrack,
    });

    expect(() =>
      applyUserSelectedTrackReplacement(
        {
          aggregate,
          playbackHistoryByTrackId: new Map(),
          recommendationFeedbackByTrackId: new Map(),
        },
        {
          playlistId: "liked",
          replacedEntryId: "old-liked",
          replacementEntryId: "replacement-entry",
          selectedSource: {
            selectionKind: "user_selected",
            bvid: replacement.bvid,
            cid: replacement.cid,
          },
          replacementTrack: replacement,
        },
      ),
    ).toThrow(LikedPlaylistTrackReplacementNotAllowedError);
  });
});

function entries(
  aggregate: ReturnType<typeof createMusicLibraryAggregate>,
  playlistId: string,
): readonly string[] {
  return aggregate.library.entries
    .filter((entry) => entry.playlistId === playlistId)
    .map(({ trackId }) => trackId);
}
