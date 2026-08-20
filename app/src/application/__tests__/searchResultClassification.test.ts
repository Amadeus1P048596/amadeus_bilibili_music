import { describe, expect, it } from "vitest";
import type { VideoPage, VideoSearchItem } from "../../infrastructure/bilibili";
import {
  classifyVideoSearchResult,
  composeBilibiliTrackTitle,
} from "../searchResultClassification";

const video: VideoSearchItem = {
  bvid: "BV-album",
  aid: 1,
  title: "现场音乐合集",
  uploaderName: "歌手",
  uploaderMid: 2,
  durationText: "20:00",
  coverUrl: "",
  description: "",
  publishedAt: 0,
};

function page(pageNumber: number, part: string): VideoPage {
  return {
    cid: 100 + pageNumber,
    page: pageNumber,
    part,
    durationSeconds: 120 + pageNumber,
    dimension: { width: 1920, height: 1080, rotate: 0 },
  };
}

describe("search result classification", () => {
  it("keeps a single-part video as one song", () => {
    const result = classifyVideoSearchResult(video, [page(1, "P1")], "不相关");
    expect(result.album).toBeNull();
    expect(result.songs).toHaveLength(1);
    expect(result.songs[0].displayTitle).toBe("现场音乐合集");
  });

  it("keeps a multi-part video as an album and exposes only query-matched songs", () => {
    const pages = [page(1, "晴天"), page(2, "水星记"), page(3, "水星记 Live")];
    const result = classifyVideoSearchResult(video, pages, "水星记");
    expect(result.album?.pages).toEqual(pages);
    expect(result.album?.totalDurationSeconds).toBe(366);
    expect(result.songs.map(({ page: item }) => item.cid)).toEqual([102]);
    expect(result.songs[0].displayTitle).toBe("现场音乐合集 · 水星记");
  });

  it("falls back to contains matches only when there is no exact part match", () => {
    const result = classifyVideoSearchResult(
      video,
      [page(1, "水星记 Live"), page(2, "水星记 翻唱")],
      "水星记",
    );
    expect(result.songs).toHaveLength(2);
  });

  it("does not guess P1 when no multi-part title matches", () => {
    const result = classifyVideoSearchResult(
      video,
      [page(1, "晴天"), page(2, "后来")],
      "水星记",
    );
    expect(result.songs).toEqual([]);
    expect(result.album).not.toBeNull();
  });

  it("deduplicates repeated display titles", () => {
    expect(composeBilibiliTrackTitle("水星记", "水星记", 1)).toBe("水星记");
    expect(composeBilibiliTrackTitle("水星记", "P1", 1)).toBe("水星记");
    expect(composeBilibiliTrackTitle("合集", "水星记", 2)).toBe("合集 · 水星记");
  });
});
