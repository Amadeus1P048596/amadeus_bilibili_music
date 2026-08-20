export interface PlayerVolumePreferenceValue {
  readonly volume: number;
  readonly lastNonZeroVolume: number;
}

export interface PlayerVolumePreference {
  read(): PlayerVolumePreferenceValue;
  write(value: PlayerVolumePreferenceValue): void;
}

export const defaultPlayerVolumePreference: PlayerVolumePreferenceValue = {
  volume: 1,
  lastNonZeroVolume: 1,
};

const PREFERENCE_KEY = "amadeus.player-volume.v1";

export function createPlayerVolumePreference(
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): PlayerVolumePreference {
  return {
    read() {
      try {
        const serialized = storage.getItem(PREFERENCE_KEY);
        if (!serialized) return defaultPlayerVolumePreference;
        return parsePlayerVolumePreference(JSON.parse(serialized) as unknown) ??
          defaultPlayerVolumePreference;
      } catch {
        return defaultPlayerVolumePreference;
      }
    },

    write(value) {
      try {
        storage.setItem(PREFERENCE_KEY, JSON.stringify(value));
      } catch {
        // Playback remains usable for this run when local preference storage is unavailable.
      }
    },
  };
}

function parsePlayerVolumePreference(
  value: unknown,
): PlayerVolumePreferenceValue | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (
    !isNormalizedVolume(record.volume) ||
    !isNormalizedVolume(record.lastNonZeroVolume) ||
    record.lastNonZeroVolume === 0
  ) {
    return null;
  }
  return {
    volume: record.volume,
    lastNonZeroVolume: record.lastNonZeroVolume,
  };
}

function isNormalizedVolume(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}
