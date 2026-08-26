export interface BackendHealth {
  readonly status: string;
  readonly backend: string;
  readonly version: string;
}

export interface QrLoginTicket {
  readonly url: string;
  readonly qrcodeKey: string;
}

export type QrLoginStatus =
  | "waiting_for_scan"
  | "waiting_for_confirmation"
  | "expired"
  | "authenticated";

export interface QrLoginPollResult {
  readonly status: QrLoginStatus;
  readonly message: string;
  readonly authenticated: boolean;
}

export type AuthState =
  | "restoring"
  | "signed_out"
  | "authenticated"
  | "needs_relogin"
  | "credential_unavailable";

export interface AuthStatus {
  readonly authenticated: boolean;
  readonly state: AuthState;
}

export interface BilibiliAccountProfile {
  readonly mid: number;
  readonly name: string;
  readonly avatarUrl: string;
}

export interface SearchPage<TItem> {
  readonly source: string;
  readonly page: number;
  readonly pageSize: number;
  readonly totalResults: number;
  readonly totalPages: number;
  readonly items: readonly TItem[];
}

export interface VideoSearchItem {
  readonly bvid: string;
  readonly aid: number;
  readonly title: string;
  readonly uploaderName: string;
  readonly uploaderMid: number;
  readonly durationText: string;
  readonly coverUrl: string;
  readonly description: string;
  readonly publishedAt: number;
}

export interface MusicRankingResult {
  readonly items: readonly VideoSearchItem[];
}

export interface UploaderSearchItem {
  readonly mid: number;
  readonly name: string;
  readonly signature: string;
  readonly avatarUrl: string;
  readonly fans: number;
  readonly videos: number;
}

export interface UploaderVideosPage {
  readonly uploaderMid: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
  readonly items: readonly VideoSearchItem[];
}

export interface VideoPagesResult {
  readonly bvid: string;
  readonly pages: readonly VideoPage[];
}

export interface VideoOwnerResult {
  readonly bvid: string;
  readonly owner: PlaylistUploader;
}

export interface VideoContextResult {
  readonly video: VideoSearchItem;
  readonly pages: readonly VideoPage[];
  readonly season: UgcSeason | null;
}

export interface UgcSeason {
  readonly id: number;
  readonly title: string;
  readonly coverUrl: string;
  readonly description: string;
  readonly ownerMid: number;
  readonly sections: readonly UgcSeasonSection[];
}

export interface UgcSeasonSection {
  readonly id: number;
  readonly title: string;
  readonly episodes: readonly UgcSeasonEpisode[];
}

export interface UgcSeasonEpisode {
  readonly id: number;
  readonly bvid: string;
  readonly aid: number;
  readonly title: string;
  readonly uploader: PlaylistUploader;
  readonly coverUrl: string;
  readonly description: string;
  readonly publishedAt: number;
  readonly pages: readonly VideoPage[];
}

export interface VideoPage {
  readonly cid: number;
  readonly page: number;
  readonly part: string;
  readonly durationSeconds: number;
  readonly dimension: VideoDimension;
}

export interface VideoDimension {
  readonly width: number;
  readonly height: number;
  readonly rotate: number;
}

export interface AudioPlaybackInfo {
  readonly bvid: string;
  readonly cid: number;
  readonly quality: number;
  readonly format: string;
  readonly durationMillis: number;
  readonly streams: readonly AudioStream[];
}

export interface AudioStream {
  readonly id: number;
  readonly baseUrl: string;
  readonly backupUrls: readonly string[];
  readonly bandwidth: number;
  readonly mimeType: string;
  readonly codecs: string;
}

export interface SetVideoLikeRequest {
  readonly bvid: string;
  readonly liked: boolean;
}

export interface VideoLikeResult {
  readonly bvid: string;
  readonly liked: boolean;
}

export type CoinMultiply = 1 | 2;

export interface CoinVideoRequest {
  readonly bvid: string;
  readonly multiply: CoinMultiply;
  readonly alsoLike: boolean;
}

export interface VideoCoinResult {
  readonly bvid: string;
  readonly requestedMultiply: CoinMultiply;
  readonly requestedLike: boolean;
  readonly likeApplied: boolean;
}

export interface SetUploaderFollowRequest {
  readonly uploaderMid: number;
  readonly following: boolean;
}

export interface UploaderFollowResult {
  readonly uploaderMid: number;
  readonly following: boolean;
}

export interface FavoriteFolderList {
  readonly source: string;
  readonly ownerMid: number;
  readonly totalCount: number;
  readonly items: readonly FavoriteFolder[];
}

export interface FavoriteFolder {
  readonly mediaId: number;
  readonly fid: number;
  readonly ownerMid: number;
  readonly title: string;
  readonly mediaCount: number;
}

export interface FavoriteItemsPage {
  readonly source: string;
  readonly folder: FavoriteFolderDetails;
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly hasMore: boolean;
  readonly items: readonly FavoriteResourceItem[];
}

