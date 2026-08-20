import { describe, expect, it } from "vitest";

import type {
  DailyRecommendationCacheStore,
  DailyRecommendationCacheV1,
} from "../ports/dailyRecommendationCache";
import { RECOMMENDATION_RETRIEVAL_STRATEGY_VERSION } from "../ports/dailyRecommendationCache";
import { RecommendationController } from "../recommendationController";
import type { RecommendationBehaviorLog } from "../../domain/recommendationBehavior";
import { testTrack } from "../../domain/__tests__/fixtures";
import type { Track } from "../../domain/track";
import { recommendationExclusionFromTrack } from "../../domain/recommendationExclusion";
import type {
  RandomSource,
  RecommendationCandidate,
} from "../../recommendation/recommendationEngine";
import { createRecommendationPolicyV1 } from "../../recommendation/recommendationPolicy";

const policy = createRecommendationPolicyV1({
  learningRate: 0.4,
  blockFeedbackDecayDays: 30,
  diversity: {
    repeatedUploaderPenalty: 0,
    repeatedTitleTokenPenalty: 0,
  },
});

describe("RecommendationController", () => {
  it("keeps the same daily result after same-day behavior and pool changes", async () => {
    const cacheStore = memoryCacheStore();
    const controller = recommendationController(cacheStore, fixedRandom(0));
    const originalTracks = tracks("original", 45);
    const firstSession = controller.createSession({
      behaviorLog: { events: [] },
      trainingTracks: [],
      observedAt: "2026-08-11T08:00:00.000Z",
    });
    const first = await controller.daily(firstSession, {
      localDateKey: "2026-08-11",
      candidates: asCandidates(originalTracks),
      blocklist: { blockedTrackIds: [] },
    });

    const changedTrack = originalTracks[44];
    const changedSession = controller.createSession({
      behaviorLog: {
        events: [behavior("like-changed", "like", changedTrack.id)],
      },
      trainingTracks: [changedTrack],
      observedAt: "2026-08-11T08:00:00.000Z",
    });
    const changedPool = tracks("replacement", 45);
    const second = await controller.daily(changedSession, {
      localDateKey: "2026-08-11",
      candidates: asCandidates(changedPool),
      blocklist: { blockedTrackIds: [] },
    });

    expect(second.tracks.map(({ id }) => id)).toEqual(
      first.tracks.map(({ id }) => id),
    );
    expect(second.provenance).toEqual({
      ...first.provenance,
      cacheState: "hit",
    });
  });

  it("rebuilds the fixed daily result when the local date changes", async () => {
    const controller = recommendationController(memoryCacheStore(), fixedRandom(0));
    const candidates = asCandidates(tracks("daily", 45));
    const session = controller.createSession({
      behaviorLog: { events: [] },
      trainingTracks: [],
      observedAt: "2026-08-11T08:00:00.000Z",
    });
    const first = await controller.daily(session, {
      localDateKey: "2026-08-11",
      candidates,
      blocklist: { blockedTrackIds: [] },
    });
    const next = await controller.daily(session, {
      localDateKey: "2026-08-12",
      candidates,
      blocklist: { blockedTrackIds: [] },
    });

    expect(next.provenance.cacheState).toBe("generated");
    expect(next.provenance.localDateKey).toBe("2026-08-12");
    expect(next.tracks.map(({ id }) => id)).not.toEqual(
      first.tracks.map(({ id }) => id),
    );
  });

  it("reuses the persisted cache after a controller restart", async () => {
    const cacheStore = memoryCacheStore();
    const firstController = recommendationController(cacheStore, fixedRandom(0));
    const firstSession = firstController.createSession({
      behaviorLog: { events: [] },
      trainingTracks: [],
      observedAt: "2026-08-11T08:00:00.000Z",
    });
    const first = await firstController.daily(firstSession, {
      localDateKey: "2026-08-11",
      candidates: asCandidates(tracks("first", 45)),
      blocklist: { blockedTrackIds: [] },
    });

    const restarted = recommendationController(cacheStore, fixedRandom(0.5));
    const restartedSession = restarted.createSession({
      behaviorLog: { events: [] },
      trainingTracks: [],
      observedAt: "2026-08-11T08:00:00.000Z",
    });
    const restored = await restarted.daily(restartedSession, {
      localDateKey: "2026-08-11",
      candidates: asCandidates(tracks("other", 45)),
      blocklist: { blockedTrackIds: [] },
    });

    expect(restored.provenance.cacheState).toBe("hit");
    expect(restored.tracks).toEqual(first.tracks);
  });

  it("parses but does not hit a same-day cache from an older retrieval strategy", async () => {
    const cacheStore = memoryCacheStore();
    const controller = recommendationController(cacheStore, fixedRandom(0));
    const session = controller.createSession({
      behaviorLog: { events: [] },
      trainingTracks: [],
      observedAt: "2026-08-11T08:00:00.000Z",
    });
    await controller.daily(session, {
      localDateKey: "2026-08-11",
      candidates: asCandidates(tracks("legacy", 45)),
      blocklist: { blockedTrackIds: [] },
    });
    const generated = cacheStore.current();
    expect(generated).not.toBeNull();
    await cacheStore.write({
      ...generated!,
      provenance: {
        ...generated!.provenance,
        retrievalStrategyVersion: null,
      },
    });

    const refreshed = await controller.daily(session, {
      localDateKey: "2026-08-11",
      candidates: asCandidates(tracks("current", 45)),
      blocklist: { blockedTrackIds: [] },
    });

    expect(refreshed.provenance.cacheState).toBe("generated");
    expect(refreshed.provenance.retrievalStrategyVersion).toBe(
      RECOMMENDATION_RETRIEVAL_STRATEGY_VERSION,
    );
    expect(refreshed.tracks.every(({ id }) => id.startsWith("current-"))).toBe(true);
  });

  it("exposes the latest successful daily as an explicitly stale cross-date fallback", async () => {
    const controller = recommendationController(memoryCacheStore(), fixedRandom(0));
    const session = controller.createSession({
      behaviorLog: { events: [] },
      trainingTracks: [],
      observedAt: "2026-08-11T08:00:00.000Z",
    });
    const generated = await controller.daily(session, {
      localDateKey: "2026-08-11",
      candidates: asCandidates(tracks("cached", 45)),
      blocklist: { blockedTrackIds: [] },
    });

    const sameDay = await controller.staleDaily("2026-08-11", {
      blockedTrackIds: [],
    });
    const crossDate = await controller.staleDaily("2026-08-12", {
      blockedTrackIds: [],
    });

    expect(sameDay).toBeNull();
    expect(crossDate?.tracks).toEqual(generated.tracks);
    expect(crossDate?.provenance).toEqual({
      ...generated.provenance,
      localDateKey: "2026-08-11",
      cacheState: "stale",
    });
  });

  it("keeps the stale daily snapshot intact after a block", async () => {
    const controller = recommendationController(memoryCacheStore(), fixedRandom(0));
    const session = controller.createSession({
      behaviorLog: { events: [] },
      trainingTracks: [],
      observedAt: "2026-08-11T08:00:00.000Z",
    });
    const generated = await controller.daily(session, {
      localDateKey: "2026-08-11",
      candidates: asCandidates(tracks("cached", 45)),
      blocklist: { blockedTrackIds: [] },
    });
    const blockedTrackId = generated.tracks[0].id;

    const stale = await controller.staleDaily("2026-08-12", {
      blockedTrackIds: [blockedTrackId],
    });

    expect(stale?.tracks).toHaveLength(30);
    expect(stale?.tracks.map(({ id }) => id)).toContain(blockedTrackId);
  });

  it("selects radio one item per call without writing the daily cache", () => {
    const cacheStore = memoryCacheStore();
    const controller = recommendationController(
      cacheStore,
      sequenceRandom([0, 0.999999]),
    );
    const session = controller.createSession({
      behaviorLog: { events: [] },
      trainingTracks: [],
      observedAt: "2026-08-11T08:00:00.000Z",
    });
    const input = {
      candidates: asCandidates(tracks("radio", 2)),
      blocklist: { blockedTrackIds: [] },
    } as const;

    const first = controller.nextRadio(session, input);
    const second = controller.nextRadio(session, input);

    expect(first.track).not.toBeNull();
    expect(second.track).not.toBeNull();
    expect(second.track?.id).not.toBe(first.track?.id);
    expect(cacheStore.current()).toBeNull();
    expect(first.provenance).toEqual({
      modelUpdateCount: 0,
      policySchemaVersion: 1,
      candidateCount: 2,
    });
  });

  it("rebuilds the model from zero for every behavior-log session", () => {
    const controller = recommendationController(memoryCacheStore(), fixedRandom(0));
    const liked = track("liked", 1);
    const behaviorLog: RecommendationBehaviorLog = {
      events: [behavior("like-1", "like", liked.id)],
    };

    const first = controller.createSession({
      behaviorLog,
      trainingTracks: [liked],
      observedAt: "2026-08-11T08:00:00.000Z",
    });
    const second = controller.createSession({
      behaviorLog,
      trainingTracks: [liked],
      observedAt: "2026-08-11T08:00:00.000Z",
    });

    expect(first.model.updateCount).toBe(1);
    expect(second.model).toEqual(first.model);
  });

  it("rebuilds block-related model weight with the explicit observation time", () => {
    const controller = recommendationController(memoryCacheStore(), fixedRandom(0));
    const blocked = track("decaying-block", 1);
    const behaviorLog: RecommendationBehaviorLog = {
      events: [behavior("block-1", "block", blocked.id)],
    };
    const rebuild = (observedAt: string) =>
      controller.createSession({
        behaviorLog,
        trainingTracks: [blocked],
        observedAt,
      }).model.weights[`track:${blocked.id}`] ?? 0;

    const atOccurrence = rebuild("2026-08-11T08:00:00.000Z");
    const afterFifteenDays = rebuild("2026-08-26T08:00:00.000Z");
    const afterThirtyDays = rebuild("2026-09-10T08:00:00.000Z");

    expect(afterFifteenDays).toBeCloseTo(atOccurrence * 0.5);
    expect(afterThirtyDays).toBeCloseTo(0);
  });

  it("trains a block event from hidden exclusion features without a library Track", () => {
    const controller = recommendationController(memoryCacheStore(), fixedRandom(0));
    const blocked = track("hidden-block", 1);
    const exclusion = recommendationExclusionFromTrack(
      blocked,
      "2026-08-11T08:00:00.000Z",
    );
    const session = controller.createSession({
      behaviorLog: { events: [behavior("hidden-block-event", "block", blocked.id)] },
      trainingTracks: [],
      trainingExclusions: [exclusion],
      observedAt: "2026-08-11T08:00:00.000Z",
    });

    expect(session.model.updateCount).toBe(1);
    expect(session.model.weights[`track:${blocked.id}`]).toBeLessThan(0);
  });
});

