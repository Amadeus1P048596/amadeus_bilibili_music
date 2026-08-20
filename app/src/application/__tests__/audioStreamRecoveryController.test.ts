import { describe, expect, it, vi } from "vitest";

import {
  AudioStreamRecoveryController,
  type AudioStreamRecoveryAdapter,
  type AudioStreamRecoveryGateway,
  type ResolvedAudioStream,
} from "../audioStreamRecoveryController";

const source = { bvid: "BV1track001", cid: "101" };
const resolved: ResolvedAudioStream = {
  bvid: source.bvid,
  cid: 101,
  streams: [{ baseUrl: "https://example.invalid/temporary-audio" }],
};

describe("AudioStreamRecoveryController", () => {
  it("refreshes once, restores only after loadedmetadata, then resumes play", async () => {
    const events: string[] = [];
    const gateway: AudioStreamRecoveryGateway = {
      resolveAudio: vi.fn(async (request) => {
        events.push(`resolve:${request.bvid}:${request.cid}`);
        return resolved;
      }),
    };
    const adapter: AudioStreamRecoveryAdapter = {
      activateGeneration: vi.fn((generation) => {
        events.push(`activate:${generation}`);
      }),
      loadTemporaryUrlAndWaitForMetadata: vi.fn(async ({ generation }): Promise<"loadedmetadata"> => {
        events.push(`load:${generation}`);
        events.push(`loadedmetadata:${generation}`);
        return "loadedmetadata";
      }),
      restoreInternalPositionMillis: vi.fn(({ positionMillis }): "restored" => {
        events.push(`restore:${positionMillis}`);
        return "restored";
      }),
      play: vi.fn(async ({ generation }): Promise<"playing"> => {
        events.push(`play:${generation}`);
        return "playing";
      }),
    };
    const controller = new AudioStreamRecoveryController(gateway, adapter);
    const generation = controller.beginGeneration(source);

    await expect(
      controller.recoverAfterMediaError({
        generation,
        currentTimeMillis: 42_500,
      }),
    ).resolves.toEqual({ kind: "recovered", generation: 1 });
    expect(events).toEqual([
      "activate:1",
      "resolve:BV1track001:101",
      "load:1",
      "loadedmetadata:1",
      "restore:42500",
      "play:1",
    ]);
    expect(controller.snapshot()).toEqual({
      generation,
      automaticRefresh: "used",
    });
    expect(JSON.stringify(controller.snapshot())).not.toContain("temporary-audio");
    expect(JSON.stringify(controller.snapshot()).toLowerCase()).not.toContain("cookie");
  });

  it("claims the only automatic refresh before awaiting and returns typed exhausted", async () => {
    const pending = deferred<ResolvedAudioStream>();
    const gateway: AudioStreamRecoveryGateway = {
      resolveAudio: vi.fn(() => pending.promise),
    };
    const adapter = recoveryAdapter();
    const controller = new AudioStreamRecoveryController(gateway, adapter);
    const generation = controller.beginGeneration(source);

    const first = controller.recoverAfterMediaError({
      generation,
      currentTimeMillis: 10_000,
    });
    await expect(
      controller.recoverAfterMediaError({
        generation,
        currentTimeMillis: 10_001,
      }),
    ).resolves.toEqual({
      kind: "exhausted",
      generation: 1,
      reason: "automatic_refresh_already_used",
    });

    pending.resolve(resolved);
    await expect(first).resolves.toEqual({ kind: "recovered", generation: 1 });
    expect(gateway.resolveAudio).toHaveBeenCalledTimes(1);
  });

  it("resets the one-refresh budget for a new track or source generation", async () => {
    const gateway: AudioStreamRecoveryGateway = {
      resolveAudio: vi.fn(async ({ bvid, cid }) => ({
        bvid,
        cid,
        streams: [{ baseUrl: `https://example.invalid/${bvid}/${cid}` }],
      })),
    };
    const controller = new AudioStreamRecoveryController(
      gateway,
      recoveryAdapter(),
    );
    const first = controller.beginGeneration(source);
    await controller.recoverAfterMediaError({
      generation: first,
      currentTimeMillis: 1,
    });
    const second = controller.beginGeneration({ bvid: "BV1next0001", cid: "202" });

    await expect(
      controller.recoverAfterMediaError({
        generation: second,
        currentTimeMillis: 2,
      }),
    ).resolves.toEqual({ kind: "recovered", generation: 2 });
    expect(gateway.resolveAudio).toHaveBeenCalledTimes(2);
  });

  it("discards an old resolve result after the user changes track", async () => {
    const pending = deferred<ResolvedAudioStream>();
    const gateway: AudioStreamRecoveryGateway = {
      resolveAudio: vi.fn(() => pending.promise),
    };
    const adapter = recoveryAdapter();
    const controller = new AudioStreamRecoveryController(gateway, adapter);
    const oldGeneration = controller.beginGeneration(source);
    const recovery = controller.recoverAfterMediaError({
      generation: oldGeneration,
      currentTimeMillis: 3_000,
    });

    controller.beginGeneration({ bvid: "BV1next0001", cid: "202" });
    pending.resolve(resolved);

    await expect(recovery).resolves.toEqual({
      kind: "discarded_stale_generation",
      generation: 1,
    });
    expect(adapter.loadTemporaryUrlAndWaitForMetadata).not.toHaveBeenCalled();
    expect(adapter.restoreInternalPositionMillis).not.toHaveBeenCalled();
    expect(adapter.play).not.toHaveBeenCalled();
  });

  it("does not restore or play when a pending media load becomes stale", async () => {
    const pendingLoad = deferred<"loadedmetadata" | "stale">();
    const adapter = recoveryAdapter({
      loadTemporaryUrlAndWaitForMetadata: vi.fn(() => pendingLoad.promise),
    });
    const controller = new AudioStreamRecoveryController(
      { resolveAudio: vi.fn(async () => resolved) },
      adapter,
    );
    const oldGeneration = controller.beginGeneration(source);
    const recovery = controller.recoverAfterMediaError({
      generation: oldGeneration,
      currentTimeMillis: 4_000,
    });
    await Promise.resolve();

    controller.beginGeneration({ bvid: "BV1next0001", cid: "202" });
    pendingLoad.resolve("stale");

    await expect(recovery).resolves.toEqual({
      kind: "discarded_stale_generation",
      generation: 1,
    });
    expect(adapter.restoreInternalPositionMillis).not.toHaveBeenCalled();
    expect(adapter.play).not.toHaveBeenCalled();
  });

  it("rejects source identity drift and malformed recovery inputs without guessing", async () => {
    const gateway: AudioStreamRecoveryGateway = {
      resolveAudio: vi.fn(async () => ({ ...resolved, cid: 999 })),
    };
    const controller = new AudioStreamRecoveryController(
      gateway,
      recoveryAdapter(),
    );
    const generation = controller.beginGeneration(source);

    await expect(
      controller.recoverAfterMediaError({ generation, currentTimeMillis: 0 }),
    ).resolves.toEqual({
      kind: "failed",
      generation: 1,
      stage: "resolve_contract",
    });

    const invalid = new AudioStreamRecoveryController(gateway, recoveryAdapter());
    const invalidGeneration = invalid.beginGeneration({ bvid: source.bvid, cid: "not-a-cid" });
    await expect(
      invalid.recoverAfterMediaError({
        generation: invalidGeneration,
        currentTimeMillis: -1,
      }),
    ).resolves.toEqual({ kind: "failed", generation: 1, stage: "invalid_source" });
  });
});

function recoveryAdapter(
  overrides: Partial<AudioStreamRecoveryAdapter> = {},
): AudioStreamRecoveryAdapter {
  return {
    activateGeneration: vi.fn(),
    loadTemporaryUrlAndWaitForMetadata: vi.fn(
      async (): Promise<"loadedmetadata"> => "loadedmetadata",
    ),
    restoreInternalPositionMillis: vi.fn((): "restored" => "restored"),
    play: vi.fn(async (): Promise<"playing"> => "playing"),
    ...overrides,
  };
}

function deferred<T>(): {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}
