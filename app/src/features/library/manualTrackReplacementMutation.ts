import {
  applyUserSelectedTrackReplacement,
  ManualTrackReplacementInvariantError,
  type UserSelectedBilibiliSource,
} from "../../application/manualTrackReplacement";
import type { MusicLibraryAggregate } from "../../application/musicLibraryAggregate";
import type { MusicLibraryOperationBatch } from "../../application/musicLibraryOperationBatch";
import type {
  PlaylistEntry,
  PlaylistEntryId,
  PlaylistId,
} from "../../domain/playlist";
import type { Track } from "../../domain/track";

export type ManualTrackReplacementMutation =
  | {
      readonly changed: false;
      readonly reason: "replacement_source_already_in_playlist";
      readonly aggregate: MusicLibraryAggregate;
      readonly replacementEntry: null;
      readonly registeredTrack: null;
    }
  | {
      readonly changed: true;
      readonly aggregate: MusicLibraryAggregate;
      readonly replacementEntry: PlaylistEntry;
      readonly registeredTrack: Track | null;
    };

export function planManualTrackReplacementMutation(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly playlistId: PlaylistId;
    readonly replacedEntryId: PlaylistEntryId;
    readonly replacementEntryId: PlaylistEntryId;
    readonly selectedSource: UserSelectedBilibiliSource;
    readonly replacementTrack: Track;
  },
): ManualTrackReplacementMutation {
  const planned = applyUserSelectedTrackReplacement(
    {
      aggregate,
      playbackHistoryByTrackId: new Map(),
      recommendationFeedbackByTrackId: new Map(),
    },
    input,
  );
  if (planned.aggregate === aggregate) {
    return {
      changed: false,
      reason: "replacement_source_already_in_playlist",
      aggregate,
      replacementEntry: null,
      registeredTrack: null,
    };
  }

  const replacementEntry = planned.aggregate.library.entries.find(
    (entry) =>
      entry.playlistId === input.playlistId &&
      entry.id === input.replacementEntryId,
  );
  if (!replacementEntry) throw new ManualTrackReplacementInvariantError();
  const canonicalTrack = planned.aggregate.tracks.find(
    ({ id }) => id === replacementEntry.trackId,
  );
  if (!canonicalTrack) throw new ManualTrackReplacementInvariantError();
  const alreadyRegistered = aggregate.tracks.some(
    ({ id }) => id === canonicalTrack.id,
  );

  return {
    changed: true,
    aggregate: planned.aggregate,
    replacementEntry,
    registeredTrack: alreadyRegistered ? null : canonicalTrack,
  };
}

export function appendManualTrackReplacementOperations(
  batch: MusicLibraryOperationBatch,
  mutation: Extract<ManualTrackReplacementMutation, { readonly changed: true }>,
  replacedEntryId: PlaylistEntryId,
): void {
  if (mutation.registeredTrack) batch.addTrack(mutation.registeredTrack);
  batch.deletePlaylistEntry(replacedEntryId);
  batch.appendPlaylistEntry(mutation.replacementEntry);
}
