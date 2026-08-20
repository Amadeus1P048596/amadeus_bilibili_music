import {
  removeOrphanTrackFromAggregate,
  setRecommendationExclusionInAggregate,
  type MusicLibraryAggregate,
} from "./musicLibraryAggregate";
import {
  compactRecommendationExclusionFeatures,
  recommendationExclusionFromTrack,
  type RecommendationExclusion,
} from "../domain/recommendationExclusion";

export interface RecommendationExclusionMaintenancePlan {
  readonly aggregate: MusicLibraryAggregate;
  readonly exclusionsToPersist: readonly RecommendationExclusion[];
  readonly legacyTrackIdsToUnblock: readonly string[];
  readonly orphanTrackIdsToDelete: readonly string[];
  readonly changed: boolean;
}

export function planRecommendationExclusionMaintenance(
  aggregate: MusicLibraryAggregate,
  observedAt: string,
): RecommendationExclusionMaintenancePlan {
  let next = aggregate;
  const exclusionsToPersist: RecommendationExclusion[] = [];
  const legacyTrackIdsToUnblock: string[] = [];
  const orphanTrackIdsToDelete: string[] = [];

  for (const exclusion of aggregate.recommendationExclusions ?? []) {
    const compacted = compactRecommendationExclusionFeatures(exclusion, observedAt);
    if (compacted !== exclusion) {
      next = setRecommendationExclusionInAggregate(next, compacted);
      exclusionsToPersist.push(compacted);
    }
  }

  const representedIds = new Set(
    (aggregate.recommendationExclusions ?? []).map(({ id }) => id),
  );
  for (const trackId of aggregate.recommendationBlocklist.blockedTrackIds) {
    if (representedIds.has(trackId)) continue;
    const track = aggregate.tracks.find(({ id }) => id === trackId);
    if (!track) continue;
    const exclusion = recommendationExclusionFromTrack(track, observedAt);
    next = setRecommendationExclusionInAggregate(next, exclusion);
    exclusionsToPersist.push(exclusion);
    legacyTrackIdsToUnblock.push(trackId);
    const withoutOrphan = removeOrphanTrackFromAggregate(next, trackId);
    if (withoutOrphan !== next) {
      next = withoutOrphan;
      orphanTrackIdsToDelete.push(trackId);
    }
  }

  return {
    aggregate: next,
    exclusionsToPersist,
    legacyTrackIdsToUnblock,
    orphanTrackIdsToDelete,
    changed:
      exclusionsToPersist.length > 0 ||
      legacyTrackIdsToUnblock.length > 0 ||
      orphanTrackIdsToDelete.length > 0,
  };
}
