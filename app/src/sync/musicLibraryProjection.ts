import type {
  MusicLibraryAggregate,
} from "../application/musicLibraryAggregate";
import type {
  MusicLibrary,
  Playlist,
  PlaylistEntry,
  PlaylistKind,
} from "../domain/playlist";
import type { RecommendationBlocklist } from "../domain/recommendationBlocklist";
import type { Track } from "../domain/track";
import { isSavedAlbum, upgradeLegacySavedAlbum, type SavedAlbum } from "../domain/savedAlbum";
import type { RecommendationExclusion } from "../domain/recommendationExclusion";
import {
  assertMusicLibraryOperation,
  type MusicLibraryOperation,
  type MusicLibraryPosition,
  type MusicLibraryRegisterValue,
} from "./musicLibraryOperation";
import { compareOperationOrder } from "./operationOrder";
import { comparePlaylistEntryPositions } from "./playlistEntryOrder";
import type {
  AppliedRegister,
  SyncReplayState,
} from "./protocol";
import { replayOperations } from "./replay";

type MusicLibraryRegister = AppliedRegister<MusicLibraryRegisterValue>;
type EntityFields = ReadonlyMap<string, MusicLibraryRegister>;

export interface MusicLibraryProjectionResult {
  readonly replayState: SyncReplayState<MusicLibraryRegisterValue>;
  readonly aggregate: MusicLibraryAggregate;
}

export class MusicLibraryProjectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MusicLibraryProjectionError";
  }
}

export function replayMusicLibraryOperations(
  initialState: SyncReplayState<MusicLibraryRegisterValue>,
  operations: readonly MusicLibraryOperation[],
  likedPlaylistId: string,
): MusicLibraryProjectionResult {
  for (const operation of operations) assertMusicLibraryOperation(operation);
  const replayState = replayOperations<MusicLibraryRegisterValue>(
    initialState,
    operations,
  );
  return {
    replayState,
    aggregate: projectMusicLibraryAggregate(replayState, likedPlaylistId),
  };
}

export function projectMusicLibraryAggregate(
  replayState: SyncReplayState<MusicLibraryRegisterValue>,
  likedPlaylistId: string,
): MusicLibraryAggregate {
  const entities = collectEntityFields(replayState);
  const tracks = projectTracks(entities.get("track"));
  assertUniqueBilibiliSources(tracks);

  const playlists = projectPlaylists(
    entities.get("playlist"),
    likedPlaylistId,
  );
  const playlistIds = new Set(playlists.map(({ id }) => id));
  const trackIds = new Set(tracks.map(({ id }) => id));
  const entries = projectEntries(
    entities.get("playlist_entry"),
    playlistIds,
    trackIds,
  );
  const legacyRecommendationBlocklist = projectBlocklist(
    entities.get("blocklist"),
    trackIds,
  );
  const recommendationExclusions = projectRecommendationExclusions(
    entities.get("recommendation_exclusion"),
  );
  const recommendationBlocklist: RecommendationBlocklist = {
    blockedTrackIds: [...new Set([
      ...legacyRecommendationBlocklist.blockedTrackIds,
      ...recommendationExclusions.filter(({ blocked }) => blocked).map(({ id }) => id),
    ])].sort(compareText),
  };
  const savedAlbums = projectSavedAlbums(entities.get("saved_album"));

  const library: MusicLibrary = { playlists, entries };
  return { tracks, library, recommendationBlocklist, recommendationExclusions, savedAlbums };
}

function collectEntityFields(
  replayState: SyncReplayState<MusicLibraryRegisterValue>,
): ReadonlyMap<string, ReadonlyMap<string, EntityFields>> {
  const entities = new Map<string, Map<string, Map<string, MusicLibraryRegister>>>();
  for (const register of replayState.registers.values()) {
    assertMusicLibraryOperation(register.operation);
    const operation = register.operation;
    const byId = entities.get(operation.target.entityType) ?? new Map();
    entities.set(operation.target.entityType, byId);
    const fields = byId.get(operation.target.entityId) ?? new Map();
    byId.set(operation.target.entityId, fields);
    fields.set(operation.target.field, {
      target: operation.target,
      mutation: operation.mutation,
      operation,
    });
  }
  return entities;
}

