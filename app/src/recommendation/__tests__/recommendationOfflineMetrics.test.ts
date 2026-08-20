import { describe, expect, it } from "vitest";

import {
  DAILY_RECOMMENDATION_CACHE_SCHEMA_VERSION,
  type DailyRecommendationCacheV1,
} from "../../application/ports/dailyRecommendationCache";
import type {
  RecommendationBehaviorEvent,
  RecommendationBehaviorLog,
} from "../../domain/recommendationBehavior";
import {
  calculateRecommendationOfflineMetrics,
  InvalidRecommendationOfflineMetricsInputError,
} from "../recommendationOfflineMetrics";

describe("recommendation offline metrics", () => {
  it("calculates reproducible exact-track repeat placement rates for explicit 7/30-day corpora", () => {
    const first = daily("2026-08-09", ["a", "b", "c"]);
    const second = daily("2026-08-10", ["b", "c", "d"]);
    const third = daily("2026-08-11", ["a", "e"]);

    const metrics = calculateRecommendationOfflineMetrics({
      last7Days: [second, first],
      last30Days: [third, first, second],
      behaviorLog: { events: [] },
    });

    expect(metrics.exactTrackRepeatRate.last7Days).toEqual({
      recommendationPlacements: 6,
      uniqueTrackCount: 4,
      repeatedRecommendationPlacements: 2,
      repeatedPlacementRate: {
        availability: "available",
        value: 2 / 6,
      },
    });
    expect(metrics.exactTrackRepeatRate.last30Days).toEqual({
      recommendationPlacements: 8,
      uniqueTrackCount: 5,
      repeatedRecommendationPlacements: 3,
      repeatedPlacementRate: {
        availability: "available",
        value: 3 / 8,
      },
    });
    expect(
      calculateRecommendationOfflineMetrics({
        last7Days: [first, second],
        last30Days: [second, third, first],
        behaviorLog: { events: [] },
      }).exactTrackRepeatRate,
    ).toEqual(metrics.exactTrackRepeatRate);
  });

  it("keeps a zero-denominator repeat rate explicitly unavailable", () => {
    const metric = calculateRecommendationOfflineMetrics({
      last7Days: [],
      last30Days: [daily("2026-08-11", [])],
      behaviorLog: { events: [] },
    }).exactTrackRepeatRate;

    expect(metric.last7Days.repeatedPlacementRate).toEqual({
      availability: "unavailable",
      diagnostics: [
        expect.objectContaining({ code: "empty_denominator" }),
      ],
    });
    expect(metric.last30Days.repeatedPlacementRate).toEqual({
      availability: "unavailable",
      diagnostics: [
        expect.objectContaining({ code: "empty_denominator" }),
      ],
    });
  });

  it("counts every existing raw behavior kind without claiming recommendation attribution", () => {
    const behaviorLog: RecommendationBehaviorLog = {
      events: [
        event("complete-1", "complete"),
        durationEvent("duration-1", 91_000),
        event("skip-1", "skip"),
        event("replay-1", "replay"),
        event("add-1", "playlistAdd"),
        event("remove-1", "playlistRemove"),
        event("like-1", "like"),
        event("block-1", "block"),
        event("search-1", "searchClick"),
        event("complete-2", "complete"),
      ],
    };

    const metrics = calculateRecommendationOfflineMetrics({
      last7Days: [],
      last30Days: [],
      behaviorLog,
    });

    expect(metrics.behaviorEventCounts).toEqual({
      totalEvents: 10,
      completeEvents: 2,
      playDurationEvents: 1,
      skipEvents: 1,
      replayEvents: 1,
      playlistAddEvents: 1,
      playlistRemoveEvents: 1,
      likeEvents: 1,
      blockEvents: 1,
      searchClickEvents: 1,
    });
    expect(metrics.conversion.recommendationExposureCount).toEqual({
      availability: "unavailable",
      diagnostics: [
        expect.objectContaining({
          code: "recommendation_impression_event_missing",
        }),
      ],
    });
    expect(metrics.conversion.recommendationClickCount).toEqual({
      availability: "unavailable",
      diagnostics: [
        expect.objectContaining({
          code: "recommendation_click_event_missing",
        }),
      ],
    });
    expect(metrics.conversion.quickSkipRate).toEqual({
      availability: "unavailable",
      diagnostics: expect.arrayContaining([
        expect.objectContaining({ code: "quick_skip_definition_missing" }),
        expect.objectContaining({
          code: "recommendation_entry_attribution_missing",
        }),
      ]),
    });
    expect(metrics.conversion.effectivePlayRate).toEqual({
      availability: "unavailable",
      diagnostics: expect.arrayContaining([
        expect.objectContaining({ code: "effective_play_definition_missing" }),
      ]),
    });
  });

  it("reports cold-content and new-uploader evaluation as unavailable without popularity and trace data", () => {
    const exploration = calculateRecommendationOfflineMetrics({
      last7Days: [daily("2026-08-11", ["track-a"])],
      last30Days: [daily("2026-08-11", ["track-a"])],
      behaviorLog: { events: [] },
    }).exploration;

    expect(exploration.nicheContentShare).toEqual({
      availability: "unavailable",
      diagnostics: [expect.objectContaining({ code: "popularity_signal_missing" })],
    });
    expect(exploration.newUploaderShare).toEqual({
      availability: "unavailable",
      diagnostics: [
        expect.objectContaining({ code: "uploader_novelty_history_missing" }),
      ],
    });
    expect(exploration.candidateRankingTraceability).toEqual({
      availability: "unavailable",
      diagnostics: [
        expect.objectContaining({ code: "candidate_ranking_trace_missing" }),
      ],
    });
  });

  it.each([
    {
      name: "non-canonical local date",
      input: () => ({
        last7Days: [{ ...daily("2026-08-11", []), localDateKey: "2026-8-11" }],
        last30Days: [],
        behaviorLog: { events: [] },
      }),
      fieldPath: "last7Days[0].localDateKey",
    },
    {
      name: "impossible local date",
      input: () => ({
        last7Days: [{ ...daily("2026-08-11", []), localDateKey: "2026-02-30" }],
        last30Days: [],
        behaviorLog: { events: [] },
      }),
      fieldPath: "last7Days[0].localDateKey",
    },
    {
      name: "duplicate local date snapshot",
      input: () => ({
        last7Days: [daily("2026-08-11", ["a"]), daily("2026-08-11", ["b"])],
        last30Days: [],
        behaviorLog: { events: [] },
      }),
      fieldPath: "last7Days[1].localDateKey",
    },
    {
      name: "non-canonical event instant",
      input: () => ({
        last7Days: [],
        last30Days: [],
        behaviorLog: {
          events: [{ ...event("complete-1", "complete"), occurredAt: "2026-08-11T08:00:00Z" }],
        },
      }),
      fieldPath: "behaviorLog.events[0].occurredAt",
    },
    {
      name: "duplicate behavior event identity",
      input: () => ({
        last7Days: [],
        last30Days: [],
        behaviorLog: {
          events: [event("same", "complete"), event("same", "skip")],
        },
      }),
      fieldPath: "behaviorLog.events[1].eventId",
    },
    {
      name: "unsafe duration",
      input: () => ({
        last7Days: [],
        last30Days: [],
        behaviorLog: {
          events: [durationEvent("duration-1", Number.MAX_SAFE_INTEGER + 1)],
        },
      }),
      fieldPath: "behaviorLog.events[0].playedDurationMillis",
    },
  ])("rejects $name before producing metrics", ({ input, fieldPath }) => {
    expect(() => calculateRecommendationOfflineMetrics(input())).toThrowError(
      expect.objectContaining({
        name: "InvalidRecommendationOfflineMetricsInputError",
        fieldPath,
      }) as InvalidRecommendationOfflineMetricsInputError,
    );
  });
});

