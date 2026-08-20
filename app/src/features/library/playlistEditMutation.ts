import type { MusicLibraryAggregate } from "../../application/musicLibraryAggregate";
import type { MusicLibraryOperationBatch } from "../../application/musicLibraryOperationBatch";
import {
  entriesForPlaylist,
  PlaylistEntryNotFoundError,
  type PlaylistEntry,
  type PlaylistEntryId,
  type PlaylistId,
} from "../../domain/playlist";

export interface PlaylistEditMutation {
  readonly aggregate: MusicLibraryAggregate;
  readonly removedEntries: readonly PlaylistEntry[];
  readonly orderedEntryIds: readonly PlaylistEntryId[];
  readonly orderChanged: boolean;
}

export class PlaylistEditOrderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlaylistEditOrderError";
  }
}

export function planPlaylistEditMutation(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly playlistId: PlaylistId;
    readonly orderedEntryIds: readonly PlaylistEntryId[];
    readonly removedEntryIds: readonly PlaylistEntryId[];
  },
): PlaylistEditMutation | null {
  const currentEntries = entriesForPlaylist(aggregate.library, input.playlistId);
  const currentById = new Map(currentEntries.map((entry) => [entry.id, entry]));
  const removedIds = uniqueIds(input.removedEntryIds, "removed entry");
  for (const entryId of removedIds) {
    if (!currentById.has(entryId)) {
      throw new PlaylistEntryNotFoundError(entryId, input.playlistId);
    }
  }

  const orderedIds = uniqueIds(input.orderedEntryIds, "ordered entry");
  const expectedIds = currentEntries
    .map(({ id }) => id)
    .filter((entryId) => !removedIds.has(entryId));
  if (
    orderedIds.size !== expectedIds.length ||
    expectedIds.some((entryId) => !orderedIds.has(entryId))
  ) {
    throw new PlaylistEditOrderError(
      "The confirmed order must contain every remaining playlist entry exactly once",
    );
  }

  const removedEntries = currentEntries.filter(({ id }) => removedIds.has(id));
  const orderChanged = !sameOrder(expectedIds, input.orderedEntryIds);
  if (!removedEntries.length && !orderChanged) return null;

  const orderedEntries = input.orderedEntryIds.map((entryId) => {
    const entry = currentById.get(entryId);
    if (!entry) throw new PlaylistEntryNotFoundError(entryId, input.playlistId);
    return entry;
  });
  const firstPlaylistEntryIndex = aggregate.library.entries.findIndex(
    ({ playlistId }) => playlistId === input.playlistId,
  );
  const entriesWithoutPlaylist = aggregate.library.entries.filter(
    ({ playlistId }) => playlistId !== input.playlistId,
  );
  const insertionIndex = firstPlaylistEntryIndex < 0
    ? entriesWithoutPlaylist.length
    : aggregate.library.entries
        .slice(0, firstPlaylistEntryIndex)
        .filter(({ playlistId }) => playlistId !== input.playlistId).length;
  const entries = [
    ...entriesWithoutPlaylist.slice(0, insertionIndex),
    ...orderedEntries,
    ...entriesWithoutPlaylist.slice(insertionIndex),
  ];

  return {
    aggregate: {
      ...aggregate,
      library: { ...aggregate.library, entries },
    },
    removedEntries,
    orderedEntryIds: [...input.orderedEntryIds],
    orderChanged,
  };
}

export function appendPlaylistEditOperations(
  batch: MusicLibraryOperationBatch,
  mutation: PlaylistEditMutation,
): void {
  for (const entry of mutation.removedEntries) {
    batch.deletePlaylistEntry(entry.id);
  }
  if (mutation.orderChanged) {
    batch.reindexPlaylistEntries(mutation.orderedEntryIds);
  }
}

function uniqueIds(
  values: readonly PlaylistEntryId[],
  label: string,
): ReadonlySet<PlaylistEntryId> {
  const result = new Set<PlaylistEntryId>();
  for (const value of values) {
    if (result.has(value)) {
      throw new PlaylistEditOrderError(`Duplicate ${label}: ${value}`);
    }
    result.add(value);
  }
  return result;
}

function sameOrder(
  left: readonly PlaylistEntryId[],
  right: readonly PlaylistEntryId[],
): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
