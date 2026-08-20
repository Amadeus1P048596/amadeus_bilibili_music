import { describe, expect, it } from "vitest";

import { testTrack } from "../../domain/__tests__/fixtures";
import {
  createEmptyDailyRecommendationHistory,
  recommendationSourcesExcludedByRecentDays,
  recordDailyRecommendationHistory,
} from "../recommendationHistory";

describe("daily recommendation history", () => {
  it("keeps seven generated local dates and excludes the previous seven days", () => {
    let history = createEmptyDailyRecommendationHistory();
    for (let day = 1; day <= 8; day += 1) {
      const localDateKey = `2026-08-${String(day).padStart(2, "0")}`;
      history = recordDailyRecommendationHistory(
        history,
        daily(localDateKey, `track-${day}`),
        7,
      );
    }

    expect(history.days.map(({ localDateKey }) => localDateKey)).toEqual([
      "2026-08-02",
      "2026-08-03",
      "2026-08-04",
      "2026-08-05",
      "2026-08-06",
      "2026-08-07",
      "2026-08-08",
    ]);
    const excluded = recommendationSourcesExcludedByRecentDays(
      history,
      "2026-08-09",
      7,
    );
    expect(excluded.has("BV-track-2\0cid-track-2")).toBe(true);
    expect(excluded.has("BV-track-8\0cid-track-8")).toBe(true);
    expect(excluded.has("BV-track-1\0cid-track-1")).toBe(false);
  });
});

function daily(localDateKey: string, id: string) {
  return {
    tracks: [testTrack({ id, bvid: `BV-${id}`, cid: `cid-${id}` })],
    provenance: {
      modelUpdateCount: 0,
      policySchemaVersion: 1,
      retrievalStrategyVersion: 2,
      localDateKey,
      candidateCount: 1,
      cacheState: "generated" as const,
    },
  };
}
