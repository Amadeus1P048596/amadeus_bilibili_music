import { describe, expect, it, vi } from "vitest";

import type { AuthStatus } from "../../../infrastructure/bilibili";
import {
  initialBilibiliAuthState,
  pollBilibiliAuthStatus,
  reduceBilibiliAuthState,
  toBilibiliAuthFailure,
} from "../useBilibiliAuth";

describe("Bilibili auth state service", () => {
  it("starts in restoring rather than signed_out", () => {
    expect(initialBilibiliAuthState.status).toEqual({
      authenticated: false,
      state: "restoring",
    });
  });

  it("polls only while Rust reports restoring", async () => {
    const responses: AuthStatus[] = [
      { authenticated: false, state: "restoring" },
      { authenticated: false, state: "restoring" },
      { authenticated: true, state: "authenticated" },
    ];
    const getAuthStatus = vi.fn(async () => responses.shift()!);
    const waitForNextPoll = vi.fn(async () => undefined);

    await expect(
      pollBilibiliAuthStatus({ getAuthStatus }, waitForNextPoll),
    ).resolves.toEqual({ authenticated: true, state: "authenticated" });
    expect(getAuthStatus).toHaveBeenCalledTimes(3);
    expect(waitForNextPoll).toHaveBeenCalledTimes(2);
  });

  it("does not poll after a settled signed_out state", async () => {
    const getAuthStatus = vi.fn(async () => ({
      authenticated: false,
      state: "signed_out" as const,
    }));
    const waitForNextPoll = vi.fn(async () => undefined);

    await pollBilibiliAuthStatus({ getAuthStatus }, waitForNextPoll);
    expect(getAuthStatus).toHaveBeenCalledTimes(1);
    expect(waitForNextPoll).not.toHaveBeenCalled();
  });

  it("ignores an older response after a newer request starts", () => {
    const refreshing = reduceBilibiliAuthState(initialBilibiliAuthState, {
      type: "request_started",
      requestId: 2,
      operation: "refresh",
    });
    const afterStaleResponse = reduceBilibiliAuthState(refreshing, {
      type: "request_succeeded",
      requestId: 1,
      status: { authenticated: false, state: "signed_out" },
    });

    expect(afterStaleResponse).toBe(refreshing);
    expect(afterStaleResponse.status.state).toBe("restoring");
  });

  it("does not retain an unknown thrown value in typed failure state", () => {
    const marker = { cookieHeader: "SESSDATA=must-not-cross-feature-state" };

    expect(toBilibiliAuthFailure(marker)).toEqual({ kind: "unexpected" });
  });

  it("keeps an auth event contract failure typed without changing auth status", () => {
    const state = reduceBilibiliAuthState(initialBilibiliAuthState, {
      type: "event_failed",
      failure: {
        kind: "bridge_contract",
        command: "amadeus://bilibili/auth-status-changed",
      },
    });

    expect(state.status).toEqual(initialBilibiliAuthState.status);
    expect(state.failure).toEqual({
      kind: "bridge_contract",
      command: "amadeus://bilibili/auth-status-changed",
    });
  });
});
