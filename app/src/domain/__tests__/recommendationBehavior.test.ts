import { describe, expect, it } from "vitest";

import {
  appendRecommendationBehavior,
  createRecommendationBehaviorLog,
  type RecommendationBehaviorEvent,
} from "../recommendationBehavior";

describe("RecommendationBehaviorEvent", () => {
  it("records every confirmed local recommendation signal without weights", () => {
    const identity = {
      occurredAt: "2026-08-11T08:00:00.000Z",
      trackId: "track-a",
    };
    const events: readonly RecommendationBehaviorEvent[] = [
      { ...identity, eventId: "event-1", kind: "complete" },
      { ...identity, eventId: "event-2", kind: "playDuration", playedDurationMillis: 120_000 },
      { ...identity, eventId: "event-3", kind: "skip" },
      { ...identity, eventId: "event-4", kind: "replay" },
      { ...identity, eventId: "event-5", kind: "playlistAdd" },
      { ...identity, eventId: "event-6", kind: "playlistRemove" },
      { ...identity, eventId: "event-7", kind: "like" },
      { ...identity, eventId: "event-8", kind: "block" },
      { ...identity, eventId: "event-9", kind: "searchClick" },
    ];

    const log = events.reduce(appendRecommendationBehavior, createRecommendationBehaviorLog());

    expect(log.events).toEqual(events);
    expect(JSON.stringify(log)).not.toContain("weight");
  });
});
