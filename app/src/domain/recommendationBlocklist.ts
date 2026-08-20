import type { TrackId } from "./track";

export interface RecommendationBlocklist {
  readonly blockedTrackIds: readonly TrackId[];
}

export function createRecommendationBlocklist(): RecommendationBlocklist {
  return { blockedTrackIds: [] };
}

export function blockTrackForRecommendations(
  blocklist: RecommendationBlocklist,
  trackId: TrackId,
): RecommendationBlocklist {
  if (blocklist.blockedTrackIds.includes(trackId)) {
    return blocklist;
  }

  return {
    blockedTrackIds: [...blocklist.blockedTrackIds, trackId],
  };
}

export function unblockTrackForRecommendations(
  blocklist: RecommendationBlocklist,
  trackId: TrackId,
): RecommendationBlocklist {
  if (!blocklist.blockedTrackIds.includes(trackId)) return blocklist;
  return {
    blockedTrackIds: blocklist.blockedTrackIds.filter(
      (blockedTrackId) => blockedTrackId !== trackId,
    ),
  };
}

export function excludeBlockedRecommendationCandidates(
  blocklist: RecommendationBlocklist,
  candidateTrackIds: readonly TrackId[],
): readonly TrackId[] {
  const blockedTrackIds = new Set(blocklist.blockedTrackIds);
  return candidateTrackIds.filter((trackId) => !blockedTrackIds.has(trackId));
}

/** Input for a future ranker; feature propagation and weights remain undecided. */
export function recommendationNegativeFeedback(
  blocklist: RecommendationBlocklist,
): readonly TrackId[] {
  return blocklist.blockedTrackIds;
}