export interface FavoriteFolderDetails {
  readonly mediaId: number;
  readonly ownerMid: number;
  readonly title: string;
  readonly coverUrl: string;
  readonly description: string;
}

export type FavoriteResourceKind =
  | "video"
  | "audio"
  | "video_collection"
  | "unknown";

export type RemoteItemAvailability = "available" | "unavailable" | "unknown";

export interface VideoPartsHint {
  readonly knownPageCount: number | null;
  readonly firstCid: number | null;
}

export interface FavoriteResourceItem {
  readonly resourceId: number;
  readonly resourceTypeCode: number;
  readonly resourceKind: FavoriteResourceKind;
  readonly bvid: string | null;
  readonly title: string;
  readonly coverUrl: string;
  readonly description: string;
  readonly durationSeconds: number;
  readonly uploader: PlaylistUploader | null;
  readonly publishedAt: number;
  readonly addedAt: number;
  readonly availability: RemoteItemAvailability;
  readonly remoteAttribute: number;
  readonly parts: VideoPartsHint;
}

export interface PlaylistUploader {
  readonly mid: number;
  readonly name: string;
  readonly avatarUrl: string;
}

export interface CollectionCatalogPage {
  readonly source: string;
  readonly uploaderMid: number;
  readonly page: number;
  readonly pageSize: number;
  readonly reportedTotal: number;
  readonly items: readonly CollectionSummary[];
}

export interface CollectionSummary {
  readonly seasonId: number;
  readonly uploaderMid: number;
  readonly title: string;
  readonly description: string;
  readonly coverUrl: string;
  readonly publishedAt: number;
  readonly totalItems: number;
}

export interface CollectionItemsPage {
  readonly source: string;
  readonly collection: CollectionSummary;
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly items: readonly CollectionArchiveItem[];
}

export interface CollectionArchiveItem {
  readonly aid: number;
  readonly bvid: string | null;
  readonly title: string;
  readonly coverUrl: string;
  readonly durationSeconds: number;
  readonly publishedAt: number;
  readonly availability: RemoteItemAvailability;
  readonly remoteState: number;
  readonly parts: VideoPartsHint;
}

/** Bilibili series are deliberately outside the confirmed MVP scope. */
export type SupportedReadonlyListKind = "favorite_folder" | "uploader_season";
export type UnsupportedReadonlyListKind = "series";

export interface PollQrLoginRequest {
  readonly qrcodeKey: string;
}

export interface SearchRequest {
  readonly keyword: string;
  readonly page: number;
}

export interface UploaderVideosRequest {
  readonly uploaderMid: number;
  readonly page: number;
}

export interface VideoPagesRequest {
  readonly bvid: string;
}

export interface VideoOwnerRequest {
  readonly bvid: string;
}

export interface VideoContextRequest {
  readonly bvid: string;
}

export interface ResolveAudioRequest {
  readonly bvid: string;
  readonly cid: number;
}

export interface PreparedAudioPlayback {
  readonly sessionId: string;
  readonly playback: AudioPlaybackInfo;
}

export interface RelatedVideosRequest {
  readonly seedBvid: string;
}

export interface FavoriteItemsRequest {
  readonly mediaId: number;
  readonly page: number;
}

export interface UploaderCollectionsRequest {
  readonly uploaderMid: number;
  readonly page: number;
}

export interface CollectionItemsRequest {
  readonly uploaderMid: number;
  readonly seasonId: number;
  readonly page: number;
}

export type BilibiliError =
  | {
      readonly kind: "invalid_input";
      readonly field: string;
      readonly message: string;
    }
  | {
      readonly kind: "authentication_required";
      readonly capability: string;
      readonly message: string;
    }
  | {
      readonly kind: "csrf";
      readonly capability: string;
      readonly reason: "missing" | "rejected";
      readonly message: string;
    }
  | {
      readonly kind: "network";
      readonly capability: string;
      readonly message: string;
    }
  | {
      readonly kind: "http_status";
      readonly capability: string;
      readonly status: number;
    }
  | {
      readonly kind: "remote";
      readonly capability: string;
      readonly code: number;
      readonly message: string;
    }
  | {
      readonly kind: "verification_required";
      readonly capability: string;
      readonly evidence: "remote_code_minus352" | "verification_voucher";
    }
  | {
      readonly kind: "capability_unavailable";
      readonly capability: string;
      readonly reason: string;
    }
  | {
      readonly kind: "contract_changed";
      readonly capability: string;
      readonly message: string;
    }
  | {
      readonly kind: "credential_storage";
      readonly operation: "save" | "delete" | "encode";
      readonly reason:
        | "unsupported_platform"
        | "unavailable"
        | "access_denied"
        | "capacity_exceeded"
        | "corrupt"
        | "unsupported_version";
    };
