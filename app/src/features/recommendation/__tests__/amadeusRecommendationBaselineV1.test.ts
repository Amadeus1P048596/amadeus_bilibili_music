import { describe, expect, it } from "vitest";

import {
  InvalidAmadeusRecommendationBaselineError,
  amadeusRecommendationBaselineV1,
  validateAmadeusRecommendationBaselineV1,
} from "../amadeusRecommendationBaselineV1";

describe("amadeusRecommendationBaselineV1", () => {
  it("centralizes the experimental seed allowlist and excludes ambiguous or negative seeds", () => {
    expect(amadeusRecommendationBaselineV1.status).toBe("experimental");
    expect(
      amadeusRecommendationBaselineV1.seedSelection.allowedBehaviorKinds,
    ).toEqual(["like", "playlistAdd", "complete", "replay"]);
    expect(
      amadeusRecommendationBaselineV1.seedSelection.allowedBehaviorKinds,
    ).not.toEqual(expect.arrayContaining(["skip", "block", "playDuration", "searchClick"]));
    expect(amadeusRecommendationBaselineV1.dailyExactExclusionDays).toBe(7);
    expect(amadeusRecommendationBaselineV1.radioRecentTrackWindow).toBe(50);
    expect(amadeusRecommendationBaselineV1.model.blockFeedbackDecayDays).toBe(30);
  });

  it("rejects unknown fields and a seed allowlist containing skip", () => {
    expect(() =>
      validateAmadeusRecommendationBaselineV1({
        ...amadeusRecommendationBaselineV1,
        seedSelection: {
          ...amadeusRecommendationBaselineV1.seedSelection,
          allowedBehaviorKinds: ["skip"],
        },
      }),
    ).toThrow(InvalidAmadeusRecommendationBaselineError);
    expect(() =>
      validateAmadeusRecommendationBaselineV1({
        ...amadeusRecommendationBaselineV1,
        model: {
          ...amadeusRecommendationBaselineV1.model,
          blockFeedbackDecayDays: 31,
        },
      }),
    ).toThrow(InvalidAmadeusRecommendationBaselineError);
    expect(() =>
      validateAmadeusRecommendationBaselineV1({
        ...amadeusRecommendationBaselineV1,
        unrecognized: true,
      }),
    ).toThrow(InvalidAmadeusRecommendationBaselineError);
  });
});
