import type { MusicLibraryAggregate } from "./musicLibraryAggregate";
import {
  advanceAfterNaturalEnd,
  createPlayerQueue,
  type AutomaticQueueStopReason,
  type PlayerQueueState,
  type QueueRandomSource,
} from "./playerQueue";
import {
  entriesForPlaylist,
  type PlaylistEntryId,
  type PlaylistId,
} from "../domain/playlist";
import type { Track, TrackId } from "../domain/track";

export interface LocalPlaylistQueueDiagnostic {
  readonly kind: "track_unavailable_for_automatic_playback";
  readonly playlistEntryId: PlaylistEntryId;
  readonly trackId: TrackId;
  readonly availability: "unavailable";
  readonly reason: string | null;
}

export interface LocalPlaylistAutomaticSkip {
  readonly trackId: TrackId;
  readonly availability: "unavailable";
  readonly reason: string | null;
}

export interface LocalPlaylistAutomaticAdvance {
  readonly state: PlayerQueueState<TrackId>;
  readonly selectedTrackId: TrackId | null;
  readonly skippedTracks: readonly LocalPlaylistAutomaticSkip[];
  readonly stopReason: AutomaticQueueStopReason;
}

export interface LocalPlaylistPlayerQueue {
  readonly playlistId: PlaylistId;
  readonly state: PlayerQueueState<TrackId>;
  readonly tracksById: ReadonlyMap<TrackId, Track>;
  readonly diagnostics: readonly LocalPlaylistQueueDiagnostic[];
}

export class LocalPlaylistQueueTrackReferenceError extends Error {
  constructor(
    readonly playlistId: PlaylistId,
    readonly playlistEntryId: PlaylistEntryId,
    readonly trackId: TrackId,
  ) {
    super(
      `Playlist entry ${playlistEntryId} in ${playlistId} references missing track ${trackId}`,
    );
    this.name = "LocalPlaylistQueueTrackReferenceError";
  }
}

export class LocalPlaylistQueueDuplicateTrackError extends Error {
  constructor(
    readonly playlistId: PlaylistId,
    readonly trackId: TrackId,
  ) {
    super(`Playlist ${playlistId} contains duplicate track ${trackId}`);
    this.name = "LocalPlaylistQueueDuplicateTrackError";
  }
}

export class LocalPlaylistQueueCurrentTrackError extends Error {
  constructor(
    readonly playlistId: PlaylistId,
    readonly currentTrackId: TrackId,
  ) {
    super(`Current track ${currentTrackId} is not in playlist ${playlistId}`);
    this.name = "LocalPlaylistQueueCurrentTrackError";
  }
}

export class LocalPlaylistQueueTrackResolutionError extends Error {
  constructor(readonly trackId: TrackId) {
    super(`Track ${trackId} is not present in the local playlist queue`);
    this.name = "LocalPlaylistQueueTrackResolutionError";
  }
}

export class LocalPlaylistQueueAutomaticSkipError extends Error {
  constructor(readonly trackId: TrackId) {
    super(`Automatic skip report contains a non-unavailable track ${trackId}`);
    this.name = "LocalPlaylistQueueAutomaticSkipError";
  }
}

export function buildLocalPlaylistPlayerQueue(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly playlistId: PlaylistId;
    readonly currentTrackId: TrackId;
  },
): LocalPlaylistPlayerQueue {
  const entries = entriesForPlaylist(aggregate.library, input.playlistId);
  const aggregateTracksById = new Map(
    aggregate.tracks.map((track) => [track.id, track] as const),
  );
  const queueTracksById = new Map<TrackId, Track>();
  const diagnostics: LocalPlaylistQueueDiagnostic[] = [];
  const trackIds: TrackId[] = [];

  for (const entry of entries) {
    const track = aggregateTracksById.get(entry.trackId);
    if (!track) {
      throw new LocalPlaylistQueueTrackReferenceError(
        input.playlistId,
        entry.id,
        entry.trackId,
      );
    }
    if (queueTracksById.has(track.id)) {
      throw new LocalPlaylistQueueDuplicateTrackError(
        input.playlistId,
        track.id,
      );
    }
    trackIds.push(track.id);
    queueTracksById.set(track.id, track);
    if (track.availability === "unavailable") {
      diagnostics.push({
        kind: "track_unavailable_for_automatic_playback",
        playlistEntryId: entry.id,
        trackId: track.id,
        availability: track.availability,
        reason: track.unavailableReason,
      });
    }
  }

  if (!queueTracksById.has(input.currentTrackId)) {
    throw new LocalPlaylistQueueCurrentTrackError(
      input.playlistId,
      input.currentTrackId,
    );
  }

  return {
    playlistId: input.playlistId,
    state: createPlayerQueue(trackIds, input.currentTrackId),
    tracksById: queueTracksById,
    diagnostics,
  };
}

export function resolveLocalPlaylistQueueTrack(
  queue: LocalPlaylistPlayerQueue,
  trackId: TrackId,
): Track {
  const track = queue.tracksById.get(trackId);
  if (!track) throw new LocalPlaylistQueueTrackResolutionError(trackId);
  return track;
}

/** Applies source availability only to natural-end automatic continuation. */
export function advanceLocalPlaylistAfterNaturalEnd(
  queue: LocalPlaylistPlayerQueue,
  randomSource: QueueRandomSource,
): LocalPlaylistAutomaticAdvance {
  const selection = advanceAfterNaturalEnd(queue.state, {
    randomSource,
    isTrackPlayable: (trackId) =>
      resolveLocalPlaylistQueueTrack(queue, trackId).availability !==
      "unavailable",
  });

  return {
    state: selection.state,
    selectedTrackId: selection.selectedTrackId,
    skippedTracks: selection.skippedTrackIds.map((trackId) => {
      const track = resolveLocalPlaylistQueueTrack(queue, trackId);
      if (track.availability !== "unavailable") {
        throw new LocalPlaylistQueueAutomaticSkipError(trackId);
      }
      return {
        trackId,
        availability: track.availability,
        reason: track.unavailableReason,
      };
    }),
    stopReason: selection.stopReason,
  };
}
