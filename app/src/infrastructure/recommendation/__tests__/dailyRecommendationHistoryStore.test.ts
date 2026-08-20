import { describe, expect, it } from "vitest";

import { DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION } from "../../../application/ports/dailyRecommendationHistory";
import {
  DailyRecommendationHistoryCorruptError,
  deserializeDailyRecommendationHistoryV1,
  serializeDailyRecommendationHistoryV1,
} from "../dailyRecommendationHistoryStore";

describe("daily recommendation history store", () => {
  it("round-trips source identity without track snapshots or behavior", () => {
    const history = {
      schemaVersion: DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION,
      days: [{
        localDateKey: "2026-08-11",
        sources: [{ bvid: "BV1", cid: "2" }],
      }],
    } as const;

    const serialized = serializeDailyRecommendationHistoryV1(history);

    expect(deserializeDailyRecommendationHistoryV1(serialized)).toEqual(history);
    expect(serialized).not.toContain("cookie");
    expect(serialized).not.toContain("behavior");
  });

  it("rejects extra fields and histories beyond seven dates", () => {
    expect(() => deserializeDailyRecommendationHistoryV1(JSON.stringify({
      schemaVersion: 1,
      days: [],
      cookie: "secret",
    }))).toThrow(DailyRecommendationHistoryCorruptError);
    expect(() => deserializeDailyRecommendationHistoryV1(JSON.stringify({
      schemaVersion: 1,
      days: Array.from({ length: 8 }, (_, index) => ({
        localDateKey: `2026-08-${String(index + 1).padStart(2, "0")}`,
        sources: [],
      })),
    }))).toThrow(DailyRecommendationHistoryCorruptError);
  });
});
