export interface SyncDirectoryConfiguration {
  readonly directoryPath: string;
  readonly datasetId: string;
}

export interface SyncDirectoryPreference {
  read(): SyncDirectoryConfiguration | null;
  write(configuration: SyncDirectoryConfiguration): void;
  clear(): void;
}

const PREFERENCE_KEY = "amadeus.sync-directory.v1";

export function createSyncDirectoryPreference(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = window.localStorage,
): SyncDirectoryPreference {
  return {
    read() {
      const serialized = storage.getItem(PREFERENCE_KEY);
      if (!serialized) return null;

      try {
        const value = JSON.parse(serialized) as unknown;
        if (
          typeof value !== "object" ||
          value === null ||
          !("directoryPath" in value) ||
          !("datasetId" in value) ||
          typeof value.directoryPath !== "string" ||
          typeof value.datasetId !== "string"
        ) {
          return null;
        }
        return {
          directoryPath: value.directoryPath,
          datasetId: value.datasetId,
        };
      } catch {
        return null;
      }
    },

    write(configuration) {
      storage.setItem(PREFERENCE_KEY, JSON.stringify(configuration));
    },

    clear() {
      storage.removeItem(PREFERENCE_KEY);
    },
  };
}
