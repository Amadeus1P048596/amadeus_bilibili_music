import {
  addRegularPlaylist,
  appendTrackToPlaylist,
  createMusicLibrary,
  deletePlaylist,
  entriesForPlaylist,
  movePlaylistEntry,
  removeTrackFromPlaylist,
  renamePlaylist,
  replaceTrackInPlaylist,
  toggleLikedTrack,
  type MusicLibrary,
  type PlaylistEntryId,
  type PlaylistId,
} from "../domain/playlist";
import {
  blockTrackForRecommendations,
  createRecommendationBlocklist,
  unblockTrackForRecommendations,
  type RecommendationBlocklist,
} from "../domain/recommendationBlocklist";
import {
  hasSameBilibiliSource,
  type Track,
  type TrackId,
} from "../domain/track";
import type { SavedAlbum } from "../domain/savedAlbum";
import {
  activeRecommendationExclusionTrackIds,
  type RecommendationExclusion,
} from "../domain/recommendationExclusion";

export interface MusicLibraryAggregate {
  readonly tracks: readonly Track[];
  readonly library: MusicLibrary;
  readonly recommendationBlocklist: RecommendationBlocklist;
  /** Hidden recommendation state; absent only while projecting legacy data. */
  readonly recommendationExclusions?: readonly RecommendationExclusion[];
  /** Absent only for legacy snapshots created before saved albums existed. */
  readonly savedAlbums?: readonly SavedAlbum[];
}

export class TrackNotFoundError extends Error {
  constructor(trackId: TrackId) {
    super(`Track not found: ${trackId}`);
    this.name = "TrackNotFoundError";
  }
}

export class TrackIdConflictError extends Error {
  constructor(trackId: TrackId) {
    super(`Track id is already bound to another Bilibili source: ${trackId}`);
    this.name = "TrackIdConflictError";
  }
}

export function createMusicLibraryAggregate(
  likedPlaylistId: PlaylistId,
): MusicLibraryAggregate {
  return {
    tracks: [],
    library: createMusicLibrary({ likedPlaylistId }),
    recommendationBlocklist: createRecommendationBlocklist(),
    recommendationExclusions: [],
    savedAlbums: [],
  };
}

export function saveAlbumInAggregate(
  aggregate: MusicLibraryAggregate,
  album: SavedAlbum,
): MusicLibraryAggregate {
  const current = aggregate.savedAlbums ?? [];
  const existing = current.find(({ id }) => id === album.id);
  const savedAlbums = existing
    ? current.map((candidate) => candidate.id === album.id ? album : candidate)
    : [...current, album];
  return { ...aggregate, savedAlbums };
}

export function removeSavedAlbumFromAggregate(
  aggregate: MusicLibraryAggregate,
  albumId: string,
): MusicLibraryAggregate {
  const current = aggregate.savedAlbums ?? [];
  const savedAlbums = current.filter((album) => album.id !== albumId);
  return savedAlbums.length === current.length
    ? aggregate
    : { ...aggregate, savedAlbums };
}

export interface CanonicalTrackRegistration {
  readonly aggregate: MusicLibraryAggregate;
  readonly track: Track;
  readonly registered: boolean;
}

/** Registers a Track without creating playlist membership. */
export function registerTrackInAggregate(
  aggregate: MusicLibraryAggregate,
  candidate: Track,
): CanonicalTrackRegistration {
  assertTrackIdDoesNotConflict(aggregate.tracks, candidate);
  const canonical = findTrackBySource(aggregate.tracks, candidate);
  if (canonical) {
    return { aggregate, track: canonical, registered: false };
  }
  return {
    aggregate: {
      ...aggregate,
      tracks: [...aggregate.tracks, candidate],
    },
    track: candidate,
    registered: true,
  };
}

export function addPlaylistToAggregate(
  aggregate: MusicLibraryAggregate,
  input: { readonly id: PlaylistId; readonly name: string },
): MusicLibraryAggregate {
  return {
    ...aggregate,
    library: addRegularPlaylist(aggregate.library, input),
  };
}

export function deletePlaylistFromAggregate(
  aggregate: MusicLibraryAggregate,
  playlistId: PlaylistId,
): MusicLibraryAggregate {
  return {
    ...aggregate,
    library: deletePlaylist(aggregate.library, playlistId),
  };
}

export function renamePlaylistInAggregate(
  aggregate: MusicLibraryAggregate,
  input: { readonly playlistId: PlaylistId; readonly name: string },
): MusicLibraryAggregate {
  const library = renamePlaylist(aggregate.library, input);
  return library === aggregate.library ? aggregate : { ...aggregate, library };
}

export function importSearchTrackIntoPlaylist(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly playlistId: PlaylistId;
    readonly entryId: PlaylistEntryId;
    readonly track: Track;
  },
): MusicLibraryAggregate {
  const playlistEntries = entriesForPlaylist(
    aggregate.library,
    input.playlistId,
  );
  const canonicalTrack = findTrackBySource(aggregate.tracks, input.track);
  const trackToAdd = canonicalTrack ?? input.track;

  if (
    playlistEntries.some(({ trackId }) => {
      const existingTrack = requireTrack(aggregate.tracks, trackId);
      return hasSameBilibiliSource(existingTrack, trackToAdd);
    })
  ) {
    return aggregate;
  }

  assertTrackIdDoesNotConflict(aggregate.tracks, trackToAdd);
  const tracks = canonicalTrack
    ? aggregate.tracks
    : [...aggregate.tracks, trackToAdd];

  return {
    ...aggregate,
    tracks,
    library: appendTrackToPlaylist(aggregate.library, {
      playlistId: input.playlistId,
      trackId: trackToAdd.id,
      entryId: input.entryId,
    }),
  };
}

