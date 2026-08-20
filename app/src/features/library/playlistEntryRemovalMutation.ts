import {
  TrackNotFoundError,
  type MusicLibraryAggregate,
} from "../../application/musicLibraryAggregate";
import type { MusicLibraryOperationBatch } from "../../application/musicLibraryOperationBatch";
import {
  entriesForPlaylist,
  PlaylistEntryNotFoundError,
  type PlaylistEntry,
  type PlaylistEntryId,
  type PlaylistId,
} from "../../domain/playlist";

export interface PlaylistEntryRemovalMutation {
  readonly aggregate: MusicLibraryAggregate;
  readonly removedEntry: PlaylistEntry;
}

export interface PlaylistEntriesRemovalMutation {
  readonly aggregate: MusicLibraryAggregate;
  readonly removedEntries: readonly PlaylistEntry[];
}

export class PlaylistEntryRemovalSelectionCannotBeEmptyError extends Error {
  constructor() {
    super("At least one playlist entry must be selected for removal");
    this.name = "PlaylistEntryRemovalSelectionCannotBeEmptyError";
  }
}

export class DuplicatePlaylistEntryRemovalError extends Error {
  constructor(readonly entryId: PlaylistEntryId) {
    super(`Playlist entry ${entryId} was selected for removal more than once`);
    this.name = "DuplicatePlaylistEntryRemovalError";
  }
}

export function planPlaylistEntriesRemovalMutation(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly playlistId: PlaylistId;
    readonly entryIds: readonly PlaylistEntryId[];
  },
): PlaylistEntriesRemovalMutation {
  if (input.entryIds.length === 0) {
    throw new PlaylistEntryRemovalSelectionCannotBeEmptyError();
  }

  const uniqueEntryIds = new Set<PlaylistEntryId>();
  for (const entryId of input.entryIds) {
    if (uniqueEntryIds.has(entryId)) {
      throw new DuplicatePlaylistEntryRemovalError(entryId);
    }
    uniqueEntryIds.add(entryId);
  }

  const entriesById = new Map(
    entriesForPlaylist(aggregate.library, input.playlistId).map((entry) => [
      entry.id,
      entry,
    ]),
  );
  const removedEntries = input.entryIds.map((entryId) => {
    const entry = entriesById.get(entryId);
    if (!entry) {
      throw new PlaylistEntryNotFoundError(entryId, input.playlistId);
    }
    return entry;
  });
  const trackIds = new Set(aggregate.tracks.map(({ id }) => id));
  for (const entry of removedEntries) {
    if (!trackIds.has(entry.trackId)) {
      throw new TrackNotFoundError(entry.trackId);
    }
  }

  return {
    aggregate: {
      ...aggregate,
      library: {
        ...aggregate.library,
        entries: aggregate.library.entries.filter(
          (entry) =>
            entry.playlistId !== input.playlistId ||
            !uniqueEntryIds.has(entry.id),
        ),
      },
    },
    removedEntries,
  };
}

export function planPlaylistEntryRemovalMutation(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly playlistId: PlaylistId;
    readonly entryId: PlaylistEntryId;
  },
): PlaylistEntryRemovalMutation {
  const mutation = planPlaylistEntriesRemovalMutation(aggregate, {
    playlistId: input.playlistId,
    entryIds: [input.entryId],
  });
  const removedEntry = mutation.removedEntries[0];
  return {
    aggregate: mutation.aggregate,
    removedEntry,
  };
}

export function appendPlaylistEntriesRemovalOperations(
  batch: MusicLibraryOperationBatch,
  mutation: PlaylistEntriesRemovalMutation,
): void {
  for (const entry of mutation.removedEntries) {
    batch.deletePlaylistEntry(entry.id);
  }
}

export function appendPlaylistEntryRemovalOperation(
  batch: MusicLibraryOperationBatch,
  mutation: PlaylistEntryRemovalMutation,
): void {
  appendPlaylistEntriesRemovalOperations(batch, {
    aggregate: mutation.aggregate,
    removedEntries: [mutation.removedEntry],
  });
}
