import { describe, expect, it, vi } from "vitest";

import {
  createMenuBarPlayerPreference,
  defaultMenuBarPlayerPreference,
} from "../menuBarPlayerPreference";

describe("menu bar player preference", () => {
  it("defaults to click-to-open popover when no value exists", () => {
    const storage = { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() };
    expect(createMenuBarPlayerPreference(storage).read()).toEqual(
      defaultMenuBarPlayerPreference,
    );
  });

  it.each(["popover", "resident"] as const)("round-trips %s mode", (mode) => {
    let serialized: string | null = null;
    const storage = {
      getItem: vi.fn(() => serialized),
      setItem: vi.fn((_key: string, value: string) => {
        serialized = value;
      }),
    };
    const preference = createMenuBarPlayerPreference(storage);
    preference.write({ mode });
    expect(preference.read()).toEqual({ mode });
  });

  it("rejects malformed or extended values without throwing", () => {
    for (const value of [
      "not-json",
      JSON.stringify({ mode: "floating" }),
      JSON.stringify({ mode: "popover", secret: "must-not-cross" }),
    ]) {
      const storage = { getItem: vi.fn().mockReturnValue(value), setItem: vi.fn() };
      expect(createMenuBarPlayerPreference(storage).read()).toEqual(
        defaultMenuBarPlayerPreference,
      );
    }
  });
});
