import {
  movePlaylistEntryInAggregate,
  type MusicLibraryAggregate,
} from "../../application/musicLibraryAggregate";
import type { MusicLibraryOperationBatch } from "../../application/musicLibraryOperationBatch";
import {
  entriesForPlaylist,
  type PlaylistEntry,
  type PlaylistEntryId,
  type PlaylistId,
} from "../../domain/playlist";
import type { MusicLibraryRegisterValue } from "../../sync/musicLibraryOperation";
import {
  assertPlaylistEntryPosition,
  PlaylistEntryOrderKeyError,
  type PlaylistEntryPosition,
  type PlaylistEntryPositionBounds,
} from "../../sync/playlistEntryOrder";
import type { SyncReplayState } from "../../sync/protocol";
import { materializeRegister } from "../../sync/replay";

export interface PlaylistEntryMoveMutation {
  readonly aggregate: MusicLibraryAggregate;
  readonly movedEntry: PlaylistEntry;
  readonly positionBounds: PlaylistEntryPositionBounds;
}

export class PlaylistEntryPositionUnavailableError extends Error {
  constructor(entryId: PlaylistEntryId) {
    super(`Playlist entry ${entryId} has no durable position register`);
    this.name = "PlaylistEntryPositionUnavailableError";
  }
}

export function planPlaylistEntryMoveMutation(
  aggregate: MusicLibraryAggregate,
  replayState: SyncReplayState<MusicLibraryRegisterValue>,
  input: {
    readonly playlistId: PlaylistId;
    readonly entryId: PlaylistEntryId;
    readonly beforeEntryId: PlaylistEntryId | null;
  },
): PlaylistEntryMoveMutation | null {
  const next = movePlaylistEntryInAggregate(aggregate, input);
  if (next === aggregate) return null;

  const ordered = entriesForPlaylist(next.library, input.playlistId);
  const movedIndex = ordered.findIndex(({ id }) => id === input.entryId);
  const movedEntry = ordered[movedIndex];
  if (!movedEntry) {
    throw new PlaylistEntryPositionUnavailableError(input.entryId);
  }
  const afterEntry = movedIndex > 0 ? ordered[movedIndex - 1] : undefined;
  const beforeEntry = ordered[movedIndex + 1];
  return {
    aggregate: next,
    movedEntry,
    positionBounds: {
      after: afterEntry
        ? requireEntryPosition(replayState, afterEntry.id)
        : null,
      before: beforeEntry
        ? requireEntryPosition(replayState, beforeEntry.id)
        : null,
    },
  };
}

export function appendPlaylistEntryMoveOperation(
  batch: MusicLibraryOperationBatch,
  mutation: PlaylistEntryMoveMutation,
): void {
  batch.movePlaylistEntry(mutation.movedEntry.id, mutation.positionBounds);
}

function requireEntryPosition(
  replayState: SyncReplayState<MusicLibraryRegisterValue>,
  entryId: PlaylistEntryId,
): PlaylistEntryPosition {
  const register = materializeRegister(replayState, {
    entityType: "playlist_entry",
    entityId: entryId,
    field: "position",
  });
  if (!register || register.kind !== "value") {
    throw new PlaylistEntryPositionUnavailableError(entryId);
  }
  const value = register.value;
  try {
    assertPlaylistEntryPosition(value);
  } catch (error) {
    if (error instanceof PlaylistEntryOrderKeyError) {
      throw new PlaylistEntryPositionUnavailableError(entryId);
    }
    throw error;
  }
  return value as PlaylistEntryPosition;
}
