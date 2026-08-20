import type {
  RecommendationCandidate,
  RelatedVideoCandidates,
} from "../../application/recommendationRetriever";
import type {
  AuthState,
  AuthStatus,
  BilibiliAccountProfile,
  CollectionArchiveItem,
  CollectionCatalogPage,
  CollectionItemsPage,
  CollectionSummary,
  FavoriteFolder,
  FavoriteFolderDetails,
  FavoriteFolderList,
  FavoriteItemsPage,
  FavoriteResourceItem,
  FavoriteResourceKind,
  MusicRankingResult,
  PlaylistUploader,
  RemoteItemAvailability,
  UploaderFollowResult,
  UploaderVideosPage,
  VideoCoinResult,
  VideoContextResult,
  UgcSeason,
  UgcSeasonEpisode,
  VideoPage,
  VideoLikeResult,
  VideoOwnerResult,
  VideoPartsHint,
} from "./types";

const authStates: readonly AuthState[] = [
  "restoring",
  "signed_out",
  "authenticated",
  "needs_relogin",
  "credential_unavailable",
];

export class BilibiliBridgeContractError extends Error {
  readonly kind = "bilibili_bridge_contract";
  readonly command: string;

  constructor(command: string) {
    super(`Bilibili command returned an invalid response: ${command}`);
    this.name = "BilibiliBridgeContractError";
    this.command = command;
  }
}

export function isAuthState(value: unknown): value is AuthState {
  return typeof value === "string" && authStates.includes(value as AuthState);
}

export function isAuthStatus(value: unknown): value is AuthStatus {
  if (!isRecord(value)) {
    return false;
  }
  const keys = Object.keys(value);
  return (
    keys.length === 2 &&
    keys.includes("authenticated") &&
    keys.includes("state") &&
    typeof value.authenticated === "boolean" &&
    isAuthState(value.state) &&
    value.authenticated === (value.state === "authenticated")
  );
}

export function parseAuthStatus(value: unknown, command: string): AuthStatus {
  if (!isAuthStatus(value)) {
    throw new BilibiliBridgeContractError(command);
  }
  return {
    authenticated: value.authenticated,
    state: value.state,
  };
}

export function parseBilibiliAccountProfile(
  value: unknown,
  command: string,
): BilibiliAccountProfile {
  return parsePayload(value, command, isBilibiliAccountProfile);
}

export function parseUploaderVideosPage(
  value: unknown,
  command: string,
): UploaderVideosPage {
  return parsePayload(value, command, isUploaderVideosPage);
}

export function parseMusicRankingResult(
  value: unknown,
  command: string,
): MusicRankingResult {
  return parsePayload(value, command, isMusicRankingResult);
}

export function isMusicRankingResult(
  value: unknown,
): value is MusicRankingResult {
  return (
    isRecord(value) &&
    hasExactKeys(value, ["items"]) &&
    Array.isArray(value.items) &&
    value.items.length > 0 &&
    value.items.every(isVideoSearchItem)
  );
}

export function parseFavoriteFolderList(
  value: unknown,
  command: string,
): FavoriteFolderList {
  return parsePayload(value, command, isFavoriteFolderList);
}

export function parseFavoriteItemsPage(
  value: unknown,
  command: string,
): FavoriteItemsPage {
  return parsePayload(value, command, isFavoriteItemsPage);
}

export function parseCollectionCatalogPage(
  value: unknown,
  command: string,
): CollectionCatalogPage {
  return parsePayload(value, command, isCollectionCatalogPage);
}

export function parseCollectionItemsPage(
  value: unknown,
  command: string,
): CollectionItemsPage {
  return parsePayload(value, command, isCollectionItemsPage);
}

export function parseVideoOwnerResult(
  value: unknown,
  command: string,
): VideoOwnerResult {
  return parsePayload(value, command, isVideoOwnerResult);
}

export function parseVideoContextResult(value: unknown, command: string): VideoContextResult {
  return parsePayload(value, command, isVideoContextResult);
}

export function parseVideoLikeResult(
  value: unknown,
  command: string,
): VideoLikeResult {
  return parsePayload(value, command, isVideoLikeResult);
}

export function parseVideoCoinResult(
  value: unknown,
  command: string,
): VideoCoinResult {
  return parsePayload(value, command, isVideoCoinResult);
}

export function parseUploaderFollowResult(
  value: unknown,
  command: string,
): UploaderFollowResult {
  return parsePayload(value, command, isUploaderFollowResult);
}

export function parseRelatedVideoCandidates(
  value: unknown,
  command: string,
): RelatedVideoCandidates {
  return parsePayload(value, command, isRelatedVideoCandidates);
}

