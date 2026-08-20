import { describe, expect, it, vi } from "vitest";

import { testTrack } from "../../../domain/__tests__/fixtures";
import {
  createMusicLibraryAggregate,
  setRecommendationExclusionInAggregate,
  type MusicLibraryAggregate,
} from "../../../application/musicLibraryAggregate";
import { recommendationExclusionFromTrack } from "../../../domain/recommendationExclusion";
import {
  executeRecommendationUnblockMutation,
  planRecommendationUnblockMutation,
} from "../recommendationUnblockMutation";

describe("recommendation unblock mutation", () => {
  it("deactivates only the selected hidden exclusion", async () => {
    const first = testTrack({ id: "first", bvid: "BV-first", cid: "cid-first" });
    const second = testTrack({ id: "second", bvid: "BV-second", cid: "cid-second" });
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = setRecommendationExclusionInAggregate(
      aggregate,
      recommendationExclusionFromTrack(first, "2026-08-17T00:00:00.000Z"),
    );
    aggregate = setRecommendationExclusionInAggregate(
      aggregate,
      recommendationExclusionFromTrack(second, "2026-08-17T00:00:00.000Z"),
    );
    const persist = vi.fn(async () => undefined);

    const mutation = await executeRecommendationUnblockMutation(aggregate, first.id, persist);

    expect(mutation.unblocked).toBe(true);
    expect(mutation.aggregate.recommendationBlocklist.blockedTrackIds).toEqual([second.id]);
    expect(mutation.aggregate.tracks).toBe(aggregate.tracks);
    expect(mutation.aggregate.library).toBe(aggregate.library);
    expect(mutation.exclusion).toMatchObject({ id: first.id, blocked: false });
    expect(persist).toHaveBeenCalledWith(mutation.aggregate, mutation.exclusion, null);
  });

  it("still unblocks a legacy Track-backed record during migration", async () => {
    const track = testTrack({ id: "legacy", bvid: "BV-legacy", cid: "cid-legacy" });
    const aggregate: MusicLibraryAggregate = {
      tracks: [track],
      library: { playlists: [{ id: "liked", kind: "liked", name: "我喜欢的音乐" }], entries: [] },
      recommendationBlocklist: { blockedTrackIds: [track.id] },
    };
    const persist = vi.fn(async () => undefined);

    const mutation = await executeRecommendationUnblockMutation(aggregate, track.id, persist);

    expect(mutation.unblocked).toBe(true);
    expect(mutation.exclusion).toBeNull();
    expect(persist).toHaveBeenCalledWith(mutation.aggregate, null, track.id);
  });

  it("is idempotent and does not persist when already unblocked", async () => {
    const aggregate = createMusicLibraryAggregate("liked");
    const persist = vi.fn(async () => undefined);

    expect(planRecommendationUnblockMutation(aggregate, "missing")).toEqual({
      aggregate,
      trackId: "missing",
      unblocked: false,
      exclusion: null,
    });
    await expect(executeRecommendationUnblockMutation(aggregate, "missing", persist))
      .resolves.toEqual({ aggregate, trackId: "missing", unblocked: false, exclusion: null });
    expect(persist).not.toHaveBeenCalled();
  });
});
