import { describe, expect, it } from "vitest";

import {
  presentBilibiliError,
  presentBilibiliWriteError,
} from "../errorPresentation";

describe("presentBilibiliError", () => {
  it("does not guess that HTTP 412 requires login or WBI", () => {
    const presented = presentBilibiliError({
      kind: "http_status",
      capability: "video_search",
      status: 412,
    });

    expect(presented.title).toBe("B 站暂时没有接受这次请求");
    expect(presented.action).toContain("稍后手动重试");
    expect(JSON.stringify(presented)).not.toContain("WBI");
    expect(presented.action).not.toContain("重新登录");
  });

  it("presents a verification voucher without exposing protocol jargon", () => {
    const presented = presentBilibiliError({
      kind: "verification_required",
      capability: "video_search",
      evidence: "verification_voucher",
    });

    expect(presented.title).toBe("B 站要求额外验证");
    expect(presented.action).toContain("手动重试");
    expect(JSON.stringify(presented)).not.toContain("WBI");
    expect(JSON.stringify(presented)).not.toContain("voucher");
  });
});

describe("presentBilibiliWriteError", () => {
  it.each([
    { kind: "network", capability: "coin_video", message: "socket closed" },
    { kind: "http_status", capability: "coin_video", status: 502 },
    {
      kind: "contract_changed",
      capability: "coin_video",
      message: "unexpected receipt",
    },
    new Error("unknown response containing a private value"),
  ])("marks an ambiguous mutation outcome without exposing the error", (error) => {
    const presented = presentBilibiliWriteError(error);

    expect(presented.title).toBe("B 站操作结果未确认");
    expect(presented.action).toContain("先在 B 站页面核对实际状态");
    expect(JSON.stringify(presented)).not.toContain("socket closed");
    expect(JSON.stringify(presented)).not.toContain("unexpected receipt");
    expect(JSON.stringify(presented)).not.toContain("private value");
  });

  it("keeps an explicit remote rejection as a confirmed failure", () => {
    const presented = presentBilibiliWriteError({
      kind: "remote",
      capability: "coin_video",
      code: -400,
      message: "请求参数错误",
    });

    expect(presented.title).toBe("B 站没有完成请求");
    expect(presented.action).toBe("确认账号状态后重试。");
  });
});
