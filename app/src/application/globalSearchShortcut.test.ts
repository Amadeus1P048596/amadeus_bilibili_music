import { describe, expect, it } from "vitest";

import { isGlobalSearchShortcut } from "./globalSearchShortcut";

describe("isGlobalSearchShortcut", () => {
  it("accepts only Meta+K on macOS", () => {
    expect(isGlobalSearchShortcut({ key: "k", metaKey: true, ctrlKey: false }, { navigatorPlatform: "MacIntel" })).toBe(true);
    expect(isGlobalSearchShortcut({ key: "k", metaKey: false, ctrlKey: true }, { navigatorPlatform: "MacIntel" })).toBe(false);
  });

  it("accepts only Ctrl+K on Windows and Linux", () => {
    expect(isGlobalSearchShortcut({ key: "K", metaKey: false, ctrlKey: true }, { userAgentDataPlatform: "Windows" })).toBe(true);
    expect(isGlobalSearchShortcut({ key: "k", metaKey: true, ctrlKey: false }, { navigatorPlatform: "Linux x86_64" })).toBe(false);
  });

  it("does not guess an unknown platform or accept extra modifiers", () => {
    expect(isGlobalSearchShortcut({ key: "k", metaKey: false, ctrlKey: true }, {})).toBe(false);
    expect(isGlobalSearchShortcut({ key: "k", metaKey: true, ctrlKey: false, shiftKey: true }, { navigatorPlatform: "MacIntel" })).toBe(false);
  });
});
