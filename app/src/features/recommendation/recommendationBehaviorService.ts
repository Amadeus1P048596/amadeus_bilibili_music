import type { TrackId } from "../../domain/track";
import {
  createRecommendationBehaviorBridge,
  type AppendRecommendationBehaviorResult,
  type RecommendationBehaviorBridge,
  type RecommendationBehaviorEvent,
  type RecommendationBehaviorLog,
} from "../../infrastructure/recommendation";

export interface RecommendationBehaviorIdentity {
  readonly eventId: string;
  readonly occurredAt: string;
  readonly trackId: TrackId;
}

export type RecommendationBehaviorIdentityFactory = (
  trackId: TrackId,
) => RecommendationBehaviorIdentity;

export interface RecordedRecommendationBehavior {
  readonly event: RecommendationBehaviorEvent;
  readonly result: AppendRecommendationBehaviorResult;
}

export interface RecommendationBehaviorService {
  readBehaviorEvents(): Promise<RecommendationBehaviorLog>;
  recordComplete(trackId: TrackId): Promise<RecordedRecommendationBehavior>;
  recordPlayedDuration(
    trackId: TrackId,
    playedDurationMillis: number,
  ): Promise<RecordedRecommendationBehavior>;
  recordSkip(trackId: TrackId): Promise<RecordedRecommendationBehavior>;
  recordReplay(trackId: TrackId): Promise<RecordedRecommendationBehavior>;
  recordPlaylistAdd(trackId: TrackId): Promise<RecordedRecommendationBehavior>;
  recordPlaylistRemove(trackId: TrackId): Promise<RecordedRecommendationBehavior>;
  recordLike(trackId: TrackId): Promise<RecordedRecommendationBehavior>;
  recordBlock(trackId: TrackId): Promise<RecordedRecommendationBehavior>;
  recordSearchClick(trackId: TrackId): Promise<RecordedRecommendationBehavior>;
}

const createDefaultIdentity: RecommendationBehaviorIdentityFactory = (trackId) => {
  if (typeof globalThis.crypto?.randomUUID !== "function") {
    throw new Error("A secure eventId generator is unavailable");
  }
  return {
    eventId: globalThis.crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
    trackId,
  };
};

export function createRecommendationBehaviorService(
  bridge: RecommendationBehaviorBridge = createRecommendationBehaviorBridge(),
  createIdentity: RecommendationBehaviorIdentityFactory = createDefaultIdentity,
): RecommendationBehaviorService {
  const append = async (
    event: RecommendationBehaviorEvent,
  ): Promise<RecordedRecommendationBehavior> => ({
    event,
    result: await bridge.appendBehaviorEvent(event),
  });

  const identity = (trackId: TrackId): RecommendationBehaviorIdentity => {
    if (!trackId.trim()) {
      throw new Error("trackId must not be empty");
    }
    return createIdentity(trackId);
  };

  return {
    readBehaviorEvents: () => bridge.readBehaviorEvents(),
    recordComplete: (trackId) => append({ ...identity(trackId), kind: "complete" }),
    recordPlayedDuration: (trackId, playedDurationMillis) => {
      if (!Number.isSafeInteger(playedDurationMillis) || playedDurationMillis < 0) {
        throw new RangeError("playedDurationMillis must be an unsigned safe integer");
      }
      return append({
        ...identity(trackId),
        kind: "playDuration",
        playedDurationMillis,
      });
    },
    recordSkip: (trackId) => append({ ...identity(trackId), kind: "skip" }),
    recordReplay: (trackId) => append({ ...identity(trackId), kind: "replay" }),
    recordPlaylistAdd: (trackId) =>
      append({ ...identity(trackId), kind: "playlistAdd" }),
    recordPlaylistRemove: (trackId) =>
      append({ ...identity(trackId), kind: "playlistRemove" }),
    recordLike: (trackId) => append({ ...identity(trackId), kind: "like" }),
    recordBlock: (trackId) => append({ ...identity(trackId), kind: "block" }),
    recordSearchClick: (trackId) =>
      append({ ...identity(trackId), kind: "searchClick" }),
  };
}
