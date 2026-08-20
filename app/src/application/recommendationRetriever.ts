import type { Track } from "../domain/track";
import {
  recommendationSearchMetadataForTrack,
  type RecommendationSearchQuerySource,
} from "./recommendationSearchQuery";

export type RecommendationRecallSource =
  | "bilibili_related_video"
  | "bilibili_video_search";

export interface RecommendationCandidate {
  readonly retrievalSource: RecommendationRecallSource;
  readonly seedBvid: string;
  readonly bvid: string;
  readonly aid: number;
  readonly title: string;
  readonly uploaderMid: number;
  readonly uploaderName: string;
  readonly durationSeconds: number;
  readonly coverUrl: string;
  readonly description: string;
  readonly publishedAt: number;
  readonly availability: "available" | "unavailable" | "unknown";
}

export interface RelatedVideoCandidates {
  readonly retrievalSource: "bilibili_related_video";
  readonly seedBvid: string;
  readonly items: readonly RecommendationCandidate[];
}

export interface SearchVideoCandidates {
  readonly retrievalSource: "bilibili_video_search";
  readonly seedBvid: string;
  readonly items: readonly RecommendationCandidate[];
  readonly failures: readonly RecommendationSearchRetrievalFailure[];
}

export interface RecommendationSearchRetrievalFailure {
  readonly kind: "search_query_failed";
  readonly querySource: RecommendationSearchQuerySource;
  readonly error: unknown;
}

export interface RelatedVideoCandidateGateway {
  relatedVideos(request: {
    readonly seedBvid: string;
  }): Promise<RelatedVideoCandidates>;
}

export interface RecommendationVideoSearchItem {
  readonly bvid: string;
  readonly aid: number;
  readonly title: string;
  readonly uploaderMid: number;
  readonly uploaderName: string;
  readonly durationText: string;
  readonly coverUrl: string;
  readonly description: string;
  readonly publishedAt: number;
}

export interface RecommendationVideoSearchGateway {
  searchVideos(request: {
    readonly keyword: string;
    readonly page: number;
  }): Promise<{
    readonly page: number;
    readonly items: readonly RecommendationVideoSearchItem[];
  }>;
}

export interface RecommendationRetriever {
  retrieveRelatedVideos(seedBvid: string): Promise<RelatedVideoCandidates>;
  retrieveSearchVideos(seedTrack: Track, page?: number): Promise<SearchVideoCandidates>;
  retrieveUploaderVideos(input: {
    readonly uploaderMid: number;
    readonly page: number;
  }): Promise<never>;
}

export class UnsupportedRecommendationRecallError extends Error {
  readonly kind = "unsupported_recommendation_recall";
  readonly source = "bilibili_uploader_videos";

  constructor() {
    super(
      "Uploader-video recall is unsupported until a stable read-only endpoint and request contract are verified",
    );
    this.name = "UnsupportedRecommendationRecallError";
  }
}

export class RecommendationRetrievalService implements RecommendationRetriever {
  constructor(
    private readonly gateway: RelatedVideoCandidateGateway &
      RecommendationVideoSearchGateway,
  ) {}

  retrieveRelatedVideos(seedBvid: string): Promise<RelatedVideoCandidates> {
    return this.gateway.relatedVideos({ seedBvid });
  }

  async retrieveSearchVideos(seedTrack: Track, requestedPage = 1): Promise<SearchVideoCandidates> {
    const metadata = recommendationSearchMetadataForTrack(seedTrack);
    const results = await Promise.allSettled(
      metadata.queries.map(async (query) => {
        const page = await this.gateway.searchVideos({
          keyword: query.query,
          page: requestedPage,
        });
        if (page.page !== requestedPage) {
          throw new RecommendationSearchContractError("page_mismatch");
        }
        const representative = selectSearchRepresentative(
          page.items,
          seedTrack,
        );
        return {
          querySource: query.source,
          items: representative ? [representative].map((item) => ({
            retrievalSource: "bilibili_video_search" as const,
            seedBvid: seedTrack.bvid,
            bvid: item.bvid,
            aid: item.aid,
            title: item.title,
            uploaderMid: item.uploaderMid,
            uploaderName: item.uploaderName,
            durationSeconds: parseSearchDuration(item.durationText),
            coverUrl: item.coverUrl,
            description: item.description,
            publishedAt: item.publishedAt,
            availability: "unknown" as const,
          })) : [],
        };
      }),
    );
    const items: RecommendationCandidate[] = [];
    const failures: RecommendationSearchRetrievalFailure[] = [];
    for (const [index, result] of results.entries()) {
      if (result.status === "fulfilled") {
        items.push(...result.value.items);
      } else {
        failures.push({
          kind: "search_query_failed",
          querySource: metadata.queries[index].source,
          error: result.reason,
        });
      }
    }
    return {
      retrievalSource: "bilibili_video_search",
      seedBvid: seedTrack.bvid,
      items,
      failures,
    };
  }

  retrieveUploaderVideos(_input: {
    readonly uploaderMid: number;
    readonly page: number;
  }): Promise<never> {
    return Promise.reject(new UnsupportedRecommendationRecallError());
  }
}

function selectSearchRepresentative(
  items: readonly RecommendationVideoSearchItem[],
  seedTrack: Track,
): RecommendationVideoSearchItem | null {
  const candidates = items.filter(({ bvid }) => bvid !== seedTrack.bvid);
  return (
    candidates.find(
      ({ uploaderMid }) =>
        uploaderMid !== seedTrack.bilibiliSnapshot.uploaderMid,
    ) ??
    candidates[0] ??
    null
  );
}

export class RecommendationSearchContractError extends Error {
  constructor(readonly reason: "page_mismatch" | "invalid_duration") {
    super(`Recommendation search contract failed: ${reason}`);
    this.name = "RecommendationSearchContractError";
  }
}

function parseSearchDuration(value: string): number {
  const segments = value.split(":");
  if (
    segments.length < 2 ||
    segments.length > 3 ||
    segments.some((segment) => !/^\d+$/u.test(segment))
  ) {
    throw new RecommendationSearchContractError("invalid_duration");
  }
  const values = segments.map(Number);
  if (values.slice(1).some((segment) => segment >= 60)) {
    throw new RecommendationSearchContractError("invalid_duration");
  }
  const seconds = values.reduce((total, segment) => total * 60 + segment, 0);
  if (!Number.isSafeInteger(seconds)) {
    throw new RecommendationSearchContractError("invalid_duration");
  }
  return seconds;
}
