import { describe, expect, it, vi } from "vitest";

import {
  BulkVideoTrackImportPlanner,
  type RemoteVideoImportItem,
} from "../bulkVideoTrackImportPlanner";
import {
  deterministicTrackId,
  type VideoPartsGateway,
  type VideoPartsResult,
} from "../candidateResolver";

const observedAt = "2026-08-11T08:00:00.000Z";

describe("BulkVideoTrackImportPlanner", () => {
  it("plans every valid part without selecting only the first part or mutating input", async () => {
    const input = Object.freeze([
      Object.freeze(favoriteItem()),
    ]) satisfies readonly RemoteVideoImportItem[];
    const before = JSON.stringify(input);
    const getVideoPages = vi.fn(async () => ({
      bvid: "BV1favorite01",
      pages: [
        { cid: 7001, page: 1, part: "序章", durationSeconds: 61 },
        { cid: 7002, page: 2, part: "完整版", durationSeconds: 245 },
      ],
    }));
    const getVideoOwner = vi.fn();
    const planner = new BulkVideoTrackImportPlanner(
      { getVideoPages },
      { getVideoOwner },
    );

    const result = await planner.plan(input, {
      concurrencyLimit: 1,
      observedAt,
    });

    expect(result.failures).toEqual([]);
    expect(result.successes.map(({ track }) => track.id)).toEqual([
      deterministicTrackId("BV1favorite01", "7001"),
      deterministicTrackId("BV1favorite01", "7002"),
    ]);
    expect(result.successes[1].track.bilibiliSnapshot).toMatchObject({
      title: "收藏视频",
      uploaderMid: 42,
      pageNumber: 2,
      pageTitle: "完整版",
      pageDurationSeconds: 245,
    });
    expect(getVideoPages).toHaveBeenCalledTimes(1);
    expect(getVideoOwner).not.toHaveBeenCalled();
    expect(JSON.stringify(input)).toBe(before);
  });

  it("returns typed validation, request, and contract failures without hiding valid work", async () => {
    const getVideoPages = vi.fn(async ({ bvid }: { readonly bvid: string }) => {
      if (bvid === "BV1requestFail") throw new Error("synthetic request failure");
      if (bvid === "BV1contractFail") {
        return { bvid: "BV1different", pages: [] };
      }
      return {
        bvid,
        pages: [{ cid: 9001, page: 1, part: "P1", durationSeconds: 180 }],
      };
    });
    const planner = new BulkVideoTrackImportPlanner(
      { getVideoPages },
      ownerGateway(({ bvid }) => {
        if (bvid === "BV1missingUp") {
          throw new Error("private upstream detail");
        }
        return resolvedOwner(bvid);
      }),
    );

    const result = await planner.plan(
      [
        favoriteItem({ bvid: "BV1valid", resourceId: 1 }),
        favoriteItem({
          bvid: "BV1unavailable",
          resourceId: 2,
          availability: "unavailable",
        }),
        favoriteItem({
          bvid: "BV1unknown",
          resourceId: 3,
          availability: "unknown",
        }),
        favoriteItem({
          bvid: null,
          resourceId: 4,
          resourceKind: "audio",
        }),
        favoriteItem({ bvid: null, resourceId: 5 }),
        favoriteItem({ bvid: "BV1missingUp", resourceId: 6, uploader: null }),
        favoriteItem({ bvid: "BV1requestFail", resourceId: 7 }),
        favoriteItem({ bvid: "BV1contractFail", resourceId: 8 }),
      ],
      { concurrencyLimit: 3, observedAt },
    );

    expect(result.successes).toHaveLength(1);
    expect(result.failures.map(({ kind }) => kind)).toEqual([
      "remote_item_unavailable",
      "remote_item_availability_unknown",
      "remote_item_not_video",
      "remote_item_missing_bvid",
      "video_owner_request_failed",
      "video_pages_request_failed",
      "video_pages_contract_failed",
    ]);
    expect(result.failures[result.failures.length - 1]).toMatchObject({
      bvid: "BV1contractFail",
      reason: "response_bvid_mismatch",
      sources: [{ inputIndex: 7 }],
    });
  });

  it("deduplicates the same Bilibili source and aggregates ordered provenance", async () => {
    const getVideoPages = vi.fn(async ({ bvid }) => ({
      bvid,
      pages: [
        { cid: 8101, page: 1, part: "P1", durationSeconds: 120 },
        { cid: 8101, page: 1, part: "duplicate", durationSeconds: 120 },
      ],
    }));
    const getVideoOwner = vi.fn(async ({ bvid }: { readonly bvid: string }) =>
      resolvedOwner(bvid),
    );
    const planner = new BulkVideoTrackImportPlanner(
      { getVideoPages },
      { getVideoOwner },
    );

    const result = await planner.plan(
      [
        favoriteItem({ bvid: "BV1shared", resourceId: 18 }),
        collectionItem({ bvid: "BV1shared", aid: 18 }),
      ],
      { concurrencyLimit: 2, observedAt },
    );

    expect(getVideoPages).toHaveBeenCalledTimes(1);
    expect(getVideoOwner).not.toHaveBeenCalled();
    expect(result.successes).toHaveLength(1);
    expect(result.successes[0].sources).toEqual([
      {
        inputIndex: 0,
        provenance: { kind: "favorite", mediaId: 8, resourceId: 18 },
      },
      {
        inputIndex: 1,
        provenance: {
          kind: "collection",
          uploaderMid: 42,
          seasonId: 88,
          aid: 18,
        },
      },
    ]);
  });

  it("keeps input and page order when concurrent requests finish out of order", async () => {
    const first = deferred<VideoPartsResult>();
    const second = deferred<VideoPartsResult>();
    const gateway: VideoPartsGateway = {
      getVideoPages: vi.fn(({ bvid }) =>
        bvid === "BV1first" ? first.promise : second.promise,
      ),
    };
    const planner = new BulkVideoTrackImportPlanner(gateway, ownerGateway());
    const planning = planner.plan(
      [
        favoriteItem({ bvid: "BV1first", resourceId: 1 }),
        favoriteItem({ bvid: "BV1second", resourceId: 2 }),
      ],
      { concurrencyLimit: 2, observedAt },
    );

    second.resolve({
      bvid: "BV1second",
      pages: [{ cid: 2001, page: 1, part: "second", durationSeconds: 20 }],
    });
    first.resolve({
      bvid: "BV1first",
      pages: [
        { cid: 1001, page: 1, part: "first-a", durationSeconds: 10 },
        { cid: 1002, page: 2, part: "first-b", durationSeconds: 11 },
      ],
    });

    const result = await planning;
    expect(result.successes.map(({ track }) => track.cid)).toEqual([
      "1001",
      "1002",
      "2001",
    ]);
  });

  it("keeps valid parts while returning a typed contract failure for invalid parts", async () => {
    const planner = new BulkVideoTrackImportPlanner(
      {
        getVideoPages: vi.fn(async ({ bvid }) => ({
          bvid,
          pages: [
            { cid: 0, page: 1, part: "invalid", durationSeconds: 10 },
            { cid: 3002, page: 2, part: "valid", durationSeconds: 20 },
          ],
        })),
      },
      ownerGateway(),
    );

    const result = await planner.plan([collectionItem()], {
      concurrencyLimit: 1,
      observedAt,
    });

    expect(result.successes.map(({ track }) => track.cid)).toEqual(["3002"]);
    expect(result.failures).toEqual([
      {
        kind: "video_pages_contract_failed",
        bvid: "BV1collection01",
        reason: "invalid_video_parts",
        invalidPartIndexes: [0],
        sources: [
          {
            inputIndex: 0,
            provenance: {
              kind: "collection",
              uploaderMid: 42,
              seasonId: 88,
              aid: 202,
            },
          },
        ],
      },
    ]);
  });

  it("uses the video's actual owner for collection items without comparing it to the collection owner", async () => {
    const getVideoOwner = vi.fn(async ({ bvid }: { readonly bvid: string }) => ({
      bvid,
      owner: { mid: 84, name: "视频实际 UP" },
    }));
    const planner = new BulkVideoTrackImportPlanner(
      {
        getVideoPages: vi.fn(async ({ bvid }) => ({
          bvid,
          pages: [{ cid: 4001, page: 1, part: "P1", durationSeconds: 20 }],
        })),
      },
      { getVideoOwner },
    );

    const result = await planner.plan(
      [
        collectionItem({
          provenance: {
            kind: "collection",
            uploaderMid: 42,
            seasonId: 88,
            aid: 202,
          },
        }),
      ],
      { concurrencyLimit: 1, observedAt },
    );

    expect(result.failures).toEqual([]);
    expect(result.successes[0].track.bilibiliSnapshot).toMatchObject({
      uploaderMid: 84,
      uploaderName: "视频实际 UP",
    });
    expect(getVideoOwner).toHaveBeenCalledWith({ bvid: "BV1collection01" });
  });

  it("sanitizes an invalid owner response into a typed failure", async () => {
    const planner = new BulkVideoTrackImportPlanner(
      { getVideoPages: vi.fn() },
      ownerGateway(({ bvid }) => ({
        bvid: `${bvid}-different`,
        owner: { mid: 84, name: "不应使用" },
      })),
    );

    const result = await planner.plan([collectionItem()], {
      concurrencyLimit: 1,
      observedAt,
    });

    expect(result.successes).toEqual([]);
    expect(result.failures).toEqual([
      {
        kind: "video_owner_contract_failed",
        bvid: "BV1collection01",
        reason: "response_bvid_mismatch",
        sources: [
          {
            inputIndex: 0,
            provenance: {
              kind: "collection",
              uploaderMid: 42,
              seasonId: 88,
              aid: 202,
            },
          },
        ],
      },
    ]);
    expect(result.failures[0]).not.toHaveProperty("error");
  });
});

