import { describe, expect, it } from "vitest";

import {
  createPlayerVolumePreference,
  defaultPlayerVolumePreference,
} from "../playerVolumePreference";

describe("player volume preference", () => {
  it("uses full volume when no local preference exists", () => {
    const storage = memoryStorage();

    expect(createPlayerVolumePreference(storage).read()).toEqual(
      defaultPlayerVolumePreference,
    );
  });

  it("round-trips the current and last non-zero volume", () => {
    const storage = memoryStorage();
    const preference = createPlayerVolumePreference(storage);

    preference.write({ volume: 0, lastNonZeroVolume: 0.42 });

    expect(preference.read()).toEqual({
      volume: 0,
      lastNonZeroVolume: 0.42,
    });
  });

  it("falls back safely when persisted data is invalid", () => {
    const storage = memoryStorage(
      JSON.stringify({ volume: 2, lastNonZeroVolume: 0 }),
    );

    expect(createPlayerVolumePreference(storage).read()).toEqual(
      defaultPlayerVolumePreference,
    );
  });

  it("keeps playback usable when local storage rejects access", () => {
    const storage = {
      getItem() {
        throw new Error("unavailable");
      },
      setItem() {
        throw new Error("unavailable");
      },
    };
    const preference = createPlayerVolumePreference(storage);

    expect(preference.read()).toEqual(defaultPlayerVolumePreference);
    expect(() => preference.write({ volume: 0.5, lastNonZeroVolume: 0.5 })).not.toThrow();
  });
});

function memoryStorage(
  initial: string | null = null,
): Pick<Storage, "getItem" | "setItem"> {
  let value = initial;
  return {
    getItem() {
      return value;
    },
    setItem(_key, nextValue) {
      value = nextValue;
    },
  };
}
