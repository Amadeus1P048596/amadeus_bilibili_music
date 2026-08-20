import { describe, expect, it, vi } from "vitest";

import {
  createSyncProtocolChangeSubscription,
  parseSyncProtocolChangedEvent,
  subscribeToSyncProtocolChanged,
  SYNC_PROTOCOL_CHANGED_EVENT,
  SyncProtocolChangedEventContractError,
  type ListenForSyncProtocolChanged,
  type SubscribeToSyncProtocolChanged,
} from "../syncDirectoryWatch";

describe("sync directory watch events", () => {
  it("accepts only the secret-free protocol changed event", async () => {
    const onProtocolChanged = vi.fn();
    const onContractError = vi.fn();
    const listenForProtocolChanged: ListenForSyncProtocolChanged = async (
      eventName,
      handler,
    ) => {
      expect(eventName).toBe(SYNC_PROTOCOL_CHANGED_EVENT);
      handler({
        watchId: "watch-1",
        datasetId: "dataset-a",
        kind: "protocol_changed",
      });
      return () => undefined;
    };

    await subscribeToSyncProtocolChanged(
      onProtocolChanged,
      onContractError,
      listenForProtocolChanged,
    );

    expect(onProtocolChanged).toHaveBeenCalledWith({
      watchId: "watch-1",
      datasetId: "dataset-a",
      kind: "protocol_changed",
    });
    expect(onContractError).not.toHaveBeenCalled();
  });

  it("rejects path, file content, unknown kinds, and missing fields", () => {
    const marker = "/private/path/must-not-be-echoed";
    for (const payload of [
      {
        watchId: "watch-1",
        datasetId: "dataset-a",
        kind: "protocol_changed",
        path: marker,
      },
      {
        watchId: "watch-1",
        datasetId: "dataset-a",
        kind: "watch_error",
      },
      { watchId: "watch-1", kind: "protocol_changed" },
    ]) {
      const error = (() => {
        try {
          parseSyncProtocolChangedEvent(payload);
        } catch (value) {
          return value;
        }
      })();
      expect(error).toBeInstanceOf(SyncProtocolChangedEventContractError);
      expect((error as Error).message).not.toContain(marker);
    }
  });

  it("unlistens exactly once when disposed after listener registration", async () => {
    const unlisten = vi.fn();
    const subscribe: SubscribeToSyncProtocolChanged = vi.fn(
      async () => unlisten,
    );
    const subscription = createSyncProtocolChangeSubscription(
      vi.fn(),
      vi.fn(),
      subscribe,
    );
    await subscription.ready;

    subscription.dispose();
    subscription.dispose();

    expect(unlisten).toHaveBeenCalledOnce();
  });

  it("closes a listener that resolves after disposal", async () => {
    const unlisten = vi.fn();
    let resolveListener: ((unlisten: () => void) => void) | undefined;
    const subscribe: SubscribeToSyncProtocolChanged = () =>
      new Promise((resolve) => {
        resolveListener = resolve;
      });
    const subscription = createSyncProtocolChangeSubscription(
      vi.fn(),
      vi.fn(),
      subscribe,
    );

    subscription.dispose();
    if (!resolveListener) throw new Error("listener was not requested");
    resolveListener(unlisten);
    await subscription.ready;

    expect(unlisten).toHaveBeenCalledOnce();
  });
});
