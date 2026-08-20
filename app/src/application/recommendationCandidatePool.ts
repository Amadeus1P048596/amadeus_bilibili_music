import {
  CandidateResolver,
  type CandidateResolutionFailure,
  type ResolvedTrackCandidate,
} from "./candidateResolver";
import type {
  RecommendationCandidate,
  RecommendationRecallSource,
  RecommendationRetriever,
  RelatedVideoCandidates,
  SearchVideoCandidates,
} from "./recommendationRetriever";
import type { Track } from "../domain/track";
import { recommendationSongIdentityForTitle } from "./recommendationSearchQuery";
import type { RecommendationSearchQuerySource } from "./recommendationSearchQuery";

export interface RecommendationCandidateProvenance {
  readonly retrievalSource: RecommendationRecallSource;
  readonly seedBvid: string;
}

export interface PooledTrackCandidate {
  readonly track: ResolvedTrackCandidate["track"];
  readonly provenance: readonly RecommendationCandidateProvenance[];
}

export type RecommendationCandidatePoolFailure =
  | {
      readonly stage: "retrieval";
      readonly kind: "related_retrieval_failed";
      readonly seedBvid: string;
      readonly error: unknown;
    }
  | {
      readonly stage: "retrieval";
      readonly kind: "related_retrieval_contract_failed";
      readonly seedBvid: string;
      readonly reason:
        | "seed_mismatch"
        | "retrieval_source_mismatch"
        | "candidate_provenance_mismatch";
    }
  | {
      readonly stage: "retrieval";
      readonly kind: "search_retrieval_failed";
      readonly seedBvid: string;
      readonly error: unknown;
    }
  | {
      readonly stage: "retrieval";
      readonly kind: "search_query_retrieval_failed";
      readonly seedBvid: string;
      readonly querySource: RecommendationSearchQuerySource;
      readonly error: unknown;
    }
  | {
      readonly stage: "retrieval";
      readonly kind: "search_retrieval_contract_failed";
      readonly seedBvid: string;
      readonly reason:
        | "seed_mismatch"
        | "retrieval_source_mismatch"
        | "candidate_provenance_mismatch";
    }
  | {
      readonly stage: "resolve";
      readonly kind: "candidate_resolution_failed";
      readonly bvid: string;
      readonly provenance: readonly RecommendationCandidateProvenance[];
      readonly failure: CandidateResolutionFailure;
    };

export interface RecommendationCandidatePoolResult {
  readonly successes: readonly PooledTrackCandidate[];
  readonly failures: readonly RecommendationCandidatePoolFailure[];
  readonly diagnostics: readonly RecommendationCandidatePoolDiagnostic[];
  readonly provenance: RecommendationCandidatePoolBuildProvenance;
}

export type RecommendationCandidatePoolDiagnostic =
  | {
      readonly kind: "seed_video_cap_applied";
      readonly seedBvid: string;
      readonly maxVideosPerSeed: number;
      readonly droppedVideoCount: number;
    }
  | {
      readonly kind: "global_video_cap_applied";
      readonly maxResolvedVideos: number;
      readonly droppedVideoCount: number;
    };

export interface RecommendationCandidatePoolBuildProvenance {
  /** Sum of per-seed unique videos before any cap; overlaps count per seed. */
  readonly retrievedPerSeedUniqueVideoCount: number;
  readonly droppedByPerSeedCapCount: number;
  readonly uniqueVideoCountBeforeGlobalCap: number;
  readonly droppedByGlobalCapCount: number;
  readonly videosSubmittedForResolutionCount: number;
}

interface RecommendationCandidatePoolCommonOptions {
  readonly retrievalConcurrency: number;
  readonly resolveConcurrency: number;
  readonly observedAt: string;
  readonly searchPage?: number;
}

export type RecommendationCandidatePoolOptions =
  RecommendationCandidatePoolCommonOptions &
    (
      | {
          readonly maxVideosPerSeed: number;
          readonly maxResolvedVideos?: number;
        }
      | {
          readonly maxVideosPerSeed?: number;
          readonly maxResolvedVideos: number;
        }
    );

export class InvalidRecommendationCandidatePoolOptionsError extends Error {
  constructor(
    readonly field:
      | "retrievalConcurrency"
      | "resolveConcurrency"
      | "safetyCaps"
      | "maxVideosPerSeed"
      | "maxResolvedVideos",
  ) {
    super(`Invalid recommendation candidate-pool option: ${field}`);
    this.name = "InvalidRecommendationCandidatePoolOptionsError";
  }
}

