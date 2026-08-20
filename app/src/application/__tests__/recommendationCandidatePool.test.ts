import { describe, expect, it, vi } from "vitest";
import { testTrack } from "../../domain/__tests__/fixtures";

import {
  CandidateResolver,
  type VideoPartsGateway,
} from "../candidateResolver";
import {
  InvalidRecommendationCandidatePoolOptionsError,
  RecommendationCandidatePoolService,
} from "../recommendationCandidatePool";
import type {
  RecommendationCandidate,
  RecommendationRetriever,
  RelatedVideoCandidates,
} from "../recommendationRetriever";

const observedAt = "2026-08-11T08:00:00.000Z";

describe("RecommendationCandidatePoolService", () => {
  it("merges overlapping seeds, preserves all provenance and keeps input order", async () => {
    const retriever = makeRetriever(async (seedBvid) => {
      if (seedBvid === "BV1seedA") {
        await Promise.resolve();
        await Promise.resolve();
        return batch(seedBvid, [
          candidate(seedBvid, "BV1shared", 101),
          candidate(seedBvid, "BV1onlyA", 102),
        ]);
      }
      return batch(seedBvid, [
        candidate(seedBvid, "BV1shared", 101),
        candidate(seedBvid, "BV1onlyB", 103),
      ]);
    });
    const resolver = new CandidateResolver({
      getVideoPages: vi.fn(async ({ bvid }) => {
        if (bvid === "BV1shared") {
          await Promise.resolve();
          await Promise.resolve();
          return {
            bvid,
            pages: [
              { cid: 1001, page: 1, part: "P1", durationSeconds: 120 },
              { cid: 1002, page: 2, part: "P2", durationSeconds: 180 },
            ],
          };
        }
        return {
          bvid,
          pages: [
            {
              cid: bvid === "BV1onlyA" ? 2001 : 3001,
              page: 1,
              part: "P1",
              durationSeconds: 90,
            },
          ],
        };
      }),
    });
    const service = new RecommendationCandidatePoolService(retriever, resolver);

    const result = await service.build(seeds("BV1seedA", "BV1seedB"), {
      retrievalConcurrency: 2,
      resolveConcurrency: 3,
      maxResolvedVideos: 10,
      observedAt,
    });

    expect(result.failures).toEqual([]);
    expect(result.successes.map(({ track }) => [track.bvid, track.cid])).toEqual([
      ["BV1shared", "1001"],
      ["BV1shared", "1002"],
      ["BV1onlyA", "2001"],
      ["BV1onlyB", "3001"],
    ]);
    expect(result.successes[0].provenance).toEqual([
      { retrievalSource: "bilibili_related_video", seedBvid: "BV1seedA" },
      { retrievalSource: "bilibili_related_video", seedBvid: "BV1seedB" },
    ]);
  });

  it("returns retrieval and resolution failures beside successful tracks", async () => {
    const retriever = makeRetriever(async (seedBvid) => {
      if (seedBvid === "BV1retrieveFail") {
        throw new Error("synthetic retrieval failure");
      }
      return batch(seedBvid, [
        candidate(seedBvid, "BV1good", 201),
        candidate(seedBvid, "BV1resolveFail", 202),
      ]);
    });
    const resolver = new CandidateResolver({
      getVideoPages: vi.fn(async ({ bvid }) => {
        if (bvid === "BV1resolveFail") {
          throw new Error("synthetic resolution failure");
        }
        return {
          bvid,
          pages: [{ cid: 4001, page: 1, part: "P1", durationSeconds: 90 }],
        };
      }),
    });
    const service = new RecommendationCandidatePoolService(retriever, resolver);

    const result = await service.build(seeds("BV1retrieveFail", "BV1working"), {
      retrievalConcurrency: 2,
      resolveConcurrency: 2,
      maxResolvedVideos: 10,
      observedAt,
    });

    expect(result.successes.map(({ track }) => track.bvid)).toEqual(["BV1good"]);
    expect(result.failures.map(({ stage }) => stage)).toEqual([
      "retrieval",
      "resolve",
    ]);
    expect(result.failures[0]).toMatchObject({
      kind: "related_retrieval_failed",
      seedBvid: "BV1retrieveFail",
    });
    expect(result.failures[1]).toMatchObject({
      kind: "candidate_resolution_failed",
      bvid: "BV1resolveFail",
      provenance: [
        {
          retrievalSource: "bilibili_related_video",
          seedBvid: "BV1working",
        },
      ],
    });
  });

  it("keeps related candidates when one search query fails and reports the partial failure", async () => {
    const retriever = makeRetriever(
      async (seedBvid) => batch(seedBvid, [candidate(seedBvid, "BV1related", 211)]),
      async (seedTrack) => ({
        retrievalSource: "bilibili_video_search",
        seedBvid: seedTrack.bvid,
        items: [
          searchCandidate(seedTrack.bvid, "BV1search", 212, 84),
        ],
        failures: [
          {
            kind: "search_query_failed",
            querySource: "artist_and_song",
            error: new Error("synthetic search failure"),
          },
        ],
      }),
    );
    const service = new RecommendationCandidatePoolService(
      retriever,
      resolverForEveryVideo(),
    );

    const result = await service.build(seeds("BV1seed"), {
      retrievalConcurrency: 1,
      resolveConcurrency: 2,
      maxResolvedVideos: 10,
      observedAt,
    });

    expect(result.successes.map(({ track }) => track.bvid)).toEqual([
      "BV1related",
      "BV1search",
    ]);
    expect(result.failures).toMatchObject([
      {
        kind: "search_query_retrieval_failed",
        seedBvid: "BV1seed",
        querySource: "artist_and_song",
      },
    ]);
  });

  it("deduplicates exact BVIDs while preserving related and search provenance", async () => {
    const retriever = makeRetriever(
      async (seedBvid) => batch(seedBvid, [candidate(seedBvid, "BV1same", 221)]),
      async (seedTrack) => ({
        retrievalSource: "bilibili_video_search",
        seedBvid: seedTrack.bvid,
        items: [searchCandidate(seedTrack.bvid, "BV1same", 221, 85)],
        failures: [],
      }),
    );
    const service = new RecommendationCandidatePoolService(
      retriever,
      resolverForEveryVideo(),
    );

    const result = await service.build(seeds("BV1seed"), {
      retrievalConcurrency: 1,
      resolveConcurrency: 1,
      maxResolvedVideos: 10,
      observedAt,
    });

    expect(result.successes).toHaveLength(1);
    expect(result.successes[0].provenance).toEqual([
      { retrievalSource: "bilibili_related_video", seedBvid: "BV1seed" },
      { retrievalSource: "bilibili_video_search", seedBvid: "BV1seed" },
    ]);
  });

  it("rotates uploaders before applying the global video cap", async () => {
    const retriever = makeRetriever(async (seedBvid) =>
      batch(seedBvid, [
        candidate(seedBvid, "BV1uploader1a", 231, 1),
        candidate(seedBvid, "BV1uploader1b", 232, 1),
        candidate(seedBvid, "BV1uploader2a", 233, 2),
      ]),
    );
    const service = new RecommendationCandidatePoolService(
      retriever,
      resolverForEveryVideo(),
    );

    const result = await service.build(seeds("BV1seed"), {
      retrievalConcurrency: 1,
      resolveConcurrency: 2,
      maxResolvedVideos: 2,
      observedAt,
    });

    expect(result.successes.map(({ track }) => track.bvid)).toEqual([
      "BV1uploader1a",
      "BV1uploader2a",
    ]);
  });

  it("rotates explicit song identities before taking another cover of the same song", async () => {
    const grayOne = {
      ...candidate("BV1seed", "BV1gray1", 241, 1),
      title: "歌手甲《灰色头像》",
    };
    const grayTwo = {
      ...candidate("BV1seed", "BV1gray2", 242, 2),
      title: "【翻唱】《灰色头像》",
    };
    const retriever = makeRetriever(async (seedBvid) =>
      batch(seedBvid, [
        grayOne,
        grayTwo,
        { ...candidate(seedBvid, "BV1songB", 243, 3), title: "《晴天》" },
        { ...candidate(seedBvid, "BV1songC", 244, 4), title: "《夜曲》" },
      ]),
    );
    const service = new RecommendationCandidatePoolService(
      retriever,
      resolverForEveryVideo(),
    );

    const result = await service.build(seeds("BV1seed"), {
      retrievalConcurrency: 1,
      resolveConcurrency: 2,
      maxResolvedVideos: 3,
      observedAt,
    });

    expect(result.successes.map(({ track }) => track.bvid)).toEqual([
      "BV1gray1",
      "BV1songB",
      "BV1songC",
    ]);
  });

  it("applies separate caller-provided global concurrency limits", async () => {
    let activeRetrievals = 0;
    let maxRetrievals = 0;
    const retriever = makeRetriever(async (seedBvid) => {
      activeRetrievals += 1;
      maxRetrievals = Math.max(maxRetrievals, activeRetrievals);
      await Promise.resolve();
      await Promise.resolve();
      activeRetrievals -= 1;
      return batch(seedBvid, [
        candidate(seedBvid, `BV1candidate${seedBvid.slice(-1)}`, 300),
      ]);
    });
    let activeResolutions = 0;
    let maxResolutions = 0;
    const gateway: VideoPartsGateway = {
      getVideoPages: vi.fn(async ({ bvid }) => {
        activeResolutions += 1;
        maxResolutions = Math.max(maxResolutions, activeResolutions);
        await Promise.resolve();
        await Promise.resolve();
        activeResolutions -= 1;
        return {
          bvid,
          pages: [{ cid: 5001, page: 1, part: "P1", durationSeconds: 60 }],
        };
      }),
    };
    const service = new RecommendationCandidatePoolService(
      retriever,
      new CandidateResolver(gateway),
    );

    const result = await service.build(
      seeds("BV1seed1", "BV1seed2", "BV1seed3", "BV1seed4", "BV1seed5"),
      {
        retrievalConcurrency: 2,
        resolveConcurrency: 3,
        maxResolvedVideos: 10,
        observedAt,
      },
    );

    expect(result.successes).toHaveLength(5);
    expect(maxRetrievals).toBe(2);
    expect(maxResolutions).toBe(3);
  });

  it("reports every failed seed deterministically without invoking resolution", async () => {
    const retriever = makeRetriever(async (seedBvid) => {
      if (seedBvid === "BV1slowFail") await Promise.resolve();
      throw new Error(`failed:${seedBvid}`);
    });
    const getVideoPages = vi.fn();
    const service = new RecommendationCandidatePoolService(
      retriever,
      new CandidateResolver({ getVideoPages }),
    );

    const result = await service.build(seeds("BV1slowFail", "BV1fastFail"), {
      retrievalConcurrency: 2,
      resolveConcurrency: 1,
      maxResolvedVideos: 10,
      observedAt,
    });

    expect(result.successes).toEqual([]);
    expect(result.failures.map((failure) => failure.stage)).toEqual([
      "retrieval",
      "retrieval",
    ]);
    expect(
      result.failures.map(
        (failure) => failure.stage === "retrieval" && failure.seedBvid,
      ),
    ).toEqual(["BV1slowFail", "BV1fastFail"]);
    expect(getVideoPages).not.toHaveBeenCalled();
  });

  it("validates both concurrency limits before starting retrieval", async () => {
    const retrieveRelatedVideos = vi.fn();
    const service = new RecommendationCandidatePoolService(
      makeRetriever(retrieveRelatedVideos),
      new CandidateResolver({ getVideoPages: vi.fn() }),
    );

    await expect(
      service.build(seeds("BV1seed"), {
        retrievalConcurrency: 0,
        resolveConcurrency: 1,
        maxResolvedVideos: 10,
        observedAt,
      }),
    ).rejects.toBeInstanceOf(InvalidRecommendationCandidatePoolOptionsError);
    await expect(
      service.build(seeds("BV1seed"), {
        retrievalConcurrency: 1,
        resolveConcurrency: 0,
        maxResolvedVideos: 10,
        observedAt,
      }),
    ).rejects.toBeInstanceOf(InvalidRecommendationCandidatePoolOptionsError);
    expect(retrieveRelatedVideos).not.toHaveBeenCalled();
  });

  it("caps videos before page requests and records per-seed plus global drops", async () => {
    const retriever = makeRetriever(async (seedBvid) =>
      batch(
        seedBvid,
        Array.from({ length: 4 }, (_, index) =>
          candidate(
            seedBvid,
            `${seedBvid}-candidate-${index + 1}`,
            600 + index,
          ),
        ),
      ),
    );
    const getVideoPages = vi.fn(async ({ bvid }: { readonly bvid: string }) => ({
      bvid,
      pages: [{ cid: 6001, page: 1, part: "P1", durationSeconds: 60 }],
    }));
    const service = new RecommendationCandidatePoolService(
      retriever,
      new CandidateResolver({ getVideoPages }),
    );

    const result = await service.build(seeds("BV1seedA", "BV1seedB"), {
      retrievalConcurrency: 2,
      resolveConcurrency: 2,
      maxVideosPerSeed: 2,
      maxResolvedVideos: 3,
      observedAt,
    });

    expect(getVideoPages).toHaveBeenCalledTimes(3);
    expect(
      getVideoPages.mock.calls.map(([request]) => request.bvid),
    ).toEqual([
      "BV1seedA-candidate-1",
      "BV1seedA-candidate-2",
      "BV1seedB-candidate-1",
    ]);
    expect(result.diagnostics).toEqual([
      {
        kind: "seed_video_cap_applied",
        seedBvid: "BV1seedA",
        maxVideosPerSeed: 2,
        droppedVideoCount: 2,
      },
      {
        kind: "seed_video_cap_applied",
        seedBvid: "BV1seedB",
        maxVideosPerSeed: 2,
        droppedVideoCount: 2,
      },
      {
        kind: "global_video_cap_applied",
        maxResolvedVideos: 3,
        droppedVideoCount: 1,
      },
    ]);
    expect(result.provenance).toEqual({
      retrievedPerSeedUniqueVideoCount: 8,
      droppedByPerSeedCapCount: 4,
      uniqueVideoCountBeforeGlobalCap: 4,
      droppedByGlobalCapCount: 1,
      videosSubmittedForResolutionCount: 3,
    });
  });

  it("can still supply thirty daily candidates when the explicit cap allows it", async () => {
    const candidates = Array.from({ length: 40 }, (_, index) =>
      candidate("BV1dailySeed", `BV1daily${index + 1}`, 700 + index),
    );
    const retriever = makeRetriever(async () =>
      batch("BV1dailySeed", candidates),
    );
    const getVideoPages = vi.fn(async ({ bvid }: { readonly bvid: string }) => ({
      bvid,
      pages: [{ cid: 7001, page: 1, part: "P1", durationSeconds: 60 }],
    }));
    const service = new RecommendationCandidatePoolService(
      retriever,
      new CandidateResolver({ getVideoPages }),
    );

    const result = await service.build(seeds("BV1dailySeed"), {
      retrievalConcurrency: 1,
      resolveConcurrency: 5,
      maxResolvedVideos: 30,
      observedAt,
    });

    expect(result.successes).toHaveLength(30);
    expect(getVideoPages).toHaveBeenCalledTimes(30);
    expect(result.provenance).toMatchObject({
      droppedByGlobalCapCount: 10,
      videosSubmittedForResolutionCount: 30,
    });
  });

  it("rejects unsafe caps and the runtime absence of every safety cap", async () => {
    const retrieveRelatedVideos = vi.fn();
    const service = new RecommendationCandidatePoolService(
      makeRetriever(retrieveRelatedVideos),
      new CandidateResolver({ getVideoPages: vi.fn() }),
    );

    await expect(
      service.build(seeds("BV1seed"), {
        retrievalConcurrency: 1,
        resolveConcurrency: 1,
        maxVideosPerSeed: -1,
        observedAt,
      }),
    ).rejects.toBeInstanceOf(InvalidRecommendationCandidatePoolOptionsError);
    await expect(
      service.build(seeds("BV1seed"), {
        retrievalConcurrency: 1,
        resolveConcurrency: 1,
        maxResolvedVideos: Number.NaN,
        observedAt,
      }),
    ).rejects.toBeInstanceOf(InvalidRecommendationCandidatePoolOptionsError);
    await expect(
      service.build(
        seeds("BV1seed"),
        {
          retrievalConcurrency: 1,
          resolveConcurrency: 1,
          observedAt,
        } as never,
      ),
    ).rejects.toBeInstanceOf(InvalidRecommendationCandidatePoolOptionsError);
    expect(retrieveRelatedVideos).not.toHaveBeenCalled();
  });
});

