import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { bilibiliBridge } from "../bridge";
import { BilibiliBridgeContractError } from "../guards";

const payload = {
  items: [{
    bvid: "BV1musicRank1",
    aid: 101,
    title: "热门音乐",
    uploaderName: "热门 UP",
    uploaderMid: 201,
    durationText: "04:05",
    coverUrl: "https://i1.hdslb.com/music.jpg",
    description: "",
    publishedAt: 1_760_000_000,
  }],
};

describe("music ranking bridge contract", () => {
  beforeEach(() => invoke.mockReset());

  it("invokes the public ranking command and validates every video", async () => {
    invoke.mockResolvedValue(payload);
    await expect(bilibiliBridge.getMusicRanking()).resolves.toEqual(payload);
    expect(invoke).toHaveBeenCalledWith("bilibili_music_ranking");
  });

  it("rejects empty or extended payloads", async () => {
    invoke.mockResolvedValue({ items: [], secret: "must-not-cross" });
    await expect(bilibiliBridge.getMusicRanking()).rejects.toBeInstanceOf(
      BilibiliBridgeContractError,
    );
  });
});