type RetrievalResult =
  | {
      readonly kind: "success";
      readonly batch: RelatedVideoCandidates | SearchVideoCandidates;
    }
  | {
      readonly kind: "failure";
      readonly failure: RecommendationCandidatePoolFailure;
    };

export class RecommendationCandidatePoolService {
  constructor(
    private readonly retriever: RecommendationRetriever,
    private readonly resolver: CandidateResolver,
  ) {}

  async build(
    seedTracks: readonly Track[],
    options: RecommendationCandidatePoolOptions,
  ): Promise<RecommendationCandidatePoolResult> {
    assertConcurrency("retrievalConcurrency", options.retrievalConcurrency);
    assertConcurrency("resolveConcurrency", options.resolveConcurrency);
    assertSafetyCaps(options);

    const retrievals = await mapWithConcurrency(
      seedTracks,
      options.retrievalConcurrency,
      (seedTrack) => this.retrieveSeed(seedTrack, options.searchPage ?? 1),
    );
    const failures: RecommendationCandidatePoolFailure[] = [];
    const diagnostics: RecommendationCandidatePoolDiagnostic[] = [];
    const candidates: RecommendationCandidate[] = [];
    const retrievedCandidates: RecommendationCandidate[] = [];
    let retrievedPerSeedUniqueVideoCount = 0;
    let droppedByPerSeedCapCount = 0;
    for (const [seedIndex, seedRetrievals] of retrievals.entries()) {
      const seedCandidates: RecommendationCandidate[] = [];
      for (const retrieval of seedRetrievals) {
        if (retrieval.kind === "failure") {
          failures.push(retrieval.failure);
        } else {
          seedCandidates.push(...retrieval.batch.items);
        }
      }
      retrievedCandidates.push(...seedCandidates);
      if (seedCandidates.length > 0) {
        const uniqueSeedVideos = diversifyCandidatesBySongAndUploader(
          firstCandidatePerBvid(seedCandidates),
        );
        retrievedPerSeedUniqueVideoCount += uniqueSeedVideos.length;
        const cappedSeedVideos =
          options.maxVideosPerSeed === undefined
            ? uniqueSeedVideos
            : uniqueSeedVideos.slice(0, options.maxVideosPerSeed);
        const droppedVideoCount =
          uniqueSeedVideos.length - cappedSeedVideos.length;
        droppedByPerSeedCapCount += droppedVideoCount;
        if (
          droppedVideoCount > 0 &&
          options.maxVideosPerSeed !== undefined
        ) {
          diagnostics.push({
            kind: "seed_video_cap_applied",
            seedBvid: seedTracks[seedIndex].bvid,
            maxVideosPerSeed: options.maxVideosPerSeed,
            droppedVideoCount,
          });
        }
        candidates.push(...cappedSeedVideos);
      }
    }

    // Resolving a known season seed materializes its sibling videos through the
    // same video-context adapter. The exact seed Track is filtered after resolve.
    const seasonSeedCandidates: RecommendationCandidate[] = seedTracks
      .filter(({ ugcSeasonId }) => ugcSeasonId != null)
      .map((track) => ({
        retrievalSource: "bilibili_related_video",
        seedBvid: track.bvid,
        bvid: track.bvid,
        aid: track.bilibiliSnapshot.aid,
        title: track.bilibiliSnapshot.title,
        uploaderMid: track.bilibiliSnapshot.uploaderMid,
        uploaderName: track.bilibiliSnapshot.uploaderName,
        durationSeconds: track.bilibiliSnapshot.pageDurationSeconds,
        coverUrl: track.bilibiliSnapshot.coverUrl,
        description: track.bilibiliSnapshot.description,
        publishedAt: track.bilibiliSnapshot.publishedAt,
        availability: track.availability,
      }));
    candidates.push(...seasonSeedCandidates);
    retrievedCandidates.push(...seasonSeedCandidates);

    const provenanceByBvid = collectProvenance(retrievedCandidates);
    const uniqueVideoCandidates = diversifyCandidatesBySongAndUploader(
      firstCandidatePerBvid(candidates),
    );
    const videosSubmittedForResolution =
      options.maxResolvedVideos === undefined
        ? uniqueVideoCandidates
        : uniqueVideoCandidates.slice(0, options.maxResolvedVideos);
    const droppedByGlobalCapCount =
      uniqueVideoCandidates.length - videosSubmittedForResolution.length;
    if (
      droppedByGlobalCapCount > 0 &&
      options.maxResolvedVideos !== undefined
    ) {
      diagnostics.push({
        kind: "global_video_cap_applied",
        maxResolvedVideos: options.maxResolvedVideos,
        droppedVideoCount: droppedByGlobalCapCount,
      });
    }
    const resolution = await this.resolver.resolveCandidates(
      videosSubmittedForResolution,
      {
        concurrencyLimit: options.resolveConcurrency,
        observedAt: options.observedAt,
      },
    );
    const seedSources = new Set(seedTracks.map(({ bvid, cid }) => `${bvid}\0${cid}`));
    const successes = resolution.successes.filter(({ track }) => !seedSources.has(`${track.bvid}\0${track.cid}`)).map(({ track }) => ({
      track,
      provenance: provenanceByBvid.get(track.bvid) ?? [],
    }));
    for (const failure of resolution.failures) {
      failures.push({
        stage: "resolve",
        kind: "candidate_resolution_failed",
        bvid: failure.bvid,
        provenance: provenanceByBvid.get(failure.bvid) ?? [],
        failure,
      });
    }
    return {
      successes,
      failures,
      diagnostics,
      provenance: {
        retrievedPerSeedUniqueVideoCount,
        droppedByPerSeedCapCount,
        uniqueVideoCountBeforeGlobalCap: uniqueVideoCandidates.length,
        droppedByGlobalCapCount,
        videosSubmittedForResolutionCount:
          videosSubmittedForResolution.length,
      },
    };
  }

