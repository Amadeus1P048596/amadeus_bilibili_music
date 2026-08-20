import type { MusicLibraryAggregate } from "../../application/musicLibraryAggregate";
import type {
  RecommendationCandidatePoolDiagnostic,
  RecommendationCandidatePoolFailure,
  RecommendationCandidatePoolResult,
} from "../../application/recommendationCandidatePool";
import type {
  RecommendationSeedDiagnostic,
  RecommendationSeedSelectionResult,
  SeedSelectionPolicy,
} from "../../application/recommendationSeedSelector";
import type {
  DailyRecommendationResult,
  RadioRecommendationResult,
  RecommendationSession,
} from "../../application/recommendationController";
import type { RecommendationBehaviorLog } from "../../domain/recommendationBehavior";
import type {
  DailyRecommendationHistoryStore,
  DailyRecommendationHistoryV1,
} from "../../application/ports/dailyRecommendationHistory";
import type {
  RadioCandidateReservoirStore,
  RadioCandidateReservoirV1,
} from "../../application/ports/radioCandidateReservoir";
import {
  createRadioCandidateReservoir,
  radioEligibleCandidates,
  radioReservoirNeedsRefill,
  recordRadioReservoirSelection,
  recordReservoirDailySelection,
} from "../../application/radioCandidateReservoir";
import {
  createEmptyDailyRecommendationHistory,
  recommendationSourcesExcludedByRecentDays,
  recordDailyRecommendationHistory,
} from "../../application/recommendationHistory";
import { DAILY_RECOMMENDATION_SIZE } from "../../recommendation/recommendationEngine";
import type { AmadeusRecommendationBaselineV1 } from "./amadeusRecommendationBaselineV1";
import { validateAmadeusRecommendationBaselineV1 } from "./amadeusRecommendationBaselineV1";

export interface RecommendationBehaviorReader {
  readBehaviorEvents(): Promise<RecommendationBehaviorLog>;
}

export interface RecommendationSeedSelectionPort {
  select(
    aggregate: MusicLibraryAggregate,
    behaviorLog: RecommendationBehaviorLog,
    policy: SeedSelectionPolicy,
  ): RecommendationSeedSelectionResult;
}

export interface RecommendationCandidatePoolPort {
  build(
    seedTracks: MusicLibraryAggregate["tracks"],
    options: {
      readonly retrievalConcurrency: number;
      readonly resolveConcurrency: number;
      readonly maxResolvedVideos: number;
      readonly observedAt: string;
      readonly searchPage?: number;
    },
  ): Promise<RecommendationCandidatePoolResult>;
}

export interface RecommendationControllerPort {
  createSession(input: {
    readonly behaviorLog: RecommendationBehaviorLog;
    readonly trainingTracks: MusicLibraryAggregate["tracks"];
    readonly trainingExclusions?: NonNullable<MusicLibraryAggregate["recommendationExclusions"]>;
    readonly observedAt: string;
  }): RecommendationSession;
  cachedDaily(
    localDateKey: string,
    blocklist: MusicLibraryAggregate["recommendationBlocklist"],
  ): Promise<DailyRecommendationResult | null>;
  staleDaily(
    requestedLocalDateKey: string,
    blocklist: MusicLibraryAggregate["recommendationBlocklist"],
  ): Promise<DailyRecommendationResult | null>;
  daily(
    session: RecommendationSession,
    input: {
      readonly localDateKey: string;
      readonly candidates: readonly { readonly track: MusicLibraryAggregate["tracks"][number] }[];
      readonly blocklist: MusicLibraryAggregate["recommendationBlocklist"];
    },
  ): Promise<DailyRecommendationResult>;
  nextRadio(
    session: RecommendationSession,
    input: {
      readonly candidates: readonly { readonly track: MusicLibraryAggregate["tracks"][number] }[];
      readonly blocklist: MusicLibraryAggregate["recommendationBlocklist"];
    },
  ): RadioRecommendationResult;
}

