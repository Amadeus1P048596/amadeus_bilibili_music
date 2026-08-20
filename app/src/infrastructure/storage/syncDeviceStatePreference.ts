import type { VersionVector } from "../../sync/protocol";

export interface SyncDeviceState {
  readonly deviceId: string;
  readonly datasetId: string;
  readonly sequence: number;
  readonly logicalTime: number;
  readonly versionVector: VersionVector;
}

export interface SyncDeviceStatePreference {
  read(): SyncDeviceState | null;
  write(state: SyncDeviceState): void;
}

export class SyncDeviceStatePreferenceCorruptError extends Error {
  constructor() {
    super("Local sync device state is corrupt");
    this.name = "SyncDeviceStatePreferenceCorruptError";
  }
}

const PREFERENCE_KEY = "amadeus.sync-device-state.v1";

export function createSyncDeviceStatePreference(
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): SyncDeviceStatePreference {
  return {
    read() {
      const serialized = storage.getItem(PREFERENCE_KEY);
      if (!serialized) return null;
      try {
        return parseDeviceState(JSON.parse(serialized) as unknown);
      } catch (error) {
        if (error instanceof SyncDeviceStatePreferenceCorruptError) throw error;
        throw new SyncDeviceStatePreferenceCorruptError();
      }
    },

    write(state) {
      storage.setItem(PREFERENCE_KEY, JSON.stringify(state));
    },
  };
}

function parseDeviceState(value: unknown): SyncDeviceState {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new SyncDeviceStatePreferenceCorruptError();
  }
  const record = value as Record<string, unknown>;
  const expected = [
    "deviceId",
    "datasetId",
    "sequence",
    "logicalTime",
    "versionVector",
  ];
  const keys = Object.keys(record).sort();
  if (
    keys.length !== expected.length ||
    keys.some((key, index) => key !== [...expected].sort()[index])
  ) {
    throw new SyncDeviceStatePreferenceCorruptError();
  }
  if (
    typeof record.deviceId !== "string" ||
    !isDeviceId(record.deviceId) ||
    typeof record.datasetId !== "string" ||
    !record.datasetId ||
    !isCounter(record.sequence) ||
    !isCounter(record.logicalTime) ||
    typeof record.versionVector !== "object" ||
    record.versionVector === null ||
    Array.isArray(record.versionVector)
  ) {
    throw new SyncDeviceStatePreferenceCorruptError();
  }
  const versionVector = Object.fromEntries(
    Object.entries(record.versionVector as Record<string, unknown>).map(
      ([deviceId, sequence]) => {
        if (!isDeviceId(deviceId) || !isCounter(sequence)) {
          throw new SyncDeviceStatePreferenceCorruptError();
        }
        return [deviceId, sequence];
      },
    ),
  );
  return {
    deviceId: record.deviceId,
    datasetId: record.datasetId,
    sequence: record.sequence,
    logicalTime: record.logicalTime,
    versionVector,
  };
}

function isCounter(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function isDeviceId(value: string): boolean {
  return /^[A-Za-z0-9._-]{1,128}$/.test(value);
}
