import { type CSSProperties, type DragEvent as ReactDragEvent, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  bilibiliBridge,
  bilibiliSourceAvailabilityProbe,
  BilibiliBridgeContractError,
  isBilibiliError,
  type AudioPlaybackInfo,
  type AuthState,
  type BilibiliAccountProfile,
  type CollectionCatalogPage,
  type CollectionSummary,
  type UploaderSearchItem,
  type UploaderVideosPage,
  type VideoContextResult,
  type VideoPage,
  type VideoSearchItem,
} from "./infrastructure/bilibili";
import {
  presentAudioElementError,
  presentBilibiliError,
  type ActionableError,
} from "./features/bilibili/errorPresentation";
import { useBilibiliSearch, type BilibiliSearchType } from "./features/bilibili/useBilibiliSearch";
import {
  useBilibiliAuth,
  type BilibiliAuthFailure,
} from "./features/bilibili/useBilibiliAuth";
import { useQrLogin } from "./features/bilibili/useQrLogin";
import { VideoPartSelectionDialog } from "./features/bilibili/VideoPartSelectionDialog";
import { useVideoSearchClassification } from "./features/bilibili/useVideoSearchClassification";
import {
  appNotice,
  type AppNotice,
  type AppNoticeLevel,
} from "./features/notifications/appNotice";
import { useAutoDismissAppNotice } from "./features/notifications/useAutoDismissAppNotice";
import { scrollCurrentPlaybackQueueItemIntoView } from "./features/player/scrollCurrentPlaybackQueueItemIntoView";
import {
  useMusicLibrary,
  type BilibiliTrackSource,
  type MusicLibraryAutoSyncPhase,
} from "./features/library/useMusicLibrary";
import {
  createAmadeusRecommendationService,
  useRecommendationBehavior,
  useRecommendations,
} from "./features/recommendation";
import {
  buildLocalPlaylistPlayerQueue,
  advanceLocalPlaylistAfterNaturalEnd,
  type LocalPlaylistPlayerQueue,
} from "./application/localPlaylistPlayerQueue";
import {
  advanceAfterNaturalEnd,
  createPlayerQueue,
  selectManualPlayableTrack,
  selectNextTrack,
  selectPreviousTrack,
  selectQueueTrack,
  setPlaybackMode,
  type PlayerQueueState,
} from "./application/playerQueue";
import {
  appendVideoPartsKeepingCurrent,
  appendVideoPartsToPlaybackQueue,
  insertVideoPartsNext,
  videoPartQueueEntryId,
  type VideoPartPlaybackQueue,
  type VideoPartQueueEntry,
} from "./application/videoPartPlaybackQueue";
import {
  composeBilibiliTrackTitle,
  type ClassifiedSearchAlbum,
  type ClassifiedSearchSong,
} from "./application/searchResultClassification";
import { isGlobalSearchShortcut } from "./application/globalSearchShortcut";
import { suggestReplacementSearchQueries } from "./application/replacementSourceDiscovery";
import {
  canManagePlaylist,
  closedPlaylistEditor,
  normalizedPlaylistName,
  reducePlaylistEditor,
} from "./features/library/playlistEditorState";
import {
  createPlaylistEditState,
  movePlaylistEditEntry,
  movePlaylistEditEntryByOffset,
  setPlaylistEditGrabbedEntry,
  stageSelectedPlaylistEntriesForRemoval,
  togglePlaylistEditSelection,
  type PlaylistEditState,
} from "./features/library/playlistEditState";
import {
  applySystemPlayerControl,
  configureSystemMenuBarPlayer,
  SystemMediaControlsCommandError,
  subscribeToSystemPlayerControls,
  updateSystemPlayerState,
  type PlayerControlUpdatePort,
} from "./infrastructure/player/systemControls";
import { createBilibiliAudioStreamRecoveryController } from "./infrastructure/player/audioStreamRecovery";
import { createNativePlaybackCoordinator } from "./infrastructure/player/createNativePlaybackCoordinator";
import {
  nativePlaybackBridge,
  type NativePlaybackEvent,
} from "./infrastructure/player/nativePlayback";
import {
  createPlayerVolumePreference,
  type PlayerVolumePreferenceValue,
} from "./infrastructure/player/playerVolumePreference";
import {
  audioQualityLabel,
  createAudioQualityPreference,
  selectPreferredAudioStream,
  type AudioQualityKind,
  type AudioQualityPreference,
} from "./infrastructure/player/audioQualityPreference";
import {
  createMenuBarPlayerPreference,
  type MenuBarPlayerMode,
} from "./infrastructure/player/menuBarPlayerPreference";
import {
  createListeningHistoryStore,
  type ListeningHistoryV1,
  type RecentListeningTrack,
  type ListeningTrackSnapshot,
} from "./infrastructure/player/listeningHistoryStore";
import { createSearchHistoryStore } from "./infrastructure/search/searchHistoryStore";
import type { AudioStreamGeneration } from "./application/audioStreamRecoveryController";
import {
  RadioPlaybackPreparationController,
  type RadioPreparationErrorKind,
} from "./application/radioPlaybackPreparationController";
import {
  VIDEO_PART_AUTO_SKIP_LIMIT,
  VideoPartAutoSkipController,
  videoPartAutoSkipShouldStop,
} from "./application/videoPartAutoSkipController";
import { deterministicTrackId } from "./application/candidateResolver";
import type { Track as LibraryTrack } from "./domain/track";
import {
  refreshSavedSeasonAlbumParts,
  refreshSavedVideoAlbumParts,
  seasonAlbumId,
  videoAlbumId,
  type SavedAlbum,
} from "./domain/savedAlbum";
import { trustedBilibiliImageUrl } from "./infrastructure/security/trustedBilibiliImageUrl";
import type { SyncDirectoryRecoveryStatus } from "./infrastructure/storage/types";
import amadeusIcon from "./assets/amadeus-icon.png";
import "./App.css";

type SectionId =
  | "discover"
  | "daily"
  | "radio"
  | "search"
  | "favorites"
  | "collections"
  | "settings"
  | "uploader"
  | "album"
  | "track_detail"
  | "saved_albums"
  | "recent"
  | "statistics"
  | "liked"
  | `playlist:${string}`;

type IconName =
  | "album"
  | "arrow"
  | "back"
  | "ban"
  | "check"
  | "collection"
  | "daily"
  | "discover"
  | "drag"
  | "down"
  | "forward"
  | "heart"
  | "info"
  | "more"
  | "order"
  | "pause"
  | "play"
  | "playlist"
  | "radio"
  | "recent"
  | "refresh"
  | "remove"
  | "replace"
  | "repeat"
  | "return"
  | "search"
  | "settings"
  | "shuffle"
  | "spark"
  | "statistics"
  | "undo"
  | "up"
  | "user"
  | "volume"
  | "volumeMuted"
  | "warning"
  | "error";

type Track = {
  id: number | string;
  title: string;
  artist: string;
  duration: string;
  source: string;
  tone: string;
  origin: "idle" | "bilibili";
  bvid?: string;
  cid?: string;
  librarySource?: BilibiliTrackSource;
  libraryTrack?: LibraryTrack;
  coverUrl?: string;
  recommendationTrackId?: string;
  playlistId?: string;
  playlistEntryId?: string;
};

type PlaylistContextMenuState = {
  readonly playlistId: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly mode: "actions" | "rename" | "confirm_delete";
  readonly draftName: string;
};

type SongContextMenuState = {
  readonly track: Track;
  readonly x: number;
  readonly y: number;
  readonly mode: "actions" | "add_to_playlist";
};

type PlaylistBatchTargetState = {
  readonly mode: "copy" | "move";
  readonly sourcePlaylistId: string;
  readonly entryIds: readonly string[];
};

type TrackDetailState = {
  readonly track: Track;
  readonly recommendationContext: "daily" | null;
  readonly albums:
    | { readonly phase: "idle" | "loading" }
    | { readonly phase: "success"; readonly videoAlbum: AlbumView | null; readonly seasonAlbum: AlbumView | null }
    | { readonly phase: "error" };
};

type MusicDiscoveryState =
  | { readonly phase: "loading" }
  | { readonly phase: "success"; readonly videos: readonly VideoSearchItem[] }
  | { readonly phase: "error" };

type PlaybackSource = "standard" | "search" | "video_parts" | "radio" | "local_playlist" | "daily" | "discovery";

type LibraryPlaybackQueue = {
  readonly context: "daily" | "discovery";
  readonly state: PlayerQueueState<string>;
  readonly tracksById: ReadonlyMap<string, Track>;
};

type RadioContinuationPhase =
  | "idle"
  | "prefetching"
  | "prefetched"
  | "prefetch_failed"
  | "retry_required"
  | "failed";

type PendingTrackReplacement = {
  readonly playlistId: string;
  readonly replacedEntryId: string;
  readonly replacedTrack: LibraryTrack;
  readonly suggestedQuery: string;
  readonly candidate: {
    readonly video: VideoSearchItem;
    readonly pages: readonly VideoPage[];
    readonly selectedCid: number | null;
  } | null;
};

type PendingSearchVideoAction = {
  readonly kind: "play" | "add_to_playlist" | "toggle_like";
  readonly video: VideoSearchItem;
  readonly pages: readonly PlayableVideoPage[];
  readonly selectedCid: number | null;
  readonly queue: readonly VideoSearchItem[];
  readonly queueState?: PlayerQueueState<string>;
  readonly recordSearchClick: boolean;
};

type PlayableVideoPage = Pick<VideoPage, "cid" | "page" | "part" | "durationSeconds">;
type SearchVideoPartQueueEntry = VideoPartQueueEntry<VideoSearchItem, PlayableVideoPage>;
type SearchVideoPartPlaybackQueue = VideoPartPlaybackQueue<VideoSearchItem, PlayableVideoPage> & {
  readonly label: string;
};

type NativePreparedUiTransition = {
  readonly trackKey: string;
  streamSessionId: string | null;
  readonly commit: () => void;
};

const nativeTrackKey = (track: Pick<Track, "bvid" | "cid">): string | null =>
  track.bvid && track.cid ? `bilibili:${track.bvid}:${track.cid}` : null;
type SearchViewType = "song" | "album" | "uploader";

type AlbumTrackView = {
  readonly video: VideoSearchItem;
  readonly page: VideoPage;
  readonly sectionId: string;
};

type AlbumView = {
  readonly id: string;
  readonly source: SavedAlbum["source"];
  readonly title: string;
  readonly uploaderName: string;
  readonly uploaderMid: number;
  readonly coverUrl: string;
  readonly description: string;
  readonly publishedAt: number;
  readonly sections: SavedAlbum["sections"];
  readonly tracks: readonly AlbumTrackView[];
  readonly totalDurationSeconds: number;
};


type UploaderSpaceIdentity = {
  readonly mid: number;
  readonly name: string;
  readonly avatarUrl: string;
};

type UploaderSpaceState =
  | { readonly phase: "idle" }
  | { readonly phase: "loading"; readonly identity: UploaderSpaceIdentity; readonly page: number }
  | { readonly phase: "success"; readonly identity: UploaderSpaceIdentity; readonly data: UploaderVideosPage }
  | { readonly phase: "error"; readonly identity: UploaderSpaceIdentity; readonly page: number; readonly error: ActionableError };

type UploaderAlbumsState =
  | { readonly phase: "idle" }
  | { readonly phase: "loading"; readonly identity: UploaderSpaceIdentity; readonly page: number }
  | { readonly phase: "success"; readonly identity: UploaderSpaceIdentity; readonly data: CollectionCatalogPage }
  | { readonly phase: "error"; readonly identity: UploaderSpaceIdentity; readonly page: number; readonly error: ActionableError };

type AccountProfileState =
  | { readonly phase: "idle" | "loading" }
  | { readonly phase: "success"; readonly profile: BilibiliAccountProfile }
  | { readonly phase: "error"; readonly error: ActionableError };

type RecommendationPlaybackSession = {
  readonly trackId: string;
  lastSettledMillis: number | null;
  endedHandled: boolean;
};

type ListeningPlaybackSession = {
  readonly sourceKey: string;
  readonly snapshot: ListeningTrackSnapshot;
  lastMediaSeconds: number;
  unflushedMillis: number;
  totalListenedMillis: number;
  qualifiedRecorded: boolean;
};

const trackTonePalette = ["coral", "blue", "moss", "amber", "violet", "ink"] as const;

const idleTrack: Track = {
  id: "idle",
  title: "尚未播放",
  artist: "从发现、搜索或歌单选择一首歌曲",
  duration: "00:00",
  source: "",
  tone: "ink",
  origin: "idle",
};

function searchVideoPartQueueEntry(
  video: VideoSearchItem,
  page: PlayableVideoPage,
): SearchVideoPartQueueEntry {
  return {
    id: videoPartQueueEntryId(video.bvid, page.cid),
    video,
    page,
  };
}

const navigation: Array<{ label: string; items: Array<{ id: SectionId; label: string; icon: IconName; count?: number }> }> = [
  {
    label: "在线音乐",
    items: [
      { id: "discover", label: "发现音乐", icon: "discover" },
      { id: "daily", label: "每日推荐", icon: "daily", count: 30 },
      { id: "radio", label: "猜你喜欢", icon: "radio" },
      { id: "search", label: "搜索", icon: "search" },
    ],
  },
];

const coverStyle = (tone: string) => ({ "--cover-tone": `var(--tone-${tone})` }) as CSSProperties;

const toneForIndex = (index: number) => trackTonePalette[index % trackTonePalette.length];

const videoToTrack = (video: VideoSearchItem, index: number): Track => ({
  id: `bilibili:${video.bvid}`,
  title: video.title,
  artist: video.uploaderName,
  duration: video.durationText,
  source: video.bvid,
  tone: toneForIndex(index),
  origin: "bilibili",
  bvid: video.bvid,
  coverUrl: video.coverUrl,
});

const classifiedSearchSongToTrack = (
  song: ClassifiedSearchSong,
  index: number,
): Track => {
  const librarySource: BilibiliTrackSource = {
    bvid: song.video.bvid,
    cid: String(song.page.cid),
    snapshot: {
      aid: song.video.aid,
      title: song.video.title,
      uploaderName: song.video.uploaderName,
      uploaderMid: song.video.uploaderMid,
      durationText: song.video.durationText,
      coverUrl: song.video.coverUrl,
      description: song.video.description,
      publishedAt: song.video.publishedAt,
      pageNumber: song.page.page,
      pageTitle: song.page.part,
      pageDurationSeconds: song.page.durationSeconds,
    },
  };
  return {
    ...videoToTrack(song.video, index),
    id: `bilibili:${song.video.bvid}:${song.page.cid}`,
    title: song.displayTitle,
    duration: formatDuration(song.page.durationSeconds),
    source: `${song.video.bvid} · P${song.page.page}`,
    cid: String(song.page.cid),
    librarySource,
    recommendationTrackId: recommendationTrackIdForSource(librarySource),
  };
};

const albumViewFromClassified = (album: ClassifiedSearchAlbum): AlbumView => ({
  id: videoAlbumId(album.video.bvid),
  source: { kind: "video", bvid: album.video.bvid, aid: album.video.aid },
  title: album.video.title,
  uploaderName: album.video.uploaderName,
  uploaderMid: album.video.uploaderMid,
  coverUrl: album.video.coverUrl,
  description: album.video.description,
  publishedAt: album.video.publishedAt,
  sections: [{ id: "video", title: "歌曲" }],
  tracks: album.pages.map((page) => ({ video: album.video, page, sectionId: "video" })),
  totalDurationSeconds: album.totalDurationSeconds,
});

const albumViewsFromVideoContext = (context: VideoContextResult): {
  readonly videoAlbum: AlbumView | null;
  readonly seasonAlbum: AlbumView | null;
} => {
  const videoAlbum = context.pages.length > 1 ? albumViewFromClassified({
    video: context.video,
    pages: context.pages,
    totalDurationSeconds: context.pages.reduce((sum, page) => sum + page.durationSeconds, 0),
  }) : null;
  const season = context.season;
  if (!season) return { videoAlbum, seasonAlbum: null };
  const tracks = season.sections.flatMap((section) => section.episodes.flatMap((episode) => {
    const video: VideoSearchItem = {
      bvid: episode.bvid, aid: episode.aid, title: episode.title,
      uploaderName: episode.uploader.name, uploaderMid: episode.uploader.mid,
      durationText: formatDuration(episode.pages.reduce((sum, page) => sum + page.durationSeconds, 0)),
      coverUrl: episode.coverUrl, description: episode.description, publishedAt: episode.publishedAt,
    };
    return episode.pages.map((page) => ({ video, page, sectionId: String(section.id) }));
  }));
  const seasonAlbum: AlbumView = {
    id: seasonAlbumId(season.id), source: { kind: "season", seasonId: season.id, ownerMid: season.ownerMid },
    title: season.title, uploaderName: context.video.uploaderName, uploaderMid: season.ownerMid,
    coverUrl: season.coverUrl || context.video.coverUrl, description: season.description,
    publishedAt: context.video.publishedAt,
    sections: season.sections.map(({ id, title }) => ({ id: String(id), title: title || "歌曲" })),
    tracks, totalDurationSeconds: tracks.reduce((sum, { page }) => sum + page.durationSeconds, 0),
  };
  return { videoAlbum, seasonAlbum };
};

const savedAlbumFromView = (
  album: AlbumView,
  savedAt: string,
  lastCheckedAt: string,
): SavedAlbum => ({
  id: album.id, source: album.source, title: album.title,
  uploaderName: album.uploaderName, uploaderMid: album.uploaderMid,
  coverUrl: album.coverUrl, description: album.description, publishedAt: album.publishedAt,
  sections: album.sections,
  parts: album.tracks.map(({ video, page, sectionId }) => ({
    bvid: video.bvid, aid: video.aid, cid: String(page.cid), pageNumber: page.page,
    title: page.part, videoTitle: video.title, uploaderName: video.uploaderName,
    uploaderMid: video.uploaderMid, durationSeconds: page.durationSeconds,
    coverUrl: video.coverUrl, description: video.description, publishedAt: video.publishedAt,
    sectionId, availability: "available" as const, dimension: page.dimension,
  })),
  savedAt,
  lastCheckedAt,
});

const albumViewFromSaved = (album: SavedAlbum): AlbumView => ({
  id: album.id, source: album.source, title: album.title,
  uploaderName: album.uploaderName, uploaderMid: album.uploaderMid,
  coverUrl: album.coverUrl, description: album.description, publishedAt: album.publishedAt,
  sections: album.sections,
  tracks: album.parts.map((part) => ({
    video: {
      bvid: part.bvid, aid: part.aid, title: part.videoTitle,
      uploaderName: part.uploaderName, uploaderMid: part.uploaderMid,
      durationText: formatDuration(part.durationSeconds), coverUrl: part.coverUrl,
      description: part.description, publishedAt: part.publishedAt,
    },
    page: { cid: Number(part.cid), page: part.pageNumber, part: part.title,
      durationSeconds: part.durationSeconds, dimension: part.dimension },
    sectionId: part.sectionId,
  })),
  totalDurationSeconds: album.parts.reduce((sum, part) => sum + part.durationSeconds, 0),
});

const recentListeningTrackToTrack = (
  recent: RecentListeningTrack,
  index: number,
): Track => ({
  id: `bilibili:${recent.bvid}:${recent.cid}`,
  title: recent.partTitle || recent.videoTitle,
  artist: recent.uploaderName,
  duration: formatDuration(recent.durationSeconds),
  source: `${recent.bvid} · P${recent.pageNumber}`,
  tone: toneForIndex(index),
  origin: "bilibili",
  bvid: recent.bvid,
  cid: recent.cid,
  librarySource: {
    bvid: recent.bvid,
    cid: recent.cid,
    snapshot: {
      aid: recent.aid,
      title: recent.videoTitle,
      uploaderName: recent.uploaderName,
      uploaderMid: recent.uploaderMid,
      durationText: formatDuration(recent.durationSeconds),
      coverUrl: recent.coverUrl,
      description: recent.description,
      publishedAt: recent.publishedAt,
      pageNumber: recent.pageNumber,
      pageTitle: recent.partTitle,
      pageDurationSeconds: recent.durationSeconds,
    },
  },
});

const libraryTrackToTrack = (track: LibraryTrack, index: number): Track => ({
  id: `bilibili:${track.bvid}:${track.cid}`,
  title: composeBilibiliTrackTitle(
    track.bilibiliSnapshot.title,
    track.bilibiliSnapshot.pageTitle,
    track.bilibiliSnapshot.pageNumber,
  ),
  artist: track.bilibiliSnapshot.uploaderName,
  duration: formatDuration(track.bilibiliSnapshot.pageDurationSeconds),
  source: `${track.bvid} · P${track.bilibiliSnapshot.pageNumber}`,
  tone: toneForIndex(index),
  origin: "bilibili",
  bvid: track.bvid,
  cid: track.cid,
  recommendationTrackId: track.id,
  libraryTrack: track,
  librarySource: {
    bvid: track.bvid,
    cid: track.cid,
    snapshot: track.bilibiliSnapshot,
  },
});

const recommendationTrackIdForSource = (
  source: Pick<BilibiliTrackSource, "bvid" | "cid">,
) =>
  `bilibili:${source.bvid}:${source.cid}`;

const recommendationTrackId = (track: Track): string | null => {
  if (track.origin !== "bilibili" || !track.bvid || !track.cid) return null;
  if (track.recommendationTrackId) return track.recommendationTrackId;
  return recommendationTrackIdForSource({ bvid: track.bvid, cid: track.cid });
};

const classifyRadioPreparationError = (
  error: unknown,
): RadioPreparationErrorKind => {
  if (error instanceof BilibiliBridgeContractError) return "contract_error";
  if (!isBilibiliError(error)) return "contract_error";
  switch (error.kind) {
    case "network":
    case "http_status":
    case "remote":
    case "verification_required":
    case "capability_unavailable":
      return "request_failed";
    case "invalid_input":
    case "authentication_required":
    case "csrf":
    case "contract_changed":
    case "credential_storage":
      return "contract_error";
  }
};

const formatMetric = (value: number) => new Intl.NumberFormat("zh-CN", {
  notation: value >= 10_000 ? "compact" : "standard",
  maximumFractionDigits: 1,
}).format(value);

const formatDuration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
};

