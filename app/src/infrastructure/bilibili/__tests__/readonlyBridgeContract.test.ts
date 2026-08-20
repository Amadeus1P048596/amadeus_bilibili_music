import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { bilibiliBridge, isBilibiliError } from "../bridge";
import { BilibiliBridgeContractError } from "../guards";

const favoriteFoldersPayload = {
  source: "bilibili_favorites_readonly",
  ownerMid: 42,
  totalCount: 1,
  items: [
    {
      mediaId: 1001,
      fid: 10,
      ownerMid: 42,
      title: "Fixture favorites",
      mediaCount: 2,
    },
  ],
};

const favoriteItemsPayload = {
  source: "bilibili_favorites_readonly",
  folder: {
    mediaId: 1001,
    ownerMid: 42,
    title: "Fixture favorites",
    coverUrl: "https://example.invalid/favorite.jpg",
    description: "Synthetic fixture",
  },
  page: 1,
  pageSize: 20,
  totalItems: 1,
  hasMore: false,
  items: [
    {
      resourceId: 101,
      resourceTypeCode: 2,
      resourceKind: "video",
      bvid: "BV1fixture01",
      title: "Fixture video",
      coverUrl: "https://example.invalid/video.jpg",
      description: "Synthetic fixture",
      durationSeconds: 180,
      uploader: { mid: 7, name: "Fixture UP", avatarUrl: "" },
      publishedAt: 1_700_000_000,
      addedAt: 1_700_000_100,
      availability: "available",
      remoteAttribute: 0,
      parts: { knownPageCount: 2, firstCid: 7001 },
    },
  ],
};

const collectionCatalogPayload = {
  source: "bilibili_collections_readonly",
  uploaderMid: 42,
  page: 1,
  pageSize: 20,
  reportedTotal: 1,
  items: [
    {
      seasonId: 2001,
      uploaderMid: 42,
      title: "Fixture season",
      description: "Synthetic fixture",
      coverUrl: "https://example.invalid/season.jpg",
      publishedAt: 1_700_000_000,
      totalItems: 1,
    },
  ],
};

const collectionItemsPayload = {
  source: "bilibili_collections_readonly",
  collection: collectionCatalogPayload.items[0],
  page: 1,
  pageSize: 30,
  totalItems: 1,
  items: [
    {
      aid: 201,
      bvid: "BV1fixture02",
      title: "Fixture season video",
      coverUrl: "https://example.invalid/archive.jpg",
      durationSeconds: 240,
      publishedAt: 1_700_000_100,
      availability: "available",
      remoteState: 0,
      parts: { knownPageCount: null, firstCid: null },
    },
  ],
};

const videoOwnerPayload = {
  bvid: "BV1fixtureOwner",
  owner: {
    mid: 42,
    name: "Fixture uploader",
    avatarUrl: "https://example.invalid/uploader.jpg",
  },
};

const accountProfilePayload = {
  mid: 42,
  name: "Fixture account",
  avatarUrl: "https://i0.hdslb.com/fixture.jpg",
};

const uploaderVideosPayload = {
  uploaderMid: 42,
  page: 2,
  pageSize: 30,
  totalItems: 31,
  totalPages: 2,
  items: [{
    bvid: "BV1fixtureUpload",
    aid: 301,
    title: "Fixture upload",
    uploaderName: "Fixture account",
    uploaderMid: 42,
    durationText: "03:00",
    coverUrl: "https://i0.hdslb.com/upload.jpg",
    description: "Synthetic fixture",
    publishedAt: 1_700_000_200,
  }],
};

