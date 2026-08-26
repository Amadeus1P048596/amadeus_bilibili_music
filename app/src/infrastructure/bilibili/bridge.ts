import { invoke } from "@tauri-apps/api/core";

import {
  BilibiliBridgeContractError,
  parseBilibiliAccountProfile,
  parseAuthStatus,
  parseCollectionCatalogPage,
  parseCollectionItemsPage,
  parseFavoriteFolderList,
  parseFavoriteItemsPage,
  parseMusicRankingResult,
  parseRelatedVideoCandidates,
  parseUploaderFollowResult,
  parseUploaderVideosPage,
  parseVideoCoinResult,
  parseVideoLikeResult,
  parseVideoOwnerResult,
  parseVideoContextResult,
} from "./guards";

import type { RelatedVideoCandidates } from "../../application/recommendationRetriever";

import type {
  AudioPlaybackInfo,
  AuthStatus,
  BackendHealth,
  BilibiliAccountProfile,
  BilibiliError,
  CoinVideoRequest,
  CollectionCatalogPage,
  CollectionItemsPage,
  CollectionItemsRequest,
  FavoriteFolderList,
  FavoriteItemsPage,
  FavoriteItemsRequest,
  MusicRankingResult,
  PollQrLoginRequest,
  PreparedAudioPlayback,
  QrLoginPollResult,
  QrLoginTicket,
  ResolveAudioRequest,
  RelatedVideosRequest,
  SearchPage,
  SearchRequest,
  SetUploaderFollowRequest,
  SetVideoLikeRequest,
  UploaderFollowResult,
  UploaderVideosPage,
  UploaderVideosRequest,
  UploaderSearchItem,
  UploaderCollectionsRequest,
  VideoPagesRequest,
  VideoPagesResult,
  VideoContextRequest,
  VideoContextResult,
  VideoOwnerRequest,
  VideoOwnerResult,
  VideoSearchItem,
  VideoCoinResult,
  VideoLikeResult,
} from "./types";

const command = {
  backendHealth: "backend_health",
  createQrLogin: "bilibili_create_qr_login",
  pollQrLogin: "bilibili_poll_qr_login",
  authStatus: "bilibili_auth_status",
  accountProfile: "bilibili_account_profile",
  logout: "bilibili_logout",
  searchVideos: "bilibili_search_videos",
  musicRanking: "bilibili_music_ranking",
  searchUploaders: "bilibili_search_uploaders",
  listUploaderVideos: "bilibili_list_uploader_videos",
  getVideoPages: "bilibili_get_video_pages",
  getVideoOwner: "bilibili_get_video_owner",
  getVideoContext: "bilibili_get_video_context",
  resolveAudio: "bilibili_resolve_audio",
  prepareAudio: "bilibili_prepare_audio",
  promotePreparedAudio: "bilibili_promote_prepared_audio",
  clearPreparedAudio: "bilibili_clear_prepared_audio",
  setVideoLike: "bilibili_set_video_like",
  coinVideo: "bilibili_coin_video",
  setUploaderFollow: "bilibili_set_uploader_follow",
  relatedVideos: "bilibili_related_videos",
  listFavoriteFolders: "bilibili_list_favorite_folders",
  listFavoriteItems: "bilibili_list_favorite_items",
  listUploaderCollections: "bilibili_list_uploader_collections",
  listCollectionItems: "bilibili_list_collection_items",
} as const;

