import type { PlaylistKind } from "../domain/playlist";
import type { Track } from "../domain/track";
import { isSavedAlbum, type SavedAlbum } from "../domain/savedAlbum";
import type { RecommendationExclusion } from "../domain/recommendationExclusion";
import type {
  DeviceId,
  OperationId,
  SyncOperation,
  VersionVector,
} from "./protocol";
import {
  allocatePlaylistEntryPosition,
  assertPlaylistEntryPosition,
  PlaylistEntryOrderKeyError,
  type LegacyPlaylistEntryPosition,
  type PlaylistEntryPosition,
  type PlaylistEntryPositionBounds,
} from "./playlistEntryOrder";

export const MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION = 1 as const;

export type MusicLibraryPosition = PlaylistEntryPosition;

type TrackValueTarget = {
  readonly entityType: "track";
  readonly entityId: string;
  readonly field: "value";
};

type TrackTombstoneTarget = {
  readonly entityType: "track";
  readonly entityId: string;
  readonly field: "tombstone";
};

type PlaylistNameTarget = {
  readonly entityType: "playlist";
  readonly entityId: string;
  readonly field: "name";
};

type PlaylistKindTarget = {
  readonly entityType: "playlist";
  readonly entityId: string;
  readonly field: "kind";
};

type PlaylistTombstoneTarget = {
  readonly entityType: "playlist";
  readonly entityId: string;
  readonly field: "tombstone";
};

type PlaylistEntryPlaylistTarget = {
  readonly entityType: "playlist_entry";
  readonly entityId: string;
  readonly field: "playlistId";
};

type PlaylistEntryTrackTarget = {
  readonly entityType: "playlist_entry";
  readonly entityId: string;
  readonly field: "trackId";
};

type PlaylistEntryPositionTarget = {
  readonly entityType: "playlist_entry";
  readonly entityId: string;
  readonly field: "position";
};

type PlaylistEntryTombstoneTarget = {
  readonly entityType: "playlist_entry";
  readonly entityId: string;
  readonly field: "tombstone";
};

type BlockedTrackTarget = {
  readonly entityType: "blocklist";
  readonly entityId: string;
  readonly field: "blocked";
};

type RecommendationExclusionValueTarget = {
  readonly entityType: "recommendation_exclusion";
  readonly entityId: string;
  readonly field: "value";
};

type SavedAlbumValueTarget = {
  readonly entityType: "saved_album";
  readonly entityId: string;
  readonly field: "value";
};

type SavedAlbumTombstoneTarget = {
  readonly entityType: "saved_album";
  readonly entityId: string;
  readonly field: "tombstone";
};

export type MusicLibraryOperationTarget =
  | TrackValueTarget
  | TrackTombstoneTarget
  | PlaylistNameTarget
  | PlaylistKindTarget
  | PlaylistTombstoneTarget
  | PlaylistEntryPlaylistTarget
  | PlaylistEntryTrackTarget
  | PlaylistEntryPositionTarget
  | PlaylistEntryTombstoneTarget
  | BlockedTrackTarget
  | RecommendationExclusionValueTarget
  | SavedAlbumValueTarget
  | SavedAlbumTombstoneTarget;

export type MusicLibraryRegisterValue =
  | Track
  | string
  | PlaylistKind
  | PlaylistEntryPosition
  | boolean
  | SavedAlbum
  | RecommendationExclusion;

export interface MusicLibraryOperationMetadata {
  readonly operationId: OperationId;
  readonly datasetId: string;
  readonly deviceId: DeviceId;
  readonly sequence: number;
  readonly logicalTime: number;
  readonly observedVersionVector: VersionVector;
  readonly occurredAt: string;
}

type OperationBase<Target extends MusicLibraryOperationTarget> =
  MusicLibraryOperationMetadata & {
    readonly schemaVersion: typeof MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION;
    readonly target: Target;
  };

type SetOperation<
  Target extends MusicLibraryOperationTarget,
  Value extends MusicLibraryRegisterValue,
> = OperationBase<Target> & {
  readonly mutation: { readonly kind: "set"; readonly value: Value };
};

type TombstoneOperation<Target extends MusicLibraryOperationTarget> =
  OperationBase<Target> & {
    readonly mutation: { readonly kind: "tombstone" };
  };

