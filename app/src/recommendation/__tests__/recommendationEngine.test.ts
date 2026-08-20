import { describe, expect, it } from "vitest";

import type { RecommendationBehaviorLog } from "../../domain/recommendationBehavior";
import { testTrack } from "../../domain/__tests__/fixtures";
import type { Track } from "../../domain/track";
import {
  ConflictingRecommendationSourceCandidateError,
  DAILY_MAX_TRACKS_PER_VIDEO,
  DAILY_MAX_TRACKS_PER_UGC_SEASON,
  DAILY_RECOMMENDATION_SIZE,
  selectDailyRecommendations,
  selectNextRadioRecommendation,
  type RandomSource,
  type RecommendationCandidate,
} from "../recommendationEngine";
import {
  createRecommendationModelV1,
  deserializeRecommendationModelV1,
  InvalidRecommendationTrainingTimeError,
  recommendationProbability,
  serializeRecommendationModelV1,
  trainRecommendationModelV1,
} from "../recommendationModel";
import {
  createRecommendationPolicyV1,
  deserializeRecommendationPolicyV1,
  InvalidRecommendationPolicyError,
  serializeRecommendationPolicyV1,
} from "../recommendationPolicy";
import { recommendationFeaturesForTrack } from "../recommendationFeatures";

const noDiversityPolicy = createRecommendationPolicyV1({
  learningRate: 0.4,
  blockFeedbackDecayDays: 30,
  diversity: {
    repeatedUploaderPenalty: 0,
    repeatedTitleTokenPenalty: 0,
  },
});