export type RecommendationProductDiagnostic =
  | {
      readonly stage: "cache";
      readonly kind: "blocked_tracks_removed";
      readonly removedTrackCount: number;
    }
  | {
      readonly stage: "history";
      readonly kind: "recent_tracks_excluded";
      readonly excludedTrackCount: number;
    }
  | {
      readonly stage: "seed";
      readonly kind: RecommendationSeedDiagnostic["kind"];
      readonly referenceSource: RecommendationSeedDiagnostic["referenceSource"];
    }
  | {
      readonly stage: "pool";
      readonly kind: RecommendationCandidatePoolFailure["kind"];
      readonly seedBvid?: string;
      readonly bvid?: string;
    }
  | {
      readonly stage: "pool_budget";
      readonly kind: RecommendationCandidatePoolDiagnostic["kind"];
      readonly droppedVideoCount: number;
    }
  | {
      readonly stage: "refresh";
      readonly kind: "stale_daily_fallback";
      readonly failureKind:
        | "candidate_pool_failed"
        | "insufficient_candidates";
      readonly requestedLocalDateKey: string;
      readonly cachedLocalDateKey: string;
    };

export interface RecommendationProductDiagnostics {
  readonly seedCount: number;
  readonly candidateCount: number;
  readonly items: readonly RecommendationProductDiagnostic[];
}

export type RecommendationProductLoadResult =
  | {
      readonly kind: "success" | "partial";
      readonly daily: DailyRecommendationResult;
      readonly diagnostics: RecommendationProductDiagnostics;
    }
  | {
      readonly kind: "cold_start";
      readonly diagnostics: RecommendationProductDiagnostics;
    }
  | {
      readonly kind: "error";
      readonly error:
        | { readonly kind: "cache_read_failed" }
        | { readonly kind: "history_read_failed" }
        | { readonly kind: "history_write_failed" }
        | { readonly kind: "behavior_read_failed" }
        | { readonly kind: "model_training_failed" }
        | { readonly kind: "seed_selection_failed" }
        | { readonly kind: "candidate_pool_failed" }
        | { readonly kind: "daily_generation_failed" }
        | { readonly kind: "unexpected" }
        | {
            readonly kind: "cached_daily_invalidated_by_blocklist";
            readonly required: typeof DAILY_RECOMMENDATION_SIZE;
            readonly actual: number;
          }
        | {
            readonly kind: "insufficient_candidates";
            readonly required: typeof DAILY_RECOMMENDATION_SIZE;
            readonly actual: number;
          };
      readonly diagnostics: RecommendationProductDiagnostics;
    };

export class RecommendationRadioUnavailableError extends Error {
  constructor() {
    super("Radio requires a successfully loaded recommendation candidate pool");
    this.name = "RecommendationRadioUnavailableError";
  }
}

interface ActiveRadioPool {
  readonly session: RecommendationSession;
  readonly candidates: readonly {
    readonly track: MusicLibraryAggregate["tracks"][number];
  }[];
  readonly recentSourceKeys: readonly string[];
  readonly recentSongIdentities: readonly string[];
  readonly reservoir: RadioCandidateReservoirV1;
}

export class RecommendationProductService {
  private activeRadioPool: ActiveRadioPool | null = null;

  constructor(
    private readonly dependencies: {
      readonly baseline: AmadeusRecommendationBaselineV1;
      readonly behaviorReader: RecommendationBehaviorReader;
      readonly seedSelector: RecommendationSeedSelectionPort;
      readonly candidatePool: RecommendationCandidatePoolPort;
      readonly controller: RecommendationControllerPort;
      readonly historyStore: DailyRecommendationHistoryStore;
      readonly reservoirStore: RadioCandidateReservoirStore;
    },
  ) {
    validateAmadeusRecommendationBaselineV1(dependencies.baseline);
  }

