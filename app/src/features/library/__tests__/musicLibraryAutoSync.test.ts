import { describe, expect, it, vi } from "vitest";

import {
  MusicLibraryOperationGate,
  refreshWhenMusicLibrarySettles,
} from "../musicLibraryAutoSync";
import { SyncDirectoryAutoRefreshController } from "../../../infrastructure/storage/syncDirectoryAutoRefreshController";
import type { SyncProtocolChangedEvent } from "../../../infrastructure/storage/types";

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("music library auto sync operation gate", () => {
  it("waits for a local mutation before running the durable refresh", async () => {
    const gate = new MusicLibraryOperationGate();
    const refresh = vi.fn(async () => "completed" as const);
    expect(gate.tryBegin()).toBe(true);

    const refreshing = refreshWhenMusicLibrarySettles(gate, refresh);
    await flushMicrotasks();
    expect(refresh).not.toHaveBeenCalled();

    gate.end();
    await refreshing;
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does not lose a watcher event received during a local mutation", async () => {
    const gate = new MusicLibraryOperationGate();
    const durableRefresh = vi.fn(async () => "completed" as const);
    let listener: ((event: SyncProtocolChangedEvent) => void) | undefined;
    const controller = new SyncDirectoryAutoRefreshController({
      startWatch: vi.fn(async () => ({
        watchId: "watch-1",
        datasetId: "dataset-a",
      })),
      stopWatch: vi.fn(async () => undefined),
      subscribe: vi.fn(async (nextListener) => {
        listener = nextListener;
        return vi.fn();
      }),
      refresh: () => refreshWhenMusicLibrarySettles(gate, durableRefresh),
    });
    await controller.start("/sync-a");
    expect(gate.tryBegin()).toBe(true);

    listener?.({
      watchId: "watch-1",
      datasetId: "dataset-a",
      kind: "protocol_changed",
    });
    await flushMicrotasks();
    expect(durableRefresh).not.toHaveBeenCalled();

    gate.end();
    await flushMicrotasks();
    expect(durableRefresh).toHaveBeenCalledOnce();
  });

  it("retries the gate when another operation wins the settled race", async () => {
    const gate = new MusicLibraryOperationGate();
    const refresh = vi
      .fn<() => Promise<"completed" | "busy">>()
      .mockResolvedValueOnce("busy")
      .mockResolvedValueOnce("completed");

    await refreshWhenMusicLibrarySettles(gate, refresh);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("cancels waiters on cleanup and can reactivate for StrictMode replay", async () => {
    const gate = new MusicLibraryOperationGate();
    expect(gate.tryBegin()).toBe(true);
    const waiting = gate.waitUntilSettled();

    gate.dispose();
    await expect(waiting).resolves.toBe(false);
    expect(gate.tryBegin()).toBe(false);

    gate.activate();
    expect(gate.tryBegin()).toBe(true);
    gate.end();
  });
});
