import { describe, expect, it, vi } from "vitest";

import {
  VIDEO_PART_AUTO_SKIP_DELAY_MILLIS,
  VideoPartAutoSkipController,
  videoPartAutoSkipShouldStop,
} from "../videoPartAutoSkipController";

describe("video part auto skip controller", () => {
  it("stops after the third failed track", () => {
    expect(videoPartAutoSkipShouldStop(0)).toBe(false);
    expect(videoPartAutoSkipShouldStop(1)).toBe(false);
    expect(videoPartAutoSkipShouldStop(2)).toBe(false);
    expect(videoPartAutoSkipShouldStop(3)).toBe(true);
    expect(videoPartAutoSkipShouldStop(4)).toBe(true);
  });

  it("continues only after the configured three-second delay", async () => {
    vi.useFakeTimers();
    const controller = new VideoPartAutoSkipController();
    const result = controller.wait();

    await vi.advanceTimersByTimeAsync(VIDEO_PART_AUTO_SKIP_DELAY_MILLIS - 1);
    expect(controller.isWaiting).toBe(true);
    await vi.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toBe(true);
    expect(controller.isWaiting).toBe(false);
    vi.useRealTimers();
  });

  it("resolves the wait as cancelled and prevents the timer callback", async () => {
    vi.useFakeTimers();
    const controller = new VideoPartAutoSkipController();
    const result = controller.wait();

    expect(controller.cancel()).toBe(true);
    await expect(result).resolves.toBe(false);
    await vi.runAllTimersAsync();
    expect(controller.isWaiting).toBe(false);
    vi.useRealTimers();
  });
});