  async loadDaily(input: {
    readonly aggregate: MusicLibraryAggregate;
    readonly localDateKey: string;
    readonly observedAt: string;
  }): Promise<RecommendationProductLoadResult> {
    let cached: DailyRecommendationResult | null;
    try {
      cached = await this.dependencies.controller.cachedDaily(
        input.localDateKey,
        input.aggregate.recommendationBlocklist,
      );
    } catch {
      return errorResult("cache_read_failed");
    }
    let behaviorLog: RecommendationBehaviorLog;
    try {
      behaviorLog = await this.dependencies.behaviorReader.readBehaviorEvents();
    } catch {
      return errorResult("behavior_read_failed");
    }
    let session: RecommendationSession;
    try {
      session = this.dependencies.controller.createSession({
        behaviorLog,
        trainingTracks: input.aggregate.tracks,
        trainingExclusions: input.aggregate.recommendationExclusions ?? [],
        observedAt: input.observedAt,
      });
    } catch {
      return errorResult("model_training_failed");
    }

    let persistedReservoir: RadioCandidateReservoirV1 | null = null;
    try {
      persistedReservoir = await this.dependencies.reservoirStore.read();
    } catch {
      persistedReservoir = null;
    }
    const currentReservoir = persistedReservoir?.generationDateKey === input.localDateKey
      ? persistedReservoir
      : null;
    if (currentReservoir) this.activateReservoir(session, currentReservoir);

    if (!cached && currentReservoir && currentReservoir.candidates.length >= DAILY_RECOMMENDATION_SIZE) {
      return this.generateDailyFromReservoir(
        input,
        session,
        currentReservoir,
        { seedCount: 0, candidateCount: currentReservoir.candidates.length, items: [] },
      );
    }

    if (cached && currentReservoir && !radioReservoirNeedsRefill(currentReservoir)) {
      const withDaily = recordReservoirDailySelection(currentReservoir, input.localDateKey, cached.tracks);
      try { await this.dependencies.reservoirStore.write(withDaily); } catch { /* retry later */ }
      this.activateReservoir(session, withDaily);
      try {
        await this.recordDailyHistory(cached);
      } catch {
        return errorResult("history_write_failed");
      }
      return {
        kind: "success",
        daily: cached,
        diagnostics: {
          seedCount: 0,
          candidateCount: cached.tracks.length,
          items: [],
        },
      };
    }

    let seedSelection: RecommendationSeedSelectionResult;
    try {
      seedSelection = this.dependencies.seedSelector.select(
        input.aggregate,
        behaviorLog,
        this.dependencies.baseline.seedSelection,
      );
    } catch {
      return errorResult("seed_selection_failed");
    }
    const seedDiagnostics = sanitizeSeedDiagnostics(seedSelection.diagnostics);
    if (seedSelection.seeds.length === 0) {
      return {
        kind: "cold_start",
        diagnostics: {
          seedCount: 0,
          candidateCount: 0,
          items: seedDiagnostics,
        },
      };
    }
    const selectedSeeds = rotatingSeedBatch(
      seedSelection.seeds,
      searchPageForObservedAt(input.observedAt),
      this.dependencies.baseline.candidatePool.seedBatchSize,
    );

    let pool: RecommendationCandidatePoolResult;
    try {
      const tracksById = new Map(
        input.aggregate.tracks.map((track) => [track.id, track] as const),
      );
      pool = await this.dependencies.candidatePool.build(
        selectedSeeds.map((seed) => {
          const track = tracksById.get(seed.reasons[0].trackId);
          if (!track) {
            throw new Error("Selected recommendation seed track is missing");
          }
          return track;
        }),
        {
          retrievalConcurrency:
            this.dependencies.baseline.candidatePool.retrievalConcurrency,
          resolveConcurrency:
            this.dependencies.baseline.candidatePool.resolveConcurrency,
          maxResolvedVideos:
            this.dependencies.baseline.candidatePool.maxVideos,
          observedAt: input.observedAt,
          searchPage: searchPageForObservedAt(input.observedAt),
        },
      );
    } catch {
      const stale = await this.staleDailyAfterCandidatePoolFailure(
        input,
        "candidate_pool_failed",
        selectedSeeds.length,
        seedDiagnostics,
      );
      return stale ?? errorResult(
        "candidate_pool_failed",
        selectedSeeds.length,
        seedDiagnostics,
      );
    }

    const poolDiagnostics = [
      ...sanitizePoolFailures(pool.failures),
      ...sanitizePoolBudgetDiagnostics(pool.diagnostics),
    ];
    const canonicalTracksBySource = new Map(
      input.aggregate.tracks.map((track) => [sourceKey(track), track] as const),
    );
    let reservoir = createRadioCandidateReservoir({
      generationDateKey: input.localDateKey,
      observedAt: input.observedAt,
      candidates: pool.successes.map(({ track }) =>
        canonicalTracksBySource.get(sourceKey(track)) ?? track),
      previous: persistedReservoir,
    });
    try {
      await this.dependencies.reservoirStore.write(reservoir);
    } catch {
      // The in-memory reservoir remains usable; the next maintenance pass retries persistence.
    }
    this.activateReservoir(session, reservoir);

    if (cached) {
      reservoir = recordReservoirDailySelection(reservoir, input.localDateKey, cached.tracks);
      try { await this.dependencies.reservoirStore.write(reservoir); } catch { /* retry later */ }
      this.activateReservoir(session, reservoir);
      try {
        await this.recordDailyHistory(cached);
      } catch {
        return errorResult("history_write_failed");
      }
      return {
        kind: "success",
        daily: cached,
        diagnostics: {
          seedCount: selectedSeeds.length,
          candidateCount: reservoir.candidates.length,
          items: poolDiagnostics,
        },
      };
    }
    if (
      pool.successes.length < DAILY_RECOMMENDATION_SIZE &&
      pool.failures.length > 0
    ) {
      const stale = await this.staleDailyAfterCandidatePoolFailure(
        input,
        "insufficient_candidates",
        selectedSeeds.length,
        [...seedDiagnostics, ...poolDiagnostics],
      );
      if (stale) return stale;
    }
    let history;
    try {
      history =
        (await this.dependencies.historyStore.read()) ??
        createEmptyDailyRecommendationHistory();
    } catch {
      return errorResult("history_read_failed", selectedSeeds.length, [
        ...seedDiagnostics,
        ...poolDiagnostics,
      ]);
    }
    const dailyPoolSuccesses = candidatesForDailyWithFallback(
      reservoir.candidates,
      history,
      input.localDateKey,
      this.dependencies.baseline.dailyExactExclusionDays,
    );
    const recentSources = recommendationSourcesExcludedByRecentDays(
      history,
      input.localDateKey,
      this.dependencies.baseline.dailyExactExclusionDays,
    );
    const excludedTrackCount = reservoir.candidates.filter((track) =>
      recentSources.has(sourceKey(track))).length;
    const historyDiagnostics: readonly RecommendationProductDiagnostic[] =
      excludedTrackCount === 0
        ? []
        : [{
            stage: "history",
            kind: "recent_tracks_excluded",
            excludedTrackCount,
          }];
    const diagnostics: RecommendationProductDiagnostics = {
      seedCount: selectedSeeds.length,
      candidateCount: dailyPoolSuccesses.length,
      items: [...seedDiagnostics, ...poolDiagnostics, ...historyDiagnostics],
    };
    const dailyCandidates = dailyPoolSuccesses.map((track) => ({ track }));
    let daily: DailyRecommendationResult;
    try {
      daily = await this.dependencies.controller.daily(session, {
        localDateKey: input.localDateKey,
        candidates: dailyCandidates,
        blocklist: input.aggregate.recommendationBlocklist,
      });
    } catch {
      return {
        kind: "error",
        error: { kind: "daily_generation_failed" },
        diagnostics,
      };
    }
    try {
      await this.dependencies.historyStore.write(
        recordDailyRecommendationHistory(
          history,
          daily,
          this.dependencies.baseline.dailyExactExclusionDays,
        ),
      );
    } catch {
      return {
        kind: "error",
        error: { kind: "history_write_failed" },
        diagnostics,
      };
    }
    reservoir = recordReservoirDailySelection(reservoir, input.localDateKey, daily.tracks);
    try { await this.dependencies.reservoirStore.write(reservoir); } catch { /* retry later */ }
    this.activateReservoir(session, reservoir);
    return {
      kind: diagnostics.items.length === 0 && daily.tracks.length === DAILY_RECOMMENDATION_SIZE
        ? "success"
        : "partial",
      daily,
      diagnostics,
    };
  }

