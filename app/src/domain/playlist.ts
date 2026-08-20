import type { TrackId } from "./track";

export type PlaylistId = string;
export type PlaylistEntryId = string;
export type PlaylistKind = "regular" | "liked";

export interface Playlist {
  readonly id: PlaylistId;
  readonly kind: PlaylistKind;
  readonly name: string;
}

export interface PlaylistEntry {
  readonly id: PlaylistEntryId;
  readonly playlistId: PlaylistId;
  readonly trackId: TrackId;
}

export interface MusicLibrary {
  readonly playlists: readonly Playlist[];
  readonly entries: readonly PlaylistEntry[];
}

export class PlaylistNotFoundError extends Error {
  constructor(playlistId: PlaylistId) {
    super(`Playlist not found: ${playlistId}`);
    this.name = "PlaylistNotFoundError";
  }
}

export class PlaylistEntryNotFoundError extends Error {
  constructor(entryId: PlaylistEntryId, playlistId: PlaylistId) {
    super(`Playlist entry ${entryId} not found in playlist ${playlistId}`);
    this.name = "PlaylistEntryNotFoundError";
  }
}

export class PlaylistEntryCannotMoveBeforeItselfError extends Error {
  constructor(entryId: PlaylistEntryId) {
    super(`Playlist entry ${entryId} cannot move before itself`);
    this.name = "PlaylistEntryCannotMoveBeforeItselfError";
  }
}

export class LikedPlaylistCannotBeDeletedError extends Error {
  constructor() {
    super("The liked playlist cannot be deleted");
    this.name = "LikedPlaylistCannotBeDeletedError";
  }
}

export class LikedPlaylistCannotBeRenamedError extends Error {
  constructor() {
    super("The liked playlist cannot be renamed");
    this.name = "LikedPlaylistCannotBeRenamedError";
  }
}

export class PlaylistNameCannotBeEmptyError extends Error {
  constructor() {
    super("Playlist name cannot be empty");
    this.name = "PlaylistNameCannotBeEmptyError";
  }
}

export function createMusicLibrary(input: {
  readonly likedPlaylistId: PlaylistId;
}): MusicLibrary {
  return {
    playlists: [
      {
        id: input.likedPlaylistId,
        kind: "liked",
        name: "我喜欢的音乐",
      },
    ],
    entries: [],
  };
}

export function addRegularPlaylist(
  library: MusicLibrary,
  input: { readonly id: PlaylistId; readonly name: string },
): MusicLibrary {
  const name = normalizePlaylistName(input.name);
  return {
    ...library,
    playlists: [
      ...library.playlists,
      { id: input.id, kind: "regular", name },
    ],
  };
}

export function renamePlaylist(
  library: MusicLibrary,
  input: { readonly playlistId: PlaylistId; readonly name: string },
): MusicLibrary {
  const playlist = requirePlaylist(library, input.playlistId);
  if (playlist.kind === "liked") {
    throw new LikedPlaylistCannotBeRenamedError();
  }

  const name = normalizePlaylistName(input.name);
  if (playlist.name === name) return library;

  return {
    ...library,
    playlists: library.playlists.map((candidate) =>
      candidate.id === input.playlistId ? { ...candidate, name } : candidate,
    ),
  };
}

export function deletePlaylist(
  library: MusicLibrary,
  playlistId: PlaylistId,
): MusicLibrary {
  const playlist = requirePlaylist(library, playlistId);
  if (playlist.kind === "liked") {
    throw new LikedPlaylistCannotBeDeletedError();
  }

  return {
    playlists: library.playlists.filter(({ id }) => id !== playlistId),
    entries: library.entries.filter(
      (entry) => entry.playlistId !== playlistId,
    ),
  };
}

export function appendTrackToPlaylist(
  library: MusicLibrary,
  input: {
    readonly playlistId: PlaylistId;
    readonly trackId: TrackId;
    readonly entryId: PlaylistEntryId;
  },
): MusicLibrary {
  requirePlaylist(library, input.playlistId);

  return {
    ...library,
    entries: [
      ...library.entries,
      {
        id: input.entryId,
        playlistId: input.playlistId,
        trackId: input.trackId,
      },
    ],
  };
}

export function entriesForPlaylist(
  library: MusicLibrary,
  playlistId: PlaylistId,
): readonly PlaylistEntry[] {
  requirePlaylist(library, playlistId);
  return library.entries.filter((entry) => entry.playlistId === playlistId);
}

export function isTrackLiked(
  library: MusicLibrary,
  trackId: TrackId,
): boolean {
  const likedPlaylist = requireLikedPlaylist(library);
  return library.entries.some(
    (entry) =>
      entry.playlistId === likedPlaylist.id && entry.trackId === trackId,
  );
}

