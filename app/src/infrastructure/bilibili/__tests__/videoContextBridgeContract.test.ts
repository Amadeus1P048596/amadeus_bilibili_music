import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { bilibiliBridge } from "../bridge";

const page = { cid: 11, page: 1, part: "歌", durationSeconds: 120, dimension: { width: 1920, height: 1080, rotate: 0 } };
const video = { bvid: "BV1", aid: 1, title: "歌", uploaderName: "UP", uploaderMid: 2, durationText: "02:00", coverUrl: "https://i0.hdslb.com/a.jpg", description: "", publishedAt: 1 };

describe("video context bridge", () => {
  beforeEach(() => invoke.mockReset());

  it("returns a strict UGC season hierarchy", async () => {
    invoke.mockResolvedValue({ video, pages: [page], season: { id: 3, title: "专辑", coverUrl: "", description: "", ownerMid: 2, sections: [{ id: 4, title: "正片", episodes: [{ id: 5, bvid: "BV2", aid: 6, title: "另一首", uploader: { mid: 2, name: "UP", avatarUrl: "" }, coverUrl: "", description: "", publishedAt: 1, pages: [{ ...page, cid: 12 }] }] }] } });
    const result = await bilibiliBridge.getVideoContext({ bvid: "BV1" });
    expect(invoke).toHaveBeenCalledWith("bilibili_get_video_context", { bvid: "BV1" });
    expect(result.season?.sections[0].episodes[0].pages[0].cid).toBe(12);
  });

  it("rejects a mismatched root video", async () => {
    invoke.mockResolvedValue({ video: { ...video, bvid: "OTHER" }, pages: [page], season: null });
    await expect(bilibiliBridge.getVideoContext({ bvid: "BV1" })).rejects.toMatchObject({ name: "BilibiliBridgeContractError" });
  });
});
