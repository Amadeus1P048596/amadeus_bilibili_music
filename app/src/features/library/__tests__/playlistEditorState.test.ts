import { describe, expect, it } from "vitest";

import {
  canManagePlaylist,
  closedPlaylistEditor,
  normalizedPlaylistName,
  reducePlaylistEditor,
} from "../playlistEditorState";

describe("playlist editor state", () => {
  it("starts an inline create flow and normalizes the submitted name", () => {
    const creating = reducePlaylistEditor(closedPlaylistEditor, {
      type: "open_create",
    });
    const named = reducePlaylistEditor(creating, {
      type: "change_name",
      name: "  夜航  ",
    });

    expect(named).toEqual({ mode: "creating", name: "  夜航  " });
    expect(normalizedPlaylistName("  夜航  ")).toBe("夜航");
    expect(normalizedPlaylistName("   ")).toBeNull();
  });

  it("keeps rename and delete confirmation scoped to the selected playlist", () => {
    const renaming = reducePlaylistEditor(closedPlaylistEditor, {
      type: "open_rename",
      playlistId: "playlist-1",
      name: "原名",
    });
    const confirmingDelete = reducePlaylistEditor(renaming, {
      type: "open_delete_confirmation",
      playlistId: "playlist-1",
      name: "原名",
    });

    expect(renaming).toEqual({
      mode: "renaming",
      playlistId: "playlist-1",
      name: "原名",
    });
    expect(confirmingDelete).toEqual({
      mode: "confirming_delete",
      playlistId: "playlist-1",
      name: "原名",
    });
  });

  it("never exposes management actions for the immutable liked playlist", () => {
    expect(canManagePlaylist("liked")).toBe(false);
    expect(canManagePlaylist("regular")).toBe(true);
  });
});