interface InspectableCacheStore extends DailyRecommendationCacheStore {
  current(): DailyRecommendationCacheV1 | null;
}

function memoryCacheStore(): InspectableCacheStore {
  let value: DailyRecommendationCacheV1 | null = null;
  return {
    async read() {
      return value;
    },
    async write(cache) {
      value = cache;
    },
    current() {
      return value;
    },
  };
}

function recommendationController(
  dailyCacheStore: DailyRecommendationCacheStore,
  randomSource: RandomSource,
): RecommendationController {
  return new RecommendationController({
    policy,
    radioTemperature: 1,
    randomSource,
    dailyCacheStore,
    retrievalStrategyVersion: RECOMMENDATION_RETRIEVAL_STRATEGY_VERSION,
  });
}

function tracks(prefix: string, count: number): readonly Track[] {
  return Array.from({ length: count }, (_, index) =>
    track(`${prefix}-${index.toString().padStart(2, "0")}`, index),
  );
}

function track(id: string, uploaderMid: number): Track {
  const base = testTrack({ id, bvid: `BV-${id}`, cid: `cid-${id}` });
  return {
    ...base,
    bilibiliSnapshot: {
      ...base.bilibiliSnapshot,
      title: `Title ${id}`,
      uploaderMid,
    },
  };
}

function asCandidates(values: readonly Track[]): readonly RecommendationCandidate[] {
  return values.map((value) => ({ track: value }));
}

function behavior(
  eventId: string,
  kind: "like" | "block",
  trackId: string,
): RecommendationBehaviorLog["events"][number] {
  return {
    eventId,
    occurredAt: "2026-08-11T08:00:00.000Z",
    trackId,
    kind,
  };
}

function fixedRandom(value: number): RandomSource {
  return { nextUnit: () => value };
}

function sequenceRandom(values: readonly number[]): RandomSource {
  let index = 0;
  return {
    nextUnit() {
      const value = values[index];
      index += 1;
      return value;
    },
  };
}
