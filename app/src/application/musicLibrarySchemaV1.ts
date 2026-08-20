import type {
  Playlist,
  PlaylistEntry,
} from "../domain/playlist";
import type { RecommendationBlocklist } from "../domain/recommendationBlocklist";
import type { Track } from "../domain/track";
import type { SavedAlbum } from "../domain/savedAlbum";
import type { RecommendationExclusion } from "../domain/recommendationExclusion";
import type { MusicLibraryAggregate } from "./musicLibraryAggregate";

export const MUSIC_LIBRARY_SCHEMA_VERSION = 1 as const;

export interface MusicLibrarySchemaV1 {
  readonly schemaVersion: typeof MUSIC_LIBRARY_SCHEMA_VERSION;
  readonly tracks: readonly Track[];
  readonly playlists: readonly Playlist[];
  readonly entries: readonly PlaylistEntry[];
  readonly recommendationBlocklist: RecommendationBlocklist;
  readonly recommendationExclusions: readonly RecommendationExclusion[];
  readonly savedAlbums: readonly SavedAlbum[];
}

export class MusicLibrarySchemaValidationError extends Error {
  readonly path: string;

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "MusicLibrarySchemaValidationError";
    this.path = path;
  }
}

export function serializeMusicLibraryAggregateV1(
  aggregate: MusicLibraryAggregate,
): string {
  const schema: MusicLibrarySchemaV1 = {
    schemaVersion: MUSIC_LIBRARY_SCHEMA_VERSION,
    tracks: aggregate.tracks.map(({
      id,
      bvid,
      cid,
      ugcSeasonId,
      bilibiliSnapshot,
      availability,
      unavailableReason,
      createdAt,
      updatedAt,
    }) => ({
      id,
      bvid,
      cid,
      ...(ugcSeasonId === undefined ? {} : { ugcSeasonId }),
      bilibiliSnapshot: {
        aid: bilibiliSnapshot.aid,
        title: bilibiliSnapshot.title,
        uploaderName: bilibiliSnapshot.uploaderName,
        uploaderMid: bilibiliSnapshot.uploaderMid,
        durationText: bilibiliSnapshot.durationText,
        coverUrl: bilibiliSnapshot.coverUrl,
        description: bilibiliSnapshot.description,
        publishedAt: bilibiliSnapshot.publishedAt,
        pageNumber: bilibiliSnapshot.pageNumber,
        pageTitle: bilibiliSnapshot.pageTitle,
        pageDurationSeconds: bilibiliSnapshot.pageDurationSeconds,
      },
      availability,
      unavailableReason,
      createdAt,
      updatedAt,
    })),
    playlists: aggregate.library.playlists.map(({ id, kind, name }) => ({
      id,
      kind,
      name,
    })),
    entries: aggregate.library.entries.map(({ id, playlistId, trackId }) => ({
      id,
      playlistId,
      trackId,
    })),
    recommendationBlocklist: {
      blockedTrackIds: [
        ...aggregate.recommendationBlocklist.blockedTrackIds,
      ],
    },
    recommendationExclusions: (aggregate.recommendationExclusions ?? []).map((exclusion) => ({
      ...exclusion,
      features: exclusion.features ? { ...exclusion.features } : null,
    })),
    savedAlbums: (aggregate.savedAlbums ?? []).map((album) => ({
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
    })),
  };

  return JSON.stringify(schema);
}