export function isRelatedVideoCandidates(
  value: unknown,
): value is RelatedVideoCandidates {
  return (
    isRecord(value) &&
    hasExactKeys(value, ["retrievalSource", "seedBvid", "items"]) &&
    value.retrievalSource === "bilibili_related_video" &&
    isString(value.seedBvid) &&
    isArrayOf(value.items, isRecommendationCandidate) &&
    value.items.every(
      (item) =>
        item.retrievalSource === value.retrievalSource &&
        item.seedBvid === value.seedBvid,
    )
  );
}

function isRecommendationCandidate(
  value: unknown,
): value is RecommendationCandidate {
  return (
    isRecord(value) &&
    hasExactKeys(value, [
      "retrievalSource",
      "seedBvid",
      "bvid",
      "aid",
      "title",
      "uploaderMid",
      "uploaderName",
      "durationSeconds",
      "coverUrl",
      "description",
      "publishedAt",
      "availability",
    ]) &&
    value.retrievalSource === "bilibili_related_video" &&
    isString(value.seedBvid) &&
    isString(value.bvid) &&
    value.bvid.length > 0 &&
    isUnsignedInteger(value.aid) &&
    value.aid > 0 &&
    isString(value.title) &&
    isUnsignedInteger(value.uploaderMid) &&
    value.uploaderMid > 0 &&
    isString(value.uploaderName) &&
    isUnsignedInteger(value.durationSeconds) &&
    isString(value.coverUrl) &&
    isString(value.description) &&
    isSignedInteger(value.publishedAt) &&
    isRemoteItemAvailability(value.availability)
  );
}

export function isVideoLikeResult(value: unknown): value is VideoLikeResult {
  return (
    isRecord(value) &&
    hasExactKeys(value, ["bvid", "liked"]) &&
    isString(value.bvid) &&
    typeof value.liked === "boolean"
  );
}

export function isVideoCoinResult(value: unknown): value is VideoCoinResult {
  return (
    isRecord(value) &&
    hasExactKeys(value, [
      "bvid",
      "requestedMultiply",
      "requestedLike",
      "likeApplied",
    ]) &&
    isString(value.bvid) &&
    (value.requestedMultiply === 1 || value.requestedMultiply === 2) &&
    typeof value.requestedLike === "boolean" &&
    typeof value.likeApplied === "boolean"
  );
}

export function isUploaderFollowResult(
  value: unknown,
): value is UploaderFollowResult {
  return (
    isRecord(value) &&
    hasExactKeys(value, ["uploaderMid", "following"]) &&
    isUnsignedInteger(value.uploaderMid) &&
    typeof value.following === "boolean"
  );
}

export function isFavoriteFolderList(value: unknown): value is FavoriteFolderList {
  return (
    isRecord(value) &&
    value.source === "bilibili_favorites_readonly" &&
    isUnsignedInteger(value.ownerMid) &&
    isUnsignedInteger(value.totalCount) &&
    isArrayOf(value.items, isFavoriteFolder) &&
    value.items.every((item) => item.ownerMid === value.ownerMid)
  );
}

export function isFavoriteItemsPage(value: unknown): value is FavoriteItemsPage {
  return (
    isRecord(value) &&
    value.source === "bilibili_favorites_readonly" &&
    isFavoriteFolderDetails(value.folder) &&
    isUnsignedInteger(value.page) &&
    isUnsignedInteger(value.pageSize) &&
    isUnsignedInteger(value.totalItems) &&
    typeof value.hasMore === "boolean" &&
    isArrayOf(value.items, isFavoriteResourceItem)
  );
}

export function isCollectionCatalogPage(
  value: unknown,
): value is CollectionCatalogPage {
  return (
    isRecord(value) &&
    value.source === "bilibili_collections_readonly" &&
    isUnsignedInteger(value.uploaderMid) &&
    isUnsignedInteger(value.page) &&
    isUnsignedInteger(value.pageSize) &&
    isUnsignedInteger(value.reportedTotal) &&
    isArrayOf(value.items, isCollectionSummary) &&
    value.items.every((item) => item.uploaderMid === value.uploaderMid)
  );
}

export function isCollectionItemsPage(value: unknown): value is CollectionItemsPage {
  return (
    isRecord(value) &&
    value.source === "bilibili_collections_readonly" &&
    isCollectionSummary(value.collection) &&
    isUnsignedInteger(value.page) &&
    isUnsignedInteger(value.pageSize) &&
    isUnsignedInteger(value.totalItems) &&
    isArrayOf(value.items, isCollectionArchiveItem)
  );
}

