import { describe, expect, it, vi } from "vitest";

import {
  collectReadonlyRemoteList,
  type ReadonlyRemotePageReader,
} from "../readonlyRemoteListCollector";
import type {
  CollectionArchiveItem,
  CollectionItemsPage,
  FavoriteItemsPage,
  FavoriteResourceItem,
} from "../../infrastructure/bilibili";

const favoriteVideo: FavoriteResourceItem = {
  resourceId: 101,
  resourceTypeCode: 2,
  resourceKind: "video",
  bvid: "BV1favorite01",
  title: "Favorite video",
  coverUrl: "https://example.invalid/favorite-video.jpg",
  description: "Synthetic fixture",
  durationSeconds: 180,
  uploader: { mid: 7, name: "Fixture UP", avatarUrl: "" },
  publishedAt: 1_700_000_000,
  addedAt: 1_700_000_100,
  availability: "available",
  remoteAttribute: 0,
  parts: { knownPageCount: 1, firstCid: 7001 },
};

const unavailableAudio: FavoriteResourceItem = {
  ...favoriteVideo,
  resourceId: 102,
  resourceTypeCode: 12,
  resourceKind: "audio",
  bvid: null,
  title: "Unavailable audio resource",
  availability: "unavailable",
  uploader: null,
  parts: { knownPageCount: null, firstCid: null },
};

const unknownResource: FavoriteResourceItem = {
  ...favoriteVideo,
  resourceId: 103,
  resourceTypeCode: 999,
  resourceKind: "unknown",
  bvid: null,
  title: "Unknown resource kind",
  availability: "unknown",
  uploader: null,
  parts: { knownPageCount: null, firstCid: null },
};

const collectionVideo: CollectionArchiveItem = {
  aid: 201,
  bvid: "BV1season001",
  title: "Season video",
  coverUrl: "https://example.invalid/season-video.jpg",
  durationSeconds: 240,
  publishedAt: 1_700_000_200,
  availability: "available",
  remoteState: 0,
  parts: { knownPageCount: null, firstCid: null },
};

function favoritePage(
  page: number,
  items: readonly FavoriteResourceItem[],
  hasMore: boolean,
  overrides: Partial<FavoriteItemsPage> = {},
): FavoriteItemsPage {
  return {
    source: "bilibili_favorites_readonly",
    folder: {
      mediaId: 1001,
      ownerMid: 42,
      title: "Fixture favorites",
      coverUrl: "https://example.invalid/favorite.jpg",
      description: "Synthetic fixture",
    },
    page,
    pageSize: 2,
    totalItems: 3,
    hasMore,
    items,
    ...overrides,
  };
}

function collectionPage(
  page: number,
  items: readonly CollectionArchiveItem[],
  overrides: Partial<CollectionItemsPage> = {},
): CollectionItemsPage {
  return {
    source: "bilibili_collections_readonly",
    collection: {
      seasonId: 2001,
      uploaderMid: 42,
      title: "Fixture season",
      description: "Synthetic fixture",
      coverUrl: "https://example.invalid/season.jpg",
      publishedAt: 1_700_000_000,
      totalItems: 3,
    },
    page,
    pageSize: 2,
    totalItems: 3,
    items,
    ...overrides,
  };
}

function reader(overrides: Partial<ReadonlyRemotePageReader>): ReadonlyRemotePageReader {
  return {
    listFavoriteItems: vi.fn(),
    listSeasonItems: vi.fn(),
    ...overrides,
  };
}

