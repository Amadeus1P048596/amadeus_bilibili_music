import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { bilibiliBridge, isBilibiliError } from "../bridge";
import { BilibiliBridgeContractError } from "../guards";

describe("Bilibili interaction bridge contract", () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it("uses exact Rust command names and camelCase arguments", async () => {
    invoke
      .mockResolvedValueOnce({ bvid: "BV1fixture01", liked: false })
      .mockResolvedValueOnce({
        bvid: "BV1fixture01",
        requestedMultiply: 2,
        requestedLike: true,
        likeApplied: true,
      })
      .mockResolvedValueOnce({ uploaderMid: 42, following: true });

    await bilibiliBridge.setVideoLike({ bvid: "BV1fixture01", liked: false });
    await bilibiliBridge.coinVideo({
      bvid: "BV1fixture01",
      multiply: 2,
      alsoLike: true,
    });
    await bilibiliBridge.setUploaderFollow({
      uploaderMid: 42,
      following: true,
    });

    expect(invoke.mock.calls).toEqual([
      ["bilibili_set_video_like", { bvid: "BV1fixture01", liked: false }],
      [
        "bilibili_coin_video",
        { bvid: "BV1fixture01", multiply: 2, alsoLike: true },
      ],
      [
        "bilibili_set_uploader_follow",
        { uploaderMid: 42, following: true },
      ],
    ]);
  });

  it("rejects a response whose desired state does not match the request", async () => {
    invoke.mockResolvedValue({ bvid: "BV1fixture01", liked: false });

    await expect(
      bilibiliBridge.setVideoLike({ bvid: "BV1fixture01", liked: true }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
  });

  it("rejects malformed coin counts and unsafe uploader identities", async () => {
    invoke
      .mockResolvedValueOnce({
        bvid: "BV1fixture01",
        requestedMultiply: 3,
        requestedLike: false,
        likeApplied: false,
      })
      .mockResolvedValueOnce({
        uploaderMid: Number.MAX_SAFE_INTEGER + 1,
        following: true,
      });

    await expect(
      bilibiliBridge.coinVideo({
        bvid: "BV1fixture01",
        multiply: 1,
        alsoLike: false,
      }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
    await expect(
      bilibiliBridge.setUploaderFollow({ uploaderMid: 42, following: true }),
    ).rejects.toBeInstanceOf(BilibiliBridgeContractError);
  });

  it("rejects an unexpected secret field at the IPC boundary", async () => {
    const marker = "must-not-cross-ipc";
    invoke.mockResolvedValue({
      bvid: "BV1fixture01",
      liked: true,
      csrf: marker,
    });

    let captured: unknown;
    try {
      await bilibiliBridge.setVideoLike({ bvid: "BV1fixture01", liked: true });
    } catch (error) {
      captured = error;
    }

    expect(captured).toBeInstanceOf(BilibiliBridgeContractError);
    expect((captured as Error).message).not.toContain(marker);
  });

  it("accepts only the Rust CSRF error categories", () => {
    expect(
      isBilibiliError({
        kind: "csrf",
        capability: "video_like",
        reason: "missing",
        message: "The session did not contain bili_jct",
      }),
    ).toBe(true);
    expect(
      isBilibiliError({
        kind: "csrf",
        capability: "video_coin",
        reason: "rejected",
        message: "Bilibili rejected the CSRF token",
      }),
    ).toBe(true);
    expect(
      isBilibiliError({
        kind: "csrf",
        capability: "video_like",
        reason: "expired_and_refreshed",
        message: "unexpected category",
      }),
    ).toBe(false);
  });
});