  private async retrieveSeed(seedTrack: Track, searchPage: number): Promise<readonly RetrievalResult[]> {
    const [related, search] = await Promise.all([
      this.retrieveRelatedSeed(seedTrack.bvid),
      this.retrieveSearchSeed(seedTrack, searchPage),
    ]);
    return [related, ...search];
  }

  private async retrieveRelatedSeed(seedBvid: string): Promise<RetrievalResult> {
    let batch: RelatedVideoCandidates;
    try {
      batch = await this.retriever.retrieveRelatedVideos(seedBvid);
    } catch (error) {
      return {
        kind: "failure",
        failure: {
          stage: "retrieval",
          kind: "related_retrieval_failed",
          seedBvid,
          error,
        },
      };
    }
    return validateRetrievalBatch(batch, seedBvid, "bilibili_related_video", "related");
  }

  private async retrieveSearchSeed(
    seedTrack: Track,
    searchPage: number,
  ): Promise<readonly RetrievalResult[]> {
    let batch: SearchVideoCandidates;
    try {
      batch = await this.retriever.retrieveSearchVideos(seedTrack, searchPage);
    } catch (error) {
      return [{
        kind: "failure",
        failure: {
          stage: "retrieval",
          kind: "search_retrieval_failed",
          seedBvid: seedTrack.bvid,
          error,
        },
      }];
    }
    const validation = validateRetrievalBatch(
      batch,
      seedTrack.bvid,
      "bilibili_video_search",
      "search",
    );
    if (validation.kind === "failure") return [validation];
    return [
      validation,
      ...batch.failures.map(
        (failure): RetrievalResult => ({
          kind: "failure",
          failure: {
            stage: "retrieval",
            kind: "search_query_retrieval_failed",
            seedBvid: seedTrack.bvid,
            querySource: failure.querySource,
            error: failure.error,
          },
        }),
      ),
    ];
  }
}

function validateRetrievalBatch(
  batch: RelatedVideoCandidates | SearchVideoCandidates,
  seedBvid: string,
  expectedSource: RecommendationRecallSource,
  channel: "related" | "search",
): RetrievalResult {
  if (batch.seedBvid !== seedBvid) {
    return retrievalContractFailure(channel, seedBvid, "seed_mismatch");
  }
  if (batch.retrievalSource !== expectedSource) {
    return retrievalContractFailure(
      channel,
      seedBvid,
      "retrieval_source_mismatch",
    );
  }
  if (
    batch.items.some(
      (candidate) =>
        candidate.seedBvid !== seedBvid ||
        candidate.retrievalSource !== batch.retrievalSource,
    )
  ) {
    return retrievalContractFailure(
      channel,
      seedBvid,
      "candidate_provenance_mismatch",
    );
  }
  return { kind: "success", batch };
}

function retrievalContractFailure(
  channel: "related" | "search",
  seedBvid: string,
  reason:
    | "seed_mismatch"
    | "retrieval_source_mismatch"
    | "candidate_provenance_mismatch",
): RetrievalResult {
  return channel === "related"
    ? {
        kind: "failure",
        failure: {
          stage: "retrieval",
          kind: "related_retrieval_contract_failed",
          seedBvid,
          reason,
        },
      }
    : {
        kind: "failure",
        failure: {
          stage: "retrieval",
          kind: "search_retrieval_contract_failed",
          seedBvid,
          reason,
        },
      };
}