function projectTracks(
  byId: ReadonlyMap<string, EntityFields> | undefined,
): readonly Track[] {
  if (!byId) return [];
  return [...byId.entries()]
    .map(([trackId, fields]) => {
      if (entityIsDeleted(fields)) return undefined;
      const track = setValue<Track>(fields.get("value"));
      if (track && track.id !== trackId) {
        throw new MusicLibraryProjectionError(
          "Track value id does not match its entity id",
        );
      }
      return track;
    })
    .filter((track): track is Track => Boolean(track))
    .sort((left, right) => compareText(left.id, right.id));
}

function projectRecommendationExclusions(
  byId: ReadonlyMap<string, EntityFields> | undefined,
): readonly RecommendationExclusion[] {
  if (!byId) return [];
  return [...byId.entries()]
    .map(([exclusionId, fields]) => {
      const exclusion = setValue<RecommendationExclusion>(fields.get("value"));
      if (exclusion && exclusion.id !== exclusionId) {
        throw new MusicLibraryProjectionError(
          "Recommendation exclusion id does not match its entity id",
        );
      }
      return exclusion;
    })
    .filter((exclusion): exclusion is RecommendationExclusion => Boolean(exclusion))
    .sort((left, right) => compareText(left.id, right.id));
}

function projectPlaylists(
  byId: ReadonlyMap<string, EntityFields> | undefined,
  likedPlaylistId: string,
): readonly Playlist[] {
  const liked: Playlist = {
    id: likedPlaylistId,
    kind: "liked",
    name: "我喜欢的音乐",
  };
  if (!byId) return [liked];

  const regular: Playlist[] = [];
  for (const [playlistId, fields] of byId) {
    if (playlistId === likedPlaylistId) {
      assertLikedPlaylistRegisters(fields);
      continue;
    }
    if (entityIsDeleted(fields)) continue;
    const name = setValue<string>(fields.get("name"));
    const kind = setValue<PlaylistKind>(fields.get("kind"));
    if (name === undefined || kind === undefined) continue;
    if (kind !== "regular") {
      throw new MusicLibraryProjectionError(
        "Only the configured liked playlist may have liked kind",
      );
    }
    regular.push({ id: playlistId, kind, name });
  }
  regular.sort((left, right) => compareText(left.id, right.id));
  return [liked, ...regular];
}

function assertLikedPlaylistRegisters(fields: EntityFields): void {
  if (fields.has("tombstone")) {
    throw new MusicLibraryProjectionError(
      "The liked playlist cannot carry a tombstone",
    );
  }
  const name = setValue<string>(fields.get("name"));
  if (name !== undefined && name !== "我喜欢的音乐") {
    throw new MusicLibraryProjectionError(
      "The liked playlist name is fixed",
    );
  }
  const kind = setValue<PlaylistKind>(fields.get("kind"));
  if (kind !== undefined && kind !== "liked") {
    throw new MusicLibraryProjectionError(
      "The liked playlist must keep liked kind",
    );
  }
}