export function deserializeMusicLibraryAggregateV1(
  serialized: string,
): MusicLibraryAggregate {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized) as unknown;
  } catch {
    throw new MusicLibrarySchemaValidationError("$", "invalid JSON");
  }

  const root = expectRecord(parsed, "$");
  assertExactKeys(root, "$", [
    "schemaVersion",
    "tracks",
    "playlists",
    "entries",
    "recommendationBlocklist",
    ...(Object.prototype.hasOwnProperty.call(root, "recommendationExclusions") ? ["recommendationExclusions"] : []),
    ...(Object.prototype.hasOwnProperty.call(root, "savedAlbums") ? ["savedAlbums"] : []),
  ]);
  if (root.schemaVersion !== MUSIC_LIBRARY_SCHEMA_VERSION) {
    throw new MusicLibrarySchemaValidationError(
      "$.schemaVersion",
      `expected ${MUSIC_LIBRARY_SCHEMA_VERSION}`,
    );
  }

  const tracks = expectArray(root.tracks, "$.tracks").map((value, index) =>
    parseTrack(value, `$.tracks[${index}]`),
  );
  const playlists = expectArray(root.playlists, "$.playlists").map(
    (value, index) => parsePlaylist(value, `$.playlists[${index}]`),
  );
  const entries = expectArray(root.entries, "$.entries").map((value, index) =>
    parseEntry(value, `$.entries[${index}]`),
  );
  const recommendationBlocklist = parseRecommendationBlocklist(
    root.recommendationBlocklist,
    "$.recommendationBlocklist",
  );
  const recommendationExclusions = Object.prototype.hasOwnProperty.call(root, "recommendationExclusions")
    ? expectArray(root.recommendationExclusions, "$.recommendationExclusions").map(
        (value, index) => parseRecommendationExclusion(value, `$.recommendationExclusions[${index}]`),
      )
    : [];
  const savedAlbums = Object.prototype.hasOwnProperty.call(root, "savedAlbums")
    ? expectArray(root.savedAlbums, "$.savedAlbums").map((value, index) =>
        parseSavedAlbum(value, `$.savedAlbums[${index}]`),
      )
    : [];

  validateAggregateInvariants(
    tracks,
    playlists,
    entries,
    recommendationBlocklist,
    recommendationExclusions,
  );

  return {
    tracks,
    library: { playlists, entries },
    recommendationBlocklist,
    recommendationExclusions,
    savedAlbums,
  };
}

function parseRecommendationExclusion(
  value: unknown,
  path: string,
): RecommendationExclusion {
  const record = expectRecord(value, path);
  assertExactKeys(record, path, ["id", "bvid", "cid", "blocked", "blockedAt", "features"]);
  const features = record.features === null
    ? null
    : (() => {
        const raw = expectRecord(record.features, `${path}.features`);
        assertExactKeys(raw, `${path}.features`, ["title", "uploaderMid", "uploaderName"]);
        return {
          title: expectString(raw.title, `${path}.features.title`),
          uploaderMid: expectNumber(raw.uploaderMid, `${path}.features.uploaderMid`),
          uploaderName: expectString(raw.uploaderName, `${path}.features.uploaderName`),
        };
      })();
  const blockedAt = expectString(record.blockedAt, `${path}.blockedAt`);
  const blockedAtMillis = Date.parse(blockedAt);
  if (!Number.isFinite(blockedAtMillis) || new Date(blockedAtMillis).toISOString() !== blockedAt) {
    throw new MusicLibrarySchemaValidationError(`${path}.blockedAt`, "expected canonical UTC instant");
  }
  if (typeof record.blocked !== "boolean") {
    throw new MusicLibrarySchemaValidationError(`${path}.blocked`, "expected boolean");
  }
  return {
    id: expectString(record.id, `${path}.id`),
    bvid: expectString(record.bvid, `${path}.bvid`),
    cid: expectString(record.cid, `${path}.cid`),
    blocked: record.blocked,
    blockedAt,
    features,
  };
}

