import {
  importSearchTrackIntoPlaylist,
  type MusicLibraryAggregate,
} from "../../application/musicLibraryAggregate";
import type { MusicLibraryOperationBatch } from "../../application/musicLibraryOperationBatch";
import {
  entriesForPlaylist,
  PlaylistEntryNotFoundError,
  type PlaylistEntry,
} from "../../domain/playlist";
import { hasSameBilibiliSource, type Track } from "../../domain/track";
import {
  appendPlaylistEntriesRemovalOperations,
  planPlaylistEntriesRemovalMutation,
} from "./playlistEntryRemovalMutation";

export type PlaylistEntryTransferMode = "copy" | "move";

export interface PlaylistEntryTransferMutation {
  readonly aggregate: MusicLibraryAggregate;
  readonly addedEntries: readonly PlaylistEntry[];
  readonly removedEntries: readonly PlaylistEntry[];
  readonly duplicateEntries: readonly PlaylistEntry[];
}

export class PlaylistEntryTransferError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlaylistEntryTransferError";
  }
}

export function planPlaylistEntryTransferMutation(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly sourcePlaylistId: string;
    readonly targetPlaylistId: string;
    readonly entryIds: readonly string[];
    readonly mode: PlaylistEntryTransferMode;
    readonly newEntryIds: Readonly<Record<string, string>>;
  },
): PlaylistEntryTransferMutation {
  if (input.sourcePlaylistId === input.targetPlaylistId) {
    throw new PlaylistEntryTransferError("Source and target playlists must differ");
  }
  const sourcePlaylist = aggregate.library.playlists.find(({ id }) => id === input.sourcePlaylistId);
  const targetPlaylist = aggregate.library.playlists.find(({ id }) => id === input.targetPlaylistId);
  if (sourcePlaylist?.kind !== "regular" || targetPlaylist?.kind !== "regular") {
    throw new PlaylistEntryTransferError("Playlist transfers require two regular playlists");
  }
  if (!input.entryIds.length || new Set(input.entryIds).size !== input.entryIds.length) {
    throw new PlaylistEntryTransferError("Playlist transfer selection must be non-empty and unique");
  }

  const sourceById = new Map(
    entriesForPlaylist(aggregate.library, input.sourcePlaylistId).map((entry) => [entry.id, entry]),
  );
  const selectedEntries = input.entryIds.map((entryId) => {
    const entry = sourceById.get(entryId);
    if (!entry) throw new PlaylistEntryNotFoundError(entryId, input.sourcePlaylistId);
    return entry;
  });
  const tracksById = new Map(aggregate.tracks.map((track) => [track.id, track]));
  let next = aggregate;
  const addedEntries: PlaylistEntry[] = [];
  const duplicateEntries: PlaylistEntry[] = [];

  for (const sourceEntry of selectedEntries) {
    const track = requireTrack(tracksById, sourceEntry.trackId);
    const duplicate = entriesForPlaylist(next.library, input.targetPlaylistId).some((entry) => {
      const targetTrack = tracksById.get(entry.trackId);
      return targetTrack ? hasSameBilibiliSource(track, targetTrack) : false;
    });
    if (duplicate) {
      duplicateEntries.push(sourceEntry);
      continue;
    }
    const entryId = input.newEntryIds[sourceEntry.id];
    if (!entryId) throw new PlaylistEntryTransferError(`Missing target entry id for ${sourceEntry.id}`);
    const candidate = importSearchTrackIntoPlaylist(next, {
      playlistId: input.targetPlaylistId,
      entryId,
      track,
    });
    if (candidate === next) throw new PlaylistEntryTransferError("Unexpected duplicate transfer result");
    const addedEntry = candidate.library.entries.find(({ id }) => id === entryId);
    if (!addedEntry) throw new PlaylistEntryTransferError("Transferred playlist entry is missing");
    addedEntries.push(addedEntry);
    next = candidate;
  }

  let removedEntries: readonly PlaylistEntry[] = [];
  if (input.mode === "move") {
    const removal = planPlaylistEntriesRemovalMutation(next, {
      playlistId: input.sourcePlaylistId,
      entryIds: input.entryIds,
    });
    next = removal.aggregate;
    removedEntries = removal.removedEntries;
  }
  return { aggregate: next, addedEntries, removedEntries, duplicateEntries };
}

export function appendPlaylistEntryTransferOperations(
  batch: MusicLibraryOperationBatch,
  mutation: PlaylistEntryTransferMutation,
): void {
  for (const entry of mutation.addedEntries) batch.appendPlaylistEntry(entry);
  if (mutation.removedEntries.length) {
    appendPlaylistEntriesRemovalOperations(batch, {
      aggregate: mutation.aggregate,
      removedEntries: mutation.removedEntries,
    });
  }
}

function requireTrack(tracks: ReadonlyMap<string, Track>, trackId: string): Track {
  const track = tracks.get(trackId);
  if (!track) throw new PlaylistEntryTransferError(`Playlist track is missing: ${trackId}`);
  return track;
}
