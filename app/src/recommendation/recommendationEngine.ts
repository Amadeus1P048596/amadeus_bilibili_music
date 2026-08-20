import type { RecommendationBlocklist } from "../domain/recommendationBlocklist";
import type { Track } from "../domain/track";
import {
  normalizedTitleTokens,
  recommendationFeaturesForTrack,
} from "./recommendationFeatures";
import {
  recommendationLogit,
  recommendationProbability,
  type RecommendationModelV1,
} from "./recommendationModel";
import type { RecommendationPolicyV1 } from "./recommendationPolicy";

export const DAILY_RECOMMENDATION_SIZE = 30 as const;
export const DAILY_MAX_TRACKS_PER_VIDEO = 2 as const;
export const DAILY_MAX_TRACKS_PER_UGC_SEASON = 2 as const;

export interface RecommendationCandidate {
  readonly track: Track;
}

export interface RankedRecommendationCandidate extends RecommendationCandidate {
  readonly modelScore: number;
  readonly selectionScore: number;
}

export interface DailyRecommendations {
  readonly localDateKey: string;
  readonly tracks: readonly Track[];
}

export interface RandomSource {
  /** Returns a value in the half-open interval [0, 1). */
  nextUnit(): number;
}

export class InvalidLocalDateKeyError extends Error {
  constructor(localDateKey: string) {
    super(`Invalid local date key: ${localDateKey}`);
    this.name = "InvalidLocalDateKeyError";
  }
}

export class InvalidRadioTemperatureError extends Error {
  constructor(temperature: number) {
    super(`Radio temperature must be positive and finite: ${temperature}`);
    this.name = "InvalidRadioTemperatureError";
  }
}

export class InvalidRandomSourceValueError extends Error {
  constructor(value: number) {
    super(`Random source must return a value in [0, 1): ${value}`);
    this.name = "InvalidRandomSourceValueError";
  }
}

export class ConflictingRecommendationCandidateError extends Error {
  constructor(trackId: string) {
    super(`Conflicting recommendation candidates share track id: ${trackId}`);
    this.name = "ConflictingRecommendationCandidateError";
  }
}

export class ConflictingRecommendationSourceCandidateError extends Error {
  constructor(bvid: string, cid: string) {
    super(`Recommendation source belongs to multiple tracks: ${bvid}/${cid}`);
    this.name = "ConflictingRecommendationSourceCandidateError";
  }
}

export function selectDailyRecommendations(input: {
  readonly candidates: readonly RecommendationCandidate[];
  readonly blocklist: RecommendationBlocklist;
  readonly model: RecommendationModelV1;
  readonly policy: RecommendationPolicyV1;
  /** Supplied by the current device; timezone interpretation stays outside. */
  readonly localDateKey: string;
}): DailyRecommendations {
  assertLocalDateKey(input.localDateKey);
  const ranked = rankEligibleCandidates(
    input.candidates,
    input.blocklist,
    input.model,
    input.localDateKey,
  );
  const diversified = diversifyCandidates(ranked, input.policy);
  return {
    localDateKey: input.localDateKey,
    tracks: limitDailyTracksPerVideo(diversified).map(({ track }) => track),
  };
}

function limitDailyTracksPerVideo(
  ranked: readonly RankedRecommendationCandidate[],
): readonly RankedRecommendationCandidate[] {
  const result: RankedRecommendationCandidate[] = [];
  const countsByBvid = new Map<string, number>();
  const countsBySeason = new Map<number, number>();
  for (const candidate of ranked) {
    const count = countsByBvid.get(candidate.track.bvid) ?? 0;
    if (count >= DAILY_MAX_TRACKS_PER_VIDEO) continue;
    const seasonId = candidate.track.ugcSeasonId ?? null;
    if (seasonId !== null && (countsBySeason.get(seasonId) ?? 0) >= DAILY_MAX_TRACKS_PER_UGC_SEASON) continue;
    result.push(candidate);
    countsByBvid.set(candidate.track.bvid, count + 1);
    if (seasonId !== null) countsBySeason.set(seasonId, (countsBySeason.get(seasonId) ?? 0) + 1);
    if (result.length === DAILY_RECOMMENDATION_SIZE) break;
  }
  return result;
}

/** Selects exactly one next radio item without owning an unconfirmed queue window. */
export function selectNextRadioRecommendation(input: {
  readonly candidates: readonly RecommendationCandidate[];
  readonly blocklist: RecommendationBlocklist;
  readonly model: RecommendationModelV1;
  readonly temperature: number;
  readonly randomSource: RandomSource;
}): Track | null {
  if (!Number.isFinite(input.temperature) || input.temperature <= 0) {
    throw new InvalidRadioTemperatureError(input.temperature);
  }
  const ranked = rankEligibleCandidates(
    input.candidates,
    input.blocklist,
    input.model,
    "radio",
  );
  if (ranked.length === 0) return null;

  const maxLogit = Math.max(
    ...ranked.map(({ track }) =>
      recommendationLogit(input.model, recommendationFeaturesForTrack(track)),
    ),
  );
  const weighted = ranked.map((candidate) => ({
    candidate,
    weight: Math.exp(
      (recommendationLogit(
        input.model,
        recommendationFeaturesForTrack(candidate.track),
      ) -
        maxLogit) /
        input.temperature,
    ),
  }));
  const totalWeight = weighted.reduce((sum, { weight }) => sum + weight, 0);
  const random = input.randomSource.nextUnit();
  if (!Number.isFinite(random) || random < 0 || random >= 1) {
    throw new InvalidRandomSourceValueError(random);
  }
  const target = random * totalWeight;
  let cumulative = 0;
  for (const { candidate, weight } of weighted) {
    cumulative += weight;
    if (target < cumulative) return candidate.track;
  }
  return weighted[weighted.length - 1].candidate.track;
}

