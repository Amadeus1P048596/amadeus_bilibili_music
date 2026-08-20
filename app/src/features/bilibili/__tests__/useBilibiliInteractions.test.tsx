// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type {
  BilibiliInteractionGateway,
} from "../useBilibiliInteractions";
import { useBilibiliInteractions } from "../useBilibiliInteractions";

const likeRequest = { bvid: "BV1test", liked: true } as const;

describe("useBilibiliInteractions", () => {
  it.each([
    {
      label: "network",
      error: {
        kind: "network",
        capability: "set_video_like",
        message: "raw network detail",
      },
    },
    {
      label: "http_status",
      error: {
        kind: "http_status",
        capability: "set_video_like",
        status: 502,
      },
    },
    {
      label: "contract_changed",
      error: {
        kind: "contract_changed",
        capability: "set_video_like",
        message: "raw contract detail",
      },
    },
    {
      label: "unknown",
      error: new Error("raw unknown detail"),
    },
  ])("stores a sanitized unconfirmed result for $label failures", async ({ error }) => {
    const gateway = gatewayWithLikeFailure(error);
    const { result } = renderHook(() => useBilibiliInteractions(gateway));
    let rejection: unknown;

    await act(async () => {
      try {
        await result.current.setVideoLike(likeRequest);
      } catch (caught) {
        rejection = caught;
      }
    });

    expect(rejection).toBe(error);
    expect(result.current.state).toMatchObject({
      phase: "error",
      operation: "video_like",
      error: { title: "B 站操作结果未确认" },
    });
    const serializedState = JSON.stringify(result.current.state);
    expect(serializedState).not.toContain("raw network detail");
    expect(serializedState).not.toContain("raw contract detail");
    expect(serializedState).not.toContain("raw unknown detail");
  });

  it.each([
    {
      error: {
        kind: "remote",
        capability: "set_video_like",
        code: -400,
        message: "请求参数错误",
      },
      title: "B 站没有完成请求",
    },
    {
      error: {
        kind: "authentication_required",
        capability: "set_video_like",
        message: "登录失效",
      },
      title: "需要登录 B 站账号",
    },
    {
      error: {
        kind: "csrf",
        capability: "set_video_like",
        reason: "rejected",
        message: "CSRF 校验失败",
      },
      title: "B 站登录校验已失效",
    },
  ])("keeps $error.kind as an explicit failure", async ({ error, title }) => {
    const gateway = gatewayWithLikeFailure(error);
    const { result } = renderHook(() => useBilibiliInteractions(gateway));
    let rejection: unknown;

    await act(async () => {
      try {
        await result.current.setVideoLike(likeRequest);
      } catch (caught) {
        rejection = caught;
      }
    });

    expect(rejection).toBe(error);
    expect(result.current.state).toMatchObject({
      phase: "error",
      operation: "video_like",
      error: { title },
    });
    if (result.current.state.phase === "error") {
      expect(result.current.state.error.title).not.toBe("B 站操作结果未确认");
    }
  });

  it("rejects a second in-flight submission before calling the gateway again", async () => {
    const pending = deferred<{ readonly bvid: string; readonly liked: boolean }>();
    const gateway = gatewayWithLikeRequest(() => pending.promise);
    const { result } = renderHook(() => useBilibiliInteractions(gateway));
    let firstRequest!: Promise<{ readonly bvid: string; readonly liked: boolean }>;

    act(() => {
      firstRequest = result.current.setVideoLike(likeRequest);
    });
    await expect(result.current.setVideoLike(likeRequest)).rejects.toThrow(
      "A Bilibili interaction is already in progress",
    );
    expect(gateway.setVideoLike).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(likeRequest);
      await firstRequest;
    });
    expect(result.current.state.phase).toBe("success");
    expect(gateway.setVideoLike).toHaveBeenCalledTimes(1);
  });
});

function gatewayWithLikeFailure(error: unknown): BilibiliInteractionGateway {
  return gatewayWithLikeRequest(async () => {
    throw error;
  });
}

function gatewayWithLikeRequest(
  setVideoLike: BilibiliInteractionGateway["setVideoLike"],
): BilibiliInteractionGateway {
  return {
    setVideoLike: vi.fn(setVideoLike),
    coinVideo: vi.fn(async (request) => ({
      bvid: request.bvid,
      requestedMultiply: request.multiply,
      requestedLike: request.alsoLike,
      likeApplied: request.alsoLike,
    })),
    setUploaderFollow: vi.fn(async (request) => ({ ...request })),
  };
}

function deferred<T>(): {
  readonly promise: Promise<T>;
  resolve(value: T): void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((fulfilled) => {
    resolve = fulfilled;
  });
  return { promise, resolve };
}