export function toggleLikedTrack(
  library: MusicLibrary,
  input: { readonly trackId: TrackId; readonly entryId: PlaylistEntryId },
): MusicLibrary {
  const likedPlaylist = requireLikedPlaylist(library);
  if (isTrackLiked(library, input.trackId)) {
    return {
      ...library,
      entries: library.entries.filter(
        (entry) =>
          entry.playlistId !== likedPlaylist.id ||
          entry.trackId !== input.trackId,
      ),
    };
  }

  return appendTrackToPlaylist(library, {
    playlistId: likedPlaylist.id,
    trackId: input.trackId,
    entryId: input.entryId,
  });
}

export function replaceTrackInPlaylist(
  library: MusicLibrary,
  input: {
    readonly playlistId: PlaylistId;
    readonly replacedEntryId: PlaylistEntryId;
    readonly replacementTrackId: TrackId;
    readonly replacementEntryId: PlaylistEntryId;
  },
): MusicLibrary {
  requirePlaylist(library, input.playlistId);
  const hasReplacedEntry = library.entries.some(
    (entry) =>
      entry.id === input.replacedEntryId &&
      entry.playlistId === input.playlistId,
  );
  if (!hasReplacedEntry) {
    throw new PlaylistEntryNotFoundError(
      input.replacedEntryId,
      input.playlistId,
    );
  }

  const withoutReplacedEntry: MusicLibrary = {
    ...library,
    entries: library.entries.filter(
      (entry) =>
        entry.id !== input.replacedEntryId ||
        entry.playlistId !== input.playlistId,
    ),
  };

  return appendTrackToPlaylist(withoutReplacedEntry, {
    playlistId: input.playlistId,
    trackId: input.replacementTrackId,
    entryId: input.replacementEntryId,
  });
}

export function removeTrackFromPlaylist(
  library: MusicLibrary,
  input: {
    readonly playlistId: PlaylistId;
    readonly entryId: PlaylistEntryId;
  },
): MusicLibrary {
  requirePlaylist(library, input.playlistId);
  const hasEntry = library.entries.some(
    (entry) =>
      entry.id === input.entryId && entry.playlistId === input.playlistId,
  );
  if (!hasEntry) {
    throw new PlaylistEntryNotFoundError(input.entryId, input.playlistId);
  }

  return {
    ...library,
    entries: library.entries.filter(
      (entry) =>
        entry.id !== input.entryId ||
        entry.playlistId !== input.playlistId,
    ),
  };
}

export function movePlaylistEntry(
  library: MusicLibrary,
  input: {
    readonly playlistId: PlaylistId;
    readonly entryId: PlaylistEntryId;
    readonly beforeEntryId: PlaylistEntryId | null;
  },
): MusicLibrary {
  const current = entriesForPlaylist(library, input.playlistId);
  const moved = current.find(({ id }) => id === input.entryId);
  if (!moved) {
    throw new PlaylistEntryNotFoundError(input.entryId, input.playlistId);
  }
  if (input.beforeEntryId === input.entryId) {
    throw new PlaylistEntryCannotMoveBeforeItselfError(input.entryId);
  }
  if (
    input.beforeEntryId !== null &&
    !current.some(({ id }) => id === input.beforeEntryId)
  ) {
    throw new PlaylistEntryNotFoundError(
      input.beforeEntryId,
      input.playlistId,
    );
  }

  const withoutMoved = current.filter(({ id }) => id !== input.entryId);
  const insertionIndex = input.beforeEntryId === null
    ? withoutMoved.length
    : withoutMoved.findIndex(({ id }) => id === input.beforeEntryId);
  const reordered = [
    ...withoutMoved.slice(0, insertionIndex),
    moved,
    ...withoutMoved.slice(insertionIndex),
  ];
  if (reordered.every(({ id }, index) => id === current[index]?.id)) {
    return library;
  }

  let nextIndex = 0;
  return {
    ...library,
    entries: library.entries.map((entry) =>
      entry.playlistId === input.playlistId
        ? reordered[nextIndex++]
        : entry,
    ),
  };
}

function requirePlaylist(
  library: MusicLibrary,
  playlistId: PlaylistId,
): Playlist {
  const playlist = library.playlists.find(({ id }) => id === playlistId);
  if (!playlist) {
    throw new PlaylistNotFoundError(playlistId);
  }
  return playlist;
}

function requireLikedPlaylist(library: MusicLibrary): Playlist {
  const playlist = library.playlists.find(({ kind }) => kind === "liked");
  if (!playlist) {
    throw new PlaylistNotFoundError("liked");
  }
  return playlist;
}

function normalizePlaylistName(name: string): string {
  const normalized = name.trim();
  if (!normalized) throw new PlaylistNameCannotBeEmptyError();
  return normalized;
}
