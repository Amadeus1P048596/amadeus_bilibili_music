export const SEARCH_HISTORY_LIMIT = 30 as const;
const STORAGE_KEY = "amadeus.search-history.v1";
const SCHEMA_VERSION = 1 as const;

interface SearchHistoryV1 {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly entries: readonly string[];
}

export function createSearchHistoryStore(
  storage: Pick<Storage, "getItem" | "setItem"> | null = safeStorage(),
) {
  const read = (): readonly string[] => {
    try {
      const serialized = storage?.getItem(STORAGE_KEY);
      if (!serialized) return [];
      const parsed = JSON.parse(serialized) as unknown;
      if (!isSearchHistory(parsed)) return [];
      return parsed.entries;
    } catch { return []; }
  };
  const write = (entries: readonly string[]) => {
    try { storage?.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, entries } satisfies SearchHistoryV1)); } catch { /* Search remains usable without history persistence. */ }
  };
  return {
    read,
    record(query: string): readonly string[] {
      const normalized = normalizeSearchHistoryQuery(query);
      if (!normalized) return read();
      const key = comparisonKey(normalized);
      const next = [normalized, ...read().filter((entry) => comparisonKey(entry) !== key)].slice(0, SEARCH_HISTORY_LIMIT);
      write(next);
      return next;
    },
    remove(query: string): readonly string[] {
      const key = comparisonKey(query);
      const next = read().filter((entry) => comparisonKey(entry) !== key);
      write(next);
      return next;
    },
    clear(): readonly string[] {
      write([]);
      return [];
    },
  };
}

export function normalizeSearchHistoryQuery(query: string): string {
  return query.normalize("NFKC").trim();
}

function comparisonKey(query: string): string {
  return normalizeSearchHistoryQuery(query).toLocaleLowerCase();
}

function isSearchHistory(value: unknown): value is SearchHistoryV1 {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return record.schemaVersion === SCHEMA_VERSION && Array.isArray(record.entries) &&
    record.entries.length <= SEARCH_HISTORY_LIMIT && record.entries.every((entry) => typeof entry === "string" && normalizeSearchHistoryQuery(entry).length > 0);
}

function safeStorage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}
