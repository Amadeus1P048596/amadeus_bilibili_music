import type { Track } from "../domain/track";
import type {
  RecommendationCandidate,
  RecommendationRecallSource,
  RelatedVideoCandidates,
} from "./recommendationRetriever";

export interface VideoPart {
  readonly cid: number;
  readonly page: number;
  readonly part: string;
  readonly durationSeconds: number;
}

export interface VideoPartsResult {
  readonly bvid: string;
  readonly pages: readonly VideoPart[];
  readonly ugcSeasonId?: number | null;
  readonly seasonEpisodes?: readonly VideoPartsEpisode[];
}

export interface VideoPartsEpisode {
  readonly bvid: string;
  readonly aid: number;
  readonly title: string;
  readonly uploaderName: string;
  readonly uploaderMid: number;
  readonly coverUrl: string;
  readonly description: string;
  readonly publishedAt: number;
  readonly durationSeconds: number;
  readonly pages: readonly VideoPart[];
}

export interface VideoPartsGateway {
  getVideoPages(request: { readonly bvid: string }): Promise<VideoPartsResult>;
}

export type VideoPartsContractFailureReason =
  | "response_bvid_mismatch"
  | "malformed_video_pages_result"
  | "invalid_video_parts"
  | "no_valid_video_parts";

export type VideoPartsResolutionFailure =
  | {
      readonly kind: "video_pages_request_failed";
      readonly bvid: string;
      readonly error: unknown;
    }
  | {
      readonly kind: "video_pages_contract_failed";
      readonly bvid: string;
      readonly reason: VideoPartsContractFailureReason;
      readonly invalidPartIndexes: readonly number[];
    };

export interface VideoPartsResolution {
  readonly pages: readonly VideoPart[];
  readonly ugcSeasonId: number | null;
  readonly seasonEpisodes: readonly VideoPartsEpisode[];
  readonly failure: VideoPartsResolutionFailure | null;
}

export interface CandidateResolutionOptions {
  readonly concurrencyLimit: number;
  readonly observedAt: string;
}

export interface ResolvedTrackCandidate {
  readonly retrievalSource: RecommendationRecallSource;
  readonly seedBvid: string;
  readonly track: Track;
}

export type CandidateResolutionFailure =
  | {
      readonly kind: "video_pages_request_failed";
      readonly retrievalSource: RecommendationRecallSource;
      readonly seedBvid: string;
      readonly bvid: string;
      readonly error: unknown;
    }
  | {
      readonly kind: "video_pages_contract_failed";
      readonly retrievalSource: RecommendationRecallSource;
      readonly seedBvid: string;
      readonly bvid: string;
      readonly reason: VideoPartsContractFailureReason;
      readonly invalidPartIndexes: readonly number[];
    };

export interface CandidateResolutionResult {
  readonly successes: readonly ResolvedTrackCandidate[];
  readonly failures: readonly CandidateResolutionFailure[];
}

export class InvalidCandidateResolutionOptionsError extends Error {
  constructor(field: "concurrencyLimit" | "observedAt") {
    super(`Invalid candidate resolution option: ${field}`);
    this.name = "InvalidCandidateResolutionOptionsError";
  }
}

interface PerVideoResolution {
  readonly successes: readonly ResolvedTrackCandidate[];
  readonly failures: readonly CandidateResolutionFailure[];
}

export class CandidateResolver {
  constructor(private readonly gateway: VideoPartsGateway) {}

  async resolve(
    candidates: RelatedVideoCandidates,
    options: CandidateResolutionOptions,
  ): Promise<CandidateResolutionResult> {
    return this.resolveCandidates(candidates.items, options);
  }

  async resolveCandidates(
    candidates: readonly RecommendationCandidate[],
    options: CandidateResolutionOptions,
  ): Promise<CandidateResolutionResult> {
    assertOptions(options);
    const perVideo = await mapWithConcurrency(
      candidates,
      options.concurrencyLimit,
      (candidate) => this.resolveVideo(candidate, options.observedAt),
    );
    const successes: ResolvedTrackCandidate[] = [];
    const failures: CandidateResolutionFailure[] = [];
    const resolvedSources = new Set<string>();

    for (const resolution of perVideo) {
      failures.push(...resolution.failures);
      for (const success of resolution.successes) {
        const sourceKey = bilibiliSourceKey(
          success.track.bvid,
          success.track.cid,
        );
        if (resolvedSources.has(sourceKey)) continue;
        resolvedSources.add(sourceKey);
        successes.push(success);
      }
    }
    return { successes, failures };
  }

