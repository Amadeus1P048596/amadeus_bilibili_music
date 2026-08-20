export const DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION = 1 as const;

export interface DailyRecommendationHistorySource {
  readonly bvid: string;
  readonly cid: string;
}

export interface DailyRecommendationHistoryDay {
  readonly localDateKey: string;
  readonly sources: readonly DailyRecommendationHistorySource[];
}

export interface DailyRecommendationHistoryV1 {
  readonly schemaVersion: typeof DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION;
  readonly days: readonly DailyRecommendationHistoryDay[];
}

export interface DailyRecommendationHistoryStore {
  read(): Promise<DailyRecommendationHistoryV1 | null>;
  write(history: DailyRecommendationHistoryV1): Promise<void>;
}
