import { describe, expect, it } from "vitest";
import { refreshSavedVideoAlbumParts, type SavedAlbum } from "../savedAlbum";

const dimension = { width: 1920, height: 1080, rotate: 0 };
const album: SavedAlbum = {
  id: "video:BV-album", source: { kind: "video", bvid: "BV-album", aid: 1 },
  title: "合集", uploaderName: "UP", uploaderMid: 2,
  coverUrl: "", description: "", publishedAt: 0, savedAt: "2026-08-01T00:00:00Z",
  lastCheckedAt: "2026-08-01T00:00:00Z", sections: [{ id: "video", title: "歌曲" }],
  parts: [
    { bvid: "BV-album", aid: 1, cid: "1", pageNumber: 1, title: "旧标题", videoTitle: "合集", uploaderName: "UP", uploaderMid: 2, durationSeconds: 120, coverUrl: "", description: "", publishedAt: 0, sectionId: "video", availability: "available", dimension },
    { bvid: "BV-album", aid: 1, cid: "2", pageNumber: 2, title: "被移除", videoTitle: "合集", uploaderName: "UP", uploaderMid: 2, durationSeconds: 130, coverUrl: "", description: "", publishedAt: 0, sectionId: "video", availability: "available", dimension },
  ],
};

describe("saved album", () => {
  it("updates remote order and titles, adds new parts, and retains removed parts unavailable", () => {
    const result = refreshSavedVideoAlbumParts(album, [
      { cid: 3, page: 1, part: "新增", durationSeconds: 140, dimension },
      { cid: 1, page: 2, part: "新标题", durationSeconds: 121, dimension },
    ], "2026-08-17T00:00:00Z");
    expect(result.addedPartCount).toBe(1);
    expect(result.album.parts.map(({ cid, title, availability }) => ({ cid, title, availability }))).toEqual([
      { cid: "3", title: "新增", availability: "available" },
      { cid: "1", title: "新标题", availability: "available" },
      { cid: "2", title: "被移除", availability: "unavailable" },
    ]);
  });
});
