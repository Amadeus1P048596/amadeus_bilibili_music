import type { DailyRecommendationResult } from "./recommendationController";
import {
  DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION,
  type DailyRecommendationHistoryDay,
  type DailyRecommendationHistorySource,
  type DailyRecommendationHistoryV1,
} from "./ports/dailyRecommendationHistory";

export class InvalidRecommendationHistoryWindowError extends Error {
  constructor(readonly value: number) {
    super("Recommendation history window must be a positive safe integer");
    this.name = "InvalidRecommendationHistoryWindowError";
  }
}

export function createEmptyDailyRecommendationHistory(): DailyRecommendationHistoryV1 {
  return {
    schemaVersion: DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION,
    days: [],
  };
}

export function recommendationSourcesExcludedByRecentDays(
  history: DailyRecommendationHistoryV1,
  localDateKey: string,
  previousDayCount: number,
): ReadonlySet<string> {
  assertWindow(previousDayCount);
  const currentDay = parseLocalDateKey(localDateKey);
  return new Set(
    history.days.flatMap((day) => {
      const distance = calendarDayDistance(parseLocalDateKey(day.localDateKey), currentDay);
      if (distance < 1 || distance > previousDayCount) return [];
      return day.sources.map(recommendationHistorySourceKey);
    }),
  );
}

export function recordDailyRecommendationHistory(
  history: DailyRecommendationHistoryV1,
  daily: DailyRecommendationResult,
  retainedDayCount: number,
): DailyRecommendationHistoryV1 {
  assertWindow(retainedDayCount);
  const currentDay = parseLocalDateKey(daily.provenance.localDateKey);
  const current: DailyRecommendationHistoryDay = {
    localDateKey: daily.provenance.localDateKey,
    sources: uniqueSources(
      daily.tracks.map(({ bvid, cid }) => ({ bvid, cid })),
    ),
  };
  const days = [...history.days.filter(({ localDateKey }) => localDateKey !== current.localDateKey), current]
    .filter((day) => {
      const distance = calendarDayDistance(parseLocalDateKey(day.localDateKey), currentDay);
      return distance >= 0 && distance < retainedDayCount;
    })
    .sort((left, right) => left.localDateKey.localeCompare(right.localDateKey));
  return {
    schemaVersion: DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION,
    days,
  };
}

export function recommendationHistorySourceKey(
  source: DailyRecommendationHistorySource,
): string {
  return `${source.bvid}\0${source.cid}`;
}

function uniqueSources(
  sources: readonly DailyRecommendationHistorySource[],
): readonly DailyRecommendationHistorySource[] {
  const unique = new Map<string, DailyRecommendationHistorySource>();
  for (const source of sources) {
    unique.set(recommendationHistorySourceKey(source), source);
  }
  return [...unique.values()];
}

function assertWindow(value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new InvalidRecommendationHistoryWindowError(value);
  }
}

function parseLocalDateKey(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Invalid recommendation history local date key");
  }
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== value) {
    throw new Error("Invalid recommendation history local date key");
  }
  return parsed;
}

function calendarDayDistance(older: number, newer: number): number {
  return (newer - older) / 86_400_000;
}
