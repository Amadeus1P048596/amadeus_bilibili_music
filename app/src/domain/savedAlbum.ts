export type SavedAlbumPartAvailability = "available" | "unavailable";

export type SavedAlbumSource =
  | { readonly kind: "video"; readonly bvid: string; readonly aid: number }
  | { readonly kind: "season"; readonly seasonId: number; readonly ownerMid: number };

export interface SavedAlbumSection {
  readonly id: string;
  readonly title: string;
}

/** A materialized playable leaf. Albums own ordering; Tracks retain (bvid,cid) identity. */
export interface SavedAlbumPart {
  readonly bvid: string;
  readonly aid: number;
  readonly cid: string;
  readonly pageNumber: number;
  readonly title: string;
  readonly videoTitle: string;
  readonly uploaderName: string;
  readonly uploaderMid: number;
  readonly durationSeconds: number;
  readonly coverUrl: string;
  readonly description: string;
  readonly publishedAt: number;
  readonly sectionId: string;
  readonly availability: SavedAlbumPartAvailability;
  readonly dimension: { readonly width: number; readonly height: number; readonly rotate: number };
}

export interface SavedAlbum {
  readonly id: string;
  readonly source: SavedAlbumSource;
  readonly title: string;
  readonly uploaderName: string;
  readonly uploaderMid: number;
  readonly coverUrl: string;
  readonly description: string;
  readonly publishedAt: number;
  readonly sections: readonly SavedAlbumSection[];
  readonly parts: readonly SavedAlbumPart[];
  readonly savedAt: string;
  readonly lastCheckedAt: string;
}

export interface SavedVideoAlbumRemotePart {
  readonly cid: number;
  readonly page: number;
  readonly part: string;
  readonly durationSeconds: number;
  readonly dimension: { readonly width: number; readonly height: number; readonly rotate: number };
}

export interface SavedSeasonAlbumRemoteSection {
  readonly id: string;
  readonly title: string;
  readonly parts: readonly Omit<SavedAlbumPart, "sectionId" | "availability">[];
}

export const videoAlbumId = (bvid: string): string => `video:${bvid}`;
export const seasonAlbumId = (seasonId: number): string => `season:${seasonId}`;

export function upgradeLegacySavedAlbum(value: unknown): SavedAlbum | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const legacy = value as Record<string, unknown>;
  const bvid = typeof legacy.bvid === "string" ? legacy.bvid : "";
  if (!bvid || !Array.isArray(legacy.parts)) return null;
  const aid = numberValue(legacy.aid);
  const title = stringValue(legacy.title);
  const uploaderName = stringValue(legacy.uploaderName);
  const uploaderMid = numberValue(legacy.uploaderMid);
  const coverUrl = stringValue(legacy.coverUrl);
  const description = stringValue(legacy.description);
  const publishedAt = numberValue(legacy.publishedAt);
  const savedAt = stringValue(legacy.savedAt);
  const lastCheckedAt = stringValue(legacy.lastCheckedAt);
  if (aid === null || uploaderMid === null || publishedAt === null || !savedAt || !lastCheckedAt) return null;
  const parts: SavedAlbumPart[] = [];
  for (const raw of legacy.parts) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const part = raw as Record<string, unknown>;
    const cid = stringValue(part.cid);
    const pageNumber = numberValue(part.pageNumber);
    const partTitle = stringValue(part.title);
    const durationSeconds = numberValue(part.durationSeconds);
    const availability = part.availability;
    const dimension = part.dimension as Record<string, unknown> | null;
    if (!cid || !pageNumber || durationSeconds === null ||
      (availability !== "available" && availability !== "unavailable") ||
      !dimension || typeof dimension !== "object") return null;
    const width = numberValue(dimension.width);
    const height = numberValue(dimension.height);
    const rotate = numberValue(dimension.rotate);
    if (width === null || height === null || rotate === null) return null;
    parts.push({
      bvid, aid, cid, pageNumber, title: partTitle, videoTitle: title,
      uploaderName, uploaderMid, durationSeconds, coverUrl, description,
      publishedAt, sectionId: "video", availability,
      dimension: { width, height, rotate },
    });
  }
  return {
    id: videoAlbumId(bvid), source: { kind: "video", bvid, aid }, title,
    uploaderName, uploaderMid, coverUrl, description, publishedAt,
    sections: [{ id: "video", title: "歌曲" }], parts, savedAt, lastCheckedAt,
  };
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numberValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function refreshSavedVideoAlbumParts(
  album: SavedAlbum,
  remoteParts: readonly SavedVideoAlbumRemotePart[],
  checkedAt: string,
): { readonly album: SavedAlbum; readonly addedPartCount: number } {
  if (album.source.kind !== "video") throw new Error("Expected a video album");
  const source = album.source;
  const existingBySource = new Map(album.parts.map((part) => [`${part.bvid}\0${part.cid}`, part]));
  const remoteSources = new Set(remoteParts.map(({ cid }) => `${source.bvid}\0${cid}`));
  const availableParts = remoteParts.map((part) => ({
    bvid: source.bvid,
    aid: source.aid,
    cid: String(part.cid),
    pageNumber: part.page,
    title: part.part,
    videoTitle: album.title,
    uploaderName: album.uploaderName,
    uploaderMid: album.uploaderMid,
    durationSeconds: part.durationSeconds,
    coverUrl: album.coverUrl,
    description: album.description,
    publishedAt: album.publishedAt,
    sectionId: "video",
    availability: "available" as const,
    dimension: part.dimension,
  }));
  const unavailableParts = album.parts
    .filter(({ bvid, cid }) => !remoteSources.has(`${bvid}\0${cid}`))
    .map((part) => ({ ...part, availability: "unavailable" as const }));
  return {
    album: { ...album, parts: [...availableParts, ...unavailableParts], lastCheckedAt: checkedAt },
    addedPartCount: availableParts.filter(({ bvid, cid }) => !existingBySource.has(`${bvid}\0${cid}`)).length,
  };
}

