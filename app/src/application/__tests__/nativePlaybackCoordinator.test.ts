import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AudioPlaybackInfo,
  PreparedAudioPlayback,
} from "../../infrastructure/bilibili";
import type { SelectedAudioStream } from "../../infrastructure/player/audioQualityPreference";
import type {
  NativePlaybackSnapshot,
} from "../../infrastructure/player/nativePlayback";
import {
  NativePlaybackCoordinator,
  type NativePlaybackAudioGateway,
  type NativePlaybackPlayerGateway,
} from "../nativePlaybackCoordinator";

const playerSnapshot: NativePlaybackSnapshot = {
  backend: "avqueueplayer",
  phase: "paused",
  currentTrackKey: "track-a",
  preparedTrackKey: null,
  preparedStreamSessionId: null,
  outputPolicy: "continuous",
  currentSeconds: 0,
  durationSeconds: 180,
  volume: 1,
};

function playback(
  bvid: string,
  cid: number,
  streamUrl = `http://127.0.0.1:3210/audio/${bvid}-${cid}`,
): AudioPlaybackInfo {
  return {
    bvid,
    cid,
    quality: 30251,
    format: "dash",
    durationMillis: 180_000,
    streams: [{
      id: 30251,
      baseUrl: streamUrl,
      backupUrls: [],
      bandwidth: 1_500_000,
      mimeType: "audio/mp4",
      codecs: "fLaC",
    }],
  };
}