export function toggleLikedTrackInAggregate(
  aggregate: MusicLibraryAggregate,
  input: { readonly trackId: TrackId; readonly entryId: PlaylistEntryId },
): MusicLibraryAggregate {
  requireTrack(aggregate.tracks, input.trackId);
  return {
    ...aggregate,
    library: toggleLikedTrack(aggregate.library, input),
  };
}

export function removeTrackFromPlaylistAggregate(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly playlistId: PlaylistId;
    readonly entryId: PlaylistEntryId;
  },
): MusicLibraryAggregate {
  return {
    ...aggregate,
    library: removeTrackFromPlaylist(aggregate.library, input),
  };
}

export function movePlaylistEntryInAggregate(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly playlistId: PlaylistId;
    readonly entryId: PlaylistEntryId;
    readonly beforeEntryId: PlaylistEntryId | null;
  },
): MusicLibraryAggregate {
  const library = movePlaylistEntry(aggregate.library, input);
  return library === aggregate.library ? aggregate : { ...aggregate, library };
}

export function replaceTrackInAggregate(
  aggregate: MusicLibraryAggregate,
  input: {
    readonly playlistId: PlaylistId;
    readonly replacedEntryId: PlaylistEntryId;
    readonly replacementEntryId: PlaylistEntryId;
    readonly replacementTrack: Track;
  },
): MusicLibraryAggregate {
  const entries = entriesForPlaylist(aggregate.library, input.playlistId);
  const replacement =
    findTrackBySource(aggregate.tracks, input.replacementTrack) ??
    input.replacementTrack;

  const alreadyInTargetPlaylist = entries.some(
    ({ id, trackId }) =>
      id !== input.replacedEntryId &&
      hasSameBilibiliSource(
        requireTrack(aggregate.tracks, trackId),
        replacement,
      ),
  );
  if (alreadyInTargetPlaylist) {
    return aggregate;
  }

  assertTrackIdDoesNotConflict(aggregate.tracks, replacement);
  const tracks = aggregate.tracks.some(({ id }) => id === replacement.id)
    ? aggregate.tracks
    : [...aggregate.tracks, replacement];

  return {
    ...aggregate,
    tracks,
    library: replaceTrackInPlaylist(aggregate.library, {
      playlistId: input.playlistId,
      replacedEntryId: input.replacedEntryId,
      replacementTrackId: replacement.id,
      replacementEntryId: input.replacementEntryId,
    }),
  };
}

export function blockTrackInAggregate(
  aggregate: MusicLibraryAggregate,
  trackId: TrackId,
): MusicLibraryAggregate {
  requireTrack(aggregate.tracks, trackId);
  const recommendationBlocklist = blockTrackForRecommendations(
    aggregate.recommendationBlocklist,
    trackId,
  );
  if (recommendationBlocklist === aggregate.recommendationBlocklist) {
    return aggregate;
  }
  return {
    ...aggregate,
    recommendationBlocklist,
  };
}

export function unblockTrackInAggregate(
  aggregate: MusicLibraryAggregate,
  trackId: TrackId,
): MusicLibraryAggregate {
  requireTrack(aggregate.tracks, trackId);
  const recommendationBlocklist = unblockTrackForRecommendations(
    aggregate.recommendationBlocklist,
    trackId,
  );
  if (recommendationBlocklist === aggregate.recommendationBlocklist) {
    return aggregate;
  }
  return { ...aggregate, recommendationBlocklist };
}

export function setRecommendationExclusionInAggregate(
  aggregate: MusicLibraryAggregate,
  exclusion: RecommendationExclusion,
): MusicLibraryAggregate {
  const current = aggregate.recommendationExclusions ?? [];
  const existing = current.find(({ id }) => id === exclusion.id);
  const recommendationExclusions = existing
    ? current.map((candidate) => candidate.id === exclusion.id ? exclusion : candidate)
    : [...current, exclusion];
  const legacyBlockedTrackIds = aggregate.recommendationBlocklist.blockedTrackIds
    .filter((trackId) => !recommendationExclusions.some(({ id }) => id === trackId));
  return {
    ...aggregate,
    recommendationExclusions,
    recommendationBlocklist: {
      blockedTrackIds: [
        ...legacyBlockedTrackIds,
        ...activeRecommendationExclusionTrackIds(recommendationExclusions),
      ].sort(compareText),
    },
  };
}

export function removeOrphanTrackFromAggregate(
  aggregate: MusicLibraryAggregate,
  trackId: TrackId,
): MusicLibraryAggregate {
  if (aggregate.library.entries.some((entry) => entry.trackId === trackId)) {
    return aggregate;
  }
  const tracks = aggregate.tracks.filter(({ id }) => id !== trackId);
  return tracks.length === aggregate.tracks.length
    ? aggregate
    : { ...aggregate, tracks };
}

function findTrackBySource(
  tracks: readonly Track[],
  candidate: Track,
): Track | undefined {
  return tracks.find((track) => hasSameBilibiliSource(track, candidate));
}

function requireTrack(
  tracks: readonly Track[],
  trackId: TrackId,
): Track {
  const track = tracks.find(({ id }) => id === trackId);
  if (!track) {
    throw new TrackNotFoundError(trackId);
  }
  return track;
}

function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function assertTrackIdDoesNotConflict(
  tracks: readonly Track[],
  candidate: Track,
): void {
  const sameId = tracks.find(({ id }) => id === candidate.id);
  if (sameId && !hasSameBilibiliSource(sameId, candidate)) {
    throw new TrackIdConflictError(candidate.id);
  }
}

// TODO(library): replacing with a source already present in the same playlist
// currently leaves the aggregate unchanged to preserve the confirmed no-
// duplicate invariant. Product feedback for that edge case remains undefined.
