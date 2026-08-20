import type { BilibiliMediaSnapshot, TrackAvailability } from "../../domain/track";

export const DAILY_RECOMMENDATION_CACHE_SCHEMA_VERSION = 1 as const;
export const RECOMMENDATION_RETRIEVAL_STRATEGY_VERSION = 4 as const;

export interface CachedRecommendationSourceIdentity {
  readonly trackId: string;
  readonly bvid: string;
  readonly cid: string;
  readonly ugcSeasonId?: number | null;
}

export interface CachedRecommendationTrackSnapshot {
  readonly bilibiliSnapshot: BilibiliMediaSnapshot;
  readonly availability: TrackAvailability;
  readonly unavailableReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CachedDailyRecommendationTrack {
  readonly source: CachedRecommendationSourceIdentity;
  readonly trackSnapshot: CachedRecommendationTrackSnapshot;
}

export interface DailyRecommendationCacheV1 {
  readonly schemaVersion: typeof DAILY_RECOMMENDATION_CACHE_SCHEMA_VERSION;
  readonly localDateKey: string;
  readonly tracks: readonly CachedDailyRecommendationTrack[];
  readonly provenance: {
    readonly modelUpdateCount: number;
    readonly policySchemaVersion: number;
    /** Null only when a schema-v1 cache predates retrieval strategy versioning. */
    readonly retrievalStrategyVersion: number | null;
    /** Number of candidates supplied when this fixed daily result was built. */
    readonly candidateCount: number;
  };
}

export interface DailyRecommendationCacheStore {
  read(): Promise<DailyRecommendationCacheV1 | null>;
  write(cache: DailyRecommendationCacheV1): Promise<void>;
}
