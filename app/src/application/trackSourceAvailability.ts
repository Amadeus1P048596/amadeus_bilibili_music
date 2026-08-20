import {
  TrackNotFoundError,
  type MusicLibraryAggregate,
} from "./musicLibraryAggregate";
import type { TrackAvailability, TrackId } from "../domain/track";

export type TrackSourceAvailabilityObservation =
  | { readonly kind: "confirmed_available" }
  | {
      readonly kind: "confirmed_unavailable";
      readonly reason: {
        readonly kind: "video_part_missing";
        readonly bvid: string;
        readonly cid: string;
      };
    }
  | {
      /** Used when a remote failure cannot reliably distinguish removal from a transient error. */
      readonly kind: "unknown";
      readonly reason:
        | { readonly kind: "probe_failed" }
        | { readonly kind: "probe_contract_changed" }
        | { readonly kind: "invalid_track_source" };
    };

export class InvalidTrackSourceAvailabilityObservationError extends Error {
  constructor(readonly field: "observedAt" | "reason") {
    super(`Invalid track source availability observation: ${field}`);
    this.name = "InvalidTrackSourceAvailabilityObservationError";
  }
}

export function applyTrackSourceAvailabilityObservation(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly trackId: TrackId;
    readonly observedAt: string;
    readonly observation: TrackSourceAvailabilityObservation;
  },
): MusicLibraryAggregate {
  assertCanonicalTimestamp(input.observedAt);
  const trackIndex = aggregate.tracks.findIndex(({ id }) => id === input.trackId);
  if (trackIndex < 0) throw new TrackNotFoundError(input.trackId);

  const status = statusFromObservation(input.observation);
  const current = aggregate.tracks[trackIndex];
  if (
    current.availability === status.availability &&
    current.unavailableReason === status.reason &&
    current.updatedAt === input.observedAt
  ) {
    return aggregate;
  }

  const tracks = [...aggregate.tracks];
  tracks[trackIndex] = {
    ...current,
    availability: status.availability,
    unavailableReason: status.reason,
    updatedAt: input.observedAt,
  };
  return { ...aggregate, tracks };
}

function statusFromObservation(
  observation: TrackSourceAvailabilityObservation,
): {
  readonly availability: TrackAvailability;
  readonly reason: string | null;
} {
  switch (observation.kind) {
    case "confirmed_available":
      return { availability: "available", reason: null };
    case "confirmed_unavailable":
      return {
        availability: "unavailable",
        reason: safeReasonText(observation.reason),
      };
    case "unknown":
      return {
        availability: "unknown",
        reason: safeReasonText(observation.reason),
      };
  }
}

function safeReasonText(
  reason: Exclude<
    TrackSourceAvailabilityObservation,
    { readonly kind: "confirmed_available" }
  >["reason"],
): string {
  switch (reason.kind) {
    case "video_part_missing":
      if (!reason.bvid.trim() || !reason.cid.trim()) {
        throw new InvalidTrackSourceAvailabilityObservationError("reason");
      }
      return `B站视频 ${reason.bvid} 中已找不到分P CID ${reason.cid}`;
    case "probe_failed":
      return "B站请求失败，暂时无法确认播放源状态";
    case "probe_contract_changed":
      return "B站响应结构无法识别，暂时无法确认播放源状态";
    case "invalid_track_source":
      return "本地播放源标识无效，暂时无法确认播放源状态";
  }
}

function assertCanonicalTimestamp(value: string): void {
  const millis = Date.parse(value);
  if (Number.isNaN(millis) || new Date(millis).toISOString() !== value) {
    throw new InvalidTrackSourceAvailabilityObservationError("observedAt");
  }
}
