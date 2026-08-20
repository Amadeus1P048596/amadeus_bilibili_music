export const LISTENING_HISTORY_STORAGE_KEY = "amadeus.listening-history.v1";
export const LISTENING_HISTORY_SCHEMA_VERSION = 1 as const;
const RECENT_TRACK_LIMIT = 100;
const DAILY_RETENTION_DAYS = 30;

export interface ListeningTrackSnapshot {
  readonly bvid: string;
  readonly cid: string;
  readonly aid: number;
  readonly videoTitle: string;
  readonly partTitle: string;
  readonly pageNumber: number;
  readonly uploaderMid: number;
  readonly uploaderName: string;
  readonly durationSeconds: number;
  readonly description: string;
  readonly publishedAt: number;
  readonly coverUrl: string;
}

export interface RecentListeningTrack extends ListeningTrackSnapshot {
  readonly lastPlayedAt: string;
}

export interface ListeningAggregateEntry extends ListeningTrackSnapshot {
  readonly playedDurationMillis: number;
  readonly qualifiedPlayCount: number;
}

export interface ListeningDailyEntry extends ListeningAggregateEntry {
  readonly localDate: string;
}

export interface ListeningHistoryV1 {
  readonly schemaVersion: typeof LISTENING_HISTORY_SCHEMA_VERSION;
  readonly recentTracks: readonly RecentListeningTrack[];
  readonly allTime: readonly ListeningAggregateEntry[];
  readonly daily: readonly ListeningDailyEntry[];
}

export interface ListeningStatisticsGroup {
  readonly key: string;
  readonly label: string;
  readonly playedDurationMillis: number;
  readonly qualifiedPlayCount: number;
}

