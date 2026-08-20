import { describe, expect, it } from "vitest";

import { testTrack } from "../../domain/__tests__/fixtures";
import { recommendationExclusionFromTrack } from "../../domain/recommendationExclusion";
import { createMusicLibraryAggregate } from "../musicLibraryAggregate";
import { planRecommendationExclusionMaintenance } from "../recommendationExclusionMaintenance";

describe("recommendation exclusion maintenance", () => {
  it("migrates an orphan legacy block and deletes only its MusicLibrary Track", () => {
    const track = testTrack({ id: "legacy", bvid: "BV-legacy", cid: "100" });
    const aggregate = {
      ...createMusicLibraryAggregate("liked"),
      tracks: [track],
      recommendationBlocklist: { blockedTrackIds: [track.id] },
      recommendationExclusions: [],
    };

    const plan = planRecommendationExclusionMaintenance(
      aggregate,
      "2026-08-18T00:00:00.000Z",
    );

    expect(plan.changed).toBe(true);
    expect(plan.legacyTrackIdsToUnblock).toEqual([track.id]);
    expect(plan.orphanTrackIdsToDelete).toEqual([track.id]);
    expect(plan.aggregate.tracks).toEqual([]);
    expect(plan.aggregate.recommendationBlocklist.blockedTrackIds).toEqual([track.id]);
    expect(plan.aggregate.recommendationExclusions).toHaveLength(1);
  });

  it("keeps a playlist Track while migrating its recommendation state", () => {
    const track = testTrack({ id: "kept", bvid: "BV-kept", cid: "200" });
    const aggregate = {
      ...createMusicLibraryAggregate("liked"),
      tracks: [track],
      library: {
        playlists: [{ id: "liked", kind: "liked" as const, name: "我喜欢的音乐" }],
        entries: [{ id: "entry", playlistId: "liked", trackId: track.id }],
      },
      recommendationBlocklist: { blockedTrackIds: [track.id] },
      recommendationExclusions: [],
    };

    const plan = planRecommendationExclusionMaintenance(
      aggregate,
      "2026-08-18T00:00:00.000Z",
    );

    expect(plan.orphanTrackIdsToDelete).toEqual([]);
    expect(plan.aggregate.tracks).toEqual([track]);
  });

  it("persists feature compaction without changing exact exclusion", () => {
    const track = testTrack({ id: "old", bvid: "BV-old", cid: "300" });
    const exclusion = recommendationExclusionFromTrack(
      track,
      "2026-01-01T00:00:00.000Z",
    );
    const aggregate = {
      ...createMusicLibraryAggregate("liked"),
      recommendationExclusions: [exclusion],
      recommendationBlocklist: { blockedTrackIds: [track.id] },
    };
    const plan = planRecommendationExclusionMaintenance(
      aggregate,
      "2026-02-01T00:00:00.000Z",
    );

    expect(plan.exclusionsToPersist).toEqual([{ ...exclusion, features: null }]);
    expect(plan.aggregate.recommendationBlocklist.blockedTrackIds).toEqual([track.id]);
  });
});
