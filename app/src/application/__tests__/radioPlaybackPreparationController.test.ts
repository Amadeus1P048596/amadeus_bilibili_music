import { describe, expect, it, vi } from "vitest";

import {
  RadioPlaybackPreparationController,
  type RadioPreparationErrorKind,
} from "../radioPlaybackPreparationController";

const classify = (error: unknown): RadioPreparationErrorKind =>
  error instanceof Error && error.message === "request"
    ? "request_failed"
    : error instanceof Error && error.message === "cancelled"
      ? "cancelled"
      : "contract_error";

describe("RadioPlaybackPreparationController", () => {
  it("keeps exactly one selected candidate and retries request failures twice", async () => {
    const selectTrack = vi.fn(() => "track-1");
    const prepare = vi.fn()
      .mockRejectedValueOnce(new Error("request"))
      .mockRejectedValueOnce(new Error("request"))
      .mockResolvedValueOnce("stream-1");
    const controller = new RadioPlaybackPreparationController<string, string>();

    const result = await controller.prepareNext({
      selectTrack,
      prepare,
      classifyError: classify,
    });

    expect(result).toEqual({
      kind: "prepared",
      track: "track-1",
      prepared: "stream-1",
      attempts: 3,
    });
    expect(selectTrack).toHaveBeenCalledTimes(1);
    expect(prepare).toHaveBeenCalledTimes(3);
    expect(controller.takePrepared()).toEqual({
      track: "track-1",
      prepared: "stream-1",
    });
    expect(controller.takePrepared()).toBeNull();
  });

  it("pauses after exhausted request retries and manually retries the same candidate", async () => {
    const selectTrack = vi.fn(() => "track-1");
    const prepare = vi.fn().mockRejectedValue(new Error("request"));
    const controller = new RadioPlaybackPreparationController<string, string>();

    const exhausted = await controller.prepareNext({
      selectTrack,
      prepare,
      classifyError: classify,
    });
    expect(exhausted.kind).toBe("paused");
    expect(prepare).toHaveBeenCalledTimes(3);

    prepare.mockReset();
    prepare.mockResolvedValue("stream-after-manual-retry");
    const retried = await controller.retryPaused();

    expect(retried).toEqual({
      kind: "prepared",
      track: "track-1",
      prepared: "stream-after-manual-retry",
      attempts: 1,
    });
    expect(selectTrack).toHaveBeenCalledTimes(1);
  });

  it("does not retry contract failures", async () => {
    const prepare = vi.fn().mockRejectedValue(new Error("contract"));
    const controller = new RadioPlaybackPreparationController<string, string>();

    const result = await controller.prepareNext({
      selectTrack: () => "track-1",
      prepare,
      classifyError: classify,
    });

    expect(result.kind).toBe("failed");
    expect(prepare).toHaveBeenCalledTimes(1);
    await expect(controller.retryPaused()).resolves.toEqual({ kind: "not_paused" });
  });

  it("discards an in-flight result after user cancellation", async () => {
    let resolvePreparation: (value: string) => void = () => undefined;
    const controller = new RadioPlaybackPreparationController<string, string>();
    const pending = controller.prepareNext({
      selectTrack: () => "track-1",
      prepare: () => new Promise<string>((resolve) => {
        resolvePreparation = resolve;
      }),
      classifyError: classify,
    });

    controller.cancel();
    resolvePreparation("stale-stream");

    await expect(pending).resolves.toEqual({ kind: "cancelled" });
    expect(controller.takePrepared()).toBeNull();
  });

  it("shares concurrent preparation instead of selecting a second candidate", async () => {
    let resolvePreparation: (value: string) => void = () => undefined;
    const selectTrack = vi.fn(() => "track-1");
    const controller = new RadioPlaybackPreparationController<string, string>();
    const request = {
      selectTrack,
      prepare: () => new Promise<string>((resolve) => {
        resolvePreparation = resolve;
      }),
      classifyError: classify,
    };

    const first = controller.prepareNext(request);
    const second = controller.prepareNext(request);
    resolvePreparation("stream-1");

    await expect(first).resolves.toMatchObject({ kind: "prepared", track: "track-1" });
    await expect(second).resolves.toMatchObject({ kind: "prepared", track: "track-1" });
    expect(selectTrack).toHaveBeenCalledTimes(1);
  });
});