export interface ListeningStatistics {
  readonly totalPlayedDurationMillis: number;
  readonly totalQualifiedPlayCount: number;
  readonly byUploader: readonly ListeningStatisticsGroup[];
  readonly byVideo: readonly ListeningStatisticsGroup[];
  readonly byTrack: readonly ListeningStatisticsGroup[];
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function createListeningHistoryStore(
  storage: StorageLike | null = safeLocalStorage(),
) {
  let state = readState(storage);
  const publish = (next: ListeningHistoryV1) => {
    state = next;
    try {
      storage?.setItem(LISTENING_HISTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Listening history is best-effort local state and never blocks playback.
    }
    return state;
  };

  return {
    read: () => state,
    recordPlaybackStart(snapshot: ListeningTrackSnapshot, occurredAt: string) {
      const sourceKey = trackKey(snapshot);
      return publish({
        ...state,
        recentTracks: [
          { ...snapshot, lastPlayedAt: occurredAt },
          ...state.recentTracks.filter((track) => trackKey(track) !== sourceKey),
        ].slice(0, RECENT_TRACK_LIMIT),
      });
    },
    recordProgress(input: {
      readonly snapshot: ListeningTrackSnapshot;
      readonly localDate: string;
      readonly playedDurationMillis: number;
      readonly qualifiedPlayIncrement: 0 | 1;
    }) {
      if (!Number.isSafeInteger(input.playedDurationMillis) || input.playedDurationMillis < 0) return state;
      const allTime = upsertAggregate(state.allTime, input.snapshot, input);
      const daily = pruneDailyEntries(
        upsertDailyAggregate(state.daily, input.snapshot, input),
      );
      return publish({ ...state, allTime, daily });
    },
    statistics(range: "7d" | "30d" | "all", observedLocalDate: string) {
      const entries = range === "all"
        ? state.allTime
        : state.daily.filter(({ localDate }) =>
            localDate >= subtractLocalDays(observedLocalDate, range === "7d" ? 6 : 29),
          );
      return calculateListeningStatistics(entries);
    },
  };
}

export function calculateListeningStatistics(
  entries: readonly ListeningAggregateEntry[],
): ListeningStatistics {
  return {
    totalPlayedDurationMillis: entries.reduce((sum, entry) => sum + entry.playedDurationMillis, 0),
    totalQualifiedPlayCount: entries.reduce((sum, entry) => sum + entry.qualifiedPlayCount, 0),
    byUploader: groupStatistics(entries, (entry) => ({ key: String(entry.uploaderMid), label: entry.uploaderName })),
    byVideo: groupStatistics(entries, (entry) => ({ key: entry.bvid, label: entry.videoTitle })),
    byTrack: groupStatistics(entries, (entry) => ({ key: trackKey(entry), label: entry.partTitle || entry.videoTitle })),
  };
}

function emptyState(): ListeningHistoryV1 {
  return { schemaVersion: 1, recentTracks: [], allTime: [], daily: [] };
}

function readState(storage: StorageLike | null): ListeningHistoryV1 {
  try {
    const raw = storage?.getItem(LISTENING_HISTORY_STORAGE_KEY);
    if (!raw) return emptyState();
    const value: unknown = JSON.parse(raw);
    return isListeningHistory(value) ? value : emptyState();
  } catch {
    return emptyState();
  }
}

function upsertAggregate(
  entries: readonly ListeningAggregateEntry[],
  snapshot: ListeningTrackSnapshot,
  progress: { readonly playedDurationMillis: number; readonly qualifiedPlayIncrement: 0 | 1 },
): readonly ListeningAggregateEntry[] {
  const key = trackKey(snapshot);
  const existing = entries.find((entry) => trackKey(entry) === key);
  const next = {
    ...snapshot,
    playedDurationMillis: (existing?.playedDurationMillis ?? 0) + progress.playedDurationMillis,
    qualifiedPlayCount: (existing?.qualifiedPlayCount ?? 0) + progress.qualifiedPlayIncrement,
  };
  return existing
    ? entries.map((entry) => trackKey(entry) === key ? next : entry)
    : [...entries, next];
}

function upsertDailyAggregate(
  entries: readonly ListeningDailyEntry[],
  snapshot: ListeningTrackSnapshot,
  progress: { readonly localDate: string; readonly playedDurationMillis: number; readonly qualifiedPlayIncrement: 0 | 1 },
): readonly ListeningDailyEntry[] {
  const key = `${progress.localDate}\0${trackKey(snapshot)}`;
  const existing = entries.find((entry) => `${entry.localDate}\0${trackKey(entry)}` === key);
  const next = {
    ...snapshot,
    localDate: progress.localDate,
    playedDurationMillis: (existing?.playedDurationMillis ?? 0) + progress.playedDurationMillis,
    qualifiedPlayCount: (existing?.qualifiedPlayCount ?? 0) + progress.qualifiedPlayIncrement,
  };
  return existing
    ? entries.map((entry) => `${entry.localDate}\0${trackKey(entry)}` === key ? next : entry)
    : [...entries, next];
}

function pruneDailyEntries(entries: readonly ListeningDailyEntry[]): readonly ListeningDailyEntry[] {
  const dates = [...new Set(entries.map(({ localDate }) => localDate))].sort().reverse();
  const retained = new Set(dates.slice(0, DAILY_RETENTION_DAYS));
  return entries.filter(({ localDate }) => retained.has(localDate));
}

function groupStatistics(
  entries: readonly ListeningAggregateEntry[],
  identify: (entry: ListeningAggregateEntry) => { readonly key: string; readonly label: string },
): readonly ListeningStatisticsGroup[] {
  const groups = new Map<string, ListeningStatisticsGroup>();
  for (const entry of entries) {
    const identity = identify(entry);
    const current = groups.get(identity.key);
    groups.set(identity.key, {
      ...identity,
      playedDurationMillis: (current?.playedDurationMillis ?? 0) + entry.playedDurationMillis,
      qualifiedPlayCount: (current?.qualifiedPlayCount ?? 0) + entry.qualifiedPlayCount,
    });
  }
  return [...groups.values()].sort((left, right) =>
    right.playedDurationMillis - left.playedDurationMillis || left.label.localeCompare(right.label),
  );
}

function trackKey(track: Pick<ListeningTrackSnapshot, "bvid" | "cid">): string {
  return `${track.bvid}\0${track.cid}`;
}

function subtractLocalDays(localDate: string, days: number): string {
  const date = new Date(`${localDate}T12:00:00`);
  date.setDate(date.getDate() - days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isListeningHistory(value: unknown): value is ListeningHistoryV1 {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<ListeningHistoryV1>;
  return record.schemaVersion === 1 &&
    Array.isArray(record.recentTracks) && record.recentTracks.length <= RECENT_TRACK_LIMIT && record.recentTracks.every(isRecentTrack) &&
    Array.isArray(record.allTime) && record.allTime.every(isAggregate) &&
    Array.isArray(record.daily) && record.daily.every(isDailyAggregate);
}

function isSnapshot(value: unknown): value is ListeningTrackSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Partial<ListeningTrackSnapshot>;
  return typeof item.bvid === "string" && item.bvid.length > 0 &&
    typeof item.cid === "string" && item.cid.length > 0 &&
    Number.isFinite(item.aid) &&
    typeof item.videoTitle === "string" && typeof item.partTitle === "string" &&
    Number.isSafeInteger(item.pageNumber) && (item.pageNumber ?? 0) > 0 &&
    typeof item.uploaderName === "string" && Number.isFinite(item.uploaderMid) &&
    Number.isSafeInteger(item.durationSeconds) && (item.durationSeconds ?? -1) >= 0 &&
    typeof item.description === "string" && Number.isFinite(item.publishedAt) &&
    typeof item.coverUrl === "string";
}

function isRecentTrack(value: unknown): value is RecentListeningTrack {
  return isSnapshot(value) && typeof (value as RecentListeningTrack).lastPlayedAt === "string";
}

function isAggregate(value: unknown): value is ListeningAggregateEntry {
  if (!isSnapshot(value)) return false;
  const item = value as ListeningAggregateEntry;
  return Number.isSafeInteger(item.playedDurationMillis) && item.playedDurationMillis >= 0 &&
    Number.isSafeInteger(item.qualifiedPlayCount) && item.qualifiedPlayCount >= 0;
}

function isDailyAggregate(value: unknown): value is ListeningDailyEntry {
  return isAggregate(value) && typeof (value as ListeningDailyEntry).localDate === "string";
}

function safeLocalStorage(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
