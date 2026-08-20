import { describe, expect, it, vi } from "vitest";

import {
  RecommendationBehaviorCommandError,
  RecommendationBehaviorProtocolError,
  createRecommendationBehaviorBridge,
} from "..";
import type { RecommendationBehaviorEvent } from "../types";

const event: RecommendationBehaviorEvent = {
  eventId: "event-1",
  occurredAt: "2026-08-11T08:00:00.000Z",
  trackId: "track-1",
  kind: "playDuration",
  playedDurationMillis: 12_345,
};

describe("RecommendationBehaviorBridge", () => {
  it("uses the exact Rust command names and camelCase event argument", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({ appended: true, eventCount: 1 })
      .mockResolvedValueOnce({ events: [event] });
    const bridge = createRecommendationBehaviorBridge(invoke);

    await expect(bridge.appendBehaviorEvent(event)).resolves.toEqual({
      appended: true,
      eventCount: 1,
    });
    await expect(bridge.readBehaviorEvents()).resolves.toEqual({ events: [event] });

    expect(invoke.mock.calls).toEqual([
      ["recommendation_append_behavior_event", { event }],
      ["recommendation_read_behavior_events", {}],
    ]);
  });

  it("accepts all nine exact signal contracts", async () => {
    const identities = {
      eventId: "event-1",
      occurredAt: "2026-08-11T08:00:00.000Z",
      trackId: "track-1",
    };
    const events: RecommendationBehaviorEvent[] = [
      { ...identities, kind: "complete" },
      { ...identities, eventId: "event-2", kind: "playDuration", playedDurationMillis: 1 },
      { ...identities, eventId: "event-3", kind: "skip" },
      { ...identities, eventId: "event-4", kind: "replay" },
      { ...identities, eventId: "event-5", kind: "playlistAdd" },
      { ...identities, eventId: "event-6", kind: "playlistRemove" },
      { ...identities, eventId: "event-7", kind: "like" },
      { ...identities, eventId: "event-8", kind: "block" },
      { ...identities, eventId: "event-9", kind: "searchClick" },
    ];
    const bridge = createRecommendationBehaviorBridge(
      vi.fn().mockResolvedValue({ events }),
    );

    await expect(bridge.readBehaviorEvents()).resolves.toEqual({ events });
  });

  it("rejects common secret and temporary-audio fields at the IPC boundary without retaining them", async () => {
    for (const field of [
      "cookie",
      "apiKey",
      "authorization",
      "refreshToken",
      "qrCodeKey",
      "audioUrl",
      "baseUrl",
      "backupUrls",
    ]) {
      const secret = `must-not-cross-${field}`;
      const invoke = vi.fn().mockResolvedValue({
        events: [{ ...event, [field]: secret }],
      });
      const bridge = createRecommendationBehaviorBridge(invoke);

      const error = await bridge.readBehaviorEvents().catch((value) => value);
      expect(error).toBeInstanceOf(RecommendationBehaviorProtocolError);
      expect(error).not.toHaveProperty(field);
      expect(String(error)).not.toContain(secret);
      expect(JSON.stringify(error)).not.toContain(secret);
    }
  });

  it("preserves a typed corrupt-file error", async () => {
    const invoke = vi.fn().mockRejectedValue({
      kind: "corrupt_file",
      relative_path: "behavior-events.jsonl",
      line: 2,
      message: "unsupported event",
    });
    const bridge = createRecommendationBehaviorBridge(invoke);

    const error = await bridge.readBehaviorEvents().catch((value) => value);
    expect(error).toBeInstanceOf(RecommendationBehaviorCommandError);
    expect(error.behaviorError).toEqual({
      kind: "corrupt_file",
      relative_path: "behavior-events.jsonl",
      line: 2,
      message: "unsupported event",
    });
  });

  it("does not retain extra fields from a malformed error payload", async () => {
    const invoke = vi.fn().mockRejectedValue({
      kind: "invalid_event",
      field: "trackId",
      message: "invalid",
      apiKey: "must-not-cross",
    });
    const bridge = createRecommendationBehaviorBridge(invoke);

    const error = await bridge.appendBehaviorEvent(event).catch((value) => value);
    expect(error).toBeInstanceOf(RecommendationBehaviorProtocolError);
    expect(error).not.toHaveProperty("apiKey");
    expect(String(error)).not.toContain("must-not-cross");
  });
});