function firstCandidatePerBvid(
  candidates: readonly RecommendationCandidate[],
): readonly RecommendationCandidate[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    if (seen.has(candidate.bvid)) return false;
    seen.add(candidate.bvid);
    return true;
  });
}

function diversifyCandidatesBySongAndUploader(
  candidates: readonly RecommendationCandidate[],
): readonly RecommendationCandidate[] {
  const remaining = candidates.map((candidate, inputIndex) => ({
    candidate,
    inputIndex,
    songIdentity: recommendationSongIdentityForTitle(candidate.title),
  }));
  const diversified: RecommendationCandidate[] = [];
  const songCounts = new Map<string, number>();
  const uploaderCounts = new Map<number, number>();
  while (remaining.length > 0) {
    let bestIndex = 0;
    for (let index = 1; index < remaining.length; index += 1) {
      const candidate = remaining[index];
      const best = remaining[bestIndex];
      const songOrder =
        (songCounts.get(candidate.songIdentity) ?? 0) -
        (songCounts.get(best.songIdentity) ?? 0);
      const uploaderOrder =
        (uploaderCounts.get(candidate.candidate.uploaderMid) ?? 0) -
        (uploaderCounts.get(best.candidate.uploaderMid) ?? 0);
      if (
        songOrder < 0 ||
        (songOrder === 0 && uploaderOrder < 0) ||
        (songOrder === 0 &&
          uploaderOrder === 0 &&
          candidate.inputIndex < best.inputIndex)
      ) {
        bestIndex = index;
      }
    }
    const [selected] = remaining.splice(bestIndex, 1);
    diversified.push(selected.candidate);
    songCounts.set(
      selected.songIdentity,
      (songCounts.get(selected.songIdentity) ?? 0) + 1,
    );
    uploaderCounts.set(
      selected.candidate.uploaderMid,
      (uploaderCounts.get(selected.candidate.uploaderMid) ?? 0) + 1,
    );
  }
  return diversified;
}

function collectProvenance(
  candidates: readonly RecommendationCandidate[],
): ReadonlyMap<string, readonly RecommendationCandidateProvenance[]> {
  const mutable = new Map<string, RecommendationCandidateProvenance[]>();
  const seenByBvid = new Map<string, Set<string>>();
  for (const candidate of candidates) {
    const provenanceKey = `${candidate.retrievalSource}\u0000${candidate.seedBvid}`;
    const seen = seenByBvid.get(candidate.bvid) ?? new Set<string>();
    if (seen.has(provenanceKey)) continue;
    seen.add(provenanceKey);
    seenByBvid.set(candidate.bvid, seen);
    const provenance = mutable.get(candidate.bvid) ?? [];
    provenance.push({
      retrievalSource: candidate.retrievalSource,
      seedBvid: candidate.seedBvid,
    });
    mutable.set(candidate.bvid, provenance);
  }
  return mutable;
}

function assertConcurrency(
  field: "retrievalConcurrency" | "resolveConcurrency",
  value: number,
): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new InvalidRecommendationCandidatePoolOptionsError(field);
  }
}

function assertSafetyCaps(options: RecommendationCandidatePoolOptions): void {
  if (
    options.maxVideosPerSeed === undefined &&
    options.maxResolvedVideos === undefined
  ) {
    throw new InvalidRecommendationCandidatePoolOptionsError("safetyCaps");
  }
  if (
    options.maxVideosPerSeed !== undefined &&
    (!Number.isSafeInteger(options.maxVideosPerSeed) ||
      options.maxVideosPerSeed < 0)
  ) {
    throw new InvalidRecommendationCandidatePoolOptionsError(
      "maxVideosPerSeed",
    );
  }
  if (
    options.maxResolvedVideos !== undefined &&
    (!Number.isSafeInteger(options.maxResolvedVideos) ||
      options.maxResolvedVideos < 0)
  ) {
    throw new InvalidRecommendationCandidatePoolOptionsError(
      "maxResolvedVideos",
    );
  }
}

async function mapWithConcurrency<TInput, TResult>(
  items: readonly TInput[],
  concurrencyLimit: number,
  worker: (item: TInput) => Promise<TResult>,
): Promise<readonly TResult[]> {
  const results = new Array<TResult>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(concurrencyLimit, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await worker(items[index]);
      }
    }),
  );
  return results;
}
