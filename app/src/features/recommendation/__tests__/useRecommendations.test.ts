import { describe, expect, it } from "vitest";

import {
  initialRecommendationsState,
  millisecondsUntilNextLocalHour,
  recommendationMaintenanceDateKey,
  reduceRecommendationsState,
} from "../useRecommendations";

const diagnostics = { seedCount: 0, candidateCount: 0, items: [] } as const;

describe("useRecommendations state", () => {
  it("exposes loading, cold_start, partial and error as distinct states", () => {
    expect(
      reduceRecommendationsState(initialRecommendationsState, {
        type: "load_started",
      }),
    ).toEqual({ phase: "loading" });
    expect(
      reduceRecommendationsState(initialRecommendationsState, {
        type: "load_finished",
        result: { kind: "cold_start", diagnostics },
      }).phase,
    ).toBe("cold_start");
    expect(
      reduceRecommendationsState(initialRecommendationsState, {
        type: "load_finished",
        result: {
          kind: "error",
          error: {
            kind: "insufficient_candidates",
            required: 30,
            actual: 12,
          },
          diagnostics,
        },
      }).phase,
    ).toBe("error");

    const daily = {
      tracks: [],
      provenance: {
        modelUpdateCount: 0,
        policySchemaVersion: 1,
        retrievalStrategyVersion: 2,
        localDateKey: "2026-08-11",
        candidateCount: 30,
        cacheState: "generated" as const,
      },
    };
    expect(
      reduceRecommendationsState(initialRecommendationsState, {
        type: "load_finished",
        result: { kind: "success", daily, diagnostics },
      }).phase,
    ).toBe("success");
    expect(
      reduceRecommendationsState(initialRecommendationsState, {
        type: "load_finished",
        result: { kind: "partial", daily, diagnostics },
      }).phase,
    ).toBe("partial");
  });

  it("targets tomorrow from 23:00 and aligns maintenance to the next hour", () => {
    expect(recommendationMaintenanceDateKey(new Date("2026-08-18T22:30:00+08:00")))
      .toBe("2026-08-18");
    expect(recommendationMaintenanceDateKey(new Date("2026-08-18T23:00:00+08:00")))
      .toBe("2026-08-19");
    expect(millisecondsUntilNextLocalHour(new Date("2026-08-18T22:45:30+08:00")))
      .toBe(14.5 * 60 * 1_000);
  });
});
