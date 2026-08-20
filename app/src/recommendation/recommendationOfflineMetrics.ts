import type { DailyRecommendationCacheV1 } from "../application/ports/dailyRecommendationCache";
import type {
  RecommendationBehaviorEvent,
  RecommendationBehaviorLog,
} from "../domain/recommendationBehavior";

export type RecommendationMetricDiagnosticCode =
  | "empty_denominator"
  | "recommendation_impression_event_missing"
  | "recommendation_click_event_missing"
  | "recommendation_entry_attribution_missing"
  | "effective_play_definition_missing"
  | "quick_skip_definition_missing"
  | "popularity_signal_missing"
  | "uploader_novelty_history_missing"
  | "candidate_ranking_trace_missing";

export interface RecommendationMetricDiagnostic {
  readonly code: RecommendationMetricDiagnosticCode;
  readonly detail: string;
}

export type RecommendationMetric<Value> =
  | {
      readonly availability: "available";
      readonly value: Value;
    }
  | {
      readonly availability: "unavailable";
      readonly diagnostics: readonly RecommendationMetricDiagnostic[];
    };

export interface ExactTrackRepeatWindowMetric {
  /** Every track position in the supplied daily-result snapshots. */
  readonly recommendationPlacements: number;
  readonly uniqueTrackCount: number;
  /** Second and later placements of an exact trackId in the supplied window. */
  readonly repeatedRecommendationPlacements: number;
  /** repeatedRecommendationPlacements / recommendationPlacements. */
  readonly repeatedPlacementRate: RecommendationMetric<number>;
}

export interface RecommendationBehaviorEventCounts {
  readonly totalEvents: number;
  readonly completeEvents: number;
  readonly playDurationEvents: number;
  readonly skipEvents: number;
  readonly replayEvents: number;
  readonly playlistAddEvents: number;
  readonly playlistRemoveEvents: number;
  readonly likeEvents: number;
  readonly blockEvents: number;
  readonly searchClickEvents: number;
}

export interface RecommendationConversionMetrics {
  readonly recommendationExposureCount: RecommendationMetric<number>;
  readonly recommendationClickCount: RecommendationMetric<number>;
  readonly recommendationClickThroughRate: RecommendationMetric<number>;
  readonly completePlayRate: RecommendationMetric<number>;
  readonly effectivePlayRate: RecommendationMetric<number>;
  readonly quickSkipRate: RecommendationMetric<number>;
  readonly likeConversionRate: RecommendationMetric<number>;
  readonly playlistAddConversionRate: RecommendationMetric<number>;
}

export interface RecommendationExplorationMetrics {
  readonly nicheContentShare: RecommendationMetric<number>;
  readonly newUploaderShare: RecommendationMetric<number>;
  readonly candidateRankingTraceability: RecommendationMetric<true>;
}

export interface RecommendationOfflineMetrics {
  readonly exactTrackRepeatRate: {
    readonly last7Days: ExactTrackRepeatWindowMetric;
    readonly last30Days: ExactTrackRepeatWindowMetric;
  };
  /** Raw local events only. These counts do not imply a recommendation origin. */
  readonly behaviorEventCounts: RecommendationBehaviorEventCounts;
  readonly conversion: RecommendationConversionMetrics;
  readonly exploration: RecommendationExplorationMetrics;
}

export interface RecommendationOfflineMetricsInput {
  /** Caller-selected local-date snapshots for the inclusive seven-day window. */
  readonly last7Days: readonly DailyRecommendationCacheV1[];
  /** Caller-selected local-date snapshots for the inclusive thirty-day window. */
  readonly last30Days: readonly DailyRecommendationCacheV1[];
  /** Caller-selected event corpus. This function does not infer a time window. */
  readonly behaviorLog: RecommendationBehaviorLog;
}

export class InvalidRecommendationOfflineMetricsInputError extends Error {
  constructor(
    readonly fieldPath: string,
    readonly reason: string,
  ) {
    super(`Invalid recommendation offline metrics input at ${fieldPath}: ${reason}`);
    this.name = "InvalidRecommendationOfflineMetricsInputError";
  }
}

const missingImpression: RecommendationMetricDiagnostic = {
  code: "recommendation_impression_event_missing",
  detail:
    "Daily result generation is not proof that a recommendation was shown; no impression event exists.",
};

