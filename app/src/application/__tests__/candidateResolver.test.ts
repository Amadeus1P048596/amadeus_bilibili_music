import { describe, expect, it, vi } from "vitest";

import {
  CandidateResolver,
  InvalidCandidateResolutionOptionsError,
  deterministicTrackId,
  type VideoPartsGateway,
} from "../candidateResolver";
import type {
  RecommendationCandidate,
  RelatedVideoCandidates,
} from "../recommendationRetriever";

const observedAt = "2026-08-11T08:00:00.000Z";

describe("CandidateResolver", () => {
  it("maps every valid video part and preserves video plus page snapshots", async () => {
    const gateway: VideoPartsGateway = {
      getVideoPages: vi.fn(async () => ({
        bvid: "BV1related01",
        pages: [
          { cid: 7001, page: 1, part: "前奏", durationSeconds: 61 },
          { cid: 7002, page: 2, part: "完整版", durationSeconds: 245 },
        ],
      })),
    };
    const resolver = new CandidateResolver(gateway);

    const result = await resolver.resolve(batch([candidate()]), {
      concurrencyLimit: 1,
      observedAt,
    });

    expect(result.failures).toEqual([]);
    expect(result.successes.map(({ track }) => track.id)).toEqual([
      deterministicTrackId("BV1related01", "7001"),
      deterministicTrackId("BV1related01", "7002"),
    ]);
    expect(result.successes[0].track.bilibiliSnapshot).toMatchObject({
      aid: 101,
      title: "Synthetic related video",
      uploaderMid: 42,
      durationText: "04:05",
      pageNumber: 1,
      pageTitle: "前奏",
      pageDurationSeconds: 61,
    });
  });

  it("keeps track ids stable across resolution dates and deduplicates sources", async () => {
    const resolver = new CandidateResolver({
      getVideoPages: vi.fn(async ({ bvid }) => ({
        bvid,
        pages: [
          { cid: 7001, page: 1, part: "P1", durationSeconds: 180 },
          { cid: 7001, page: 1, part: "duplicate", durationSeconds: 180 },
        ],
      })),
    });
    const candidates = batch([candidate(), candidate()]);

    const first = await resolver.resolve(candidates, {
      concurrencyLimit: 2,
      observedAt,
    });
    const second = await resolver.resolve(candidates, {
      concurrencyLimit: 1,
      observedAt: "2026-08-12T08:00:00.000Z",
    });

    expect(first.successes).toHaveLength(1);
    expect(second.successes).toHaveLength(1);
    expect(first.successes[0].track.id).toBe(second.successes[0].track.id);
    expect(first.successes[0].track.createdAt).not.toBe(
      second.successes[0].track.createdAt,
    );
  });

  it("returns successful videos beside typed per-video failures", async () => {
    let active = 0;
    let maxActive = 0;
    const gateway: VideoPartsGateway = {
      getVideoPages: vi.fn(async ({ bvid }) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await Promise.resolve();
        await Promise.resolve();
        active -= 1;
        if (bvid === "BV1requestFail") throw new Error("synthetic failure");
        if (bvid === "BV1wrongIdentity") {
          return { bvid: "BV1other", pages: [] };
        }
        return {
          bvid,
          pages: [{ cid: 7001, page: 1, part: "P1", durationSeconds: 180 }],
        };
      }),
    };
    const resolver = new CandidateResolver(gateway);

    const result = await resolver.resolve(
      batch([
        candidate(),
        candidate({ bvid: "BV1requestFail", aid: 102 }),
        candidate({ bvid: "BV1wrongIdentity", aid: 103 }),
      ]),
      { concurrencyLimit: 2, observedAt },
    );

    expect(maxActive).toBe(2);
    expect(result.successes).toHaveLength(1);
    expect(result.failures.map(({ kind }) => kind)).toEqual([
      "video_pages_request_failed",
      "video_pages_contract_failed",
    ]);
    expect(result.failures[1]).toMatchObject({
      bvid: "BV1wrongIdentity",
      reason: "response_bvid_mismatch",
    });
  });

  it("keeps valid parts while reporting invalid parts for the same video", async () => {
    const resolver = new CandidateResolver({
      getVideoPages: vi.fn(async () => ({
        bvid: "BV1related01",
        pages: [
          { cid: 0, page: 1, part: "invalid", durationSeconds: 180 },
          { cid: 7002, page: 2, part: "valid", durationSeconds: 245 },
        ],
      })),
    });

    const result = await resolver.resolve(batch([candidate()]), {
      concurrencyLimit: 1,
      observedAt,
    });

    expect(result.successes.map(({ track }) => track.cid)).toEqual(["7002"]);
    expect(result.failures).toEqual([
      {
        kind: "video_pages_contract_failed",
        retrievalSource: "bilibili_related_video",
        seedBvid: "BV1seed0001",
        bvid: "BV1related01",
        reason: "invalid_video_parts",
        invalidPartIndexes: [0],
      },
    ]);
  });

  it("reports empty and malformed page contracts instead of empty success", async () => {
    const getVideoPages = vi
      .fn()
      .mockResolvedValueOnce({ bvid: "BV1related01", pages: [] })
      .mockResolvedValueOnce({ bvid: "BV1related01", pages: [null] });
    const resolver = new CandidateResolver({ getVideoPages });

    const empty = await resolver.resolve(batch([candidate()]), {
      concurrencyLimit: 1,
      observedAt,
    });
    const malformed = await resolver.resolve(batch([candidate()]), {
      concurrencyLimit: 1,
      observedAt,
    });

    expect(empty.successes).toEqual([]);
    expect(empty.failures[0]).toMatchObject({
      kind: "video_pages_contract_failed",
      reason: "no_valid_video_parts",
    });
    expect(malformed.successes).toEqual([]);
    expect(malformed.failures[0]).toMatchObject({
      kind: "video_pages_contract_failed",
      reason: "invalid_video_parts",
      invalidPartIndexes: [0],
    });
  });

  it("requires the caller to provide a valid concurrency limit and timestamp", async () => {
    const resolver = new CandidateResolver({
      getVideoPages: vi.fn(async () => ({ bvid: "unused", pages: [] })),
    });

    await expect(
      resolver.resolve(batch([]), { concurrencyLimit: 0, observedAt }),
    ).rejects.toBeInstanceOf(InvalidCandidateResolutionOptionsError);
    await expect(
      resolver.resolve(batch([]), {
        concurrencyLimit: 1,
        observedAt: "not-an-iso-timestamp",
      }),
    ).rejects.toBeInstanceOf(InvalidCandidateResolutionOptionsError);
  });
});

function candidate(
  overrides: Partial<RecommendationCandidate> = {},
): RecommendationCandidate {
  return {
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
    ...overrides,
  };
}

function batch(items: readonly RecommendationCandidate[]): RelatedVideoCandidates {
  return {
    retrievalSource: "bilibili_related_video",
    seedBvid: "BV1seed0001",
    items,
  };
}
