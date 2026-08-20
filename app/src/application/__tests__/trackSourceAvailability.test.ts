import { describe, expect, it } from "vitest";

import { testTrack } from "../../domain/__tests__/fixtures";
import type { Track } from "../../domain/track";
import { TrackNotFoundError } from "../musicLibraryAggregate";
import {
  InvalidTrackSourceAvailabilityObservationError,
  applyTrackSourceAvailabilityObservation,
} from "../trackSourceAvailability";

const observedAt = "2026-08-11T10:00:00.000Z";

describe("applyTrackSourceAvailabilityObservation", () => {
  it("stores a confirmed unavailable reason without changing the source identity", () => {
    const original = track({ id: "track-a", bvid: "BV1old", cid: "101" });
    const aggregate = aggregateWith(original);

    const result = applyTrackSourceAvailabilityObservation(aggregate, {
      trackId: original.id,
      observedAt,
      observation: {
        kind: "confirmed_unavailable",
        reason: {
          kind: "video_part_missing",
          bvid: original.bvid,
          cid: original.cid,
        },
      },
    });

    expect(result.tracks[0]).toMatchObject({
      bvid: "BV1old",
      cid: "101",
      availability: "unavailable",
      unavailableReason: "B站视频 BV1old 中已找不到分P CID 101",
      updatedAt: observedAt,
    });
  });

  it("keeps ambiguous remote failures typed as unknown instead of guessing removal", () => {
    const original = track({ id: "track-a" });

    const result = applyTrackSourceAvailabilityObservation(
      aggregateWith(original),
      {
        trackId: original.id,
        observedAt,
        observation: {
          kind: "unknown",
          reason: { kind: "probe_failed" },
        },
      },
    );

    expect(result.tracks[0]).toMatchObject({
      availability: "unknown",
      unavailableReason: "B站请求失败，暂时无法确认播放源状态",
    });
  });

  it("clears the previous reason only after confirmed availability", () => {
    const original = track({
      id: "track-a",
      availability: "unknown",
      unavailableReason: "temporary failure",
    });

    const result = applyTrackSourceAvailabilityObservation(
      aggregateWith(original),
      {
        trackId: original.id,
        observedAt,
        observation: { kind: "confirmed_available" },
      },
    );

    expect(result.tracks[0]).toMatchObject({
      availability: "available",
      unavailableReason: null,
    });
  });

  it("rejects unknown tracks and malformed typed reasons", () => {
    const aggregate = aggregateWith(track({ id: "track-a" }));

    expect(() =>
      applyTrackSourceAvailabilityObservation(aggregate, {
        trackId: "missing",
        observedAt,
        observation: { kind: "confirmed_available" },
      }),
    ).toThrow(TrackNotFoundError);
    expect(() =>
      applyTrackSourceAvailabilityObservation(aggregate, {
        trackId: "track-a",
        observedAt,
        observation: {
          kind: "confirmed_unavailable",
          reason: { kind: "video_part_missing", bvid: "", cid: "" },
        },
      }),
    ).toThrow(InvalidTrackSourceAvailabilityObservationError);
  });

  it("returns the same aggregate for the same status and observation time", () => {
    const original = track({
      id: "track-a",
      availability: "unknown",
      unavailableReason: "B站请求失败，暂时无法确认播放源状态",
      updatedAt: observedAt,
    });
    const aggregate = aggregateWith(original);

    const result = applyTrackSourceAvailabilityObservation(aggregate, {
      trackId: original.id,
      observedAt,
      observation: { kind: "unknown", reason: { kind: "probe_failed" } },
    });

    expect(result).toBe(aggregate);
  });
});

function aggregateWith(track: Track) {
  return {
    tracks: [track],
    library: {
      playlists: [{ id: "liked", kind: "liked" as const, name: "我喜欢的音乐" }],
      entries: [],
    },
    recommendationBlocklist: { blockedTrackIds: [] },
  };
}

function track(overrides: Partial<Track> = {}): Track {
  return {
    ...testTrack({ id: "track", bvid: "BV1track", cid: "101" }),
    ...overrides,
  };
}