const missingRecommendationClick: RecommendationMetricDiagnostic = {
  code: "recommendation_click_event_missing",
  detail:
    "searchClick records a search-result click and cannot be reclassified as a recommendation click.",
};

const missingRecommendationAttribution: RecommendationMetricDiagnostic = {
  code: "recommendation_entry_attribution_missing",
  detail:
    "Behavior events contain trackId but do not identify daily, radio, search, or local-playlist origin.",
};

export function calculateRecommendationOfflineMetrics(
  input: RecommendationOfflineMetricsInput,
): RecommendationOfflineMetrics {
  validateDailyWindow(input.last7Days, 7, "last7Days");
  validateDailyWindow(input.last30Days, 30, "last30Days");
  validateBehaviorLog(input.behaviorLog);

  return {
    exactTrackRepeatRate: {
      last7Days: calculateExactTrackRepeatWindow(input.last7Days),
      last30Days: calculateExactTrackRepeatWindow(input.last30Days),
    },
    behaviorEventCounts: countBehaviorEvents(input.behaviorLog.events),
    conversion: unavailableConversionMetrics(),
    exploration: unavailableExplorationMetrics(),
  };
}

function calculateExactTrackRepeatWindow(
  caches: readonly DailyRecommendationCacheV1[],
): ExactTrackRepeatWindowMetric {
  const seenTrackIds = new Set<string>();
  let recommendationPlacements = 0;
  let repeatedRecommendationPlacements = 0;

  for (const cache of [...caches].sort((left, right) =>
    left.localDateKey.localeCompare(right.localDateKey)
  )) {
    for (const track of cache.tracks) {
      recommendationPlacements += 1;
      if (seenTrackIds.has(track.source.trackId)) {
        repeatedRecommendationPlacements += 1;
      } else {
        seenTrackIds.add(track.source.trackId);
      }
    }
  }

  return {
    recommendationPlacements,
    uniqueTrackCount: seenTrackIds.size,
    repeatedRecommendationPlacements,
    repeatedPlacementRate: recommendationPlacements === 0
      ? unavailable({
          code: "empty_denominator",
          detail: "A repeat-placement rate is undefined when the window has no placements.",
        })
      : available(repeatedRecommendationPlacements / recommendationPlacements),
  };
}

function countBehaviorEvents(
  events: readonly RecommendationBehaviorEvent[],
): RecommendationBehaviorEventCounts {
  const counts = {
    totalEvents: events.length,
    completeEvents: 0,
    playDurationEvents: 0,
    skipEvents: 0,
    replayEvents: 0,
    playlistAddEvents: 0,
    playlistRemoveEvents: 0,
    likeEvents: 0,
    blockEvents: 0,
    searchClickEvents: 0,
  };

  for (const event of events) {
    switch (event.kind) {
      case "complete":
        counts.completeEvents += 1;
        break;
      case "playDuration":
        counts.playDurationEvents += 1;
        break;
      case "skip":
        counts.skipEvents += 1;
        break;
      case "replay":
        counts.replayEvents += 1;
        break;
      case "playlistAdd":
        counts.playlistAddEvents += 1;
        break;
      case "playlistRemove":
        counts.playlistRemoveEvents += 1;
        break;
      case "like":
        counts.likeEvents += 1;
        break;
      case "block":
        counts.blockEvents += 1;
        break;
      case "searchClick":
        counts.searchClickEvents += 1;
        break;
    }
  }
  return counts;
}

function unavailableConversionMetrics(): RecommendationConversionMetrics {
  return {
    recommendationExposureCount: unavailable(missingImpression),
    recommendationClickCount: unavailable(missingRecommendationClick),
    recommendationClickThroughRate: unavailable(
      missingImpression,
      missingRecommendationClick,
    ),
    completePlayRate: unavailable(
      missingImpression,
      missingRecommendationAttribution,
    ),
    effectivePlayRate: unavailable(
      missingImpression,
      missingRecommendationAttribution,
      {
        code: "effective_play_definition_missing",
        detail: "No confirmed duration or completion threshold defines an effective play.",
      },
    ),
    quickSkipRate: unavailable(
      missingImpression,
      missingRecommendationAttribution,
      {
        code: "quick_skip_definition_missing",
        detail: "skip is a raw next-track action; no confirmed threshold defines a quick skip.",
      },
    ),
    likeConversionRate: unavailable(
      missingImpression,
      missingRecommendationAttribution,
    ),
    playlistAddConversionRate: unavailable(
      missingImpression,
      missingRecommendationAttribution,
    ),
  };
}