function parseSavedAlbum(value: unknown, path: string): SavedAlbum {
  const record = expectRecord(value, path);
  if (Object.prototype.hasOwnProperty.call(record, "bvid")) {
    return parseLegacySavedAlbum(record, path);
  }
  assertExactKeys(record, path, ["id", "source", "title", "uploaderName", "uploaderMid", "coverUrl", "description", "publishedAt", "sections", "parts", "savedAt", "lastCheckedAt"]);
  const sourceRecord = expectRecord(record.source, `${path}.source`);
  const sourceKind = expectString(sourceRecord.kind, `${path}.source.kind`);
  const source = sourceKind === "video"
    ? (() => {
        assertExactKeys(sourceRecord, `${path}.source`, ["kind", "bvid", "aid"]);
        return { kind: "video" as const, bvid: expectString(sourceRecord.bvid, `${path}.source.bvid`), aid: expectNumber(sourceRecord.aid, `${path}.source.aid`) };
      })()
    : sourceKind === "season"
      ? (() => {
          assertExactKeys(sourceRecord, `${path}.source`, ["kind", "seasonId", "ownerMid"]);
          return { kind: "season" as const, seasonId: expectNumber(sourceRecord.seasonId, `${path}.source.seasonId`), ownerMid: expectNumber(sourceRecord.ownerMid, `${path}.source.ownerMid`) };
        })()
      : (() => { throw new MusicLibrarySchemaValidationError(`${path}.source.kind`, "expected video or season"); })();
  return {
    id: expectString(record.id, `${path}.id`),
    source,
    title: expectString(record.title, `${path}.title`),
    uploaderName: expectString(record.uploaderName, `${path}.uploaderName`),
    uploaderMid: expectNumber(record.uploaderMid, `${path}.uploaderMid`),
    coverUrl: expectString(record.coverUrl, `${path}.coverUrl`),
    description: expectString(record.description, `${path}.description`),
    publishedAt: expectNumber(record.publishedAt, `${path}.publishedAt`),
    sections: expectArray(record.sections, `${path}.sections`).map((rawSection, index) => {
      const sectionPath = `${path}.sections[${index}]`;
      const section = expectRecord(rawSection, sectionPath);
      assertExactKeys(section, sectionPath, ["id", "title"]);
      return { id: expectString(section.id, `${sectionPath}.id`), title: expectString(section.title, `${sectionPath}.title`) };
    }),
    parts: expectArray(record.parts, `${path}.parts`).map((rawPart, index) => {
      const partPath = `${path}.parts[${index}]`;
      const part = expectRecord(rawPart, partPath);
      assertExactKeys(part, partPath, ["bvid", "aid", "cid", "pageNumber", "title", "videoTitle", "uploaderName", "uploaderMid", "durationSeconds", "coverUrl", "description", "publishedAt", "sectionId", "availability", "dimension"]);
      const availability = expectString(part.availability, `${partPath}.availability`);
      if (availability !== "available" && availability !== "unavailable") throw new MusicLibrarySchemaValidationError(`${partPath}.availability`, "expected available or unavailable");
      const dimension = expectRecord(part.dimension, `${partPath}.dimension`);
      assertExactKeys(dimension, `${partPath}.dimension`, ["width", "height", "rotate"]);
      return {
        bvid: expectString(part.bvid, `${partPath}.bvid`),
        aid: expectNumber(part.aid, `${partPath}.aid`),
        cid: expectString(part.cid, `${partPath}.cid`),
        pageNumber: expectNumber(part.pageNumber, `${partPath}.pageNumber`),
        title: expectString(part.title, `${partPath}.title`),
        videoTitle: expectString(part.videoTitle, `${partPath}.videoTitle`),
        uploaderName: expectString(part.uploaderName, `${partPath}.uploaderName`),
        uploaderMid: expectNumber(part.uploaderMid, `${partPath}.uploaderMid`),
        durationSeconds: expectNumber(part.durationSeconds, `${partPath}.durationSeconds`),
        coverUrl: expectString(part.coverUrl, `${partPath}.coverUrl`),
        description: expectString(part.description, `${partPath}.description`),
        publishedAt: expectNumber(part.publishedAt, `${partPath}.publishedAt`),
        sectionId: expectString(part.sectionId, `${partPath}.sectionId`),
        availability,
        dimension: {
          width: expectNumber(dimension.width, `${partPath}.dimension.width`),
          height: expectNumber(dimension.height, `${partPath}.dimension.height`),
          rotate: expectNumber(dimension.rotate, `${partPath}.dimension.rotate`),
        },
      };
    }),
    savedAt: expectString(record.savedAt, `${path}.savedAt`),
    lastCheckedAt: expectString(record.lastCheckedAt, `${path}.lastCheckedAt`),
  };
}

