import { describe, expect, it, vi } from "vitest";

import type { MusicLibraryAggregate } from "../../../application/musicLibraryAggregate";
import type {
  RecommendationCandidatePoolPort,
} from "../recommendationProductService";
import { RecommendationController } from "../../../application/recommendationController";
import type {
  DailyRecommendationCacheStore,
  DailyRecommendationCacheV1,
} from "../../../application/ports/dailyRecommendationCache";
import type {
  RadioCandidateReservoirStore,
  RadioCandidateReservoirV1,
} from "../../../application/ports/radioCandidateReservoir";
import { RECOMMENDATION_RETRIEVAL_STRATEGY_VERSION } from "../../../application/ports/dailyRecommendationCache";
import { recommendationSongIdentityForTitle } from "../../../application/recommendationSearchQuery";
import {
  DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION,
  type DailyRecommendationHistoryStore,
  type DailyRecommendationHistoryV1,
} from "../../../application/ports/dailyRecommendationHistory";
import { RecommendationSeedSelector } from "../../../application/recommendationSeedSelector";
import type { Track } from "../../../domain/track";
import { testTrack } from "../../../domain/__tests__/fixtures";
import {
  amadeusRecommendationBaselineV1,
  createRecommendationPolicyFromBaselineV1,
} from "../amadeusRecommendationBaselineV1";
import { RecommendationProductService } from "../recommendationProductService";

