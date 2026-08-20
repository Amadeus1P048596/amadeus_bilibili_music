import type { TrackId } from "./track";

interface RecommendationBehaviorEventIdentity {
  readonly eventId: string;
  readonly occurredAt: string;
  readonly trackId: TrackId;
}

export type RecommendationBehaviorEvent = RecommendationBehaviorEventIdentity & (
  | { readonly kind: "complete" }
  | {
      readonly kind: "playDuration";
      readonly playedDurationMillis: number;
    }
  | { readonly kind: "skip" }
  | { readonly kind: "replay" }
  | { readonly kind: "playlistAdd" }
  | { readonly kind: "playlistRemove" }
  | { readonly kind: "like" }
  | { readonly kind: "block" }
  | { readonly kind: "searchClick" }
);

export interface RecommendationBehaviorLog {
  readonly events: readonly RecommendationBehaviorEvent[];
}

export function createRecommendationBehaviorLog(): RecommendationBehaviorLog {
  return { events: [] };
}

export function appendRecommendationBehavior(
  log: RecommendationBehaviorLog,
  event: RecommendationBehaviorEvent,
): RecommendationBehaviorLog {
  return { events: [...log.events, event] };
}

// TODO(recommendation): signal aggregation and uncalibrated signal weighting
// remain undefined. Block-related model feedback decay is defined by policy.
