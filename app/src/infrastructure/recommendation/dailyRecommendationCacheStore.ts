import {
  DAILY_RECOMMENDATION_CACHE_SCHEMA_VERSION,
  type CachedDailyRecommendationTrack,
  type DailyRecommendationCacheStore,
  type DailyRecommendationCacheV1,
} from "../../application/ports/dailyRecommendationCache";
import type { BilibiliMediaSnapshot, TrackAvailability } from "../../domain/track";
import { DAILY_RECOMMENDATION_SIZE } from "../../recommendation/recommendationEngine";

const CACHE_KEY = "amadeus.daily-recommendations.v1";
const SENSITIVE_KEYS = new Set([
  "accesstoken",
  "apikey",
  "audiourl",
  "authorization",
  "backupurls",
  "baseurl",
  "clientsecret",
  "cookie",
  "cookieheader",
  "llmapikey",
  "password",
  "playbackurl",
  "qrcodekey",
  "refreshtoken",
  "secret",
  "sessdata",
  "streamurl",
  "token",
]);

export class DailyRecommendationCacheCorruptError extends Error {
  constructor(message = "Daily recommendation cache is corrupt") {
    super(message);
    this.name = "DailyRecommendationCacheCorruptError";
  }
}

export class DailyRecommendationCacheSensitiveDataError extends Error {
  constructor(field: string) {
    super(`Sensitive field is forbidden in daily recommendation cache: ${field}`);
    this.name = "DailyRecommendationCacheSensitiveDataError";
  }
}

export function createLocalDailyRecommendationCacheStore(
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): DailyRecommendationCacheStore {
  return {
    async read() {
      const serialized = storage.getItem(CACHE_KEY);
      if (serialized === null) return null;
      return deserializeDailyRecommendationCacheV1(serialized);
    },

    async write(cache) {
      storage.setItem(CACHE_KEY, serializeDailyRecommendationCacheV1(cache));
    },
  };
}

export function serializeDailyRecommendationCacheV1(
  cache: DailyRecommendationCacheV1,
): string {
  assertNoSensitiveFields(cache);
  validateDailyRecommendationCacheV1(cache);
  return JSON.stringify(cache);
}

export function deserializeDailyRecommendationCacheV1(
  serialized: string,
): DailyRecommendationCacheV1 {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    throw new DailyRecommendationCacheCorruptError("Cache is not valid JSON");
  }
  assertNoSensitiveFields(value);
  validateDailyRecommendationCacheV1(value);
  const cache = value as DailyRecommendationCacheV1 & {
    readonly provenance: DailyRecommendationCacheV1["provenance"] & {
      readonly retrievalStrategyVersion?: number | null;
    };
  };
  return cache.provenance.retrievalStrategyVersion === undefined
    ? {
        ...cache,
        provenance: {
          ...cache.provenance,
          retrievalStrategyVersion: null,
        },
      }
    : cache;
}

export function validateDailyRecommendationCacheV1(
  value: unknown,
): asserts value is DailyRecommendationCacheV1 {
  const cache = exactRecord(value, [
    "schemaVersion",
    "localDateKey",
    "tracks",
    "provenance",
  ]);
  if (cache.schemaVersion !== DAILY_RECOMMENDATION_CACHE_SCHEMA_VERSION) {
    corrupt("Unsupported cache schemaVersion");
  }
  const localDateKey = localDate(cache.localDateKey, "localDateKey");
  if (!Array.isArray(cache.tracks) || cache.tracks.length > DAILY_RECOMMENDATION_SIZE) {
    corrupt("tracks must contain at most 30 items");
  }
  const tracks = cache.tracks.map(parseCachedTrack);
  assertUniqueTracksAndSources(tracks);

  const provenance = compatibleProvenanceRecord(cache.provenance);
  nonNegativeSafeInteger(provenance.modelUpdateCount, "modelUpdateCount");
  if (provenance.policySchemaVersion !== 1) {
    corrupt("Unsupported cached policySchemaVersion");
  }
  if (
    provenance.retrievalStrategyVersion !== undefined &&
    provenance.retrievalStrategyVersion !== null
  ) {
    nonNegativeSafeInteger(
      provenance.retrievalStrategyVersion,
      "retrievalStrategyVersion",
    );
  }
  nonNegativeSafeInteger(provenance.candidateCount, "candidateCount");

  // Keeps TypeScript narrowing tied to all validation above.
  void localDateKey;
}

function compatibleProvenanceRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    corrupt("Cache field must be an object");
  }
  const record = value as Record<string, unknown>;
  const actual = Object.keys(record).sort();
  const legacy = ["candidateCount", "modelUpdateCount", "policySchemaVersion"];
  const versioned = [...legacy, "retrievalStrategyVersion"].sort();
  const matches = (expected: readonly string[]) =>
    actual.length === expected.length &&
    actual.every((key, index) => key === expected[index]);
  if (!matches(legacy) && !matches(versioned)) {
    corrupt(`Cache provenance fields are invalid: ${actual.join(",")}`);
  }
  return record;
}