describe("collectReadonlyRemoteList", () => {
  it("collects favorite pages in stable remote order without filtering unsupported items", async () => {
    const listFavoriteItems = vi
      .fn()
      .mockResolvedValueOnce(favoritePage(1, [favoriteVideo, unavailableAudio], true))
      .mockResolvedValueOnce(favoritePage(2, [unknownResource], false));

    const result = await collectReadonlyRemoteList(
      reader({ listFavoriteItems }),
      { kind: "favorite_folder", mediaId: 1001, maxPages: 5 },
    );

    expect(listFavoriteItems.mock.calls).toEqual([
      [{ mediaId: 1001, page: 1 }],
      [{ mediaId: 1001, page: 2 }],
    ]);
    expect(result.pages.map((page) => page.page)).toEqual([1, 2]);
    expect(result.items).toEqual([favoriteVideo, unavailableAudio, unknownResource]);
    expect(result.failure).toBeNull();
  });

  it("collects season pages using totalItems and pageSize", async () => {
    const secondVideo = { ...collectionVideo, aid: 202, bvid: "BV1season002" };
    const thirdVideo = { ...collectionVideo, aid: 203, bvid: "BV1season003" };
    const listSeasonItems = vi
      .fn()
      .mockResolvedValueOnce(collectionPage(1, [collectionVideo, secondVideo]))
      .mockResolvedValueOnce(collectionPage(2, [thirdVideo]));

    const result = await collectReadonlyRemoteList(
      reader({ listSeasonItems }),
      {
        kind: "uploader_season",
        uploaderMid: 42,
        seasonId: 2001,
        maxPages: 4,
      },
    );

    expect(listSeasonItems.mock.calls).toEqual([
      [{ uploaderMid: 42, seasonId: 2001, page: 1 }],
      [{ uploaderMid: 42, seasonId: 2001, page: 2 }],
    ]);
    expect(result.items).toEqual([collectionVideo, secondVideo, thirdVideo]);
    expect(result.failure).toBeNull();
  });

  it("accepts an empty terminal page", async () => {
    const listFavoriteItems = vi
      .fn()
      .mockResolvedValueOnce(favoritePage(1, [favoriteVideo], true))
      .mockResolvedValueOnce(favoritePage(2, [], false));

    const result = await collectReadonlyRemoteList(
      reader({ listFavoriteItems }),
      { kind: "favorite_folder", mediaId: 1001, maxPages: 3 },
    );

    expect(result.pages.map((page) => page.page)).toEqual([1, 2]);
    expect(result.items).toEqual([favoriteVideo]);
    expect(result.failure).toBeNull();
  });

  it("returns a typed failure without accepting a page for another favorite folder", async () => {
    const listFavoriteItems = vi.fn().mockResolvedValue(
      favoritePage(1, [favoriteVideo], false, {
        folder: {
          mediaId: 9999,
          ownerMid: 42,
          title: "Wrong folder",
          coverUrl: "",
          description: "",
        },
      }),
    );

    const result = await collectReadonlyRemoteList(
      reader({ listFavoriteItems }),
      { kind: "favorite_folder", mediaId: 1001, maxPages: 2 },
    );

    expect(result.pages).toEqual([]);
    expect(result.items).toEqual([]);
    expect(result.failure).toEqual({
      kind: "remote_list_identity_mismatch",
      requestedPage: 1,
      expectedIdentity: { kind: "favorite_folder", mediaId: 1001 },
      actualIdentity: { kind: "favorite_folder", mediaId: 9999 },
    });
  });

  it("detects a repeated response page instead of entering a loop", async () => {
    const listFavoriteItems = vi
      .fn()
      .mockResolvedValueOnce(favoritePage(1, [favoriteVideo], true))
      .mockResolvedValueOnce(favoritePage(1, [unknownResource], true));

    const result = await collectReadonlyRemoteList(
      reader({ listFavoriteItems }),
      { kind: "favorite_folder", mediaId: 1001, maxPages: 5 },
    );

    expect(result.pages.map((page) => page.page)).toEqual([1]);
    expect(result.items).toEqual([favoriteVideo]);
    expect(result.failure).toEqual({
      kind: "remote_page_sequence_violation",
      requestedPage: 2,
      actualPage: 1,
      reason: "repeated_page",
    });
    expect(listFavoriteItems).toHaveBeenCalledTimes(2);
  });

  it("stops with a typed cap failure after preserving every allowed page", async () => {
    const listFavoriteItems = vi
      .fn()
      .mockResolvedValueOnce(favoritePage(1, [favoriteVideo], true))
      .mockResolvedValueOnce(favoritePage(2, [unknownResource], true));

    const result = await collectReadonlyRemoteList(
      reader({ listFavoriteItems }),
      { kind: "favorite_folder", mediaId: 1001, maxPages: 2 },
    );

    expect(result.pages.map((page) => page.page)).toEqual([1, 2]);
    expect(result.items).toEqual([favoriteVideo, unknownResource]);
    expect(result.failure).toEqual({
      kind: "remote_page_cap_exceeded",
      maxPages: 2,
      nextPage: 3,
    });
    expect(listFavoriteItems).toHaveBeenCalledTimes(2);
  });

  it("keeps the first page when the second page request fails", async () => {
    const remoteError = new Error("synthetic remote failure");
    const listFavoriteItems = vi
      .fn()
      .mockResolvedValueOnce(favoritePage(1, [favoriteVideo], true))
      .mockRejectedValueOnce(remoteError);

    const result = await collectReadonlyRemoteList(
      reader({ listFavoriteItems }),
      { kind: "favorite_folder", mediaId: 1001, maxPages: 4 },
    );

    expect(result.pages.map((page) => page.page)).toEqual([1]);
    expect(result.items).toEqual([favoriteVideo]);
    expect(result.failure).toEqual({
      kind: "remote_page_request_failed",
      requestedPage: 2,
      error: remoteError,
    });
  });

  it("rejects an empty page that claims another page exists", async () => {
    const listFavoriteItems = vi.fn().mockResolvedValue(favoritePage(1, [], true));

    const result = await collectReadonlyRemoteList(
      reader({ listFavoriteItems }),
      { kind: "favorite_folder", mediaId: 1001, maxPages: 4 },
    );

    expect(result.pages.map((page) => page.page)).toEqual([1]);
    expect(result.failure).toEqual({
      kind: "empty_remote_page_with_more_expected",
      page: 1,
    });
  });
});