describe("RecommendationProductService", () => {
  it("passes the explicit observation time into model reconstruction", async () => {
    const fixture = serviceFixture(successfulPool(35));

    const result = await fixture.service.loadDaily({
      ...loadInput(seededAggregate()),
      observedAt: "not-a-canonical-instant",
    });

    expect(result).toMatchObject({
      kind: "error",
      error: { kind: "model_training_failed" },
    });
  });

  it("keeps the fixed same-day cache while refilling a low Radio reservoir", async () => {
    const pool = successfulPool(35);
    const fixture = serviceFixture(pool);
    const aggregate = seededAggregate();

    const first = await fixture.service.loadDaily(loadInput(aggregate));
    const second = await fixture.service.loadDaily(loadInput(aggregate));

    expect(first.kind).toBe("success");
    expect(second.kind).toBe("success");
    expect(pool.build).toHaveBeenCalledTimes(2);
    if (second.kind === "success") {
      expect(second.daily.provenance.cacheState).toBe("hit");
    }
  });

  it("falls back to the latest successful daily after a cross-date pool failure and retries later", async () => {
    const pool = successfulPool(35);
    const fixture = serviceFixture(pool);
    const aggregate = seededAggregate();
    const previousDay = await fixture.service.loadDaily(
      loadInput(aggregate, "2026-08-11"),
    );
    expect(previousDay.kind).toBe("success");

    pool.build.mockRejectedValueOnce(new Error("offline"));
    const stale = await fixture.service.loadDaily(
      loadInput(aggregate, "2026-08-12"),
    );

    expect(stale.kind).toBe("partial");
    if (stale.kind === "partial") {
      expect(stale.daily.provenance).toMatchObject({
        localDateKey: "2026-08-11",
        cacheState: "stale",
      });
      expect(stale.diagnostics.items).toContainEqual({
        stage: "refresh",
        kind: "stale_daily_fallback",
        failureKind: "candidate_pool_failed",
        requestedLocalDateKey: "2026-08-12",
        cachedLocalDateKey: "2026-08-11",
      });
    }

    pool.build.mockResolvedValueOnce(poolResult(35, false, "recovered"));
    const recovered = await fixture.service.loadDaily(
      loadInput(aggregate, "2026-08-12"),
    );

    expect(recovered.kind).toBe("success");
    if (recovered.kind === "success") {
      expect(recovered.daily.provenance).toMatchObject({
        localDateKey: "2026-08-12",
        cacheState: "generated",
      });
    }
    expect(pool.build).toHaveBeenCalledTimes(3);
  });

  it("uses stale daily only when partial pool failures leave fewer than 30 candidates", async () => {
    const pool = successfulPool(35);
    const fixture = serviceFixture(pool);
    const aggregate = seededAggregate();
    await fixture.service.loadDaily(loadInput(aggregate, "2026-08-11"));
    pool.build.mockResolvedValueOnce(poolResult(29, true, "partial"));

    const result = await fixture.service.loadDaily(
      loadInput(aggregate, "2026-08-12"),
    );

    expect(result.kind).toBe("partial");
    if (result.kind === "partial") {
      expect(result.daily.provenance.cacheState).toBe("stale");
      expect(result.diagnostics.items).toContainEqual({
        stage: "refresh",
        kind: "stale_daily_fallback",
        failureKind: "insufficient_candidates",
        requestedLocalDateKey: "2026-08-12",
        cachedLocalDateKey: "2026-08-11",
      });
    }
  });

  it("returns explicit cold_start without candidate retrieval when no seed exists", async () => {
    const pool = successfulPool(35);
    const fixture = serviceFixture(pool);

    const result = await fixture.service.loadDaily(loadInput(emptyAggregate()));

    expect(result.kind).toBe("cold_start");
    expect(pool.build).not.toHaveBeenCalled();
  });

  it("returns a daily partial result when failures still leave at least 30 candidates", async () => {
    const pool = successfulPool(30, true);
    const fixture = serviceFixture(pool);

    const result = await fixture.service.loadDaily(loadInput(seededAggregate()));

    expect(result.kind).toBe("partial");
    if (result.kind === "partial") {
      expect(result.daily.tracks).toHaveLength(30);
      expect(result.diagnostics.items).toContainEqual({
        stage: "pool",
        kind: "related_retrieval_failed",
        seedBvid: "BV-failed",
      });
      expect(JSON.stringify(result.diagnostics)).not.toContain("secret failure");
    }
    expect(pool.build).toHaveBeenCalledWith([
      expect.objectContaining({ bvid: "BV-seed" }),
    ], {
      retrievalConcurrency: 2,
      resolveConcurrency: 3,
      maxResolvedVideos: 90,
      observedAt: "2026-08-11T08:00:00.000Z",
      searchPage: 4,
    });
  });

  it("presents the real partial daily instead of replacing it with an empty error", async () => {
    const fixture = serviceFixture(successfulPool(29, true));

    const result = await fixture.service.loadDaily(loadInput(seededAggregate()));

    expect(result.kind).toBe("partial");
    if (result.kind === "partial") expect(result.daily.tracks).toHaveLength(29);
  });

  it("reuses the active pool for one radio selection per call", async () => {
    const fixture = serviceFixture(successfulPool(90));
    const daily = await fixture.service.loadDaily(loadInput(seededAggregate()));

    expect(daily.kind).toBe("success");
    const first = fixture.service.nextRadio({ blockedTrackIds: [] });
    const second = fixture.service.nextRadio({ blockedTrackIds: [] });
    expect(first.track).not.toBeNull();
    expect(second.track).not.toBeNull();
    expect(fixture.cache.current()?.tracks).toHaveLength(30);
  });

  it("keeps the frozen daily snapshot after a block without fetching a replacement", async () => {
    const pool = successfulPool(90);
    const fixture = serviceFixture(pool);
    const aggregate = seededAggregate();
    const first = await fixture.service.loadDaily(loadInput(aggregate));
    expect(first.kind).toBe("success");
    if (first.kind !== "success") return;
    const blockedTrackId = first.daily.tracks[0].id;

    const blockedResult = await fixture.service.loadDaily(
      loadInput({
        ...aggregate,
        recommendationBlocklist: { blockedTrackIds: [blockedTrackId] },
      }),
    );

    expect(blockedResult.kind).toBe("success");
    if (blockedResult.kind !== "success") return;
    expect(blockedResult.daily.tracks).toHaveLength(30);
    expect(blockedResult.daily.tracks.map(({ id }) => id)).toContain(blockedTrackId);
    expect(pool.build).toHaveBeenCalledTimes(1);
    expect(fixture.service.nextRadio({ blockedTrackIds: [blockedTrackId] }).track?.id)
      .not.toBe(blockedTrackId);
  });

  it("applies the newest blocklist to every radio request", async () => {
    const fixture = serviceFixture(successfulPool(90));
    await fixture.service.loadDaily(loadInput(seededAggregate()));
    const first = fixture.service.nextRadio({ blockedTrackIds: [] });
    expect(first.track).not.toBeNull();

    const afterBlock = fixture.service.nextRadio({
      blockedTrackIds: first.track ? [first.track.id] : [],
    });

    expect(afterBlock.track?.id).not.toBe(first.track?.id);
  });

  it("excludes exact sources recommended during the previous seven local dates", async () => {
    const pool = successfulPool(35);
    const history = memoryHistory({
      schemaVersion: DAILY_RECOMMENDATION_HISTORY_SCHEMA_VERSION,
      days: [{
        localDateKey: "2026-08-10",
        sources: Array.from({ length: 5 }, (_, index) => ({
          bvid: `BV-candidate-${index}`,
          cid: `cid-candidate-${index}`,
        })),
      }],
    });
    const fixture = serviceFixture(pool, history);

    const result = await fixture.service.loadDaily(loadInput(seededAggregate()));

    expect(result.kind).toBe("partial");
    if (result.kind === "partial") {
      expect(result.daily.tracks).toHaveLength(30);
      expect(result.daily.tracks.map(({ bvid }) => bvid)).not.toContain("BV-candidate-0");
      expect(result.diagnostics.items).toContainEqual({
        stage: "history",
        kind: "recent_tracks_excluded",
        excludedTrackCount: 5,
      });
    }
  });

  it("does not repeat a radio source within the configured session window", async () => {
    const fixture = serviceFixture(successfulPool(90));
    await fixture.service.loadDaily(loadInput(seededAggregate()));

    const selected = Array.from({ length: 60 }, () =>
      fixture.service.nextRadio({ blockedTrackIds: [] }).track?.id,
    );
    const exhausted = fixture.service.nextRadio({ blockedTrackIds: [] });

    expect(new Set(selected).size).toBe(60);
    expect(exhausted.track).toBeNull();
  });

  it("chooses another song family in radio while an alternative remains", async () => {
    const result = poolResult(90);
    const successes = result.successes.map((candidate, index) => ({
      ...candidate,
      track: {
        ...candidate.track,
        bilibiliSnapshot: {
          ...candidate.track.bilibiliSnapshot,
          title: index === 89 ? "《晴天》" : `翻唱版本 ${index}《灰色头像》`,
        },
      },
    }));
    const fixture = serviceFixture({
      build: vi.fn(async () => ({ ...result, successes })),
    });
    await fixture.service.loadDaily(loadInput(seededAggregate()));

    const first = fixture.service.nextRadio({ blockedTrackIds: [] }).track;
    const second = fixture.service.nextRadio({ blockedTrackIds: [] }).track;

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(
      recommendationSongIdentityForTitle(first!.bilibiliSnapshot.title),
    ).not.toBe(
      recommendationSongIdentityForTitle(second!.bilibiliSnapshot.title),
    );
  });
});