function parseLegacySavedAlbum(record: Record<string, unknown>, path: string): SavedAlbum {
  assertExactKeys(record, path, ["bvid", "aid", "title", "uploaderName", "uploaderMid", "coverUrl", "description", "publishedAt", "parts", "savedAt", "lastCheckedAt"]);
  const bvid = expectString(record.bvid, `${path}.bvid`);
  const aid = expectNumber(record.aid, `${path}.aid`);
  const title = expectString(record.title, `${path}.title`);
  const uploaderName = expectString(record.uploaderName, `${path}.uploaderName`);
  const uploaderMid = expectNumber(record.uploaderMid, `${path}.uploaderMid`);
  const coverUrl = expectString(record.coverUrl, `${path}.coverUrl`);
  const description = expectString(record.description, `${path}.description`);
  const publishedAt = expectNumber(record.publishedAt, `${path}.publishedAt`);
  return {
    id: `video:${bvid}`,
    source: { kind: "video", bvid, aid },
    title,
    uploaderName,
    uploaderMid,
    coverUrl,
    description,
    publishedAt,
    sections: [{ id: "video", title: "歌曲" }],
    parts: expectArray(record.parts, `${path}.parts`).map((rawPart, index) => {
      const partPath = `${path}.parts[${index}]`;
      const part = expectRecord(rawPart, partPath);
      assertExactKeys(part, partPath, ["cid", "pageNumber", "title", "durationSeconds", "availability", "dimension"]);
      const dimension = expectRecord(part.dimension, `${partPath}.dimension`);
      const availability = expectString(part.availability, `${partPath}.availability`);
      if (availability !== "available" && availability !== "unavailable") throw new MusicLibrarySchemaValidationError(`${partPath}.availability`, "expected available or unavailable");
      return {
        bvid, aid,
        cid: expectString(part.cid, `${partPath}.cid`),
        pageNumber: expectNumber(part.pageNumber, `${partPath}.pageNumber`),
        title: expectString(part.title, `${partPath}.title`),
        videoTitle: title,
        uploaderName, uploaderMid,
        durationSeconds: expectNumber(part.durationSeconds, `${partPath}.durationSeconds`),
        coverUrl, description, publishedAt, sectionId: "video", availability,
        dimension: {
          width: expectNumber(dimension.width, `${partPath}.dimension.width`),
          height: expectNumber(dimension.height, `${partPath}.dimension.height`),
          rotate: expectNumber(dimension.rotate, `${partPath}.dimension.rotate`),
        },
      };
    }),
    savedAt: expectString(record.savedAt, `${path}.savedAt`),
    lastCheckedAt: expectString(record.lastCheckedAt, `${path}.lastCheckedAt`),
  };
}