  nextRadio(
    blocklist: MusicLibraryAggregate["recommendationBlocklist"],
  ): RadioRecommendationResult {
    if (!this.activeRadioPool) throw new RecommendationRadioUnavailableError();
    const eligibleCandidates = radioEligibleCandidates(
      this.activeRadioPool.reservoir,
    ).map((track) => ({ track }));
    const result = this.dependencies.controller.nextRadio(
      this.activeRadioPool.session,
      {
        candidates: eligibleCandidates,
        blocklist,
      },
    );
    if (result.track) {
      const reservoir = recordRadioReservoirSelection(
        this.activeRadioPool.reservoir,
        result.track,
      );
      this.activeRadioPool = {
        ...this.activeRadioPool,
        reservoir,
        recentSourceKeys: reservoir.recentSourceKeys,
        recentSongIdentities: reservoir.recentSongIdentities,
      };
      void this.dependencies.reservoirStore.write(reservoir).catch(() => undefined);
    }
    return result;
  }

  radioNeedsRefill(): boolean {
    return !this.activeRadioPool || radioReservoirNeedsRefill(this.activeRadioPool.reservoir);
  }

  async maintainReservoir(input: {
    readonly aggregate: MusicLibraryAggregate;
    readonly localDateKey: string;
    readonly observedAt: string;
  }): Promise<void> {
    const behaviorLog = await this.dependencies.behaviorReader.readBehaviorEvents();
    const session = this.dependencies.controller.createSession({
      behaviorLog,
      trainingTracks: input.aggregate.tracks,
      trainingExclusions: input.aggregate.recommendationExclusions ?? [],
      observedAt: input.observedAt,
    });
    const seedSelection = this.dependencies.seedSelector.select(
      input.aggregate,
      behaviorLog,
      this.dependencies.baseline.seedSelection,
    );
    if (seedSelection.seeds.length === 0) return;
    const selectedSeeds = rotatingSeedBatch(
      seedSelection.seeds,
      searchPageForObservedAt(input.observedAt),
      this.dependencies.baseline.candidatePool.seedBatchSize,
    );
    const tracksById = new Map(input.aggregate.tracks.map((track) => [track.id, track] as const));
    const pool = await this.dependencies.candidatePool.build(
      selectedSeeds.map((seed) => {
        const track = tracksById.get(seed.reasons[0].trackId);
        if (!track) throw new Error("Selected recommendation seed track is missing");
        return track;
      }),
      {
        retrievalConcurrency: this.dependencies.baseline.candidatePool.retrievalConcurrency,
        resolveConcurrency: this.dependencies.baseline.candidatePool.resolveConcurrency,
        maxResolvedVideos: this.dependencies.baseline.candidatePool.maxVideos,
        observedAt: input.observedAt,
        searchPage: searchPageForObservedAt(input.observedAt),
      },
    );
    const previous = await this.dependencies.reservoirStore.read().catch(() => null);
    if (previous?.generationDateKey !== input.localDateKey && pool.successes.length < DAILY_RECOMMENDATION_SIZE) {
      return;
    }
    const canonicalBySource = new Map(
      input.aggregate.tracks.map((track) => [sourceKey(track), track] as const),
    );
    const reservoir = createRadioCandidateReservoir({
      generationDateKey: input.localDateKey,
      observedAt: input.observedAt,
      candidates: pool.successes.map(({ track }) => canonicalBySource.get(sourceKey(track)) ?? track),
      previous,
    });
    await this.dependencies.reservoirStore.write(reservoir);
    this.activateReservoir(session, reservoir);
  }