/** Reconciles a saved UGC season without deleting disappeared local leaves. */
export function refreshSavedSeasonAlbumParts(
  album: SavedAlbum,
  remoteSections: readonly SavedSeasonAlbumRemoteSection[],
  checkedAt: string,
): { readonly album: SavedAlbum; readonly addedPartCount: number } {
  if (album.source.kind !== "season") throw new Error("Expected a season album");
  const existingBySource = new Map(album.parts.map((part) => [`${part.bvid}\0${part.cid}`, part]));
  const availableParts = remoteSections.flatMap((section) => section.parts.map((part) => ({
    ...part,
    sectionId: section.id,
    availability: "available" as const,
  })));
  const remoteSources = new Set(availableParts.map(({ bvid, cid }) => `${bvid}\0${cid}`));
  const unavailableParts = album.parts
    .filter(({ bvid, cid }) => !remoteSources.has(`${bvid}\0${cid}`))
    .map((part) => ({ ...part, availability: "unavailable" as const }));
  return {
    album: {
      ...album,
      sections: remoteSections.map(({ id, title }) => ({ id, title })),
      parts: [...availableParts, ...unavailableParts],
      lastCheckedAt: checkedAt,
    },
    addedPartCount: availableParts.filter(({ bvid, cid }) => !existingBySource.has(`${bvid}\0${cid}`)).length,
  };
}

export function isSavedAlbum(value: unknown): value is SavedAlbum {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const album = value as Partial<SavedAlbum>;
  return typeof album.id === "string" && album.id.length > 0 &&
    isSavedAlbumSource(album.source) &&
    typeof album.title === "string" &&
    typeof album.uploaderName === "string" &&
    typeof album.uploaderMid === "number" && Number.isFinite(album.uploaderMid) &&
    typeof album.coverUrl === "string" &&
    typeof album.description === "string" &&
    typeof album.publishedAt === "number" && Number.isFinite(album.publishedAt) &&
    typeof album.savedAt === "string" && album.savedAt.length > 0 &&
    typeof album.lastCheckedAt === "string" && album.lastCheckedAt.length > 0 &&
    Array.isArray(album.sections) && album.sections.every(isSavedAlbumSection) &&
    Array.isArray(album.parts) && album.parts.every(isSavedAlbumPart);
}

function isSavedAlbumSource(value: unknown): value is SavedAlbumSource {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const source = value as Partial<SavedAlbumSource>;
  return source.kind === "video"
    ? typeof source.bvid === "string" && source.bvid.length > 0 && Number.isFinite(source.aid)
    : source.kind === "season" && Number.isSafeInteger(source.seasonId) && (source.seasonId ?? 0) > 0 &&
      Number.isSafeInteger(source.ownerMid) && (source.ownerMid ?? 0) > 0;
}

function isSavedAlbumSection(value: unknown): value is SavedAlbumSection {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const section = value as Partial<SavedAlbumSection>;
  return typeof section.id === "string" && section.id.length > 0 && typeof section.title === "string";
}

function isSavedAlbumPart(value: unknown): value is SavedAlbumPart {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const part = value as Partial<SavedAlbumPart>;
  return typeof part.bvid === "string" && part.bvid.length > 0 &&
    Number.isFinite(part.aid) &&
    typeof part.cid === "string" && part.cid.length > 0 &&
    Number.isSafeInteger(part.pageNumber) && (part.pageNumber ?? 0) > 0 &&
    typeof part.title === "string" && typeof part.videoTitle === "string" &&
    typeof part.uploaderName === "string" && Number.isFinite(part.uploaderMid) &&
    Number.isSafeInteger(part.durationSeconds) && (part.durationSeconds ?? -1) >= 0 &&
    typeof part.coverUrl === "string" && typeof part.description === "string" &&
    Number.isFinite(part.publishedAt) && typeof part.sectionId === "string" && part.sectionId.length > 0 &&
    (part.availability === "available" || part.availability === "unavailable") &&
    Boolean(part.dimension) && Number.isFinite(part.dimension?.width) &&
    Number.isFinite(part.dimension?.height) && Number.isFinite(part.dimension?.rotate);
}
