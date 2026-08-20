import { describe, expect, it } from "vitest";

import {
  addRegularPlaylist,
  appendTrackToPlaylist,
  createMusicLibrary,
  entriesForPlaylist,
} from "../../domain/playlist";
import { replaceTrackInCurrentPlaylist } from "../replaceTrackInCurrentPlaylist";

describe("replaceTrackInCurrentPlaylist", () => {
  it("does not migrate playback history or recommendation feedback to the replacement", () => {
    let library = createMusicLibrary({ likedPlaylistId: "liked" });
    library = addRegularPlaylist(library, {
      id: "playlist-a",
      name: "通勤",
    });
    library = appendTrackToPlaylist(library, {
      playlistId: "playlist-a",
      trackId: "old-track",
      entryId: "old-entry",
    });

    const playbackHistoryByTrackId = new Map([
      ["old-track", { playCount: 7 }],
    ]);
    const recommendationFeedbackByTrackId = new Map([
      ["old-track", { skipped: true }],
    ]);

    const result = replaceTrackInCurrentPlaylist(
      {
        library,
        playbackHistoryByTrackId,
        recommendationFeedbackByTrackId,
      },
      {
        playlistId: "playlist-a",
        replacedEntryId: "old-entry",
        replacementTrackId: "new-track",
        replacementEntryId: "new-entry",
      },
    );

    expect(entriesForPlaylist(result.library, "playlist-a").map(({ trackId }) => trackId)).toEqual([
      "new-track",
    ]);
    expect(result.playbackHistoryByTrackId).toBe(playbackHistoryByTrackId);
    expect(result.playbackHistoryByTrackId.has("new-track")).toBe(false);
    expect(result.recommendationFeedbackByTrackId).toBe(
      recommendationFeedbackByTrackId,
    );
    expect(result.recommendationFeedbackByTrackId.has("new-track")).toBe(false);
  });
});
