import { describe, expect, it } from "vitest";

import type { MusicLibraryAggregate } from "../musicLibraryAggregate";
import {
  RecommendationSeedSelector,
  type SeedSelectionPolicy,
} from "../recommendationSeedSelector";
import type {
  RecommendationBehaviorEvent,
  RecommendationBehaviorLog,
} from "../../domain/recommendationBehavior";
import type { PlaylistEntry } from "../../domain/playlist";
import type { Track } from "../../domain/track";

const selector = new RecommendationSeedSelector();
const likedFirstPolicy: SeedSelectionPolicy = {
  maxSeeds: 30,
  sourcePriority: ["liked", "playlist", "behavior"],
  allowedBehaviorKinds: ["complete", "replay", "like"],
};

describe("RecommendationSeedSelector", () => {
  it("honors explicit liked priority before newer playlist or behavior sources", () => {
    const likedTrack = track("liked-track", "BV1liked", "101");
    const playlistTrack = track("playlist-track", "BV1playlist", "201");
    const behaviorTrack = track("behavior-track", "BV1behavior", "301");
    const aggregate = library(
      [likedTrack, playlistTrack, behaviorTrack],
      [
        entry("liked-entry", "liked", likedTrack.id),
        entry("regular-entry", "regular", playlistTrack.id),
      ],
    );
    const log = behaviorLog([
      behavior("behavior-event", "replay", behaviorTrack.id, "2026-08-11T12:00:00.000Z"),
      behavior("playlist-event", "replay", playlistTrack.id, "2026-08-11T13:00:00.000Z"),
    ]);

    const result = selector.select(aggregate, log, likedFirstPolicy);

    expect(result.seeds.map(({ bvid }) => bvid)).toEqual([
      "BV1liked",
      "BV1playlist",
      "BV1behavior",
    ]);
    expect(result.seeds[0].reasons[0]).toMatchObject({ source: "liked" });
  });

  it("excludes blocked BVIDs and never turns block events into reasons", () => {
    const blocklisted = track("blocklisted", "BV1blocklisted", "101");
    const blockedPart = track("blocked-part", "BV1eventBlocked", "201");
    const otherPart = track("other-part", "BV1eventBlocked", "202");
    const allowed = track("allowed", "BV1allowed", "201");
    const aggregate = library(
      [blocklisted, blockedPart, otherPart, allowed],
      [
        entry("blocklisted-entry", "liked", blocklisted.id),
        entry("event-blocked-entry", "liked", otherPart.id),
        entry("allowed-entry", "liked", allowed.id),
      ],
      [blocklisted.id],
    );
    const log = behaviorLog([
      behavior("block-event", "block", blockedPart.id),
      behavior("replay-event", "replay", otherPart.id),
    ]);

    const result = selector.select(aggregate, log, likedFirstPolicy);

    expect(result.seeds.map(({ bvid }) => bvid)).toEqual(["BV1allowed"]);
    expect(
      result.seeds
        .flatMap(({ reasons }) => reasons)
        .filter((reason) => reason.source === "behavior")
        .map((reason) => reason.eventId),
    ).not.toContain("block-event");
  });

  it("deduplicates multiple parts of one video and aggregates their reasons", () => {
    const firstPart = track("part-1", "BV1multi", "101");
    const secondPart = track("part-2", "BV1multi", "102");
    const aggregate = library(
      [firstPart, secondPart],
      [
        entry("liked-part", "liked", firstPart.id),
        entry("playlist-part", "regular", secondPart.id),
      ],
    );
    const log = behaviorLog([
      behavior("replay-part", "replay", secondPart.id),
    ]);

    const result = selector.select(aggregate, log, likedFirstPolicy);

    expect(result.seeds).toHaveLength(1);
    expect(result.seeds[0].bvid).toBe("BV1multi");
    expect(result.seeds[0].reasons.map(({ source }) => source)).toEqual([
      "liked",
      "playlist",
      "behavior",
    ]);
  });

  it("only treats behavior kinds explicitly allowed by policy as seed signals", () => {
    const skipped = track("skipped", "BV1skipped", "101");
    const replayed = track("replayed", "BV1replayed", "201");
    const aggregate = library([skipped, replayed], []);
    const log = behaviorLog([
      behavior("skip-event", "skip", skipped.id),
      behavior("replay-event", "replay", replayed.id),
    ]);

    const replayOnly = selector.select(aggregate, log, {
      ...likedFirstPolicy,
      allowedBehaviorKinds: ["replay"],
    });
    const skipOnly = selector.select(aggregate, log, {
      ...likedFirstPolicy,
      allowedBehaviorKinds: ["skip"],
    });

    expect(replayOnly.seeds.map(({ bvid }) => bvid)).toEqual(["BV1replayed"]);
    expect(skipOnly.seeds.map(({ bvid }) => bvid)).toEqual(["BV1skipped"]);
  });

  it("reports unknown track references instead of silently discarding them", () => {
    const aggregate = library(
      [],
      [entry("missing-entry", "regular", "missing-playlist-track")],
      ["missing-blocked-track"],
    );
    const log = behaviorLog([
      behavior("missing-event", "replay", "missing-behavior-track"),
    ]);

    const result = selector.select(aggregate, log, likedFirstPolicy);

    expect(result.seeds).toEqual([]);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        kind: "missing_track_reference",
        referenceSource: "behavior_event",
        trackId: "missing-behavior-track",
      }),
      expect.objectContaining({
        kind: "missing_track_reference",
        referenceSource: "blocklist",
        trackId: "missing-blocked-track",
      }),
      expect.objectContaining({
        kind: "missing_track_reference",
        referenceSource: "playlist_entry",
        trackId: "missing-playlist-track",
      }),
    ]);
  });

  it("applies maxSeeds only after deterministic ranking", () => {
    const first = track("first", "BV1first", "101");
    const second = track("second", "BV1second", "201");
    const third = track("third", "BV1third", "301");
    const aggregate = library([first, second, third], []);
    const log = behaviorLog([
      behavior("old", "replay", first.id, "2026-08-11T09:00:00.000Z"),
      behavior("newest", "replay", third.id, "2026-08-11T11:00:00.000Z"),
      behavior("middle", "replay", second.id, "2026-08-11T10:00:00.000Z"),
    ]);

    const result = selector.select(aggregate, log, {
      maxSeeds: 2,
      sourcePriority: ["behavior", "liked", "playlist"],
      allowedBehaviorKinds: ["replay"],
    });

    expect(result.seeds.map(({ bvid }) => bvid)).toEqual([
      "BV1third",
      "BV1second",
    ]);
  });
});