export type MusicLibraryOperation =
  | SetOperation<TrackValueTarget, Track>
  | TombstoneOperation<TrackTombstoneTarget>
  | SetOperation<PlaylistNameTarget, string>
  | SetOperation<PlaylistKindTarget, PlaylistKind>
  | TombstoneOperation<PlaylistTombstoneTarget>
  | SetOperation<PlaylistEntryPlaylistTarget, string>
  | SetOperation<PlaylistEntryTrackTarget, string>
  | SetOperation<PlaylistEntryPositionTarget, MusicLibraryPosition>
  | TombstoneOperation<PlaylistEntryTombstoneTarget>
  | SetOperation<BlockedTrackTarget, boolean>
  | SetOperation<RecommendationExclusionValueTarget, RecommendationExclusion>
  | SetOperation<SavedAlbumValueTarget, SavedAlbum>
  | TombstoneOperation<SavedAlbumTombstoneTarget>;

export class MusicLibraryOperationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MusicLibraryOperationValidationError";
  }
}

export function createTrackValueOperation(
  metadata: MusicLibraryOperationMetadata,
  track: Track,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: { entityType: "track", entityId: track.id, field: "value" },
    mutation: { kind: "set", value: persistentTrackValue(track) },
  });
}

export function createTrackTombstoneOperation(
  metadata: MusicLibraryOperationMetadata,
  trackId: string,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: { entityType: "track", entityId: trackId, field: "tombstone" },
    mutation: { kind: "tombstone" },
  });
}

export function createPlaylistNameOperation(
  metadata: MusicLibraryOperationMetadata,
  playlistId: string,
  name: string,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: { entityType: "playlist", entityId: playlistId, field: "name" },
    mutation: { kind: "set", value: name.trim() },
  });
}

export function createPlaylistKindOperation(
  metadata: MusicLibraryOperationMetadata,
  playlistId: string,
  kind: PlaylistKind,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: { entityType: "playlist", entityId: playlistId, field: "kind" },
    mutation: { kind: "set", value: kind },
  });
}

export function createPlaylistTombstoneOperation(
  metadata: MusicLibraryOperationMetadata,
  playlistId: string,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: {
      entityType: "playlist",
      entityId: playlistId,
      field: "tombstone",
    },
    mutation: { kind: "tombstone" },
  });
}

export function createPlaylistEntryPlaylistOperation(
  metadata: MusicLibraryOperationMetadata,
  entryId: string,
  playlistId: string,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: {
      entityType: "playlist_entry",
      entityId: entryId,
      field: "playlistId",
    },
    mutation: { kind: "set", value: playlistId },
  });
}

export function createPlaylistEntryTrackOperation(
  metadata: MusicLibraryOperationMetadata,
  entryId: string,
  trackId: string,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: {
      entityType: "playlist_entry",
      entityId: entryId,
      field: "trackId",
    },
    mutation: { kind: "set", value: trackId },
  });
}

/**
 * Encodes an append position from the operation's Lamport order. Callers must
 * allocate metadata according to the protocol rule: next logicalTime is one
 * greater than every operation observed before the append.
 */
export function createPlaylistEntryAppendPositionOperation(
  metadata: MusicLibraryOperationMetadata,
  entryId: string,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: {
      entityType: "playlist_entry",
      entityId: entryId,
      field: "position",
    },
    mutation: {
      kind: "set",
      value: {
        logicalTime: metadata.logicalTime,
        deviceId: metadata.deviceId,
        operationId: metadata.operationId,
      } satisfies LegacyPlaylistEntryPosition,
    },
  });
}

export function createPlaylistEntryMovePositionOperation(
  metadata: MusicLibraryOperationMetadata,
  entryId: string,
  bounds: PlaylistEntryPositionBounds,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: {
      entityType: "playlist_entry",
      entityId: entryId,
      field: "position",
    },
    mutation: {
      kind: "set",
      value: allocatePlaylistEntryPosition(bounds, metadata),
    },
  });
}

/**
 * Reindexes one visible playlist after a user confirms a staged edit. Every
 * entry receives a distinct absolute path, so the complete batch projects the
 * exact user-visible order without replaying intermediate drag gestures.
 */
export function createPlaylistEntryReindexPositionOperation(
  metadata: MusicLibraryOperationMetadata,
  entryId: string,
  index: number,
): MusicLibraryOperation {
  if (!Number.isSafeInteger(index) || index < 0) {
    throw new Error("Playlist entry reindex position must be a non-negative safe integer");
  }
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: {
      entityType: "playlist_entry",
      entityId: entryId,
      field: "position",
    },
    mutation: {
      kind: "set",
      value: {
        kind: "order_path_v1",
        components: [{
          digit: index.toString(),
          site: `${metadata.deviceId}\u0000${metadata.operationId}`,
        }],
      },
    },
  });
}

