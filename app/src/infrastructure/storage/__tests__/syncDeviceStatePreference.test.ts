import { describe, expect, it } from "vitest";

import {
  createSyncDeviceStatePreference,
  SyncDeviceStatePreferenceCorruptError,
} from "../syncDeviceStatePreference";

describe("sync device state preference", () => {
  it("persists the stable device clock and version vector", () => {
    const values = new Map<string, string>();
    const preference = createSyncDeviceStatePreference({
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value);
      },
    });
    const state = {
      deviceId: "device-a",
      datasetId: "dataset-a",
      sequence: 3,
      logicalTime: 8,
      versionVector: { "device-a": 3, "device-b": 2 },
    };

    preference.write(state);

    expect(preference.read()).toEqual(state);
  });

  it("rejects corrupt state instead of silently changing device identity", () => {
    const preference = createSyncDeviceStatePreference({
      getItem: () => JSON.stringify({ deviceId: "device-a" }),
      setItem: () => undefined,
    });

    expect(() => preference.read()).toThrow(
      SyncDeviceStatePreferenceCorruptError,
    );
  });
});
