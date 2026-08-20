import {
  setRecommendationExclusionInAggregate,
  unblockTrackInAggregate,
  type MusicLibraryAggregate,
} from "../../application/musicLibraryAggregate";
import {
  unblockRecommendationExclusion,
  type RecommendationExclusion,
} from "../../domain/recommendationExclusion";

export interface RecommendationUnblockMutation {
  readonly aggregate: MusicLibraryAggregate;
  readonly trackId: string;
  readonly unblocked: boolean;
  readonly exclusion: RecommendationExclusion | null;
}

export type PersistRecommendationUnblock = (
  aggregate: MusicLibraryAggregate,
  exclusion: RecommendationExclusion | null,
  legacyTrackId: string | null,
) => Promise<void>;

export function planRecommendationUnblockMutation(
  aggregate: MusicLibraryAggregate,
  trackId: string,
): RecommendationUnblockMutation {
  const existing = (aggregate.recommendationExclusions ?? []).find(({ id }) => id === trackId);
  if (existing) {
    const exclusion = unblockRecommendationExclusion(existing);
    const next = exclusion === existing
      ? aggregate
      : setRecommendationExclusionInAggregate(aggregate, exclusion);
    return { aggregate: next, trackId, unblocked: next !== aggregate, exclusion };
  }
  if (!aggregate.recommendationBlocklist.blockedTrackIds.includes(trackId)) {
    return { aggregate, trackId, unblocked: false, exclusion: null };
  }
  const next = unblockTrackInAggregate(aggregate, trackId);
  return { aggregate: next, trackId, unblocked: next !== aggregate, exclusion: null };
}

export async function executeRecommendationUnblockMutation(
  aggregate: MusicLibraryAggregate,
  trackId: string,
  persist: PersistRecommendationUnblock,
): Promise<RecommendationUnblockMutation> {
  const mutation = planRecommendationUnblockMutation(aggregate, trackId);
  if (mutation.unblocked) {
    await persist(
      mutation.aggregate,
      mutation.exclusion,
      mutation.exclusion ? null : mutation.trackId,
    );
  }
  return mutation;
}
