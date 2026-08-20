import { describe, expect, it } from "vitest";

import {
  blockTrackForRecommendations,
  createRecommendationBlocklist,
  excludeBlockedRecommendationCandidates,
  recommendationNegativeFeedback,
} from "../recommendationBlocklist";

describe("RecommendationBlocklist", () => {
  it("excludes a blocked track from recommendations and exposes it as negative feedback", () => {
    const blocklist = blockTrackForRecommendations(
      createRecommendationBlocklist(),
      "blocked-track",
    );

    expect(
      excludeBlockedRecommendationCandidates(blocklist, [
        "candidate-a",
        "blocked-track",
        "candidate-b",
      ]),
    ).toEqual(["candidate-a", "candidate-b"]);
    expect(recommendationNegativeFeedback(blocklist)).toEqual(["blocked-track"]);
  });
});