function unavailableExplorationMetrics(): RecommendationExplorationMetrics {
  return {
    nicheContentShare: unavailable({
      code: "popularity_signal_missing",
      detail:
        "Track and daily-cache snapshots contain no play-count or uploader-follower signal.",
    }),
    newUploaderShare: unavailable({
      code: "uploader_novelty_history_missing",
      detail:
        "Snapshots identify uploaderMid but contain no confirmed uploader first-seen history.",
    }),
    candidateRankingTraceability: unavailable({
      code: "candidate_ranking_trace_missing",
      detail:
        "The daily cache preserves the final tracks and aggregate candidate count, not per-candidate recall and ranking traces.",
    }),
  };
}

function validateDailyWindow(
  caches: readonly DailyRecommendationCacheV1[],
  maximumLocalDates: number,
  fieldPath: "last7Days" | "last30Days",
): void {
  if (caches.length > maximumLocalDates) {
    invalid(fieldPath, `must contain at most ${maximumLocalDates} local-date snapshots`);
  }
  const localDateKeys = new Set<string>();
  caches.forEach((cache, cacheIndex) => {
    const cachePath = `${fieldPath}[${cacheIndex}]`;
    validateLocalDateKey(cache.localDateKey, `${cachePath}.localDateKey`);
    if (localDateKeys.has(cache.localDateKey)) {
      invalid(`${cachePath}.localDateKey`, "must be unique within the supplied window");
    }
    localDateKeys.add(cache.localDateKey);
    cache.tracks.forEach((track, trackIndex) => {
      validateIdentifier(
        track.source.trackId,
        `${cachePath}.tracks[${trackIndex}].source.trackId`,
      );
    });
  });
}

function validateBehaviorLog(log: RecommendationBehaviorLog): void {
  const eventIds = new Set<string>();
  log.events.forEach((event, index) => {
    const eventPath = `behaviorLog.events[${index}]`;
    validateIdentifier(event.eventId, `${eventPath}.eventId`);
    if (eventIds.has(event.eventId)) {
      invalid(`${eventPath}.eventId`, "must be unique within the supplied behavior log");
    }
    eventIds.add(event.eventId);
    validateIdentifier(event.trackId, `${eventPath}.trackId`);
    validateCanonicalInstant(event.occurredAt, `${eventPath}.occurredAt`);
    if (
      event.kind === "playDuration" &&
      (!Number.isSafeInteger(event.playedDurationMillis) ||
        event.playedDurationMillis < 0)
    ) {
      invalid(
        `${eventPath}.playedDurationMillis`,
        "must be an unsigned JavaScript-safe integer",
      );
    }
  });
}

function validateLocalDateKey(value: string, fieldPath: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    invalid(fieldPath, "must use canonical YYYY-MM-DD form");
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    invalid(fieldPath, "must be a real Gregorian calendar date");
  }
}

function validateCanonicalInstant(value: string, fieldPath: string): void {
  const parsedMillis = Date.parse(value);
  if (Number.isNaN(parsedMillis) || new Date(parsedMillis).toISOString() !== value) {
    invalid(fieldPath, "must use canonical UTC ISO-8601 form");
  }
}

function validateIdentifier(value: string, fieldPath: string): void {
  if (value.trim().length === 0 || new TextEncoder().encode(value).byteLength > 512) {
    invalid(fieldPath, "must be non-empty and at most 512 UTF-8 bytes");
  }
}

function available<Value>(value: Value): RecommendationMetric<Value> {
  return { availability: "available", value };
}

function unavailable<Value>(
  ...diagnostics: readonly RecommendationMetricDiagnostic[]
): RecommendationMetric<Value> {
  return { availability: "unavailable", diagnostics };
}

function invalid(fieldPath: string, reason: string): never {
  throw new InvalidRecommendationOfflineMetricsInputError(fieldPath, reason);
}
