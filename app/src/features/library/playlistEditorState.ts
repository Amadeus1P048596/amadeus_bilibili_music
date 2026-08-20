import type { PlaylistKind } from "../../domain/playlist";

export type PlaylistEditorState =
  | { readonly mode: "closed" }
  | { readonly mode: "creating"; readonly name: string }
  | {
      readonly mode: "renaming";
      readonly playlistId: string;
      readonly name: string;
    }
  | {
      readonly mode: "confirming_delete";
      readonly playlistId: string;
      readonly name: string;
    };

export type PlaylistEditorAction =
  | { readonly type: "open_create" }
  | {
      readonly type: "open_rename";
      readonly playlistId: string;
      readonly name: string;
    }
  | {
      readonly type: "open_delete_confirmation";
      readonly playlistId: string;
      readonly name: string;
    }
  | { readonly type: "change_name"; readonly name: string }
  | { readonly type: "close" };

export const closedPlaylistEditor: PlaylistEditorState = { mode: "closed" };

export function reducePlaylistEditor(
  state: PlaylistEditorState,
  action: PlaylistEditorAction,
): PlaylistEditorState {
  switch (action.type) {
    case "open_create":
      return { mode: "creating", name: "" };
    case "open_rename":
      return {
        mode: "renaming",
        playlistId: action.playlistId,
        name: action.name,
      };
    case "open_delete_confirmation":
      return {
        mode: "confirming_delete",
        playlistId: action.playlistId,
        name: action.name,
      };
    case "change_name":
      return state.mode === "creating" || state.mode === "renaming"
        ? { ...state, name: action.name }
        : state;
    case "close":
      return closedPlaylistEditor;
  }
}

export function normalizedPlaylistName(name: string): string | null {
  const normalized = name.trim();
  return normalized.length ? normalized : null;
}

export function canManagePlaylist(kind: PlaylistKind): boolean {
  return kind === "regular";
}
