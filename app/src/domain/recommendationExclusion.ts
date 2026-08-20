import type { Track, TrackId } from "./track";

export const RECOMMENDATION_EXCLUSION_FEATURE_RETENTION_DAYS = 30 as const;

export interface RecommendationExclusionFeatures {
  readonly title: string;
  readonly uploaderMid: number;
  readonly uploaderName: string;
}

export interface RecommendationExclusion {
  readonly id: TrackId;
  readonly bvid: string;
  readonly cid: string;
  readonly blocked: boolean;
  readonly blockedAt: string;
  readonly features: RecommendationExclusionFeatures | null;
}

export class InvalidRecommendationExclusionTimeError extends Error {
  constructor(readonly field: "blockedAt" | "observedAt") {
    super(`Invalid recommendation exclusion time: ${field}`);
    this.name = "InvalidRecommendationExclusionTimeError";
  }
}

export function recommendationExclusionFromTrack(
  track: Track,
  blockedAt: string,
): RecommendationExclusion {
  requireCanonicalInstant(blockedAt, "blockedAt");
  return {
    id: track.id,
    bvid: track.bvid,
    cid: track.cid,
    blocked: true,
    blockedAt,
    features: {
      title: track.bilibiliSnapshot.title,
      uploaderMid: track.bilibiliSnapshot.uploaderMid,
      uploaderName: track.bilibiliSnapshot.uploaderName,
    },
  };
}

export function unblockRecommendationExclusion(
  exclusion: RecommendationExclusion,
): RecommendationExclusion {
  return exclusion.blocked ? { ...exclusion, blocked: false } : exclusion;
}

export function compactRecommendationExclusionFeatures(
  exclusion: RecommendationExclusion,
  observedAt: string,
): RecommendationExclusion {
  const observedAtMillis = requireCanonicalInstant(observedAt, "observedAt");
  const blockedAtMillis = requireCanonicalInstant(exclusion.blockedAt, "blockedAt");
  if (observedAtMillis < blockedAtMillis) {
    throw new InvalidRecommendationExclusionTimeError("observedAt");
  }
  const retentionMillis =
    RECOMMENDATION_EXCLUSION_FEATURE_RETENTION_DAYS * 24 * 60 * 60 * 1_000;
  return exclusion.features && observedAtMillis - blockedAtMillis >= retentionMillis
    ? { ...exclusion, features: null }
    : exclusion;
}

export function activeRecommendationExclusionTrackIds(
  exclusions: readonly RecommendationExclusion[],
): readonly TrackId[] {
  return exclusions.filter(({ blocked }) => blocked).map(({ id }) => id);
}

function requireCanonicalInstant(
  value: string,
  field: "blockedAt" | "observedAt",
): number {
  const millis = Date.parse(value);
  if (!Number.isFinite(millis) || new Date(millis).toISOString() !== value) {
    throw new InvalidRecommendationExclusionTimeError(field);
  }
  return millis;
}
