// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VideoSearchItem } from "../../../infrastructure/bilibili";
import { useVideoSearchClassification } from "../useVideoSearchClassification";

const boundary = vi.hoisted(() => ({ getVideoContext: vi.fn() }));

vi.mock("../../../infrastructure/bilibili", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../infrastructure/bilibili")>();
  return {
    ...original,
    bilibiliBridge: {
      ...original.bilibiliBridge,
      getVideoContext: boundary.getVideoContext,
    },
  };
});

const videos: readonly VideoSearchItem[] = [
  { bvid: "BV-song", aid: 1, title: "单曲", uploaderName: "UP", uploaderMid: 1, durationText: "02:00", coverUrl: "", description: "", publishedAt: 0 },
  { bvid: "BV-album", aid: 2, title: "合集", uploaderName: "UP", uploaderMid: 1, durationText: "04:00", coverUrl: "", description: "", publishedAt: 0 },
];

const dimension = { width: 1920, height: 1080, rotate: 0 };

describe("useVideoSearchClassification", () => {
  beforeEach(() => {
    boundary.getVideoContext.mockReset().mockImplementation(async ({ bvid }) => {
      if (bvid === "BV-album") throw new Error("synthetic request failure");
      return { video: videos.find((video) => video.bvid === bvid)!, pages: [{ cid: 11, page: 1, part: "P1", durationSeconds: 120, dimension }], season: null };
    });
  });

  afterEach(cleanup);

  it("publishes successful rows progressively and retries only a failed video", async () => {
    const { result } = renderHook(() => useVideoSearchClassification({
      query: "水星记",
      page: 1,
      videos,
    }));

    await waitFor(() => expect(result.current.state.completedCount).toBe(2));
    expect(result.current.state.songs).toHaveLength(1);
    expect(result.current.state.failedVideos.map(({ bvid }) => bvid)).toEqual(["BV-album"]);

    boundary.getVideoContext.mockImplementation(async ({ bvid }) => ({
      video: videos.find((video) => video.bvid === bvid)!,
      pages: [
        { cid: 21, page: 1, part: "晴天", durationSeconds: 120, dimension },
        { cid: 22, page: 2, part: "水星记", durationSeconds: 180, dimension },
      ], season: null,
    }));
    await act(async () => result.current.retry(videos[1]));
    await waitFor(() => expect(result.current.state.failedVideos).toEqual([]));
    expect(result.current.state.albums).toHaveLength(1);
    expect(result.current.state.songs.map(({ page }) => page.cid)).toEqual([11, 22]);
    expect(boundary.getVideoContext).toHaveBeenCalledTimes(3);
  });
});
