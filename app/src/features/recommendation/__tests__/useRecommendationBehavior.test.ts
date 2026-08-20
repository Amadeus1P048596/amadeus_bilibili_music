import { describe, expect, it } from "vitest";

import { RecommendationBehaviorProtocolError } from "../../../infrastructure/recommendation";
import {
  initialRecommendationBehaviorState,
  reduceRecommendationBehaviorState,
  toRecommendationBehaviorFailure,
} from "../useRecommendationBehavior";

const storedEvent = {
  eventId: "stored-event",
  occurredAt: "2026-08-11T08:00:00.000Z",
  trackId: "track-1",
  kind: "complete" as const,
};

describe("Recommendation behavior hook state", () => {
  it("merges startup read with an event recorded while loading", () => {
    const writing = reduceRecommendationBehaviorState(
      initialRecommendationBehaviorState,
      { type: "write_started" },
    );
    const afterWrite = reduceRecommendationBehaviorState(writing, {
      type: "write_succeeded",
      recorded: {
        event: storedEvent,
        result: { appended: true, eventCount: 1 },
      },
    });
    const afterLoad = reduceRecommendationBehaviorState(afterWrite, {
      type: "load_succeeded",
      events: [
        {
          eventId: "older-event",
          occurredAt: "2026-08-11T07:00:00.000Z",
          trackId: "track-2",
          kind: "skip",
        },
      ],
    });

    expect(afterLoad.events.map((event) => event.eventId)).toEqual([
      "older-event",
      "stored-event",
    ]);
    expect(afterLoad.isLoading).toBe(false);
  });

  it("does not duplicate an idempotent eventId", () => {
    const state = { ...initialRecommendationBehaviorState, events: [storedEvent] };
    const next = reduceRecommendationBehaviorState(state, {
      type: "write_succeeded",
      recorded: {
        event: storedEvent,
        result: { appended: false, eventCount: 1 },
      },
    });

    expect(next.events).toEqual([storedEvent]);
  });

  it("keeps protocol failures typed without retaining unknown secret payloads", () => {
    const marker = { apiKey: "must-not-cross-feature-state" };

    expect(toRecommendationBehaviorFailure(marker)).toEqual({ kind: "unexpected" });
    expect(
      toRecommendationBehaviorFailure(
        new RecommendationBehaviorProtocolError(
          "recommendation_read_behavior_events",
        ),
      ),
    ).toEqual({
      kind: "protocol",
      command: "recommendation_read_behavior_events",
    });
  });
});