function parseCachedTrack(value: unknown): CachedDailyRecommendationTrack {
  const item = exactRecord(value, ["source", "trackSnapshot"]);
  const sourceRecord = item.source as Record<string, unknown>;
  const source = exactRecord(item.source, ["trackId", "bvid", "cid", ...(Object.prototype.hasOwnProperty.call(sourceRecord, "ugcSeasonId") ? ["ugcSeasonId"] : [])]);
  const trackSnapshot = exactRecord(item.trackSnapshot, [
    "bilibiliSnapshot",
    "availability",
    "unavailableReason",
    "createdAt",
    "updatedAt",
  ]);
  const availability = trackAvailability(trackSnapshot.availability);
  if (
    trackSnapshot.unavailableReason !== null &&
    typeof trackSnapshot.unavailableReason !== "string"
  ) {
    corrupt("unavailableReason must be a string or null");
  }
  return {
    source: {
      trackId: nonEmptyString(source.trackId, "trackId"),
      bvid: nonEmptyString(source.bvid, "bvid"),
      cid: nonEmptyString(source.cid, "cid"),
      ugcSeasonId: source.ugcSeasonId === undefined || source.ugcSeasonId === null
        ? null
        : nonNegativeSafeInteger(source.ugcSeasonId, "ugcSeasonId"),
    },
    trackSnapshot: {
      bilibiliSnapshot: parseBilibiliSnapshot(trackSnapshot.bilibiliSnapshot),
      availability,
      unavailableReason: trackSnapshot.unavailableReason as string | null,
      createdAt: nonEmptyString(trackSnapshot.createdAt, "createdAt"),
      updatedAt: nonEmptyString(trackSnapshot.updatedAt, "updatedAt"),
    },
  };
}

function parseBilibiliSnapshot(value: unknown): BilibiliMediaSnapshot {
  const snapshot = exactRecord(value, [
    "aid",
    "title",
    "uploaderName",
    "uploaderMid",
    "durationText",
    "coverUrl",
    "description",
    "publishedAt",
    "pageNumber",
    "pageTitle",
    "pageDurationSeconds",
  ]);
  return {
    aid: nonNegativeSafeInteger(snapshot.aid, "aid"),
    title: string(snapshot.title, "title"),
    uploaderName: string(snapshot.uploaderName, "uploaderName"),
    uploaderMid: nonNegativeSafeInteger(snapshot.uploaderMid, "uploaderMid"),
    durationText: string(snapshot.durationText, "durationText"),
    coverUrl: string(snapshot.coverUrl, "coverUrl"),
    description: string(snapshot.description, "description"),
    publishedAt: nonNegativeSafeInteger(snapshot.publishedAt, "publishedAt"),
    pageNumber: nonNegativeSafeInteger(snapshot.pageNumber, "pageNumber"),
    pageTitle: string(snapshot.pageTitle, "pageTitle"),
    pageDurationSeconds: nonNegativeSafeInteger(
      snapshot.pageDurationSeconds,
      "pageDurationSeconds",
    ),
  };
}

function assertUniqueTracksAndSources(
  tracks: readonly CachedDailyRecommendationTrack[],
): void {
  const trackIds = new Set<string>();
  const sources = new Set<string>();
  for (const { source } of tracks) {
    const sourceKey = `${source.bvid}\0${source.cid}`;
    if (trackIds.has(source.trackId) || sources.has(sourceKey)) {
      corrupt("Cache contains duplicate track or source identity");
    }
    trackIds.add(source.trackId);
    sources.add(sourceKey);
  }
}

function assertNoSensitiveFields(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  if (Array.isArray(value)) {
    value.forEach(assertNoSensitiveFields);
    return;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(key.toLocaleLowerCase("en-US"))) {
      throw new DailyRecommendationCacheSensitiveDataError(key);
    }
    assertNoSensitiveFields(nested);
  }
}

function exactRecord(
  value: unknown,
  expectedKeys: readonly string[],
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    corrupt("Cache field must be an object");
  }
  const record = value as Record<string, unknown>;
  const actual = Object.keys(record).sort();
  const expected = [...expectedKeys].sort();
  if (
    actual.length !== expected.length ||
    actual.some((key, index) => key !== expected[index])
  ) {
    corrupt(`Cache fields are invalid: ${actual.join(",")}`);
  }
  return record;
}

function localDate(value: unknown, field: string): string {
  const date = nonEmptyString(value, field);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) corrupt(`${field} is invalid`);
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    corrupt(`${field} is invalid`);
  }
  return date;
}

function trackAvailability(value: unknown): TrackAvailability {
  if (value !== "unknown" && value !== "available" && value !== "unavailable") {
    corrupt("availability is invalid");
  }
  return value;
}

function nonEmptyString(value: unknown, field: string): string {
  const result = string(value, field);
  if (result.length === 0) corrupt(`${field} must not be empty`);
  return result;
}

function string(value: unknown, field: string): string {
  if (typeof value !== "string") corrupt(`${field} must be a string`);
  return value;
}

function nonNegativeSafeInteger(value: unknown, field: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    corrupt(`${field} must be a non-negative safe integer`);
  }
  return value as number;
}

function corrupt(message: string): never {
  throw new DailyRecommendationCacheCorruptError(message);
}