export function isVideoOwnerResult(value: unknown): value is VideoOwnerResult {
  return (
    isRecord(value) &&
    hasExactKeys(value, ["bvid", "owner"]) &&
    isNonemptyString(value.bvid) &&
    isRecord(value.owner) &&
    hasExactKeys(value.owner, ["mid", "name", "avatarUrl"]) &&
    isPositiveSafeInteger(value.owner.mid) &&
    isNonemptyString(value.owner.name) &&
    isString(value.owner.avatarUrl)
  );
}

export function isVideoContextResult(value: unknown): value is VideoContextResult {
  return isRecord(value) && hasExactKeys(value, ["video", "pages", "season"]) &&
    isVideoSearchItem(value.video) && isArrayOf(value.pages, isVideoPage) &&
    (value.season === null || isUgcSeason(value.season));
}

function isUgcSeason(value: unknown): value is UgcSeason {
  return isRecord(value) && hasExactKeys(value, ["id", "title", "coverUrl", "description", "ownerMid", "sections"]) &&
    isPositiveSafeInteger(value.id) && isNonemptyString(value.title) && isString(value.coverUrl) &&
    isString(value.description) && isPositiveSafeInteger(value.ownerMid) &&
    isArrayOf(value.sections, (section): section is UgcSeason["sections"][number] => isRecord(section) && hasExactKeys(section, ["id", "title", "episodes"]) &&
      isPositiveSafeInteger(section.id) && isString(section.title) && isArrayOf(section.episodes, isUgcSeasonEpisode));
}

function isUgcSeasonEpisode(value: unknown): value is UgcSeasonEpisode {
  return isRecord(value) && hasExactKeys(value, ["id", "bvid", "aid", "title", "uploader", "coverUrl", "description", "publishedAt", "pages"]) &&
    isPositiveSafeInteger(value.id) && isNonemptyString(value.bvid) && isPositiveSafeInteger(value.aid) &&
    isString(value.title) && isRecord(value.uploader) && hasExactKeys(value.uploader, ["mid", "name", "avatarUrl"]) &&
    isPositiveSafeInteger(value.uploader.mid) && isNonemptyString(value.uploader.name) && isString(value.uploader.avatarUrl) &&
    isString(value.coverUrl) && isString(value.description) && isSignedInteger(value.publishedAt) &&
    isArrayOf(value.pages, isVideoPage);
}

function isVideoPage(value: unknown): value is VideoPage {
  return isRecord(value) && hasExactKeys(value, ["cid", "page", "part", "durationSeconds", "dimension"]) &&
    isPositiveSafeInteger(value.cid) && isPositiveSafeInteger(value.page) && isString(value.part) &&
    isUnsignedInteger(value.durationSeconds) && isRecord(value.dimension) &&
    hasExactKeys(value.dimension, ["width", "height", "rotate"]) &&
    isUnsignedInteger(value.dimension.width) && isUnsignedInteger(value.dimension.height) && isUnsignedInteger(value.dimension.rotate);
}

export function isBilibiliAccountProfile(
  value: unknown,
): value is BilibiliAccountProfile {
  return (
    isRecord(value) &&
    hasExactKeys(value, ["mid", "name", "avatarUrl"]) &&
    isPositiveSafeInteger(value.mid) &&
    isNonemptyString(value.name) &&
    isString(value.avatarUrl)
  );
}

export function isUploaderVideosPage(
  value: unknown,
): value is UploaderVideosPage {
  return (
    isRecord(value) &&
    hasExactKeys(value, [
      "uploaderMid",
      "page",
      "pageSize",
      "totalItems",
      "totalPages",
      "items",
    ]) &&
    isPositiveSafeInteger(value.uploaderMid) &&
    isPositiveSafeInteger(value.page) &&
    isPositiveSafeInteger(value.pageSize) &&
    isUnsignedInteger(value.totalItems) &&
    isUnsignedInteger(value.totalPages) &&
    isArrayOf(value.items, isVideoSearchItem)
  );
}

function isVideoSearchItem(value: unknown): value is import("./types").VideoSearchItem {
  return (
    isRecord(value) &&
    hasExactKeys(value, [
      "bvid",
      "aid",
      "title",
      "uploaderName",
      "uploaderMid",
      "durationText",
      "coverUrl",
      "description",
      "publishedAt",
    ]) &&
    isNonemptyString(value.bvid) &&
    isPositiveSafeInteger(value.aid) &&
    isString(value.title) &&
    isString(value.uploaderName) &&
    isPositiveSafeInteger(value.uploaderMid) &&
    isString(value.durationText) &&
    isString(value.coverUrl) &&
    isString(value.description) &&
    isSignedInteger(value.publishedAt)
  );
}

