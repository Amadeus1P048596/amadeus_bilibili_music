import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { nativePlaybackBridge } from "../nativePlayback";

describe("native playback bridge", () => {
  beforeEach(() => invoke.mockReset());

  it("loads only an explicit current loopback track request", async () => {
    invoke.mockResolvedValue({ phase: "waiting" });

    await nativePlaybackBridge.loadCurrent({
      trackKey: "bilibili:BV1:1",
      streamUrl: "http://127.0.0.1:3210/audio/current",
      autoplay: true,
    });

    expect(invoke).toHaveBeenCalledWith("native_player_load_current", {
      request: {
        trackKey: "bilibili:BV1:1",
        streamUrl: "http://127.0.0.1:3210/audio/current",
        autoplay: true,
      },
    });
  });

  it("keeps the prepared stream session identity beside the next track", async () => {
    invoke.mockResolvedValue({ phase: "loaded" });

    await nativePlaybackBridge.prepareNext({
      trackKey: "bilibili:BV2:2",
      streamUrl: "http://127.0.0.1:3210/audio/prepared",
      streamSessionId: "prepared-session",
    });

    expect(invoke).toHaveBeenCalledWith("native_player_prepare_next", {
      request: {
        trackKey: "bilibili:BV2:2",
        streamUrl: "http://127.0.0.1:3210/audio/prepared",
        streamSessionId: "prepared-session",
      },
    });
  });

  it("forwards the optional prepared start position", async () => {
    invoke.mockResolvedValue({ phase: "loaded" });

    await nativePlaybackBridge.prepareNext({
      trackKey: "bilibili:BV2:2",
      streamUrl: "http://127.0.0.1:3210/audio/prepared",
      streamSessionId: "prepared-session",
      startSeconds: 42.25,
    });

    expect(invoke).toHaveBeenCalledWith("native_player_prepare_next", {
      request: expect.objectContaining({ startSeconds: 42.25 }),
    });
  });

  it("seeks through the stable native player command", async () => {
    invoke.mockResolvedValue({ phase: "paused" });

    await nativePlaybackBridge.seek(42.5);

    expect(invoke).toHaveBeenCalledWith("native_player_seek", { seconds: 42.5 });
  });

  it("exposes continuous and bit-perfect as distinct output policies", async () => {
    invoke.mockResolvedValue({ phase: "paused" });

    await nativePlaybackBridge.setOutputPolicy("bit_perfect");

    expect(invoke).toHaveBeenCalledWith("native_player_set_output_policy", {
      policy: "bit_perfect",
    });
  });
});
