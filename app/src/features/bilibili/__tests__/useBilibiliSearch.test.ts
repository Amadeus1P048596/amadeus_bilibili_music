import { describe, expect, it, vi } from "vitest";

import type {
  SearchPage,
  UploaderSearchItem,
  VideoSearchItem,
} from "../../../infrastructure/bilibili";
import {
  InvalidBilibiliSearchPageError,
  initialSearchMachineState,
  reduceSearchMachineState,
  requestBilibiliSearchPage,
  type BilibiliSearchGateway,
} from "../useBilibiliSearch";

const videoPage = page<VideoSearchItem>(3);
const uploaderPage = page<UploaderSearchItem>(2);

describe("Bilibili search pagination service", () => {
  it("forwards an explicit page to the matching search capability", async () => {
    const gateway = searchGateway();
    vi.mocked(gateway.searchVideos).mockResolvedValue(videoPage);
    vi.mocked(gateway.searchUploaders).mockResolvedValue(uploaderPage);

    await expect(
      requestBilibiliSearchPage(gateway, {
        query: "future gadget",
        type: "video",
        page: 3,
      }),
    ).resolves.toEqual({ type: "video", page: videoPage });
    expect(gateway.searchVideos).toHaveBeenCalledWith({
      keyword: "future gadget",
      page: 3,
    });
    expect(gateway.searchUploaders).not.toHaveBeenCalled();
  });

  it("rejects non-positive or unsafe pages before calling the gateway", async () => {
    const gateway = searchGateway();

    await expect(
      requestBilibiliSearchPage(gateway, {
        query: "amadeus",
        type: "uploader",
        page: 0,
      }),
    ).rejects.toBeInstanceOf(InvalidBilibiliSearchPageError);
    expect(gateway.searchVideos).not.toHaveBeenCalled();
    expect(gateway.searchUploaders).not.toHaveBeenCalled();
  });
});

describe("Bilibili search generation state", () => {
  it("ignores an older response after a newer page request starts", () => {
    const first = reduceSearchMachineState(initialSearchMachineState, {
      kind: "request_started",
      requestId: 1,
      type: "video",
      query: "amadeus",
      page: 1,
    });
    const second = reduceSearchMachineState(first, {
      kind: "request_started",
      requestId: 2,
      type: "video",
      query: "amadeus",
      page: 2,
    });
    const stale = reduceSearchMachineState(second, {
      kind: "request_succeeded",
      requestId: 1,
      query: "amadeus",
      result: { type: "video", page: page<VideoSearchItem>(1) },
    });

    expect(stale).toBe(second);
    expect(stale.view).toEqual({
      phase: "loading",
      type: "video",
      query: "amadeus",
      page: 2,
    });
  });

  it("retains the requested page in typed error state for an exact retry", () => {
    const loading = reduceSearchMachineState(initialSearchMachineState, {
      kind: "request_started",
      requestId: 7,
      type: "uploader",
      query: "lab member",
      page: 4,
    });
    const error = {
      title: "当前能力暂不可用",
      detail: "UP 主搜索暂不可用",
      action: "稍后重试",
    };

    expect(
      reduceSearchMachineState(loading, {
        kind: "request_failed",
        requestId: 7,
        type: "uploader",
        query: "lab member",
        page: 4,
        error,
      }).view,
    ).toEqual({
      phase: "error",
      type: "uploader",
      query: "lab member",
      page: 4,
      error,
    });
  });
});

function searchGateway(): BilibiliSearchGateway {
  return {
    searchVideos: vi.fn(),
    searchUploaders: vi.fn(),
  };
}

function page<TItem>(currentPage: number): SearchPage<TItem> {
  return {
    source: "bilibili",
    page: currentPage,
    pageSize: 20,
    totalResults: 100,
    totalPages: 5,
    items: [],
  };
}