function favoriteItem(
  overrides: Partial<RemoteVideoImportItem> & { readonly resourceId?: number } = {},
): RemoteVideoImportItem {
  const { resourceId = 101, ...itemOverrides } = overrides;
  return {
    provenance: { kind: "favorite", mediaId: 8, resourceId },
    resourceKind: "video",
    availability: "available",
    bvid: "BV1favorite01",
    aid: resourceId,
    title: "收藏视频",
    coverUrl: "https://example.invalid/favorite.jpg",
    description: "favorite fixture",
    durationSeconds: 245,
    publishedAt: 1_700_000_000,
    uploader: { mid: 42, name: "收藏 UP" },
    ...itemOverrides,
  };
}

function collectionItem(
  overrides: Partial<RemoteVideoImportItem> = {},
): RemoteVideoImportItem {
  const aid = overrides.aid ?? 202;
  return {
    provenance: {
      kind: "collection",
      uploaderMid: 42,
      seasonId: 88,
      aid,
    },
    resourceKind: "video",
    availability: "available",
    bvid: "BV1collection01",
    aid,
    title: "合集视频",
    coverUrl: "https://example.invalid/collection.jpg",
    description: "collection fixture",
    durationSeconds: 180,
    publishedAt: 1_700_000_100,
    uploader: null,
    ...overrides,
  };
}

function resolvedOwner(bvid: string) {
  return {
    bvid,
    owner: { mid: 84, name: "实际视频 UP" },
  };
}

function ownerGateway(
  resolve: (request: { readonly bvid: string }) => ReturnType<typeof resolvedOwner> = ({
    bvid,
  }) => resolvedOwner(bvid),
) {
  return { getVideoOwner: vi.fn(async (request) => resolve(request)) };
}

function deferred<T>(): {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}
