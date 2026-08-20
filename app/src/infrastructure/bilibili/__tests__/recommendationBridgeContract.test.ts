import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { bilibiliBridge } from "../bridge";
import { BilibiliBridgeContractError } from "../guards";

const payload = {
  retrievalSource: "bilibili_related_video",
  seedBvid: "BV1seed0001",
  items: [
    {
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
    },
  ],
};

describe("Bilibili recommendation bridge contract", () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it("uses the exact related-video command and seed argument", async () => {
    invoke.mockResolvedValue(payload);

    await expect(
      bilibiliBridge.relatedVideos({ seedBvid: "BV1seed0001" }),
    ).resolves.toEqual(payload);
    expect(invoke).toHaveBeenCalledWith("bilibili_related_videos", {
      seedBvid: "BV1seed0001",
    });
  });

  it("rejects a candidate with a different seed or uncontracted cid", async () => {
    invoke
      .mockResolvedValueOnce({
        ...payload,
        items: [{ ...payload.items[0], seedBvid: "BV1otherSeed" }],
      })
      .mockResolvedValueOnce({
        ...payload,
        items: [{ ...payload.items[0], cid: 999999 }],
      });

    await expect(
      bilibiliBridge.relatedVideos({ seedBvid: "BV1seed0001" }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
    await expect(
      bilibiliBridge.relatedVideos({ seedBvid: "BV1seed0001" }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
  });

  it("rejects missing uploader identity and malformed availability", async () => {
    invoke
      .mockResolvedValueOnce({
        ...payload,
        items: [{ ...payload.items[0], uploaderMid: 0 }],
      })
      .mockResolvedValueOnce({
        ...payload,
        items: [{ ...payload.items[0], availability: "deleted" }],
      });

    await expect(
      bilibiliBridge.relatedVideos({ seedBvid: "BV1seed0001" }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
    await expect(
      bilibiliBridge.relatedVideos({ seedBvid: "BV1seed0001" }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
  });
});
