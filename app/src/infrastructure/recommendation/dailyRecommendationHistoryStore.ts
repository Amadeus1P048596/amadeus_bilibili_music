import {
  DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION,
  type DailyRecommendationHistoryDay,
  type DailyRecommendationHistoryStore,
  type DailyRecommendationHistoryV1,
} from "../../application/ports/dailyRecommendationHistory";

const HISTORY_KEY = "amadeus.daily-recommendation-history.v1";
const MAX_HISTORY_DAYS = 7;
const MAX_TRACKS_PER_DAY = 30;

export class DailyRecommendationHistoryCorruptError extends Error {
  constructor() {
    super("Daily recommendation history is corrupt");
    this.name = "DailyRecommendationHistoryCorruptError";
  }
}

export function createLocalDailyRecommendationHistoryStore(
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): DailyRecommendationHistoryStore {
  return {
    async read() {
      const serialized = storage.getItem(HISTORY_KEY);
      if (serialized === null) return null;
      return deserializeDailyRecommendationHistoryV1(serialized);
    },
    async write(history) {
      storage.setItem(HISTORY_KEY, serializeDailyRecommendationHistoryV1(history));
    },
  };
}

export function serializeDailyRecommendationHistoryV1(
  history: DailyRecommendationHistoryV1,
): string {
  validateDailyRecommendationHistoryV1(history);
  return JSON.stringify(history);
}

export function deserializeDailyRecommendationHistoryV1(
  serialized: string,
): DailyRecommendationHistoryV1 {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    throw new DailyRecommendationHistoryCorruptError();
  }
  validateDailyRecommendationHistoryV1(value);
  return value;
}

export function validateDailyRecommendationHistoryV1(
  value: unknown,
): asserts value is DailyRecommendationHistoryV1 {
  const history = exactRecord(value, ["schemaVersion", "days"]);
  if (history.schemaVersion !== DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION) corrupt();
  if (!Array.isArray(history.days) || history.days.length > MAX_HISTORY_DAYS) corrupt();
  const days = history.days.map(parseDay);
  if (new Set(days.map(({ localDateKey }) => localDateKey)).size !== days.length) corrupt();
}

function parseDay(value: unknown): DailyRecommendationHistoryDay {
  const day = exactRecord(value, ["localDateKey", "sources"]);
  const localDateKey = requireLocalDateKey(day.localDateKey);
  if (!Array.isArray(day.sources) || day.sources.length > MAX_TRACKS_PER_DAY) corrupt();
  const sources = day.sources.map((source) => {
    const record = exactRecord(source, ["bvid", "cid"]);
    return {
      bvid: requireIdentity(record.bvid),
      cid: requireIdentity(record.cid),
    };
  });
  if (new Set(sources.map(({ bvid, cid }) => `${bvid}\0${cid}`)).size !== sources.length) corrupt();
  return { localDateKey, sources };
}

function exactRecord(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) corrupt();
  const record = value as Record<string, unknown>;
  const actual = Object.keys(record).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    corrupt();
  }
  return record;
}

function requireLocalDateKey(value: unknown): string {
  const date = requireIdentity(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) corrupt();
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) corrupt();
  return date;
}

function requireIdentity(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) corrupt();
  return value;
}

function corrupt(): never {
  throw new DailyRecommendationHistoryCorruptError();
}