describe("local recommendation core", () => {
  it("starts cold with zero weights and equal candidate probabilities", () => {
    const model = createRecommendationModelV1();
    const tracks = [track("a", 10, "Alpha Song"), track("b", 20, "Beta Song")];

    expect(model.weights).toEqual({});
    expect(
      tracks.map((value) =>
        recommendationProbability(model, recommendationFeaturesForTrack(value)),
      ),
    ).toEqual([0.5, 0.5]);
  });

  it("learns affinity and aversion through shared uploader and normalized title tokens", () => {
    const liked = track("liked", 10, "Night Drive");
    const blocked = track("blocked", 30, "Noise Signal");
    const sameUploader = track("same-uploader", 10, "Other Song");
    const sameToken = track("same-token", 20, "NIGHT acoustic");
    const blockedUploader = track("blocked-uploader", 30, "Other Work");
    const neutral = track("neutral", 40, "Morning Light");
    const behaviorLog: RecommendationBehaviorLog = {
      events: [
        event("feedback-like", "like", liked.id),
        event("feedback-block", "block", blocked.id),
      ],
    };

    const model = trainRecommendationModelV1(
      createRecommendationModelV1(),
      noDiversityPolicy,
      behaviorLog,
      [liked, blocked],
      "2026-08-11T08:00:00.000Z",
    );

    expect(score(model, sameUploader)).toBeGreaterThan(score(model, neutral));
    expect(score(model, sameToken)).toBeGreaterThan(score(model, neutral));
    expect(score(model, blockedUploader)).toBeLessThan(score(model, neutral));
  });

  it("linearly decays block feedback at 0, 15, 30 and 31 elapsed days", () => {
    const blocked = track("decaying-block", 30, "Noise Signal");
    const eventAtStart = {
      ...event("feedback-block-decay", "block", blocked.id),
      occurredAt: "2026-08-01T08:00:00.000Z",
    } as const;
    const weightAt = (observedAt: string) =>
      trainRecommendationModelV1(
        createRecommendationModelV1(),
        noDiversityPolicy,
        { events: [eventAtStart] },
        [blocked],
        observedAt,
      ).weights[`track:${blocked.id}`];

    expect(weightAt("2026-08-01T08:00:00.000Z")).toBeCloseTo(-0.2);
    expect(weightAt("2026-08-16T08:00:00.000Z")).toBeCloseTo(-0.1);
    expect(weightAt("2026-08-31T08:00:00.000Z")).toBeCloseTo(0);
    expect(weightAt("2026-09-01T08:00:00.000Z")).toBeCloseTo(0);
  });

  it("does not time-decay other mapped positive or negative explicit signals", () => {
    const candidate = track("non-decaying-explicit", 30, "Explicit Signal");
    const occurredAt = "2026-01-01T08:00:00.000Z";
    const observedAt = "2026-08-11T08:00:00.000Z";
    const weightFor = (kind: "like" | "playlistRemove") =>
      trainRecommendationModelV1(
        createRecommendationModelV1(),
        noDiversityPolicy,
        { events: [{ ...event(`feedback-${kind}`, kind, candidate.id), occurredAt }] },
        [candidate],
        observedAt,
      ).weights[`track:${candidate.id}`];

    expect(weightFor("like")).toBeCloseTo(0.2);
    expect(weightFor("playlistRemove")).toBeCloseTo(-0.2);
  });

  it("typed-rejects invalid observation time and invalid or future block time", () => {
    const blocked = track("invalid-time", 30, "Invalid Time");
    const train = (occurredAt: string, observedAt: string) =>
      trainRecommendationModelV1(
        createRecommendationModelV1(),
        noDiversityPolicy,
        {
          events: [{
            ...event("feedback-invalid-time", "block", blocked.id),
            occurredAt,
          }],
        },
        [blocked],
        observedAt,
      );

    expect(() => train("2026-08-11T08:00:00.000Z", "invalid")).toThrow(
      InvalidRecommendationTrainingTimeError,
    );
    expect(() => train("invalid", "2026-08-11T08:00:00.000Z")).toThrow(
      InvalidRecommendationTrainingTimeError,
    );
    try {
      train("2026-08-12T08:00:00.000Z", "2026-08-11T08:00:00.000Z");
      throw new Error("Expected future block feedback to be rejected");
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidRecommendationTrainingTimeError);
      expect((error as InvalidRecommendationTrainingTimeError).reason).toBe(
        "block_occurred_in_future",
      );
    }
  });

  it("transfers explicit preference across shared Chinese single and bigram tokens", () => {
    const liked = track("liked-cn", 10, "周杰伦晴天");
    const similar = track("similar-cn", 20, "晴天现场版");
    const neutral = track("neutral-cn", 30, "夜曲现场版");
    const model = trainRecommendationModelV1(
      createRecommendationModelV1(),
      noDiversityPolicy,
      { events: [event("feedback-like-cn", "like", liked.id)] },
      [liked],
      "2026-08-11T08:00:00.000Z",
    );

    expect(score(model, similar)).toBeGreaterThan(score(model, neutral));
  });

  it("retains uncalibrated signals raw while training explicit playlist changes", () => {
    const candidate = track("a", 10, "Alpha");
    const behaviorLog: RecommendationBehaviorLog = {
      events: [
        event("raw-complete", "complete", candidate.id),
        {
          ...eventIdentity("raw-duration", candidate.id),
          kind: "playDuration",
          playedDurationMillis: 42,
        },
        event("raw-skip", "skip", candidate.id),
        event("raw-replay", "replay", candidate.id),
        event("raw-add", "playlistAdd", candidate.id),
        event("raw-remove", "playlistRemove", candidate.id),
        event("raw-search", "searchClick", candidate.id),
      ],
    };

    const model = trainRecommendationModelV1(
      createRecommendationModelV1(),
      noDiversityPolicy,
      behaviorLog,
      [candidate],
      "2026-08-11T08:00:00.000Z",
    );

    expect(model.updateCount).toBe(2);
    expect(behaviorLog.events).toHaveLength(7);
    expect(behaviorLog.events[1]).toEqual({
      kind: "playDuration",
      trackId: candidate.id,
      eventId: "raw-duration",
      occurredAt: "2026-08-11T08:00:00.000Z",
      playedDurationMillis: 42,
    });
  });

  it("hard filters a blocked track from daily and radio with zero re-entry", () => {
    const blocked = track("blocked", 10, "Blocked");
    const allowed = track("allowed", 20, "Allowed");
    const candidates = asCandidates([blocked, allowed]);
    const blocklist = { blockedTrackIds: [blocked.id] };
    const model = createRecommendationModelV1();

    expect(
      selectDailyRecommendations({
        candidates,
        blocklist,
        model,
        policy: noDiversityPolicy,
        localDateKey: "2026-08-11",
      }).tracks.map(({ id }) => id),
    ).toEqual([allowed.id]);
    for (const random of [0, 0.5, 0.999999]) {
      expect(
        selectNextRadioRecommendation({
          candidates,
          blocklist,
          model,
          temperature: 1,
          randomSource: fixedRandom(random),
        })?.id,
      ).toBe(allowed.id);
    }
  });

  it("selects 30 deterministically for one local date regardless of candidate order", () => {
    const candidates = asCandidates(
      Array.from({ length: 45 }, (_, index) =>
        track(`track-${index.toString().padStart(2, "0")}`, index, `Song ${index}`),
      ),
    );
    const input = {
      blocklist: { blockedTrackIds: [] },
      model: createRecommendationModelV1(),
      policy: noDiversityPolicy,
      localDateKey: "2026-08-11",
    } as const;

    const first = selectDailyRecommendations({ ...input, candidates });
    const second = selectDailyRecommendations({
      ...input,
      candidates: [...candidates].reverse(),
    });

    expect(first.tracks).toHaveLength(DAILY_RECOMMENDATION_SIZE);
    expect(second.tracks.map(({ id }) => id)).toEqual(
      first.tracks.map(({ id }) => id),
    );
  });

  it("keeps at most two parts from one Bilibili video in daily recommendations", () => {
    const sameVideo = Array.from({ length: 12 }, (_, index) => ({
      ...track(`album-part-${index}`, 10, `Album Part ${index}`),
      bvid: "BV-shared-album",
      cid: `cid-album-${index}`,
    }));
    const otherVideos = Array.from({ length: 40 }, (_, index) =>
      track(`other-${index}`, index + 20, `Other Song ${index}`),
    );

    const daily = selectDailyRecommendations({
      candidates: asCandidates([...sameVideo, ...otherVideos]),
      blocklist: { blockedTrackIds: [] },
      model: createRecommendationModelV1(),
      policy: noDiversityPolicy,
      localDateKey: "2026-08-20",
    });

    expect(daily.tracks).toHaveLength(DAILY_RECOMMENDATION_SIZE);
    expect(
      daily.tracks.filter(({ bvid }) => bvid === "BV-shared-album"),
    ).toHaveLength(DAILY_MAX_TRACKS_PER_VIDEO);
  });

  it("keeps at most two tracks from one UGC season in daily recommendations", () => {
    const sameSeason = Array.from({ length: 12 }, (_, index) => ({
      ...track(`season-${index}`, index + 1, `Season Song ${index}`),
      ugcSeasonId: 301,
    }));
    const others = Array.from({ length: 40 }, (_, index) => track(`outside-${index}`, index + 40, `Outside ${index}`));
    const daily = selectDailyRecommendations({ candidates: asCandidates([...sameSeason, ...others]), blocklist: { blockedTrackIds: [] }, model: createRecommendationModelV1(), policy: noDiversityPolicy, localDateKey: "2026-08-20" });
    expect(daily.tracks.filter(({ ugcSeasonId }) => ugcSeasonId === 301)).toHaveLength(DAILY_MAX_TRACKS_PER_UGC_SEASON);
  });

  it("uses a new deterministic tie-break when the local date changes", () => {
    const candidates = asCandidates(
      Array.from({ length: 45 }, (_, index) =>
        track(`track-${index.toString().padStart(2, "0")}`, index, `Song ${index}`),
      ),
    );
    const common = {
      candidates,
      blocklist: { blockedTrackIds: [] },
      model: createRecommendationModelV1(),
      policy: noDiversityPolicy,
    } as const;
    const first = selectDailyRecommendations({
      ...common,
      localDateKey: "2026-08-11",
    });
    const next = selectDailyRecommendations({
      ...common,
      localDateKey: "2026-08-12",
    });

    expect(next.localDateKey).toBe("2026-08-12");
    expect(next.tracks.map(({ id }) => id)).not.toEqual(
      first.tracks.map(({ id }) => id),
    );
  });

  it("selects radio items through the injected random source and temperature", () => {
    const tracks = [track("a", 10, "Alpha"), track("b", 20, "Beta")];
    const input = {
      candidates: asCandidates(tracks),
      blocklist: { blockedTrackIds: [] },
      model: createRecommendationModelV1(),
      temperature: 1,
    } as const;

    const first = selectNextRadioRecommendation({
      ...input,
      randomSource: fixedRandom(0),
    });
    const last = selectNextRadioRecommendation({
      ...input,
      randomSource: fixedRandom(0.999999),
    });

    expect(first).not.toBeNull();
    expect(last).not.toBeNull();
    expect(last?.id).not.toBe(first?.id);
  });

  it("round-trips versioned policy and learned model", () => {
    const liked = track("liked", 10, "Night Drive");
    const model = trainRecommendationModelV1(
      createRecommendationModelV1(),
      noDiversityPolicy,
      { events: [event("feedback-like", "like", liked.id)] },
      [liked],
      "2026-08-11T08:00:00.000Z",
    );

    expect(
      deserializeRecommendationPolicyV1(
        serializeRecommendationPolicyV1(noDiversityPolicy),
      ),
    ).toEqual(noDiversityPolicy);
    expect(
      deserializeRecommendationModelV1(serializeRecommendationModelV1(model)),
    ).toEqual(model);
  });

  it("strictly serializes the fixed 30-day block decay policy", () => {
    const serialized = serializeRecommendationPolicyV1(noDiversityPolicy);
    expect(JSON.parse(serialized).blockFeedbackDecayDays).toBe(30);
    expect(() =>
      deserializeRecommendationPolicyV1(
        JSON.stringify({ ...noDiversityPolicy, blockFeedbackDecayDays: 31 }),
      ),
    ).toThrow(InvalidRecommendationPolicyError);
  });

  it("deduplicates repeated candidates before product selection", () => {
    const repeated = track("same", 10, "Same Song");

    const daily = selectDailyRecommendations({
      candidates: [{ track: repeated }, { track: repeated }, { track: repeated }],
      blocklist: { blockedTrackIds: [] },
      model: createRecommendationModelV1(),
      policy: noDiversityPolicy,
      localDateKey: "2026-08-11",
    });

    expect(daily.tracks.map(({ id }) => id)).toEqual([repeated.id]);
  });

  it("rejects different track identities bound to the same Bilibili part", () => {
    const canonical = track("canonical", 10, "Same Source");
    const conflicting: Track = {
      ...track("conflicting", 10, "Same Source"),
      bvid: canonical.bvid,
      cid: canonical.cid,
    };

    expect(() =>
      selectDailyRecommendations({
        candidates: asCandidates([canonical, conflicting]),
        blocklist: { blockedTrackIds: [] },
        model: createRecommendationModelV1(),
        policy: noDiversityPolicy,
        localDateKey: "2026-08-11",
      }),
    ).toThrow(ConflictingRecommendationSourceCandidateError);
  });
});

function track(id: string, uploaderMid: number, title: string): Track {
  const base = testTrack({ id, bvid: `BV-${id}`, cid: `cid-${id}` });
  return {
    ...base,
    bilibiliSnapshot: {
      ...base.bilibiliSnapshot,
      title,
      uploaderMid,
      uploaderName: `UP ${uploaderMid}`,
    },
  };
}

function asCandidates(tracks: readonly Track[]): readonly RecommendationCandidate[] {
  return tracks.map((value) => ({ track: value }));
}

function fixedRandom(value: number): RandomSource {
  return { nextUnit: () => value };
}

function score(
  model: ReturnType<typeof createRecommendationModelV1>,
  value: Track,
): number {
  return recommendationProbability(model, recommendationFeaturesForTrack(value));
}

function eventIdentity(eventId: string, trackId: string) {
  return {
    eventId,
    occurredAt: "2026-08-11T08:00:00.000Z",
    trackId,
  } as const;
}

function event(
  eventId: string,
  kind: Exclude<
    RecommendationBehaviorLog["events"][number]["kind"],
    "playDuration"
  >,
  trackId: string,
): RecommendationBehaviorLog["events"][number] {
  return { ...eventIdentity(eventId, trackId), kind };
}
