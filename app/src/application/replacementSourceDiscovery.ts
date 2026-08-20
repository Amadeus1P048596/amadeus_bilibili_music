import type { Track } from "../domain/track";

export type ReplacementSearchQueryReason =
  | "video_title_and_uploader"
  | "video_title"
  | "part_title_and_uploader";

export interface ReplacementSearchQuerySuggestion {
  readonly query: string;
  readonly reason: ReplacementSearchQueryReason;
}

export interface ReplacementVideoSearchItem {
  readonly bvid: string;
  readonly aid: number;
  readonly title: string;
  readonly uploaderName: string;
  readonly uploaderMid: number;
  readonly durationText: string;
  readonly coverUrl: string;
  readonly description: string;
  readonly publishedAt: number;
}

export interface ReplacementVideoSearchPage {
  readonly page: number;
  readonly pageSize: number;
  readonly totalResults: number;
  readonly totalPages: number;
  readonly items: readonly ReplacementVideoSearchItem[];
}

export interface ReplacementVideoPart {
  readonly cid: number;
  readonly page: number;
  readonly part: string;
  readonly durationSeconds: number;
}

export interface ReplacementVideoParts {
  readonly bvid: string;
  readonly pages: readonly ReplacementVideoPart[];
}

export interface ReplacementSourceGateway {
  searchVideos(request: {
    readonly keyword: string;
    readonly page: number;
  }): Promise<ReplacementVideoSearchPage>;
  getVideoPages(request: {
    readonly bvid: string;
  }): Promise<ReplacementVideoParts>;
}

export class InvalidReplacementSourceRequestError extends Error {
  constructor(readonly field: "query" | "page" | "bvid") {
    super(`Invalid replacement source request: ${field}`);
    this.name = "InvalidReplacementSourceRequestError";
  }
}

export class ReplacementSourceContractError extends Error {
  constructor(readonly operation: "searchVideos" | "getVideoPages") {
    super(`Replacement source gateway contract failed: ${operation}`);
    this.name = "ReplacementSourceContractError";
  }
}

export function suggestReplacementSearchQueries(
  track: Track,
): readonly ReplacementSearchQuerySuggestion[] {
  const title = normalizeQueryPart(track.bilibiliSnapshot.title);
  const uploader = normalizeQueryPart(track.bilibiliSnapshot.uploaderName);
  const partTitle = normalizeQueryPart(track.bilibiliSnapshot.pageTitle);
  const suggestions: ReplacementSearchQuerySuggestion[] = [];

  if (title && uploader) {
    suggestions.push({
      query: `${title} ${uploader}`,
      reason: "video_title_and_uploader",
    });
  }
  if (title) {
    suggestions.push({ query: title, reason: "video_title" });
  }
  if (partTitle && uploader && partTitle !== title) {
    suggestions.push({
      query: `${partTitle} ${uploader}`,
      reason: "part_title_and_uploader",
    });
  }
  return deduplicateQueries(suggestions);
}

export class ReplacementSourceDiscoveryService {
  constructor(private readonly gateway: ReplacementSourceGateway) {}

  async search(
    suggestion: ReplacementSearchQuerySuggestion,
    page: number,
  ): Promise<ReplacementVideoSearchPage> {
    const query = normalizeQueryPart(suggestion.query);
    if (!query) throw new InvalidReplacementSourceRequestError("query");
    if (!Number.isSafeInteger(page) || page <= 0) {
      throw new InvalidReplacementSourceRequestError("page");
    }
    const result = await this.gateway.searchVideos({ keyword: query, page });
    if (result.page !== page) {
      throw new ReplacementSourceContractError("searchVideos");
    }
    return result;
  }

  async listPartsForUserSelection(bvid: string): Promise<ReplacementVideoParts> {
    const normalizedBvid = bvid.trim();
    if (!normalizedBvid) {
      throw new InvalidReplacementSourceRequestError("bvid");
    }
    const result = await this.gateway.getVideoPages({ bvid: normalizedBvid });
    if (result.bvid !== normalizedBvid) {
      throw new ReplacementSourceContractError("getVideoPages");
    }
    return result;
  }
}

function normalizeQueryPart(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function deduplicateQueries(
  suggestions: readonly ReplacementSearchQuerySuggestion[],
): readonly ReplacementSearchQuerySuggestion[] {
  const seen = new Set<string>();
  return suggestions.filter(({ query }) => {
    const key = query.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