const formatListeningDuration = (millis: number) => {
  const totalMinutes = Math.floor(millis / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours} 小时 ${minutes} 分钟` : `${minutes} 分钟`;
};

const localDateKey = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const millisecondsUntilNextLocalDate = (date: Date): number => {
  const next = new Date(date);
  next.setHours(24, 0, 0, 0);
  return Math.max(1, next.getTime() - date.getTime());
};

const durationTextMillis = (duration: string): number | null => {
  const match = /^(\d+):([0-5]\d)$/.exec(duration);
  if (!match) return null;
  const seconds = Number(match[1]) * 60 + Number(match[2]);
  const millis = seconds * 1_000;
  return Number.isSafeInteger(millis) ? millis : null;
};

const playerQueueMode = (mode: "order" | "shuffle" | "repeat") =>
  mode === "shuffle" ? "shuffle" as const : mode === "repeat" ? "repeat-one" as const : "order" as const;

const secureQueueRandomSource = {
  nextUnit(): number {
    if (typeof globalThis.crypto?.getRandomValues !== "function") {
      throw new Error("当前设备没有可用的安全随机源。");
    }
    const value = new Uint32Array(1);
    globalThis.crypto.getRandomValues(value);
    return value[0] / 0x1_0000_0000;
  },
};

const presentAuthFailure = (failure: BilibiliAuthFailure): ActionableError => {
  if (failure.kind === "bilibili_command") {
    return presentBilibiliError(failure.error);
  }
  if (failure.kind === "bridge_contract") {
    return {
      title: "登录状态响应无法识别",
      detail: `${failure.command} 没有返回当前客户端支持的数据结构。`,
      action: "更新 Amadeus 后再试，不要重复扫码。",
    };
  }
  return {
    title: "没有读取到登录状态",
    detail: "本机登录状态检查发生了未知错误。",
    action: "关闭后重试；如果持续出现，请记录当前操作。",
  };
};

const authAccountLabels: Record<AuthState, string> = {
  restoring: "恢复登录中",
  signed_out: "扫码登录",
  authenticated: "已登录",
  needs_relogin: "重新登录",
  credential_unavailable: "凭据不可用",
};

const autoSyncStatusCopy: Record<
  MusicLibraryAutoSyncPhase,
  { readonly label: string; readonly detail: string }
> = {
  inactive: {
    label: "未启动",
    detail: "尚未监听协议文件变化；已配置目录时仍可使用显式刷新。",
  },
  starting: {
    label: "正在启动",
    detail: "正在为当前同步目录建立本机协议文件变化监听。",
  },
  active: {
    label: "已启用",
    detail: "协议文件发生变化时会自动重新读取并按 LWW 规则合并；这只表示本机监听有效，不代表外部同步软件的传输已经验证。",
  },
  unavailable: {
    label: "当前平台不可用",
    detail: "自动监听不可用，仍可点击显式刷新重新读取并合并协议文件。",
  },
  error: {
    label: "启动失败",
    detail: "自动监听发生错误，仍可点击显式刷新；当前状态不证明外部同步软件是否完成传输。",
  },
};

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  const paths: Record<IconName, ReactNode> = {
    album: <><rect x="4" y="4" width="16" height="16" rx="2" /><circle cx="12" cy="12" r="3" /><path d="M8 4v4M16 4v4" /></>,
    arrow: <><path d="M5 12h13" /><path d="m14 7 5 5-5 5" /></>,
    back: <><path d="m15 6-7 6 7 6V6Z" /><path d="M6 6v12" /></>,
    ban: <><circle cx="12" cy="12" r="8" /><path d="m6.5 17.5 11-11" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    collection: <><path d="M5 5.5h14M5 10.5h14M5 15.5h9" /><circle cx="18" cy="17" r="2" /></>,
    daily: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 9h16" /><path d="M9 14h6" /></>,
    discover: <><circle cx="12" cy="12" r="8" /><path d="m14.5 9.5-1.4 3.6-3.6 1.4 1.4-3.6 3.6-1.4Z" /></>,
    drag: <><circle cx="9" cy="7" r="1" fill="currentColor" stroke="none" /><circle cx="15" cy="7" r="1" fill="currentColor" stroke="none" /><circle cx="9" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="15" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="9" cy="17" r="1" fill="currentColor" stroke="none" /><circle cx="15" cy="17" r="1" fill="currentColor" stroke="none" /></>,
    down: <path d="m6 9 6 6 6-6" />,
    forward: <><path d="m9 6 7 6-7 6V6Z" /><path d="M18 6v12" /></>,
    heart: <path d="M20.8 8.4c0 5-8.8 10-8.8 10s-8.8-5-8.8-10A4.5 4.5 0 0 1 12 5.5a4.5 4.5 0 0 1 8.8 2.9Z" />,
    info: <><circle cx="12" cy="12" r="8" /><path d="M12 11v5M12 8h.01" /></>,
    more: <><circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" /></>,
    order: <><path d="M4 7h13" /><path d="m14 4 3 3-3 3" /><path d="M4 17h13" /><path d="m14 14 3 3-3 3" /></>,
    pause: <><path d="M9 6v12M15 6v12" /></>,
    play: <path d="m9 6 8 6-8 6V6Z" />,
    playlist: <><path d="M5 7h10M5 12h10M5 17h6" /><circle cx="17" cy="17" r="2.5" /><path d="M19.5 17v-7" /></>,
    radio: <><circle cx="12" cy="12" r="2" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.8 4.8a10.2 10.2 0 0 0 0 14.4M19.2 4.8a10.2 10.2 0 0 1 0 14.4" /></>,
    recent: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>,
    refresh: <><path d="M19 8a7 7 0 1 0 1 5" /><path d="M19 4v4h-4" /></>,
    remove: <><path d="M5 7h14M9 7V5h6v2M8 10v8M12 10v8M16 10v8" /><path d="M7 7l1 13h8l1-13" /></>,
    replace: <><path d="M4 8h12" /><path d="m13 5 3 3-3 3" /><path d="M20 16H8" /><path d="m11 13-3 3 3 3" /></>,
    repeat: <><path d="M17 4l3 3-3 3" /><path d="M3 7h17M7 20l-3-3 3-3" /><path d="M21 17H4" /><path d="M12 10v4" /></>,
    return: <><path d="M19 12H5" /><path d="m11 6-6 6 6 6" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
    shuffle: <><path d="M4 7h3c4 0 6 10 10 10h3" /><path d="m17 14 3 3-3 3M4 17h3c1.5 0 2.7-1.4 3.8-3M14 9c1-1.2 1.9-2 3.2-2H20" /><path d="m17 4 3 3-3 3" /></>,
    spark: <><path d="M12 3c.6 4.1 2.9 6.4 7 7-4.1.6-6.4 2.9-7 7-.6-4.1-2.9-6.4-7-7 4.1-.6 6.4-2.9 7-7Z" /><path d="M19 16c.2 1.7 1.1 2.6 2.8 2.8-1.7.2-2.6 1.1-2.8 2.8-.2-1.7-1.1-2.6-2.8-2.8 1.7-.2 2.6-1.1 2.8-2.8Z" /></>,
    statistics: <><path d="M5 19V11M12 19V5M19 19v-8" /><path d="M3 19h18" /></>,
    undo: <><path d="m9 7-5 5 5 5" /><path d="M5 12h8a6 6 0 0 1 6 6" /></>,
    up: <path d="m6 15 6-6 6 6" />,
    user: <><circle cx="12" cy="8" r="3.2" /><path d="M5.5 20c.5-4 2.7-6 6.5-6s6 2 6.5 6" /></>,
    volume: <><path d="M5 10v4h3l4 3V7l-4 3H5Z" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" /></>,
    volumeMuted: <><path d="M5 10v4h3l4 3V7l-4 3H5Z" /><path d="m16 10 4 4m0-4-4 4" /></>,
    warning: <><path d="M12 4 3.5 19h17L12 4Z" /><path d="M12 9v4M12 16h.01" /></>,
    error: <><circle cx="12" cy="12" r="8" /><path d="M12 7v6M12 16h.01" /></>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

const appNoticeIconByLevel: Readonly<Record<AppNoticeLevel, IconName>> = {
  success: "check",
  info: "info",
  warning: "warning",
  error: "error",
};

function AppNoticeIcon({ level }: { readonly level: AppNoticeLevel }) {
  return <span className="app-notice-icon" aria-hidden="true"><Icon name={appNoticeIconByLevel[level]} size={16} /></span>;
}

function SidebarNavContent({ icon, label, count }: { icon: IconName; label: string; count?: number }) {
  return <><span className="nav-item-main"><Icon name={icon} size={17} /><span>{label}</span></span>{count !== undefined ? <small>{count}</small> : null}</>;
}

function PlaylistArtwork({ tracks, likedPlaylist }: { tracks: readonly Track[]; likedPlaylist: boolean }) {
  const covers = tracks.flatMap((track) => {
    const cover = trustedBilibiliImageUrl(
      track.coverUrl ??
      track.librarySource?.snapshot.coverUrl ??
      track.libraryTrack?.bilibiliSnapshot.coverUrl ??
      "",
    );
    return cover ? [cover] : [];
  }).filter((cover, index, all) => all.indexOf(cover) === index);
  if (covers.length >= 4) {
    return <div className="playlist-artwork-grid" aria-hidden="true">{covers.slice(0, 4).map((cover) => <img key={cover} src={cover} alt="" />)}</div>;
  }
  if (covers[0]) {
    return <img className="playlist-artwork-image" src={covers[0]} alt="" />;
  }
  return <Icon name={likedPlaylist ? "heart" : "playlist"} size={34} />;
}

type PlaylistTrackEditControls = {
  readonly selectedEntryIds: ReadonlySet<string>;
  readonly grabbedEntryId: string | null;
  readonly disabled: boolean;
  readonly onToggleSelection: (entryId: string) => void;
  readonly onReorder: (entryId: string, beforeEntryId: string | null) => void;
  readonly onMoveByOffset: (entryId: string, offset: -1 | 1) => void;
  readonly onSetGrabbed: (entryId: string | null) => void;
};

function TrackTable({ tracks, onPlay, onOpenDetails, onOpenContainingVideo, canOpenContainingVideo, liked, onLike, onAddToPlaylist, onRemoveFromPlaylist, onFindReplacement, onSelectReplacement, onOpenSource, onReduceRecommendation, onUndoRecommendation, blockedRecommendationTrackIds, undoableRecommendationTrackIds, recommendationMutationDisabled, playlistEdit, onCheckAvailability, onOpenContextMenu }: { tracks: Track[]; onPlay: (track: Track) => void; onOpenDetails?: (track: Track) => void; onOpenContainingVideo?: (track: Track) => void; canOpenContainingVideo?: (track: Track) => boolean; liked: ReadonlySet<Track["id"]>; onLike: (track: Track) => void; onAddToPlaylist?: (track: Track) => void; onRemoveFromPlaylist?: (track: Track) => void; onFindReplacement?: (track: Track) => void; onSelectReplacement?: (track: Track) => void; onOpenSource?: (track: Track) => void; onReduceRecommendation?: (track: Track) => void; onUndoRecommendation?: (track: Track) => void; blockedRecommendationTrackIds?: ReadonlySet<string>; undoableRecommendationTrackIds?: ReadonlySet<string>; recommendationMutationDisabled?: boolean; playlistEdit?: PlaylistTrackEditControls; onCheckAvailability?: (track: Track) => void; onOpenContextMenu?: (event: ReactMouseEvent<HTMLDivElement>, track: Track) => void }) {
  const [draggingEntryId, setDraggingEntryId] = useState<string | null>(null);
  const [dropBeforeEntryId, setDropBeforeEntryId] = useState<string | null | undefined>(undefined);

  const dragTargetForEvent = (
    event: ReactDragEvent<HTMLDivElement>,
    index: number,
  ): string | null => {
    const targetEntryId = tracks[index]?.playlistEntryId;
    if (!targetEntryId) return null;
    const bounds = event.currentTarget.getBoundingClientRect();
    return event.clientY < bounds.top + bounds.height / 2
      ? targetEntryId
      : tracks[index + 1]?.playlistEntryId ?? null;
  };

  const finishDrop = (beforeEntryId: string | null) => {
    if (draggingEntryId) playlistEdit?.onReorder(draggingEntryId, beforeEntryId);
    setDraggingEntryId(null);
    setDropBeforeEntryId(undefined);
  };

  return (
    <div className={playlistEdit ? "track-table is-editing" : "track-table"} role="table" aria-label={playlistEdit ? "编辑歌单歌曲列表" : "歌曲列表"}>
      <div className="track-row track-heading" role="row">
        <span role="columnheader">#</span><span role="columnheader">标题</span><span role="columnheader">来源</span><span role="columnheader">时长</span><span role="columnheader">操作</span>
      </div>
      {tracks.map((track, index) => {
        const trackCoverUrl = trustedBilibiliImageUrl(
          track.coverUrl ??
          track.librarySource?.snapshot.coverUrl ??
          track.libraryTrack?.bilibiliSnapshot.coverUrl ??
          "",
        );
        const unavailable = track.libraryTrack?.availability === "unavailable";
        const unavailableReason = unavailable
          ? track.libraryTrack?.unavailableReason ?? "这个 B 站分 P 已确认不可用"
          : undefined;
        const trackRecommendationId = recommendationTrackId(track);
        const recommendationBlocked = Boolean(
          trackRecommendationId &&
          blockedRecommendationTrackIds?.has(trackRecommendationId),
        );
        const recommendationUndoable = Boolean(
          trackRecommendationId && undoableRecommendationTrackIds?.has(trackRecommendationId),
        );
        return (
        <div
          className={`track-row${recommendationBlocked ? " is-recommendation-blocked" : ""}${playlistEdit && track.playlistEntryId && draggingEntryId === track.playlistEntryId ? " is-dragging" : ""}${playlistEdit && track.playlistEntryId && dropBeforeEntryId === track.playlistEntryId ? " is-drop-before" : ""}`}
          role="row"
          key={track.id}
          aria-disabled={unavailable || recommendationBlocked || undefined}
          title={recommendationBlocked ? "已减少推荐；撤销后可重新播放" : unavailableReason}
          style={unavailable ? { opacity: 0.55 } : undefined}
          onDragOver={playlistEdit && track.playlistEntryId ? (event) => {
            event.preventDefault();
            if (playlistEdit.disabled) return;
            event.dataTransfer.dropEffect = "move";
            setDropBeforeEntryId(dragTargetForEvent(event, index));
          } : undefined}
          onDrop={playlistEdit ? (event) => {
            event.preventDefault();
            if (playlistEdit.disabled) return;
            finishDrop(dropBeforeEntryId === undefined ? null : dropBeforeEntryId);
          } : undefined}
          onContextMenu={onOpenContextMenu ? (event) => onOpenContextMenu(event, track) : undefined}
        >
          <span className="track-index-cell" role="cell">{playlistEdit && track.playlistEntryId ? <span className="playlist-edit-leading"><input type="checkbox" checked={playlistEdit.selectedEntryIds.has(track.playlistEntryId)} onChange={() => playlistEdit.onToggleSelection(track.playlistEntryId!)} disabled={playlistEdit.disabled} aria-label={`选择 ${track.title}`} /><button className={playlistEdit.grabbedEntryId === track.playlistEntryId ? "playlist-drag-handle is-grabbed" : "playlist-drag-handle"} type="button" draggable={!playlistEdit.disabled} disabled={playlistEdit.disabled} aria-pressed={playlistEdit.grabbedEntryId === track.playlistEntryId} aria-label={`拖动 ${track.title} 调整顺序`} title="拖动调整顺序" onDragStart={(event) => { setDraggingEntryId(track.playlistEntryId!); setDropBeforeEntryId(track.playlistEntryId!); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", track.playlistEntryId!); }} onDragEnd={() => { setDraggingEntryId(null); setDropBeforeEntryId(undefined); }} onKeyDown={(event: ReactKeyboardEvent<HTMLButtonElement>) => { if (playlistEdit.disabled) return; const entryId = track.playlistEntryId!; const grabbed = playlistEdit.grabbedEntryId === entryId; if (event.key === " ") { event.preventDefault(); playlistEdit.onSetGrabbed(grabbed ? null : entryId); } else if (grabbed && (event.key === "ArrowUp" || event.key === "ArrowDown")) { event.preventDefault(); playlistEdit.onMoveByOffset(entryId, event.key === "ArrowUp" ? -1 : 1); } else if (grabbed && (event.key === "Enter" || event.key === "Escape")) { event.preventDefault(); playlistEdit.onSetGrabbed(null); } }}><Icon name="drag" size={16} /></button></span> : <button className="track-index" onClick={() => onPlay(track)} disabled={recommendationBlocked} title={recommendationBlocked ? "已减少推荐" : unavailableReason} aria-label={recommendationBlocked ? `${track.title} 已减少推荐` : unavailable ? `尝试播放不可用歌曲 ${track.title}` : `播放 ${track.title}`}><span>{recommendationBlocked ? "−" : unavailable ? "!" : String(index + 1).padStart(2, "0")}</span>{unavailable || recommendationBlocked ? null : <Icon name="play" size={15} />}</button>}</span>
          <span className="track-main-cell" role="cell"><button className="track-main" onClick={() => (onOpenDetails ?? onPlay)(track)} disabled={recommendationBlocked && !onOpenDetails} title={recommendationBlocked ? "已减少推荐" : unavailableReason} aria-label={onOpenDetails ? `查看 ${track.title} 的歌曲详情` : recommendationBlocked ? `${track.title} 已减少推荐` : unavailable ? `尝试播放不可用歌曲 ${track.title}` : undefined}>
              <span className={`mini-cover tone-${track.tone}`} aria-hidden="true">{trackCoverUrl ? <img src={trackCoverUrl} alt="" /> : track.title.slice(0, 1)}</span>
              <span><strong>{track.title}</strong><small>{track.artist}</small></span>
            </button></span>
          <span className="track-source" role="cell">{track.source}</span>
          <span className="track-duration" role="cell">{track.duration}</span>
          <div className="track-actions" role="cell">
            {recommendationBlocked ? recommendationUndoable && onUndoRecommendation ? <button className="icon-button recommendation-undo" onClick={() => onUndoRecommendation(track)} disabled={recommendationMutationDisabled} title="撤销减少推荐" aria-label="撤销减少推荐"><Icon name="undo" size={16} /></button> : null : <>
            {onOpenDetails && playlistEdit ? <button className="icon-button" onClick={() => onPlay(track)} title={unavailable ? "尝试播放不可用歌曲" : "播放"} aria-label={unavailable ? `尝试播放不可用歌曲 ${track.title}` : `播放 ${track.title}`}><Icon name="play" size={16} /></button> : null}
            <button className={liked.has(track.id) ? "icon-button is-liked" : "icon-button"} onClick={() => onLike(track)} disabled={track.origin !== "bilibili"} title="本地：我喜欢的音乐" aria-label={liked.has(track.id) ? `从本地我喜欢的音乐移除 ${track.title}` : `将 ${track.title} 加入本地我喜欢的音乐`}><Icon name="heart" size={16} /></button>
            {onReduceRecommendation && trackRecommendationId ? <button className="icon-button" onClick={() => onReduceRecommendation(track)} disabled={recommendationBlocked || recommendationMutationDisabled} title="减少推荐" aria-label={`减少推荐 ${track.title}`}><Icon name="ban" size={16} /></button> : null}
            {onAddToPlaylist ? <button className="icon-button" onClick={() => onAddToPlaylist(track)} title="加入本地歌单" aria-label={`将 ${track.title} 加入歌单`}><Icon name="playlist" size={17} /></button> : null}
            {onRemoveFromPlaylist ? <button className="icon-button" onClick={() => onRemoveFromPlaylist(track)} title="移出当前歌单" aria-label={`将 ${track.title} 移出当前歌单`}><Icon name="remove" size={16} /></button> : null}
            {unavailable && onFindReplacement ? <button className="icon-button" onClick={() => onFindReplacement(track)} title="匹配新音源" aria-label={`为 ${track.title} 匹配新音源`}><Icon name="replace" size={16} /></button> : null}
            {track.libraryTrack && onCheckAvailability ? <button className="icon-button" onClick={() => onCheckAvailability(track)} title="重新检查播放源" aria-label={`重新检查 ${track.title} 的播放源`}><Icon name="refresh" size={16} /></button> : null}
            {onSelectReplacement ? <button className="icon-button" onClick={() => onSelectReplacement(track)} title="选作新音源" aria-label={`将 ${track.title} 选作新音源`}><Icon name="check" size={16} /></button> : null}
            {onOpenContainingVideo && canOpenContainingVideo?.(track) ? <button className="icon-button" onClick={() => onOpenContainingVideo(track)} title="查看所在多分 P 视频" aria-label={`查看 ${track.title} 所在视频`}><Icon name="album" size={16} /></button> : null}
            {track.origin === "bilibili" && onOpenSource ? <button className="icon-button" onClick={() => onOpenSource(track)} title="在浏览器打开 B 站视频" aria-label={`在浏览器打开 ${track.title} 的 B 站视频`}><Icon name="arrow" size={17} /></button> : <button className="icon-button" title="更多操作" aria-label={`${track.title} 更多操作`}><Icon name="more" size={17} /></button>}
            </>}
          </div>
        </div>
        );
      })}
      {playlistEdit ? <div className={dropBeforeEntryId === null ? "playlist-drop-end is-active" : "playlist-drop-end"} role="presentation" onDragOver={(event) => { event.preventDefault(); if (!playlistEdit.disabled) setDropBeforeEntryId(null); }} onDrop={(event) => { event.preventDefault(); if (!playlistEdit.disabled) finishDrop(null); }} /> : null}
    </div>
  );
}

function App() {
  const [activeSection, setActiveSection] = useState<SectionId>("discover");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchType, setSearchType] = useState<SearchViewType>("song");
  const [selectedSearchAlbum, setSelectedSearchAlbum] = useState<AlbumView | null>(null);
  const [trackDetail, setTrackDetail] = useState<TrackDetailState | null>(null);
  const [musicDiscovery, setMusicDiscovery] = useState<MusicDiscoveryState>({ phase: "loading" });
  const musicDiscoveryGenerationRef = useRef(0);
  const [selectedSavedAlbumBvid, setSelectedSavedAlbumBvid] = useState<string | null>(null);
  const [refreshingSavedAlbumBvid, setRefreshingSavedAlbumBvid] = useState<string | null>(null);
  const [pendingAlbumPlaylistBvid, setPendingAlbumPlaylistBvid] = useState<string | null>(null);
  const [statisticsRange, setStatisticsRange] = useState<"7d" | "30d" | "all">("7d");
  const navigationHistoryRef = useRef<SectionId[]>([]);
  const [canNavigateBack, setCanNavigateBack] = useState(false);
  const [currentTrack, setCurrentTrack] = useState(idleTrack);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playMode, setPlayMode] = useState<"order" | "shuffle" | "repeat">("order");
  const [playModeToast, setPlayModeToast] = useState<{ readonly id: number; readonly label: string } | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [showQueuePanel, setShowQueuePanel] = useState(false);
  const [showVolumeControl, setShowVolumeControl] = useState(false);
  const [realQueue, setRealQueue] = useState<readonly VideoSearchItem[]>([]);
  const [realQueueState, setRealQueueState] = useState<PlayerQueueState<string> | null>(null);
  const [videoPartQueue, setVideoPartQueue] = useState<SearchVideoPartPlaybackQueue | null>(null);
  const [libraryPlaybackQueue, setLibraryPlaybackQueue] = useState<LibraryPlaybackQueue | null>(null);
  const [localPlaylistQueue, setLocalPlaylistQueue] = useState<LocalPlaylistPlayerQueue | null>(null);
  const [playbackTime, setPlaybackTime] = useState({ currentSeconds: 0, durationSeconds: 0 });
  const playbackTimeRef = useRef(playbackTime);
  playbackTimeRef.current = playbackTime;
  const [videoPartAutoSkipWaiting, setVideoPartAutoSkipWaiting] = useState(false);
  const [playlistEdit, setPlaylistEdit] = useState<PlaylistEditState | null>(null);
  const [playlistContextMenu, setPlaylistContextMenu] = useState<PlaylistContextMenuState | null>(null);
  const [songContextMenu, setSongContextMenu] = useState<SongContextMenuState | null>(null);
  const [playlistBatchTarget, setPlaylistBatchTarget] = useState<PlaylistBatchTargetState | null>(null);
  const [pendingNewPlaylistTrack, setPendingNewPlaylistTrack] = useState<Track | null>(null);
  const [playbackPhase, setPlaybackPhase] = useState<"idle" | "resolving" | "ready" | "error">("idle");
  const [nativePlaybackBackend, setNativePlaybackBackend] = useState<string | null>(null);
  const [playbackSource, setPlaybackSource] = useState<PlaybackSource>("standard");
  const [playbackError, setPlaybackError] = useState<ActionableError | null>(null);
  const [radioContinuationPhase, setRadioContinuationPhase] =
    useState<RadioContinuationPhase>("idle");
  const [libraryNotice, setLibraryNotice] = useState<AppNotice | null>(null);
  const [recommendationNotice, setRecommendationNotice] = useState<AppNotice | null>(null);
  useAutoDismissAppNotice(libraryNotice, () => setLibraryNotice(null));
  useAutoDismissAppNotice(recommendationNotice, () => setRecommendationNotice(null));
  const [undoableRecommendationTrackIds, setUndoableRecommendationTrackIds] = useState<ReadonlySet<string>>(new Set());
  const [recommendationUndoToast, setRecommendationUndoToast] = useState<Track | null>(null);
  const [syncRecoveryStatus, setSyncRecoveryStatus] = useState<SyncDirectoryRecoveryStatus | null>(null);
  const [pendingSearchVideoAction, setPendingSearchVideoAction] = useState<PendingSearchVideoAction | null>(null);
  const [pendingVideoPartPlayback, setPendingVideoPartPlayback] = useState<number | "all" | null>(null);
  const [resolvingSearchVideoBvid, setResolvingSearchVideoBvid] = useState<string | null>(null);
  const [pendingTrackReplacement, setPendingTrackReplacement] = useState<PendingTrackReplacement | null>(null);
  const [resolvingReplacementBvid, setResolvingReplacementBvid] = useState<string | null>(null);
  const [playlistEditor, dispatchPlaylistEditor] = useReducer(
    reducePlaylistEditor,
    closedPlaylistEditor,
  );
  const [accountProfile, setAccountProfile] = useState<AccountProfileState>({ phase: "idle" });
  const [uploaderSpace, setUploaderSpace] = useState<UploaderSpaceState>({ phase: "idle" });
  const [uploaderAlbums, setUploaderAlbums] = useState<UploaderAlbumsState>({ phase: "idle" });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const loginPopoverRef = useRef<HTMLDivElement>(null);
  const queuePanelRef = useRef<HTMLDivElement>(null);
  const queueButtonRef = useRef<HTMLButtonElement>(null);
  const playlistContextMenuRef = useRef<HTMLDivElement>(null);
  const songContextMenuRef = useRef<HTMLDivElement>(null);
  const volumeButtonRef = useRef<HTMLButtonElement>(null);
  const volumePopoverRef = useRef<HTMLDivElement>(null);
  const playModeToastTimerRef = useRef<number | null>(null);
  const playModeToastSequenceRef = useRef(0);
  const recommendationUndoTimerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const nativePlaybackCoordinatorRef = useRef<ReturnType<typeof createNativePlaybackCoordinator> | null>(null);
  if (!nativePlaybackCoordinatorRef.current) {
    nativePlaybackCoordinatorRef.current = createNativePlaybackCoordinator();
  }
  const nativePlaybackAvailableRef = useRef(false);
  const nativePlaybackActiveRef = useRef(false);
  const nativePreparedUiTransitionRef = useRef<NativePreparedUiTransition | null>(null);
  const nativePlaybackEventHandlerRef = useRef<(event: NativePlaybackEvent) => void>(() => undefined);
  const nativePlaybackEndedHandlerRef = useRef<(endedTrackKey: string) => void>(() => undefined);
  const nativeCommittedQualityTrackKeyRef = useRef<string | null>(null);
  const nativePendingQualityToastRef = useRef<AudioQualityKind | null>(null);
  const nativePreparationGenerationRef = useRef(0);
  const nativeRecoveryAttemptTrackKeyRef = useRef<string | null>(null);
  const playerVolumePreferenceRef = useRef<ReturnType<typeof createPlayerVolumePreference> | null>(null);
  if (!playerVolumePreferenceRef.current) {
    playerVolumePreferenceRef.current = createPlayerVolumePreference();
  }
  const [playerVolume, setPlayerVolume] = useState<PlayerVolumePreferenceValue>(
    () => playerVolumePreferenceRef.current!.read(),
  );
  const audioQualityPreferenceRef = useRef<ReturnType<typeof createAudioQualityPreference> | null>(null);
  if (!audioQualityPreferenceRef.current) audioQualityPreferenceRef.current = createAudioQualityPreference();
  const [audioQualityPreference, setAudioQualityPreference] = useState<AudioQualityPreference>(() => audioQualityPreferenceRef.current!.read());
  const [actualAudioQuality, setActualAudioQuality] = useState<AudioQualityKind | null>(null);
  const audioQualityValueRef = useRef(audioQualityPreference);
  audioQualityValueRef.current = audioQualityPreference;
  const menuBarPlayerPreferenceRef = useRef<ReturnType<typeof createMenuBarPlayerPreference> | null>(null);
  if (!menuBarPlayerPreferenceRef.current) {
    menuBarPlayerPreferenceRef.current = createMenuBarPlayerPreference();
  }
  const [menuBarPlayerMode, setMenuBarPlayerMode] = useState<MenuBarPlayerMode>(
    () => menuBarPlayerPreferenceRef.current!.read().mode,
  );
  const listeningHistoryStoreRef = useRef<ReturnType<typeof createListeningHistoryStore> | null>(null);
  if (!listeningHistoryStoreRef.current) {
    listeningHistoryStoreRef.current = createListeningHistoryStore();
  }
  const [listeningHistory, setListeningHistory] = useState<ListeningHistoryV1>(
    () => listeningHistoryStoreRef.current!.read(),
  );
  const searchHistoryStoreRef = useRef<ReturnType<typeof createSearchHistoryStore> | null>(null);
  if (!searchHistoryStoreRef.current) searchHistoryStoreRef.current = createSearchHistoryStore();
  const [searchHistory, setSearchHistory] = useState<readonly string[]>(() => searchHistoryStoreRef.current!.read());
  const listeningPlaybackSessionRef = useRef<ListeningPlaybackSession | null>(null);
  const savedAlbumStartupRefreshRef = useRef(false);
  const audioRecoveryControllerRef = useRef<ReturnType<typeof createBilibiliAudioStreamRecoveryController> | null>(null);
  const radioPreparationControllerRef = useRef<
    RadioPlaybackPreparationController<Track, AudioPlaybackInfo> | null
  >(null);
  const videoPartAutoSkipControllerRef = useRef(new VideoPartAutoSkipController());
  if (!radioPreparationControllerRef.current) {
    radioPreparationControllerRef.current =
      new RadioPlaybackPreparationController<Track, AudioPlaybackInfo>();
  }
  const radioAdvanceInFlightRef = useRef(false);
  const audioRecoveryGenerationRef = useRef<AudioStreamGeneration | null>(null);
  const audioRecoveryInFlightGenerationRef = useRef<number | null>(null);
  const currentTrackRef = useRef(currentTrack);
  const playbackPhaseRef = useRef(playbackPhase);
  currentTrackRef.current = currentTrack;
  playbackPhaseRef.current = playbackPhase;
  const loadMusicDiscovery = async () => {
    const generation = musicDiscoveryGenerationRef.current + 1;
    musicDiscoveryGenerationRef.current = generation;
    setMusicDiscovery({ phase: "loading" });
    try {
      const ranking = await bilibiliBridge.getMusicRanking();
      if (musicDiscoveryGenerationRef.current !== generation) return;
      const uploaderMids = new Set<number>();
      const videos = ranking.items.filter(({ uploaderMid }) => {
        if (uploaderMids.has(uploaderMid) || uploaderMids.size >= 6) return false;
        uploaderMids.add(uploaderMid);
        return true;
      });
      setMusicDiscovery({ phase: "success", videos });
    } catch {
      if (musicDiscoveryGenerationRef.current === generation) {
        setMusicDiscovery({ phase: "error" });
      }
    }
  };
  useEffect(() => {
    void loadMusicDiscovery();
    return () => {
      musicDiscoveryGenerationRef.current += 1;
    };
  }, []);
  useEffect(() => {
    const suppressReloadContextMenu = (event: globalThis.MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, [contenteditable='true']")) return;
      event.preventDefault();
    };
    document.addEventListener("contextmenu", suppressReloadContextMenu);
    return () => document.removeEventListener("contextmenu", suppressReloadContextMenu);
  }, []);
  const navigateTo = (section: SectionId) => {
    if (activeSection === section) return;
    setPlaylistContextMenu(null);
    setSongContextMenu(null);
    setPlaylistBatchTarget(null);
    if (playlistEdit && section !== `playlist:${playlistEdit.playlistId}`) {
      setPlaylistEdit(null);
    }
    navigationHistoryRef.current.push(activeSection);
    setCanNavigateBack(true);
    setActiveSection(section);
  };
  const navigateBack = () => {
    const previous = navigationHistoryRef.current.pop();
    if (!previous) return;
    setActiveSection(previous);
    setCanNavigateBack(navigationHistoryRef.current.length > 0);
  };
  const openTrackDetails = (
    track: Track,
    recommendationContext: "daily" | null = null,
  ) => {
    const bvid = track.bvid;
    setTrackDetail({ track, recommendationContext, albums: { phase: bvid ? "loading" : "idle" } });
    navigateTo("track_detail");
    if (!bvid) return;
    void bilibiliBridge.getVideoContext({ bvid }).then((context) => {
      setTrackDetail((current) => current?.track.bvid === bvid
        ? { ...current, albums: { phase: "success", ...albumViewsFromVideoContext(context) } }
        : current);
    }).catch(() => {
      setTrackDetail((current) => current?.track.bvid === bvid
        ? { ...current, albums: { phase: "error" } }
        : current);
    });
  };
  const systemControlPortRef = useRef<PlayerControlUpdatePort | null>(null);
  const audioEndedHandlerRef = useRef<() => void>(() => undefined);
  const settlePlaybackDurationRef = useRef<() => void>(() => undefined);
  const beginListeningPlaybackRef = useRef<(track: Track, mediaSeconds: number) => void>(() => undefined);
  const updateListeningPlaybackRef = useRef<(mediaSeconds: number) => void>(() => undefined);
  const settleListeningPlaybackRef = useRef<(finishSession?: boolean) => void>(() => undefined);
  const playbackBehaviorSessionRef = useRef<RecommendationPlaybackSession | null>(null);
  const pendingRadioAdvanceAfterBlockRef = useRef<string | null>(null);
  const [recommendationDate, setRecommendationDate] = useState(() => new Date());
  const qrLogin = useQrLogin(showLogin);
  const bilibiliAuth = useBilibiliAuth();
  const bilibiliSearch = useBilibiliSearch();
  const bilibiliAuthenticated = bilibiliAuth.authStatus.authenticated;
  const authStatusError = bilibiliAuth.failure
    ? presentAuthFailure(bilibiliAuth.failure)
    : null;
  const videoSearchClassification = useVideoSearchClassification(
    bilibiliSearch.state.phase === "success" && bilibiliSearch.state.type === "video"
      ? {
          query: bilibiliSearch.state.query,
          page: bilibiliSearch.state.page.page,
          videos: bilibiliSearch.state.page.items,
        }
      : { query: "", page: 0, videos: [] },
  );
  const musicLibrary = useMusicLibrary();
  const recommendationBehavior = useRecommendationBehavior();
  const recommendationServiceRef = useRef<
    ReturnType<typeof createAmadeusRecommendationService> | null
  >(null);
  if (!recommendationServiceRef.current) {
    recommendationServiceRef.current = createAmadeusRecommendationService({
      randomSource: secureQueueRandomSource,
    });
  }
  const currentLocalDateKey = localDateKey(recommendationDate);
  const recommendationObservedAt = useMemo(
    () => new Date().toISOString(),
    [currentLocalDateKey, musicLibrary.state.aggregate],
  );
  const recommendations = useRecommendations({
    aggregate: musicLibrary.state.aggregate,
    localDateKey: currentLocalDateKey,
    observedAt: recommendationObservedAt,
    service: recommendationServiceRef.current,
    enabled:
      musicLibrary.state.phase === "ready" ||
      musicLibrary.state.phase === "saving",
  });
  const dailyRecommendationTracks =
    recommendations.state.phase === "success" ||
    recommendations.state.phase === "partial"
      ? recommendations.state.result.daily.tracks.map(libraryTrackToTrack)
      : [];
  const discoveryTracks = musicLibrary.state.aggregate.tracks
    .slice(0, 6)
    .map(libraryTrackToTrack);
  const blockedRecommendationTrackIds = new Set(
    musicLibrary.state.aggregate.recommendationBlocklist.blockedTrackIds,
  );
  const savedAlbums = musicLibrary.state.aggregate.savedAlbums ?? [];
  const dailyBlockedTrackCount = dailyRecommendationTracks.filter((track) => {
    const trackId = recommendationTrackId(track);
    return Boolean(trackId && blockedRecommendationTrackIds.has(trackId));
  }).length;
  const dailyPlayableTracks = dailyRecommendationTracks.filter((track) => {
    const trackId = recommendationTrackId(track);
    return !trackId || !blockedRecommendationTrackIds.has(trackId);
  });
  const liked = new Set<Track["id"]>(
    musicLibrary.state.aggregate.library.entries.flatMap((entry) => {
      const likedPlaylist = musicLibrary.state.aggregate.library.playlists.find(
        ({ kind }) => kind === "liked",
      );
      if (entry.playlistId !== likedPlaylist?.id) return [];
      const track = musicLibrary.state.aggregate.tracks.find(
        ({ id }) => id === entry.trackId,
      );
      return track ? [`bilibili:${track.bvid}:${track.cid}`] : [];
    }),
  );

  useEffect(() => {
    if (qrLogin.state.phase === "authenticated") {
      void bilibiliAuth.refreshAfterQrLogin().catch(() => undefined);
    }
  }, [bilibiliAuth.refreshAfterQrLogin, qrLogin.state.phase]);

  useEffect(() => {
    if (!playlistContextMenu) return;
    const frame = window.requestAnimationFrame(() => {
      playlistContextMenuRef.current?.querySelector<HTMLElement>(
        "button:not(:disabled), input:not(:disabled)",
      )?.focus();
    });
    const closeOnPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && playlistContextMenuRef.current?.contains(target)) return;
      setPlaylistContextMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPlaylistContextMenu(null);
    };
    document.addEventListener("pointerdown", closeOnPointerDown);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", closeOnPointerDown);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [playlistContextMenu]);

  useEffect(() => {
    if (!songContextMenu) return;
    const frame = window.requestAnimationFrame(() => {
      songContextMenuRef.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    });
    const closeOnPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && songContextMenuRef.current?.contains(target)) return;
      setSongContextMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSongContextMenu(null);
    };
    document.addEventListener("pointerdown", closeOnPointerDown);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", closeOnPointerDown);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [songContextMenu]);

  useEffect(() => () => {
    videoPartAutoSkipControllerRef.current.cancel();
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void nativePlaybackBridge.capabilities()
      .then((capabilities) => {
        if (!disposed) {
          nativePlaybackAvailableRef.current = capabilities.available;
          setNativePlaybackBackend(capabilities.available ? capabilities.backend : null);
          if (capabilities.available) {
            void nativePlaybackBridge.setVolume(playerVolumePreferenceRef.current!.read().volume)
              .catch(() => undefined);
          }
        }
      })
      .catch(() => {
        if (!disposed) nativePlaybackAvailableRef.current = false;
      });
    void listen<NativePlaybackEvent>("amadeus://native-playback/event", ({ payload }) => {
      if (!disposed) nativePlaybackEventHandlerRef.current(payload);
    }).then((stopListening) => {
      if (disposed) stopListening();
      else unlisten = stopListening;
    }).catch(() => undefined);
    return () => {
      disposed = true;
      unlisten?.();
      if (nativePlaybackActiveRef.current) {
        void nativePlaybackBridge.stop().catch(() => undefined);
      }
    };
  }, []);

  useEffect(() => {
    if (!recommendationBehavior.failure) return;
    setRecommendationNotice(appNotice("warning", {
      title: "推荐行为没有保存",
      detail: "本机推荐日志没有接受这次记录；歌曲播放和歌单操作不受影响。",
      action: "可继续使用；重新打开 Amadeus 后会再次读取本机日志。",
    }));
  }, [recommendationBehavior.failure]);

  useEffect(() => {
    const now = new Date();
    const timer = window.setTimeout(() => {
      setRecommendationDate(new Date());
    }, millisecondsUntilNextLocalDate(now));
    return () => window.clearTimeout(timer);
  }, [currentLocalDateKey]);

  const invalidateAudioRecoveryGeneration = () => {
    const controller = audioRecoveryControllerRef.current;
    if (controller) controller.beginGeneration({ bvid: "", cid: "" });
    audioRecoveryGenerationRef.current = null;
    audioRecoveryInFlightGenerationRef.current = null;
  };

  const beginAudioRecoveryGeneration = (
    source: Pick<LibraryTrack, "bvid" | "cid">,
  ) => {
    const controller = audioRecoveryControllerRef.current;
    if (!controller) return;
    const generation = controller.beginGeneration(source);
    audioRecoveryGenerationRef.current = generation;
    audioRecoveryInFlightGenerationRef.current = null;
  };

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      const userAgentDataPlatform = (navigator as Navigator & {
        userAgentData?: { readonly platform?: string };
      }).userAgentData?.platform;
      if (isGlobalSearchShortcut(event, {
        navigatorPlatform: navigator.platform,
        userAgentDataPlatform,
      })) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  useEffect(() => {
    if (!showQueuePanel) return;
    const queuePanel = queuePanelRef.current;
    queuePanel?.focus({ preventScroll: true });
    if (queuePanel) scrollCurrentPlaybackQueueItemIntoView(queuePanel);
    const closeQueuePanel = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowQueuePanel(false);
    };
    const closeQueuePanelFromOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        queuePanelRef.current?.contains(target) ||
        queueButtonRef.current?.contains(target)
      ) {
        return;
      }
      setShowQueuePanel(false);
    };
    window.addEventListener("keydown", closeQueuePanel);
    window.addEventListener("pointerdown", closeQueuePanelFromOutside, true);
    return () => {
      window.removeEventListener("keydown", closeQueuePanel);
      window.removeEventListener("pointerdown", closeQueuePanelFromOutside, true);
    };
  }, [showQueuePanel]);

  useEffect(() => {
    if (playbackSource !== "video_parts") setVideoPartQueue(null);
  }, [playbackSource]);

  useEffect(() => {
    if (
      pendingSearchVideoAction?.kind !== "play" ||
      pendingSearchVideoAction.pages.length <= 1
    ) {
      return;
    }
    const closeVideoPartPage = (event: KeyboardEvent) => {
      if (event.key === "Escape" && pendingVideoPartPlayback === null) {
        setPendingSearchVideoAction(null);
      }
    };
    window.addEventListener("keydown", closeVideoPartPage);
    return () => window.removeEventListener("keydown", closeVideoPartPage);
  }, [pendingSearchVideoAction, pendingVideoPartPlayback]);

  useEffect(() => {
    if (!showLogin) return;
    const closeLogin = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowLogin(false);
    };
    const closeLoginFromOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        loginPopoverRef.current?.contains(target) ||
        accountButtonRef.current?.contains(target)
      ) {
        return;
      }
      setShowLogin(false);
    };
    window.addEventListener("keydown", closeLogin);
    window.addEventListener("pointerdown", closeLoginFromOutside, true);
    return () => {
      window.removeEventListener("keydown", closeLogin);
      window.removeEventListener("pointerdown", closeLoginFromOutside, true);
    };
  }, [showLogin]);

  useEffect(() => {
    let active = true;
    if (!bilibiliAuthenticated) {
      setAccountProfile({ phase: "idle" });
      setUploaderSpace({ phase: "idle" });
      return () => {
        active = false;
      };
    }
    setAccountProfile({ phase: "loading" });
    void bilibiliBridge.getAccountProfile().then(
      (profile) => {
        if (active) setAccountProfile({ phase: "success", profile });
      },
      (error) => {
        if (!active) return;
        setAccountProfile({
          phase: "error",
          error: isBilibiliError(error)
            ? presentBilibiliError(error)
            : {
                title: "没有读取到账号资料",
                detail: "登录凭据有效，但账号名称和 UID 暂时无法读取。",
                action: "可重新检查登录状态，播放和本地歌单不受影响。",
              },
        });
      },
    );
    return () => {
      active = false;
    };
  }, [bilibiliAuthenticated]);

  useEffect(() => {
    if (!showVolumeControl) return;
    const closeVolumeControl = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowVolumeControl(false);
    };
    const closeVolumeControlFromOutside = (event: PointerEvent) => {
      const target = event.target;
      if (
        !(target instanceof Node) ||
        volumeButtonRef.current?.contains(target) ||
        volumePopoverRef.current?.contains(target)
      ) return;
      setShowVolumeControl(false);
    };
    window.addEventListener("keydown", closeVolumeControl);
    window.addEventListener("pointerdown", closeVolumeControlFromOutside, true);
    return () => {
      window.removeEventListener("keydown", closeVolumeControl);
      window.removeEventListener("pointerdown", closeVolumeControlFromOutside, true);
    };
  }, [showVolumeControl]);

  useEffect(() => () => {
    if (playModeToastTimerRef.current !== null) {
      window.clearTimeout(playModeToastTimerRef.current);
    }
    if (recommendationUndoTimerRef.current !== null) {
      window.clearTimeout(recommendationUndoTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (activeSection !== "daily") {
      setUndoableRecommendationTrackIds(new Set());
    }
  }, [activeSection]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = playerVolume.volume;
    if (nativePlaybackAvailableRef.current) {
      void nativePlaybackBridge.setVolume(playerVolume.volume).catch(() => undefined);
    }
    playerVolumePreferenceRef.current?.write(playerVolume);
  }, [playerVolume]);

  useEffect(() => {
    menuBarPlayerPreferenceRef.current?.write({ mode: menuBarPlayerMode });
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const applyConfiguration = () => {
      void configureSystemMenuBarPlayer({
        mode: menuBarPlayerMode,
        reduceMotion: reducedMotion.matches,
      }).catch((error: unknown) => {
        if (
          error instanceof SystemMediaControlsCommandError &&
          error.systemMediaError.kind === "capability_unavailable"
        ) {
          return;
        }
        setPlaybackError({
          title: "菜单栏播放器设置失败",
          detail: "本次运行仍会保留当前可用的菜单栏控制方式。",
          action: "重新打开 Amadeus 后再试。",
        });
      });
    };
    applyConfiguration();
    reducedMotion.addEventListener("change", applyConfiguration);
    return () => reducedMotion.removeEventListener("change", applyConfiguration);
  }, [menuBarPlayerMode]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const recoveryController = createBilibiliAudioStreamRecoveryController(
      audio,
      (playback) => selectPreferredAudioStream(playback, audioQualityValueRef.current).stream,
    );
    audioRecoveryControllerRef.current = recoveryController;
    const onPlay = () => {
      beginListeningPlaybackRef.current(currentTrackRef.current, audio.currentTime);
      setIsPlaying(true);
    };
    const onPause = () => {
      settlePlaybackDurationRef.current();
      settleListeningPlaybackRef.current(false);
      setIsPlaying(false);
    };
    const onError = () => {
      const generation = audioRecoveryGenerationRef.current;
      const track = currentTrackRef.current;
      if (!generation) {
        if (
          track.origin === "bilibili" &&
          playbackPhaseRef.current !== "resolving"
        ) {
          setIsPlaying(false);
          playbackPhaseRef.current = "error";
          setPlaybackPhase("error");
          setPlaybackError(presentAudioElementError());
        }
        return;
      }
      if (
        track.origin !== "bilibili" ||
        track.bvid !== generation.bvid ||
        track.cid !== generation.cid
      ) {
        return;
      }
      if (audioRecoveryInFlightGenerationRef.current === generation.generation) {
        return;
      }
      audioRecoveryInFlightGenerationRef.current = generation.generation;
      setPlaybackError(null);
      playbackPhaseRef.current = "resolving";
      setPlaybackPhase("resolving");
      const currentTimeMillis = Math.max(0, audio.currentTime * 1_000);
      void recoveryController.recoverAfterMediaError({
        generation,
        currentTimeMillis,
      }).then((result) => {
        const currentGeneration = audioRecoveryGenerationRef.current;
        if (
          result.kind === "discarded_stale_generation" ||
          currentGeneration?.generation !== result.generation
        ) {
          return;
        }
        if (result.kind === "recovered") {
          setPlaybackError(null);
          playbackPhaseRef.current = "ready";
          setPlaybackPhase("ready");
          return;
        }
        setIsPlaying(false);
        playbackPhaseRef.current = "error";
        setPlaybackPhase("error");
        setPlaybackError({
          title: "B 站音频链接已失效",
          detail: result.kind === "exhausted"
            ? "这首歌的临时音频地址已自动刷新过一次，仍然无法继续播放。"
            : "自动刷新临时音频地址或恢复播放位置失败。",
          action: "请手动重新播放当前歌曲；不会自动跳转或记录额外播放行为。",
        });
      }).catch(() => {
        const currentGeneration = audioRecoveryGenerationRef.current;
        if (currentGeneration?.generation !== generation.generation) return;
        setIsPlaying(false);
        playbackPhaseRef.current = "error";
        setPlaybackPhase("error");
        setPlaybackError(presentAudioElementError());
      }).finally(() => {
        if (audioRecoveryInFlightGenerationRef.current === generation.generation) {
          audioRecoveryInFlightGenerationRef.current = null;
        }
      });
    };
    const onEnded = () => {
      settleListeningPlaybackRef.current(true);
      audioEndedHandlerRef.current();
    };
    const updatePlaybackTime = () => {
      updateListeningPlaybackRef.current(audio.currentTime);
      setPlaybackTime({
        currentSeconds: Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0,
        durationSeconds: Number.isFinite(audio.duration) ? Math.max(0, audio.duration) : 0,
      });
    };
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("error", onError);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("timeupdate", updatePlaybackTime);
    audio.addEventListener("durationchange", updatePlaybackTime);
    audio.addEventListener("loadedmetadata", updatePlaybackTime);
    audio.addEventListener("emptied", updatePlaybackTime);
    return () => {
      settleListeningPlaybackRef.current(true);
      radioPreparationControllerRef.current?.cancel();
      recoveryController.beginGeneration({ bvid: "", cid: "" });
      audioRecoveryGenerationRef.current = null;
      audioRecoveryInFlightGenerationRef.current = null;
      if (audioRecoveryControllerRef.current === recoveryController) {
        audioRecoveryControllerRef.current = null;
      }
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("error", onError);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("timeupdate", updatePlaybackTime);
      audio.removeEventListener("durationchange", updatePlaybackTime);
      audio.removeEventListener("loadedmetadata", updatePlaybackTime);
      audio.removeEventListener("emptied", updatePlaybackTime);
    };
  }, []);

  useEffect(() => {
    const audioDuration = audioRef.current?.duration;
    const durationMillis =
      typeof audioDuration === "number" &&
      Number.isFinite(audioDuration) &&
      audioDuration >= 0
        ? Math.round(audioDuration * 1_000)
        : durationTextMillis(currentTrack.duration);
    void updateSystemPlayerState({
      metadata: {
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: null,
        durationMillis,
      },
      playbackState: currentTrack.origin === "bilibili" && isPlaying
        ? "playing"
        : currentTrack.origin === "bilibili" && playbackPhase === "ready"
          ? "paused"
          : "stopped",
    }).catch((error: unknown) => {
      if (
        error instanceof SystemMediaControlsCommandError &&
        error.systemMediaError.kind === "capability_unavailable"
      ) {
        return;
      }
      setPlaybackError({
        title: "系统媒体状态更新失败",
        detail: "音频仍可继续播放，但系统菜单栏没有接受当前曲目信息。",
        action: "重新打开应用后再试；实验性 Windows 构建可能暂不支持。",
      });
    });
  }, [currentTrack, isPlaying, playbackPhase]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const showSystemControlError = () => {
      if (disposed) return;
      setPlaybackError({
        title: "系统播放控制不可用",
        detail: "客户端没有安全接收或执行这次菜单栏播放命令。",
        action: "更新 Amadeus 或重新打开应用后再试。",
      });
    };

    void subscribeToSystemPlayerControls(
      (control) => {
        const player = systemControlPortRef.current;
        if (!player) return;
        try {
          void Promise.resolve(applySystemPlayerControl(control, player)).catch(
            showSystemControlError,
          );
        } catch {
          showSystemControlError();
        }
      },
      showSystemControlError,
    )
      .then((stopListening) => {
        if (disposed) stopListening();
        else unlisten = stopListening;
      })
      .catch(showSystemControlError);

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const recordRecommendationBehavior = (
    operation: () => Promise<unknown>,
  ) => {
    void Promise.resolve()
      .then(operation)
      .catch(() => undefined);
  };

  const beginPlaybackBehaviorSession = (trackId: string) => {
    playbackBehaviorSessionRef.current = {
      trackId,
      lastSettledMillis: null,
      endedHandled: false,
    };
  };

  settlePlaybackDurationRef.current = () => {
    const audio = audioRef.current;
    const session = playbackBehaviorSessionRef.current;
    if (!session || session.endedHandled) return;
    const currentSeconds = nativePlaybackActiveRef.current
      ? playbackTimeRef.current.currentSeconds
      : audio?.currentTime;
    if (typeof currentSeconds !== "number") return;
    const playedDurationMillis = Math.round(currentSeconds * 1_000);
    if (
      !Number.isSafeInteger(playedDurationMillis) ||
      playedDurationMillis < 0 ||
      session.lastSettledMillis === playedDurationMillis
    ) {
      return;
    }
    session.lastSettledMillis = playedDurationMillis;
    recordRecommendationBehavior(() =>
      recommendationBehavior.recordPlayedDuration(
        session.trackId,
        playedDurationMillis,
      ),
    );
  };

  const settleCurrentPlayback = () => settlePlaybackDurationRef.current();

  const listeningSnapshotForTrack = (track: Track): ListeningTrackSnapshot | null => {
    if (!track.bvid || !track.cid || !track.librarySource) return null;
    const snapshot = track.librarySource.snapshot;
    return {
      bvid: track.bvid,
      cid: track.cid,
      aid: snapshot.aid,
      videoTitle: snapshot.title,
      partTitle: snapshot.pageTitle,
      pageNumber: snapshot.pageNumber,
      uploaderMid: snapshot.uploaderMid,
      uploaderName: snapshot.uploaderName,
      durationSeconds: snapshot.pageDurationSeconds,
      description: snapshot.description,
      publishedAt: snapshot.publishedAt,
      coverUrl: snapshot.coverUrl,
    };
  };

  settleListeningPlaybackRef.current = (finishSession = false) => {
    const session = listeningPlaybackSessionRef.current;
    if (!session) return;
    const qualifiedPlayIncrement = !session.qualifiedRecorded && session.totalListenedMillis >= 10_000 ? 1 : 0;
    if (session.unflushedMillis > 0 || qualifiedPlayIncrement) {
      const next = listeningHistoryStoreRef.current!.recordProgress({
        snapshot: session.snapshot,
        localDate: localDateKey(new Date()),
        playedDurationMillis: Math.round(session.unflushedMillis),
        qualifiedPlayIncrement,
      });
      session.unflushedMillis = 0;
      if (qualifiedPlayIncrement) session.qualifiedRecorded = true;
      setListeningHistory(next);
    }
    if (finishSession) listeningPlaybackSessionRef.current = null;
  };

  beginListeningPlaybackRef.current = (track, mediaSeconds) => {
    const snapshot = listeningSnapshotForTrack(track);
    if (!snapshot) return;
    const sourceKey = `${snapshot.bvid}\0${snapshot.cid}`;
    const current = listeningPlaybackSessionRef.current;
    if (current?.sourceKey === sourceKey) {
      current.lastMediaSeconds = mediaSeconds;
      return;
    }
    settleListeningPlaybackRef.current(true);
    const next = listeningHistoryStoreRef.current!.recordPlaybackStart(
      snapshot,
      new Date().toISOString(),
    );
    setListeningHistory(next);
    listeningPlaybackSessionRef.current = {
      sourceKey,
      snapshot,
      lastMediaSeconds: mediaSeconds,
      unflushedMillis: 0,
      totalListenedMillis: 0,
      qualifiedRecorded: false,
    };
  };

  updateListeningPlaybackRef.current = (mediaSeconds) => {
    const session = listeningPlaybackSessionRef.current;
    if (!session) return;
    const deltaSeconds = mediaSeconds - session.lastMediaSeconds;
    session.lastMediaSeconds = mediaSeconds;
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0 || deltaSeconds > 5) return;
    const deltaMillis = deltaSeconds * 1_000;
    session.unflushedMillis += deltaMillis;
    session.totalListenedMillis += deltaMillis;
    if (session.unflushedMillis >= 10_000 || (!session.qualifiedRecorded && session.totalListenedMillis >= 10_000)) {
      settleListeningPlaybackRef.current(false);
    }
  };

  const sourceFromVideoPage = (
    video: VideoSearchItem,
    page: PlayableVideoPage,
  ): BilibiliTrackSource => ({
    bvid: video.bvid,
    cid: String(page.cid),
    snapshot: {
      aid: video.aid,
      title: video.title,
      uploaderName: video.uploaderName,
      uploaderMid: video.uploaderMid,
      durationText: video.durationText,
      coverUrl: video.coverUrl,
      description: video.description,
      publishedAt: video.publishedAt,
      pageNumber: page.page,
      pageTitle: page.part,
      pageDurationSeconds: page.durationSeconds,
    },
  });

  const findVideoForTrack = (track: Track): VideoSearchItem | undefined => {
    if (!track.bvid) return undefined;
    const searchState = bilibiliSearch.state;
    if (searchState.phase === "success" && searchState.type === "video") {
      const result = searchState.page.items.find(
        ({ bvid }) => bvid === track.bvid,
      );
      if (result) return result;
    }
    return realQueue.find(({ bvid }) => bvid === track.bvid);
  };

  const queueEntryFromTrack = (track: Track): SearchVideoPartQueueEntry | null => {
    if (!track.bvid || !track.cid) return null;
    const snapshot = track.librarySource?.snapshot ?? track.libraryTrack?.bilibiliSnapshot;
    if (!snapshot) return null;
    const cid = Number(track.cid);
    if (!Number.isSafeInteger(cid) || cid <= 0) return null;
    return searchVideoPartQueueEntry({
      bvid: track.bvid,
      aid: snapshot.aid,
      title: snapshot.title,
      uploaderName: snapshot.uploaderName,
      uploaderMid: snapshot.uploaderMid,
      durationText: snapshot.durationText,
      coverUrl: snapshot.coverUrl,
      description: snapshot.description,
      publishedAt: snapshot.publishedAt,
    }, {
      cid,
      page: snapshot.pageNumber,
      part: snapshot.pageTitle,
      durationSeconds: snapshot.pageDurationSeconds,
    });
  };

  const openSongContextMenu = (
    event: ReactMouseEvent<HTMLDivElement>,
    track: Track,
  ) => {
    if (track.origin !== "bilibili" || !track.librarySource) return;
    event.preventDefault();
    event.stopPropagation();
    setPlaylistContextMenu(null);
    setSongContextMenu({
      track,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 228)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - 300)),
      mode: "actions",
    });
  };

  const replaceTemporaryQueue = (
    entries: readonly SearchVideoPartQueueEntry[],
    selectedEntryId: string,
    label: string,
  ): SearchVideoPartPlaybackQueue => {
    const queue = activateConcretePlaybackQueue(entries, selectedEntryId, label);
    setVideoPartQueue(queue);
    setRealQueue([]);
    setRealQueueState(null);
    setLibraryPlaybackQueue(null);
    setLocalPlaylistQueue(null);
    setPlaybackSource("video_parts");
    return queue;
  };

  const currentTemporaryQueue = (): SearchVideoPartPlaybackQueue | null => {
    const currentEntry = queueEntryFromTrack(currentTrack);
    const entries = currentConcretePlaybackEntries();
    const selected = currentEntry ?? entries[0];
    if (!selected) return null;
    const merged = entries.some(({ id }) => id === selected.id)
      ? entries
      : [selected, ...entries];
    return activateConcretePlaybackQueue(merged, selected.id, "播放列表");
  };

  const appendTracksToTemporaryQueue = (
    tracks: readonly Track[],
    label = "播放列表",
  ) => {
    const additions = tracks.flatMap((track) => {
      const entry = queueEntryFromTrack(track);
      return entry ? [entry] : [];
    });
    if (!additions.length) return;
    const current = currentTemporaryQueue();
    if (current) {
      const queue = appendVideoPartsKeepingCurrent(current, additions);
      replaceTemporaryQueue(queue.entries, queue.state.trackIds[queue.state.currentIndex]!, label);
      return;
    }
    replaceTemporaryQueue(additions, additions[0].id, label);
  };

  const playTracksAsTemporaryQueue = async (
    tracks: readonly Track[],
    label: string,
  ) => {
    const entries = tracks.flatMap((track) => {
      const entry = queueEntryFromTrack(track);
      return entry ? [entry] : [];
    }).filter((entry, index, all) => all.findIndex(({ id }) => id === entry.id) === index);
    const first = entries[0];
    if (!first) return;
    const queue = activateConcretePlaybackQueue(entries, first.id, label);
    await playBilibiliVideoPage(first.video, first.page, [], { videoPartQueue: queue });
  };

  const playSongFromContextMenu = async (track: Track) => {
    setSongContextMenu(null);
    await playTracksAsTemporaryQueue([track], "歌曲");
  };

  const playSongNext = async (track: Track) => {
    setSongContextMenu(null);
    const addition = queueEntryFromTrack(track);
    if (!addition) return;
    if (currentTrack.origin !== "bilibili") {
      await playTracksAsTemporaryQueue([track], "播放列表");
      return;
    }
    const current = currentTemporaryQueue();
    if (!current) {
      await playTracksAsTemporaryQueue([track], "播放列表");
      return;
    }
    const queue = insertVideoPartsNext(current, [addition]);
    replaceTemporaryQueue(queue.entries, queue.state.trackIds[queue.state.currentIndex]!, "播放列表");
  };

  const addSongToPlaylistFromMenu = async (track: Track, playlistId: string) => {
    if (!track.librarySource) return;
    try {
      const added = await musicLibrary.addSourceToPlaylist(track.librarySource, playlistId);
      const playlist = musicLibrary.state.aggregate.library.playlists.find(({ id }) => id === playlistId);
      setSongContextMenu(null);
      setLibraryNotice(appNotice("success", {
        title: added ? "已加入歌单" : "歌曲已在歌单中",
        detail: playlist?.name ?? "目标歌单",
        action: added ? "歌曲已追加到歌单末尾。" : "没有创建重复条目。",
      }));
    } catch (error) {
      showPlaylistMutationError("没有加入歌单", error);
    }
  };

  const openContainingAlbumFromMenu = async (track: Track) => {
    if (!track.bvid) return;
    setSongContextMenu(null);
    try {
      const context = await bilibiliBridge.getVideoContext({ bvid: track.bvid });
      const albums = albumViewsFromVideoContext(context);
      const album = albums.seasonAlbum ?? albums.videoAlbum;
      if (!album) return;
      setSelectedSavedAlbumBvid(null);
      setSelectedSearchAlbum(album);
      navigateTo("album");
    } catch {
      setLibraryNotice(appNotice("warning", {
        title: "没有读取到所在专辑",
        detail: "B 站没有返回当前客户端支持的专辑或分 P 结构。",
        action: "仍可从源页面查看视频。",
      }));
    }
  };

  const toggleLikeSource = async (source: BilibiliTrackSource) => {
    const wasLiked = musicLibrary.isSourceLiked(source);
    await musicLibrary.toggleLikedSource(source);
    const trackId = musicLibrary.trackIdForSource(source) ??
      recommendationTrackIdForSource(source);
    recordRecommendationBehavior(() =>
      wasLiked
        ? recommendationBehavior.recordPlaylistRemove(trackId)
        : recommendationBehavior.recordLike(trackId),
    );
  };

  const toggleLike = async (track: Track) => {
    try {
      if (!track.librarySource) {
        const video = findVideoForTrack(track);
        if (!video) throw new Error("当前曲目没有可持久化的 B 站分 P 信息。");
        await prepareSearchVideoAction(
          "toggle_like",
          video,
          realQueue.length ? realQueue : [video],
          false,
        );
        return;
      }
      await toggleLikeSource(track.librarySource);
      setLibraryNotice(null);
    } catch (error) {
      setLibraryNotice(appNotice("error", {
        title: "没有更新我喜欢的音乐",
        detail: error instanceof Error ? error.message : "本地音乐库发生未知错误。",
        action: musicLibrary.state.phase === "unconfigured" ? "请先选择同步目录。" : "检查同步目录后重试。",
      }));
    }
  };

  const openBilibiliSource = async (track: Track) => {
    if (track.origin !== "bilibili" || !track.bvid) return;
    try {
      const pageNumber = track.libraryTrack?.bilibiliSnapshot.pageNumber ??
        track.librarySource?.snapshot.pageNumber;
      const partQuery = pageNumber && pageNumber > 1 ? `?p=${pageNumber}` : "";
      await openUrl(`https://www.bilibili.com/video/${encodeURIComponent(track.bvid)}${partQuery}`);
    } catch {
      setLibraryNotice(appNotice("warning", {
        title: "无法打开 B 站视频",
        detail: "系统没有接受这次浏览器打开请求。",
        action: `可在浏览器中手动搜索 ${track.bvid}。`,
      }));
    }
  };

  const openBilibiliUploader = async (uploader: { readonly mid: number }) => {
    try {
      await openUrl(`https://space.bilibili.com/${uploader.mid}`);
    } catch {
      setLibraryNotice(appNotice("warning", {
        title: "无法打开 UP 主主页",
        detail: "系统没有接受这次浏览器打开请求。",
        action: `可在浏览器中手动打开 space.bilibili.com/${uploader.mid}。`,
      }));
    }
  };

  const showPlaylistMutationError = (title: string, error: unknown) => {
    setLibraryNotice(appNotice("error", {
      title,
      detail: error instanceof Error ? error.message : "本地音乐库发生未知错误。",
      action:
        musicLibrary.state.phase === "unconfigured"
          ? "请先选择同步目录。"
          : "检查同步目录后重试。",
    }));
  };

  const submitPlaylistEditor = async (event: FormEvent) => {
    event.preventDefault();
    if (playlistEditor.mode !== "creating" && playlistEditor.mode !== "renaming") return;

    const name = normalizedPlaylistName(playlistEditor.name);
    if (!name) {
      setLibraryNotice(appNotice("warning", {
        title: "歌单名称不能为空",
        detail: "请输入至少一个非空白字符。",
        action: "修改名称后再次保存。",
      }));
      return;
    }

    try {
      if (playlistEditor.mode === "creating") {
        const playlistId = await musicLibrary.createPlaylist(name);
        if (pendingNewPlaylistTrack?.librarySource) {
          await musicLibrary.addSourceToPlaylist(
            pendingNewPlaylistTrack.librarySource,
            playlistId,
          );
          setPendingNewPlaylistTrack(null);
        }
        navigateTo(`playlist:${playlistId}`);
      } else {
        await musicLibrary.renamePlaylist(playlistEditor.playlistId, name);
      }
      dispatchPlaylistEditor({ type: "close" });
      setLibraryNotice(null);
    } catch (error) {
      showPlaylistMutationError(
        playlistEditor.mode === "creating" ? "没有创建歌单" : "没有重命名歌单",
        error,
      );
    }
  };

  const openPlaylistContextMenu = (
    event: ReactMouseEvent<HTMLElement>,
    playlist: { readonly id: string; readonly name: string },
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const menuWidth = 210;
    const menuHeight = 180;
    setPlaylistContextMenu({
      playlistId: playlist.id,
      name: playlist.name,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)),
      mode: "actions",
      draftName: playlist.name,
    });
  };

  const openPlaylistContextMenuFromKeyboard = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    playlist: { readonly id: string; readonly name: string },
  ) => {
    if (!(event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    setPlaylistContextMenu({
      playlistId: playlist.id,
      name: playlist.name,
      x: Math.min(bounds.left + 24, window.innerWidth - 218),
      y: Math.min(bounds.bottom + 4, window.innerHeight - 188),
      mode: "actions",
      draftName: playlist.name,
    });
  };

  const submitPlaylistContextRename = async (event: FormEvent) => {
    event.preventDefault();
    const menu = playlistContextMenu;
    if (!menu || menu.mode !== "rename") return;
    const name = normalizedPlaylistName(menu.draftName);
    if (!name) return;
    try {
      await musicLibrary.renamePlaylist(menu.playlistId, name);
      setPlaylistContextMenu(null);
      setLibraryNotice(null);
    } catch (error) {
      showPlaylistMutationError("没有重命名歌单", error);
    }
  };

  const confirmPlaylistDeletion = async () => {
    const menu = playlistContextMenu;
    if (!menu || menu.mode !== "confirm_delete") return;
    try {
      await musicLibrary.deletePlaylist(menu.playlistId);
      setPlaylistContextMenu(null);
      setPlaylistEdit(null);
      if (activeSection === `playlist:${menu.playlistId}`) navigateTo("liked");
      setLibraryNotice(null);
    } catch (error) {
      showPlaylistMutationError("没有删除歌单", error);
    }
  };

  const addSearchSourceToPlaylist = async (
    source: BilibiliTrackSource,
    playlistId: string,
  ) => {
    try {
      const added = await musicLibrary.addSourceToPlaylist(source, playlistId);
      const playlist = musicLibrary.state.aggregate.library.playlists.find(
        ({ id }) => id === playlistId,
      );
      if (added && playlist) {
        const trackId = musicLibrary.trackIdForSource(source) ??
          recommendationTrackIdForSource(source);
        recordRecommendationBehavior(() =>
          playlist.kind === "liked"
            ? recommendationBehavior.recordLike(trackId)
            : recommendationBehavior.recordPlaylistAdd(trackId),
        );
      }
      setPendingSearchVideoAction(null);
      setLibraryNotice(null);
    } catch (error) {
      setLibraryNotice(appNotice("error", {
        title: "没有加入本地歌单",
        detail: error instanceof Error ? error.message : "本地音乐库发生未知错误。",
        action: musicLibrary.state.phase === "unconfigured" ? "请先选择同步目录。" : "检查同步目录后重试。",
      }));
    }
  };

  const beginPlaylistEdit = (playlistId: string, orderedEntryIds: readonly string[]) => {
    setPlaylistEdit(createPlaylistEditState(playlistId, orderedEntryIds));
    setPlaylistContextMenu(null);
  };

  const stagePlaylistEditRemoval = () => {
    setPlaylistEdit((current) => current
      ? stageSelectedPlaylistEntriesForRemoval(current)
      : current);
  };

  const confirmPlaylistEdit = async () => {
    const edit = playlistEdit;
    if (!edit || musicLibrary.state.phase === "saving") return;
    try {
      const result = await musicLibrary.applyPlaylistEdit({
        playlistId: edit.playlistId,
        orderedEntryIds: edit.orderedEntryIds,
        removedEntryIds: [...edit.removedEntryIds],
      });
      for (const entry of result.removedEntries) {
        recordRecommendationBehavior(() =>
          recommendationBehavior.recordPlaylistRemove(entry.trackId),
        );
      }
      if (result.changed && localPlaylistQueue?.playlistId === edit.playlistId) {
        setLocalPlaylistQueue(null);
        setPlaybackSource("standard");
      }
      setPlaylistEdit(null);
      setLibraryNotice(null);
    } catch (error) {
      showPlaylistMutationError("没有保存歌单编辑", error);
    }
  };

  const transferSelectedPlaylistEntries = async (targetPlaylistId: string) => {
    const action = playlistBatchTarget;
    if (!action || musicLibrary.state.phase === "saving") return;
    try {
      const result = await musicLibrary.transferPlaylistEntries({
        sourcePlaylistId: action.sourcePlaylistId,
        targetPlaylistId,
        entryIds: action.entryIds,
        mode: action.mode,
      });
      if (action.mode === "move") {
        for (const entry of result.removedEntries) {
          recordRecommendationBehavior(() =>
            recommendationBehavior.recordPlaylistRemove(entry.trackId),
          );
        }
        if (localPlaylistQueue?.playlistId === action.sourcePlaylistId) {
          setLocalPlaylistQueue(null);
          setPlaybackSource("standard");
        }
        setPlaylistEdit(null);
      } else {
        setPlaylistEdit((current) => current && current.playlistId === action.sourcePlaylistId
          ? { ...current, selectedEntryIds: new Set() }
          : current);
      }
      const target = musicLibrary.state.aggregate.library.playlists.find(({ id }) => id === targetPlaylistId);
      setPlaylistBatchTarget(null);
      setLibraryNotice(appNotice("success", {
        title: action.mode === "move" ? "已移动到歌单" : "已复制到歌单",
        detail: `${target?.name ?? "目标歌单"} · 新增 ${result.addedCount} 首${result.duplicateCount ? ` · ${result.duplicateCount} 首已存在` : ""}`,
        action: action.mode === "move" ? "目标已有的重复歌曲也已从原歌单移除。" : "重复歌曲没有再次添加。",
      }));
    } catch (error) {
      showPlaylistMutationError(action.mode === "move" ? "没有移动歌曲" : "没有复制歌曲", error);
    }
  };

  const refreshMusicLibrary = async () => {
    const result = await musicLibrary.refreshSyncDirectory();
    if (result.refreshed) {
      setLocalPlaylistQueue(null);
      if (playbackSource === "local_playlist") setPlaybackSource("standard");
      setLibraryNotice(appNotice("success", {
        title: "同步目录已刷新",
        detail: "已重新读取快照与所有设备日志，并按当前协议重放。",
        action: "当前播放不会自动切换；可从刷新后的歌单重新选择歌曲。",
      }));
      return;
    }
    setLibraryNotice(appNotice("error", {
      title: "同步目录没有刷新",
      detail: result.safeError,
      action: result.reason === "not_configured"
        ? "请先选择同步目录。"
        : "保留了刷新前的本地音乐库，可稍后重试。",
    }));
  };

  const inspectSyncRecovery = async () => {
    try {
      const status = await musicLibrary.inspectSyncDirectoryRecovery();
      setSyncRecoveryStatus(status);
      setLibraryNotice(null);
    } catch (error) {
      showPlaylistMutationError("无法检查同步目录恢复状态", error);
    }
  };

  const restoreSyncSnapshot = async (
    selected: SyncDirectoryRecoveryStatus["recoverySnapshots"][number],
  ) => {
    try {
      const status = await musicLibrary.restoreSyncDirectorySnapshot(selected);
      setSyncRecoveryStatus(status);
      setLibraryNotice(appNotice(status.accessMode === "read_write" ? "success" : "warning", {
        title: status.accessMode === "read_write" ? "同步目录已恢复" : "已切换快照，但目录仍为只读",
        detail: status.accessMode === "read_write"
          ? `已选择 revision ${selected.revision}，并重新读取音乐库。`
          : status.issue?.message ?? "目录中仍有未处理的损坏协议文件。",
        action: status.accessMode === "read_write"
          ? "请检查歌单内容后继续使用。"
          : "当前不会删除或隔离损坏日志；请保留目录并稍后处理。",
      }));
    } catch (error) {
      showPlaylistMutationError("没有恢复同步目录", error);
    }
  };

  const startTrackReplacement = (track: Track) => {
    if (!track.libraryTrack || !track.playlistId || !track.playlistEntryId) {
      return;
    }
    const suggestion = suggestReplacementSearchQueries(track.libraryTrack)[0];
    if (!suggestion) {
      setLibraryNotice(appNotice("warning", {
        title: "没有可用的匹配关键词",
        detail: "这首歌的本地 B 站快照没有可用于搜索的标题信息。",
        action: "可在搜索页手动输入关键词；当前歌单不会发生变化。",
      }));
      return;
    }
    setPendingTrackReplacement({
      playlistId: track.playlistId,
      replacedEntryId: track.playlistEntryId,
      replacedTrack: track.libraryTrack,
      suggestedQuery: suggestion.query,
      candidate: null,
    });
    setSearchType("song");
    setSearchQuery(suggestion.query);
    bilibiliSearch.reset();
    navigateTo("search");
    window.setTimeout(() => searchInputRef.current?.focus(), 0);
  };

  const prepareReplacementCandidate = async (video: VideoSearchItem) => {
    if (!pendingTrackReplacement) return;
    setResolvingReplacementBvid(video.bvid);
    try {
      const result = await bilibiliBridge.getVideoPages({ bvid: video.bvid });
      if (!result.pages.length) {
        throw new Error("这个视频没有返回可选择的分 P。");
      }
      setPendingTrackReplacement((current) => current ? {
        ...current,
        candidate: {
          video,
          pages: result.pages,
          selectedCid: result.pages.length === 1 ? result.pages[0].cid : null,
        },
      } : current);
      setLibraryNotice(null);
    } catch (error) {
      setLibraryNotice(appNotice("error",
        isBilibiliError(error)
          ? presentBilibiliError(error)
          : {
              title: "无法读取候选分 P",
              detail: error instanceof Error ? error.message : "候选视频分 P 解析失败。",
              action: "请选择其他搜索结果；当前歌单尚未发生变化。",
            },
      ));
    } finally {
      setResolvingReplacementBvid(null);
    }
  };

  const applyPendingTrackReplacement = async () => {
    const pending = pendingTrackReplacement;
    const candidate = pending?.candidate;
    if (!pending || !candidate || candidate.selectedCid === null) return;
    const page = candidate.pages.find(({ cid }) => cid === candidate.selectedCid);
    if (!page) return;
    const source = sourceFromVideoPage(candidate.video, page);
    const existingTrack = musicLibrary.state.aggregate.tracks.find(
      (track) => track.bvid === source.bvid && track.cid === source.cid,
    );
    const now = new Date().toISOString();
    const replacementTrack: LibraryTrack = existingTrack ?? {
      id: deterministicTrackId(source.bvid, source.cid),
      bvid: source.bvid,
      cid: source.cid,
      bilibiliSnapshot: source.snapshot,
      availability: "available",
      unavailableReason: null,
      createdAt: now,
      updatedAt: now,
    };
    try {
      const result = await musicLibrary.replaceTrackSourceInPlaylist({
        playlistId: pending.playlistId,
        replacedEntryId: pending.replacedEntryId,
        replacementTrack,
        selectedSource: {
          selectionKind: "user_selected",
          bvid: replacementTrack.bvid,
          cid: replacementTrack.cid,
        },
      });
      if (!result.changed) {
        setLibraryNotice(appNotice("info", {
          title: "这个音源已在当前歌单",
          detail: "没有删除旧条目，也没有新增重复条目。",
          action: "请选择其他视频或分 P，或取消本次换源。",
        }));
        return;
      }
      if (localPlaylistQueue?.playlistId === pending.playlistId) {
        setLocalPlaylistQueue(null);
        setPlaybackSource("standard");
      }
      const playlist = musicLibrary.state.aggregate.library.playlists.find(
        ({ id }) => id === pending.playlistId,
      );
      setPendingTrackReplacement(null);
      setLibraryNotice(appNotice("success", {
        title: "已替换当前歌单中的音源",
        detail: "旧条目已删除，新音源已追加到当前歌单末尾。",
        action: "当前歌单以外的条目、播放历史和推荐反馈均未继承或修改。",
      }));
      navigateTo(
        playlist?.kind === "liked" ? "liked" : `playlist:${pending.playlistId}`,
      );
    } catch (error) {
      setLibraryNotice(appNotice("error", {
        title: "没有替换播放源",
        detail: error instanceof Error ? error.message : "本地音乐库发生未知错误。",
        action: "当前歌单未确认写入成功；检查同步目录后重试。",
      }));
    }
  };

  const loadUploaderSpacePage = async (
    identity: UploaderSpaceIdentity,
    page: number,
  ) => {
    if (
      !Number.isSafeInteger(identity.mid) ||
      identity.mid <= 0 ||
      !Number.isSafeInteger(page) ||
      page <= 0
    ) {
      return;
    }
    setUploaderSpace({ phase: "loading", identity, page });
    try {
      const data = await bilibiliBridge.listUploaderVideos({
        uploaderMid: identity.mid,
        page,
      });
      let resolvedIdentity = identity;
      if (!trustedBilibiliImageUrl(identity.avatarUrl) && data.items.length > 0) {
        try {
          const result = await bilibiliBridge.getVideoOwner({ bvid: data.items[0].bvid });
          if (result.owner.mid === identity.mid) {
            resolvedIdentity = {
              mid: result.owner.mid,
              name: result.owner.name,
              avatarUrl: result.owner.avatarUrl,
            };
          }
        } catch {
          // Avatar enrichment is non-blocking; the verified text identity remains usable.
        }
      }
      setUploaderSpace({ phase: "success", identity: resolvedIdentity, data });
    } catch (error) {
      setUploaderSpace({
        phase: "error",
        identity,
        page,
        error: isBilibiliError(error)
          ? presentBilibiliError(error)
          : {
              title: "没有读取到 UP 主投稿",
              detail: "B 站空间投稿列表暂时无法读取。",
              action: "稍后重试当前页；本地歌单不会发生变化。",
            },
      });
    }
  };

  const loadUploaderAlbumsPage = async (
    identity: UploaderSpaceIdentity,
    page: number,
  ) => {
    setUploaderAlbums({ phase: "loading", identity, page });
    try {
      const data = await bilibiliBridge.listUploaderCollections({ uploaderMid: identity.mid, page });
      setUploaderAlbums((current) => current.phase === "loading" && current.identity.mid === identity.mid && current.page === page
        ? { phase: "success", identity, data }
        : current);
    } catch (error) {
      setUploaderAlbums({
        phase: "error", identity, page,
        error: isBilibiliError(error) ? presentBilibiliError(error) : {
          title: "没有读取到 UP 主专辑",
          detail: "B 站合集列表暂时无法读取。",
          action: "稍后重试当前页；歌曲列表不受影响。",
        },
      });
    }
  };

  const openUploaderAlbum = async (album: CollectionSummary) => {
    setLibraryNotice(null);
    try {
      const items = await bilibiliBridge.listCollectionItems({ uploaderMid: album.uploaderMid, seasonId: album.seasonId, page: 1 });
      const seed = items.items.find(({ bvid, availability }) => Boolean(bvid) && availability === "available");
      if (!seed?.bvid) throw new Error("album has no playable seed");
      const context = await bilibiliBridge.getVideoContext({ bvid: seed.bvid });
      const view = albumViewsFromVideoContext(context).seasonAlbum;
      if (!view || view.source.kind !== "season" || view.source.seasonId !== album.seasonId) throw new Error("season identity mismatch");
      setSelectedSavedAlbumBvid(null);
      setSelectedSearchAlbum(view);
      navigateTo("album");
    } catch {
      setLibraryNotice(appNotice("warning", {
        title: "暂时无法打开这个专辑",
        detail: `没有从“${album.title}”读取到可用歌曲。`,
        action: "当前页面保持不变，稍后可以重试。",
      }));
    }
  };

  const openUploaderSpace = (identity: UploaderSpaceIdentity) => {
    setShowLogin(false);
    navigateTo("uploader");
    void loadUploaderSpacePage(identity, 1);
    void loadUploaderAlbumsPage(identity, 1);
  };

  const showPlayerToast = (label: string) => {
    playModeToastSequenceRef.current += 1;
    setPlayModeToast({ id: playModeToastSequenceRef.current, label });
    if (playModeToastTimerRef.current !== null) window.clearTimeout(playModeToastTimerRef.current);
    playModeToastTimerRef.current = window.setTimeout(() => {
      setPlayModeToast(null);
      playModeToastTimerRef.current = null;
    }, 1600);
  };

  const preferredAudioStream = (playback: AudioPlaybackInfo) => {
    const selected = selectPreferredAudioStream(playback, audioQualityPreference);
    return selected.stream;
  };

  const startTrackPlayback = async (
    track: Track,
    options: { readonly startSeconds?: number; readonly recovery?: boolean } = {},
  ): Promise<void> => {
    if (!track.bvid || !track.cid) throw new Error("歌曲缺少可播放的 B 站来源。");
    const cid = Number(track.cid);
    if (!Number.isSafeInteger(cid) || cid <= 0) throw new Error("歌曲 CID 不是可播放的整数。");
    const trackKey = nativeTrackKey(track);
    if (!trackKey) throw new Error("歌曲缺少原生播放器标识。");
    if (!options.recovery) nativeRecoveryAttemptTrackKeyRef.current = null;

    if (nativePlaybackAvailableRef.current) {
      audioRef.current?.pause();
      if (nativePlaybackActiveRef.current) {
        await nativePlaybackBridge.pause().catch(() => undefined);
      }
      nativePlaybackActiveRef.current = true;
      try {
        const result = await nativePlaybackCoordinatorRef.current!.loadCurrent({
          trackKey,
          bvid: track.bvid,
          cid,
          qualityPreference: audioQualityValueRef.current,
          autoplay: true,
          startSeconds: options.startSeconds,
        });
        if (result.kind === "stale") throw new Error("播放请求已被更新的歌曲替代。");
        if (result.kind === "failed") throw result.error;
        nativePreparedUiTransitionRef.current = null;
        return;
      } catch (error) {
        nativePlaybackActiveRef.current = false;
        throw error;
      }
    }

    nativePlaybackActiveRef.current = false;
    const playback = await bilibiliBridge.resolveAudio({ bvid: track.bvid, cid });
    const selected = selectPreferredAudioStream(playback, audioQualityValueRef.current);
    const audio = audioRef.current;
    if (!selected.stream.baseUrl || !audio) throw new Error("没有可播放的音频流。");
    audio.src = selected.stream.baseUrl;
    audio.load();
    if (options.startSeconds && options.startSeconds > 0) {
      await new Promise<void>((resolve, reject) => {
        const loaded = () => { cleanup(); resolve(); };
        const failed = () => { cleanup(); reject(new Error("音频元数据读取失败。")); };
        const cleanup = () => {
          audio.removeEventListener("loadedmetadata", loaded);
          audio.removeEventListener("error", failed);
        };
        audio.addEventListener("loadedmetadata", loaded, { once: true });
        audio.addEventListener("error", failed, { once: true });
      });
      audio.currentTime = options.startSeconds;
    }
    await audio.play();
    setActualAudioQuality(selected.actualQuality);
    if (selected.fellBack) showPlayerToast(`当前歌曲使用 ${audioQualityLabel(selected.actualQuality)}`);
  };

  const waitForNativePreparedReady = (
    trackKey: string,
    streamSessionId: string,
    timeoutMillis = 30_000,
  ): Promise<boolean> => new Promise((resolve) => {
    const deadline = Date.now() + timeoutMillis;
    const inspect = () => {
      const prepared = nativePlaybackCoordinatorRef.current!.snapshot().prepared;
      if (
        prepared?.trackKey === trackKey &&
        prepared.streamSessionId === streamSessionId &&
        prepared.readiness === "ready"
      ) {
        resolve(true);
        return;
      }
      if (Date.now() >= deadline || prepared?.streamSessionId !== streamSessionId) {
        resolve(false);
        return;
      }
      window.setTimeout(inspect, 50);
    };
    inspect();
  });

  nativePlaybackEventHandlerRef.current = (event) => {
    const coordinator = nativePlaybackCoordinatorRef.current!;
    if (event.slot === "prepared" && event.kind === "ready" && event.trackKey) {
      coordinator.markPreparedReady({
        trackKey: event.trackKey,
        streamSessionId: event.streamSessionId ?? undefined,
      });
      return;
    }
    if (event.slot === "prepared" && event.kind === "error") {
      const transition = nativePreparedUiTransitionRef.current;
      if (
        !event.streamSessionId ||
        transition?.streamSessionId === event.streamSessionId ||
        nativePlaybackCoordinatorRef.current!.snapshot().prepared?.streamSessionId === event.streamSessionId
      ) {
        nativePreparedUiTransitionRef.current = null;
        void nativePlaybackCoordinatorRef.current!.cancelPrepared();
      }
      return;
    }
    if (!nativePlaybackActiveRef.current) return;

    if (event.kind === "time" && event.slot === "current") {
      const currentSeconds = Math.max(0, event.snapshot.currentSeconds);
      const durationSeconds = Math.max(0, event.snapshot.durationSeconds ?? 0);
      updateListeningPlaybackRef.current(currentSeconds);
      const nextTime = { currentSeconds, durationSeconds };
      playbackTimeRef.current = nextTime;
      setPlaybackTime(nextTime);
      return;
    }
    if (event.kind === "ready" && event.slot === "current") {
      playbackPhaseRef.current = "ready";
      setPlaybackPhase("ready");
      return;
    }
    if (event.kind === "playing" && event.slot === "current") {
      const current = coordinator.snapshot().current;
      const track = currentTrackRef.current;
      if (current && event.trackKey === current.trackKey && nativeTrackKey(track) === current.trackKey) {
        if (nativeCommittedQualityTrackKeyRef.current !== current.trackKey) {
          nativeCommittedQualityTrackKeyRef.current = current.trackKey;
          setActualAudioQuality(current.actualQuality);
          if (current.fellBack) {
            showPlayerToast(`当前歌曲使用 ${audioQualityLabel(current.actualQuality)}`);
          } else if (nativePendingQualityToastRef.current === current.actualQuality) {
            showPlayerToast(`已切换到 ${audioQualityLabel(current.actualQuality)}`);
          }
          nativePendingQualityToastRef.current = null;
        }
        beginListeningPlaybackRef.current(track, event.snapshot.currentSeconds);
        const trackId = recommendationTrackId(track);
        const session = playbackBehaviorSessionRef.current;
        if (trackId && (!session || session.trackId !== trackId || session.endedHandled)) {
          beginPlaybackBehaviorSession(trackId);
        }
      }
      playbackPhaseRef.current = "ready";
      setPlaybackPhase("ready");
      setPlaybackError(null);
      setIsPlaying(true);
      return;
    }
    if (event.kind === "paused" && event.slot === "current") {
      settleListeningPlaybackRef.current(false);
      setIsPlaying(false);
      return;
    }
    if (event.kind === "waiting" && event.slot === "current") {
      setIsPlaying(false);
      return;
    }
    if (event.kind === "ended" && event.trackKey) {
      settleListeningPlaybackRef.current(true);
      const session = playbackBehaviorSessionRef.current;
      if (session && session.trackId === recommendationTrackId(currentTrackRef.current) && !session.endedHandled) {
        session.endedHandled = true;
        recordRecommendationBehavior(() => recommendationBehavior.recordComplete(session.trackId));
      }
      if (!event.streamSessionId) {
        nativePlaybackEndedHandlerRef.current(event.trackKey);
      }
      return;
    }
    if (event.kind === "current_item_change" && event.trackKey && event.streamSessionId) {
      const committed = coordinator.commitNaturallyAdvancedPrepared({
        trackKey: event.trackKey,
        streamSessionId: event.streamSessionId,
      });
      const transition = nativePreparedUiTransitionRef.current;
      if (
        committed &&
        transition?.trackKey === event.trackKey &&
        transition.streamSessionId === event.streamSessionId
      ) {
        nativePreparedUiTransitionRef.current = null;
        nativeCommittedQualityTrackKeyRef.current = null;
        transition.commit();
      }
      return;
    }
    if (event.kind === "error" && event.slot === "current") {
      setIsPlaying(false);
      const track = currentTrackRef.current;
      const trackKey = nativeTrackKey(track);
      if (trackKey && nativeRecoveryAttemptTrackKeyRef.current !== trackKey) {
        nativeRecoveryAttemptTrackKeyRef.current = trackKey;
        playbackPhaseRef.current = "resolving";
        setPlaybackPhase("resolving");
        setPlaybackError(null);
        void startTrackPlayback(track, {
          startSeconds: playbackTimeRef.current.currentSeconds,
          recovery: true,
        }).catch(() => {
          playbackPhaseRef.current = "error";
          setPlaybackPhase("error");
          setPlaybackError({
            title: "B 站音频链接已失效",
            detail: "临时音频地址已自动刷新过一次，仍然无法继续播放。",
            action: "请手动重新播放当前歌曲。",
          });
        });
      } else {
        playbackPhaseRef.current = "error";
        setPlaybackPhase("error");
        setPlaybackError({
          title: "原生播放器无法继续播放",
          detail: event.message ?? "系统播放器没有接受当前音频流。",
          action: "请手动重试当前歌曲；下一首预加载已停止。",
        });
      }
    }
  };

  const playBilibiliVideoPage = async (
    video: VideoSearchItem,
    page: PlayableVideoPage,
    queue: readonly VideoSearchItem[],
    options: {
      readonly recordSearchClick?: boolean;
      readonly queueState?: PlayerQueueState<string>;
      readonly videoPartQueue?: SearchVideoPartPlaybackQueue;
    } = {},
  ): Promise<boolean> => {
    const uniqueQueue = queue.filter(
      (item, index) => queue.findIndex(({ bvid }) => bvid === item.bvid) === index,
    );
    const queueIndex = uniqueQueue.findIndex((item) => item.bvid === video.bvid);
    radioPreparationControllerRef.current?.cancel();
    setRadioContinuationPhase("idle");
    invalidateAudioRecoveryGeneration();
    setPlaybackError(null);
    playbackPhaseRef.current = "resolving";
    setPlaybackPhase("resolving");
    setIsPlaying(false);
    settleCurrentPlayback();
    audioRef.current?.pause();
    playbackBehaviorSessionRef.current = null;

    try {
      const librarySource = sourceFromVideoPage(video, page);
      const behaviorTrackId = musicLibrary.trackIdForSource(librarySource) ??
        recommendationTrackIdForSource(librarySource);
      if (options.recordSearchClick) {
        recordRecommendationBehavior(() =>
          recommendationBehavior.recordSearchClick(behaviorTrackId),
        );
      }

      const nextTrack: Track = {
        ...videoToTrack(video, Math.max(page.page - 1, queueIndex, 0)),
        id: `bilibili:${librarySource.bvid}:${librarySource.cid}`,
        title: composeBilibiliTrackTitle(video.title, page.part, page.page),
        duration: formatDuration(page.durationSeconds),
        source: `${video.bvid} · P${page.page}`,
        cid: librarySource.cid,
        librarySource,
        recommendationTrackId: behaviorTrackId,
      };
      const nextQueueState = !options.videoPartQueue && uniqueQueue.length > 1
        ? options.queueState ?? createPlayerQueue(
            uniqueQueue.map(({ bvid }) => bvid),
            video.bvid,
          )
        : null;
      if (options.videoPartQueue) {
        setVideoPartQueue(options.videoPartQueue);
        setRealQueue([]);
        setRealQueueState(null);
      } else {
        setVideoPartQueue(null);
        setRealQueue(nextQueueState ? uniqueQueue : []);
        setRealQueueState(nextQueueState);
      }
      setLibraryPlaybackQueue(null);
      currentTrackRef.current = nextTrack;
      setCurrentTrack(nextTrack);
      setPlaybackSource(options.videoPartQueue ? "video_parts" : nextQueueState ? "search" : "standard");
      setLocalPlaylistQueue(null);
      if (!nativePlaybackAvailableRef.current) beginAudioRecoveryGeneration(librarySource);
      await startTrackPlayback(nextTrack);
      if (!nativePlaybackActiveRef.current) {
        beginPlaybackBehaviorSession(behaviorTrackId);
        playbackPhaseRef.current = "ready";
        setPlaybackPhase("ready");
      }
      return true;
    } catch (error) {
      setIsPlaying(false);
      setPlaybackPhase("error");
      setPlaybackError(
        isBilibiliError(error)
          ? presentBilibiliError(error)
          : presentAudioElementError(),
      );
      return false;
    }
  };

  const currentConcretePlaybackEntries = (): readonly SearchVideoPartQueueEntry[] => {
    if (playbackSource === "video_parts" && videoPartQueue) {
      return videoPartQueue.entries;
    }
    if (playbackSource === "local_playlist" && localPlaylistQueue) {
      return localPlaylistQueue.state.trackIds.flatMap((trackId, index) => {
        const libraryTrack = musicLibrary.state.aggregate.tracks.find(({ id }) => id === trackId)
          ?? localPlaylistQueue.tracksById.get(trackId);
        if (!libraryTrack) return [];
        const entry = queueEntryFromTrack(libraryTrackToTrack(libraryTrack, index));
        return entry ? [entry] : [];
      });
    }
    if (libraryPlaybackQueue) {
      return libraryPlaybackQueue.state.trackIds.flatMap((trackId) => {
        const entry = queueEntryFromTrack(libraryPlaybackQueue.tracksById.get(trackId) ?? idleTrack);
        return entry ? [entry] : [];
      });
    }
    const currentEntry = queueEntryFromTrack(currentTrack);
    return currentEntry ? [currentEntry] : [];
  };

  const activateConcretePlaybackQueue = (
    entries: readonly SearchVideoPartQueueEntry[],
    selectedEntryId: string,
    label: string,
  ): SearchVideoPartPlaybackQueue => ({
    ...appendVideoPartsToPlaybackQueue([], entries, selectedEntryId),
    label,
  });

  const playTrackFromDetails = async (track: Track) => {
    const entry = queueEntryFromTrack(track);
    if (entry) {
      const queue = activateConcretePlaybackQueue([entry], entry.id, "歌曲详情");
      await playBilibiliVideoPage(entry.video, entry.page, [], {
        videoPartQueue: queue,
      });
      return;
    }
    const video = findVideoForTrack(track);
    if (video) {
      await prepareSearchVideoAction("play", video, [video], false);
    }
  };

  const playClassifiedSearchSong = async (
    song: ClassifiedSearchSong,
    songs: readonly ClassifiedSearchSong[],
  ) => {
    const entries = songs.map(({ video, page }) =>
      searchVideoPartQueueEntry(video, page),
    );
    const selectedEntryId = videoPartQueueEntryId(song.video.bvid, song.page.cid);
    const queue = activateConcretePlaybackQueue(
      entries,
      selectedEntryId,
      "搜索歌曲",
    );
    await playBilibiliVideoPage(song.video, song.page, [], {
      recordSearchClick: true,
      videoPartQueue: queue,
    });
  };

  const playAlbumImmediately = async (album: AlbumView) => {
    const entries = album.tracks.map(({ video, page }) => searchVideoPartQueueEntry(video, page));
    const firstEntry = entries[0];
    if (!firstEntry) return;
    const queue = activateConcretePlaybackQueue(
      entries,
      firstEntry.id,
      `专辑 · ${album.title}`,
    );
    await playBilibiliVideoPage(firstEntry.video, firstEntry.page, [], {
      videoPartQueue: queue,
    });
  };

  const appendAlbumToPlaybackQueue = (album: AlbumView) => {
    const additions = album.tracks.map(({ video, page }) => searchVideoPartQueueEntry(video, page));
    if (!additions.length) return;
    const existingEntries = currentConcretePlaybackEntries();
    const currentEntry = queueEntryFromTrack(currentTrack);
    const selectedEntryId = currentEntry?.id ?? additions[0].id;
    const nextQueue = {
      ...appendVideoPartsToPlaybackQueue(
        existingEntries,
        additions,
        selectedEntryId,
      ),
      label: "当前播放队列",
    };
    setVideoPartQueue(nextQueue);
    setPlaybackSource("video_parts");
    setRealQueue([]);
    setRealQueueState(null);
    setLibraryPlaybackQueue(null);
    setLocalPlaylistQueue(null);
    setLibraryNotice(appNotice("success", {
      title: "专辑已加入播放列表",
      detail: `已将“${album.title}”的 ${album.tracks.length} 首歌曲追加到当前队列。`,
      action: "当前歌曲继续播放；可从右下角队列查看新增内容。",
    }));
  };

  const addAlbumToLocalPlaylist = async (
    album: AlbumView,
    playlistId: string,
  ) => {
    const now = new Date().toISOString();
    const tracks: LibraryTrack[] = album.tracks.map(({ video, page }) => ({
      id: deterministicTrackId(video.bvid, String(page.cid)),
      bvid: video.bvid,
      cid: String(page.cid),
      ugcSeasonId: album.source.kind === "season" ? album.source.seasonId : null,
      bilibiliSnapshot: sourceFromVideoPage(video, page).snapshot,
      availability: "available",
      unavailableReason: null,
      createdAt: now,
      updatedAt: now,
    }));
    const result = await musicLibrary.addPlannedTracksToPlaylist(tracks, playlistId);
    setPendingAlbumPlaylistBvid(null);
    setLibraryNotice(appNotice("success", {
      title: "专辑已添加至歌单",
      detail: `新增 ${result.addedCount} 首，跳过 ${result.duplicateCount} 首重复歌曲。`,
      action: "本次添加是静态快照；专辑以后新增分 P 不会自动修改歌单。",
    }));
  };

  const playAlbumPart = async (
    selected: AlbumTrackView,
  ) => {
    const entry = searchVideoPartQueueEntry(selected.video, selected.page);
    const nextQueue = {
      ...appendVideoPartsToPlaybackQueue(
        currentConcretePlaybackEntries(),
        [entry],
        entry.id,
      ),
      label: "当前播放队列",
    };
    await playBilibiliVideoPage(selected.video, selected.page, [], {
      videoPartQueue: nextQueue,
    });
  };

  const saveAlbum = async (album: AlbumView) => {
    const now = new Date().toISOString();
    const existing = savedAlbums.find(({ id }) => id === album.id);
    await musicLibrary.saveAlbum(
      savedAlbumFromView(album, existing?.savedAt ?? now, now),
    );
    setLibraryNotice(appNotice("success", {
      title: existing ? "收藏专辑已更新" : "已收藏专辑",
      detail: `“${album.title}”的 ${album.tracks.length} 首歌曲已保存。`,
      action: "以后新增视频或分 P 会在打开应用、返回前台或打开专辑时检查。",
    }));
  };

  const removeSavedAlbum = async (album: SavedAlbum) => {
    await musicLibrary.removeSavedAlbum(album.id);
    if (selectedSavedAlbumBvid === album.id) setSelectedSavedAlbumBvid(null);
    setLibraryNotice(appNotice("success", {
      title: "已取消收藏专辑",
      detail: `“${album.title}”已从收藏专辑移除。`,
      action: "已经加入歌单、喜欢或最近播放的歌曲不会删除。",
    }));
  };

  const refreshSavedAlbum = async (album: SavedAlbum): Promise<SavedAlbum | null> => {
    setRefreshingSavedAlbumBvid(album.id);
    try {
      const checkedAt = new Date().toISOString();
      const resolved = album.source.kind === "season"
        ? await (async () => {
            const seed = album.parts[0];
            if (!seed) throw new Error("saved season has no seed video");
            const seasonId = album.source.kind === "season" ? album.source.seasonId : 0;
            const context = await bilibiliBridge.getVideoContext({ bvid: seed.bvid });
            const view = albumViewsFromVideoContext(context).seasonAlbum;
            if (!view || view.source.kind !== "season" || view.source.seasonId !== seasonId) throw new Error("season identity changed");
            return refreshSavedSeasonAlbumParts(album, view.sections.map((section) => ({
              id: section.id,
              title: section.title,
              parts: view.tracks.filter(({ sectionId }) => sectionId === section.id).map(({ video, page }) => ({
                bvid: video.bvid, aid: video.aid, cid: String(page.cid), pageNumber: page.page,
                title: page.part, videoTitle: video.title, uploaderName: video.uploaderName,
                uploaderMid: video.uploaderMid, durationSeconds: page.durationSeconds,
                coverUrl: video.coverUrl, description: video.description, publishedAt: video.publishedAt,
                dimension: page.dimension,
              })),
            })), checkedAt);
          })()
        : refreshSavedVideoAlbumParts(album, (await bilibiliBridge.getVideoPages({ bvid: album.source.bvid })).pages, checkedAt);
      await musicLibrary.saveAlbum(resolved.album);
      if (resolved.addedPartCount > 0) {
        setLibraryNotice(appNotice("success", {
          title: `专辑新增 ${resolved.addedPartCount} 首`,
          detail: `“${album.title}”已同步最新歌曲。`,
          action: "已有本地歌单保持原样；可再次使用“全部添加至歌单”。",
        }));
      }
      return resolved.album;
    } catch {
      setLibraryNotice(appNotice("warning", {
        title: "收藏专辑暂时没有更新",
        detail: `未能读取“${album.title}”的最新分 P。`,
        action: "当前快照保持不变，联网后可手动重试。",
      }));
      return null;
    } finally {
      setRefreshingSavedAlbumBvid(null);
    }
  };

  const openSavedAlbum = async (album: SavedAlbum) => {
    setSelectedSearchAlbum(null);
    setSelectedSavedAlbumBvid(album.id);
    setSelectedSearchAlbum(albumViewFromSaved(album));
    navigateTo("album");
    await refreshSavedAlbum(album);
  };

  const refreshAllSavedAlbums = async () => {
    for (const album of savedAlbums) await refreshSavedAlbum(album);
  };

  useEffect(() => {
    if (musicLibrary.state.phase !== "ready" || savedAlbumStartupRefreshRef.current) return;
    savedAlbumStartupRefreshRef.current = true;
    void refreshAllSavedAlbums();
  }, [musicLibrary.state.phase]);

  useEffect(() => {
    const refreshStaleAlbums = () => {
      if (document.visibilityState === "hidden") return;
      const cutoff = Date.now() - 15 * 60 * 1_000;
      const stale = savedAlbums.filter(({ lastCheckedAt }) => {
        const checkedAt = Date.parse(lastCheckedAt);
        return !Number.isFinite(checkedAt) || checkedAt < cutoff;
      });
      void (async () => {
        for (const album of stale) await refreshSavedAlbum(album);
      })();
    };
    window.addEventListener("focus", refreshStaleAlbums);
    document.addEventListener("visibilitychange", refreshStaleAlbums);
    return () => {
      window.removeEventListener("focus", refreshStaleAlbums);
      document.removeEventListener("visibilitychange", refreshStaleAlbums);
    };
  }, [savedAlbums]);

  const prepareSearchVideoAction = async (
    kind: PendingSearchVideoAction["kind"],
    video: VideoSearchItem,
    queue: readonly VideoSearchItem[],
    recordSearchClick: boolean,
    queueState?: PlayerQueueState<string>,
  ) => {
    setResolvingSearchVideoBvid(video.bvid);
    try {
      const result = await bilibiliBridge.getVideoPages({ bvid: video.bvid });
      if (!result.pages.length) {
        throw new Error("B 站没有返回这个视频的分 P 信息。");
      }
      const onlyPage = result.pages.length === 1 ? result.pages[0] : null;
      if (onlyPage && kind === "play") {
        await playBilibiliVideoPage(video, onlyPage, queue, {
          recordSearchClick,
          queueState,
        });
        return;
      }
      if (onlyPage && kind === "toggle_like") {
        await toggleLikeSource(sourceFromVideoPage(video, onlyPage));
        setLibraryNotice(null);
        return;
      }
      setPendingSearchVideoAction({
        kind,
        video,
        pages: result.pages,
        selectedCid: result.pages[0]?.cid ?? null,
        queue,
        queueState,
        recordSearchClick,
      });
      setLibraryNotice(null);
    } catch (error) {
      setLibraryNotice(appNotice("error",
        isBilibiliError(error)
          ? presentBilibiliError(error)
          : {
              title: "无法读取视频分 P",
              detail: error instanceof Error ? error.message : "B 站分 P 解析失败。",
              action: "当前没有播放或写入任何本地歌单，请稍后重试。",
            },
      ));
    } finally {
      setResolvingSearchVideoBvid(null);
    }
  };

  const confirmPendingSearchVideoAction = async () => {
    const pending = pendingSearchVideoAction;
    if (!pending || pending.selectedCid === null) return;
    const page = pending.pages.find(({ cid }) => cid === pending.selectedCid);
    if (!page) return;
    if (pending.kind === "play") {
      const played = await playBilibiliVideoPage(pending.video, page, pending.queue, {
        recordSearchClick: pending.recordSearchClick,
        queueState: pending.queueState,
      });
      if (played) setPendingSearchVideoAction(null);
      return;
    }
    if (pending.kind === "toggle_like") {
      try {
        await toggleLikeSource(sourceFromVideoPage(pending.video, page));
        setPendingSearchVideoAction(null);
        setLibraryNotice(null);
      } catch (error) {
        showPlaylistMutationError("没有更新我喜欢的音乐", error);
      }
    }
  };

  const playPendingVideoParts = async (selection: "all" | PlayableVideoPage) => {
    const pending = pendingSearchVideoAction;
    if (!pending || pending.kind !== "play" || !pending.pages.length) return;
    const selectedPage = selection === "all" ? pending.pages[0] : selection;
    if (!selectedPage) return;

    const additions = (selection === "all" ? pending.pages : [selectedPage])
      .map((page) => searchVideoPartQueueEntry(pending.video, page));
    const selectedEntryId = videoPartQueueEntryId(
      pending.video.bvid,
      selectedPage.cid,
    );
    const existingEntries = selection !== "all" && playbackSource === "video_parts" && videoPartQueue
      ? videoPartQueue.entries
      : [];
    const nextQueue = {
      ...appendVideoPartsToPlaybackQueue(
      existingEntries,
      additions,
      selectedEntryId,
      ),
      label: `专辑 · ${pending.video.title}`,
    };

    setPendingVideoPartPlayback(selection === "all" ? "all" : selectedPage.cid);
    try {
      const played = await playBilibiliVideoPage(
        pending.video,
        selectedPage,
        [],
        {
          recordSearchClick: pending.recordSearchClick,
          videoPartQueue: nextQueue,
        },
      );
      if (played) setPendingSearchVideoAction(null);
    } finally {
      setPendingVideoPartPlayback(null);
    }
  };

  const probeAndRecordTrackAvailability = async (
    track: LibraryTrack,
  ) => {
    const observation = await bilibiliSourceAvailabilityProbe.probe({
      bvid: track.bvid,
      cid: track.cid,
    });
    const persistedTrackId = musicLibrary.trackIdForSource({
      bvid: track.bvid,
      cid: track.cid,
      snapshot: track.bilibiliSnapshot,
    });
    if (observation.kind !== "unknown" && persistedTrackId) {
      try {
        await musicLibrary.recordTrackSourceAvailability(
          persistedTrackId,
          observation,
          new Date().toISOString(),
        );
      } catch {
        setLibraryNotice(appNotice("warning", {
          title: "播放源状态没有保存",
          detail: "本次探测结果未能写入同步目录。",
          action: "歌曲播放判断仍以本次探测结果为准；检查同步目录后重试。",
        }));
      }
    }
    return observation;
  };

  const recheckTrackAvailability = async (track: Track) => {
    if (!track.libraryTrack) return;
    try {
      const observation = await probeAndRecordTrackAvailability(track.libraryTrack);
      setLibraryNotice(appNotice(
        observation.kind === "confirmed_available" ? "success" : "warning",
        observation.kind === "confirmed_unavailable" ? {
        title: "播放源仍不可用",
        detail: `B站视频 ${observation.reason.bvid} 中仍找不到分P CID ${observation.reason.cid}。`,
        action: "歌曲仍保留在歌单中，可使用“匹配新音源”。",
      } : observation.kind === "confirmed_available" ? {
        title: "播放源可用",
        detail: "已重新确认当前 B 站分 P 可以解析。",
        action: "现在可以再次播放这首歌曲。",
      } : {
        title: "暂时无法确认播放源",
        detail: "本次检查遇到网络或远端请求问题，状态保持 unknown。",
        action: "联网后再次检查；不会把网络错误记成视频失效。",
      }));
    } catch (error) {
      setLibraryNotice(appNotice("error", isBilibiliError(error) ? presentBilibiliError(error) : {
        title: "播放源检查失败",
        detail: error instanceof Error ? error.message : "无法完成播放源检查。",
        action: "联网后再次检查。",
      }));
    }
  };

  const playLibraryTrack = async (
    track: Track,
    source: PlaybackSource = "standard",
  ): Promise<boolean> => {
    if (!track.bvid || !track.cid) return false;
    if (source !== "radio") {
      radioPreparationControllerRef.current?.cancel();
      setRadioContinuationPhase("idle");
    }
    invalidateAudioRecoveryGeneration();
    setPlaybackError(null);
    playbackPhaseRef.current = "resolving";
    setPlaybackPhase("resolving");
    setIsPlaying(false);
    settleCurrentPlayback();
    audioRef.current?.pause();
    playbackBehaviorSessionRef.current = null;
    try {
      if (track.libraryTrack) {
        const observation = await probeAndRecordTrackAvailability(track.libraryTrack);
        if (observation.kind === "confirmed_unavailable") {
          setPlaybackPhase("error");
          setPlaybackError({
            title: "播放源已不可用",
            detail: `B站视频 ${observation.reason.bvid} 中已找不到分P CID ${observation.reason.cid}。`,
            action: "在当前歌单中使用“匹配新音源”，并明确选择替换视频与分 P。",
          });
          return false;
        }
      }
      const cid = Number(track.cid);
      if (!Number.isSafeInteger(cid) || cid < 0) {
        throw new Error("本地曲目的 CID 不是可播放的整数。");
      }
      currentTrackRef.current = track;
      setCurrentTrack(track);
      setPlaybackSource(source);
      if (source !== "local_playlist") setLocalPlaylistQueue(null);
      if (source !== "daily" && source !== "discovery") setLibraryPlaybackQueue(null);
      if (source !== "search") {
        setRealQueue([]);
        setRealQueueState(null);
      }
      if (!nativePlaybackAvailableRef.current) {
        beginAudioRecoveryGeneration({ bvid: track.bvid, cid: track.cid });
      }
      await startTrackPlayback(track);
      if (!nativePlaybackActiveRef.current) {
        const trackId = recommendationTrackId(track);
        if (trackId) beginPlaybackBehaviorSession(trackId);
        playbackPhaseRef.current = "ready";
        setPlaybackPhase("ready");
      }
      return true;
    } catch (error) {
      setPlaybackPhase("error");
      setPlaybackError(
        isBilibiliError(error)
          ? presentBilibiliError(error)
          : error instanceof Error && error.message.startsWith("本地曲目")
            ? {
                title: "本地曲目数据不可播放",
                detail: error.message,
                action: "检查同步目录数据或重新从搜索结果加入歌曲。",
              }
            : presentAudioElementError(),
      );
      return false;
    }
  };

  const playTrackFromFiniteLibraryQueue = async (
    track: Track,
    context: "daily" | "discovery",
    tracks: readonly Track[],
    queueState?: PlayerQueueState<string>,
  ) => {
    const selectedRecommendationTrackId = recommendationTrackId(track);
    if (
      context === "daily" &&
      selectedRecommendationTrackId &&
      blockedRecommendationTrackIds.has(selectedRecommendationTrackId)
    ) {
      return;
    }
    const uniqueTracks = tracks.filter(
      (candidate, index) => tracks.findIndex(({ id }) => id === candidate.id) === index,
    );
    const nextState = uniqueTracks.length > 1
      ? queueState ?? createPlayerQueue(
          uniqueTracks.map(({ id }) => String(id)),
          String(track.id),
        )
      : null;
    setLibraryPlaybackQueue(null);
    const played = await playLibraryTrack(track, context);
    if (played && nextState) {
      setLibraryPlaybackQueue({
        context,
        state: nextState,
        tracksById: new Map(uniqueTracks.map((candidate) => [String(candidate.id), candidate])),
      });
    }
  };

  const playFiniteLibraryQueueSelection = async (
    queue: LibraryPlaybackQueue,
    selectedTrackId: string | null,
    state: PlayerQueueState<string>,
  ) => {
    if (!selectedTrackId) return;
    const track = queue.tracksById.get(selectedTrackId);
    if (!track) return;
    await playTrackFromFiniteLibraryQueue(
      track,
      queue.context,
      [...queue.tracksById.values()],
      state,
    );
  };

  const prepareRadioTrackAudio = async (
    track: Track,
  ): Promise<AudioPlaybackInfo> => {
    if (!track.bvid || !track.cid) {
      throw new BilibiliBridgeContractError("radio_track_source");
    }
    const cid = Number(track.cid);
    if (!Number.isSafeInteger(cid) || cid < 0) {
      throw new BilibiliBridgeContractError("radio_track_source");
    }
    const playback = await bilibiliBridge.resolveAudio({
      bvid: track.bvid,
      cid,
    });
    if (
      playback.bvid !== track.bvid ||
      playback.cid !== cid ||
      !selectPreferredAudioStream(playback, audioQualityPreference).stream.baseUrl
    ) {
      throw new BilibiliBridgeContractError("bilibili_resolve_audio");
    }
    return playback;
  };

  const radioPreparationRequest = () => ({
    selectTrack: (): Track | null => {
      const result = recommendations.nextRadio();
      return result.track ? libraryTrackToTrack(result.track, 0) : null;
    },
    prepare: prepareRadioTrackAudio,
    classifyError: classifyRadioPreparationError,
  });

  const commitPreparedRadioTrack = async (
    track: Track,
    playback: AudioPlaybackInfo,
  ): Promise<boolean> => {
    const stream = preferredAudioStream(playback);
    const audio = audioRef.current;
    if (!track.bvid || !track.cid || !stream || !audio) {
      setPlaybackPhase("error");
      setPlaybackError({
        title: "电台音频准备结果无法使用",
        detail: "已准备的下一首缺少曲目来源、音频流或播放器实例。",
        action: "停止自动重试；更新 Amadeus 或重新打开应用后再试。",
      });
      return false;
    }

    invalidateAudioRecoveryGeneration();
    setPlaybackError(null);
    playbackPhaseRef.current = "resolving";
    setPlaybackPhase("resolving");
    setIsPlaying(false);
    settleCurrentPlayback();
    audio.pause();
    playbackBehaviorSessionRef.current = null;
    try {
      currentTrackRef.current = track;
      setCurrentTrack(track);
      setPlaybackSource("radio");
      setLocalPlaylistQueue(null);
      setLibraryPlaybackQueue(null);
      setRealQueue([]);
      setRealQueueState(null);
      beginAudioRecoveryGeneration({ bvid: track.bvid, cid: track.cid });
      audio.src = stream.baseUrl;
      audio.load();
      await audio.play();
      const trackId = recommendationTrackId(track);
      if (trackId) beginPlaybackBehaviorSession(trackId);
      playbackPhaseRef.current = "ready";
      setPlaybackPhase("ready");
      return true;
    } catch {
      setIsPlaying(false);
      playbackPhaseRef.current = "error";
      setPlaybackPhase("error");
      setPlaybackError(presentAudioElementError());
      return false;
    }
  };

  const prefetchNextRadio = async () => {
    if (nativePlaybackAvailableRef.current) return;
    const controller = radioPreparationControllerRef.current;
    if (!controller) return;
    setRadioContinuationPhase("prefetching");
    const result = await controller.prepareNext(radioPreparationRequest());
    if (result.kind === "cancelled") return;
    if (result.kind === "prepared") {
      setRadioContinuationPhase("prefetched");
      return;
    }
    if (result.kind === "paused") {
      setRadioContinuationPhase("prefetch_failed");
      return;
    }
    setRadioContinuationPhase("failed");
  };

  const pauseRadioContinuation = (
    retryable: boolean,
    error?: unknown,
  ) => {
    settleCurrentPlayback();
    if (nativePlaybackActiveRef.current) void nativePlaybackBridge.pause().catch(() => undefined);
    else audioRef.current?.pause();
    setIsPlaying(false);
    setRadioContinuationPhase(retryable ? "retry_required" : "failed");
    const presented = isBilibiliError(error) ? presentBilibiliError(error) : null;
    setRecommendationNotice(appNotice(
      retryable ? "warning" : "error",
      retryable
        ? {
            title: "猜你喜欢已暂停",
            detail: "下一首音频解析请求已自动重试 2 次，仍未成功。",
            action: "网络恢复后点击“手动重试下一首”；仍会使用同一首候选。",
          }
        : {
            title: "猜你喜欢无法继续",
            detail: presented?.detail ?? "推荐候选或音频准备结果不符合当前客户端合同。",
            action: presented?.action ?? "停止重试；更新 Amadeus 或刷新推荐池后再试。",
          },
    ));
  };

  const advanceRadio = async (options: {
    readonly userInitiated: boolean;
    readonly manualRetry: boolean;
  }) => {
    if (radioAdvanceInFlightRef.current) return;
    const controller = radioPreparationControllerRef.current;
    if (!controller) return;
    radioAdvanceInFlightRef.current = true;
    try {
      if (nativePlaybackAvailableRef.current) {
        if (options.userInitiated && playbackSource === "radio") {
          const trackId = recommendationTrackId(currentTrack);
          if (trackId) recordRecommendationBehavior(() => recommendationBehavior.recordSkip(trackId));
        }
        const candidate = recommendations.nextRadio().track;
        if (!candidate) {
          pauseRadioContinuation(false);
          return;
        }
        setRecommendationNotice(null);
        setRadioContinuationPhase("idle");
        await playLibraryTrack(libraryTrackToTrack(candidate, 0), "radio");
        return;
      }
      setRadioContinuationPhase("prefetching");
      if (options.userInitiated && playbackSource === "radio") {
        const trackId = recommendationTrackId(currentTrack);
        if (trackId) {
          recordRecommendationBehavior(() =>
            recommendationBehavior.recordSkip(trackId),
          );
        }
      }

      const result = options.manualRetry
        ? await controller.retryPaused()
        : await controller.prepareNext(radioPreparationRequest());
      if (result.kind === "cancelled") return;
      if (result.kind === "paused") {
        pauseRadioContinuation(true, result.error);
        return;
      }
      if (result.kind === "failed") {
        pauseRadioContinuation(false, result.error);
        return;
      }
      if (result.kind === "unavailable" || result.kind === "not_paused") {
        pauseRadioContinuation(false);
        return;
      }

      const prepared = controller.takePrepared();
      if (!prepared) return;
      setRecommendationNotice(null);
      setRadioContinuationPhase("idle");
      const played = await commitPreparedRadioTrack(
        prepared.track,
        prepared.prepared,
      );
      if (played) void prefetchNextRadio();
    } finally {
      radioAdvanceInFlightRef.current = false;
    }
  };

  const playTrackFromLocalPlaylist = async (
    playlistId: string,
    track: Track,
  ) => {
    if (!track.libraryTrack) return;
    try {
      const queue = buildLocalPlaylistPlayerQueue(
        musicLibrary.state.aggregate,
        { playlistId, currentTrackId: track.libraryTrack.id },
      );
      setLocalPlaylistQueue(null);
      const played = await playLibraryTrack(track, "local_playlist");
      if (played) setLocalPlaylistQueue(queue);
    } catch (error) {
      setPlaybackPhase("error");
      setPlaybackError({
        title: "无法建立本地歌单队列",
        detail: error instanceof Error ? error.message : "歌单条目无法解析。",
        action: "重新读取同步目录后再试。",
      });
    }
  };

  const playLocalQueueSelection = async (
    queue: LocalPlaylistPlayerQueue,
    selectedTrackId: string | null,
    nextState: LocalPlaylistPlayerQueue["state"],
  ) => {
    if (!selectedTrackId) return;
    const selectedTrack = musicLibrary.state.aggregate.tracks.find(
      ({ id }) => id === selectedTrackId,
    ) ?? queue.tracksById.get(selectedTrackId);
    if (!selectedTrack) {
      setPlaybackError({
        title: "队列曲目不存在",
        detail: "当前歌单队列引用了一首本地音乐库中不存在的曲目。",
        action: "重新读取同步目录后再试。",
      });
      return;
    }
    const played = await playLibraryTrack(
      libraryTrackToTrack(selectedTrack, nextState.currentIndex),
      "local_playlist",
    );
    if (played) setLocalPlaylistQueue({ ...queue, state: nextState });
  };

  const moveLocalPlaylistTrack = (
    queue: LocalPlaylistPlayerQueue,
    direction: -1 | 1,
    userInitiated: boolean,
  ) => {
    const state = setPlaybackMode(
      queue.state,
      playMode === "shuffle"
        ? "shuffle"
        : playMode === "repeat"
          ? "repeat-one"
          : "order",
    );
    const selection = direction === -1
      ? selectPreviousTrack(state)
      : selectNextTrack(state, secureQueueRandomSource);
    if (!selection.selectedTrackId) return;
    if (userInitiated) {
      const trackId = recommendationTrackId(currentTrack);
      if (trackId) {
        recordRecommendationBehavior(() =>
          recommendationBehavior.recordSkip(trackId),
        );
      }
    }
    void (async () => {
      if (direction === 1 && selection.selectedTrackId) {
        const selectedTrack = musicLibrary.state.aggregate.tracks.find(
          ({ id }) => id === selection.selectedTrackId,
        ) ?? queue.tracksById.get(selection.selectedTrackId);
        const key = selectedTrack
          ? nativeTrackKey(libraryTrackToTrack(selectedTrack, selection.state.currentIndex))
          : null;
        if (key && await advancePreparedNativeTrack(key)) return;
      }
      await playLocalQueueSelection(queue, selection.selectedTrackId, selection.state);
    })();
  };

  const playNextRadio = async (userInitiated = true) => {
    await advanceRadio({ userInitiated, manualRetry: false });
  };

  const retryRadioContinuation = async () => {
    await advanceRadio({ userInitiated: false, manualRetry: true });
  };

  const startRadio = () => {
    navigateTo("radio");
    void playNextRadio(false);
  };

  useEffect(() => {
    radioPreparationControllerRef.current?.cancel();
    setRadioContinuationPhase("idle");
    if (
      playbackSource === "radio" &&
      currentTrack.origin === "bilibili" &&
      (recommendations.state.phase === "success" ||
        recommendations.state.phase === "partial")
    ) {
      void prefetchNextRadio();
    }
  }, [recommendationObservedAt, recommendations.state.phase]);

  const reduceRecommendationForTrack = async (
    track: Track,
    context: "daily" | "radio",
  ) => {
    if (
      track.origin !== "bilibili" ||
      !track.libraryTrack
    ) {
      return;
    }
    try {
      const mutation = await musicLibrary.blockSourceForRecommendations(
        track.libraryTrack,
      );
      if (!mutation.blocked) return;
      recordRecommendationBehavior(() =>
        recommendationBehavior.recordBlock(mutation.trackId),
      );
      if (context === "daily") {
        setUndoableRecommendationTrackIds((current) => new Set([...current, mutation.trackId]));
      }
      if (context === "radio") {
        pendingRadioAdvanceAfterBlockRef.current = mutation.trackId;
        setRecommendationUndoToast(track);
        if (recommendationUndoTimerRef.current !== null) {
          window.clearTimeout(recommendationUndoTimerRef.current);
        }
        recommendationUndoTimerRef.current = window.setTimeout(() => {
          setRecommendationUndoToast(null);
          recommendationUndoTimerRef.current = null;
        }, 6_000);
      }
      if (
        context === "daily" &&
        playbackSource === "daily" &&
        recommendationTrackId(currentTrack) === mutation.trackId
      ) {
        settleCurrentPlayback();
        audioRef.current?.pause();
        setIsPlaying(false);
        const queue = libraryPlaybackQueue;
        if (queue) {
          const state = setPlaybackMode(
            queue.state,
            playMode === "shuffle" ? "shuffle" : "order",
          );
          const selection = advanceAfterNaturalEnd(state, {
            randomSource: secureQueueRandomSource,
            isTrackPlayable: (trackId) => {
              const candidate = queue.tracksById.get(trackId);
              const candidateRecommendationId = candidate
                ? recommendationTrackId(candidate)
                : null;
              return Boolean(
                candidateRecommendationId &&
                candidateRecommendationId !== mutation.trackId &&
                !blockedRecommendationTrackIds.has(candidateRecommendationId),
              );
            },
          });
          if (selection.selectedTrackId) {
            void playFiniteLibraryQueueSelection(
              queue,
              selection.selectedTrackId,
              selection.state,
            );
          } else {
            currentTrackRef.current = idleTrack;
            setCurrentTrack(idleTrack);
            setPlaybackSource("standard");
            setLibraryPlaybackQueue(null);
            playbackPhaseRef.current = "idle";
            setPlaybackPhase("idle");
          }
        } else {
          currentTrackRef.current = idleTrack;
          setCurrentTrack(idleTrack);
          setPlaybackSource("standard");
          playbackPhaseRef.current = "idle";
          setPlaybackPhase("idle");
        }
      }
      setRecommendationNotice(null);
    } catch {
      setRecommendationNotice(appNotice("error", {
        title: "没有减少这首歌的推荐",
        detail: "本地同步目录没有接受这次推荐设置更新。",
        action:
          musicLibrary.state.phase === "unconfigured"
            ? "请先选择同步目录。"
            : "检查同步目录后重试。",
      }));
    }
  };

  const undoRecommendationForTrack = async (track: Track) => {
    const trackId = recommendationTrackId(track);
    if (!trackId) return;
    try {
      await musicLibrary.unblockTrackForRecommendations(trackId);
      setUndoableRecommendationTrackIds((current) => {
        const next = new Set(current);
        next.delete(trackId);
        return next;
      });
      if (recommendationTrackId(recommendationUndoToast ?? idleTrack) === trackId) {
        setRecommendationUndoToast(null);
        if (recommendationUndoTimerRef.current !== null) {
          window.clearTimeout(recommendationUndoTimerRef.current);
          recommendationUndoTimerRef.current = null;
        }
      }
      setRecommendationNotice(null);
    } catch {
      setRecommendationNotice(appNotice("error", {
        title: "没有撤销减少推荐",
        detail: "本地同步目录没有接受这次推荐设置更新。",
        action: "检查同步目录后重试。",
      }));
    }
  };

  const reduceCurrentRecommendation = () =>
    reduceRecommendationForTrack(currentTrack, "radio");

  useEffect(() => {
    const pendingTrackId = pendingRadioAdvanceAfterBlockRef.current;
    if (
      !pendingTrackId ||
      (recommendations.state.phase !== "success" &&
        recommendations.state.phase !== "partial")
    ) {
      return;
    }
    if (
      !musicLibrary.state.aggregate.recommendationBlocklist.blockedTrackIds.includes(
        pendingTrackId,
      )
    ) {
      return;
    }
    pendingRadioAdvanceAfterBlockRef.current = null;
    radioPreparationControllerRef.current?.cancel();
    setRadioContinuationPhase("idle");
    void playNextRadio(false);
  }, [
    musicLibrary.state.aggregate.recommendationBlocklist.blockedTrackIds,
    recommendations.state.phase,
  ]);

  const playVideoPartQueueSelection = async (
    queue: SearchVideoPartPlaybackQueue,
    selectedEntryId: string | null,
    state: PlayerQueueState<string>,
    skipFailedEntries = false,
    attemptedEntryIds: ReadonlySet<string> = new Set(),
  ): Promise<boolean> => {
    if (!selectedEntryId) return false;
    const entry = queue.entries.find(({ id }) => id === selectedEntryId);
    if (!entry) return false;
    const played = await playBilibiliVideoPage(entry.video, entry.page, [], {
      videoPartQueue: { entries: queue.entries, state, label: queue.label },
    });
    if (played || !skipFailedEntries) return played;

    const attempted = new Set(attemptedEntryIds);
    attempted.add(selectedEntryId);
    if (videoPartAutoSkipShouldStop(attempted.size)) {
      setVideoPartAutoSkipWaiting(false);
      setLibraryNotice(appNotice("warning", {
        title: "已停止自动跳过",
        detail: `连续 ${VIDEO_PART_AUTO_SKIP_LIMIT} 首分 P 播放失败，没有继续请求后面的歌曲。`,
        action: "失败条目仍保留在播放列表中；请稍后手动重试。",
      }));
      return false;
    }
    const next = advanceAfterNaturalEnd(state, {
      randomSource: secureQueueRandomSource,
      isTrackPlayable: (trackId) => !attempted.has(trackId),
    });
    if (!next.selectedTrackId) {
      setVideoPartAutoSkipWaiting(false);
      setLibraryNotice(appNotice("warning", {
        title: "播放列表已停止",
        detail: `已跳过 ${attempted.size} 首暂时无法播放的分 P，后面没有可继续播放的歌曲。`,
        action: "失败条目仍保留在播放列表中，可稍后手动重试。",
      }));
      return false;
    }
    setLibraryNotice(appNotice("info", {
      title: "已跳过不可播放的分 P",
      detail: `已跳过 ${attempted.size} 首播放失败的分 P，3 秒后尝试下一首。`,
      action: "点击暂停可停止自动跳过；失败条目仍保留在播放列表中。",
    }));
    setPlaybackError(null);
    playbackPhaseRef.current = "idle";
    setPlaybackPhase("idle");
    setVideoPartAutoSkipWaiting(true);
    const shouldContinue = await videoPartAutoSkipControllerRef.current.wait();
    setVideoPartAutoSkipWaiting(videoPartAutoSkipControllerRef.current.isWaiting);
    if (!shouldContinue) return false;
    return playVideoPartQueueSelection(
      queue,
      next.selectedTrackId,
      next.state,
      true,
      attempted,
    );
  };

  const commitNativePreparedTrack = (
    track: Track,
    source: PlaybackSource,
    commitQueue: () => void,
  ) => {
    invalidateAudioRecoveryGeneration();
    commitQueue();
    currentTrackRef.current = track;
    setCurrentTrack(track);
    setPlaybackSource(source);
    const nextTime = {
      currentSeconds: 0,
      durationSeconds: (durationTextMillis(track.duration) ?? 0) / 1_000,
    };
    playbackTimeRef.current = nextTime;
    setPlaybackTime(nextTime);
    playbackPhaseRef.current = "resolving";
    setPlaybackPhase("resolving");
    setPlaybackError(null);
    setIsPlaying(false);
    beginListeningPlaybackRef.current(track, 0);
    const trackId = recommendationTrackId(track);
    if (trackId) beginPlaybackBehaviorSession(trackId);
  };

  const nextNativePreparationCandidate = async (): Promise<{
    readonly track: Track;
    readonly source: PlaybackSource;
    readonly commitQueue: () => void;
  } | null> => {
    if (playbackSource === "search" && realQueueState) {
      const state = setPlaybackMode(realQueueState, playerQueueMode(playMode));
      const selection = selectNextTrack(state, secureQueueRandomSource);
      const video = realQueue.find(({ bvid }) => bvid === selection.selectedTrackId);
      if (!video) return null;
      const pages = await bilibiliBridge.getVideoPages({ bvid: video.bvid });
      if (pages.pages.length !== 1) return null;
      const page = pages.pages[0];
      const librarySource = sourceFromVideoPage(video, page);
      const track: Track = {
        ...videoToTrack(video, Math.max(page.page - 1, 0)),
        id: `bilibili:${librarySource.bvid}:${librarySource.cid}`,
        title: composeBilibiliTrackTitle(video.title, page.part, page.page),
        duration: formatDuration(page.durationSeconds),
        source: `${video.bvid} · P${page.page}`,
        cid: librarySource.cid,
        librarySource,
        recommendationTrackId: musicLibrary.trackIdForSource(librarySource) ?? recommendationTrackIdForSource(librarySource),
      };
      return {
        track,
        source: "search",
        commitQueue: () => setRealQueueState(selection.state),
      };
    }
    if (playbackSource === "radio") {
      const candidate = recommendations.nextRadio().track;
      if (!candidate) return null;
      return {
        track: libraryTrackToTrack(candidate, 0),
        source: "radio",
        commitQueue: () => {
          setRadioContinuationPhase("idle");
          setRecommendationNotice(null);
          setLocalPlaylistQueue(null);
          setLibraryPlaybackQueue(null);
          setRealQueue([]);
          setRealQueueState(null);
          setVideoPartQueue(null);
        },
      };
    }
    if (playbackSource === "video_parts" && videoPartQueue) {
      const state = setPlaybackMode(videoPartQueue.state, playerQueueMode(playMode));
      const selection = selectNextTrack(state, secureQueueRandomSource);
      const entry = videoPartQueue.entries.find(({ id }) => id === selection.selectedTrackId);
      if (!entry) return null;
      const librarySource = sourceFromVideoPage(entry.video, entry.page);
      const track: Track = {
        ...videoToTrack(entry.video, Math.max(entry.page.page - 1, 0)),
        id: `bilibili:${librarySource.bvid}:${librarySource.cid}`,
        title: composeBilibiliTrackTitle(entry.video.title, entry.page.part, entry.page.page),
        duration: formatDuration(entry.page.durationSeconds),
        source: `${entry.video.bvid} · P${entry.page.page}`,
        cid: librarySource.cid,
        librarySource,
        recommendationTrackId: musicLibrary.trackIdForSource(librarySource) ?? recommendationTrackIdForSource(librarySource),
      };
      return {
        track,
        source: "video_parts",
        commitQueue: () => setVideoPartQueue({ ...videoPartQueue, state: selection.state }),
      };
    }
    if (playbackSource === "local_playlist" && localPlaylistQueue) {
      const state = setPlaybackMode(
        localPlaylistQueue.state,
        playMode === "shuffle" ? "shuffle" : playMode === "repeat" ? "repeat-one" : "order",
      );
      const selection = selectNextTrack(state, secureQueueRandomSource);
      const libraryTrack = selection.selectedTrackId
        ? musicLibrary.state.aggregate.tracks.find(({ id }) => id === selection.selectedTrackId)
          ?? localPlaylistQueue.tracksById.get(selection.selectedTrackId)
        : null;
      if (!libraryTrack) return null;
      return {
        track: libraryTrackToTrack(libraryTrack, selection.state.currentIndex),
        source: "local_playlist",
        commitQueue: () => setLocalPlaylistQueue({ ...localPlaylistQueue, state: selection.state }),
      };
    }
    if ((playbackSource === "daily" || playbackSource === "discovery") && libraryPlaybackQueue) {
      const state = setPlaybackMode(libraryPlaybackQueue.state, playerQueueMode(playMode));
      const selection = advanceAfterNaturalEnd(state, {
        randomSource: secureQueueRandomSource,
        isTrackPlayable: (trackId) => {
          if (playbackSource !== "daily") return true;
          const candidate = libraryPlaybackQueue.tracksById.get(trackId);
          const recommendationId = candidate ? recommendationTrackId(candidate) : null;
          return Boolean(recommendationId && !blockedRecommendationTrackIds.has(recommendationId));
        },
      });
      const track = selection.selectedTrackId
        ? libraryPlaybackQueue.tracksById.get(selection.selectedTrackId)
        : null;
      if (!track) return null;
      return {
        track,
        source: playbackSource,
        commitQueue: () => setLibraryPlaybackQueue({ ...libraryPlaybackQueue, state: selection.state }),
      };
    }
    return null;
  };

  useEffect(() => {
    if (!nativePlaybackActiveRef.current || !isPlaying || playbackPhase !== "ready") return;
    const generation = ++nativePreparationGenerationRef.current;
    void nextNativePreparationCandidate().then(async (candidate) => {
      if (generation !== nativePreparationGenerationRef.current) return;
      const trackKey = candidate ? nativeTrackKey(candidate.track) : null;
      if (!candidate || !trackKey || !candidate.track.bvid || !candidate.track.cid) {
        nativePreparedUiTransitionRef.current = null;
        await nativePlaybackCoordinatorRef.current!.cancelPrepared();
        return;
      }
      const cid = Number(candidate.track.cid);
      if (!Number.isSafeInteger(cid) || cid <= 0) return;
      const transition: NativePreparedUiTransition = {
        trackKey,
        streamSessionId: null,
        commit: () => commitNativePreparedTrack(candidate.track, candidate.source, candidate.commitQueue),
      };
      nativePreparedUiTransitionRef.current = transition;
      const result = await nativePlaybackCoordinatorRef.current!.prepareNext({
        trackKey,
        bvid: candidate.track.bvid,
        cid,
        qualityPreference: audioQualityValueRef.current,
      });
      if (
        generation !== nativePreparationGenerationRef.current ||
        nativePreparedUiTransitionRef.current !== transition
      ) return;
      if (result.kind === "prepared") transition.streamSessionId = result.prepared.streamSessionId;
      else nativePreparedUiTransitionRef.current = null;
    }).catch(() => {
      if (generation === nativePreparationGenerationRef.current) {
        nativePreparedUiTransitionRef.current = null;
      }
    });
  }, [
    currentTrack.id,
    isPlaying,
    playbackPhase,
    playbackSource,
    playMode,
    videoPartQueue,
    realQueue,
    realQueueState,
    localPlaylistQueue,
    libraryPlaybackQueue,
    audioQualityPreference,
  ]);

  const advancePreparedNativeTrack = async (trackKey: string): Promise<boolean> => {
    const transition = nativePreparedUiTransitionRef.current;
    const prepared = nativePlaybackCoordinatorRef.current!.snapshot().prepared;
    if (
      !nativePlaybackActiveRef.current ||
      !transition ||
      transition.trackKey !== trackKey ||
      !prepared ||
      prepared.trackKey !== trackKey ||
      prepared.readiness !== "ready"
    ) return false;
    settleCurrentPlayback();
    const result = await nativePlaybackCoordinatorRef.current!.advancePrepared();
    if (result.kind !== "advanced") return false;
    nativePreparedUiTransitionRef.current = null;
    nativeCommittedQualityTrackKeyRef.current = null;
    transition.commit();
    return true;
  };

  const moveTrack = (direction: -1 | 1, userInitiated = true) => {
    if (userInitiated && videoPartAutoSkipControllerRef.current.cancel()) {
      setVideoPartAutoSkipWaiting(false);
    }
    const preparedTransition = nativePreparedUiTransitionRef.current;
    if (
      direction === 1 &&
      preparedTransition &&
      nativePlaybackCoordinatorRef.current!.snapshot().prepared?.readiness === "ready"
    ) {
      if (userInitiated) {
        const trackId = recommendationTrackId(currentTrack);
        if (trackId) recordRecommendationBehavior(() => recommendationBehavior.recordSkip(trackId));
      }
      void advancePreparedNativeTrack(preparedTransition.trackKey);
      return;
    }
    if (playbackSource === "radio") {
      if (direction === 1) void playNextRadio(userInitiated);
      return;
    }
    if (playbackSource === "local_playlist" && localPlaylistQueue) {
      moveLocalPlaylistTrack(localPlaylistQueue, direction, userInitiated);
      return;
    }
    const recordManualSkip = () => {
      if (!userInitiated) return;
      const trackId = recommendationTrackId(currentTrack);
      if (trackId) recordRecommendationBehavior(() => recommendationBehavior.recordSkip(trackId));
    };
    if (playbackSource === "search" && realQueueState) {
      const state = setPlaybackMode(realQueueState, playerQueueMode(playMode));
      const selection = direction === -1
        ? selectPreviousTrack(state)
        : selectNextTrack(state, secureQueueRandomSource);
      const target = realQueue.find(({ bvid }) => bvid === selection.selectedTrackId);
      if (!target) return;
      settleCurrentPlayback();
      recordManualSkip();
      void prepareSearchVideoAction("play", target, realQueue, false, selection.state);
      return;
    }
    if (playbackSource === "video_parts" && videoPartQueue) {
      const state = setPlaybackMode(videoPartQueue.state, playerQueueMode(playMode));
      const selection = direction === -1
        ? selectPreviousTrack(state)
        : selectNextTrack(state, secureQueueRandomSource);
      if (!selection.selectedTrackId) return;
      settleCurrentPlayback();
      recordManualSkip();
      void (async () => {
        const entry = videoPartQueue.entries.find(({ id }) => id === selection.selectedTrackId);
        const key = entry ? `bilibili:${entry.video.bvid}:${entry.page.cid}` : null;
        if (direction === 1 && key && await advancePreparedNativeTrack(key)) return;
        await playVideoPartQueueSelection(
          videoPartQueue,
          selection.selectedTrackId,
          selection.state,
          true,
        );
      })();
      return;
    }
    if ((playbackSource === "daily" || playbackSource === "discovery") && libraryPlaybackQueue) {
      const state = setPlaybackMode(libraryPlaybackQueue.state, playerQueueMode(playMode));
      const selection = playbackSource === "daily"
        ? selectManualPlayableTrack(state, direction, {
            randomSource: secureQueueRandomSource,
            isTrackPlayable: (trackId) => {
              const candidate = libraryPlaybackQueue.tracksById.get(trackId);
              const recommendationId = candidate ? recommendationTrackId(candidate) : null;
              return Boolean(
                recommendationId &&
                !blockedRecommendationTrackIds.has(recommendationId),
              );
            },
          })
        : direction === -1
          ? selectPreviousTrack(state)
          : selectNextTrack(state, secureQueueRandomSource);
      if (!selection.selectedTrackId) return;
      settleCurrentPlayback();
      recordManualSkip();
      void (async () => {
        const candidate = libraryPlaybackQueue.tracksById.get(selection.selectedTrackId!);
        const key = candidate ? nativeTrackKey(candidate) : null;
        if (direction === 1 && key && await advancePreparedNativeTrack(key)) return;
        await playFiniteLibraryQueueSelection(libraryPlaybackQueue, selection.selectedTrackId, selection.state);
      })();
    }
  };

  nativePlaybackEndedHandlerRef.current = () => moveTrack(1, false);

  const playExplicitly = async () => {
    if (nativePlaybackActiveRef.current && currentTrack.origin === "bilibili") {
      try {
        await nativePlaybackBridge.play();
      } catch {
        playbackPhaseRef.current = "error";
        setPlaybackPhase("error");
        setPlaybackError({
          title: "无法继续播放",
          detail: "系统播放器没有接受继续播放请求。",
          action: "请重新选择当前歌曲。",
        });
      }
      return;
    }
    const audio = audioRef.current;
    if (currentTrack.origin !== "bilibili" || !audio?.src) {
      return;
    }
    if (!audio.paused) return;
    try {
      await audio.play();
      const trackId = recommendationTrackId(currentTrack);
      const session = playbackBehaviorSessionRef.current;
      if (trackId && (!session || session.endedHandled)) {
        beginPlaybackBehaviorSession(trackId);
      }
    } catch {
      setPlaybackPhase("error");
      setPlaybackError(presentAudioElementError());
    }
  };

  const pauseExplicitly = () => {
    if (videoPartAutoSkipControllerRef.current.cancel()) {
      setVideoPartAutoSkipWaiting(false);
      playbackPhaseRef.current = "idle";
      setPlaybackPhase("idle");
      setLibraryNotice(appNotice("info", {
        title: "已停止自动跳过",
        detail: "已按暂停操作取消后续歌曲请求。",
        action: "可稍后从播放列表中手动选择歌曲重试。",
      }));
    }
    if (nativePlaybackActiveRef.current && currentTrack.origin === "bilibili") {
      settleCurrentPlayback();
      void nativePlaybackBridge.pause().catch(() => {
        setPlaybackError({
          title: "无法暂停播放",
          detail: "系统播放器没有接受暂停请求。",
          action: "请重新选择当前歌曲。",
        });
      });
      return;
    }
    const audio = audioRef.current;
    if (currentTrack.origin !== "bilibili" || !audio?.src) {
      if (isPlaying) setIsPlaying(false);
      return;
    }
    if (audio.paused) return;
    settleCurrentPlayback();
    audio.pause();
  };

  const togglePlayback = async () => {
    if (videoPartAutoSkipWaiting) {
      pauseExplicitly();
      return;
    }
    if (nativePlaybackActiveRef.current) {
      if (isPlaying) pauseExplicitly();
      else await playExplicitly();
      return;
    }
    const audio = audioRef.current;
    const currentlyPlaying =
      currentTrack.origin === "bilibili" && audio?.src
        ? !audio.paused
        : isPlaying;
    if (currentlyPlaying) pauseExplicitly();
    else await playExplicitly();
  };

  systemControlPortRef.current = {
    previousTrack: () => moveTrack(-1),
    play: playExplicitly,
    pause: pauseExplicitly,
    togglePlayback,
    nextTrack: () => moveTrack(1),
  };

  audioEndedHandlerRef.current = () => {
    const audio = audioRef.current;
    if (!audio) return;

    const trackId = recommendationTrackId(currentTrack);
    const session = playbackBehaviorSessionRef.current;
    let recordedNaturalEnd = false;
    if (currentTrack.origin === "bilibili") {
      if (
        !trackId ||
        !session ||
        session.trackId !== trackId ||
        session.endedHandled ||
        !audio.ended
      ) {
        return;
      }
      settleCurrentPlayback();
      session.endedHandled = true;
      recordedNaturalEnd = true;
      recordRecommendationBehavior(() =>
        recommendationBehavior.recordComplete(trackId),
      );
    }

    if (playMode === "repeat" && playbackSource !== "radio") {
      if (currentTrack.origin !== "bilibili") {
        setIsPlaying(false);
        return;
      }
      if (trackId && recordedNaturalEnd) {
        recordRecommendationBehavior(() =>
          recommendationBehavior.recordReplay(trackId),
        );
      }
      void audio.play()
        .then(() => {
          if (trackId) beginPlaybackBehaviorSession(trackId);
        })
        .catch(() => {
          setIsPlaying(false);
          setPlaybackPhase("error");
          setPlaybackError(presentAudioElementError());
        });
      return;
    }

    setIsPlaying(false);
    if (playbackSource === "radio") {
      void playNextRadio(false);
      return;
    }
    if (playbackSource === "local_playlist" && localPlaylistQueue) {
      try {
        const state = setPlaybackMode(
          localPlaylistQueue.state,
          playMode === "shuffle" ? "shuffle" : "order",
        );
        const selection = advanceLocalPlaylistAfterNaturalEnd(
          { ...localPlaylistQueue, state },
          secureQueueRandomSource,
        );
        if (selection.skippedTracks.length) {
          setLibraryNotice(appNotice("info", {
            title: "已跳过不可用歌曲",
            detail: `自动续播跳过了 ${selection.skippedTracks.length} 首已确认不可用的歌曲。`,
            action: "歌曲仍保留在歌单中，可稍后手动匹配新音源。",
          }));
        }
        void playLocalQueueSelection(
          localPlaylistQueue,
          selection.selectedTrackId,
          selection.state,
        );
      } catch (error) {
        setPlaybackError({
          title: "无法继续本地歌单播放",
          detail: error instanceof Error ? error.message : "本地队列选择失败。",
          action: "重新选择歌单中的歌曲后再试。",
        });
      }
      return;
    }
    if (playbackSource === "search" && realQueueState) {
      const state = setPlaybackMode(realQueueState, playerQueueMode(playMode));
      const selection = advanceAfterNaturalEnd(state, {
        randomSource: secureQueueRandomSource,
        isTrackPlayable: () => true,
      });
      const target = realQueue.find(({ bvid }) => bvid === selection.selectedTrackId);
      if (target) void prepareSearchVideoAction("play", target, realQueue, false, selection.state);
      return;
    }
    if (playbackSource === "video_parts" && videoPartQueue) {
      const state = setPlaybackMode(videoPartQueue.state, playerQueueMode(playMode));
      const selection = advanceAfterNaturalEnd(state, {
        randomSource: secureQueueRandomSource,
        isTrackPlayable: () => true,
      });
      void playVideoPartQueueSelection(
        videoPartQueue,
        selection.selectedTrackId,
        selection.state,
        true,
      );
      return;
    }
    if ((playbackSource === "daily" || playbackSource === "discovery") && libraryPlaybackQueue) {
      const state = setPlaybackMode(libraryPlaybackQueue.state, playerQueueMode(playMode));
      const selection = advanceAfterNaturalEnd(state, {
        randomSource: secureQueueRandomSource,
        isTrackPlayable: (trackId) => {
          const candidate = libraryPlaybackQueue.tracksById.get(trackId);
          if (candidate?.libraryTrack?.availability === "unavailable") return false;
          if (playbackSource !== "daily") return true;
          const recommendationId = candidate ? recommendationTrackId(candidate) : null;
          return Boolean(
            recommendationId &&
            !blockedRecommendationTrackIds.has(recommendationId),
          );
        },
      });
      if (selection.skippedTrackIds.length) {
        setLibraryNotice(appNotice("info", {
          title: "已跳过不可用歌曲",
          detail: `自动续播跳过了 ${selection.skippedTrackIds.length} 首已确认不可用的歌曲。`,
          action: "歌曲仍保留，可手动点击并检查或匹配新音源。",
        }));
      }
      void playFiniteLibraryQueueSelection(libraryPlaybackQueue, selection.selectedTrackId, selection.state);
      return;
    }

  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const query = searchQuery.normalize("NFKC").trim();
    if (!query) return;
    setSearchQuery(query);
    setSearchHistory(searchHistoryStoreRef.current!.record(query));
    navigateTo("search");
    void bilibiliSearch.search(
      query,
      searchType === "uploader" ? "uploader" : "video",
      1,
    );
  };

  const searchFromHistory = (query: string) => {
    setSearchQuery(query);
    setSearchHistory(searchHistoryStoreRef.current!.record(query));
    void bilibiliSearch.search(query, searchType === "uploader" ? "uploader" : "video", 1);
  };

  const changeSearchType = (type: SearchViewType) => {
    const previousType = searchType;
    setSearchType(type);
    const query = searchQuery.trim();
    if (!query) return;
    if (type === "uploader" && previousType !== "uploader") {
      void bilibiliSearch.search(query, "uploader", 1);
    } else if (type !== "uploader" && previousType === "uploader") {
      void bilibiliSearch.search(query, "video", 1);
    }
  };

  const openLogin = () => {
    if (showLogin) {
      setShowLogin(false);
      return;
    }
    setShowLogin(true);
    if (
      bilibiliAuth.authStatus.state === "signed_out" ||
      bilibiliAuth.authStatus.state === "needs_relogin"
    ) {
      void qrLogin.start();
    }
  };

  const logoutBilibili = async () => {
    try {
      await bilibiliAuth.logout();
      qrLogin.reset();
      setShowLogin(false);
    } catch {
      // The auth hook retains a typed failure for the popover and source pages.
    }
  };

  const renderLoginPopover = () => {
    const { state } = qrLogin;

    if (bilibiliAuthenticated) {
      if (authStatusError) {
        return <div className="login-state" role="alert"><span className="state-symbol">!</span><strong>{authStatusError.title}</strong><p>{authStatusError.detail}</p><small>{authStatusError.action}</small><button className="secondary-button" onClick={() => void bilibiliAuth.refreshAuthStatus().catch(() => undefined)}>重新检查状态</button><button className="text-button" onClick={() => void logoutBilibili()}>重试退出</button></div>;
      }
      const profile = accountProfile.phase === "success" ? accountProfile.profile : null;
      const avatarUrl = profile ? trustedBilibiliImageUrl(profile.avatarUrl) : null;
      return (
        <div className="login-state login-success" aria-live="polite">
          {avatarUrl ? <img className="account-profile-avatar" src={avatarUrl} alt="" /> : <span className="success-mark">✓</span>}
          <strong>{profile?.name ?? "已连接 B 站账号"}</strong>
          {profile ? <p>UID {profile.mid}</p> : accountProfile.phase === "loading" ? <p>正在读取账号名称和 UID…</p> : <p>账号资料暂时不可用，登录凭据仍由本机系统安全保存。</p>}
          {profile ? <button className="secondary-button" onClick={() => openUploaderSpace({ mid: profile.mid, name: profile.name, avatarUrl: profile.avatarUrl })}>打开我的个人主页</button> : null}
          <button className="text-button" onClick={() => void logoutBilibili()} disabled={bilibiliAuth.pendingOperation === "logout"}>{bilibiliAuth.pendingOperation === "logout" ? "正在退出…" : "退出登录"}</button>
        </div>
      );
    }
    if (
      bilibiliAuth.authStatus.state === "restoring" &&
      !authStatusError &&
      state.phase === "idle"
    ) {
      return <div className="login-state" aria-live="polite"><span className="state-spinner" /><strong>正在恢复登录状态</strong></div>;
    }
    if (state.phase === "creating") {
      return <div className="login-state" aria-live="polite"><span className="state-spinner" /><strong>正在生成二维码</strong><p>二维码会在本机生成，不经过外部图片服务。</p></div>;
    }
    if (state.phase === "waiting" && state.qrDataUrl) {
      return (
        <div className="login-state" aria-live="polite">
          <img className="qr-image" src={state.qrDataUrl} alt="B 站扫码登录二维码" />
          <strong>{state.status === "waiting_for_confirmation" ? "请在手机上确认" : "连接 B 站账号"}</strong>
          <p>{state.message}</p>
        </div>
      );
    }
    if (state.phase === "authenticated") {
      if (authStatusError) {
        return <div className="login-state" role="alert"><span className="state-symbol">!</span><strong>{authStatusError.title}</strong><p>{authStatusError.detail}</p><small>{authStatusError.action}</small><button className="secondary-button" onClick={() => void bilibiliAuth.refreshAfterQrLogin().catch(() => undefined)}>重新确认</button><button className="text-button" onClick={() => void qrLogin.start()}>重新扫码</button></div>;
      }
      if (bilibiliAuth.authStatus.state === "credential_unavailable") {
        return <div className="login-state" role="alert"><span className="state-symbol">!</span><strong>登录凭据没有安全保存</strong><p>系统凭据存储不可用，Amadeus 没有改用明文保存。</p><button className="secondary-button" onClick={() => void bilibiliAuth.refreshAuthStatus().catch(() => undefined)}>重新检查</button></div>;
      }
      if (
        bilibiliAuth.authStatus.state === "signed_out" ||
        bilibiliAuth.authStatus.state === "needs_relogin"
      ) {
        return <div className="login-state" role="alert"><span className="state-symbol">!</span><strong>登录状态没有生效</strong><p>本机状态检查仍要求重新登录。</p><button className="secondary-button" onClick={() => void qrLogin.start()}>重新扫码</button></div>;
      }
      return <div className="login-state" aria-live="polite"><span className="state-spinner" /><strong>正在确认登录状态</strong><p>等待本机安全凭据存储完成恢复检查。</p></div>;
    }
    if (state.phase === "expired") {
      return <div className="login-state" role="alert"><span className="state-symbol">!</span><strong>二维码已过期</strong><p>{state.message}</p><button className="secondary-button" onClick={() => void qrLogin.start()}>生成新二维码</button></div>;
    }
    if (state.phase === "error" && state.error) {
      return <div className="login-state" role="alert"><span className="state-symbol">!</span><strong>{state.error.title}</strong><p>{state.error.detail}</p><small>{state.error.action}</small><button className="secondary-button" onClick={() => void qrLogin.start()}>重试</button></div>;
    }
    if (authStatusError) {
      return <div className="login-state" role="alert"><span className="state-symbol">!</span><strong>{authStatusError.title}</strong><p>{authStatusError.detail}</p><small>{authStatusError.action}</small><button className="secondary-button" onClick={() => void bilibiliAuth.refreshAuthStatus().catch(() => undefined)}>重试状态检查</button><button className="text-button" onClick={() => void qrLogin.start()}>重新扫码</button></div>;
    }
    if (bilibiliAuth.authStatus.state === "credential_unavailable") {
      return <div className="login-state" role="alert"><span className="state-symbol">!</span><strong>系统凭据存储不可用</strong><p>Amadeus 不会改用明文保存 B 站账号凭据。</p><small>请恢复系统凭据存储权限后重新检查。</small><button className="secondary-button" onClick={() => void bilibiliAuth.refreshAuthStatus().catch(() => undefined)}>重新检查</button></div>;
    }
    return <div className="login-state"><strong>连接 B 站账号</strong><p>使用哔哩哔哩客户端扫码登录。</p><button className="secondary-button" onClick={() => void qrLogin.start()}>生成二维码</button></div>;
  };

  const renderDiscovery = () => (
    <>
      <section className="hero-score" aria-labelledby="hero-title">
        <div className="hero-copy">
          <span className="eyebrow"><Icon name="spark" size={14} />今天的第一段旋律</span>
          <h1 id="hero-title">把收藏，<br />听成自己的电台。</h1>
          <p>从 B 站视频中取出声音，用你的歌单和每一次播放，慢慢写成只属于你的推荐。</p>
          <div className="hero-actions">
            <button className="primary-button" onClick={() => navigateTo("search")}><Icon name="search" size={17} />搜索歌曲</button>
          </div>
        </div>
        <div className="record-stage" aria-hidden="true">
          <div className="staff-lines" />
          <div className="record"><span>AΩM</span></div>
          <div className="needle"><i /></div>
          <span className="record-caption">NO. 08 · DAILY SCORE</span>
        </div>
      </section>

      <section className="content-section">
        <div className="section-heading">
          <div><span className="section-kicker">本地音乐 · 已导入</span><h2>你的音乐</h2></div>
        </div>
        {discoveryTracks.length ? (
          <div className="album-grid">
            {discoveryTracks.map((track, index) => (
              <article className="album-card" key={track.id}>
                <button className="cover-button" style={coverStyle(track.tone)} onClick={() => void playTrackFromFiniteLibraryQueue(track, "discovery", discoveryTracks)} aria-label={track.libraryTrack?.availability === "unavailable" ? `尝试播放不可用歌曲 ${track.title}` : `播放 ${track.title}`}>
                  <span className="cover-number">{String(index + 1).padStart(2, "0")}</span>
                  <span className="cover-mark">A</span>
                  <span className="cover-play"><Icon name="play" size={18} /></span>
                </button>
                <h3>{track.title}</h3><p>{track.artist}</p>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state"><Icon name="search" size={28} /><h2>本地音乐库还没有歌曲</h2><p>搜索 B 站歌曲并加入歌单后会在这里显示。</p><button className="secondary-button" onClick={() => navigateTo("search")}>去搜索</button></div>
        )}
      </section>

      <section className="content-section discovery-popular-section">
        <div className="section-heading"><div><span className="section-kicker">B 站音乐区 · 动态热门</span><h2>热门音乐 UP 主</h2></div>{musicDiscovery.phase === "error" ? <button className="text-button" onClick={() => void loadMusicDiscovery()}>重试<Icon name="refresh" size={15} /></button> : null}</div>
        {musicDiscovery.phase === "loading" ? <div className="discovery-inline-state" role="status"><span className="state-spinner" />正在读取音乐区热门内容</div> : null}
        {musicDiscovery.phase === "error" ? <div className="discovery-inline-state"><span className="state-symbol is-warning">!</span>热门内容暂时不可用</div> : null}
        {musicDiscovery.phase === "success" ? <div className="album-grid">{musicDiscovery.videos.map((video, index) => {
          const coverUrl = trustedBilibiliImageUrl(video.coverUrl);
          return <article className="album-card" key={video.bvid}>
            <button className="cover-button" style={coverStyle(toneForIndex(index))} onClick={() => void prepareSearchVideoAction("play", video, musicDiscovery.videos, false)} aria-label={`播放 ${video.title}`}>
              {coverUrl ? <img src={coverUrl} alt="" /> : null}
              <span className="cover-number">{String(index + 1).padStart(2, "0")}</span>
              {!coverUrl ? <span className="cover-mark">{video.title.slice(0, 1)}</span> : null}
              <span className="cover-play"><Icon name="play" size={18} /></span>
            </button>
            <h3>{video.title}</h3>
            <button className="discovery-uploader-button" onClick={() => openUploaderSpace({ mid: video.uploaderMid, name: video.uploaderName, avatarUrl: "" })}>{video.uploaderName}</button>
          </article>;
        })}</div> : null}
      </section>
    </>
  );

  const renderDaily = () => {
    const state = recommendations.state;
    const dateDay = String(recommendationDate.getDate()).padStart(2, "0");
    const dateMonth = recommendationDate
      .toLocaleString("en-US", { month: "short" })
      .toUpperCase();
    let content: ReactNode;
    if (state.phase === "loading") {
      content = <div className="empty-state" aria-live="polite"><span className="state-spinner" /><h2>正在准备今日推荐</h2></div>;
    } else if (state.phase === "cold_start") {
      content = <div className="empty-state"><Icon name="daily" size={28} /><h2>还没有足够的推荐种子</h2><p>先搜索并收藏一些歌曲。</p><button className="secondary-button" onClick={() => navigateTo("search")}>去搜索</button></div>;
    } else if (state.phase === "error") {
      content = <div className="actionable-state is-error" role="alert"><AppNoticeIcon level="error" /><div><strong>每日推荐暂时不可用</strong><p>{state.result.error.kind === "insufficient_candidates" ? `当前只有 ${state.result.error.actual} 首可用候选，暂时无法生成完整日推。` : "本次推荐没有生成完成。"}</p><small>检查网络后重试。</small></div><button className="secondary-button" onClick={() => void recommendations.refresh()}>重试</button></div>;
    } else {
      const stale =
        state.phase === "partial" &&
        state.result.daily.provenance.cacheState === "stale";
      content = <>{state.phase === "partial" && stale ? <div className="actionable-state is-warning" role="status"><AppNoticeIcon level="warning" /><div><strong>正在展示旧日推</strong><p>当前显示 {state.result.daily.provenance.localDateKey} 的推荐。</p><small>联网后可重新生成今天的推荐。</small></div><button className="secondary-button" onClick={() => void recommendations.refresh()}>重试</button></div> : null}<TrackTable tracks={dailyRecommendationTracks} onPlay={(track) => void playTrackFromFiniteLibraryQueue(track, "daily", dailyRecommendationTracks)} onOpenDetails={(track) => openTrackDetails(track, "daily")} liked={liked} onLike={toggleLike} onReduceRecommendation={(track) => void reduceRecommendationForTrack(track, "daily")} onUndoRecommendation={(track) => void undoRecommendationForTrack(track)} blockedRecommendationTrackIds={blockedRecommendationTrackIds} undoableRecommendationTrackIds={undoableRecommendationTrackIds} recommendationMutationDisabled={musicLibrary.state.phase === "saving"} onCheckAvailability={(track) => void recheckTrackAvailability(track)} onOpenSource={(track) => void openBilibiliSource(track)} onOpenContextMenu={openSongContextMenu} /></>;
    }
    return (
      <section className="page-section">
        <div className="page-title daily-title">
          <div className="date-tile"><strong>{dateDay}</strong><span>{dateMonth}</span></div>
          <div><h1>每日推荐</h1><p>{dailyRecommendationTracks.length} 首{dailyBlockedTrackCount ? ` · ${dailyBlockedTrackCount} 首已减少推荐` : ""}</p></div>
          {dailyPlayableTracks[0] ? <button className="primary-button page-play" onClick={() => void playTrackFromFiniteLibraryQueue(dailyPlayableTracks[0], "daily", dailyRecommendationTracks)}><Icon name="play" size={17} />播放第一首</button> : null}
        </div>
        {content}
      </section>
    );
  };

  const renderRadio = () => {
    const hasRadioTrack = playbackSource === "radio" && currentTrack.origin === "bilibili";
    const retryRequired = radioContinuationPhase === "retry_required";
    const currentRadioTrackId = recommendationTrackId(currentTrack);
    const currentTrackBlocked = Boolean(
      currentRadioTrackId && blockedRecommendationTrackIds.has(currentRadioTrackId),
    );
    return (
      <section className="page-section radio-page">
        <div className="radio-now">
          <div className="radio-disc" style={coverStyle(hasRadioTrack ? currentTrack.tone : "ink")}><span>AM</span><i /></div>
          <div className="radio-now-copy">
            <span className="live-label"><i />猜你喜欢</span>
            <h1>{hasRadioTrack ? currentTrack.title : "猜你喜欢电台尚未开始"}</h1>
            <p>{hasRadioTrack ? currentTrack.artist : "点击开始播放"}</p>
            <div className="radio-feedback">
              {hasRadioTrack ? <button className={liked.has(currentTrack.id) ? "secondary-button is-liked" : "secondary-button"} onClick={() => void toggleLike(currentTrack)}><Icon name="heart" size={17} />{liked.has(currentTrack.id) ? "本地已喜欢" : "加入本地喜欢"}</button> : <button className="secondary-button" onClick={startRadio}><Icon name="play" size={17} />开始电台</button>}
              {hasRadioTrack ? <button className="secondary-button" onClick={() => void reduceCurrentRecommendation()} disabled={currentTrackBlocked || musicLibrary.state.phase === "saving"}><span className="ban-mark">−</span>{currentTrackBlocked ? "已减少推荐" : "减少推荐"}</button> : null}
            </div>
          </div>
          <div className="signal-bars" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ height: `${18 + ((i * 17) % 52)}%` }} />)}</div>
        </div>
        <div className="radio-queue">
          <span className="section-kicker">逐首电台</span>
          <button onClick={() => void (retryRequired ? retryRadioContinuation() : playNextRadio())}><span>→</span><strong>{retryRequired ? "重试下一首" : hasRadioTrack ? "播放下一首" : "开始播放"}</strong><Icon name="play" size={15} /></button>
        </div>
      </section>
    );
  };

  const renderPendingSearchVideoAction = () => {
    const pending = pendingSearchVideoAction;
    if (!pending) return null;
    if (pending.kind === "play" && pending.pages.length > 1) return null;
    const selectedPage = pending.pages.find(({ cid }) => cid === pending.selectedCid);
    return (
      <div className="actionable-state is-action" aria-live="polite">
        <span className="state-symbol is-action">{pending.pages.length > 1 ? "P" : "+"}</span>
        <div>
          <strong>{pending.kind === "play" ? "选择要播放的分 P" : pending.kind === "toggle_like" ? "选择要加入我喜欢的分 P" : `将“${pending.video.title}”加入哪个歌单？`}</strong>
          {pending.pages.length > 1 ? <p>请选择分 P。</p> : null}
          {musicLibrary.state.phase === "unconfigured" && pending.kind !== "play" ? <small>请先选择音乐库位置。</small> : null}
        </div>
        <div>
          {pending.pages.length > 1 ? pending.pages.map((page) => <button key={page.cid} className="secondary-button" aria-pressed={pending.selectedCid === page.cid} onClick={() => setPendingSearchVideoAction((current) => current ? { ...current, selectedCid: page.cid } : current)}>P{page.page} · {page.part || "未命名分 P"}</button>) : null}
          {pending.kind === "add_to_playlist" ? musicLibrary.state.aggregate.library.playlists.map((playlist) => <button key={playlist.id} className="secondary-button" disabled={!selectedPage} onClick={() => selectedPage && void addSearchSourceToPlaylist(sourceFromVideoPage(pending.video, selectedPage), playlist.id)}>{playlist.name}</button>) : null}
          {pending.kind !== "add_to_playlist" ? <button className="primary-button" disabled={!selectedPage || playbackPhase === "resolving"} onClick={() => void confirmPendingSearchVideoAction()}>{pending.kind === "play" ? playbackPhase === "resolving" ? "正在准备音频…" : "播放所选分 P" : "更新我喜欢的音乐"}</button> : null}
          <button className="secondary-button" onClick={() => setPendingSearchVideoAction(null)}>取消</button>
        </div>
      </div>
    );
  };

  const renderVideoPartPlaybackPage = () => {
    const pending = pendingSearchVideoAction;
    if (!pending || pending.kind !== "play" || pending.pages.length <= 1) {
      return null;
    }
    return (
      <VideoPartSelectionDialog
        video={pending.video}
        pages={pending.pages}
        busyCid={pendingVideoPartPlayback}
        onPlayAll={() => void playPendingVideoParts("all")}
        onPlayPart={(page) => void playPendingVideoParts(page)}
        onClose={() => {
          if (pendingVideoPartPlayback === null) setPendingSearchVideoAction(null);
        }}
      />
    );
  };

  const renderSearch = () => {
    const state = bilibiliSearch.state;
    const visibleQuery = state.phase === "idle" ? searchQuery.trim() : state.query;
    const classified = videoSearchClassification.state;
    const classifiedAlbumViews = [
      ...classified.albums.map(albumViewFromClassified),
      ...classified.seasonContexts.flatMap((context) => {
        const album = albumViewsFromVideoContext(context).seasonAlbum;
        return album ? [album] : [];
      }),
    ].filter((album, index, all) => all.findIndex(({ id }) => id === album.id) === index);
    const songCount = state.phase === "success" && state.type === "video" ? classified.songs.length : null;
    const albumCount = state.phase === "success" && state.type === "video" ? classifiedAlbumViews.length : null;
    const uploaderCount = state.phase === "success" && state.type === "uploader" ? state.page.items.length : null;
    const renderSearchPagination = (
      type: BilibiliSearchType,
      query: string,
      page: number,
      totalPages: number,
    ) => (
      <div className="search-tabs" aria-label={type === "video" ? "视频搜索分页" : "UP 主搜索分页"}>
        <button disabled={page <= 1} onClick={() => void bilibiliSearch.search(query, type, page - 1)}>上一页</button>
        <span>第 {page} / {Math.max(1, totalPages)} 页</span>
        <button disabled={page >= totalPages} onClick={() => void bilibiliSearch.search(query, type, page + 1)}>下一页</button>
      </div>
    );

    const renderResults = () => {
      if (state.phase === "idle") {
        return searchHistory.length ? <section className="search-history" aria-labelledby="search-history-title"><div className="search-history-heading"><h2 id="search-history-title">最近搜索</h2><button className="text-button" type="button" onClick={() => setSearchHistory(searchHistoryStoreRef.current!.clear())}>清空</button></div><ul>{searchHistory.map((query) => <li key={query}><button className="search-history-query" type="button" onClick={() => searchFromHistory(query)}><Icon name="recent" size={16} /><span>{query}</span></button><button className="icon-button" type="button" onClick={() => setSearchHistory(searchHistoryStoreRef.current!.remove(query))} aria-label={`删除搜索历史 ${query}`} title="删除"><Icon name="remove" size={15} /></button></li>)}</ul></section> : <div className="empty-state"><Icon name="search" size={28} /><h2>搜索 B 站内容</h2><p>输入歌曲、专辑或 UP 主名称。</p></div>;
      }
      if (state.phase === "loading") {
        return <div className="empty-state" aria-live="polite"><span className="state-spinner" /><h2>正在搜索 B 站</h2></div>;
      }
      if (state.phase === "error") {
        return (
          <div className="actionable-state is-error" role="alert">
            <AppNoticeIcon level="error" />
            <div><strong>{state.error.title}</strong><p>{state.error.detail}</p><small>{state.error.action}</small></div>
            <button className="secondary-button" onClick={() => void bilibiliSearch.search(state.query, state.type, state.page)}>重试第 {state.page} 页</button>
          </div>
        );
      }
      if (state.type === "video") {
        if (!state.page.items.length) {
          return <><div className="empty-state"><Icon name="search" size={28} /><h2>B 站没有返回视频</h2><p>试试歌曲名、歌词片段或 UP 主名称。</p></div>{renderSearchPagination(state.type, state.query, state.page.page, state.page.totalPages)}</>;
        }
        const classifyingCount = classified.totalCount - classified.completedCount;
        const classificationStatus = classifyingCount > 0 ? (
          <div className="search-classification-progress" role="status">
            <span className="state-spinner" />
            <div><strong>正在识别歌曲与专辑</strong><p>已完成 {classified.completedCount} / {classified.totalCount}，结果会逐步出现。</p></div>
          </div>
        ) : null;
        const classificationFailures = classified.failedVideos.length ? (
          <div className="search-classification-failures" role="status">
            <div><strong>{classified.failedVideos.length} 条结果暂未分类</strong><p>分 P 读取失败，未静默归入歌曲或专辑。</p></div>
            {classified.failedVideos.map((video) => (
              <button key={video.bvid} className="text-button" onClick={() => void videoSearchClassification.retry(video)}>重试 {video.title}</button>
            ))}
          </div>
        ) : null;

        if (searchType === "album") {
          return (
            <>
              <div className="result-provenance"><strong>专辑 · 第 {state.page.page} 页</strong><span>{classifiedAlbumViews.length} 张</span></div>
              {classificationStatus}
              {classificationFailures}
              {classifiedAlbumViews.length ? (
                <div className="search-album-list">
                  {classifiedAlbumViews.map((albumView, index) => {
                    const coverUrl = trustedBilibiliImageUrl(albumView.coverUrl);
                    return (
                      <article key={albumView.id} className="search-album-card">
                        <button className={`search-album-cover tone-${toneForIndex(index)}`} onClick={() => { setSelectedSearchAlbum(albumView); navigateTo("album"); }} aria-label={`打开专辑 ${albumView.title}`}>
                          {coverUrl ? <img src={coverUrl} alt="" /> : <span>{albumView.title.slice(0, 1)}</span>}
                          <small>{albumView.tracks.length} 首</small>
                        </button>
                        <button className="search-album-copy" onClick={() => { setSelectedSearchAlbum(albumView); navigateTo("album"); }}>
                          <strong>{albumView.title}</strong>
                          <span>{albumView.source.kind === "season" ? "B 站合集" : "多分 P 视频"} · {albumView.uploaderName}</span>
                          <small>{albumView.tracks.length} 首 · {formatDuration(albumView.totalDurationSeconds)}</small>
                        </button>
                        <div className="search-album-actions">
                          <button className="primary-button" onClick={() => void playAlbumImmediately(albumView)}><Icon name="play" size={15} />立即播放</button>
                          <button className="secondary-button" onClick={() => appendAlbumToPlaybackQueue(albumView)}><Icon name="playlist" size={15} />添加到播放列表</button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : classifyingCount === 0 ? <div className="empty-state"><Icon name="album" size={28} /><h2>本页没有专辑</h2><p>可继续翻页，或切换到歌曲查看具体 Track。</p></div> : null}
              {renderSearchPagination(state.type, state.query, state.page.page, state.page.totalPages)}
            </>
          );
        }

        const songs = classified.songs;
        const tracks = songs.map(classifiedSearchSongToTrack);
        return (
          <>
            <div className="result-provenance"><strong>歌曲 · 第 {state.page.page} 页</strong><span>{songs.length} 首</span></div>
            {classificationStatus}
            {classificationFailures}
            {renderPendingSearchVideoAction()}
            {tracks.length ? <TrackTable
              tracks={tracks}
              onOpenDetails={(track) => openTrackDetails(track)}
              canOpenContainingVideo={(track) => classified.albums.some(({ video }) => video.bvid === track.bvid)}
              onOpenContainingVideo={(track) => {
                const album = classified.albums.find(({ video }) => video.bvid === track.bvid);
                if (!album) return;
                setSelectedSearchAlbum(albumViewFromClassified(album));
                navigateTo("album");
              }}
              onPlay={(track) => {
                const song = songs.find(({ video, page }) => video.bvid === track.bvid && String(page.cid) === track.cid);
                if (song) void playClassifiedSearchSong(song, songs);
              }}
              liked={liked}
              onLike={(track) => void toggleLike(track)}
              onAddToPlaylist={(track) => {
                const song = songs.find(({ video, page }) => video.bvid === track.bvid && String(page.cid) === track.cid);
                if (song) setPendingSearchVideoAction({ kind: "add_to_playlist", video: song.video, pages: [song.page], selectedCid: song.page.cid, queue: [], recordSearchClick: false });
              }}
              onSelectReplacement={pendingTrackReplacement ? (track) => {
                const video = state.page.items.find((item) => item.bvid === track.bvid);
                if (video) void prepareReplacementCandidate(video);
              } : undefined}
              onOpenSource={(track) => void openBilibiliSource(track)}
              onOpenContextMenu={openSongContextMenu}
            /> : classifyingCount === 0 ? <div className="empty-state"><Icon name="search" size={28} /><h2>本页没有命中的歌曲</h2><p>多分 P 视频仍可在“专辑”Tab 中打开。</p></div> : null}
            {renderSearchPagination(state.type, state.query, state.page.page, state.page.totalPages)}
          </>
        );
      }

      if (!state.page.items.length) {
        return <><div className="empty-state"><Icon name="user" size={28} /><h2>B 站没有返回 UP 主</h2><p>换一个昵称或关键词再试。</p></div>{renderSearchPagination(state.type, state.query, state.page.page, state.page.totalPages)}</>;
      }
      return (
        <>
          <div className="result-provenance"><strong>UP 主 · 第 {state.page.page} 页</strong><span>{state.page.totalResults} 条结果</span></div>
          <div className="uploader-list">
            {state.page.items.map((uploader: UploaderSearchItem, index: number) => (
              <article key={uploader.mid}>
                <span className={`uploader-avatar tone-${toneForIndex(index)}`}>{uploader.name.slice(0, 1)}</span>
                <div><h3>{uploader.name}</h3><p>{uploader.signature || "该 UP 主暂未填写签名"}</p><small>{formatMetric(uploader.fans)} 粉丝 · {formatMetric(uploader.videos)} 个视频 · MID {uploader.mid}</small><button className="primary-button" disabled={!Number.isSafeInteger(uploader.mid) || uploader.mid <= 0} onClick={() => openUploaderSpace({ mid: uploader.mid, name: uploader.name, avatarUrl: uploader.avatarUrl })}>应用内打开主页</button><button className="secondary-button" onClick={() => void openBilibiliUploader(uploader)}>浏览器打开主页</button></div>
              </article>
            ))}
          </div>
          {renderSearchPagination(state.type, state.query, state.page.page, state.page.totalPages)}
        </>
      );
    };

    return (
      <section className="page-section search-page">
        <div className="page-title compact-title"><div><span className="section-kicker">搜索结果</span><h1>{visibleQuery ? `“${visibleQuery}”` : "搜索"}</h1></div></div>
        <div className="search-tabs" aria-label="搜索类型">
          <button aria-pressed={searchType === "song"} onClick={() => changeSearchType("song")}>歌曲 {songCount !== null && <span>{songCount}</span>}</button>
          <button aria-pressed={searchType === "album"} onClick={() => changeSearchType("album")}>专辑 {albumCount !== null && <span>{albumCount}</span>}</button>
          <button aria-pressed={searchType === "uploader"} onClick={() => changeSearchType("uploader")}>UP 主 {uploaderCount !== null && <span>{uploaderCount}</span>}</button>
        </div>
        {resolvingSearchVideoBvid ? <div className="actionable-state is-info" role="status"><span className="state-spinner" /><div><strong>正在读取视频分 P</strong><p>{resolvingSearchVideoBvid}</p></div></div> : null}
        {pendingTrackReplacement ? (
          <div className="actionable-state is-action" aria-live="polite">
            <AppNoticeIcon level="info" />
            <div>
              <strong>为“{pendingTrackReplacement.replacedTrack.bilibiliSnapshot.title}”匹配新音源</strong>
              <p>{pendingTrackReplacement.candidate ? `已明确选择视频：${pendingTrackReplacement.candidate.video.title}` : `已预填建议关键词“${pendingTrackReplacement.suggestedQuery}”，请提交搜索并从结果中选择。`}</p>
              <small>不会自动选择视频或分 P；确认后只替换触发歌单中的当前条目，新条目追加到末尾。</small>
              {resolvingReplacementBvid ? <small>正在读取 {resolvingReplacementBvid} 的分 P…</small> : null}
            </div>
            <div>
              {pendingTrackReplacement.candidate?.pages.map((page) => (
                <button
                  key={page.cid}
                  className="secondary-button"
                  aria-pressed={pendingTrackReplacement.candidate?.selectedCid === page.cid}
                  onClick={() => setPendingTrackReplacement((current) => current?.candidate ? {
                    ...current,
                    candidate: { ...current.candidate, selectedCid: page.cid },
                  } : current)}
                >
                  P{page.page} · {page.part || "未命名分 P"}
                </button>
              ))}
              {pendingTrackReplacement.candidate ? <button className="primary-button" disabled={pendingTrackReplacement.candidate.selectedCid === null || musicLibrary.state.phase === "saving"} onClick={() => void applyPendingTrackReplacement()}>确认替换</button> : null}
              <button className="secondary-button" onClick={() => setPendingTrackReplacement(null)}>取消换源</button>
            </div>
          </div>
        ) : null}
        {renderResults()}
      </section>
    );
  };

  const renderSourceList = (type: "favorites" | "collections") => {
    /* Legacy remote-import UI intentionally retired. Album discovery now starts
       from Amadeus search/detail surfaces and every save is local.
    const isFavorites = type === "favorites";
    const authIsLoading =
      !bilibiliAuthenticated &&
      !authStatusError &&
      bilibiliAuth.authStatus.state === "restoring";

    if (authIsLoading) {
      return <section className="page-section"><div className="empty-state" aria-live="polite"><span className="state-spinner" /><h2>正在恢复 B 站登录状态</h2></div></section>;
    }
    if (authStatusError) {
      return <section className="page-section"><div className="actionable-state" role="alert"><span className="state-symbol">!</span><div><strong>{authStatusError.title}</strong><p>{authStatusError.detail}</p><small>{authStatusError.action}</small></div><button className="secondary-button" onClick={openLogin}>扫码登录</button></div></section>;
    }
    if (bilibiliAuth.authStatus.state === "credential_unavailable") {
      return <section className="page-section"><div className="actionable-state" role="alert"><span className="state-symbol">!</span><div><strong>系统凭据存储不可用</strong><p>Amadeus 不会把 B 站账号凭据降级为明文保存。</p><small>恢复系统凭据存储权限后再重试。</small></div><button className="secondary-button" onClick={openLogin}>查看状态</button></div></section>;
    }
    if (!bilibiliAuthenticated) {
      return <section className="page-section"><div className="empty-state"><Icon name={isFavorites ? "collection" : "album"} size={28} /><h2>请先登录 B 站</h2><p>{isFavorites ? "登录后可读取收藏夹。" : "登录后可读取 UP 主合集。"}</p><button className="secondary-button" onClick={openLogin}>扫码登录</button></div></section>;
    }

    if (isFavorites) {
      const folders = readonlyLibrary.state.favoriteFolders;
      const favoriteItems = readonlyLibrary.state.favoriteItems;
      return (
        <section className="page-section">
          <div className="page-title compact-title"><div><span className="section-kicker">来自 B 站</span><h1>收藏夹</h1></div><button className="secondary-button" onClick={() => void readonlyLibrary.refreshFavoriteFolders()}>刷新列表</button></div>
          {renderRemoteImportPicker("favorites")}
          {folders.phase === "idle" || folders.phase === "loading" ? <div className="empty-state" aria-live="polite"><span className="state-spinner" /><h2>正在读取收藏夹</h2></div> : null}
          {folders.phase === "error" ? <div className="actionable-state" role="alert"><span className="state-symbol">!</span><div><strong>{folders.error.title}</strong><p>{folders.error.detail}</p><small>{folders.error.action}</small></div><button className="secondary-button" onClick={() => void readonlyLibrary.refreshFavoriteFolders()}>重试</button></div> : null}
          {folders.phase === "success" && !folders.data.items.length ? <div className="empty-state"><Icon name="collection" size={28} /><h2>没有收藏夹</h2></div> : null}
          {folders.phase === "success" && folders.data.items.length ? (
            <div className="source-grid">
              {folders.data.items.map((folder, index) => <article key={folder.mediaId} className="source-card"><div className={`source-art tone-${toneForIndex(index)}`}><Icon name="collection" size={28} /><span>{folder.mediaCount} 项</span></div><div><h2>{folder.title}</h2><p>{folder.mediaCount} 项</p></div><button className="secondary-button" onClick={() => { setSelectedFavoriteMediaId(folder.mediaId); setPendingRemoteImport(null); remoteImportPreview.reset(); void readonlyLibrary.loadFavoriteItems({ mediaId: folder.mediaId, page: 1 }); }}>查看条目</button></article>)}
            </div>
          ) : null}
          {selectedFavoriteMediaId !== null && favoriteItems.phase === "loading" ? <div className="empty-state" aria-live="polite"><span className="state-spinner" /><h2>正在读取收藏夹条目</h2></div> : null}
          {selectedFavoriteMediaId !== null && favoriteItems.phase === "error" ? <div className="actionable-state" role="alert"><span className="state-symbol">!</span><div><strong>{favoriteItems.error.title}</strong><p>{favoriteItems.error.detail}</p><small>{favoriteItems.error.action}</small></div><button className="secondary-button" onClick={() => void readonlyLibrary.loadFavoriteItems({ mediaId: selectedFavoriteMediaId, page: 1 })}>重试第 1 页</button></div> : null}
          {selectedFavoriteMediaId !== null && favoriteItems.phase === "success" ? (
            <>
              <div className="result-provenance"><strong>{favoriteItems.data.folder.title} · 第 {favoriteItems.data.page} 页</strong><span>本页 {favoriteItems.data.items.length} 项 · 共 {favoriteItems.data.totalItems} 项</span></div>
              {!favoriteItems.data.items.length ? <div className="empty-state"><Icon name="collection" size={28} /><h2>这一页没有条目</h2><p>收藏夹可能为空，或已经翻到最后一页。</p></div> : (
                <div className="source-grid">
                  {favoriteItems.data.items.map((item, index) => {
                    const video = favoriteItemToVideo(item);
                    const reason = item.availability === "unavailable" ? "视频已下架或失效" : item.availability === "unknown" ? "B 站返回了未知状态" : item.resourceKind !== "video" ? "当前仅支持视频稿件导入" : !item.bvid ? "条目没有可用 BVID" : !item.uploader ? "条目缺少 UP 主信息" : null;
                    const remoteId = `favorite:${item.resourceId}`;
                    const selectionIdentity = `favorite:${selectedFavoriteMediaId}:${item.resourceId}`;
                    const selected = selectedFavoriteItems.some(({ identity }) => identity === selectionIdentity);
                    return <article key={remoteId} className="source-card" style={reason ? { opacity: 0.55 } : undefined} title={reason ?? undefined}><div className={`source-art tone-${toneForIndex(index)}`}><Icon name="collection" size={28} /><span>{formatDuration(item.durationSeconds)}</span></div><div><h2>{item.title}</h2><p>{reason ?? item.uploader?.name}</p></div><div className="remote-selection-actions"><label title={reason ?? "加入批量预览选择"}><input type="checkbox" disabled={!video} checked={selected} onChange={(event) => { setSelectedFavoriteItems((current) => updateRemoteItemSelection(current, { identity: selectionIdentity, item }, event.target.checked)); remoteImportPreview.reset(); }} /> 批量选择</label><button className="secondary-button" disabled={!video || resolvingRemoteImportId !== null} onClick={() => video && void prepareRemoteImport("favorites", video, remoteId)}>{resolvingRemoteImportId === remoteId ? "读取分 P…" : reason ? "不可导入" : "选择导入"}</button></div></article>;
                  })}
                </div>
              )}
              <div className="search-tabs">
                <button disabled={favoriteItems.data.page <= 1} onClick={() => void readonlyLibrary.loadFavoriteItems({ mediaId: selectedFavoriteMediaId, page: favoriteItems.data.page - 1 })}>上一页</button>
                <button disabled={!favoriteItems.data.hasMore} onClick={() => void readonlyLibrary.loadFavoriteItems({ mediaId: selectedFavoriteMediaId, page: favoriteItems.data.page + 1 })}>下一页</button>
                <button
                  disabled={
                    remoteImportPreview.state.phase === "collecting" ||
                    remoteImportPreview.state.phase === "planning" ||
                    expectedRemotePageCount(
                      favoriteItems.data.totalItems,
                      favoriteItems.data.pageSize,
                    ) === null
                  }
                  onClick={() => {
                    const maxPages = expectedRemotePageCount(
                      favoriteItems.data.totalItems,
                      favoriteItems.data.pageSize,
                    );
                    if (maxPages === null) return;
                    void remoteImportPreview.previewFavoriteFolder({
                      mediaId: selectedFavoriteMediaId,
                      maxPages,
                    });
                  }}
                >
                  预览整表（不写入）
                </button>
                <button
                  disabled={!selectedFavoriteItems.length || remoteImportPreview.state.phase === "collecting" || remoteImportPreview.state.phase === "planning"}
                  onClick={() => void remoteImportPreview.previewFavoriteItems({
                    mediaId: selectedFavoriteMediaId,
                    items: selectedFavoriteItems.map(({ item }) => item),
                  })}
                >
                  预览选中项（{selectedFavoriteItems.length}）
                </button>
              </div>
              <RemoteImportPreviewPanel
                expectedSource={{
                  kind: "favorite_folder",
                  mediaId: selectedFavoriteMediaId,
                }}
                state={remoteImportPreview.state}
              />
              {renderRemoteImportCommit({
                kind: "favorite_folder",
                mediaId: selectedFavoriteMediaId,
              })}
            </>
          ) : null}
        </section>
      );
    }

    const catalog = readonlyLibrary.state.uploaderSeasons;
    const seasonItems = readonlyLibrary.state.seasonItems;
    return (
      <section className="page-section">
        <div className="page-title compact-title"><div><span className="section-kicker">来自 B 站</span><h1>合集</h1></div></div>
        <form className="global-search" onSubmit={submitCollectionUploader}><Icon name="user" size={16} /><input value={collectionUploaderMid} onChange={(event) => setCollectionUploaderMid(event.target.value)} inputMode="numeric" placeholder="输入 UP 主 MID" aria-label="UP 主 MID" /><button className="secondary-button" type="submit">读取合集</button></form>
        {renderRemoteImportPicker("collections")}
        {catalog.phase === "idle" ? <div className="empty-state"><Icon name="album" size={28} /><h2>输入 UP 主 MID</h2></div> : null}
        {catalog.phase === "loading" ? <div className="empty-state" aria-live="polite"><span className="state-spinner" /><h2>正在读取 UP 主合集</h2></div> : null}
        {catalog.phase === "error" ? <div className="actionable-state" role="alert"><span className="state-symbol">!</span><div><strong>{catalog.error.title}</strong><p>{catalog.error.detail}</p><small>{catalog.error.action}</small></div><button className="secondary-button" onClick={loadCollectionUploader}>重试</button></div> : null}
        {catalog.phase === "success" && !catalog.data.items.length ? <div className="empty-state"><Icon name="album" size={28} /><h2>这个 UP 主没有合集</h2></div> : null}
        {catalog.phase === "success" && catalog.data.items.length ? <><div className="result-provenance"><strong>合集 · 第 {catalog.data.page} 页</strong><span>{catalog.data.reportedTotal} 个</span></div><div className="source-grid">{catalog.data.items.map((season, index) => <article key={season.seasonId} className="source-card"><div className={`source-art tone-${toneForIndex(index)}`}><Icon name="album" size={28} /><span>{season.totalItems} 项</span></div><div><h2>{season.title}</h2><p>{season.totalItems} 项</p></div><button className="secondary-button" onClick={() => { setSelectedSeason(season); setPendingRemoteImport(null); remoteImportPreview.reset(); void readonlyLibrary.loadSeasonItems({ uploaderMid: season.uploaderMid, seasonId: season.seasonId, page: 1 }); }}>查看条目</button></article>)}</div><div className="search-tabs"><button disabled={catalog.data.page <= 1} onClick={() => void readonlyLibrary.loadUploaderSeasons({ uploaderMid: catalog.data.uploaderMid, page: catalog.data.page - 1 })}>上一页</button><button disabled={catalog.data.items.length < catalog.data.pageSize} onClick={() => void readonlyLibrary.loadUploaderSeasons({ uploaderMid: catalog.data.uploaderMid, page: catalog.data.page + 1 })}>下一页</button></div></> : null}
        {selectedSeason && seasonItems.phase === "loading" ? <div className="empty-state" aria-live="polite"><span className="state-spinner" /><h2>正在读取合集条目</h2></div> : null}
        {selectedSeason && seasonItems.phase === "error" ? <div className="actionable-state" role="alert"><span className="state-symbol">!</span><div><strong>{seasonItems.error.title}</strong><p>{seasonItems.error.detail}</p><small>{seasonItems.error.action}</small></div><button className="secondary-button" onClick={() => void readonlyLibrary.loadSeasonItems({ uploaderMid: selectedSeason.uploaderMid, seasonId: selectedSeason.seasonId, page: 1 })}>重试第 1 页</button></div> : null}
        {selectedSeason && seasonItems.phase === "success" ? (
          <>
            <div className="result-provenance">
              <strong>{seasonItems.data.collection.title} · 第 {seasonItems.data.page} 页</strong>
              <span>本页 {seasonItems.data.items.length} 项 · 共 {seasonItems.data.totalItems} 项</span>
            </div>
            {!seasonItems.data.items.length ? (
              <div className="empty-state"><Icon name="album" size={28} /><h2>这一页没有条目</h2><p>合集可能为空，或已经翻到最后一页。</p></div>
            ) : (
              <div className="source-grid">
                {seasonItems.data.items.map((item, index) => {
                  const video = collectionItemToVideo(item, seasonItems.data.collection);
                  const reason = item.availability === "unavailable" ? "视频已下架或失效" : item.availability === "unknown" ? "B 站返回了未知状态" : !item.bvid ? "条目没有可用 BVID" : null;
                  const remoteId = `season:${seasonItems.data.collection.seasonId}:${item.aid}`;
                  const selectionIdentity = `season:${seasonItems.data.collection.uploaderMid}:${seasonItems.data.collection.seasonId}:${item.aid}`;
                  const selected = selectedCollectionItems.some(({ identity }) => identity === selectionIdentity);
                  return <article key={remoteId} className="source-card" style={reason ? { opacity: 0.55 } : undefined} title={reason ?? undefined}><div className={`source-art tone-${toneForIndex(index)}`}><Icon name="album" size={28} /><span>{formatDuration(item.durationSeconds)}</span></div><div><h2>{item.title}</h2>{reason ? <p>{reason}</p> : null}</div><div className="remote-selection-actions"><label title={reason ?? "加入批量预览选择"}><input type="checkbox" disabled={!video} checked={selected} onChange={(event) => { setSelectedCollectionItems((current) => updateRemoteItemSelection(current, { identity: selectionIdentity, item }, event.target.checked)); remoteImportPreview.reset(); }} /> 批量选择</label><button className="secondary-button" disabled={!video || resolvingRemoteImportId !== null} onClick={() => video && void prepareRemoteImport("collections", video, remoteId)}>{resolvingRemoteImportId === remoteId ? "读取分 P…" : reason ? "不可导入" : "选择导入"}</button></div></article>;
                })}
              </div>
            )}
            <div className="search-tabs">
              <button disabled={seasonItems.data.page <= 1} onClick={() => void readonlyLibrary.loadSeasonItems({ uploaderMid: seasonItems.data.collection.uploaderMid, seasonId: seasonItems.data.collection.seasonId, page: seasonItems.data.page - 1 })}>上一页</button>
              <button disabled={seasonItems.data.page * seasonItems.data.pageSize >= seasonItems.data.totalItems} onClick={() => void readonlyLibrary.loadSeasonItems({ uploaderMid: seasonItems.data.collection.uploaderMid, seasonId: seasonItems.data.collection.seasonId, page: seasonItems.data.page + 1 })}>下一页</button>
              <button
                disabled={
                  remoteImportPreview.state.phase === "collecting" ||
                  remoteImportPreview.state.phase === "planning" ||
                  expectedRemotePageCount(
                    seasonItems.data.totalItems,
                    seasonItems.data.pageSize,
                  ) === null
                }
                onClick={() => {
                  const maxPages = expectedRemotePageCount(
                    seasonItems.data.totalItems,
                    seasonItems.data.pageSize,
                  );
                  if (maxPages === null) return;
                  void remoteImportPreview.previewUploaderSeason({
                    uploaderMid: seasonItems.data.collection.uploaderMid,
                    seasonId: seasonItems.data.collection.seasonId,
                    maxPages,
                  });
                }}
              >
                预览整表（不写入）
              </button>
              <button
                disabled={!selectedCollectionItems.length || remoteImportPreview.state.phase === "collecting" || remoteImportPreview.state.phase === "planning"}
                onClick={() => void remoteImportPreview.previewUploaderSeasonItems({
                  uploaderMid: seasonItems.data.collection.uploaderMid,
                  seasonId: seasonItems.data.collection.seasonId,
                  items: selectedCollectionItems.map(({ item }) => item),
                })}
              >
                预览选中项（{selectedCollectionItems.length}）
              </button>
            </div>
            <RemoteImportPreviewPanel
              expectedSource={{
                kind: "uploader_season",
                uploaderMid: seasonItems.data.collection.uploaderMid,
                seasonId: seasonItems.data.collection.seasonId,
              }}
              state={remoteImportPreview.state}
            />
            {renderRemoteImportCommit({
              kind: "uploader_season",
              uploaderMid: seasonItems.data.collection.uploaderMid,
              seasonId: seasonItems.data.collection.seasonId,
            })}
          </>
        ) : null}
      </section>
    ); */
    void type;
    return null;
  };
  void renderSourceList;

  const renderPlaylist = (section: SectionId) => {
    const playlist = section === "liked"
      ? musicLibrary.state.aggregate.library.playlists.find(({ kind }) => kind === "liked")
      : musicLibrary.state.aggregate.library.playlists.find(({ id }) => id === section.slice("playlist:".length));
    if (!playlist) {
      return <section className="page-section"><div className="empty-state"><Icon name="playlist" size={28} /><h2>歌单不存在</h2><p>重新读取同步目录后再试。</p></div></section>;
    }
    const persistedList = musicLibrary.state.aggregate.library.entries
      .filter(({ playlistId }) => playlistId === playlist.id)
      .flatMap((entry, index) => {
        const libraryTrack = musicLibrary.state.aggregate.tracks.find(
          ({ id }) => id === entry.trackId,
        );
        return libraryTrack ? [{
          ...libraryTrackToTrack(libraryTrack, index),
          playlistId: playlist.id,
          playlistEntryId: entry.id,
        }] : [];
      });
    const canManage = canManagePlaylist(playlist.kind);
    const currentEdit = canManage && playlistEdit?.playlistId === playlist.id
      ? playlistEdit
      : null;
    const tracksByEntryId = new Map(persistedList.flatMap((track) =>
      track.playlistEntryId ? [[track.playlistEntryId, track] as const] : [],
    ));
    const list = currentEdit
      ? currentEdit.orderedEntryIds.flatMap((entryId) => {
          const track = tracksByEntryId.get(entryId);
          return track ? [track] : [];
        })
      : persistedList;
    const editDisabled = musicLibrary.state.phase !== "ready";
    return (
      <section className={currentEdit ? "page-section playlist-edit-page" : "page-section"}>
        <div className="page-title playlist-title">
          <div className={`playlist-art ${playlist.kind === "liked" ? "liked-art" : ""}`}><PlaylistArtwork tracks={list} likedPlaylist={playlist.kind === "liked"} /></div>
          <div><span className="section-kicker">{currentEdit ? "编辑歌单 · " : ""}{list.length} 首</span><h1>{playlist.name}</h1></div>
          <div className="playlist-title-actions">
            {currentEdit ? <><button className="text-button" type="button" disabled={editDisabled} onClick={() => { setPlaylistBatchTarget(null); setPlaylistEdit(null); }}>取消</button><button className="primary-button" type="button" disabled={editDisabled} onClick={() => void confirmPlaylistEdit()}>{musicLibrary.state.phase === "saving" ? "正在保存…" : "完成"}</button></> : list[0] ? <><button className="primary-button" onClick={() => void playTrackFromLocalPlaylist(playlist.id, list[0])}><Icon name="play" size={17} />播放全部</button><button className="secondary-button" onClick={() => appendTracksToTemporaryQueue(list, playlist.name)}><Icon name="playlist" size={16} />添加到播放列表</button>{canManage ? <button className="secondary-button" onClick={() => beginPlaylistEdit(playlist.id, list.flatMap(({ playlistEntryId }) => playlistEntryId ? [playlistEntryId] : []))}><Icon name="collection" size={16} />批量</button> : null}</> : null}
          </div>
        </div>
        {currentEdit ? <><div className="playlist-selection-actions"><span>已选择 {currentEdit.selectedEntryIds.size} 首{currentEdit.removedEntryIds.size ? ` · 待移除 ${currentEdit.removedEntryIds.size} 首` : ""}</span><div className="playlist-batch-actions"><button type="button" disabled={!currentEdit.selectedEntryIds.size || editDisabled} onClick={() => void playTracksAsTemporaryQueue(list.filter(({ playlistEntryId }) => playlistEntryId && currentEdit.selectedEntryIds.has(playlistEntryId)), `${playlist.name} · 已选择`)}><Icon name="play" size={15} />播放所选</button><button type="button" disabled={!currentEdit.selectedEntryIds.size || editDisabled} onClick={() => setPlaylistBatchTarget({ mode: "copy", sourcePlaylistId: playlist.id, entryIds: [...currentEdit.selectedEntryIds] })}><Icon name="playlist" size={15} />复制到</button><button type="button" disabled={!currentEdit.selectedEntryIds.size || editDisabled} onClick={() => setPlaylistBatchTarget({ mode: "move", sourcePlaylistId: playlist.id, entryIds: [...currentEdit.selectedEntryIds] })}><Icon name="forward" size={15} />移动到</button><button type="button" className="is-danger" disabled={!currentEdit.selectedEntryIds.size || editDisabled} onClick={stagePlaylistEditRemoval}><Icon name="remove" size={15} />从歌单中删除</button></div></div>{playlistBatchTarget?.sourcePlaylistId === playlist.id ? <div className="playlist-batch-target" role="dialog" aria-label={`${playlistBatchTarget.mode === "copy" ? "复制" : "移动"}到歌单`}><strong>{playlistBatchTarget.mode === "copy" ? "复制到" : "移动到"}</strong><div>{musicLibrary.state.aggregate.library.playlists.filter((candidate) => candidate.kind === "regular" && candidate.id !== playlist.id).map((candidate) => <button type="button" key={candidate.id} onClick={() => void transferSelectedPlaylistEntries(candidate.id)}>{candidate.name}</button>)}</div><button type="button" className="text-button" onClick={() => setPlaylistBatchTarget(null)}>取消</button></div> : null}</> : null}
        {list.length ? <TrackTable tracks={list} onPlay={(track) => void playTrackFromLocalPlaylist(playlist.id, track)} onOpenDetails={currentEdit ? undefined : (track) => openTrackDetails(track)} liked={liked} onLike={toggleLike} onFindReplacement={!currentEdit && playlist.kind === "regular" ? startTrackReplacement : undefined} playlistEdit={currentEdit ? { selectedEntryIds: currentEdit.selectedEntryIds, grabbedEntryId: currentEdit.grabbedEntryId, disabled: editDisabled, onToggleSelection: (entryId) => setPlaylistEdit((state) => state ? togglePlaylistEditSelection(state, entryId) : state), onReorder: (entryId, beforeEntryId) => setPlaylistEdit((state) => state ? movePlaylistEditEntry(state, entryId, beforeEntryId) : state), onMoveByOffset: (entryId, offset) => setPlaylistEdit((state) => state ? movePlaylistEditEntryByOffset(state, entryId, offset) : state), onSetGrabbed: (entryId) => setPlaylistEdit((state) => state ? setPlaylistEditGrabbedEntry(state, entryId) : state) } : undefined} onCheckAvailability={(track) => void recheckTrackAvailability(track)} onOpenSource={(track) => void openBilibiliSource(track)} onOpenContextMenu={currentEdit ? undefined : openSongContextMenu} /> : currentEdit ? <div className="empty-state compact-edit-empty"><Icon name="playlist" size={28} /><h2>{currentEdit.removedEntryIds.size ? "所有歌曲都将移出" : "歌单还是空的"}</h2><p>{currentEdit.removedEntryIds.size ? "点击确认保存，或取消放弃本次编辑。" : "可取消编辑后从搜索结果加入歌曲。"}</p></div> : <div className="empty-state"><Icon name={playlist.kind === "liked" ? "heart" : "playlist"} size={28} /><h2>{playlist.kind === "liked" ? "还没有喜欢的音乐" : "歌单还是空的"}</h2><p>{playlist.kind === "liked" ? "点击歌曲旁的心形即可加入。" : "从搜索结果加入歌曲。"}</p></div>}
      </section>
    );
  };

  const renderSettings = () => {
    const authState = bilibiliAuth.authStatus.state;
    const syncConfigured = Boolean(musicLibrary.state.directoryPath);
    const autoSyncCopy = autoSyncStatusCopy[musicLibrary.autoSync.phase];
    const profile = accountProfile.phase === "success" ? accountProfile.profile : null;
    return (
      <section className="page-section settings-page">
        <div className="page-title compact-title"><div><h1>设置</h1></div></div>

        <section className="settings-group" aria-labelledby="settings-account-heading">
          <div className="settings-group-heading"><h2 id="settings-account-heading">B 站账号</h2></div>
          <div className="settings-surface">
            <div className="settings-row" aria-live="polite">
              <span className={authState === "authenticated" ? "settings-row-icon is-connected" : "settings-row-icon"}>{authState === "authenticated" ? "✓" : "B"}</span>
              <div className="settings-row-copy"><strong>{profile?.name ?? authAccountLabels[authState]}{authState === "authenticated" ? <span className="settings-status">已连接</span> : null}</strong><p>{profile ? `UID ${profile.mid} · 登录凭据保存在本机系统凭据存储` : "登录仅用于取得账号可用的 Hi-Res 等音质权益；未登录也可正常使用。"}</p>{authStatusError ? <small>{authStatusError.detail}</small> : null}</div>
              <div className="settings-actions"><button className="text-button" onClick={() => void bilibiliAuth.refreshAuthStatus().catch(() => undefined)}>检查状态</button>{authState === "authenticated" ? <button className="settings-danger-button" onClick={() => void logoutBilibili()} disabled={bilibiliAuth.pendingOperation === "logout"}>{bilibiliAuth.pendingOperation === "logout" ? "正在退出…" : "退出登录"}</button> : <button className="secondary-button" onClick={() => { setShowLogin(true); void qrLogin.start(); }}>扫码登录</button>}</div>
            </div>
          </div>
        </section>

        <section className="settings-group" aria-labelledby="settings-library-heading">
          <div className="settings-group-heading"><h2 id="settings-library-heading">音乐库与同步</h2></div>
          <div className="settings-surface">
            <div className="settings-row" aria-live="polite">
              <span className="settings-row-icon"><Icon name="collection" size={16} /></span>
              <div className="settings-row-copy"><strong>音乐库位置{musicLibrary.autoSync.phase === "active" ? <span className="settings-status">自动监听已开启</span> : null}</strong><p>{musicLibrary.state.directoryPath ?? "尚未选择音乐库位置"}</p><small>{autoSyncCopy.detail}</small></div>
              <div className="settings-actions"><button className="secondary-button" onClick={() => void refreshMusicLibrary()} disabled={!syncConfigured || musicLibrary.state.phase === "loading" || musicLibrary.state.phase === "saving"}>立即刷新</button><button className="text-button" onClick={() => void musicLibrary.pickAndConfigureDirectory()} disabled={musicLibrary.state.phase === "loading" || musicLibrary.state.phase === "saving"}>{syncConfigured ? "更换位置" : "选择位置"}</button></div>
            </div>
            <div className="settings-row">
              <span className={syncRecoveryStatus?.accessMode === "read_only" ? "settings-row-icon is-warning" : "settings-row-icon"}>R</span>
              <div className="settings-row-copy"><strong>数据恢复</strong><p>检查音乐库文件是否完整。检查不会修改任何文件。</p>{syncRecoveryStatus?.issue ? <small>{syncRecoveryStatus.issue.message}</small> : null}{syncRecoveryStatus?.recoverySnapshots.map((snapshot) => <button key={`${snapshot.revision}:${snapshot.sha256}`} className="text-button settings-recovery-button" onClick={() => void restoreSyncSnapshot(snapshot)} disabled={musicLibrary.state.phase === "saving"}>恢复版本 {snapshot.revision}</button>)}</div>
              <div className="settings-actions"><button className="secondary-button" onClick={() => void inspectSyncRecovery()} disabled={!syncConfigured || musicLibrary.state.phase === "saving"}>检查数据完整性</button></div>
            </div>
          </div>
        </section>

        <section className="settings-group" aria-labelledby="settings-playback-heading">
          <div className="settings-group-heading"><h2 id="settings-playback-heading">播放</h2></div>
          <div className="settings-surface">
            <div className="settings-row">
              <span className="settings-row-icon"><Icon name="play" size={16} /></span>
              <div className="settings-row-copy"><strong>菜单栏播放器</strong><p>{menuBarPlayerMode === "popover" ? "点击图标打开迷你播放器" : "常驻显示当前歌曲，悬浮后切换播放控制"}</p></div>
              <div className="settings-choice-group" role="group" aria-label="菜单栏播放器显示方式">
                <button type="button" aria-pressed={menuBarPlayerMode === "popover"} onClick={() => setMenuBarPlayerMode("popover")}>点击展开</button>
                <button type="button" aria-pressed={menuBarPlayerMode === "resident"} onClick={() => setMenuBarPlayerMode("resident")}>菜单栏常驻</button>
              </div>
            </div>
            <div className="settings-row">
              <span className="settings-row-icon">HQ</span>
              <div className="settings-row-copy"><strong>默认音质{actualAudioQuality ? <span className="settings-status">当前 {audioQualityLabel(actualAudioQuality)}</span> : null}</strong><p>自动最佳会优先使用账号和视频实际提供的 Hi-Res，再依次回退至 192K、132K、64K。</p></div>
              <label className="settings-select-label">音质<select value={audioQualityPreference} onChange={(event) => void changeAudioQualityPreference(event.target.value as AudioQualityPreference)}><option value="auto">自动最佳</option><option value="hi_res">Hi-Res</option><option value="192k">192K</option><option value="132k">132K</option><option value="64k">64K</option></select></label>
            </div>
            <div className="settings-row">
              <span className="settings-row-icon">▶▶</span>
              <div className="settings-row-copy"><strong>连续播放{nativePlaybackBackend ? <span className="settings-status">已启用</span> : null}</strong><p>使用双原生播放器提前准备下一首；高级 bit-perfect 输出仍需独立 CoreAudio 后端，当前不会伪装为可用。</p></div>
              <span className="settings-disabled-label">{nativePlaybackBackend ?? "兼容模式"}</span>
            </div>
          </div>
        </section>

        <section className="settings-group" aria-labelledby="settings-experimental-heading">
          <div className="settings-group-heading"><h2 id="settings-experimental-heading">实验功能</h2></div>
          <div className="settings-surface"><div className="settings-row is-disabled" aria-disabled="true"><span className="settings-row-icon">AI</span><div className="settings-row-copy"><strong>大模型推荐</strong><p>首版不提供此功能，也不会收集或保存 API Key。</p></div><span className="settings-disabled-label">暂未开放</span></div></div>
        </section>

        <footer className="settings-about"><strong>关于 Amadeus</strong><p>AGPL-3.0-only 开源的非官方 Bilibili 音乐客户端，不代表 Bilibili 官方，也不表示获得其背书。</p><details><summary>显示诊断信息</summary><dl><div><dt>账号状态</dt><dd>{authState}</dd></div><div><dt>同步状态</dt><dd>{musicLibrary.autoSync.phase}</dd></div><div><dt>音乐库状态</dt><dd>{musicLibrary.state.phase}</dd></div></dl></details></footer>
      </section>
    );
  };

  const changePlayerVolume = (nextVolume: number) => {
    const volume = Math.min(1, Math.max(0, nextVolume));
    setPlayerVolume((current) => ({
      volume,
      lastNonZeroVolume: volume > 0 ? volume : current.lastNonZeroVolume,
    }));
  };

  const changeAudioQualityPreference = async (preference: AudioQualityPreference) => {
    setAudioQualityPreference(preference);
    audioQualityPreferenceRef.current!.write(preference);
    if (
      nativePlaybackActiveRef.current &&
      currentTrack.origin === "bilibili" &&
      currentTrack.bvid &&
      currentTrack.cid &&
      playbackPhase !== "resolving"
    ) {
      const cid = Number(currentTrack.cid);
      const trackKey = nativeTrackKey(currentTrack);
      if (!trackKey || !Number.isSafeInteger(cid) || cid <= 0) return;
      const resumeAt = playbackTimeRef.current.currentSeconds;
      const shouldResume = isPlaying;
      playbackPhaseRef.current = "resolving";
      setPlaybackPhase("resolving");
      setPlaybackError(null);
      const result = await nativePlaybackCoordinatorRef.current!.prepareNext({
        trackKey,
        bvid: currentTrack.bvid,
        cid,
        qualityPreference: preference,
        startSeconds: resumeAt,
      });
      if (result.kind !== "prepared") {
        playbackPhaseRef.current = "error";
        setPlaybackPhase("error");
        setPlaybackError({
          title: "音质切换没有准备完成",
          detail: result.kind === "failed" && result.error instanceof Error
            ? result.error.message
            : "新的音频流没有完成预加载。",
          action: "当前音频会保持原音质播放，可稍后重试。",
        });
        return;
      }
      const ready = await waitForNativePreparedReady(trackKey, result.prepared.streamSessionId);
      if (!ready) {
        await nativePlaybackCoordinatorRef.current!.cancelPrepared();
        playbackPhaseRef.current = "ready";
        setPlaybackPhase("ready");
        setPlaybackError({
          title: "音质切换等待超时",
          detail: "新音质在 30 秒内没有达到可连续播放状态。",
          action: "当前音频没有被打断，可稍后再次切换。",
        });
        return;
      }
      const advanced = await nativePlaybackCoordinatorRef.current!.advancePrepared({
        autoplay: shouldResume,
      });
      if (advanced.kind !== "advanced") {
        playbackPhaseRef.current = "error";
        setPlaybackPhase("error");
        setPlaybackError({
          title: "音质切换失败",
          detail: "系统播放器没有切换到已准备的新音频流。",
          action: "请重新播放当前歌曲后再试。",
        });
        return;
      }
      nativeCommittedQualityTrackKeyRef.current = null;
      nativePendingQualityToastRef.current = advanced.current.actualQuality;
      playbackPhaseRef.current = shouldResume ? "resolving" : "ready";
      setPlaybackPhase(shouldResume ? "resolving" : "ready");
      setPlaybackError(null);
      return;
    }
    const audio = audioRef.current;
    if (!audio || currentTrack.origin !== "bilibili" || !currentTrack.bvid || !currentTrack.cid || playbackPhase === "resolving") return;
    const cid = Number(currentTrack.cid);
    if (!Number.isSafeInteger(cid) || cid <= 0) return;
    const resumeAt = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const shouldResume = !audio.paused;
    setPlaybackPhase("resolving");
    try {
      const playback = await bilibiliBridge.resolveAudio({ bvid: currentTrack.bvid, cid });
      const selected = selectPreferredAudioStream(playback, preference);
      audio.pause();
      const loadedMetadata = new Promise<void>((resolve, reject) => {
        const loaded = () => { cleanup(); resolve(); };
        const failed = () => { cleanup(); reject(new Error("quality stream failed")); };
        const cleanup = () => {
          audio.removeEventListener("loadedmetadata", loaded);
          audio.removeEventListener("error", failed);
        };
        audio.addEventListener("loadedmetadata", loaded, { once: true });
        audio.addEventListener("error", failed, { once: true });
      });
      audio.src = selected.stream.baseUrl;
      audio.load();
      await loadedMetadata;
      audio.currentTime = Math.min(resumeAt, Number.isFinite(audio.duration) ? audio.duration : resumeAt);
      if (shouldResume) await audio.play();
      setActualAudioQuality(selected.actualQuality);
      setPlaybackPhase("ready");
      showPlayerToast(selected.fellBack ? `已回退到 ${audioQualityLabel(selected.actualQuality)}` : `已切换到 ${audioQualityLabel(selected.actualQuality)}`);
    } catch {
      setPlaybackPhase("error");
      setPlaybackError(presentAudioElementError());
    }
  };

  const togglePlayerMute = () => {
    setPlayerVolume((current) => current.volume > 0
      ? { volume: 0, lastNonZeroVolume: current.volume }
      : { volume: current.lastNonZeroVolume, lastNonZeroVolume: current.lastNonZeroVolume });
  };

  const cyclePlayMode = () => {
    const nextMode = playMode === "order" ? "shuffle" : playMode === "shuffle" ? "repeat" : "order";
    const label = nextMode === "order" ? "顺序播放" : nextMode === "shuffle" ? "随机播放" : "单曲循环";
    setPlayMode(nextMode);
    showPlayerToast(label);
  };

  const beginWindowDrag = (event: ReactMouseEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("button, input, form, a, [data-no-window-drag]")
    ) {
      return;
    }
    event.preventDefault();
    void getCurrentWindow().startDragging().catch(() => {
      setLibraryNotice(appNotice("warning", {
        title: "窗口拖动暂时不可用",
        detail: "系统没有接受这次原生窗口拖动请求。",
        action: "请更新到最新内测包后重试。",
      }));
    });
  };

  const changePlaybackPosition = (seconds: number) => {
    if (nativePlaybackActiveRef.current) {
      const duration = playbackTimeRef.current.durationSeconds;
      if (!Number.isFinite(seconds) || duration <= 0) return;
      const nextSeconds = Math.min(Math.max(0, seconds), duration);
      const nextTime = { currentSeconds: nextSeconds, durationSeconds: duration };
      playbackTimeRef.current = nextTime;
      setPlaybackTime(nextTime);
      void nativePlaybackBridge.seek(nextSeconds).catch(() => {
        setPlaybackError({
          title: "无法跳转播放位置",
          detail: "系统播放器没有接受这次进度调整。",
          action: "继续播放或稍后重试。",
        });
      });
      return;
    }
    const audio = audioRef.current;
    if (
      !audio ||
      currentTrack.origin !== "bilibili" ||
      !Number.isFinite(audio.duration) ||
      audio.duration <= 0 ||
      !Number.isFinite(seconds)
    ) {
      return;
    }
    const nextSeconds = Math.min(Math.max(0, seconds), audio.duration);
    audio.currentTime = nextSeconds;
    setPlaybackTime({ currentSeconds: nextSeconds, durationSeconds: audio.duration });
  };

  const renderPlaybackQueuePanel = () => {
    if (!showQueuePanel) return null;
    let content: ReactNode;
    if (playbackSource === "radio") {
      content = (
        <div className="queue-context">
          <div className="queue-context-heading">
            <strong>猜你喜欢电台</strong>
            <span>逐首续播</span>
          </div>
          {currentTrack.origin === "bilibili" ? (
            <div className="queue-track-list" role="list">
              <div role="listitem">
                <button className="queue-track-item" aria-current="true" onClick={() => void playExplicitly()}>
                  <span className="queue-track-index"><Icon name="play" size={14} /></span>
                  <span className="queue-track-copy"><strong>{currentTrack.title}</strong><small>{currentTrack.artist} · 当前播放</small></span>
                </button>
              </div>
            </div>
          ) : <div className="queue-empty-copy">尚未开始播放</div>}
          <button className="queue-next-button" onClick={() => { setShowQueuePanel(false); void (radioContinuationPhase === "retry_required" ? retryRadioContinuation() : playNextRadio()); }}><Icon name="forward" size={16} />{radioContinuationPhase === "retry_required" ? "手动重试下一首" : "播放下一首"}</button>
        </div>
      );
    } else if (playbackSource === "local_playlist" && localPlaylistQueue) {
      const playlist = musicLibrary.state.aggregate.library.playlists.find(
        ({ id }) => id === localPlaylistQueue.playlistId,
      );
      content = (
        <div className="queue-context">
          <div className="queue-context-heading"><strong>{playlist?.name ?? "本地歌单"}</strong><span>{localPlaylistQueue.state.trackIds.length} 首</span></div>
          <ol className="queue-track-list">
            {localPlaylistQueue.state.trackIds.map((trackId, index) => {
              const track = musicLibrary.state.aggregate.tracks.find(({ id }) => id === trackId) ?? localPlaylistQueue.tracksById.get(trackId);
              if (!track) return null;
              const isCurrent = index === localPlaylistQueue.state.currentIndex;
              return (
                <li key={trackId}>
                  <button className="queue-track-item" aria-current={isCurrent ? "true" : undefined} onClick={() => {
                    const state = setPlaybackMode(localPlaylistQueue.state, playerQueueMode(playMode));
                    const selection = selectQueueTrack(state, index);
                    setShowQueuePanel(false);
                    void playLocalQueueSelection(localPlaylistQueue, selection.selectedTrackId, selection.state);
                  }}>
                    <span className="queue-track-index">{String(index + 1).padStart(2, "0")}</span>
                    <span className="queue-track-copy"><strong>{composeBilibiliTrackTitle(track.bilibiliSnapshot.title, track.bilibiliSnapshot.pageTitle, track.bilibiliSnapshot.pageNumber)}</strong><small>{track.bilibiliSnapshot.uploaderName} · {formatDuration(track.bilibiliSnapshot.pageDurationSeconds)}</small></span>
                    {isCurrent ? <span className="queue-current-mark">正在播放</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      );
    } else if (playbackSource === "video_parts" && videoPartQueue) {
      content = (
        <div className="queue-context">
          <div className="queue-context-heading"><strong>{videoPartQueue.label}</strong><span>{videoPartQueue.entries.length} 首</span></div>
          <ol className="queue-track-list">
            {videoPartQueue.entries.map((entry, index) => {
              const currentEntryId = queueEntryFromTrack(currentTrack)?.id;
              const isCurrent = currentTrack.origin === "bilibili" &&
                currentEntryId === entry.id &&
                index === videoPartQueue.state.currentIndex;
              return (
                <li key={entry.id}>
                  <button className="queue-track-item" aria-current={isCurrent ? "true" : undefined} onClick={() => {
                    const state = setPlaybackMode(videoPartQueue.state, playerQueueMode(playMode));
                    const selection = selectQueueTrack(state, index);
                    setShowQueuePanel(false);
                    void playVideoPartQueueSelection(videoPartQueue, selection.selectedTrackId, selection.state);
                  }}>
                    <span className="queue-track-index">P{String(entry.page.page).padStart(2, "0")}</span>
                    <span className="queue-track-copy"><strong>{composeBilibiliTrackTitle(entry.video.title, entry.page.part, entry.page.page)}</strong><small>{entry.video.uploaderName} · {formatDuration(entry.page.durationSeconds)}</small></span>
                    {isCurrent ? <span className="queue-current-mark">正在播放</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      );
    } else if (playbackSource === "search" && realQueueState) {
      content = (
        <div className="queue-context">
          <div className="queue-context-heading"><strong>搜索播放队列</strong><span>{realQueue.length} 个视频</span></div>
          <ol className="queue-track-list">
            {realQueue.map((video, index) => {
              const isCurrent = index === realQueueState.currentIndex;
              return (
                <li key={video.bvid}>
                  <button className="queue-track-item" aria-current={isCurrent ? "true" : undefined} onClick={() => {
                    const state = setPlaybackMode(realQueueState, playerQueueMode(playMode));
                    const selection = selectQueueTrack(state, index);
                    setShowQueuePanel(false);
                    void prepareSearchVideoAction("play", video, realQueue, false, selection.state);
                  }}>
                    <span className="queue-track-index">{String(index + 1).padStart(2, "0")}</span>
                    <span className="queue-track-copy"><strong>{video.title}</strong><small>{video.uploaderName} · {video.durationText}</small></span>
                    {isCurrent ? <span className="queue-current-mark">正在播放</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      );
    } else if ((playbackSource === "daily" || playbackSource === "discovery") && libraryPlaybackQueue) {
      content = (
        <div className="queue-context">
          <div className="queue-context-heading"><strong>{playbackSource === "daily" ? "每日推荐" : "发现音乐"}</strong><span>{libraryPlaybackQueue.state.trackIds.length} 首</span></div>
          <ol className="queue-track-list">
            {libraryPlaybackQueue.state.trackIds.map((trackId, index) => {
              const track = libraryPlaybackQueue.tracksById.get(trackId);
              if (!track) return null;
              const isCurrent = index === libraryPlaybackQueue.state.currentIndex;
              const recommendationId = recommendationTrackId(track);
              const recommendationBlocked = playbackSource === "daily" && Boolean(
                recommendationId && blockedRecommendationTrackIds.has(recommendationId),
              );
              return (
                <li key={trackId}>
                  <button className={`queue-track-item${recommendationBlocked ? " is-blocked" : ""}`} disabled={recommendationBlocked} aria-current={isCurrent ? "true" : undefined} onClick={() => {
                    const state = setPlaybackMode(libraryPlaybackQueue.state, playerQueueMode(playMode));
                    const selection = selectQueueTrack(state, index);
                    setShowQueuePanel(false);
                    void playFiniteLibraryQueueSelection(libraryPlaybackQueue, selection.selectedTrackId, selection.state);
                  }}>
                    <span className="queue-track-index">{recommendationBlocked ? "−" : String(index + 1).padStart(2, "0")}</span>
                    <span className="queue-track-copy"><strong>{track.title}</strong><small>{recommendationBlocked ? "已减少推荐 · 播放时跳过" : `${track.artist} · ${track.duration}`}</small></span>
                    {isCurrent ? <span className="queue-current-mark">正在播放</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      );
    } else {
      content = <div className="queue-empty-state"><Icon name="playlist" size={24} /><div><strong>当前没有播放队列</strong><p>选择一首歌曲开始播放。</p></div></div>;
    }
    return (
      <div ref={queuePanelRef} id="playback-queue-panel" className="login-popover queue-panel" role="dialog" aria-modal="false" aria-labelledby="playback-queue-title" tabIndex={-1}>
        <div className="queue-panel-heading"><strong id="playback-queue-title">播放队列</strong></div>
        {content}
      </div>
    );
  };

  const renderUploaderSpace = () => {
    if (uploaderSpace.phase === "idle") {
      return <section className="page-section"><div className="empty-state"><Icon name="user" size={30} /><h2>还没有打开 UP 主主页</h2><p>可以从右上角账号菜单或 UP 主搜索结果进入。</p></div></section>;
    }
    const { identity } = uploaderSpace;
    const avatarUrl = trustedBilibiliImageUrl(identity.avatarUrl);
    const profileHeader = (
      <div className="uploader-space-header">
        {avatarUrl ? <img src={avatarUrl} alt="" /> : <span className="uploader-avatar tone-coral">{identity.name.slice(0, 1)}</span>}
        <div><span className="section-kicker">B 站 UP 主空间</span><h1>{identity.name}</h1><p>UID {identity.mid}</p></div>
        <button className="secondary-button" onClick={() => void openBilibiliUploader(identity)}>浏览器打开完整空间</button>
      </div>
    );
    if (uploaderSpace.phase === "loading") {
      return <section className="page-section">{profileHeader}<div className="empty-state" aria-live="polite"><span className="state-spinner" /><h2>正在读取投稿</h2></div></section>;
    }
    if (uploaderSpace.phase === "error") {
      return <section className="page-section">{profileHeader}<div className="actionable-state is-error" role="alert"><AppNoticeIcon level="error" /><div><strong>{uploaderSpace.error.title}</strong><p>{uploaderSpace.error.detail}</p><small>{uploaderSpace.error.action}</small></div><button className="secondary-button" onClick={() => void loadUploaderSpacePage(identity, uploaderSpace.page)}>重试第 {uploaderSpace.page} 页</button></div></section>;
    }
    const { data } = uploaderSpace;
    const tracks = data.items.map(videoToTrack);
    const albumPanel = uploaderAlbums.phase === "loading" && uploaderAlbums.identity.mid === identity.mid
      ? <div className="uploader-albums"><div className="result-provenance"><strong>专辑</strong></div><div className="empty-state" aria-live="polite"><span className="state-spinner" /><h2>正在读取专辑</h2></div></div>
      : uploaderAlbums.phase === "error" && uploaderAlbums.identity.mid === identity.mid
        ? <div className="uploader-albums"><div className="result-provenance"><strong>专辑</strong></div><div className="actionable-state is-error" role="alert"><AppNoticeIcon level="error" /><div><strong>{uploaderAlbums.error.title}</strong><p>{uploaderAlbums.error.detail}</p><small>{uploaderAlbums.error.action}</small></div><button className="secondary-button" onClick={() => void loadUploaderAlbumsPage(identity, uploaderAlbums.page)}>重试</button></div></div>
        : uploaderAlbums.phase === "success" && uploaderAlbums.identity.mid === identity.mid
          ? <div className="uploader-albums"><div className="result-provenance"><strong>专辑 · 第 {uploaderAlbums.data.page} 页</strong><span>{uploaderAlbums.data.reportedTotal} 张</span></div>{uploaderAlbums.data.items.length ? <div className="search-album-list">{uploaderAlbums.data.items.map((album, index) => { const cover = trustedBilibiliImageUrl(album.coverUrl); return <article className="search-album-card" key={album.seasonId}><button className={`search-album-cover tone-${toneForIndex(index)}`} onClick={() => void openUploaderAlbum(album)} aria-label={`打开专辑 ${album.title}`}>{cover ? <img src={cover} alt="" /> : <span>{album.title.slice(0, 1)}</span>}<small>{album.totalItems} 首</small></button><button className="search-album-copy" onClick={() => void openUploaderAlbum(album)}><strong>{album.title}</strong><span>B 站合集</span><small>{album.totalItems} 首</small></button><div className="search-album-actions"><button className="secondary-button" onClick={() => void openUploaderAlbum(album)}>查看专辑</button></div></article>; })}</div> : <div className="empty-state"><Icon name="album" size={28} /><h2>这个 UP 主还没有公开专辑</h2></div>}<div className="search-tabs" aria-label="UP 主专辑分页"><button disabled={uploaderAlbums.data.page <= 1} onClick={() => void loadUploaderAlbumsPage(identity, uploaderAlbums.data.page - 1)}>上一页</button><span>第 {uploaderAlbums.data.page} 页</span><button disabled={uploaderAlbums.data.page * uploaderAlbums.data.pageSize >= uploaderAlbums.data.reportedTotal} onClick={() => void loadUploaderAlbumsPage(identity, uploaderAlbums.data.page + 1)}>下一页</button></div></div>
          : null;
    return (
      <section className="page-section uploader-space-page">
        {profileHeader}
        {albumPanel}
        <div className="result-provenance"><strong>投稿 · 第 {data.page} 页</strong><span>{data.totalItems} 条</span></div>
        {renderPendingSearchVideoAction()}
        {data.items.length ? <TrackTable
          tracks={tracks}
          onOpenDetails={(track) => openTrackDetails(track)}
          liked={liked}
          onPlay={(track) => { const video = data.items.find(({ bvid }) => bvid === track.bvid); if (video) void prepareSearchVideoAction("play", video, data.items, false); }}
          onLike={(track) => { const video = data.items.find(({ bvid }) => bvid === track.bvid); if (video) void prepareSearchVideoAction("toggle_like", video, data.items, false); }}
          onAddToPlaylist={(track) => { const video = data.items.find(({ bvid }) => bvid === track.bvid); if (video) void prepareSearchVideoAction("add_to_playlist", video, data.items, false); }}
          onOpenSource={(track) => void openBilibiliSource(track)}
          onOpenContextMenu={openSongContextMenu}
        /> : <div className="empty-state"><Icon name="album" size={28} /><h2>这一页没有公开投稿</h2><p>可返回上一页或在浏览器中查看完整空间。</p></div>}
        <div className="search-tabs" aria-label="UP 主投稿分页">
          <button disabled={data.page <= 1} onClick={() => void loadUploaderSpacePage(identity, data.page - 1)}>上一页</button>
          <span>第 {data.page} / {Math.max(1, data.totalPages)} 页</span>
          <button disabled={data.page >= data.totalPages} onClick={() => void loadUploaderSpacePage(identity, data.page + 1)}>下一页</button>
        </div>
      </section>
    );
  };

  const renderSearchAlbum = () => {
    const savedAlbum = selectedSavedAlbumBvid
      ? savedAlbums.find(({ id }) => id === selectedSavedAlbumBvid) ?? null
      : null;
    const album = selectedSearchAlbum ?? (savedAlbum ? albumViewFromSaved(savedAlbum) : null);
    if (!album) {
      return <section className="page-section"><div className="empty-state"><Icon name="album" size={30} /><h2>没有可展示的专辑</h2><p>请返回搜索结果重新选择多分 P 视频。</p><button className="secondary-button" onClick={navigateBack} disabled={!canNavigateBack}>返回</button></div></section>;
    }
    const coverUrl = trustedBilibiliImageUrl(album.coverUrl);
    const songs: ClassifiedSearchSong[] = album.tracks.map(({ video, page }) => ({
      video, page, displayTitle: composeBilibiliTrackTitle(video.title, page.part, page.page),
    }));
    const tracks = songs.map((song, index) => {
      const track = classifiedSearchSongToTrack(song, index);
      const savedPart = savedAlbum?.parts.find(({ bvid, cid }) => bvid === song.video.bvid && cid === String(song.page.cid));
      if (savedPart?.availability !== "unavailable" || !track.librarySource) {
        return { ...track, title: song.page.part || song.video.title };
      }
      const now = new Date().toISOString();
      const libraryTrack: LibraryTrack = {
        id: deterministicTrackId(track.bvid!, track.cid!),
        bvid: track.bvid!,
        cid: track.cid!,
        bilibiliSnapshot: track.librarySource.snapshot,
        availability: "unavailable",
        unavailableReason: "该分 P 已不在 B 站当前专辑中",
        createdAt: now,
        updatedAt: now,
      };
      return { ...track, title: song.page.part || song.video.title, libraryTrack };
    });
    const isSaved = savedAlbums.some(({ id }) => id === album.id);
    return (
      <section className="page-section album-detail-page">
        <header className="album-detail-header">
          <div className={`album-detail-cover tone-${toneForIndex(0)}`}>
            {coverUrl ? <img src={coverUrl} alt="" /> : <span>{album.title.slice(0, 1)}</span>}
            <small>{album.tracks.length} 首</small>
          </div>
          <div className="album-detail-copy">
            <span className="section-kicker">{album.source.kind === "season" ? "B 站合集" : "多分 P 视频"}</span>
            <h1>{album.title}</h1>
            <p>{album.uploaderName}</p>
            <small>共 {album.tracks.length} 首 · {formatDuration(album.totalDurationSeconds)}</small>
            <div className="album-detail-actions">
              <button className="primary-button" onClick={() => void playAlbumImmediately(album)}><Icon name="play" size={16} />立即播放</button>
              <button className="secondary-button" onClick={() => appendAlbumToPlaybackQueue(album)}><Icon name="playlist" size={16} />添加到播放列表</button>
              <button className="secondary-button" onClick={() => setPendingAlbumPlaylistBvid((current) => current === album.id ? null : album.id)}><Icon name="collection" size={16} />全部添加至歌单</button>
              <button className={isSaved ? "secondary-button is-liked" : "secondary-button"} onClick={() => void (isSaved ? removeSavedAlbum(savedAlbums.find(({ id }) => id === album.id)!) : saveAlbum(album))}><Icon name="heart" size={16} />{isSaved ? "取消收藏专辑" : "收藏专辑"}</button>
            </div>
          </div>
        </header>
        {pendingAlbumPlaylistBvid === album.id ? <div className="album-playlist-picker"><strong>全部添加至哪个歌单？</strong><div>{musicLibrary.state.aggregate.library.playlists.map((playlist) => <button key={playlist.id} className="secondary-button" onClick={() => void addAlbumToLocalPlaylist(album, playlist.id)}>{playlist.name}</button>)}</div></div> : null}
        {renderPendingSearchVideoAction()}
        {album.sections.map((section) => {
          const sectionTracks = tracks.filter((track) => album.tracks.some(({ video, page, sectionId }) => sectionId === section.id && video.bvid === track.bvid && String(page.cid) === track.cid));
          if (!sectionTracks.length) return null;
          return <section className="album-track-section" key={section.id}>{album.sections.length > 1 || album.source.kind === "season" ? <h2>{section.title || "歌曲"}</h2> : null}<TrackTable
            tracks={sectionTracks}
            onOpenDetails={(track) => openTrackDetails(track)}
            onPlay={(track) => {
              const selected = album.tracks.find(({ video, page }) => video.bvid === track.bvid && String(page.cid) === track.cid);
              if (selected) void playAlbumPart(selected);
            }}
            liked={liked}
            onLike={(track) => void toggleLike(track)}
            onAddToPlaylist={(track) => {
              const song = songs.find(({ video, page }) => video.bvid === track.bvid && String(page.cid) === track.cid);
              if (song) setPendingSearchVideoAction({ kind: "add_to_playlist", video: song.video, pages: [song.page], selectedCid: song.page.cid, queue: [], recordSearchClick: false });
            }}
            onOpenSource={(track) => void openBilibiliSource(track)}
            onOpenContextMenu={openSongContextMenu}
          /></section>;
        })}
      </section>
    );
  };

  const renderTrackDetail = () => {
    if (!trackDetail) {
      return <section className="page-section"><div className="empty-state"><Icon name="album" size={30} /><h2>没有可展示的歌曲</h2><button className="secondary-button" onClick={navigateBack} disabled={!canNavigateBack}>返回</button></div></section>;
    }
    const { track, recommendationContext, albums } = trackDetail;
    const snapshot = track.librarySource?.snapshot ?? track.libraryTrack?.bilibiliSnapshot;
    const coverUrl = trustedBilibiliImageUrl(track.coverUrl ?? snapshot?.coverUrl ?? "");
    const recommendationId = recommendationTrackId(track);
    const recommendationBlocked = Boolean(
      recommendationId && blockedRecommendationTrackIds.has(recommendationId),
    );
    const recommendationUndoable = Boolean(
      recommendationId && undoableRecommendationTrackIds.has(recommendationId),
    );
    const queueEntry = queueEntryFromTrack(track);
    return (
      <section className="page-section track-detail-page">
        <header className="track-detail-header">
          <div className={`track-detail-cover tone-${track.tone}`}>
            {coverUrl ? <img src={coverUrl} alt="" /> : <span>{track.title.slice(0, 1)}</span>}
          </div>
          <div className="track-detail-copy">
            <span className="section-kicker">歌曲详情</span>
            <h1>{track.title}</h1>
            <p>{track.artist}</p>
            <div className="track-detail-actions">
              <button className="primary-button" onClick={() => void playTrackFromDetails(track)} disabled={recommendationBlocked}><Icon name="play" size={16} />播放</button>
              <button className={liked.has(track.id) ? "secondary-button is-liked" : "secondary-button"} onClick={() => void toggleLike(track)} disabled={track.origin !== "bilibili"}><Icon name="heart" size={16} />{liked.has(track.id) ? "已喜欢" : "喜欢"}</button>
              {queueEntry ? <button className="secondary-button" onClick={() => setPendingSearchVideoAction({ kind: "add_to_playlist", video: queueEntry.video, pages: [queueEntry.page], selectedCid: queueEntry.page.cid, queue: [], recordSearchClick: false })}><Icon name="playlist" size={16} />加入歌单</button> : null}
              {recommendationContext === "daily" && recommendationId ? recommendationBlocked && recommendationUndoable ? <button className="secondary-button" onClick={() => void undoRecommendationForTrack(track)} disabled={musicLibrary.state.phase === "saving"}><Icon name="undo" size={16} />撤销减少推荐</button> : <button className="secondary-button" onClick={() => void reduceRecommendationForTrack(track, "daily")} disabled={musicLibrary.state.phase === "saving"}><Icon name="ban" size={16} />减少推荐</button> : null}
              {albums.phase === "success" && albums.videoAlbum ? <button className="secondary-button" onClick={() => { setSelectedSavedAlbumBvid(null); setSelectedSearchAlbum(albums.videoAlbum); navigateTo("album"); }}><Icon name="album" size={16} />查看全部分 P</button> : null}
              {albums.phase === "success" && albums.seasonAlbum ? <button className="secondary-button" onClick={() => { setSelectedSavedAlbumBvid(null); setSelectedSearchAlbum(albums.seasonAlbum); navigateTo("album"); }}><Icon name="album" size={16} />查看所属专辑</button> : null}
              {albums.phase === "loading" ? <span className="track-detail-context-status">正在读取所属专辑…</span> : null}
              {track.origin === "bilibili" ? <button className="text-button" onClick={() => void openBilibiliSource(track)}>打开源视频<Icon name="arrow" size={15} /></button> : null}
            </div>
          </div>
        </header>
        {renderPendingSearchVideoAction()}
        <dl className="track-detail-metadata">
          {snapshot ? <><div><dt>视频</dt><dd>{snapshot.title}</dd></div><div><dt>分 P</dt><dd>P{snapshot.pageNumber}{snapshot.pageTitle ? ` · ${snapshot.pageTitle}` : ""}</dd></div></> : null}
          <div><dt>UP 主</dt><dd>{track.artist}</dd></div>
          <div><dt>时长</dt><dd>{track.duration}</dd></div>
          {track.libraryTrack ? <div><dt>播放源</dt><dd>{track.libraryTrack.availability === "available" ? "可用" : track.libraryTrack.availability === "unavailable" ? track.libraryTrack.unavailableReason ?? "不可用" : "尚未确认"}</dd></div> : null}
        </dl>
        {snapshot?.description ? <section className="track-detail-description"><h2>简介</h2><p>{snapshot.description}</p></section> : null}
      </section>
    );
  };

  const renderSavedAlbums = () => (
    <section className="page-section">
      <div className="page-title compact-title"><div><span className="section-kicker">我的音乐</span><h1>收藏专辑</h1><p>自动检查新增分 P；已加入歌单的内容保持不变。</p></div><button className="secondary-button" disabled={!savedAlbums.length || refreshingSavedAlbumBvid !== null} onClick={() => void refreshAllSavedAlbums()}><Icon name="refresh" size={16} />刷新全部</button></div>
      {savedAlbums.length ? <div className="search-album-list">{savedAlbums.map((album, index) => {
        const albumView = albumViewFromSaved(album);
        const coverUrl = trustedBilibiliImageUrl(album.coverUrl);
        const unavailableCount = album.parts.filter(({ availability }) => availability === "unavailable").length;
        return <article key={album.id} className="search-album-card"><button className={`search-album-cover tone-${toneForIndex(index)}`} onClick={() => void openSavedAlbum(album)} aria-label={`打开收藏专辑 ${album.title}`}>{coverUrl ? <img src={coverUrl} alt="" /> : <span>{album.title.slice(0, 1)}</span>}<small>{album.parts.length} 首</small></button><button className="search-album-copy" onClick={() => void openSavedAlbum(album)}><strong>{album.title}</strong><span>{album.source.kind === "season" ? "B 站合集" : "多分 P 视频"} · {album.uploaderName}</span><small>上次检查 {new Date(album.lastCheckedAt).toLocaleString("zh-CN")}{unavailableCount ? ` · ${unavailableCount} 首不可用` : ""}</small></button><div className="search-album-actions"><button className="primary-button" onClick={() => void playAlbumImmediately(albumView)}><Icon name="play" size={15} />立即播放</button><button className="secondary-button" onClick={() => appendAlbumToPlaybackQueue(albumView)}><Icon name="playlist" size={15} />添加到播放列表</button><button className="icon-button" title="取消收藏专辑" aria-label={`取消收藏专辑 ${album.title}`} onClick={() => void removeSavedAlbum(album)}><Icon name="remove" size={16} /></button></div></article>;
      })}</div> : <div className="empty-state"><Icon name="album" size={30} /><h2>还没有收藏专辑</h2><p>收藏后会自动检查新增分 P。</p><button className="secondary-button" onClick={() => navigateTo("search")}>去搜索专辑</button></div>}
    </section>
  );

  const playRecentTrack = async (track: Track, tracks: readonly Track[]) => {
    const entries = tracks.flatMap((candidate) => {
      const entry = queueEntryFromTrack(candidate);
      return entry ? [entry] : [];
    });
    const selected = queueEntryFromTrack(track);
    if (!selected) return;
    const queue = activateConcretePlaybackQueue(entries, selected.id, "最近播放");
    await playBilibiliVideoPage(selected.video, selected.page, [], { videoPartQueue: queue });
  };

  const renderRecent = () => {
    const tracks = listeningHistory.recentTracks.map(recentListeningTrackToTrack);
    return <section className="page-section"><div className="page-title compact-title"><div><span className="section-kicker">我的音乐</span><h1>最近播放</h1><p>最近 100 首</p></div></div>{tracks.length ? <TrackTable tracks={tracks} onPlay={(track) => void playRecentTrack(track, tracks)} onOpenDetails={(track) => openTrackDetails(track)} liked={liked} onLike={toggleLike} onAddToPlaylist={(track) => { const entry = queueEntryFromTrack(track); if (!entry) return; setPendingSearchVideoAction({ kind: "add_to_playlist", video: entry.video, pages: [entry.page], selectedCid: Number(track.cid), queue: [], recordSearchClick: false }); }} onOpenSource={(track) => void openBilibiliSource(track)} onOpenContextMenu={openSongContextMenu} /> : <div className="empty-state"><Icon name="recent" size={30} /><h2>还没有最近播放</h2><p>歌曲开始播放后会出现在这里。</p></div>}</section>;
  };

  const renderStatistics = () => {
    const stats = listeningHistoryStoreRef.current!.statistics(statisticsRange, localDateKey(new Date()));
    const ranking = (title: string, items: readonly { key: string; label: string; playedDurationMillis: number; qualifiedPlayCount: number }[]) => <section className="statistics-ranking"><h2>{title}</h2>{items.slice(0, 10).map((item, index) => <div key={item.key}><span>{String(index + 1).padStart(2, "0")}</span><strong>{item.label}</strong><small>{formatListeningDuration(item.playedDurationMillis)} · {item.qualifiedPlayCount} 次</small></div>)}</section>;
    return <section className="page-section"><div className="page-title compact-title"><div><span className="section-kicker">我的音乐</span><h1>听歌统计</h1><p>仅保存在本机</p></div></div><div className="search-tabs statistics-range" aria-label="统计时间范围">{(["7d", "30d", "all"] as const).map((range) => <button key={range} aria-pressed={statisticsRange === range} onClick={() => setStatisticsRange(range)}>{range === "7d" ? "最近 7 天" : range === "30d" ? "最近 30 天" : "全部时间"}</button>)}</div><div className="statistics-summary"><article><span>累计听歌</span><strong>{formatListeningDuration(stats.totalPlayedDurationMillis)}</strong></article><article><span>有效播放</span><strong>{stats.totalQualifiedPlayCount} 次</strong></article></div><div className="statistics-grid">{ranking("常听 UP 主", stats.byUploader)}{ranking("常听视频 / 专辑", stats.byVideo)}{ranking("常听歌曲", stats.byTrack)}</div></section>;
  };

  const renderContent = () => {
    if (activeSection === "discover") return renderDiscovery();
    if (activeSection === "daily") return renderDaily();
    if (activeSection === "radio") return renderRadio();
    if (activeSection === "search") return renderSearch();
    if (activeSection === "uploader") return renderUploaderSpace();
    if (activeSection === "album") return renderSearchAlbum();
    if (activeSection === "track_detail") return renderTrackDetail();
    if (activeSection === "saved_albums") return renderSavedAlbums();
    if (activeSection === "recent") return renderRecent();
    if (activeSection === "statistics") return renderStatistics();
    if (activeSection === "settings") return renderSettings();
    return renderPlaylist(activeSection);
  };

  const visibleLibraryNotice: AppNotice | null = libraryNotice ?? recommendationNotice ?? (
    musicLibrary.state.phase === "error" && musicLibrary.state.error
      ? appNotice("error", {
          title: "本地音乐库不可用",
          detail: musicLibrary.state.error,
          action: "检查同步目录内容与权限后重试；损坏或旧版快照不会被静默覆盖。",
        })
      : null
  );
  const activeGlobalNotice = playbackError
    ? appNotice("error", playbackError)
    : visibleLibraryNotice;
  const localQueueActive = playbackSource === "local_playlist" && localPlaylistQueue;
  const hasCurrentRealTrack = currentTrack.origin === "bilibili";
  const activeFiniteQueueState = localQueueActive
    ? localPlaylistQueue.state
    : playbackSource === "video_parts"
      ? videoPartQueue?.state ?? null
    : playbackSource === "search"
      ? realQueueState
      : playbackSource === "daily" || playbackSource === "discovery"
        ? libraryPlaybackQueue?.state ?? null
        : null;
  const dailyQueueHasPlayableTrack = (direction: -1 | 1) => {
    if (playbackSource !== "daily" || !libraryPlaybackQueue) return null;
    return libraryPlaybackQueue.state.trackIds.some((trackId, index) => {
      if (index === libraryPlaybackQueue.state.currentIndex) return false;
      if (playMode !== "shuffle" && direction === -1 && index >= libraryPlaybackQueue.state.currentIndex) return false;
      if (playMode !== "shuffle" && direction === 1 && index <= libraryPlaybackQueue.state.currentIndex) return false;
      const candidate = libraryPlaybackQueue.tracksById.get(trackId);
      const recommendationId = candidate ? recommendationTrackId(candidate) : null;
      return Boolean(recommendationId && !blockedRecommendationTrackIds.has(recommendationId));
    });
  };
  const previousTrackDisabled = !hasCurrentRealTrack || playbackSource === "radio" || !activeFiniteQueueState || (
    playbackSource === "daily"
      ? !dailyQueueHasPlayableTrack(-1)
      : activeFiniteQueueState.mode !== "shuffle" && activeFiniteQueueState.currentIndex <= 0
  );
  const nextTrackDisabled = !hasCurrentRealTrack || playbackSource !== "radio" && (
    !activeFiniteQueueState ||
    (playbackSource === "daily"
      ? !dailyQueueHasPlayableTrack(1)
      : activeFiniteQueueState.mode !== "shuffle" && activeFiniteQueueState.currentIndex >= activeFiniteQueueState.trackIds.length - 1)
  );
  const visibleQueueCount = playbackSource === "radio"
    ? "逐首"
    : localQueueActive
      ? localPlaylistQueue.state.trackIds.length
      : activeFiniteQueueState
        ? activeFiniteQueueState.trackIds.length
        : 0;
  const currentTrackCoverUrl = trustedBilibiliImageUrl(
    currentTrack.coverUrl ??
    currentTrack.librarySource?.snapshot.coverUrl ??
    currentTrack.libraryTrack?.bilibiliSnapshot.coverUrl ??
    "",
  );

  return (
    <div className="amadeus-app">
      <header className="topbar" onMouseDown={beginWindowDrag}>
        <div className="window-drag-strip" aria-hidden="true" />
        <div className="titlebar-drag" aria-hidden="true" />
        <div className="topbar-search-row">
          <button className="main-back-button" type="button" onClick={navigateBack} disabled={!canNavigateBack} aria-label="返回上一页" title={canNavigateBack ? "返回上一页" : "没有更早的页面"}><Icon name="return" size={17} /></button>
          <form className="global-search" onSubmit={submitSearch}><Icon name="search" size={16} /><input ref={searchInputRef} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="搜索歌曲、专辑或 UP 主" aria-label="搜索歌曲、专辑或 UP 主" /><kbd>⌘ K</kbd></form>
        </div>
        <div className="topbar-actions">
          <button className={activeSection === "settings" ? "settings-button is-active" : "settings-button"} type="button" onClick={() => { setShowLogin(false); navigateTo("settings"); }} aria-label="打开设置" aria-current={activeSection === "settings" ? "page" : undefined} title="设置"><Icon name="settings" size={18} /></button>
          <div className="account-area">
          <button ref={accountButtonRef} className="account-button" onClick={openLogin} aria-expanded={showLogin}><span className="avatar">{accountProfile.phase === "success" && trustedBilibiliImageUrl(accountProfile.profile.avatarUrl) ? <img src={trustedBilibiliImageUrl(accountProfile.profile.avatarUrl)!} alt="" /> : <Icon name="user" size={16} />}</span><span className="account-label">{authStatusError ? "登录状态异常" : accountProfile.phase === "success" ? accountProfile.profile.name : authAccountLabels[bilibiliAuth.authStatus.state]}</span></button>
          {showLogin && <div ref={loginPopoverRef} className="login-popover" role="dialog" aria-label="B 站账号状态">{renderLoginPopover()}</div>}
          </div>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar" aria-label="主导航">
          <button className="brand sidebar-brand" onClick={() => navigateTo("discover")} aria-label="返回发现音乐"><img className="brand-mark" src={amadeusIcon} alt="" /><span><strong>Amadeus</strong><small>BILIBILI MUSIC</small></span></button>
          <nav>
            {navigation.map((group) => <div className="nav-group" key={group.label}><span className="nav-label">{group.label}</span>{group.items.map((item) => <button key={item.id} className={activeSection === item.id ? "nav-item is-active" : "nav-item"} onClick={() => navigateTo(item.id)}><SidebarNavContent icon={item.icon} label={item.label} count={item.count} /></button>)}</div>)}
            <div className="nav-group">
              <span className="nav-label">我的音乐</span>
              {(() => {
                const likedPlaylist = musicLibrary.state.aggregate.library.playlists.find(({ kind }) => kind === "liked");
                const likedCount = likedPlaylist ? musicLibrary.state.aggregate.library.entries.filter(({ playlistId }) => playlistId === likedPlaylist.id).length : 0;
                return <><button className={activeSection === "liked" ? "nav-item is-active" : "nav-item"} onClick={() => navigateTo("liked")}><SidebarNavContent icon="heart" label="我喜欢的音乐" count={likedCount} /></button><button className={activeSection === "saved_albums" ? "nav-item is-active" : "nav-item"} onClick={() => navigateTo("saved_albums")}><SidebarNavContent icon="album" label="收藏专辑" count={savedAlbums.length} /></button><button className={activeSection === "recent" ? "nav-item is-active" : "nav-item"} onClick={() => navigateTo("recent")}><SidebarNavContent icon="recent" label="最近播放" count={listeningHistory.recentTracks.length} /></button><button className={activeSection === "statistics" ? "nav-item is-active" : "nav-item"} onClick={() => navigateTo("statistics")}><SidebarNavContent icon="statistics" label="听歌统计" /></button></>;
              })()}
            </div>
            <div className="nav-group">
              <div className="nav-label playlist-nav-label"><span>我的歌单</span><button className="playlist-add-button" type="button" onClick={() => dispatchPlaylistEditor({ type: "open_create" })} aria-label="新建歌单" data-tooltip="新建歌单"><span aria-hidden="true">＋</span></button></div>
              {playlistEditor.mode === "creating" ? (
                <form className="playlist-create-form" onSubmit={(event) => void submitPlaylistEditor(event)}>
                  <input autoFocus value={playlistEditor.name} onChange={(event) => dispatchPlaylistEditor({ type: "change_name", name: event.target.value })} placeholder="歌单名称" aria-label="新歌单名称" />
                  <div><button className="text-button" type="button" onClick={() => { setPendingNewPlaylistTrack(null); dispatchPlaylistEditor({ type: "close" }); }}>取消</button><button className="playlist-save-button" type="submit">保存</button></div>
                </form>
              ) : null}
              {musicLibrary.state.aggregate.library.playlists.filter(({ kind }) => kind === "regular").map((playlist) => {
              const sectionId: SectionId = `playlist:${playlist.id}`;
              const count = musicLibrary.state.aggregate.library.entries.filter(({ playlistId }) => playlistId === playlist.id).length;
              return <button key={playlist.id} className={activeSection === sectionId ? "nav-item is-active" : "nav-item"} onClick={() => navigateTo(sectionId)} onContextMenu={(event) => openPlaylistContextMenu(event, playlist)} onKeyDown={(event) => openPlaylistContextMenuFromKeyboard(event, playlist)} aria-haspopup="menu"><SidebarNavContent icon="playlist" label={playlist.name} count={count} /></button>;
              })}
            </div>
          </nav>
        </aside>

        <main className="main-content">{renderContent()}</main>
      </div>

      {playlistContextMenu ? <div ref={playlistContextMenuRef} className="playlist-context-menu" role={playlistContextMenu.mode === "actions" ? "menu" : "dialog"} aria-label={`${playlistContextMenu.name} 歌单操作`} style={{ left: playlistContextMenu.x, top: playlistContextMenu.y }}>
        {playlistContextMenu.mode === "actions" ? <>
          <button type="button" role="menuitem" onClick={() => setPlaylistContextMenu((current) => current ? { ...current, mode: "rename", draftName: current.name } : current)}>重命名</button>
          <button type="button" role="menuitem" disabled={musicLibrary.state.phase !== "ready"} onClick={() => {
            const menu = playlistContextMenu;
            const entryIds = musicLibrary.state.aggregate.library.entries.filter(({ playlistId }) => playlistId === menu.playlistId).map(({ id }) => id);
            navigateTo(`playlist:${menu.playlistId}`);
            beginPlaylistEdit(menu.playlistId, entryIds);
          }}>编辑歌单</button>
          <span className="playlist-context-separator" role="separator" />
          <button type="button" role="menuitem" className="is-danger" onClick={() => setPlaylistContextMenu((current) => current ? { ...current, mode: "confirm_delete" } : current)}>删除歌单</button>
        </> : null}
        {playlistContextMenu.mode === "rename" ? <form className="playlist-context-form" onSubmit={(event) => void submitPlaylistContextRename(event)}>
          <label htmlFor="playlist-context-name">重命名歌单</label>
          <input id="playlist-context-name" value={playlistContextMenu.draftName} onChange={(event) => setPlaylistContextMenu((current) => current ? { ...current, draftName: event.target.value } : current)} />
          <div><button type="button" onClick={() => setPlaylistContextMenu((current) => current ? { ...current, mode: "actions" } : current)}>取消</button><button type="submit" className="is-primary" disabled={!normalizedPlaylistName(playlistContextMenu.draftName) || musicLibrary.state.phase === "saving"}>保存</button></div>
        </form> : null}
        {playlistContextMenu.mode === "confirm_delete" ? <div className="playlist-context-confirm" role="alert">
          <strong>删除“{playlistContextMenu.name}”？</strong>
          <p>歌单条目会被移除，歌曲本身仍保留在音乐库中。</p>
          <div><button type="button" onClick={() => setPlaylistContextMenu((current) => current ? { ...current, mode: "actions" } : current)}>取消</button><button type="button" className="is-danger-solid" disabled={musicLibrary.state.phase === "saving"} onClick={() => void confirmPlaylistDeletion()}>{musicLibrary.state.phase === "saving" ? "正在删除…" : "确认删除"}</button></div>
        </div> : null}
      </div> : null}

      {songContextMenu ? <div ref={songContextMenuRef} className="song-context-menu" role={songContextMenu.mode === "actions" ? "menu" : "dialog"} aria-label={`${songContextMenu.track.title} 歌曲操作`} style={{ left: songContextMenu.x, top: songContextMenu.y }}>
        {songContextMenu.mode === "actions" ? <>
          <button type="button" role="menuitem" onClick={() => void playSongFromContextMenu(songContextMenu.track)}><Icon name="play" size={16} />播放</button>
          <button type="button" role="menuitem" onClick={() => void playSongNext(songContextMenu.track)}><Icon name="forward" size={16} />下一首播放</button>
          <button type="button" role="menuitem" onClick={() => { appendTracksToTemporaryQueue([songContextMenu.track]); setSongContextMenu(null); }}><Icon name="playlist" size={16} />添加到播放列表</button>
          <span role="separator" />
          <button type="button" role="menuitem" onClick={() => { void toggleLike(songContextMenu.track); setSongContextMenu(null); }}><Icon name="heart" size={16} />{liked.has(songContextMenu.track.id) ? "取消喜欢" : "我喜欢"}</button>
          <button type="button" role="menuitem" onClick={() => setSongContextMenu((current) => current ? { ...current, mode: "add_to_playlist" } : current)}><Icon name="playlist" size={16} />添加到本地歌单</button>
          <span role="separator" />
          <button type="button" role="menuitem" onClick={() => void openContainingAlbumFromMenu(songContextMenu.track)}><Icon name="album" size={16} />查看所在专辑或视频</button>
          {activeSection === "daily" ? <button type="button" role="menuitem" onClick={() => { void reduceRecommendationForTrack(songContextMenu.track, "daily"); setSongContextMenu(null); }}><Icon name="ban" size={16} />减少推荐</button> : null}
          {songContextMenu.track.libraryTrack ? <button type="button" role="menuitem" onClick={() => { void recheckTrackAvailability(songContextMenu.track); setSongContextMenu(null); }}><Icon name="refresh" size={16} />重新检查播放源</button> : null}
          <button type="button" role="menuitem" onClick={() => { void openBilibiliSource(songContextMenu.track); setSongContextMenu(null); }}><Icon name="arrow" size={16} />打开 B 站源页面</button>
        </> : <>
          <div className="song-context-heading"><button type="button" onClick={() => setSongContextMenu((current) => current ? { ...current, mode: "actions" } : current)} aria-label="返回歌曲操作"><Icon name="return" size={15} /></button><strong>添加到本地歌单</strong></div>
          <button type="button" onClick={() => { setPendingNewPlaylistTrack(songContextMenu.track); setSongContextMenu(null); dispatchPlaylistEditor({ type: "open_create" }); }}><span aria-hidden="true">＋</span>新建歌单</button>
          {musicLibrary.state.aggregate.library.playlists.filter(({ kind }) => kind === "regular").map((playlist) => <button type="button" key={playlist.id} onClick={() => void addSongToPlaylistFromMenu(songContextMenu.track, playlist.id)}><Icon name="playlist" size={15} />{playlist.name}</button>)}
        </>}
      </div> : null}

      {renderVideoPartPlaybackPage()}

      {playbackPhase === "resolving" && !activeGlobalNotice ? <div className="playback-alert" role="status" aria-live="polite"><span className="state-spinner" /><div><strong>正在准备 B 站音频</strong><span>读取分 P 并解析第一个分 P 的音频流。</span></div></div> : null}

      {activeGlobalNotice ? <div className={`app-notice app-notice-${activeGlobalNotice.level}`} role={activeGlobalNotice.level === "error" ? "alert" : "status"} aria-live={activeGlobalNotice.level === "error" ? "assertive" : "polite"}>
        <AppNoticeIcon level={activeGlobalNotice.level} />
        <div className={activeGlobalNotice.level === "success" ? "app-notice-copy is-compact" : "app-notice-copy"}>
          <strong>{activeGlobalNotice.title}</strong>
          {activeGlobalNotice.detail ? <span>{activeGlobalNotice.detail}</span> : null}
          {activeGlobalNotice.level !== "success" && activeGlobalNotice.action ? <small>{activeGlobalNotice.action}</small> : null}
        </div>
        {activeGlobalNotice.level !== "success" ? <button className="app-notice-close" onClick={() => { if (playbackError) setPlaybackError(null); else if (libraryNotice) setLibraryNotice(null); else setRecommendationNotice(null); }} aria-label={`关闭提醒：${activeGlobalNotice.title}`}>×</button> : null}
      </div> : null}

      {playModeToast ? <div key={playModeToast.id} className="play-mode-toast" role="status" aria-live="polite">{playModeToast.label}</div> : null}

      {recommendationUndoToast ? <div className="recommendation-undo-toast" role="status" aria-live="polite"><div><strong>已减少这首歌的推荐</strong><span>{recommendationUndoToast.title}</span></div><button type="button" onClick={() => void undoRecommendationForTrack(recommendationUndoToast)}>撤销</button></div> : null}

      {showVolumeControl ? <div ref={volumePopoverRef} id="player-volume-popover" className="volume-popover" role="dialog" aria-label="客户端音量"><button className="icon-button" type="button" onClick={togglePlayerMute} aria-label={playerVolume.volume === 0 ? "恢复音量" : "静音"}><Icon name={playerVolume.volume === 0 ? "volumeMuted" : "volume"} size={17} /></button><input type="range" min="0" max="100" step="1" value={Math.round(playerVolume.volume * 100)} onChange={(event) => changePlayerVolume(Number(event.target.value) / 100)} aria-label="客户端音量" /><output>{Math.round(playerVolume.volume * 100)}%</output></div> : null}

      {renderPlaybackQueuePanel()}
      <footer className="player-bar">
        <button className="now-playing-entry" type="button" onClick={() => openTrackDetails(currentTrack, playbackSource === "daily" ? "daily" : null)} disabled={!hasCurrentRealTrack} aria-label={hasCurrentRealTrack ? `查看 ${currentTrack.title} 的歌曲详情` : "尚未选择歌曲"}>
          <span className="now-cover" style={coverStyle(currentTrack.tone)} aria-hidden="true">{currentTrackCoverUrl ? <img src={currentTrackCoverUrl} alt="" /> : <span>A</span>}</span>
          <span className="now-meta"><strong>{currentTrack.title}</strong><span>{currentTrack.artist}</span></span>
        </button>
        <div className="player-controls">
          <div className="player-controls-buttons">
            <button className="skip-button" onClick={() => moveTrack(-1)} disabled={previousTrackDisabled} aria-label="上一首"><Icon name="back" size={20} /></button>
            <button className="main-play" onClick={() => void togglePlayback()} disabled={!videoPartAutoSkipWaiting && (!hasCurrentRealTrack || playbackPhase === "resolving")} aria-label={videoPartAutoSkipWaiting ? "停止自动跳过" : hasCurrentRealTrack ? isPlaying ? "暂停" : "播放" : "尚未选择歌曲"}>{videoPartAutoSkipWaiting || isPlaying ? <Icon name="pause" size={22} /> : <Icon name="play" size={22} />}</button>
            <button className="skip-button" onClick={() => moveTrack(1)} disabled={nextTrackDisabled} aria-label="下一首"><Icon name="forward" size={20} /></button>
          </div>
          <div className="player-timeline" aria-label="播放进度">
            <span>{formatDuration(Math.floor(playbackTime.currentSeconds))}</span>
            <input type="range" min="0" max={playbackTime.durationSeconds || 1} step="0.1" value={Math.min(playbackTime.currentSeconds, playbackTime.durationSeconds || 1)} disabled={!hasCurrentRealTrack || playbackTime.durationSeconds <= 0} onChange={(event) => changePlaybackPosition(Number(event.target.value))} aria-label="拖动播放进度" />
            <span>{playbackTime.durationSeconds > 0 ? formatDuration(Math.floor(playbackTime.durationSeconds)) : "--:--"}</span>
          </div>
        </div>
        <div className="player-context">
          {!hasCurrentRealTrack || playbackSource === "radio" ? <span className="play-status">{!hasCurrentRealTrack ? "尚未播放" : "猜你喜欢电台"}</span> : null}
          <button className={liked.has(currentTrack.id) ? "icon-button is-liked" : "icon-button"} onClick={() => void toggleLike(currentTrack)} disabled={!hasCurrentRealTrack} title="本地：我喜欢的音乐" aria-label={hasCurrentRealTrack ? liked.has(currentTrack.id) ? "从本地我喜欢的音乐移除" : "加入本地我喜欢的音乐" : "尚未选择歌曲"}><Icon name="heart" size={17} /></button>
          <button className="icon-button mode-button" type="button" onClick={cyclePlayMode} title={playMode === "order" ? "顺序播放" : playMode === "shuffle" ? "随机播放" : "单曲循环"} aria-label={`播放模式：${playMode === "order" ? "顺序播放" : playMode === "shuffle" ? "随机播放" : "单曲循环"}；点击切换`}><Icon name={playMode === "order" ? "order" : playMode === "shuffle" ? "shuffle" : "repeat"} size={17} /></button>
          <label className="player-quality" title={`实际播放：${actualAudioQuality ? audioQualityLabel(actualAudioQuality) : "尚未解析"}；默认偏好：${audioQualityLabel(audioQualityPreference)}`}><span>{actualAudioQuality ? audioQualityLabel(actualAudioQuality) : "音质"}</span><select value={actualAudioQuality ?? audioQualityPreference} disabled={!hasCurrentRealTrack || playbackPhase === "resolving"} onChange={(event) => void changeAudioQualityPreference(event.target.value as AudioQualityPreference)} aria-label={`切换当前音质；实际播放 ${actualAudioQuality ? audioQualityLabel(actualAudioQuality) : "尚未解析"}`}><option value="auto">自动最佳</option><option value="hi_res">Hi-Res</option><option value="192k">192K</option><option value="132k">132K</option><option value="64k">64K</option></select></label>
          <div className="volume-control">
            <button ref={volumeButtonRef} className={playerVolume.volume === 0 ? "icon-button is-muted" : "icon-button"} type="button" onClick={() => setShowVolumeControl((visible) => !visible)} aria-label={`客户端音量 ${Math.round(playerVolume.volume * 100)}%`} aria-expanded={showVolumeControl} aria-controls="player-volume-popover" title={`客户端音量 ${Math.round(playerVolume.volume * 100)}%`}><Icon name={playerVolume.volume === 0 ? "volumeMuted" : "volume"} size={18} /></button>
          </div>
          <button ref={queueButtonRef} className="queue-button" onClick={() => setShowQueuePanel((visible) => !visible)} aria-expanded={showQueuePanel} aria-controls="playback-queue-panel"><Icon name="playlist" size={17} />{playbackSource === "radio" ? "电台" : "队列"} <span>{visibleQueueCount}</span></button>
        </div>
      </footer>
      <audio ref={audioRef} hidden preload="none" />
    </div>
  );
}

export default App;
