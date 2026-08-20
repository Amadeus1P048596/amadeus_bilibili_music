export type MenuBarPlayerMode = "popover" | "resident";

export interface MenuBarPlayerPreferenceValue {
  readonly mode: MenuBarPlayerMode;
}

export interface MenuBarPlayerPreference {
  read(): MenuBarPlayerPreferenceValue;
  write(value: MenuBarPlayerPreferenceValue): void;
}

export const defaultMenuBarPlayerPreference: MenuBarPlayerPreferenceValue = {
  mode: "popover",
};

const PREFERENCE_KEY = "amadeus.menu-bar-player.v1";

export function createMenuBarPlayerPreference(
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): MenuBarPlayerPreference {
  return {
    read() {
      try {
        const serialized = storage.getItem(PREFERENCE_KEY);
        if (!serialized) return defaultMenuBarPlayerPreference;
        return parseMenuBarPlayerPreference(JSON.parse(serialized) as unknown) ??
          defaultMenuBarPlayerPreference;
      } catch {
        return defaultMenuBarPlayerPreference;
      }
    },

    write(value) {
      try {
        storage.setItem(PREFERENCE_KEY, JSON.stringify(value));
      } catch {
        // A storage failure only affects persistence; the selected mode remains active this run.
      }
    },
  };
}

function parseMenuBarPlayerPreference(
  value: unknown,
): MenuBarPlayerPreferenceValue | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    Object.keys(value).length !== 1
  ) {
    return null;
  }
  const mode = (value as Record<string, unknown>).mode;
  return mode === "popover" || mode === "resident" ? { mode } : null;
}
