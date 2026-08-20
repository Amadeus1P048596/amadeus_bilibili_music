import { describe, expect, it } from "vitest";

import {
  playlistEntryMoveIntent,
  PlaylistEntryMoveIntentError,
} from "../playlistEntryMoveIntent";

describe("playlistEntryMoveIntent", () => {
  const order = ["entry-a", "entry-b", "entry-c", "entry-d"];

  it("moves up by placing the entry before its previous sibling", () => {
    expect(playlistEntryMoveIntent(order, "entry-c", "up")).toEqual({
      kind: "move",
      beforeEntryId: "entry-b",
    });
  });

  it("moves down by placing the entry after its next sibling", () => {
    expect(playlistEntryMoveIntent(order, "entry-b", "down")).toEqual({
      kind: "move",
      beforeEntryId: "entry-d",
    });
    expect(
      playlistEntryMoveIntent(["entry-a", "entry-b", "entry-c"], "entry-b", "down"),
    ).toEqual({ kind: "move", beforeEntryId: null });
  });

  it("keeps boundary actions disabled and rejects unknown entries", () => {
    expect(playlistEntryMoveIntent(order, "entry-a", "up")).toEqual({
      kind: "boundary",
    });
    expect(playlistEntryMoveIntent(order, "entry-d", "down")).toEqual({
      kind: "boundary",
    });
    expect(() => playlistEntryMoveIntent(order, "missing", "up")).toThrow(
      PlaylistEntryMoveIntentError,
    );
  });
});
