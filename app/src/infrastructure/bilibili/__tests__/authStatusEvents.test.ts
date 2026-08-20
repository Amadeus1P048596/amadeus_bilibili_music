import { describe, expect, it, vi } from "vitest";

import {
  BILIBILI_AUTH_STATUS_CHANGED_EVENT,
  subscribeToBilibiliAuthStatusChanged,
  type ListenForBilibiliAuthStatusChanged,
} from "../authStatusEvents";

describe("Bilibili auth status events", () => {
  it("accepts the exact secret-free auth status contract", async () => {
    const onStatusChanged = vi.fn();
    const onContractError = vi.fn();
    const unlisten = () => undefined;
    const listenForStatusChanged: ListenForBilibiliAuthStatusChanged = vi.fn(
      async (eventName, handler) => {
        expect(eventName).toBe(BILIBILI_AUTH_STATUS_CHANGED_EVENT);
        handler({ authenticated: false, state: "needs_relogin" });
        return unlisten;
      },
    );

    await subscribeToBilibiliAuthStatusChanged(
      onStatusChanged,
      onContractError,
      listenForStatusChanged,
    );

    expect(onStatusChanged).toHaveBeenCalledWith({
      authenticated: false,
      state: "needs_relogin",
    });
    expect(onContractError).not.toHaveBeenCalled();
  });

  it("rejects payloads containing credential-shaped extra fields", async () => {
    const onStatusChanged = vi.fn();
    const onContractError = vi.fn();
    const listenForStatusChanged: ListenForBilibiliAuthStatusChanged = async (
      _eventName,
      handler,
    ) => {
      handler({
        authenticated: false,
        state: "needs_relogin",
        cookieHeader: "must-not-cross-ipc",
      });
      return () => undefined;
    };

    await subscribeToBilibiliAuthStatusChanged(
      onStatusChanged,
      onContractError,
      listenForStatusChanged,
    );

    expect(onStatusChanged).not.toHaveBeenCalled();
    expect(onContractError).toHaveBeenCalledTimes(1);
  });
});