function makeRetriever(
  retrieveRelatedVideos: RecommendationRetriever["retrieveRelatedVideos"],
  retrieveSearchVideos: RecommendationRetriever["retrieveSearchVideos"] =
    async (seedTrack) => ({
      retrievalSource: "bilibili_video_search",
      seedBvid: seedTrack.bvid,
      items: [],
      failures: [],
    }),
): RecommendationRetriever {
  return {
    retrieveRelatedVideos,
    retrieveSearchVideos,
    retrieveUploaderVideos: () => Promise.reject(new Error("unused fixture")),
  };
}

function seeds(...bvids: readonly string[]) {
  return bvids.map((bvid) => {
    const track = testTrack({ bvid, cid: "1", id: `seed:${bvid}` });
    return { ...track, bvid };
  });
}

function batch(
  seedBvid: string,
  items: readonly RecommendationCandidate[],
): RelatedVideoCandidates {
  return {
    retrievalSource: "bilibili_related_video",
    seedBvid,
    items,
  };
}

function candidate(
  seedBvid: string,
  bvid: string,
  aid: number,
  uploaderMid = 42,
): RecommendationCandidate {
  return {
    retrievalSource: "bilibili_related_video",
    seedBvid,
    bvid,
    aid,
    title: `Synthetic ${bvid}`,
    uploaderMid,
    uploaderName: "Synthetic uploader",
    durationSeconds: 180,
    coverUrl: "https://example.invalid/cover.jpg",
    description: "Synthetic fixture",
    publishedAt: 1_700_000_000,
    availability: "available",
  };
}

function searchCandidate(
  seedBvid: string,
  bvid: string,
  aid: number,
  uploaderMid: number,
): RecommendationCandidate {
  return {
    ...candidate(seedBvid, bvid, aid, uploaderMid),
    retrievalSource: "bilibili_video_search",
  };
}

function resolverForEveryVideo(): CandidateResolver {
  return new CandidateResolver({
    getVideoPages: vi.fn(async ({ bvid }) => ({
      bvid,
      pages: [{ cid: 9001, page: 1, part: "P1", durationSeconds: 180 }],
    })),
  });
}
