import { describe, expect, it } from "vitest";

import {
  allocatePlaylistEntryPosition,
  assertPlaylistEntryPosition,
  comparePlaylistEntryPositions,
  PlaylistEntryOrderKeyError,
  type LegacyPlaylistEntryPosition,
} from "../playlistEntryOrder";

describe("playlist entry fractional order", () => {
  it("projects legacy append tuples without changing their established order", () => {
    const positions = [
      legacy(10, "device-b", "device-b-1"),
      legacy(9, "device-z", "device-z-1"),
      legacy(10, "device-a", "device-a-2"),
      legacy(10, "device-a", "device-a-1"),
    ];

    expect([...positions].sort(comparePlaylistEntryPositions)).toEqual([
      legacy(9, "device-z", "device-z-1"),
      legacy(10, "device-a", "device-a-1"),
      legacy(10, "device-a", "device-a-2"),
      legacy(10, "device-b", "device-b-1"),
    ]);
  });

  it("allocates distinct deterministic keys between the same concurrent bounds", () => {
    const after = legacy(10, "device-a", "append-a");
    const before = legacy(20, "device-a", "append-b");
    const first = allocatePlaylistEntryPosition(
      { after, before },
      identity("device-a", "device-a-30", 30),
    );
    const second = allocatePlaylistEntryPosition(
      { after, before },
      identity("device-b", "device-b-30", 30),
    );

    expect(comparePlaylistEntryPositions(after, first)).toBeLessThan(0);
    expect(comparePlaylistEntryPositions(first, before)).toBeLessThan(0);
    expect(comparePlaylistEntryPositions(after, second)).toBeLessThan(0);
    expect(comparePlaylistEntryPositions(second, before)).toBeLessThan(0);
    expect(comparePlaylistEntryPositions(first, second)).not.toBe(0);
    expect(
      allocatePlaylistEntryPosition(
        { after, before },
        identity("device-a", "device-a-30", 30),
      ),
    ).toEqual(first);
  });

  it("supports before-first and end positions and validates canonical paths", () => {
    const anchor = legacy(10, "device-a", "append-a");
    const before = allocatePlaylistEntryPosition(
      { after: null, before: anchor },
      identity("device-a", "move-before", 20),
    );
    const after = allocatePlaylistEntryPosition(
      { after: anchor, before: null },
      identity("device-a", "move-after", 21),
    );

    expect(comparePlaylistEntryPositions(before, anchor)).toBeLessThan(0);
    expect(comparePlaylistEntryPositions(anchor, after)).toBeLessThan(0);
    expect(() =>
      assertPlaylistEntryPosition({
        kind: "order_path_v1",
        components: [{ digit: "01", site: "device-a" }],
      }),
    ).toThrow(PlaylistEntryOrderKeyError);
  });
});

function legacy(
  logicalTime: number,
  deviceId: string,
  operationId: string,
): LegacyPlaylistEntryPosition {
  return { logicalTime, deviceId, operationId };
}

function identity(deviceId: string, operationId: string, logicalTime: number) {
  return { deviceId, operationId, logicalTime };
}
