import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { bilibiliBridge } from "../bridge";

describe("prepared audio bridge", () => {
  beforeEach(() => invoke.mockReset());

  it("resolves a prepared Bilibili audio session separately from current playback", async () => {
    invoke.mockResolvedValue({ sessionId: "prepared-session", playback: { streams: [] } });

    await bilibiliBridge.prepareAudio({ bvid: "BV1prepared", cid: 42 });

    expect(invoke).toHaveBeenCalledWith("bilibili_prepare_audio", {
      bvid: "BV1prepared",
      cid: 42,
    });
  });

  it("promotes or clears only the prepared session", async () => {
    invoke.mockResolvedValueOnce(true).mockResolvedValueOnce(true);

    await bilibiliBridge.promotePreparedAudio("prepared-session");
    await bilibiliBridge.clearPreparedAudio();

    expect(invoke).toHaveBeenNthCalledWith(1, "bilibili_promote_prepared_audio", {
      sessionId: "prepared-session",
    });
    expect(invoke).toHaveBeenNthCalledWith(2, "bilibili_clear_prepared_audio");
  });
});