export function createPlaylistEntryTombstoneOperation(
  metadata: MusicLibraryOperationMetadata,
  entryId: string,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: {
      entityType: "playlist_entry",
      entityId: entryId,
      field: "tombstone",
    },
    mutation: { kind: "tombstone" },
  });
}

export function createBlockTrackOperation(
  metadata: MusicLibraryOperationMetadata,
  trackId: string,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: { entityType: "blocklist", entityId: trackId, field: "blocked" },
    mutation: { kind: "set", value: true },
  });
}

export function createUnblockTrackOperation(
  metadata: MusicLibraryOperationMetadata,
  trackId: string,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: { entityType: "blocklist", entityId: trackId, field: "blocked" },
    mutation: { kind: "set", value: false },
  });
}

export function createRecommendationExclusionOperation(
  metadata: MusicLibraryOperationMetadata,
  exclusion: RecommendationExclusion,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: {
      entityType: "recommendation_exclusion",
      entityId: exclusion.id,
      field: "value",
    },
    mutation: { kind: "set", value: persistentRecommendationExclusion(exclusion) },
  });
}

export function createSavedAlbumValueOperation(
  metadata: MusicLibraryOperationMetadata,
  album: SavedAlbum,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: { entityType: "saved_album", entityId: album.id, field: "value" },
    mutation: { kind: "set", value: persistentSavedAlbumValue(album) },
  });
}

export function createSavedAlbumTombstoneOperation(
  metadata: MusicLibraryOperationMetadata,
  albumId: string,
): MusicLibraryOperation {
  return validatedOperation({
    ...metadata,
    schemaVersion: MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION,
    target: { entityType: "saved_album", entityId: albumId, field: "tombstone" },
    mutation: { kind: "tombstone" },
  });
}

export function assertMusicLibraryOperation(
  value: unknown,
): asserts value is MusicLibraryOperation {
  const operation = expectRecord(value, "operation");
  assertExactKeys(operation, "operation", [
    "schemaVersion",
    "operationId",
    "datasetId",
    "deviceId",
    "sequence",
    "logicalTime",
    "observedVersionVector",
    "occurredAt",
    "target",
    "mutation",
  ]);
  if (operation.schemaVersion !== MUSIC_LIBRARY_OPERATION_SCHEMA_VERSION) {
    invalid("operation.schemaVersion must be 1");
  }
  const operationId = expectIdentifier(operation.operationId, "operationId");
  expectIdentifier(operation.datasetId, "datasetId");
  const deviceId = expectDeviceId(operation.deviceId, "deviceId");
  expectSafeInteger(operation.sequence, "sequence");
  const logicalTime = expectSafeInteger(operation.logicalTime, "logicalTime");
  expectVersionVector(operation.observedVersionVector);
  expectIdentifier(operation.occurredAt, "occurredAt");

  const target = expectRecord(operation.target, "target");
  assertExactKeys(target, "target", ["entityType", "entityId", "field"]);
  const entityType = expectIdentifier(target.entityType, "target.entityType");
  const entityId = expectIdentifier(target.entityId, "target.entityId");
  const field = expectIdentifier(target.field, "target.field");
  const mutation = expectRecord(operation.mutation, "mutation");

  if (entityType === "track" && field === "value") {
    assertSetMutation(mutation, (track) => assertTrack(track, entityId));
    return;
  }
  if (entityType === "track" && field === "tombstone") {
    assertTombstoneMutation(mutation);
    return;
  }
  if (entityType === "playlist" && field === "name") {
    assertSetMutation(mutation, (name) => {
      if (typeof name !== "string" || !name.trim() || name !== name.trim()) {
        invalid("playlist name must be a trimmed non-empty string");
      }
    });
    return;
  }
  if (entityType === "playlist" && field === "kind") {
    assertSetMutation(mutation, (kind) => {
      if (kind !== "regular" && kind !== "liked") {
        invalid("playlist kind must be regular or liked");
      }
    });
    return;
  }
  if (entityType === "playlist" && field === "tombstone") {
    assertTombstoneMutation(mutation);
    return;
  }
  if (entityType === "playlist_entry" && field === "playlistId") {
    assertSetMutation(mutation, (playlistId) => {
      expectIdentifier(playlistId, "playlistId");
    });
    return;
  }
  if (entityType === "playlist_entry" && field === "trackId") {
    assertSetMutation(mutation, (trackId) => {
      expectIdentifier(trackId, "trackId");
    });
    return;
  }
  if (entityType === "playlist_entry" && field === "position") {
    assertSetMutation(mutation, (position) => {
      let validPosition: PlaylistEntryPosition;
      try {
        assertPlaylistEntryPosition(position);
        validPosition = position;
      } catch (error) {
        if (error instanceof PlaylistEntryOrderKeyError) {
          invalid(error.message);
        }
        throw error;
      }
      if (!("kind" in validPosition) && (
        validPosition.logicalTime !== logicalTime ||
        validPosition.deviceId !== deviceId ||
        validPosition.operationId !== operationId
      )) {
        invalid("legacy append position must equal its operation order identity");
      }
    });
    return;
  }
  if (entityType === "playlist_entry" && field === "tombstone") {
    assertTombstoneMutation(mutation);
    return;
  }
  if (entityType === "blocklist" && field === "blocked") {
    assertSetMutation(mutation, (blocked) => {
      if (typeof blocked !== "boolean") invalid("blocklist value must be boolean");
    });
    return;
  }
  if (entityType === "recommendation_exclusion" && field === "value") {
    assertSetMutation(mutation, (value) => assertRecommendationExclusion(value, entityId));
    return;
  }
  if (entityType === "saved_album" && field === "value") {
    assertSetMutation(mutation, (album) => assertSavedAlbum(album, entityId));
    return;
  }
  if (entityType === "saved_album" && field === "tombstone") {
    assertTombstoneMutation(mutation);
    return;
  }

  invalid("unsupported music-library operation target");
}

