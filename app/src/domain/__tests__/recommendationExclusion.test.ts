import { describe, expect, it } from "vitest";

import { testTrack } from "./fixtures";
import {
  compactRecommendationExclusionFeatures,
  recommendationExclusionFromTrack,
  unblockRecommendationExclusion,
} from "../recommendationExclusion";

describe("recommendation exclusion", () => {
  it("keeps exact source identity while hiding only recommendation features after 30 days", () => {
    const exclusion = recommendationExclusionFromTrack(
      testTrack({ id: "track-a", bvid: "BV-a", cid: "100" }),
      "2026-01-01T00:00:00.000Z",
    );

    expect(compactRecommendationExclusionFeatures(
      exclusion,
      "2026-01-30T23:59:59.999Z",
    )).toBe(exclusion);
    expect(compactRecommendationExclusionFeatures(
      exclusion,
      "2026-01-31T00:00:00.000Z",
    )).toEqual({ ...exclusion, features: null });
  });

  it("unblocks without deleting the hidden source identity", () => {
    const exclusion = recommendationExclusionFromTrack(
      testTrack({ id: "track-a", bvid: "BV-a", cid: "100" }),
      "2026-01-01T00:00:00.000Z",
    );
    expect(unblockRecommendationExclusion(exclusion)).toEqual({
      ...exclusion,
      blocked: false,
    });
  });
});