export const bilibiliBridge = {
  getBackendHealth(): Promise<BackendHealth> {
    return invoke<BackendHealth>(command.backendHealth);
  },

  createQrLogin(): Promise<QrLoginTicket> {
    return invoke<QrLoginTicket>(command.createQrLogin);
  },

  pollQrLogin(request: PollQrLoginRequest): Promise<QrLoginPollResult> {
    return invoke<QrLoginPollResult>(command.pollQrLogin, {
      qrcodeKey: request.qrcodeKey,
    });
  },

  async getAuthStatus(): Promise<AuthStatus> {
    const response = await invoke<unknown>(command.authStatus);
    return parseAuthStatus(response, command.authStatus);
  },

  async logout(): Promise<AuthStatus> {
    const response = await invoke<unknown>(command.logout);
    return parseAuthStatus(response, command.logout);
  },

  async getAccountProfile(): Promise<BilibiliAccountProfile> {
    const response = await invoke<unknown>(command.accountProfile);
    return parseBilibiliAccountProfile(response, command.accountProfile);
  },

  searchVideos(request: SearchRequest): Promise<SearchPage<VideoSearchItem>> {
    return invoke<SearchPage<VideoSearchItem>>(command.searchVideos, {
      keyword: request.keyword,
      page: request.page,
    });
  },

  async getMusicRanking(): Promise<MusicRankingResult> {
    const response = await invoke<unknown>(command.musicRanking);
    return parseMusicRankingResult(response, command.musicRanking);
  },

  searchUploaders(request: SearchRequest): Promise<SearchPage<UploaderSearchItem>> {
    return invoke<SearchPage<UploaderSearchItem>>(command.searchUploaders, {
      keyword: request.keyword,
      page: request.page,
    });
  },

  async listUploaderVideos(
    request: UploaderVideosRequest,
  ): Promise<UploaderVideosPage> {
    const response = await invoke<unknown>(command.listUploaderVideos, {
      uploaderMid: request.uploaderMid,
      page: request.page,
    });
    const parsed = parseUploaderVideosPage(response, command.listUploaderVideos);
    if (parsed.uploaderMid !== request.uploaderMid || parsed.page !== request.page) {
      throw new BilibiliBridgeContractError(command.listUploaderVideos);
    }
    return parsed;
  },

  getVideoPages(request: VideoPagesRequest): Promise<VideoPagesResult> {
    return invoke<VideoPagesResult>(command.getVideoPages, {
      bvid: request.bvid,
    });
  },

  async getVideoOwner(request: VideoOwnerRequest): Promise<VideoOwnerResult> {
    const response = await invoke<unknown>(command.getVideoOwner, {
      bvid: request.bvid,
    });
    const parsed = parseVideoOwnerResult(response, command.getVideoOwner);
    if (parsed.bvid !== request.bvid) {
      throw new BilibiliBridgeContractError(command.getVideoOwner);
    }
    return parsed;
  },

  async getVideoContext(request: VideoContextRequest): Promise<VideoContextResult> {
    const response = await invoke<unknown>(command.getVideoContext, { bvid: request.bvid });
    const parsed = parseVideoContextResult(response, command.getVideoContext);
    if (parsed.video.bvid !== request.bvid) throw new BilibiliBridgeContractError(command.getVideoContext);
    return parsed;
  },

  resolveAudio(request: ResolveAudioRequest): Promise<AudioPlaybackInfo> {
    return invoke<AudioPlaybackInfo>(command.resolveAudio, {
      bvid: request.bvid,
      cid: request.cid,
    });
  },

  prepareAudio(request: ResolveAudioRequest): Promise<PreparedAudioPlayback> {
    return invoke<PreparedAudioPlayback>(command.prepareAudio, {
      bvid: request.bvid,
      cid: request.cid,
    });
  },

  promotePreparedAudio(sessionId: string): Promise<boolean> {
    return invoke<boolean>(command.promotePreparedAudio, { sessionId });
  },

  clearPreparedAudio(): Promise<boolean> {
    return invoke<boolean>(command.clearPreparedAudio);
  },

  async setVideoLike(request: SetVideoLikeRequest): Promise<VideoLikeResult> {
    const response = await invoke<unknown>(command.setVideoLike, {
      bvid: request.bvid,
      liked: request.liked,
    });
    const parsed = parseVideoLikeResult(response, command.setVideoLike);
    if (parsed.bvid !== request.bvid || parsed.liked !== request.liked) {
      throw new BilibiliBridgeContractError(command.setVideoLike);
    }
    return parsed;
  },

  async coinVideo(request: CoinVideoRequest): Promise<VideoCoinResult> {
    const response = await invoke<unknown>(command.coinVideo, {
      bvid: request.bvid,
      multiply: request.multiply,
      alsoLike: request.alsoLike,
    });
    const parsed = parseVideoCoinResult(response, command.coinVideo);
    if (
      parsed.bvid !== request.bvid ||
      parsed.requestedMultiply !== request.multiply ||
      parsed.requestedLike !== request.alsoLike
    ) {
      throw new BilibiliBridgeContractError(command.coinVideo);
    }
    return parsed;
  },

  async setUploaderFollow(
    request: SetUploaderFollowRequest,
  ): Promise<UploaderFollowResult> {
    const response = await invoke<unknown>(command.setUploaderFollow, {
      uploaderMid: request.uploaderMid,
      following: request.following,
    });
    const parsed = parseUploaderFollowResult(response, command.setUploaderFollow);
    if (
      parsed.uploaderMid !== request.uploaderMid ||
      parsed.following !== request.following
    ) {
      throw new BilibiliBridgeContractError(command.setUploaderFollow);
    }
    return parsed;
  },

  async relatedVideos(
    request: RelatedVideosRequest,
  ): Promise<RelatedVideoCandidates> {
    const response = await invoke<unknown>(command.relatedVideos, {
      seedBvid: request.seedBvid,
    });
    const parsed = parseRelatedVideoCandidates(response, command.relatedVideos);
    if (parsed.seedBvid !== request.seedBvid) {
      throw new BilibiliBridgeContractError(command.relatedVideos);
    }
    return parsed;
  },

  async listFavoriteFolders(): Promise<FavoriteFolderList> {
    const response = await invoke<unknown>(command.listFavoriteFolders);
    return parseFavoriteFolderList(response, command.listFavoriteFolders);
  },

  async listFavoriteItems(request: FavoriteItemsRequest): Promise<FavoriteItemsPage> {
    const response = await invoke<unknown>(command.listFavoriteItems, {
      mediaId: request.mediaId,
      page: request.page,
    });
    const parsed = parseFavoriteItemsPage(response, command.listFavoriteItems);
    if (parsed.folder.mediaId !== request.mediaId || parsed.page !== request.page) {
      throw new BilibiliBridgeContractError(command.listFavoriteItems);
    }
    return parsed;
  },

  async listUploaderCollections(
    request: UploaderCollectionsRequest,
  ): Promise<CollectionCatalogPage> {
    const response = await invoke<unknown>(command.listUploaderCollections, {
      uploaderMid: request.uploaderMid,
      page: request.page,
    });
    const parsed = parseCollectionCatalogPage(
      response,
      command.listUploaderCollections,
    );
    if (parsed.uploaderMid !== request.uploaderMid || parsed.page !== request.page) {
      throw new BilibiliBridgeContractError(command.listUploaderCollections);
    }
    return parsed;
  },

  async listCollectionItems(
    request: CollectionItemsRequest,
  ): Promise<CollectionItemsPage> {
    const response = await invoke<unknown>(command.listCollectionItems, {
      uploaderMid: request.uploaderMid,
      seasonId: request.seasonId,
      page: request.page,
    });
    const parsed = parseCollectionItemsPage(response, command.listCollectionItems);
    if (
      parsed.collection.uploaderMid !== request.uploaderMid ||
      parsed.collection.seasonId !== request.seasonId ||
      parsed.page !== request.page
    ) {
      throw new BilibiliBridgeContractError(command.listCollectionItems);
    }
    return parsed;
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const hasString = (value: Record<string, unknown>, field: string): boolean =>
  typeof value[field] === "string";

const hasNumber = (value: Record<string, unknown>, field: string): boolean =>
  typeof value[field] === "number";

export function isBilibiliError(value: unknown): value is BilibiliError {
  if (!isRecord(value) || typeof value.kind !== "string") {
    return false;
  }

  switch (value.kind) {
    case "invalid_input":
      return hasString(value, "field") && hasString(value, "message");
    case "authentication_required":
      return hasString(value, "capability") && hasString(value, "message");
    case "csrf":
      return (
        hasString(value, "capability") &&
        (value.reason === "missing" || value.reason === "rejected") &&
        hasString(value, "message")
      );
    case "network":
      return hasString(value, "capability") && hasString(value, "message");
    case "http_status":
      return hasString(value, "capability") && hasNumber(value, "status");
    case "remote":
      return (
        hasString(value, "capability") &&
        hasNumber(value, "code") &&
        hasString(value, "message")
      );
    case "verification_required":
      return (
        hasString(value, "capability") &&
        (value.evidence === "remote_code_minus352" ||
          value.evidence === "verification_voucher")
      );
    case "capability_unavailable":
      return hasString(value, "capability") && hasString(value, "reason");
    case "contract_changed":
      return hasString(value, "capability") && hasString(value, "message");
    case "credential_storage":
      return (
        isCredentialOperation(value.operation) &&
        isCredentialFailureReason(value.reason)
      );
    default:
      return false;
  }
}

const credentialOperations = ["save", "delete", "encode"] as const;
const credentialFailureReasons = [
  "unsupported_platform",
  "unavailable",
  "access_denied",
  "capacity_exceeded",
  "corrupt",
  "unsupported_version",
] as const;

type CredentialStorageError = Extract<
  BilibiliError,
  { readonly kind: "credential_storage" }
>;

const isCredentialOperation = (
  value: unknown,
): value is CredentialStorageError["operation"] =>
  typeof value === "string" &&
  credentialOperations.includes(value as (typeof credentialOperations)[number]);

const isCredentialFailureReason = (
  value: unknown,
): value is CredentialStorageError["reason"] =>
  typeof value === "string" &&
  credentialFailureReasons.includes(
    value as (typeof credentialFailureReasons)[number],
  );
