import { describe, expect, it, vi } from "vitest";

import {
  SyncDirectoryAutoRefreshController,
  SyncDirectoryAutoRefreshLifecycleError,
  type StopListening,
  type SyncDirectoryAutoRefreshPort,
} from "../syncDirectoryAutoRefreshController";
import type { SyncProtocolChangedEvent } from "../types";

interface PortHarness {
  readonly port: SyncDirectoryAutoRefreshPort;
  emit(event: SyncProtocolChangedEvent): void;
  readonly unlisten: ReturnType<typeof vi.fn>;
}

function createPortHarness(
  refresh: () => Promise<void> = vi.fn(async () => undefined),
): PortHarness {
  let listener: ((event: SyncProtocolChangedEvent) => void) | undefined;
  const unlisten = vi.fn();
  return {
    port: {
      startWatch: vi.fn(async () => ({
        watchId: "watch-1",
        datasetId: "dataset-a",
      })),
      stopWatch: vi.fn(async () => undefined),
      subscribe: vi.fn(async (nextListener) => {
        listener = nextListener;
        return unlisten;
      }),
      refresh,
    },
    emit(event) {
      if (!listener) throw new Error("listener is not registered");
      listener(event);
    },
    unlisten,
  };
}

function deferred<Result>() {
  let resolve: ((value: Result) => void) | undefined;
  let reject: ((reason?: unknown) => void) | undefined;
  const promise = new Promise<Result>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return {
    promise,
    resolve(value: Result) {
      if (!resolve) throw new Error("deferred promise is unavailable");
      resolve(value);
    },
    reject(reason?: unknown) {
      if (!reject) throw new Error("deferred promise is unavailable");
      reject(reason);
    },
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("SyncDirectoryAutoRefreshController", () => {
  it("refreshes only for the current watch and dataset without a timer", async () => {
    const harness = createPortHarness();
    const controller = new SyncDirectoryAutoRefreshController(harness.port);
    await controller.start("/sync-a");

    harness.emit({
      watchId: "watch-old",
      datasetId: "dataset-a",
      kind: "protocol_changed",
    });
    harness.emit({
      watchId: "watch-1",
      datasetId: "dataset-b",
      kind: "protocol_changed",
    });
    harness.emit({
      watchId: "watch-1",
      datasetId: "dataset-a",
      kind: "protocol_changed",
    });

    expect(harness.port.refresh).toHaveBeenCalledOnce();
  });

  it("runs one pending refresh after a single in-flight refresh", async () => {
    const firstRefresh = deferred<void>();
    const refresh = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(() => firstRefresh.promise)
      .mockResolvedValue(undefined);
    const harness = createPortHarness(refresh);
    const controller = new SyncDirectoryAutoRefreshController(harness.port);
    await controller.start("/sync-a");
    const event: SyncProtocolChangedEvent = {
      watchId: "watch-1",
      datasetId: "dataset-a",
      kind: "protocol_changed",
    };

    harness.emit(event);
    harness.emit(event);
    harness.emit(event);
    expect(refresh).toHaveBeenCalledOnce();

    firstRefresh.resolve(undefined);
    await flushMicrotasks();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("allows a later event to refresh after a failed refresh", async () => {
    const refresh = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("must-not-be-retained"))
      .mockResolvedValue(undefined);
    const harness = createPortHarness(refresh);
    const controller = new SyncDirectoryAutoRefreshController(harness.port);
    await controller.start("/sync-a");
    const event: SyncProtocolChangedEvent = {
      watchId: "watch-1",
      datasetId: "dataset-a",
      kind: "protocol_changed",
    };

    harness.emit(event);
    await flushMicrotasks();
    harness.emit(event);
    await flushMicrotasks();

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("unlistens when stop wins an asynchronous listener registration race", async () => {
    const listenerRegistration = deferred<StopListening>();
    const unlisten = vi.fn();
    const port: SyncDirectoryAutoRefreshPort = {
      startWatch: vi.fn(async () => ({
        watchId: "watch-1",
        datasetId: "dataset-a",
      })),
      stopWatch: vi.fn(async () => undefined),
      subscribe: vi.fn(() => listenerRegistration.promise),
      refresh: vi.fn(async () => undefined),
    };
    const controller = new SyncDirectoryAutoRefreshController(port);
    const starting = controller.start("/sync-a");
    await flushMicrotasks();
    const stopping = controller.stop();

    listenerRegistration.resolve(unlisten);
    await expect(starting).rejects.toMatchObject({
      failure: "generation_superseded",
    });
    await stopping;

    expect(unlisten).toHaveBeenCalledOnce();
    expect(port.startWatch).not.toHaveBeenCalled();
  });

  it("invalidates old events when switching directories", async () => {
    const listeners: Array<(event: SyncProtocolChangedEvent) => void> = [];
    const registrations = [
      { watchId: "watch-1", datasetId: "dataset-a" },
      { watchId: "watch-2", datasetId: "dataset-b" },
    ];
    const refresh = vi.fn(async () => undefined);
    const port: SyncDirectoryAutoRefreshPort = {
      startWatch: vi.fn(async () => {
        const registration = registrations.shift();
        if (!registration) throw new Error("missing registration");
        return registration;
      }),
      stopWatch: vi.fn(async () => undefined),
      subscribe: vi.fn(async (listener) => {
        listeners.push(listener);
        return vi.fn();
      }),
      refresh,
    };
    const controller = new SyncDirectoryAutoRefreshController(port);
    await controller.start("/sync-a");
    await controller.start("/sync-b");

    listeners[0]?.({
      watchId: "watch-1",
      datasetId: "dataset-a",
      kind: "protocol_changed",
    });
    listeners[1]?.({
      watchId: "watch-2",
      datasetId: "dataset-b",
      kind: "protocol_changed",
    });

    expect(refresh).toHaveBeenCalledOnce();
  });

  it("can start again after an effect cleanup stops the watcher", async () => {
    const registrations = [
      { watchId: "watch-1", datasetId: "dataset-a" },
      { watchId: "watch-2", datasetId: "dataset-a" },
    ];
    const harness = createPortHarness();
    harness.port.startWatch = vi.fn(async () => {
      const registration = registrations.shift();
      if (!registration) throw new Error("missing registration");
      return registration;
    });
    const controller = new SyncDirectoryAutoRefreshController(harness.port);

    await controller.start("/sync-a");
    await controller.stop();
    await expect(controller.start("/sync-a")).resolves.toEqual({
      watchId: "watch-2",
      datasetId: "dataset-a",
    });

    expect(harness.unlisten).toHaveBeenCalledOnce();
  });

  it("does not expose lifecycle error payloads", async () => {
    const controller = new SyncDirectoryAutoRefreshController({
      startWatch: vi.fn(async () => {
        throw { path: "/private/must-not-cross", content: "secret" };
      }),
      stopWatch: vi.fn(async () => undefined),
      subscribe: vi.fn(async () => vi.fn()),
      refresh: vi.fn(async () => undefined),
    });

    const error = await controller.start("/sync-a").catch((value) => value);
    expect(error).toBeInstanceOf(SyncDirectoryAutoRefreshLifecycleError);
    expect(JSON.stringify(error)).not.toContain("must-not-cross");
    expect(JSON.stringify(error)).not.toContain("secret");
  });
});
