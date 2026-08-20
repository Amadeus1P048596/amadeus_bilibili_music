import { describe, expect, it, vi } from "vitest";
import { testTrack } from "../../domain/__tests__/fixtures";

import {
  RecommendationRetrievalService,
  UnsupportedRecommendationRecallError,
  type RelatedVideoCandidates,
} from "../recommendationRetriever";

const relatedFixture: RelatedVideoCandidates = {
  retrievalSource: "bilibili_related_video",
  seedBvid: "BV1seed0001",
  items: [
    {
      retrievalSource: "bilibili_related_video",
      seedBvid: "BV1seed0001",
      bvid: "BV1related01",
      aid: 101,
      title: "Synthetic related video",
      uploaderMid: 42,
      uploaderName: "Synthetic uploader",
      durationSeconds: 245,
      coverUrl: "https://example.invalid/cover.jpg",
      description: "Synthetic contract fixture",
      publishedAt: 1_700_000_000,
      availability: "available",
    },
  ],
};

describe("RecommendationRetrievalService", () => {
  it("delegates related-video recall without adding a cid", async () => {
    const relatedVideos = vi.fn(async () => relatedFixture);
    const service = new RecommendationRetrievalService({
      relatedVideos,
      searchVideos: emptySearch,
    });

    await expect(service.retrieveRelatedVideos("BV1seed0001")).resolves.toBe(
      relatedFixture,
    );
    expect(relatedVideos).toHaveBeenCalledWith({ seedBvid: "BV1seed0001" });
    expect("cid" in relatedFixture.items[0]).toBe(false);
  });

  it("keeps unverified uploader-video recall explicitly unsupported", async () => {
    const service = new RecommendationRetrievalService({
      relatedVideos: vi.fn(async () => relatedFixture),
      searchVideos: emptySearch,
    });

    await expect(
      service.retrieveUploaderVideos({ uploaderMid: 42, page: 1 }),
    ).rejects.toBeInstanceOf(UnsupportedRecommendationRecallError);
  });

  it("recalls broad and precise search results and preserves per-query failure", async () => {
    const searchVideos = vi.fn(async ({ keyword }: { readonly keyword: string }) => {
      if (keyword === "你若成风") {
        return searchPage("BV1broad", "03:25");
      }
      throw new Error("synthetic precise-query failure");
    });
    const service = new RecommendationRetrievalService({
      relatedVideos: vi.fn(async () => relatedFixture),
      searchVideos,
    });
    const base = testTrack({
      id: "seed:BV1seed0001:1",
      bvid: "BV1seed0001",
      cid: "1",
    });
    const seedTrack = {
      ...base,
      bilibiliSnapshot: {
        ...base.bilibiliSnapshot,
        title: "许嵩&莫诗旎 《你若成风》",
      },
    };

    const result = await service.retrieveSearchVideos(seedTrack);

    expect(searchVideos.mock.calls.map(([request]) => request.keyword)).toEqual([
      "你若成风",
      "许嵩&莫诗旎 你若成风",
    ]);
    expect(result.items).toMatchObject([
      {
        retrievalSource: "bilibili_video_search",
        seedBvid: "BV1seed0001",
        bvid: "BV1broad",
        durationSeconds: 205,
        availability: "unknown",
      },
    ]);
    expect(result.failures).toMatchObject([
      {
        kind: "search_query_failed",
        querySource: "artist_and_song",
      },
    ]);
  });

  it("keeps one representative from another uploader per title query", async () => {
    const seedTrack = {
      ...testTrack({ id: "seed:gray:1", bvid: "BV1graySeed", cid: "1" }),
      bilibiliSnapshot: {
        ...testTrack({ id: "seed:gray:1", bvid: "BV1graySeed", cid: "1" })
          .bilibiliSnapshot,
        title: "《灰色头像》",
        uploaderMid: 10,
      },
    };
    const service = new RecommendationRetrievalService({
      relatedVideos: vi.fn(async () => relatedFixture),
      searchVideos: vi.fn(async () => ({
        page: 1,
        items: [
          searchItem("BV1graySeed", 10),
          searchItem("BV1sameUploader", 10),
          searchItem("BV1otherUploader", 20),
          searchItem("BV1anotherUploader", 30),
        ],
      })),
    });

    const result = await service.retrieveSearchVideos(seedTrack);

    expect(result.items.map(({ bvid }) => bvid)).toEqual([
      "BV1otherUploader",
    ]);
  });
});

const emptySearch = async () => ({ page: 1, items: [] });

function searchPage(bvid: string, durationText: string) {
  return {
    page: 1,
    items: [
      {
        bvid,
        aid: 201,
        title: "Synthetic search video",
        uploaderMid: 84,
        uploaderName: "Search uploader",
        durationText,
        coverUrl: "https://example.invalid/search.jpg",
        description: "Synthetic search fixture",
        publishedAt: 1_700_000_001,
      },
    ],
  };
}

function searchItem(bvid: string, uploaderMid: number) {
  return {
    bvid,
    aid: 301,
    title: "《灰色头像》翻唱",
    uploaderMid,
    uploaderName: `UP-${uploaderMid}`,
    durationText: "03:20",
    coverUrl: "https://example.invalid/search.jpg",
    description: "Synthetic search fixture",
    publishedAt: 1_700_000_001,
  };
}