interface MockPool extends RecommendationCandidatePoolPort {
  readonly build: ReturnType<typeof vi.fn<RecommendationCandidatePoolPort["build"]>>;
}

function serviceFixture(
  pool: MockPool,
  history: InspectableHistory = memoryHistory(),
) {
  const cache = memoryCache();
  const reservoir = memoryReservoir();
  let randomIndex = 0;
  const randomValues = [0, 0.999999];
  const controller = new RecommendationController({
    policy: createRecommendationPolicyFromBaselineV1(
      amadeusRecommendationBaselineV1,
    ),
    radioTemperature: amadeusRecommendationBaselineV1.radioTemperature,
    randomSource: {
      nextUnit() {
        const value = randomValues[randomIndex % randomValues.length];
        randomIndex += 1;
        return value;
      },
    },
    dailyCacheStore: cache,
    retrievalStrategyVersion: RECOMMENDATION_RETRIEVAL_STRATEGY_VERSION,
  });
  return {
    cache,
    history,
    reservoir,
    service: new RecommendationProductService({
      baseline: amadeusRecommendationBaselineV1,
      behaviorReader: { readBehaviorEvents: async () => ({ events: [] }) },
      seedSelector: new RecommendationSeedSelector(),
      candidatePool: pool,
      controller,
      historyStore: history,
      reservoirStore: reservoir,
    }),
  };
}