  private async resolveVideo(
    candidate: RecommendationCandidate,
    observedAt: string,
  ): Promise<PerVideoResolution> {
    const resolution = await resolveVideoParts(this.gateway, candidate.bvid);
    const successes: ResolvedTrackCandidate[] = [];
    const videos = [{
      bvid: candidate.bvid, aid: candidate.aid, title: candidate.title,
      uploaderName: candidate.uploaderName, uploaderMid: candidate.uploaderMid,
      coverUrl: candidate.coverUrl, description: candidate.description,
      publishedAt: candidate.publishedAt, durationSeconds: candidate.durationSeconds, pages: resolution.pages,
    }, ...resolution.seasonEpisodes.filter(({ bvid }) => bvid !== candidate.bvid)];
    for (const video of videos) for (const page of video.pages) {
      const cid = String(page.cid);
      successes.push({
        retrievalSource: candidate.retrievalSource,
        seedBvid: candidate.seedBvid,
        track: {
          id: deterministicTrackId(video.bvid, cid),
          bvid: video.bvid,
          cid,
          ugcSeasonId: resolution.ugcSeasonId,
          bilibiliSnapshot: {
            aid: video.aid,
            title: video.title,
            uploaderName: video.uploaderName,
            uploaderMid: video.uploaderMid,
            durationText: formatDuration(video.durationSeconds),
            coverUrl: video.coverUrl,
            description: video.description,
            publishedAt: video.publishedAt,
            pageNumber: page.page,
            pageTitle: page.part,
            pageDurationSeconds: page.durationSeconds,
          },
          availability: candidate.availability,
          unavailableReason: null,
          createdAt: observedAt,
          updatedAt: observedAt,
        },
      });
    }
    const failures = resolution.failure
      ? [candidateFailure(candidate, resolution.failure)]
      : [];
    return { successes, failures };
  }
}

/** Shared strict adapter for Bilibili's video-pages contract. */
export async function resolveVideoParts(
  gateway: VideoPartsGateway,
  bvid: string,
): Promise<VideoPartsResolution> {
  let rawResult: unknown;
  try {
    rawResult = await gateway.getVideoPages({ bvid });
  } catch (error) {
    return {
      pages: [],
      ugcSeasonId: null,
      seasonEpisodes: [],
      failure: { kind: "video_pages_request_failed", bvid, error },
    };
  }

  if (!isVideoPartsResult(rawResult)) {
    return {
      pages: [],
      ugcSeasonId: null,
      seasonEpisodes: [],
      failure: contractResolutionFailure(
        bvid,
        "malformed_video_pages_result",
        [],
      ),
    };
  }
  if (rawResult.bvid !== bvid) {
    return {
      pages: [],
      ugcSeasonId: null,
      seasonEpisodes: [],
      failure: contractResolutionFailure(
        bvid,
        "response_bvid_mismatch",
        [],
      ),
    };
  }

  const invalidPartIndexes: number[] = [];
  const pages: VideoPart[] = [];
  for (const [index, page] of rawResult.pages.entries()) {
    if (isValidVideoPart(page)) pages.push(page);
    else invalidPartIndexes.push(index);
  }
  if (invalidPartIndexes.length > 0) {
    return {
      pages,
      ugcSeasonId: rawResult.ugcSeasonId ?? null,
      seasonEpisodes: rawResult.seasonEpisodes ?? [],
      failure: contractResolutionFailure(
        bvid,
        "invalid_video_parts",
        invalidPartIndexes,
      ),
    };
  }
  if (pages.length === 0) {
    return {
      pages,
      ugcSeasonId: rawResult.ugcSeasonId ?? null,
      seasonEpisodes: rawResult.seasonEpisodes ?? [],
      failure: contractResolutionFailure(bvid, "no_valid_video_parts", []),
    };
  }
  return { pages, ugcSeasonId: rawResult.ugcSeasonId ?? null, seasonEpisodes: rawResult.seasonEpisodes ?? [], failure: null };
}

export function deterministicTrackId(bvid: string, cid: string): string {
  return `bilibili:${bvid.length}:${bvid}:${cid}`;
}

function bilibiliSourceKey(bvid: string, cid: string): string {
  return `${bvid}\u0000${cid}`;
}

function isValidVideoPart(value: unknown): value is VideoPart {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.cid === "number" &&
    Number.isSafeInteger(record.cid) &&
    record.cid > 0 &&
    typeof record.page === "number" &&
    Number.isSafeInteger(record.page) &&
    record.page > 0 &&
    typeof record.part === "string" &&
    typeof record.durationSeconds === "number" &&
    Number.isSafeInteger(record.durationSeconds) &&
    record.durationSeconds >= 0
  );
}

function isVideoPartsResult(value: unknown): value is VideoPartsResult {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.bvid === "string" && Array.isArray(record.pages);
}

function candidateFailure(
  candidate: RecommendationCandidate,
  failure: VideoPartsResolutionFailure,
): CandidateResolutionFailure {
  return failure.kind === "video_pages_request_failed"
    ? {
        ...failure,
        retrievalSource: candidate.retrievalSource,
        seedBvid: candidate.seedBvid,
      }
    : {
        ...failure,
        retrievalSource: candidate.retrievalSource,
        seedBvid: candidate.seedBvid,
      };
}

function contractResolutionFailure(
  bvid: string,
  reason: VideoPartsContractFailureReason,
  invalidPartIndexes: readonly number[],
): VideoPartsResolutionFailure {
  return {
    kind: "video_pages_contract_failed",
    bvid,
    reason,
    invalidPartIndexes,
  };
}

function assertOptions(options: CandidateResolutionOptions): void {
  if (
    !Number.isSafeInteger(options.concurrencyLimit) ||
    options.concurrencyLimit <= 0
  ) {
    throw new InvalidCandidateResolutionOptionsError("concurrencyLimit");
  }
  if (typeof options.observedAt !== "string") {
    throw new InvalidCandidateResolutionOptionsError("observedAt");
  }
  const observedAtMillis = Date.parse(options.observedAt);
  if (
    Number.isNaN(observedAtMillis) ||
    new Date(observedAtMillis).toISOString() !== options.observedAt
  ) {
    throw new InvalidCandidateResolutionOptionsError("observedAt");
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

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}