function parseTrack(value: unknown, path: string): Track {
  const record = expectRecord(value, path);
  assertExactKeys(record, path, [
    "id",
    "bvid",
    "cid",
    ...(Object.prototype.hasOwnProperty.call(record, "ugcSeasonId") ? ["ugcSeasonId"] : []),
    "bilibiliSnapshot",
    "availability",
    "unavailableReason",
    "createdAt",
    "updatedAt",
  ]);
  const availability = expectString(record.availability, `${path}.availability`);
  if (
    availability !== "unknown" &&
    availability !== "available" &&
    availability !== "unavailable"
  ) {
    throw new MusicLibrarySchemaValidationError(
      `${path}.availability`,
      "expected unknown, available or unavailable",
    );
  }
  return {
    id: expectString(record.id, `${path}.id`),
    bvid: expectString(record.bvid, `${path}.bvid`),
    cid: expectString(record.cid, `${path}.cid`),
    ugcSeasonId: Object.prototype.hasOwnProperty.call(record, "ugcSeasonId")
      ? (record.ugcSeasonId === null ? null : expectNumber(record.ugcSeasonId, `${path}.ugcSeasonId`))
      : undefined,
    bilibiliSnapshot: parseBilibiliSnapshot(
      record.bilibiliSnapshot,
      `${path}.bilibiliSnapshot`,
    ),
    availability,
    unavailableReason: expectNullableString(
      record.unavailableReason,
      `${path}.unavailableReason`,
    ),
    createdAt: expectString(record.createdAt, `${path}.createdAt`),
    updatedAt: expectString(record.updatedAt, `${path}.updatedAt`),
  };
}