function projectEntries(
  byId: ReadonlyMap<string, EntityFields> | undefined,
  playlistIds: ReadonlySet<string>,
  trackIds: ReadonlySet<string>,
): readonly PlaylistEntry[] {
  if (!byId) return [];
  const positioned: Array<{
    readonly entry: PlaylistEntry;
    readonly position: MusicLibraryPosition;
  }> = [];
  for (const [entryId, fields] of byId) {
    if (entityIsDeleted(fields)) continue;
    const playlistId = setValue<string>(fields.get("playlistId"));
    const trackId = setValue<string>(fields.get("trackId"));
    const position = setValue<MusicLibraryPosition>(fields.get("position"));
    if (
      playlistId === undefined ||
      trackId === undefined ||
      position === undefined ||
      !playlistIds.has(playlistId) ||
      !trackIds.has(trackId)
    ) {
      continue;
    }
    positioned.push({
      entry: { id: entryId, playlistId, trackId },
      position,
    });
  }
  positioned.sort((left, right) => {
    const playlistOrder = compareText(
      left.entry.playlistId,
      right.entry.playlistId,
    );
    if (playlistOrder !== 0) return playlistOrder;
    const positionOrder = comparePlaylistEntryPositions(
      left.position,
      right.position,
    );
    return positionOrder === 0
      ? compareText(left.entry.id, right.entry.id)
      : positionOrder;
  });
  return positioned.map(({ entry }) => entry);
}

function projectBlocklist(
  byId: ReadonlyMap<string, EntityFields> | undefined,
  trackIds: ReadonlySet<string>,
): RecommendationBlocklist {
  if (!byId) return { blockedTrackIds: [] };
  const blockedTrackIds = [...byId.entries()]
    .filter(([trackId, fields]) =>
      trackIds.has(trackId) && setValue<boolean>(fields.get("blocked")) === true
    )
    .map(([trackId]) => trackId)
    .sort(compareText);
  return { blockedTrackIds };
}

function projectSavedAlbums(
  byId: ReadonlyMap<string, EntityFields> | undefined,
): readonly SavedAlbum[] {
  if (!byId) return [];
  const albums = new Map<string, { readonly album: SavedAlbum; readonly register: MusicLibraryRegister }>();
  const deletedCanonicalIds = new Set(
    [...byId.entries()].flatMap(([entityId, fields]) => entityIsDeleted(fields)
      ? [entityId.startsWith("video:") || entityId.startsWith("season:") ? entityId : `video:${entityId}`]
      : []),
  );
  for (const [albumId, fields] of byId) {
    if (entityIsDeleted(fields)) continue;
    const register = fields.get("value");
    const rawAlbum = setValue<unknown>(register);
    if (!rawAlbum) continue;
    const album = isSavedAlbum(rawAlbum) ? rawAlbum : upgradeLegacySavedAlbum(rawAlbum);
    if (!album) throw new MusicLibraryProjectionError("Saved album value is invalid");
    if (deletedCanonicalIds.has(album.id)) continue;
    if (album.id !== albumId && !(album.source.kind === "video" && album.source.bvid === albumId)) {
      throw new MusicLibraryProjectionError(
        "Saved album value id does not match its entity id",
      );
    }
    if (!register) continue;
    const existing = albums.get(album.id);
    if (!existing || compareOperationOrder(existing.register.operation, register.operation) < 0) {
      albums.set(album.id, { album, register });
    }
  }
  return [...albums.values()].map(({ album }) => album).sort((left, right) => compareText(left.id, right.id));
}

function entityIsDeleted(fields: EntityFields): boolean {
  const tombstone = fields.get("tombstone");
  if (!tombstone) return false;

  let latestValue: MusicLibraryRegister | undefined;
  for (const [field, register] of fields) {
    if (field === "tombstone") continue;
    if (
      !latestValue ||
      compareOperationOrder(latestValue.operation, register.operation) < 0
    ) {
      latestValue = register;
    }
  }
  return (
    !latestValue ||
    compareOperationOrder(latestValue.operation, tombstone.operation) <= 0
  );
}

function setValue<Value>(
  register: MusicLibraryRegister | undefined,
): Value | undefined {
  if (!register || register.mutation.kind !== "set") return undefined;
  return register.mutation.value as Value;
}

function assertUniqueBilibiliSources(tracks: readonly Track[]): void {
  const sources = new Set<string>();
  for (const track of tracks) {
    const source = JSON.stringify([track.bvid, track.cid]);
    if (sources.has(source)) {
      throw new MusicLibraryProjectionError(
        "Projected tracks contain a duplicate Bilibili source",
      );
    }
    sources.add(source);
  }
}

function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}