function isFavoriteFolder(value: unknown): value is FavoriteFolder {
  return (
    isRecord(value) &&
    isUnsignedInteger(value.mediaId) &&
    isUnsignedInteger(value.fid) &&
    isUnsignedInteger(value.ownerMid) &&
    isString(value.title) &&
    isUnsignedInteger(value.mediaCount)
  );
}

function isFavoriteFolderDetails(value: unknown): value is FavoriteFolderDetails {
  return (
    isRecord(value) &&
    isUnsignedInteger(value.mediaId) &&
    isUnsignedInteger(value.ownerMid) &&
    isString(value.title) &&
    isString(value.coverUrl) &&
    isString(value.description)
  );
}

function isFavoriteResourceItem(value: unknown): value is FavoriteResourceItem {
  return (
    isRecord(value) &&
    isUnsignedInteger(value.resourceId) &&
    isSignedInteger(value.resourceTypeCode) &&
    isFavoriteResourceKind(value.resourceKind) &&
    isNullableString(value.bvid) &&
    isString(value.title) &&
    isString(value.coverUrl) &&
    isString(value.description) &&
    isUnsignedInteger(value.durationSeconds) &&
    (value.uploader === null || isPlaylistUploader(value.uploader)) &&
    isSignedInteger(value.publishedAt) &&
    isSignedInteger(value.addedAt) &&
    isRemoteItemAvailability(value.availability) &&
    isSignedInteger(value.remoteAttribute) &&
    isVideoPartsHint(value.parts)
  );
}

function isPlaylistUploader(value: unknown): value is PlaylistUploader {
  return (
    isRecord(value) &&
    isUnsignedInteger(value.mid) &&
    isString(value.name) &&
    isString(value.avatarUrl)
  );
}

function isCollectionSummary(value: unknown): value is CollectionSummary {
  return (
    isRecord(value) &&
    isUnsignedInteger(value.seasonId) &&
    isUnsignedInteger(value.uploaderMid) &&
    isString(value.title) &&
    isString(value.description) &&
    isString(value.coverUrl) &&
    isSignedInteger(value.publishedAt) &&
    isUnsignedInteger(value.totalItems)
  );
}

function isCollectionArchiveItem(value: unknown): value is CollectionArchiveItem {
  return (
    isRecord(value) &&
    isUnsignedInteger(value.aid) &&
    isNullableString(value.bvid) &&
    isString(value.title) &&
    isString(value.coverUrl) &&
    isUnsignedInteger(value.durationSeconds) &&
    isSignedInteger(value.publishedAt) &&
    isRemoteItemAvailability(value.availability) &&
    isSignedInteger(value.remoteState) &&
    isVideoPartsHint(value.parts)
  );
}

function isVideoPartsHint(value: unknown): value is VideoPartsHint {
  return (
    isRecord(value) &&
    isNullableUnsignedInteger(value.knownPageCount) &&
    isNullableUnsignedInteger(value.firstCid)
  );
}

const favoriteResourceKinds: readonly FavoriteResourceKind[] = [
  "video",
  "audio",
  "video_collection",
  "unknown",
];

const remoteItemAvailabilities: readonly RemoteItemAvailability[] = [
  "available",
  "unavailable",
  "unknown",
];

function isFavoriteResourceKind(value: unknown): value is FavoriteResourceKind {
  return (
    typeof value === "string" &&
    favoriteResourceKinds.includes(value as FavoriteResourceKind)
  );
}

function isRemoteItemAvailability(
  value: unknown,
): value is RemoteItemAvailability {
  return (
    typeof value === "string" &&
    remoteItemAvailabilities.includes(value as RemoteItemAvailability)
  );
}

function parsePayload<T>(
  value: unknown,
  command: string,
  guard: (candidate: unknown) => candidate is T,
): T {
  if (!guard(value)) {
    throw new BilibiliBridgeContractError(command);
  }
  return value;
}

function isArrayOf<T>(
  value: unknown,
  guard: (candidate: unknown) => candidate is T,
): value is readonly T[] {
  return Array.isArray(value) && value.every(guard);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNonemptyString(value: unknown): value is string {
  return isString(value) && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value);
}

function isSignedInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function isUnsignedInteger(value: unknown): value is number {
  return isSignedInteger(value) && value >= 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return isSignedInteger(value) && value > 0;
}

function isNullableUnsignedInteger(value: unknown): value is number | null {
  return value === null || isUnsignedInteger(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(
  value: Record<string, unknown>,
  expectedKeys: readonly string[],
): boolean {
  const actualKeys = Object.keys(value);
  return (
    actualKeys.length === expectedKeys.length &&
    expectedKeys.every((key) =>
      Object.prototype.hasOwnProperty.call(value, key),
    )
  );
}
