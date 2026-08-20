import {
  setRecommendationExclusionInAggregate,
  TrackIdConflictError,
  type MusicLibraryAggregate,
} from "../../application/musicLibraryAggregate";
import { hasSameBilibiliSource, type Track } from "../../domain/track";
import {
  recommendationExclusionFromTrack,
  type RecommendationExclusion,
} from "../../domain/recommendationExclusion";

export interface RecommendationBlockMutation {
  readonly aggregate: MusicLibraryAggregate;
  readonly trackId: string;
  readonly blocked: boolean;
  readonly exclusion: RecommendationExclusion;
}

export type PersistRecommendationBlock = (
  aggregate: MusicLibraryAggregate,
  exclusion: RecommendationExclusion,
) => Promise<void>;

export function planRecommendationBlockMutation(
  aggregate: MusicLibraryAggregate,
  candidate: Track,
  blockedAt: string,
): RecommendationBlockMutation {
  const conflictingTrack = aggregate.tracks.find(({ id }) => id === candidate.id);
  if (conflictingTrack && !hasSameBilibiliSource(conflictingTrack, candidate)) {
    throw new TrackIdConflictError(candidate.id);
  }
  const conflictingExclusion = (aggregate.recommendationExclusions ?? []).find(
    ({ id }) => id === candidate.id,
  );
  if (conflictingExclusion && (
    conflictingExclusion.bvid !== candidate.bvid || conflictingExclusion.cid !== candidate.cid
  )) {
    throw new TrackIdConflictError(candidate.id);
  }
  const canonical = aggregate.tracks.find((track) => hasSameBilibiliSource(track, candidate)) ?? candidate;
  const existing = (aggregate.recommendationExclusions ?? []).find(
    ({ bvid, cid }) => bvid === candidate.bvid && cid === candidate.cid,
  );
  const exclusion = recommendationExclusionFromTrack(canonical, blockedAt);
  const next = existing?.blocked
    ? aggregate
    : setRecommendationExclusionInAggregate(aggregate, exclusion);
  return {
    aggregate: next,
    trackId: exclusion.id,
    blocked: next !== aggregate,
    exclusion,
  };
}

export async function executeRecommendationBlockMutation(
  aggregate: MusicLibraryAggregate,
  candidate: Track,
  blockedAt: string,
  persist: PersistRecommendationBlock,
): Promise<RecommendationBlockMutation> {
  const mutation = planRecommendationBlockMutation(aggregate, candidate, blockedAt);
  if (mutation.blocked) {
    await persist(mutation.aggregate, mutation.exclusion);
  }
  return mutation;
}
