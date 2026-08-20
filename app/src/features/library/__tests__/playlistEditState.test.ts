import { describe, expect, it } from "vitest";

import {
  createPlaylistEditState,
  movePlaylistEditEntry,
  movePlaylistEditEntryByOffset,
  playlistEditHasChanges,
  setPlaylistEditGrabbedEntry,
  stageSelectedPlaylistEntriesForRemoval,
  togglePlaylistEditSelection,
} from "../playlistEditState";

describe("playlist edit state", () => {
  it("stages removals without mutating the original order", () => {
    const initial = createPlaylistEditState("playlist-a", ["a", "b", "c"]);
    const selected = togglePlaylistEditSelection(initial, "b");
    const removed = stageSelectedPlaylistEntriesForRemoval(selected);

    expect(removed.originalEntryIds).toEqual(["a", "b", "c"]);
    expect(removed.orderedEntryIds).toEqual(["a", "c"]);
    expect([...removed.removedEntryIds]).toEqual(["b"]);
    expect(playlistEditHasChanges(removed)).toBe(true);
  });

  it("moves a dragged entry before a target or to the end", () => {
    const initial = createPlaylistEditState("playlist-a", ["a", "b", "c"]);
    const first = movePlaylistEditEntry(initial, "c", "a");
    const last = movePlaylistEditEntry(first, "c", null);

    expect(first.orderedEntryIds).toEqual(["c", "a", "b"]);
    expect(last.orderedEntryIds).toEqual(["a", "b", "c"]);
    expect(playlistEditHasChanges(last)).toBe(false);
  });

  it("supports keyboard reordering and an explicit grabbed state", () => {
    const initial = createPlaylistEditState("playlist-a", ["a", "b", "c"]);
    const grabbed = setPlaylistEditGrabbedEntry(initial, "b");
    const moved = movePlaylistEditEntryByOffset(grabbed, "b", -1);

    expect(grabbed.grabbedEntryId).toBe("b");
    expect(moved.orderedEntryIds).toEqual(["b", "a", "c"]);
    expect(setPlaylistEditGrabbedEntry(moved, null).grabbedEntryId).toBeNull();
  });
});