function rankEligibleCandidates(
  candidates: readonly RecommendationCandidate[],
  blocklist: RecommendationBlocklist,
  model: RecommendationModelV1,
  deterministicKey: string,
): readonly RankedRecommendationCandidate[] {
  const blocked = new Set(blocklist.blockedTrackIds);
  return deduplicateCandidates(candidates)
    .filter(
      ({ track }) =>
        track.availability !== "unavailable" && !blocked.has(track.id),
    )
    .map((candidate) => {
      const score = recommendationProbability(
        model,
        recommendationFeaturesForTrack(candidate.track),
      );
      return { ...candidate, modelScore: score, selectionScore: score };
    })
    .sort((left, right) => {
      const scoreOrder = right.modelScore - left.modelScore;
      if (scoreOrder !== 0) return scoreOrder;
      const leftTie = stableHash(`${deterministicKey}\0${left.track.id}`);
      const rightTie = stableHash(`${deterministicKey}\0${right.track.id}`);
      return leftTie - rightTie || left.track.id.localeCompare(right.track.id);
    });
}

function diversifyCandidates(
  ranked: readonly RankedRecommendationCandidate[],
  policy: RecommendationPolicyV1,
): readonly RankedRecommendationCandidate[] {
  const remaining = [...ranked];
  const result: RankedRecommendationCandidate[] = [];
  const uploaderCounts = new Map<number, number>();
  const titleTokenCounts = new Map<string, number>();

  while (remaining.length > 0) {
    let bestIndex = 0;
    let bestScore = diversityScore(
      remaining[0],
      uploaderCounts,
      titleTokenCounts,
      policy,
    );
    for (let index = 1; index < remaining.length; index += 1) {
      const score = diversityScore(
        remaining[index],
        uploaderCounts,
        titleTokenCounts,
        policy,
      );
      if (score > bestScore) {
        bestIndex = index;
        bestScore = score;
      }
    }

    const [selected] = remaining.splice(bestIndex, 1);
    result.push({ ...selected, selectionScore: bestScore });
    const snapshot = selected.track.bilibiliSnapshot;
    uploaderCounts.set(
      snapshot.uploaderMid,
      (uploaderCounts.get(snapshot.uploaderMid) ?? 0) + 1,
    );
    for (const token of normalizedTitleTokens(snapshot.title)) {
      titleTokenCounts.set(token, (titleTokenCounts.get(token) ?? 0) + 1);
    }
  }
  return result;
}

function diversityScore(
  candidate: RankedRecommendationCandidate,
  uploaderCounts: ReadonlyMap<number, number>,
  titleTokenCounts: ReadonlyMap<string, number>,
  policy: RecommendationPolicyV1,
): number {
  const snapshot = candidate.track.bilibiliSnapshot;
  const uploaderPenalty =
    (uploaderCounts.get(snapshot.uploaderMid) ?? 0) *
    policy.diversity.repeatedUploaderPenalty;
  const repeatedTokenCount = normalizedTitleTokens(snapshot.title).reduce(
    (sum, token) => sum + (titleTokenCounts.get(token) ?? 0),
    0,
  );
  return (
    candidate.modelScore -
    uploaderPenalty -
    repeatedTokenCount * policy.diversity.repeatedTitleTokenPenalty
  );
}

function deduplicateCandidates(
  candidates: readonly RecommendationCandidate[],
): readonly RecommendationCandidate[] {
  const byTrackId = new Map<string, RecommendationCandidate>();
  const trackIdBySource = new Map<string, string>();
  for (const candidate of candidates) {
    const sourceKey = `${candidate.track.bvid}\0${candidate.track.cid}`;
    const sourceTrackId = trackIdBySource.get(sourceKey);
    if (sourceTrackId !== undefined && sourceTrackId !== candidate.track.id) {
      throw new ConflictingRecommendationSourceCandidateError(
        candidate.track.bvid,
        candidate.track.cid,
      );
    }
    trackIdBySource.set(sourceKey, candidate.track.id);

    const existing = byTrackId.get(candidate.track.id);
    if (!existing) {
      byTrackId.set(candidate.track.id, candidate);
      continue;
    }
    if (candidateFingerprint(existing.track) !== candidateFingerprint(candidate.track)) {
      throw new ConflictingRecommendationCandidateError(candidate.track.id);
    }
  }
  return [...byTrackId.values()];
}

function candidateFingerprint(track: Track): string {
  return JSON.stringify({
    id: track.id,
    bvid: track.bvid,
    cid: track.cid,
    availability: track.availability,
    uploaderMid: track.bilibiliSnapshot.uploaderMid,
    title: track.bilibiliSnapshot.title,
  });
}

function assertLocalDateKey(localDateKey: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDateKey)) {
    throw new InvalidLocalDateKeyError(localDateKey);
  }
  const parsed = new Date(`${localDateKey}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== localDateKey) {
    throw new InvalidLocalDateKeyError(localDateKey);
  }
}

function stableHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
