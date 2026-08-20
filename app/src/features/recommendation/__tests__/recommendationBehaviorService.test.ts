import { describe, expect, it, vi } from "vitest";

import type {
  RecommendationBehaviorBridge,
  RecommendationBehaviorEvent,
} from "../../../infrastructure/recommendation";
import { createRecommendationBehaviorService } from "../recommendationBehaviorService";

describe("RecommendationBehaviorService", () => {
  it("records all nine explicit signals without deriving complete or skip", async () => {
    const events: RecommendationBehaviorEvent[] = [];
    const bridge: RecommendationBehaviorBridge = {
      appendBehaviorEvent: vi.fn(async (event) => {
        events.push(event);
        return { appended: true, eventCount: events.length };
      }),
      readBehaviorEvents: vi.fn(async () => ({ events })),
    };
    let sequence = 0;
    const service = createRecommendationBehaviorService(bridge, (trackId) => ({
      eventId: `event-${++sequence}`,
      occurredAt: "2026-08-11T08:00:00.000Z",
      trackId,
    }));

    await service.recordComplete("track-1");
    await service.recordPlayedDuration("track-1", 12_345);
    await service.recordSkip("track-1");
    await service.recordReplay("track-1");
    await service.recordPlaylistAdd("track-1");
    await service.recordPlaylistRemove("track-1");
    await service.recordLike("track-1");
    await service.recordBlock("track-1");
    await service.recordSearchClick("track-1");

    expect(events.map((value) => value.kind)).toEqual([
      "complete",
      "playDuration",
      "skip",
      "replay",
      "playlistAdd",
      "playlistRemove",
      "like",
      "block",
      "searchClick",
    ]);
    expect(events[1]).toMatchObject({
      eventId: "event-2",
      kind: "playDuration",
      playedDurationMillis: 12_345,
    });
    expect(events).toHaveLength(9);
  });

  it("does not infer a threshold from played duration", async () => {
    const appendBehaviorEvent = vi.fn(async () => ({ appended: true, eventCount: 1 }));
    const service = createRecommendationBehaviorService(
      {
        appendBehaviorEvent,
        readBehaviorEvents: vi.fn(async () => ({ events: [] })),
      },
      (trackId) => ({
        eventId: "event-duration",
        occurredAt: "2026-08-11T08:00:00.000Z",
        trackId,
      }),
    );

    await service.recordPlayedDuration("track-1", 0);

    expect(appendBehaviorEvent).toHaveBeenCalledTimes(1);
    expect(appendBehaviorEvent).toHaveBeenCalledWith({
      eventId: "event-duration",
      occurredAt: "2026-08-11T08:00:00.000Z",
      trackId: "track-1",
      kind: "playDuration",
      playedDurationMillis: 0,
    });
  });

  it("rejects an ambiguous duration unit before crossing the bridge", () => {
    const appendBehaviorEvent = vi.fn(async () => ({ appended: true, eventCount: 1 }));
    const service = createRecommendationBehaviorService(
      {
        appendBehaviorEvent,
        readBehaviorEvents: vi.fn(async () => ({ events: [] })),
      },
      (trackId) => ({ eventId: "event-1", occurredAt: "now", trackId }),
    );

    expect(() => service.recordPlayedDuration("track-1", 1.5)).toThrow(
      RangeError,
    );
    expect(appendBehaviorEvent).not.toHaveBeenCalled();
  });
});