  private async generateDailyFromReservoir(
    input: { readonly aggregate: MusicLibraryAggregate; readonly localDateKey: string },
    session: RecommendationSession,
    reservoir: RadioCandidateReservoirV1,
    diagnostics: RecommendationProductDiagnostics,
  ): Promise<RecommendationProductLoadResult> {
    let history: DailyRecommendationHistoryV1;
    try {
      history = (await this.dependencies.historyStore.read()) ?? createEmptyDailyRecommendationHistory();
    } catch {
      return errorResult("history_read_failed", diagnostics.seedCount, diagnostics.items);
    }
    const tracks = candidatesForDailyWithFallback(
      reservoir.candidates,
      history,
      input.localDateKey,
      this.dependencies.baseline.dailyExactExclusionDays,
    );
    let daily: DailyRecommendationResult;
    try {
      daily = await this.dependencies.controller.daily(session, {
        localDateKey: input.localDateKey,
        candidates: tracks.map((track) => ({ track })),
        blocklist: input.aggregate.recommendationBlocklist,
      });
    } catch {
      return errorResult("daily_generation_failed", diagnostics.seedCount, diagnostics.items);
    }
    try {
      await this.dependencies.historyStore.write(
        recordDailyRecommendationHistory(history, daily, this.dependencies.baseline.dailyExactExclusionDays),
      );
    } catch {
      return errorResult("history_write_failed", diagnostics.seedCount, diagnostics.items);
    }
    const withDaily = recordReservoirDailySelection(reservoir, input.localDateKey, daily.tracks);
    try { await this.dependencies.reservoirStore.write(withDaily); } catch { /* retry later */ }
    this.activateReservoir(session, withDaily);
    return {
      kind: daily.tracks.length === DAILY_RECOMMENDATION_SIZE ? "success" : "partial",
      daily,
      diagnostics: { ...diagnostics, candidateCount: tracks.length },
    };
  }

