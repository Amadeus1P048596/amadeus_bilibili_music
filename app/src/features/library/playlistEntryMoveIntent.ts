import type { PlaylistEntryId } from "../../domain/playlist";

export type PlaylistEntryMoveDirection = "up" | "down";

export type PlaylistEntryMoveIntent =
  | { readonly kind: "boundary" }
  | {
      readonly kind: "move";
      readonly beforeEntryId: PlaylistEntryId | null;
    };

export class PlaylistEntryMoveIntentError extends Error {
  constructor(entryId: PlaylistEntryId) {
    super(`Playlist entry ${entryId} is not in the visible order`);
    this.name = "PlaylistEntryMoveIntentError";
  }
}

export function playlistEntryMoveIntent(
  orderedEntryIds: readonly PlaylistEntryId[],
  entryId: PlaylistEntryId,
  direction: PlaylistEntryMoveDirection,
): PlaylistEntryMoveIntent {
  const index = orderedEntryIds.indexOf(entryId);
  if (index < 0) throw new PlaylistEntryMoveIntentError(entryId);
  if (direction === "up") {
    return index === 0
      ? { kind: "boundary" }
      : { kind: "move", beforeEntryId: orderedEntryIds[index - 1] };
  }
  if (index === orderedEntryIds.length - 1) return { kind: "boundary" };
  return {
    kind: "move",
    beforeEntryId: orderedEntryIds[index + 2] ?? null,
  };
}
