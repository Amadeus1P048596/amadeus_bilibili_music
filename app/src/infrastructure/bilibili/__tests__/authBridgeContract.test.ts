import { describe, expect, it } from "vitest";

import { isBilibiliError } from "../bridge";
import {
  BilibiliBridgeContractError,
  isAuthStatus,
  parseAuthStatus,
} from "../guards";

describe("Bilibili auth bridge contract", () => {
  it.each([
    "restoring",
    "signed_out",
    "authenticated",
    "needs_relogin",
    "credential_unavailable",
  ])("accepts Rust auth state %s", (state) => {
    expect(isAuthStatus({ authenticated: state === "authenticated", state })).toBe(
      true,
    );
  });

  it("rejects and does not echo an unexpected secret field", () => {
    const marker = "SESSDATA=must-not-cross-ipc";
    let captured: unknown;
    try {
      parseAuthStatus(
        {
          authenticated: true,
          state: "authenticated",
          cookieHeader: marker,
        },
        "bilibili_auth_status",
      );
    } catch (error) {
      captured = error;
    }

    expect(captured).toBeInstanceOf(BilibiliBridgeContractError);
    expect((captured as Error).message).not.toContain(marker);
  });

  it("accepts the Rust credential storage error shape", () => {
    expect(
      isBilibiliError({
        kind: "credential_storage",
        operation: "save",
        reason: "access_denied",
      }),
    ).toBe(true);
  });

  it("rejects unknown credential storage categories", () => {
    expect(
      isBilibiliError({
        kind: "credential_storage",
        operation: "read_secret",
        reason: "plaintext_fallback",
      }),
    ).toBe(false);
  });
});