  private activateReservoir(
    session: RecommendationSession,
    reservoir: RadioCandidateReservoirV1,
  ): void {
    this.activeRadioPool = {
      session,
      candidates: reservoir.candidates.map((track) => ({ track })),
      recentSourceKeys: reservoir.recentSourceKeys,
      recentSongIdentities: reservoir.recentSongIdentities,
      reservoir,
    };
  }

  private async recordDailyHistory(daily: DailyRecommendationResult): Promise<void> {
    const history =
      (await this.dependencies.historyStore.read()) ??
      createEmptyDailyRecommendationHistory();
    await this.dependencies.historyStore.write(
      recordDailyRecommendationHistory(
        history,
        daily,
        this.dependencies.baseline.dailyExactExclusionDays,
      ),
    );
  }

  private async staleDailyAfterCandidatePoolFailure(
    input: {
      readonly aggregate: MusicLibraryAggregate;
      readonly localDateKey: string;
    },
    failureKind: "candidate_pool_failed" | "insufficient_candidates",
    seedCount: number,
    items: readonly RecommendationProductDiagnostic[],
  ): Promise<RecommendationProductLoadResult | null> {
    let stale: DailyRecommendationResult | null;
    try {
      stale = await this.dependencies.controller.staleDaily(
        input.localDateKey,
        input.aggregate.recommendationBlocklist,
      );
    } catch {
      return errorResult("cache_read_failed", seedCount, items);
    }
    if (!stale) return null;

    return {
      kind: "partial",
      daily: stale,
      diagnostics: {
        seedCount,
        candidateCount: stale.tracks.length,
        items: [
          ...items,
          {
            stage: "refresh",
            kind: "stale_daily_fallback",
            failureKind,
            requestedLocalDateKey: input.localDateKey,
            cachedLocalDateKey: stale.provenance.localDateKey,
          },
        ],
      },
    };
  }
}