function library(
  tracks: readonly Track[],
  entries: readonly PlaylistEntry[],
  blockedTrackIds: readonly string[] = [],
): MusicLibraryAggregate {
  return {
    tracks,
    library: {
      playlists: [
        { id: "liked", kind: "liked", name: "我喜欢的音乐" },
        { id: "regular", kind: "regular", name: "歌单" },
      ],
      entries,
    },
    recommendationBlocklist: { blockedTrackIds },
  };
}

function entry(
  id: string,
  playlistId: string,
  trackId: string,
): PlaylistEntry {
  return { id, playlistId, trackId };
}

function behavior(
  eventId: string,
  kind: RecommendationBehaviorEvent["kind"],
  trackId: string,
  occurredAt = "2026-08-11T08:00:00.000Z",
): RecommendationBehaviorEvent {
  return { eventId, kind, trackId, occurredAt } as RecommendationBehaviorEvent;
}

function behaviorLog(
  events: readonly RecommendationBehaviorEvent[],
): RecommendationBehaviorLog {
  return { events };
}

function track(id: string, bvid: string, cid: string): Track {
  return {
    id,
    bvid,
    cid,
    bilibiliSnapshot: {
      aid: 1,
      title: id,
      uploaderName: "Fixture uploader",
      uploaderMid: 42,
      durationText: "03:00",
      coverUrl: "https://example.invalid/cover.jpg",
      description: "Fixture",
      publishedAt: 1_700_000_000,
      pageNumber: 1,
      pageTitle: id,
      pageDurationSeconds: 180,
    },
    availability: "available",
    unavailableReason: null,
    createdAt: "2026-08-11T08:00:00.000Z",
    updatedAt: "2026-08-11T08:00:00.000Z",
  };
}