function parseBilibiliSnapshot(
  value: unknown,
  path: string,
): Track["bilibiliSnapshot"] {
  const record = expectRecord(value, path);
  assertExactKeys(record, path, [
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
  return {
    aid: expectNumber(record.aid, `${path}.aid`),
    title: expectString(record.title, `${path}.title`),
    uploaderName: expectString(record.uploaderName, `${path}.uploaderName`),
    uploaderMid: expectNumber(record.uploaderMid, `${path}.uploaderMid`),
    durationText: expectString(record.durationText, `${path}.durationText`),
    coverUrl: expectString(record.coverUrl, `${path}.coverUrl`),
    description: expectString(record.description, `${path}.description`),
    publishedAt: expectNumber(record.publishedAt, `${path}.publishedAt`),
    pageNumber: expectNumber(record.pageNumber, `${path}.pageNumber`),
    pageTitle: expectString(record.pageTitle, `${path}.pageTitle`),
    pageDurationSeconds: expectNumber(
      record.pageDurationSeconds,
      `${path}.pageDurationSeconds`,
    ),
  };
}

function parsePlaylist(value: unknown, path: string): Playlist {
  const record = expectRecord(value, path);
  assertExactKeys(record, path, ["id", "kind", "name"]);
  const kind = expectString(record.kind, `${path}.kind`);
  if (kind !== "regular" && kind !== "liked") {
    throw new MusicLibrarySchemaValidationError(
      `${path}.kind`,
      "expected regular or liked",
    );
  }
  return {
    id: expectString(record.id, `${path}.id`),
    kind,
    name: expectString(record.name, `${path}.name`),
  };
}

function parseEntry(value: unknown, path: string): PlaylistEntry {
  const record = expectRecord(value, path);
  assertExactKeys(record, path, ["id", "playlistId", "trackId"]);
  return {
    id: expectString(record.id, `${path}.id`),
    playlistId: expectString(record.playlistId, `${path}.playlistId`),
    trackId: expectString(record.trackId, `${path}.trackId`),
  };
}

function parseRecommendationBlocklist(
  value: unknown,
  path: string,
): RecommendationBlocklist {
  const record = expectRecord(value, path);
  assertExactKeys(record, path, ["blockedTrackIds"]);
  return {
    blockedTrackIds: expectArray(
      record.blockedTrackIds,
      `${path}.blockedTrackIds`,
    ).map((trackId, index) =>
      expectString(trackId, `${path}.blockedTrackIds[${index}]`),
    ),
  };
}

function validateAggregateInvariants(
  tracks: readonly Track[],
  playlists: readonly Playlist[],
  entries: readonly PlaylistEntry[],
  blocklist: RecommendationBlocklist,
  exclusions: readonly RecommendationExclusion[],
): void {
  assertUnique(tracks.map(({ id }) => id), "$.tracks", "track id");
  assertUnique(
    tracks.map(({ bvid, cid }) => JSON.stringify([bvid, cid])),
    "$.tracks",
    "Bilibili source",
  );
  assertUnique(exclusions.map(({ id }) => id), "$.recommendationExclusions", "recommendation exclusion id");
  assertUnique(
    exclusions.map(({ bvid, cid }) => JSON.stringify([bvid, cid])),
    "$.recommendationExclusions",
    "recommendation exclusion source",
  );
  assertUnique(playlists.map(({ id }) => id), "$.playlists", "playlist id");
  assertUnique(entries.map(({ id }) => id), "$.entries", "entry id");
  assertUnique(
    blocklist.blockedTrackIds,
    "$.recommendationBlocklist.blockedTrackIds",
    "blocked track id",
  );

  const likedPlaylists = playlists.filter(({ kind }) => kind === "liked");
  if (likedPlaylists.length !== 1) {
    throw new MusicLibrarySchemaValidationError(
      "$.playlists",
      "expected exactly one liked playlist",
    );
  }
  if (likedPlaylists[0]?.name !== "我喜欢的音乐") {
    throw new MusicLibrarySchemaValidationError(
      "$.playlists",
      "liked playlist must be named 我喜欢的音乐",
    );
  }

  const trackById = new Map(tracks.map((track) => [track.id, track]));
  const playlistIds = new Set(playlists.map(({ id }) => id));
  const playlistSourceKeys = new Set<string>();
  for (const entry of entries) {
    if (!playlistIds.has(entry.playlistId)) {
      throw new MusicLibrarySchemaValidationError(
        "$.entries",
        `unknown playlist id ${entry.playlistId}`,
      );
    }
    const track = trackById.get(entry.trackId);
    if (!track) {
      throw new MusicLibrarySchemaValidationError(
        "$.entries",
        `unknown track id ${entry.trackId}`,
      );
    }
    const sourceKey = JSON.stringify([
      entry.playlistId,
      track.bvid,
      track.cid,
    ]);
    if (playlistSourceKeys.has(sourceKey)) {
      throw new MusicLibrarySchemaValidationError(
        "$.entries",
        "duplicate Bilibili source in one playlist",
      );
    }
    playlistSourceKeys.add(sourceKey);
  }

  for (const trackId of blocklist.blockedTrackIds) {
    if (!trackById.has(trackId) && !exclusions.some(({ id }) => id === trackId)) {
      throw new MusicLibrarySchemaValidationError(
        "$.recommendationBlocklist.blockedTrackIds",
        `unknown track id ${trackId}`,
      );
    }
  }
}

function assertUnique(
  values: readonly string[],
  path: string,
  label: string,
): void {
  if (new Set(values).size !== values.length) {
    throw new MusicLibrarySchemaValidationError(path, `duplicate ${label}`);
  }
}

function expectRecord(
  value: unknown,
  path: string,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new MusicLibrarySchemaValidationError(path, "expected object");
  }
  return value as Record<string, unknown>;
}

function expectArray(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new MusicLibrarySchemaValidationError(path, "expected array");
  }
  return value;
}

function expectString(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new MusicLibrarySchemaValidationError(path, "expected string");
  }
  return value;
}

function expectNullableString(value: unknown, path: string): string | null {
  if (value !== null && typeof value !== "string") {
    throw new MusicLibrarySchemaValidationError(
      path,
      "expected string or null",
    );
  }
  return value;
}

function expectNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new MusicLibrarySchemaValidationError(path, "expected number");
  }
  return value;
}

function assertExactKeys(
  record: Record<string, unknown>,
  path: string,
  expectedKeys: readonly string[],
): void {
  const expected = new Set(expectedKeys);
  for (const key of Object.keys(record)) {
    if (!expected.has(key)) {
      throw new MusicLibrarySchemaValidationError(
        `${path}.${key}`,
        "unexpected field",
      );
    }
  }
  for (const key of expectedKeys) {
    if (!(key in record)) {
      throw new MusicLibrarySchemaValidationError(
        `${path}.${key}`,
        "missing field",
      );
    }
  }
}