function sanitizeSeedDiagnostics(
  diagnostics: readonly RecommendationSeedDiagnostic[],
): readonly RecommendationProductDiagnostic[] {
  return diagnostics.map((diagnostic) => ({
    stage: "seed",
    kind: diagnostic.kind,
    referenceSource: diagnostic.referenceSource,
  }));
}

function candidatesForDailyWithFallback(
  candidates: readonly MusicLibraryAggregate["tracks"][number][],
  history: DailyRecommendationHistoryV1,
  localDateKey: string,
  exclusionDays: number,
): readonly MusicLibraryAggregate["tracks"][number][] {
  const excluded = recommendationSourcesExcludedByRecentDays(
    history,
    localDateKey,
    exclusionDays,
  );
  const fresh = candidates.filter((track) => !excluded.has(sourceKey(track)));
  if (fresh.length >= DAILY_RECOMMENDATION_SIZE) {
    return fresh.slice(0, DAILY_RECOMMENDATION_SIZE);
  }
  const lastSeenBySource = new Map<string, string>();
  for (const day of history.days) {
    for (const source of day.sources) {
      lastSeenBySource.set(`${source.bvid}\0${source.cid}`, day.localDateKey);
    }
  }
  const fallback = candidates
    .filter((track) => excluded.has(sourceKey(track)))
    .sort((left, right) =>
      (lastSeenBySource.get(sourceKey(left)) ?? "").localeCompare(
        lastSeenBySource.get(sourceKey(right)) ?? "",
      ),
    );
  return [...fresh, ...fallback].slice(0, DAILY_RECOMMENDATION_SIZE);
}

function sourceKey(track: { readonly bvid: string; readonly cid: string }): string {
  return `${track.bvid}\0${track.cid}`;
}

function searchPageForObservedAt(observedAt: string): number {
  const date = new Date(observedAt);
  if (Number.isNaN(date.getTime())) return 1;
  return date.getUTCHours() % 5 + 1;
}

function rotatingSeedBatch(
  seeds: RecommendationSeedSelectionResult["seeds"],
  searchPage: number,
  batchSize: number,
): RecommendationSeedSelectionResult["seeds"] {
  if (seeds.length <= batchSize) return seeds;
  const offset = ((searchPage - 1) * batchSize) % seeds.length;
  return Array.from({ length: batchSize }, (_, index) =>
    seeds[(offset + index) % seeds.length]);
}

function sanitizePoolFailures(
  failures: readonly RecommendationCandidatePoolFailure[],
): readonly RecommendationProductDiagnostic[] {
  return failures.map((failure) =>
    failure.stage === "retrieval"
      ? {
          stage: "pool" as const,
          kind: failure.kind,
          seedBvid: failure.seedBvid,
        }
      : {
          stage: "pool" as const,
          kind: failure.kind,
          bvid: failure.bvid,
        },
  );
}

function sanitizePoolBudgetDiagnostics(
  diagnostics: readonly RecommendationCandidatePoolDiagnostic[],
): readonly RecommendationProductDiagnostic[] {
  return diagnostics.map((diagnostic) => ({
    stage: "pool_budget",
    kind: diagnostic.kind,
    droppedVideoCount: diagnostic.droppedVideoCount,
  }));
}

function errorResult(
  kind:
    | "cache_read_failed"
    | "history_read_failed"
    | "history_write_failed"
    | "behavior_read_failed"
    | "model_training_failed"
    | "seed_selection_failed"
    | "candidate_pool_failed"
    | "daily_generation_failed",
  seedCount = 0,
  items: readonly RecommendationProductDiagnostic[] = [],
): RecommendationProductLoadResult {
  return {
    kind: "error",
    error: { kind },
    diagnostics: { seedCount, candidateCount: 0, items },
  };
}