function validatedOperation(operation: unknown): MusicLibraryOperation {
  assertMusicLibraryOperation(operation);
  return operation;
}

function persistentTrackValue(track: Track): Track {
  return {
    id: track.id,
    bvid: track.bvid,
    cid: track.cid,
    ...(track.ugcSeasonId === undefined ? {} : { ugcSeasonId: track.ugcSeasonId }),
    bilibiliSnapshot: {
      aid: track.bilibiliSnapshot.aid,
      title: track.bilibiliSnapshot.title,
      uploaderName: track.bilibiliSnapshot.uploaderName,
      uploaderMid: track.bilibiliSnapshot.uploaderMid,
      durationText: track.bilibiliSnapshot.durationText,
      coverUrl: track.bilibiliSnapshot.coverUrl,
      description: track.bilibiliSnapshot.description,
      publishedAt: track.bilibiliSnapshot.publishedAt,
      pageNumber: track.bilibiliSnapshot.pageNumber,
      pageTitle: track.bilibiliSnapshot.pageTitle,
      pageDurationSeconds: track.bilibiliSnapshot.pageDurationSeconds,
    },
    availability: track.availability,
    unavailableReason: track.unavailableReason,
    createdAt: track.createdAt,
    updatedAt: track.updatedAt,
  };
}

function persistentSavedAlbumValue(album: SavedAlbum): SavedAlbum {
  return {
    id: album.id,
    source: { ...album.source },
    title: album.title,
    uploaderName: album.uploaderName,
    uploaderMid: album.uploaderMid,
    coverUrl: album.coverUrl,
    description: album.description,
    publishedAt: album.publishedAt,
    sections: album.sections.map((section) => ({ ...section })),
    parts: album.parts.map((part) => ({ ...part, dimension: { ...part.dimension } })),
    savedAt: album.savedAt,
    lastCheckedAt: album.lastCheckedAt,
  };
}

function persistentRecommendationExclusion(
  exclusion: RecommendationExclusion,
): RecommendationExclusion {
  return {
    id: exclusion.id,
    bvid: exclusion.bvid,
    cid: exclusion.cid,
    blocked: exclusion.blocked,
    blockedAt: exclusion.blockedAt,
    features: exclusion.features ? { ...exclusion.features } : null,
  };
}