interface InspectableReservoir extends RadioCandidateReservoirStore {
  current(): RadioCandidateReservoirV1 | null;
}

function memoryReservoir(): InspectableReservoir {
  let current: RadioCandidateReservoirV1 | null = null;
  return {
    async read() { return current; },
    async write(value) { current = value; },
    current() { return current; },
  };
}

interface InspectableHistory extends DailyRecommendationHistoryStore {
  current(): DailyRecommendationHistoryV1 | null;
}

function memoryHistory(
  initial: DailyRecommendationHistoryV1 | null = null,
): InspectableHistory {
  let current = initial;
  return {
    async read() {
      return current;
    },
    async write(history) {
      current = history;
    },
    current() {
      return current;
    },
  };
}

function successfulPool(count: number, withFailure = false): MockPool {
  return {
    build: vi.fn(async () => poolResult(count, withFailure)),
  };
}

function poolResult(
  count: number,
  withFailure = false,
  prefix = "candidate",
) {
  return {
    successes: Array.from({ length: count }, (_, index) => ({
      track: track(`${prefix}-${index}`),
      provenance: [
        { retrievalSource: "bilibili_related_video" as const, seedBvid: "BV-seed" },
      ],
    })),
    failures: withFailure
      ? [
          {
            stage: "retrieval" as const,
            kind: "related_retrieval_failed" as const,
            seedBvid: "BV-failed",
            error: new Error("secret failure"),
          },
        ]
      : [],
    diagnostics: [],
    provenance: {
      retrievedPerSeedUniqueVideoCount: count,
      droppedByPerSeedCapCount: 0,
      uniqueVideoCountBeforeGlobalCap: count,
      droppedByGlobalCapCount: 0,
      videosSubmittedForResolutionCount: count,
    },
  };
}

function seededAggregate(): MusicLibraryAggregate {
  const seed = track("seed");
  return {
    tracks: [seed],
    library: {
      playlists: [{ id: "liked", kind: "liked", name: "我喜欢的音乐" }],
      entries: [{ id: "entry-seed", playlistId: "liked", trackId: seed.id }],
    },
    recommendationBlocklist: { blockedTrackIds: [] },
  };
}

function emptyAggregate(): MusicLibraryAggregate {
  return {
    tracks: [],
    library: {
      playlists: [{ id: "liked", kind: "liked", name: "我喜欢的音乐" }],
      entries: [],
    },
    recommendationBlocklist: { blockedTrackIds: [] },
  };
}

function loadInput(
  aggregate: MusicLibraryAggregate,
  localDateKey = "2026-08-11",
) {
  return {
    aggregate,
    localDateKey,
    observedAt: `${localDateKey}T08:00:00.000Z`,
  };
}

function track(id: string): Track {
  const value = testTrack({ id, bvid: id === "seed" ? "BV-seed" : `BV-${id}`, cid: `cid-${id}` });
  return value;
}

interface InspectableCache extends DailyRecommendationCacheStore {
  current(): DailyRecommendationCacheV1 | null;
}

function memoryCache(): InspectableCache {
  let current: DailyRecommendationCacheV1 | null = null;
  return {
    async read() {
      return current;
    },
    async write(cache) {
      current = cache;
    },
    current() {
      return current;
    },
  };
}
