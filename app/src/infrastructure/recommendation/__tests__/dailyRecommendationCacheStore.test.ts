import { describe, expect, it } from "vitest";

import { DAILY_RECOMMENDATION_CACHE_SCHEMA_VERSION } from "../../../application/ports/dailyRecommendationCache";
import { RECOMMENDATION_RETRIEVAL_STRATEGY_VERSION } from "../../../application/ports/dailyRecommendationCache";
import { testTrack } from "../../../domain/__tests__/fixtures";
import {
  DailyRecommendationCacheCorruptError,
  DailyRecommendationCacheSensitiveDataError,
  createLocalDailyRecommendationCacheStore,
} from "../dailyRecommendationCacheStore";

describe("local daily recommendation cache", () => {
  it("persists and restores a strict cache across store instances", async () => {
    const storage = memoryStorage();
    const track = testTrack({ id: "track-1", bvid: "BV1", cid: "cid-1" });
    const cache = {
      schemaVersion: DAILY_RECOMMENDATION_CACHE_SCHEMA_VERSION,
      localDateKey: "2026-08-11",
      tracks: [
        {
          source: { trackId: track.id, bvid: track.bvid, cid: track.cid },
          trackSnapshot: {
            bilibiliSnapshot: track.bilibiliSnapshot,
            availability: track.availability,
            unavailableReason: track.unavailableReason,
            createdAt: track.createdAt,
            updatedAt: track.updatedAt,
          },
        },
      ],
      provenance: {
        modelUpdateCount: 2,
        policySchemaVersion: 1,
        retrievalStrategyVersion: RECOMMENDATION_RETRIEVAL_STRATEGY_VERSION,
        candidateCount: 40,
      },
    } as const;

    await createLocalDailyRecommendationCacheStore(storage).write(cache);

    await expect(
      createLocalDailyRecommendationCacheStore(storage).read(),
    ).resolves.toEqual(cache);
  });

  it("parses a valid pre-version cache as legacy without treating it as corrupt", async () => {
    const storage = memoryStorage(
      JSON.stringify({
        schemaVersion: 1,
        localDateKey: "2026-08-11",
        tracks: [],
        provenance: {
          modelUpdateCount: 0,
          policySchemaVersion: 1,
          candidateCount: 0,
        },
      }),
    );

    await expect(
      createLocalDailyRecommendationCacheStore(storage).read(),
    ).resolves.toMatchObject({
      provenance: { retrievalStrategyVersion: null },
    });
  });

  it("throws a typed error instead of treating corrupt cache as empty", async () => {
    const storage = memoryStorage("{not-json");
    const store = createLocalDailyRecommendationCacheStore(storage);

    await expect(store.read()).rejects.toBeInstanceOf(
      DailyRecommendationCacheCorruptError,
    );
  });

  it("rejects sensitive fields before retaining a malformed cache", async () => {
    const storage = memoryStorage(
      JSON.stringify({
        schemaVersion: 1,
        localDateKey: "2026-08-11",
        tracks: [],
        provenance: {
          modelUpdateCount: 0,
          policySchemaVersion: 1,
          candidateCount: 0,
        },
        cookie: "SESSDATA=must-not-cross",
      }),
    );
    const store = createLocalDailyRecommendationCacheStore(storage);

    const error = await store.read().catch((value) => value);
    expect(error).toBeInstanceOf(DailyRecommendationCacheSensitiveDataError);
    expect(String(error)).not.toContain("SESSDATA");
  });

  it("rejects common secret and temporary-audio fields recursively without echoing values", async () => {
    for (const field of [
      "cookie",
      "SESSDATA",
      "apiKey",
      "llmApiKey",
      "authorization",
      "accessToken",
      "refreshToken",
      "qrCodeKey",
      "clientSecret",
      "password",
      "audioUrl",
      "playbackUrl",
      "streamUrl",
      "baseUrl",
      "backupUrls",
    ]) {
      const secret = `must-not-cross-${field}`;
      const storage = memoryStorage(
        JSON.stringify({
          schemaVersion: 1,
          localDateKey: "2026-08-11",
          tracks: [],
          provenance: {
            modelUpdateCount: 0,
            policySchemaVersion: 1,
            candidateCount: 0,
          },
          nested: { [field]: secret },
        }),
      );

      const error = await createLocalDailyRecommendationCacheStore(storage)
        .read()
        .catch((value) => value);
      expect(error).toBeInstanceOf(DailyRecommendationCacheSensitiveDataError);
      expect(String(error)).not.toContain(secret);
      expect(JSON.stringify(error)).not.toContain(secret);
    }
  });
});

function memoryStorage(initial: string | null = null): Pick<Storage, "getItem" | "setItem"> {
  let value = initial;
  return {
    getItem() {
      return value;
    },
    setItem(_key, next) {
      value = next;
    },
  };
}