function assertRecommendationExclusion(value: unknown, expectedId: string): void {
  const exclusion = expectRecord(value, "recommendationExclusion");
  assertExactKeys(exclusion, "recommendationExclusion", [
    "id", "bvid", "cid", "blocked", "blockedAt", "features",
  ]);
  if (expectIdentifier(exclusion.id, "recommendationExclusion.id") !== expectedId) {
    invalid("recommendation exclusion id must match target entityId");
  }
  expectIdentifier(exclusion.bvid, "recommendationExclusion.bvid");
  expectIdentifier(exclusion.cid, "recommendationExclusion.cid");
  if (typeof exclusion.blocked !== "boolean") {
    invalid("recommendation exclusion blocked must be boolean");
  }
  expectCanonicalInstant(exclusion.blockedAt, "recommendationExclusion.blockedAt");
  if (exclusion.features === null) return;
  const features = expectRecord(exclusion.features, "recommendationExclusion.features");
  assertExactKeys(features, "recommendationExclusion.features", [
    "title", "uploaderMid", "uploaderName",
  ]);
  expectString(features.title, "recommendationExclusion.features.title");
  expectNumber(features.uploaderMid, "recommendationExclusion.features.uploaderMid");
  expectString(features.uploaderName, "recommendationExclusion.features.uploaderName");
}

function assertSavedAlbum(value: unknown, expectedAlbumId: string): void {
  const album = expectRecord(value, "savedAlbum");
  if (Object.prototype.hasOwnProperty.call(album, "id")) {
    if (!isSavedAlbum(value)) invalid("saved album value is invalid");
    if ((value as SavedAlbum).id !== expectedAlbumId) invalid("saved album id must match target entityId");
    return;
  }
  assertExactKeys(album, "savedAlbum", [
    "bvid", "aid", "title", "uploaderName", "uploaderMid", "coverUrl",
    "description", "publishedAt", "parts", "savedAt", "lastCheckedAt",
  ]);
  if (`video:${expectIdentifier(album.bvid, "savedAlbum.bvid")}` !== expectedAlbumId && album.bvid !== expectedAlbumId) {
    invalid("saved album bvid must match target entityId");
  }
  expectNumber(album.aid, "savedAlbum.aid");
  expectString(album.title, "savedAlbum.title");
  expectString(album.uploaderName, "savedAlbum.uploaderName");
  expectNumber(album.uploaderMid, "savedAlbum.uploaderMid");
  expectString(album.coverUrl, "savedAlbum.coverUrl");
  expectString(album.description, "savedAlbum.description");
  expectNumber(album.publishedAt, "savedAlbum.publishedAt");
  expectIdentifier(album.savedAt, "savedAlbum.savedAt");
  expectIdentifier(album.lastCheckedAt, "savedAlbum.lastCheckedAt");
  if (!Array.isArray(album.parts)) invalid("savedAlbum.parts must be an array");
  for (const [index, rawPart] of (album.parts as unknown[]).entries()) {
    const part = expectRecord(rawPart, `savedAlbum.parts[${index}]`);
    assertExactKeys(part, `savedAlbum.parts[${index}]`, [
      "cid", "pageNumber", "title", "durationSeconds", "availability", "dimension",
    ]);
    expectIdentifier(part.cid, "savedAlbum part cid");
    if (!Number.isSafeInteger(part.pageNumber) || (part.pageNumber as number) <= 0) invalid("savedAlbum part pageNumber is invalid");
    expectString(part.title, "savedAlbum part title");
    expectSafeInteger(part.durationSeconds, "savedAlbum part durationSeconds");
    if (part.availability !== "available" && part.availability !== "unavailable") invalid("savedAlbum part availability is invalid");
    const dimension = expectRecord(part.dimension, "savedAlbum part dimension");
    assertExactKeys(dimension, "savedAlbum part dimension", ["width", "height", "rotate"]);
    expectNumber(dimension.width, "savedAlbum part dimension width");
    expectNumber(dimension.height, "savedAlbum part dimension height");
    expectNumber(dimension.rotate, "savedAlbum part dimension rotate");
  }
}