function daily(
  localDateKey: string,
  trackIds: readonly string[],
): DailyRecommendationCacheV1 {
  return {
    schemaVersion: DAILY_RECOMMENDATION_CACHE_SCHEMA_VERSION,
    localDateKey,
    tracks: trackIds.map((trackId, index) => ({
      source: {
        trackId,
        bvid: `BV-${trackId}`,
        cid: String(index + 1),
      },
      trackSnapshot: {
        bilibiliSnapshot: {
          aid: index + 1,
          title: `Title ${trackId}`,
          uploaderName: `Uploader ${index + 1}`,
          uploaderMid: index + 1,
          durationText: "03:00",
          coverUrl: "https://example.invalid/cover.jpg",
          description: "fixed offline evaluation corpus",
          publishedAt: 1_700_000_000,
          pageNumber: 1,
          pageTitle: "P1",
          pageDurationSeconds: 180,
        },
        availability: "available",
        unavailableReason: null,
        createdAt: "2026-08-01T00:00:00.000Z",
        updatedAt: "2026-08-01T00:00:00.000Z",
      },
    })),
    provenance: {
      modelUpdateCount: 0,
      policySchemaVersion: 1,
      retrievalStrategyVersion: 2,
      candidateCount: trackIds.length,
    },
  };
}

function event(
  eventId: string,
  kind: Exclude<RecommendationBehaviorEvent["kind"], "playDuration">,
): RecommendationBehaviorEvent {
  return {
    eventId,
    occurredAt: "2026-08-11T08:00:00.000Z",
    trackId: "track-a",
    kind,
  };
}

function durationEvent(
  eventId: string,
  playedDurationMillis: number,
): RecommendationBehaviorEvent {
  return {
    eventId,
    occurredAt: "2026-08-11T08:00:00.000Z",
    trackId: "track-a",
    kind: "playDuration",
    playedDurationMillis,
  };
}