function prepared(
  bvid: string,
  cid: number,
  sessionId: string,
): PreparedAudioPlayback {
  return { sessionId, playback: playback(bvid, cid) };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("NativePlaybackCoordinator", () => {
  let audio: {
    resolveAudio: ReturnType<typeof vi.fn<NativePlaybackAudioGateway["resolveAudio"]>>;
    prepareAudio: ReturnType<typeof vi.fn<NativePlaybackAudioGateway["prepareAudio"]>>;
  };
  let player: {
    [TMethod in keyof NativePlaybackPlayerGateway]: ReturnType<
      typeof vi.fn<NativePlaybackPlayerGateway[TMethod]>
    >;
  };
  let selectStream: ReturnType<
    typeof vi.fn<(value: AudioPlaybackInfo, preference: "auto" | "hi_res" | "192k" | "132k" | "64k") => SelectedAudioStream>
  >;
  let coordinator: NativePlaybackCoordinator;

  beforeEach(() => {
    audio = {
      resolveAudio: vi.fn(),
      prepareAudio: vi.fn(),
    };
    player = {
      loadCurrent: vi.fn().mockResolvedValue(playerSnapshot),
      prepareNext: vi.fn().mockResolvedValue(playerSnapshot),
      advancePrepared: vi.fn().mockResolvedValue(playerSnapshot),
      clearPrepared: vi.fn().mockResolvedValue(playerSnapshot),
      stop: vi.fn().mockResolvedValue(playerSnapshot),
    };
    selectStream = vi.fn((value) => ({
      stream: value.streams[0]!,
      actualQuality: "hi_res",
      fellBack: false,
    }));
    coordinator = new NativePlaybackCoordinator(audio, player, selectStream);
  });

  it("loads current audio with the injected quality selection", async () => {
    audio.resolveAudio.mockResolvedValue(playback("BV-current", 11));

    const result = await coordinator.loadCurrent({
      trackKey: "track-current",
      bvid: "BV-current",
      cid: 11,
      qualityPreference: "hi_res",
      autoplay: true,
    });

    expect(result).toMatchObject({
      kind: "loaded",
      current: { trackKey: "track-current", actualQuality: "hi_res" },
    });
    expect(selectStream).toHaveBeenCalledWith(expect.objectContaining({ bvid: "BV-current" }), "hi_res");
    expect(player.loadCurrent).toHaveBeenCalledWith({
      trackKey: "track-current",
      streamUrl: "http://127.0.0.1:3210/audio/BV-current-11",
      autoplay: true,
    });
    expect(coordinator.snapshot()).toMatchObject({
      phase: "current",
      current: { trackKey: "track-current" },
      prepared: null,
    });
  });

  it("serializes overlapping preparations and discards the in-flight stale result", async () => {
    await loadCurrent();
    player.clearPrepared.mockClear();
    const first = deferred<PreparedAudioPlayback>();
    audio.prepareAudio
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce(prepared("BV-next-2", 22, "session-2"));

    const staleRequest = coordinator.prepareNext({
      trackKey: "track-next-1",
      bvid: "BV-next-1",
      cid: 21,
      qualityPreference: "192k",
    });
    await vi.waitFor(() => expect(audio.prepareAudio).toHaveBeenCalledTimes(1));
    const currentRequest = coordinator.prepareNext({
      trackKey: "track-next-2",
      bvid: "BV-next-2",
      cid: 22,
      qualityPreference: "hi_res",
    });
    first.resolve(prepared("BV-next-1", 21, "session-1"));

    await expect(staleRequest).resolves.toEqual({ kind: "stale" });
    await expect(currentRequest).resolves.toMatchObject({
      kind: "prepared",
      prepared: { trackKey: "track-next-2", streamSessionId: "session-2" },
    });
    expect(audio.prepareAudio).toHaveBeenCalledTimes(2);
    expect(player.prepareNext).toHaveBeenCalledTimes(1);
    expect(player.prepareNext).toHaveBeenCalledWith(expect.objectContaining({
      trackKey: "track-next-2",
      streamSessionId: "session-2",
    }));
  });

  it("does not retain an invalid old current slot when a stale resolve published before the winner fails", async () => {
    await loadCurrent();
    player.stop.mockClear();
    const staleResolve = deferred<AudioPlaybackInfo>();
    audio.resolveAudio
      .mockImplementationOnce(() => staleResolve.promise)
      .mockRejectedValueOnce(new Error("winner resolve failed"));

    const staleLoad = coordinator.loadCurrent({
      trackKey: "track-stale",
      bvid: "BV-stale",
      cid: 61,
      qualityPreference: "auto",
    });
    await vi.waitFor(() => expect(audio.resolveAudio).toHaveBeenCalledTimes(2));
    const winningLoad = coordinator.loadCurrent({
      trackKey: "track-winner",
      bvid: "BV-winner",
      cid: 62,
      qualityPreference: "auto",
    });
    staleResolve.resolve(playback("BV-stale", 61));

    await expect(staleLoad).resolves.toEqual({ kind: "stale" });
    await expect(winningLoad).resolves.toMatchObject({
      kind: "failed",
      stage: "resolve_current",
    });
    expect(player.stop).toHaveBeenCalledTimes(1);
    expect(coordinator.snapshot()).toMatchObject({ phase: "idle", current: null });
  });

  it("clears a prepared session after cancelling an in-flight preparation", async () => {
    await loadCurrent();
    player.clearPrepared.mockClear();
    const pending = deferred<PreparedAudioPlayback>();
    audio.prepareAudio.mockImplementationOnce(() => pending.promise);

    const preparation = coordinator.prepareNext({
      trackKey: "track-next",
      bvid: "BV-next",
      cid: 31,
      qualityPreference: "auto",
    });
    await vi.waitFor(() => expect(audio.prepareAudio).toHaveBeenCalledTimes(1));
    const cancellation = coordinator.cancelPrepared();
    pending.resolve(prepared("BV-next", 31, "cancelled-session"));

    await expect(preparation).resolves.toEqual({ kind: "stale" });
    await expect(cancellation).resolves.toEqual({ kind: "cancelled" });
    expect(player.prepareNext).not.toHaveBeenCalled();
    expect(player.clearPrepared).toHaveBeenCalledTimes(1);
    expect(coordinator.snapshot()).toMatchObject({
      phase: "current",
      prepared: null,
      pendingTrackKey: null,
    });
  });

  it("clears both prepared layers when native preparation fails", async () => {
    await loadCurrent();
    player.clearPrepared.mockClear();
    audio.prepareAudio.mockResolvedValue(prepared("BV-next", 41, "session-next"));
    player.prepareNext.mockRejectedValue(new Error("native rejected item"));

    const result = await coordinator.prepareNext({
      trackKey: "track-next",
      bvid: "BV-next",
      cid: 41,
      qualityPreference: "auto",
    });

    expect(result).toMatchObject({ kind: "failed", stage: "prepare_player" });
    expect(player.clearPrepared).toHaveBeenCalledTimes(1);
    expect(coordinator.snapshot()).toMatchObject({
      phase: "current",
      prepared: null,
      lastFailure: { stage: "prepare_player" },
    });
  });

  it("reserves a start position and accepts readiness only for the active session", async () => {
    await loadCurrent();
    audio.prepareAudio.mockResolvedValue(prepared("BV-current", 11, "quality-session"));

    await coordinator.prepareNext({
      trackKey: "track-current",
      bvid: "BV-current",
      cid: 11,
      qualityPreference: "hi_res",
      startSeconds: 82.5,
    });

    expect(player.prepareNext).toHaveBeenCalledWith(expect.objectContaining({
      trackKey: "track-current",
      streamSessionId: "quality-session",
      startSeconds: 82.5,
    }));
    expect(coordinator.markPreparedReady({
      trackKey: "track-current",
      streamSessionId: "stale-session",
    })).toBe(false);
    expect(coordinator.markPreparedReady({
      trackKey: "track-current",
      streamSessionId: "quality-session",
    })).toBe(true);
    expect(coordinator.snapshot().prepared?.readiness).toBe("ready");
  });

  it("promotes the prepared session before exposing the next current slot", async () => {
    await loadCurrent();
    audio.prepareAudio.mockResolvedValue(prepared("BV-next", 51, "session-next"));
    await coordinator.prepareNext({
      trackKey: "track-next",
      bvid: "BV-next",
      cid: 51,
      qualityPreference: "hi_res",
    });
    expect(coordinator.markPreparedReady({ trackKey: "track-next" })).toBe(true);

    const result = await coordinator.advancePrepared();

    expect(result).toMatchObject({
      kind: "advanced",
      current: { trackKey: "track-next", bvid: "BV-next", cid: 51 },
    });
    expect(player.advancePrepared).toHaveBeenCalledTimes(1);
    expect(coordinator.snapshot()).toMatchObject({
      phase: "current",
      current: { trackKey: "track-next" },
      prepared: null,
    });
  });

  it("commits a native natural transition without advancing the player twice", async () => {
    await loadCurrent();
    audio.prepareAudio.mockResolvedValue(prepared("BV-next", 71, "natural-session"));
    await coordinator.prepareNext({
      trackKey: "track-next",
      bvid: "BV-next",
      cid: 71,
      qualityPreference: "hi_res",
    });

    expect(coordinator.commitNaturallyAdvancedPrepared({
      trackKey: "track-next",
      streamSessionId: "stale-session",
    })).toBe(false);
    expect(coordinator.commitNaturallyAdvancedPrepared({
      trackKey: "track-next",
      streamSessionId: "natural-session",
    })).toBe(true);

    expect(player.advancePrepared).not.toHaveBeenCalled();
    expect(coordinator.snapshot()).toMatchObject({
      phase: "current",
      current: { trackKey: "track-next" },
      prepared: null,
    });
  });

  async function loadCurrent(): Promise<void> {
    audio.resolveAudio.mockResolvedValueOnce(playback("BV-current", 11));
    await coordinator.loadCurrent({
      trackKey: "track-current",
      bvid: "BV-current",
      cid: 11,
      qualityPreference: "auto",
    });
  }
});