function assertTrack(value: unknown, expectedId: string): void {
  const track = expectRecord(value, "track");
  assertExactKeys(track, "track", [
    "id",
    "bvid",
    "cid",
    ...(Object.prototype.hasOwnProperty.call(track, "ugcSeasonId") ? ["ugcSeasonId"] : []),
    "bilibiliSnapshot",
    "availability",
    "unavailableReason",
    "createdAt",
    "updatedAt",
  ]);
  if (expectIdentifier(track.id, "track.id") !== expectedId) {
    invalid("track id must match target entityId");
  }
  expectIdentifier(track.bvid, "track.bvid");
  expectIdentifier(track.cid, "track.cid");
  if (Object.prototype.hasOwnProperty.call(track, "ugcSeasonId") && track.ugcSeasonId !== null) {
    expectSafeInteger(track.ugcSeasonId, "track.ugcSeasonId");
  }
  if (
    track.availability !== "unknown" &&
    track.availability !== "available" &&
    track.availability !== "unavailable"
  ) {
    invalid("track availability is invalid");
  }
  if (
    track.unavailableReason !== null &&
    typeof track.unavailableReason !== "string"
  ) {
    invalid("track unavailableReason must be string or null");
  }
  expectIdentifier(track.createdAt, "track.createdAt");
  expectIdentifier(track.updatedAt, "track.updatedAt");

  const snapshot = expectRecord(track.bilibiliSnapshot, "bilibiliSnapshot");
  assertExactKeys(snapshot, "bilibiliSnapshot", [
    "aid",
    "title",
    "uploaderName",
    "uploaderMid",
    "durationText",
    "coverUrl",
    "description",
    "publishedAt",
    "pageNumber",
    "pageTitle",
    "pageDurationSeconds",
  ]);
  expectNumber(snapshot.aid, "bilibiliSnapshot.aid");
  expectString(snapshot.title, "bilibiliSnapshot.title");
  expectString(snapshot.uploaderName, "bilibiliSnapshot.uploaderName");
  expectNumber(snapshot.uploaderMid, "bilibiliSnapshot.uploaderMid");
  expectString(snapshot.durationText, "bilibiliSnapshot.durationText");
  expectString(snapshot.coverUrl, "bilibiliSnapshot.coverUrl");
  expectString(snapshot.description, "bilibiliSnapshot.description");
  expectNumber(snapshot.publishedAt, "bilibiliSnapshot.publishedAt");
  expectNumber(snapshot.pageNumber, "bilibiliSnapshot.pageNumber");
  expectString(snapshot.pageTitle, "bilibiliSnapshot.pageTitle");
  expectNumber(
    snapshot.pageDurationSeconds,
    "bilibiliSnapshot.pageDurationSeconds",
  );
}

function assertSetMutation(
  mutation: Record<string, unknown>,
  assertValue: (value: unknown) => void,
): void {
  assertExactKeys(mutation, "mutation", ["kind", "value"]);
  if (mutation.kind !== "set") invalid("mutation kind must be set");
  assertValue(mutation.value);
}

function assertTombstoneMutation(mutation: Record<string, unknown>): void {
  assertExactKeys(mutation, "mutation", ["kind"]);
  if (mutation.kind !== "tombstone") {
    invalid("mutation kind must be tombstone");
  }
}

function expectVersionVector(value: unknown): void {
  const vector = expectRecord(value, "observedVersionVector");
  for (const [deviceId, sequence] of Object.entries(vector)) {
    expectDeviceId(deviceId, "observedVersionVector deviceId");
    expectSafeInteger(sequence, "observedVersionVector sequence");
  }
}

function expectRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalid(`${path} must be an object`);
  }
  return value as Record<string, unknown>;
}

function assertExactKeys(
  value: Record<string, unknown>,
  path: string,
  expected: readonly string[],
): void {
  const actual = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  if (
    actual.length !== sortedExpected.length ||
    actual.some((key, index) => key !== sortedExpected[index])
  ) {
    invalid(`${path} contains unsupported fields`);
  }
}

function expectIdentifier(value: unknown, path: string): string {
  if (typeof value !== "string" || !value) invalid(`${path} must be non-empty`);
  return value as string;
}

function expectDeviceId(value: unknown, path: string): string {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9._-]{1,128}$/.test(value)
  ) {
    invalid(`${path} has an invalid device identifier`);
  }
  return value as string;
}

function expectString(value: unknown, path: string): string {
  if (typeof value !== "string") invalid(`${path} must be a string`);
  return value as string;
}

function expectCanonicalInstant(value: unknown, path: string): string {
  const instant = expectString(value, path);
  const millis = Date.parse(instant);
  if (!Number.isFinite(millis) || new Date(millis).toISOString() !== instant) {
    invalid(`${path} must be a canonical UTC instant`);
  }
  return instant;
}

function expectNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    invalid(`${path} must be a finite number`);
  }
  return value as number;
}

function expectSafeInteger(value: unknown, path: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    invalid(`${path} must be a non-negative safe integer`);
  }
  return value as number;
}

function invalid(message: string): never {
  throw new MusicLibraryOperationValidationError(message);
}

export type MusicLibrarySyncOperation = SyncOperation<MusicLibraryRegisterValue>;