describe("Bilibili readonly list bridge contract", () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it("uses the exact Rust command names and camelCase arguments", async () => {
    invoke
      .mockResolvedValueOnce(favoriteFoldersPayload)
      .mockResolvedValueOnce({ ...favoriteItemsPayload, page: 2 })
      .mockResolvedValueOnce({ ...collectionCatalogPayload, page: 3 })
      .mockResolvedValueOnce({ ...collectionItemsPayload, page: 4 });

    await bilibiliBridge.listFavoriteFolders();
    await bilibiliBridge.listFavoriteItems({ mediaId: 1001, page: 2 });
    await bilibiliBridge.listUploaderCollections({ uploaderMid: 42, page: 3 });
    await bilibiliBridge.listCollectionItems({
      uploaderMid: 42,
      seasonId: 2001,
      page: 4,
    });

    expect(invoke.mock.calls).toEqual([
      ["bilibili_list_favorite_folders"],
      ["bilibili_list_favorite_items", { mediaId: 1001, page: 2 }],
      ["bilibili_list_uploader_collections", { uploaderMid: 42, page: 3 }],
      [
        "bilibili_list_collection_items",
        { uploaderMid: 42, seasonId: 2001, page: 4 },
      ],
    ]);
  });

  it("reads a video owner through the exact command and validates request identity", async () => {
    invoke.mockResolvedValue(videoOwnerPayload);

    await expect(
      bilibiliBridge.getVideoOwner({ bvid: "BV1fixtureOwner" }),
    ).resolves.toEqual(videoOwnerPayload);
    expect(invoke).toHaveBeenCalledWith("bilibili_get_video_owner", {
      bvid: "BV1fixtureOwner",
    });

    invoke.mockResolvedValue({ ...videoOwnerPayload, bvid: "BV1different" });
    await expect(
      bilibiliBridge.getVideoOwner({ bvid: "BV1fixtureOwner" }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
  });

  it("reads the authenticated account and uploader videos through exact commands", async () => {
    invoke
      .mockResolvedValueOnce(accountProfilePayload)
      .mockResolvedValueOnce(uploaderVideosPayload);

    await expect(bilibiliBridge.getAccountProfile()).resolves.toEqual(accountProfilePayload);
    await expect(
      bilibiliBridge.listUploaderVideos({ uploaderMid: 42, page: 2 }),
    ).resolves.toEqual(uploaderVideosPayload);
    expect(invoke.mock.calls).toEqual([
      ["bilibili_account_profile"],
      ["bilibili_list_uploader_videos", { uploaderMid: 42, page: 2 }],
    ]);
  });

  it("rejects malformed account data and mismatched uploader pages", async () => {
    invoke.mockResolvedValueOnce({ ...accountProfilePayload, mid: 0 });
    await expect(bilibiliBridge.getAccountProfile()).rejects.toBeInstanceOf(
      BilibiliBridgeContractError,
    );

    invoke.mockResolvedValueOnce({ ...uploaderVideosPayload, uploaderMid: 99 });
    await expect(
      bilibiliBridge.listUploaderVideos({ uploaderMid: 42, page: 2 }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
  });

  it("rejects an invalid or non-exact video owner payload", async () => {
    invoke.mockResolvedValue({
      ...videoOwnerPayload,
      owner: { ...videoOwnerPayload.owner, mid: 0 },
    });
    await expect(
      bilibiliBridge.getVideoOwner({ bvid: "BV1fixtureOwner" }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);

    invoke.mockResolvedValue({
      ...videoOwnerPayload,
      owner: { ...videoOwnerPayload.owner, name: "   " },
    });
    await expect(
      bilibiliBridge.getVideoOwner({ bvid: "BV1fixtureOwner" }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);

    invoke.mockResolvedValue({ ...videoOwnerPayload, unexpected: true });
    await expect(
      bilibiliBridge.getVideoOwner({ bvid: "BV1fixtureOwner" }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
  });

  it("rejects a malformed favorite payload at the IPC boundary", async () => {
    invoke.mockResolvedValue({
      ...favoriteItemsPayload,
      items: [{ ...favoriteItemsPayload.items[0], parts: { firstCid: "7001" } }],
    });

    await expect(
      bilibiliBridge.listFavoriteItems({ mediaId: 1001, page: 1 }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
  });

  it("rejects an unsafe integer before it can become a local identity", async () => {
    invoke.mockResolvedValue({
      ...collectionCatalogPayload,
      uploaderMid: Number.MAX_SAFE_INTEGER + 1,
    });

    await expect(
      bilibiliBridge.listUploaderCollections({ uploaderMid: 42, page: 1 }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
  });

  it("accepts the Rust authentication-required error shape", () => {
    expect(
      isBilibiliError({
        kind: "authentication_required",
        capability: "favorite_folders",
        message: "A valid Bilibili login session is required",
      }),
    ).toBe(true);
  });
});
