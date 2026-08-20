import type {
  DailyRecommendationCacheStore,
  DailyRecommendationCacheV1,
} from "./ports/dailyRecommendationCache";
import { DAILY_RECOMMENDATION_CACHE_SCHEMA_VERSION } from "./ports/dailyRecommendationCache";
import type { RecommendationBehaviorLog } from "../domain/recommendationBehavior";
import type { RecommendationBlocklist } from "../domain/recommendationBlocklist";
import type { Track } from "../domain/track";
import type { RecommendationExclusion } from "../domain/recommendationExclusion";
import {
  selectDailyRecommendations,
  selectNextRadioRecommendation,
  type RandomSource,
  type RecommendationCandidate,
} from "../recommendation/recommendationEngine";
import {
  createRecommendationModelV1,
  trainRecommendationModelV1,
  type RecommendationModelV1,
} from "../recommendation/recommendationModel";
import type { RecommendationPolicyV1 } from "../recommendation/recommendationPolicy";

export interface RecommendationSession {
  readonly model: RecommendationModelV1;
}

export interface DailyRecommendationProvenance {
  readonly modelUpdateCount: number;
  readonly policySchemaVersion: number;
  readonly retrievalStrategyVersion: number | null;
  readonly localDateKey: string;
  /** Number of candidates supplied when the fixed daily result was built. */
  readonly candidateCount: number;
  readonly cacheState: "generated" | "hit" | "stale";
}

export interface DailyRecommendationResult {
  readonly tracks: readonly Track[];
  readonly provenance: DailyRecommendationProvenance;
}

export interface RadioRecommendationResult {
  readonly track: Track | null;
  readonly provenance: {
    readonly modelUpdateCount: number;
    readonly policySchemaVersion: number;
    /** Number of candidates supplied for this individual selection. */
    readonly candidateCount: number;
  };
}

export class RecommendationController {
  constructor(
    private readonly dependencies: {
      readonly policy: RecommendationPolicyV1;
      readonly radioTemperature: number;
      readonly randomSource: RandomSource;
      readonly dailyCacheStore: DailyRecommendationCacheStore;
      readonly retrievalStrategyVersion: number;
    },
  ) {}

  /** Rebuilds the derived model from the complete raw behavior truth. */
  createSession(input: {
    readonly behaviorLog: RecommendationBehaviorLog;
    readonly trainingTracks: readonly Track[];
    readonly observedAt: string;
    readonly trainingExclusions?: readonly RecommendationExclusion[];
  }): RecommendationSession {
    return {
      model: trainRecommendationModelV1(
        createRecommendationModelV1(),
        this.dependencies.policy,
        input.behaviorLog,
        input.trainingTracks,
        input.observedAt,
        input.trainingExclusions ?? [],
      ),
    };
  }

  async daily(
    session: RecommendationSession,
    input: {
      readonly localDateKey: string;
      readonly candidates: readonly RecommendationCandidate[];
      readonly blocklist: RecommendationBlocklist;
    },
  ): Promise<DailyRecommendationResult> {
    const cached = await this.cachedDaily(input.localDateKey, input.blocklist);
    if (cached) return cached;

    const generated = selectDailyRecommendations({
      candidates: input.candidates,
      blocklist: input.blocklist,
      model: session.model,
      policy: this.dependencies.policy,
      localDateKey: input.localDateKey,
    });
    const cache = cacheDailyRecommendations(
      generated.tracks,
      input.localDateKey,
      session.model.updateCount,
      this.dependencies.policy.schemaVersion,
      this.dependencies.retrievalStrategyVersion,
      input.candidates.length,
    );
    await this.dependencies.dailyCacheStore.write(cache);
    return dailyResultFromCache(cache, "generated");
  }

  async cachedDaily(
    localDateKey: string,
    _blocklist: RecommendationBlocklist,
  ): Promise<DailyRecommendationResult | null> {
    const cached = await this.dependencies.dailyCacheStore.read();
    if (
      cached?.localDateKey !== localDateKey ||
      cached.provenance.retrievalStrategyVersion !==
        this.dependencies.retrievalStrategyVersion
    ) return null;
    return dailyResultFromCache(cached, "hit");
  }

  /**
   * Reads the most recent successful daily only as a cross-date fallback.
   * Callers must attempt the requested day's refresh before using this method.
   */
  async staleDaily(
    requestedLocalDateKey: string,
    _blocklist: RecommendationBlocklist,
  ): Promise<DailyRecommendationResult | null> {
    const cached = await this.dependencies.dailyCacheStore.read();
    if (
      !cached ||
      cached.localDateKey === requestedLocalDateKey ||
      cached.provenance.retrievalStrategyVersion !==
        this.dependencies.retrievalStrategyVersion
    ) return null;
    return dailyResultFromCache(cached, "stale");
  }

  nextRadio(
    session: RecommendationSession,
    input: {
      readonly candidates: readonly RecommendationCandidate[];
      readonly blocklist: RecommendationBlocklist;
    },
  ): RadioRecommendationResult {
    return {
      track: selectNextRadioRecommendation({
        candidates: input.candidates,
        blocklist: input.blocklist,
        model: session.model,
        temperature: this.dependencies.radioTemperature,
        randomSource: this.dependencies.randomSource,
      }),
      provenance: {
        modelUpdateCount: session.model.updateCount,
        policySchemaVersion: this.dependencies.policy.schemaVersion,
        candidateCount: input.candidates.length,
      },
    };
  }
}

function cacheDailyRecommendations(
  tracks: readonly Track[],
  localDateKey: string,
  modelUpdateCount: number,
  policySchemaVersion: number,
  retrievalStrategyVersion: number,
  candidateCount: number,
): DailyRecommendationCacheV1 {
  return {
    schemaVersion: DAILY_RECOMMENDATION_CACHE_SCHEMA_VERSION,
    localDateKey,
    tracks: tracks.map((track) => ({
      source: {
        trackId: track.id,
        bvid: track.bvid,
        cid: track.cid,
        ugcSeasonId: track.ugcSeasonId ?? null,
      },
      trackSnapshot: {
        bilibiliSnapshot: { ...track.bilibiliSnapshot },
        availability: track.availability,
        unavailableReason: track.unavailableReason,
        createdAt: track.createdAt,
        updatedAt: track.updatedAt,
      },
    })),
    provenance: {
      modelUpdateCount,
      policySchemaVersion,
      retrievalStrategyVersion,
      candidateCount,
    },
  };
}

function dailyResultFromCache(
  cache: DailyRecommendationCacheV1,
  cacheState: DailyRecommendationProvenance["cacheState"],
): DailyRecommendationResult {
  return {
    tracks: cache.tracks.map(({ source, trackSnapshot }) => ({
      id: source.trackId,
      bvid: source.bvid,
      cid: source.cid,
      ugcSeasonId: source.ugcSeasonId ?? null,
      ...trackSnapshot,
    })),
    provenance: {
      ...cache.provenance,
      localDateKey: cache.localDateKey,
      cacheState,
    },
  };
}
