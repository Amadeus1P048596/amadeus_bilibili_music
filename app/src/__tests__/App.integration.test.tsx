// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MusicLibraryAggregate } from "../application/musicLibraryAggregate";
import type { Track } from "../domain/track";
import App from "../App";

const testBoundary = vi.hoisted(() => ({
  aggregate: undefined as unknown as MusicLibraryAggregate,
  libraryPhase: "unconfigured" as "unconfigured" | "ready" | "saving",
  searchState: { phase: "idle" } as unknown,
  getVideoPages: vi.fn(),
  getVideoContext: vi.fn(),
  getMusicRanking: vi.fn(),
  listUploaderCollections: vi.fn(),
  listCollectionItems: vi.fn(),
  resolveAudio: vi.fn(),
  recommendationsState: {
    phase: "cold_start",
    result: {
      kind: "cold_start",
      diagnostics: { seedCount: 0, candidateCount: 0, items: [] },
    },
  } as unknown,
  mediaPlay: vi.fn<() => Promise<void>>(),
  musicLibraryMutation: vi.fn<() => Promise<unknown>>(),
  musicLibraryApplyEdit: vi.fn(),
  openUrl: vi.fn<() => Promise<void>>(),
  recommendationBehavior: vi.fn<() => Promise<void>>(),
  search: vi.fn<() => Promise<void>>(),
  startDragging: vi.fn<() => Promise<void>>(),
  scrollCurrentPlaybackQueueItemIntoView: vi.fn(),
  configureSystemMenuBarPlayer: vi.fn<() => Promise<void>>(),
  updateSystemPlayerState: vi.fn<() => Promise<void>>(),
  subscribeToSystemPlayerControls: vi.fn<() => Promise<() => void>>(),
  noOp: () => undefined,
  resolved: async () => undefined,
}));

function emptyAggregate(): MusicLibraryAggregate {
  return {
    tracks: [],
    library: {
      playlists: [
        { id: "liked", kind: "liked", name: "我喜欢的音乐" },
      ],
      entries: [],
    },
    recommendationBlocklist: { blockedTrackIds: [] },
  };
}

function aggregateWithUnavailableLikedTrack(): MusicLibraryAggregate {
  const track: Track = {
    id: "track-unavailable",
    bvid: "BV1Unavailable",
    cid: "101",
    bilibiliSnapshot: {
      aid: 1,
      title: "已经下架的歌",
      uploaderName: "测试 UP 主",
      uploaderMid: 42,
      durationText: "03:21",
      coverUrl: "https://example.invalid/cover.jpg",
      description: "",
      publishedAt: 1_700_000_000,
      pageNumber: 1,
      pageTitle: "P1",
      pageDurationSeconds: 201,
    },
    availability: "unavailable",
    unavailableReason: "B 站视频或分 P 已不可用",
    createdAt: "2026-08-11T00:00:00.000Z",
    updatedAt: "2026-08-11T00:00:00.000Z",
  };
  return {
    tracks: [track],
    library: {
      playlists: [
        { id: "liked", kind: "liked", name: "我喜欢的音乐" },
      ],
      entries: [
        { id: "liked-entry", playlistId: "liked", trackId: track.id },
      ],
    },
    recommendationBlocklist: { blockedTrackIds: [] },
  };
}

function aggregateWithRegularPlaylist(): MusicLibraryAggregate {
  const tracks = [
    recommendationTrack("track-a", "101", "第一首"),
    recommendationTrack("track-b", "102", "第二首"),
  ];
  return {
    tracks,
    library: {
      playlists: [
        { id: "liked", kind: "liked", name: "我喜欢的音乐" },
        { id: "playlist-a", kind: "regular", name: "测试歌单" },
      ],
      entries: [
        { id: "entry-a", playlistId: "playlist-a", trackId: "track-a" },
        { id: "entry-b", playlistId: "playlist-a", trackId: "track-b" },
      ],
    },
    recommendationBlocklist: { blockedTrackIds: [] },
  };
}

function recommendationTrack(id: string, cid: string, pageTitle: string): Track {
  return {
    id,
    bvid: "BV-recommendation",
    cid,
    bilibiliSnapshot: {
      aid: 9,
      title: "推荐现场合集",
      uploaderName: "推荐 UP",
      uploaderMid: 99,
      durationText: "198:48",
      coverUrl: "",
      description: "",
      publishedAt: 0,
      pageNumber: Number(cid),
      pageTitle,
      pageDurationSeconds: 180,
    },
    availability: "available",
    unavailableReason: null,
    createdAt: "2026-08-17T00:00:00.000Z",
    updatedAt: "2026-08-17T00:00:00.000Z",
  };
}

async function expectNoHeadlessAccessibilityViolations(
  container: HTMLElement,
): Promise<void> {
  const result = await axe.run(container, {
    rules: {
      // jsdom has no layout or painted colors. Contrast remains a rendered-app
      // and assistive-technology verification boundary.
      "color-contrast": { enabled: false },
    },
  });
  const summary = result.violations
    .map(
      ({ id, help, nodes }) =>
        `${id}: ${help}\n${nodes.map(({ html }) => `  ${html}`).join("\n")}`,
    )
    .join("\n");
  expect(result.violations, summary).toEqual([]);
}

vi.mock("@tauri-apps/plugin-opener", () => ({
  openUrl: testBoundary.openUrl,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ startDragging: testBoundary.startDragging }),
}));

vi.mock("../infrastructure/bilibili", async (importOriginal) => {
  const original = await importOriginal<typeof import("../infrastructure/bilibili")>();
  return {
    ...original,
    bilibiliBridge: {
      getVideoPages: testBoundary.getVideoPages,
      getVideoContext: testBoundary.getVideoContext,
      getMusicRanking: testBoundary.getMusicRanking,
      listUploaderCollections: testBoundary.listUploaderCollections,
      listCollectionItems: testBoundary.listCollectionItems,
      resolveAudio: testBoundary.resolveAudio,
    },
    bilibiliSourceAvailabilityProbe: {
      probe: vi.fn(),
    },
  };
});

vi.mock("../infrastructure/player/systemControls", async (importOriginal) => {
  const original = await importOriginal<typeof import("../infrastructure/player/systemControls")>();
  return {
    ...original,
    applySystemPlayerControl: vi.fn(),
    configureSystemMenuBarPlayer: testBoundary.configureSystemMenuBarPlayer,
    subscribeToSystemPlayerControls: testBoundary.subscribeToSystemPlayerControls,
    updateSystemPlayerState: testBoundary.updateSystemPlayerState,
  };
});

vi.mock("../features/bilibili/useBilibiliAuth", () => ({
  useBilibiliAuth: () => ({
    authStatus: { authenticated: false, state: "signed_out" },
    pendingOperation: null,
    failure: null,
    refreshAuthStatus: testBoundary.resolved,
    refreshAfterQrLogin: testBoundary.resolved,
    logout: testBoundary.resolved,
  }),
}));

vi.mock("../features/player/scrollCurrentPlaybackQueueItemIntoView", () => ({
  scrollCurrentPlaybackQueueItemIntoView:
    testBoundary.scrollCurrentPlaybackQueueItemIntoView,
}));

vi.mock("../features/bilibili/useQrLogin", () => ({
  useQrLogin: () => ({
    state: { phase: "idle" },
    start: testBoundary.resolved,
    reset: testBoundary.noOp,
  }),
}));

vi.mock("../features/bilibili/useBilibiliSearch", () => ({
  useBilibiliSearch: () => ({
    state: testBoundary.searchState,
    search: testBoundary.search,
    reset: testBoundary.noOp,
  }),
}));

vi.mock("../features/bilibili/useBilibiliReadonlyLibrary", () => ({
  useBilibiliReadonlyLibrary: () => ({
    state: {
      favoriteFolders: { phase: "idle" },
      favoriteItems: { phase: "idle" },
      uploaderSeasons: { phase: "idle" },
      seasonItems: { phase: "idle" },
    },
    refreshFavoriteFolders: testBoundary.resolved,
    loadFavoriteItems: testBoundary.resolved,
    loadUploaderSeasons: testBoundary.resolved,
    loadSeasonItems: testBoundary.resolved,
  }),
}));

vi.mock("../features/bilibili/useRemoteImportPreview", () => ({
  expectedRemotePageCount: () => 1,
  remoteImportPreviewPlanForSource: () => null,
  sameRemoteImportPreviewSource: () => false,
  useRemoteImportPreview: () => ({
    state: { phase: "idle" },
    previewFavoriteFolder: testBoundary.resolved,
    previewUploaderSeason: testBoundary.resolved,
    previewFavoriteItems: testBoundary.resolved,
    previewUploaderSeasonItems: testBoundary.resolved,
    retryFailures: async () => ({ successes: [], failures: [] }),
    reset: testBoundary.noOp,
  }),
}));

vi.mock("../features/bilibili/useBilibiliInteractions", () => ({
  useBilibiliInteractions: () => ({
    state: { phase: "idle" },
    setVideoLike: testBoundary.resolved,
    coinVideo: testBoundary.resolved,
    setUploaderFollow: testBoundary.resolved,
    reset: testBoundary.noOp,
  }),
}));

vi.mock("../features/library/useMusicLibrary", () => ({
  useMusicLibrary: () => ({
    state: {
      phase: testBoundary.libraryPhase,
      aggregate: testBoundary.aggregate,
    },
    autoSync: { phase: "inactive", message: "未配置同步目录" },
    addSourceToPlaylist: testBoundary.musicLibraryMutation,
    addPlannedTrackToPlaylist: async () => true,
    applyPlaylistEdit: testBoundary.musicLibraryApplyEdit,
    transferPlaylistEntries: async () => ({ addedCount: 1, duplicateCount: 0, removedEntries: [] }),
    blockSourceForRecommendations: testBoundary.musicLibraryMutation,
    createPlaylist: testBoundary.musicLibraryMutation,
    deletePlaylist: testBoundary.musicLibraryMutation,
    inspectSyncDirectoryRecovery: async () => ({
      directoryPath: "/sync/amadeus",
      accessMode: "read_write" as const,
      issue: null,
      recoverySnapshots: [],
    }),
    isSourceLiked: () => false,
    movePlaylistEntry: testBoundary.musicLibraryMutation,
    pickAndConfigureDirectory: testBoundary.musicLibraryMutation,
    recordTrackSourceAvailability: testBoundary.musicLibraryMutation,
    refreshSyncDirectory: testBoundary.musicLibraryMutation,
    removePlaylistEntry: testBoundary.musicLibraryMutation,
    renamePlaylist: testBoundary.musicLibraryMutation,
    replaceTrackSourceInPlaylist: testBoundary.musicLibraryMutation,
    restoreSyncDirectorySnapshot: async () => ({
      directoryPath: "/sync/amadeus",
      accessMode: "read_write" as const,
      issue: null,
      recoverySnapshots: [],
    }),
    toggleLikedSource: testBoundary.musicLibraryMutation,
    trackIdForSource: () => null,
    unblockTrackForRecommendations: testBoundary.musicLibraryMutation,
  }),
}));

vi.mock("../features/recommendation", () => ({
  createAmadeusRecommendationService: () => ({}),
  useRecommendationBehavior: () => ({
    failure: null,
    recordBlock: testBoundary.recommendationBehavior,
    recordComplete: testBoundary.recommendationBehavior,
    recordLike: testBoundary.recommendationBehavior,
    recordPlayedDuration: testBoundary.recommendationBehavior,
    recordPlaylistAdd: testBoundary.recommendationBehavior,
    recordPlaylistRemove: testBoundary.recommendationBehavior,
    recordReplay: testBoundary.recommendationBehavior,
    recordSearchClick: testBoundary.recommendationBehavior,
    recordSkip: testBoundary.recommendationBehavior,
  }),
  useRecommendations: () => ({
    state: testBoundary.recommendationsState,
    refresh: testBoundary.resolved,
    nextRadio: () => ({ track: null }),
  }),
}));

describe("App UI integration", () => {
  beforeEach(() => {
    const localValues = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        get length() { return localValues.size; },
        clear: () => localValues.clear(),
        getItem: (key: string) => localValues.get(key) ?? null,
        key: (index: number) => [...localValues.keys()][index] ?? null,
        removeItem: (key: string) => { localValues.delete(key); },
        setItem: (key: string, value: string) => { localValues.set(key, value); },
      },
    });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    testBoundary.aggregate = emptyAggregate();
    testBoundary.libraryPhase = "unconfigured";
    testBoundary.searchState = { phase: "idle" };
    testBoundary.recommendationsState = {
      phase: "cold_start",
      result: {
        kind: "cold_start",
        diagnostics: { seedCount: 0, candidateCount: 0, items: [] },
      },
    };
    testBoundary.getVideoPages.mockReset();
    testBoundary.getVideoContext.mockReset().mockImplementation(async ({ bvid }: { bvid: string }) => ({
      video: { bvid, aid: 1, title: "测试歌曲", uploaderName: "测试 UP", uploaderMid: 1, durationText: "03:00", coverUrl: "", description: "", publishedAt: 1 },
      pages: [{ cid: 1, page: 1, part: "测试歌曲", durationSeconds: 180, dimension: { width: 1920, height: 1080, rotate: 0 } }],
      season: null,
    }));
    testBoundary.getMusicRanking.mockReset().mockResolvedValue({ items: [] });
    testBoundary.listUploaderCollections.mockReset().mockResolvedValue({ source: "test", uploaderMid: 1, page: 1, pageSize: 20, reportedTotal: 0, items: [] });
    testBoundary.listCollectionItems.mockReset().mockResolvedValue({ source: "test", collection: { seasonId: 1, uploaderMid: 1, title: "", description: "", coverUrl: "", publishedAt: 0, totalItems: 0 }, page: 1, pageSize: 30, totalItems: 0, items: [] });
    testBoundary.resolveAudio.mockReset();
    testBoundary.mediaPlay.mockReset().mockResolvedValue(undefined);
    testBoundary.musicLibraryMutation.mockReset().mockResolvedValue(undefined);
    testBoundary.musicLibraryApplyEdit.mockReset().mockResolvedValue({ changed: true, removedEntries: [] });
    testBoundary.openUrl.mockReset().mockResolvedValue(undefined);
    testBoundary.recommendationBehavior.mockReset().mockResolvedValue(undefined);
    testBoundary.search.mockReset().mockResolvedValue(undefined);
    testBoundary.startDragging.mockReset().mockResolvedValue(undefined);
    testBoundary.scrollCurrentPlaybackQueueItemIntoView.mockReset();
    testBoundary.updateSystemPlayerState.mockReset().mockResolvedValue(undefined);
    testBoundary.configureSystemMenuBarPlayer.mockReset().mockResolvedValue(undefined);
    testBoundary.subscribeToSystemPlayerControls
      .mockReset()
      .mockResolvedValue(testBoundary.noOp);
    vi.spyOn(HTMLMediaElement.prototype, "play")
      .mockImplementation(testBoundary.mediaPlay);
    vi.spyOn(HTMLMediaElement.prototype, "pause")
      .mockImplementation(testBoundary.noOp);
    vi.spyOn(HTMLMediaElement.prototype, "load")
      .mockImplementation(testBoundary.noOp);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("starts stopped on the real idle track instead of implying playback", async () => {
    render(<App />);

    expect(screen.getByText("尚未播放", { selector: ".now-meta strong" })).toBeTruthy();
    expect(screen.getByText("尚未播放", { selector: ".play-status" })).toBeTruthy();
    const mainPlay = screen.getAllByRole("button", {
      name: "尚未选择歌曲",
    }).find((button) => button.classList.contains("main-play")) as
      | HTMLButtonElement
      | undefined;
    expect(mainPlay?.disabled).toBe(true);
    expect(testBoundary.mediaPlay).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(testBoundary.updateSystemPlayerState).toHaveBeenCalledWith(
        expect.objectContaining({ playbackState: "stopped" }),
      );
    });
  });

  it("shows the discovery empty-library state for an empty aggregate", () => {
    render(<App />);

    expect(
      screen.getByRole("heading", { name: "本地音乐库还没有歌曲" }),
    ).toBeTruthy();
    expect(
      screen.getByText("搜索 B 站歌曲并加入歌单后会在这里显示。"),
    ).toBeTruthy();
  });

  it("uses two-sided sidebar rows and an icon-only create-playlist editor", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    const dailyRow = screen.getByText("每日推荐").closest("button")!;
    expect(dailyRow.querySelector(".nav-item-main")).toBeTruthy();
    expect(dailyRow.querySelector("small")?.textContent).toBe("30");

    const create = screen.getByRole("button", { name: "新建歌单" });
    expect(create.textContent).not.toContain("新建");
    await user.click(create);
    const form = container.querySelector<HTMLElement>(".playlist-create-form")!;
    expect(within(form).getByRole("textbox", { name: "新歌单名称" })).toBeTruthy();
    expect(within(form).getAllByRole("button").map((button) => button.textContent)).toEqual(["取消", "保存"]);
  });

  it("moves playlist management into a context menu and stages edits until confirmation", async () => {
    const user = userEvent.setup();
    testBoundary.aggregate = aggregateWithRegularPlaylist();
    testBoundary.libraryPhase = "ready";
    render(<App />);

    const playlistButton = screen.getByRole("button", { name: /测试歌单/ });
    fireEvent.contextMenu(playlistButton, { clientX: 80, clientY: 220 });
    const menu = await screen.findByRole("menu", { name: "测试歌单 歌单操作" });
    expect(within(menu).getByRole("menuitem", { name: "重命名" })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: "编辑歌单" })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: "删除歌单" })).toBeTruthy();

    await user.click(within(menu).getByRole("menuitem", { name: "编辑歌单" }));
    expect(screen.getByRole("heading", { name: "测试歌单" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "重命名" })).toBeNull();
    expect(screen.queryByRole("button", { name: "删除歌单" })).toBeNull();
    expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "完成" })).toBeTruthy();

    const secondHandle = screen.getByRole("button", { name: /拖动.*第二首.*调整顺序/ });
    fireEvent.keyDown(secondHandle, { key: " " });
    fireEvent.keyDown(secondHandle, { key: "ArrowUp" });
    fireEvent.keyDown(secondHandle, { key: "Enter" });
    await user.click(screen.getByRole("checkbox", { name: /选择.*第一首/ }));
    await user.click(screen.getByRole("button", { name: "从歌单中删除" }));
    await user.click(screen.getByRole("button", { name: "完成" }));

    expect(testBoundary.musicLibraryApplyEdit).toHaveBeenCalledWith({
      playlistId: "playlist-a",
      orderedEntryIds: ["entry-b"],
      removedEntryIds: ["entry-a"],
    });
  });

  it("offers only supported Amadeus actions in the song context menu", async () => {
    const user = userEvent.setup();
    testBoundary.aggregate = aggregateWithRegularPlaylist();
    testBoundary.libraryPhase = "ready";
    render(<App />);

    await user.click(screen.getByRole("button", { name: /测试歌单/ }));
    const song = screen.getByText(/第一首/).closest('[role="row"]');
    if (!song) throw new Error("song row is missing");
    fireEvent.contextMenu(song, { clientX: 420, clientY: 260 });
    const menu = await screen.findByRole("menu", { name: /歌曲操作/ });
    const menuItems = within(menu).getAllByRole("menuitem").map((item) => item.textContent);

    expect(menuItems).toEqual([
      "播放",
      "下一首播放",
      "添加到播放列表",
      "我喜欢",
      "添加到本地歌单",
      "查看所在专辑或视频",
      "重新检查播放源",
      "打开 B 站源页面",
    ]);
    expect(within(menu).queryByText("下载")).toBeNull();
    expect(within(menu).queryByText("分享")).toBeNull();
  });

  it("presents a routine playlist result as a compact success notice", async () => {
    const user = userEvent.setup();
    testBoundary.aggregate = aggregateWithRegularPlaylist();
    testBoundary.libraryPhase = "ready";
    testBoundary.musicLibraryMutation.mockResolvedValue(true);
    render(<App />);

    await user.click(screen.getByRole("button", { name: /测试歌单/ }));
    const song = screen.getByText(/第一首/).closest('[role="row"]');
    if (!song) throw new Error("song row is missing");
    fireEvent.contextMenu(song, { clientX: 420, clientY: 260 });
    await user.click(within(screen.getByRole("menu", { name: /歌曲操作/ })).getByRole("menuitem", { name: "添加到本地歌单" }));
    await user.click(within(screen.getByRole("dialog", { name: /歌曲操作/ })).getByRole("button", { name: "测试歌单" }));

    const notice = await screen.findByRole("status");
    expect(notice.classList.contains("app-notice-success")).toBe(true);
    expect(within(notice).getByText("已加入歌单")).toBeTruthy();
    expect(within(notice).getByText("测试歌单")).toBeTruthy();
    expect(within(notice).queryByRole("button")).toBeNull();
  });

  it("shows one current music-ranking video per uploader without daily or radio promotion", async () => {
    const ranked = (bvid: string, uploaderMid: number, uploaderName: string) => ({
      bvid,
      aid: Number(bvid.slice(-1)) + 10,
      title: `热门音乐 ${bvid}`,
      uploaderName,
      uploaderMid,
      durationText: "03:00",
      coverUrl: "",
      description: "",
      publishedAt: 1,
    });
    testBoundary.getMusicRanking.mockResolvedValue({
      items: [
        ranked("BVrank1", 101, "热门 UP 一"),
        ranked("BVrank2", 101, "热门 UP 一"),
        ranked("BVrank3", 102, "热门 UP 二"),
      ],
    });

    render(<App />);

    expect(await screen.findByRole("heading", { name: "热门音乐 UP 主" })).toBeTruthy();
    expect(screen.getByText("热门音乐 BVrank1")).toBeTruthy();
    expect(screen.queryByText("热门音乐 BVrank2")).toBeNull();
    expect(screen.getByText("热门音乐 BVrank3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "查看每日推荐" })).toBeNull();
    expect(screen.queryByRole("button", { name: "播放猜你喜欢电台" })).toBeNull();
  });

  it("opens the search section and focuses the global input with Cmd+K", async () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "搜索" }));
    expect(screen.getByRole("heading", { name: "搜索" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "搜索 B 站内容" })).toBeTruthy();

    const searchInput = screen.getByRole("textbox", { name: "搜索歌曲、专辑或 UP 主" });
    expect(document.activeElement).not.toBe(searchInput);
    await user.keyboard("{Meta>}k{/Meta}");
    expect(document.activeElement).toBe(searchInput);
  });

  it("records keyword-only search history and supports individual removal plus clear", async () => {
    const user = userEvent.setup();
    render(<App />);
    const input = screen.getByRole("textbox", { name: "搜索歌曲、专辑或 UP 主" });
    await user.type(input, "  水星记  {Enter}");
    expect(testBoundary.search).toHaveBeenCalledWith("水星记", "video", 1);
    expect(screen.getByRole("heading", { name: "最近搜索" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "删除搜索历史 水星记" }));
    expect(screen.queryByText("水星记")).toBeNull();
    await user.clear(input);
    await user.type(input, "晴天{Enter}");
    await user.click(screen.getByRole("button", { name: "清空" }));
    expect(screen.queryByText("晴天")).toBeNull();
  });

  it("groups settings by responsibility without exposing recommendation history", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "打开设置" }));
    expect(screen.getByRole("heading", { name: "B 站账号" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "音乐库与同步" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "实验功能" })).toBeTruthy();
    expect(screen.queryByText(/减少推荐列表/)).toBeNull();
    expect(screen.getByText("暂未开放")).toBeTruthy();
    expect(screen.getByText("显示诊断信息")).toBeTruthy();
  });

  it("uses the current song surface as the detail entry without restoring old copy", () => {
    const { container } = render(<App />);
    expect(screen.queryByText("播放详情 →")).toBeNull();
    expect(screen.queryByText(/B 站真实音频/)).toBeNull();
    const entry = container.querySelector(".now-playing-entry") as HTMLButtonElement;
    expect(entry).not.toBeNull();
    expect(entry.disabled).toBe(true);
  });

  it("keeps application page history behind the main back button", async () => {
    const user = userEvent.setup();
    render(<App />);
    const back = screen.getByRole("button", { name: "返回上一页" }) as HTMLButtonElement;
    expect(back.disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: "搜索" }));
    expect(screen.getByRole("heading", { name: "搜索" })).toBeTruthy();
    expect(back.disabled).toBe(false);

    await user.click(back);
    expect(screen.getByText("把收藏，听成自己的电台。", { exact: false })).toBeTruthy();
    expect(back.disabled).toBe(true);
  });

  it("plays a matched search part directly and replaces the queue from the album tab", async () => {
    testBoundary.searchState = {
      phase: "success",
      type: "video",
      query: "水星记",
      page: {
        source: "test",
        page: 1,
        pageSize: 20,
        totalResults: 1,
        totalPages: 1,
        items: [{
          bvid: "BV-album",
          aid: 1,
          title: "现场音乐合集",
          uploaderName: "测试 UP 主",
          uploaderMid: 2,
          durationText: "05:00",
          coverUrl: "",
          description: "",
          publishedAt: 0,
        }],
      },
    };
    testBoundary.getVideoPages.mockResolvedValue({
      bvid: "BV-album",
      pages: [
        { cid: 101, page: 1, part: "晴天", durationSeconds: 120, dimension: { width: 1, height: 1, rotate: 0 } },
        { cid: 102, page: 2, part: "水星记", durationSeconds: 180, dimension: { width: 1, height: 1, rotate: 0 } },
      ],
    });
    testBoundary.getVideoContext.mockResolvedValue({
      video: { bvid: "BV-album", aid: 1, title: "现场音乐合集", uploaderName: "测试 UP 主", uploaderMid: 2, durationText: "05:00", coverUrl: "", description: "", publishedAt: 0 },
      pages: [
        { cid: 101, page: 1, part: "晴天", durationSeconds: 120, dimension: { width: 1, height: 1, rotate: 0 } },
        { cid: 102, page: 2, part: "水星记", durationSeconds: 180, dimension: { width: 1, height: 1, rotate: 0 } },
      ],
      season: null,
    });
    testBoundary.resolveAudio.mockImplementation(async ({ bvid, cid }) => ({
      bvid,
      cid,
      quality: 30280,
      format: "m4a",
      durationMillis: 120_000,
      streams: [{ id: 30280, baseUrl: "http://127.0.0.1:12345/audio/test", backupUrls: [], bandwidth: 1, mimeType: "audio/mp4", codecs: "mp4a" }],
    }));
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "搜索" }));

    const containingVideo = await screen.findByRole("button", {
      name: "查看 现场音乐合集 · 水星记 所在视频",
    });
    expect(document.querySelectorAll(".track-row.is-drop-before")).toHaveLength(0);
    await user.click(containingVideo);
    expect(screen.getByRole("heading", { name: "现场音乐合集" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "返回上一页" }));

    const directPlay = await screen.findByRole("button", { name: "播放 现场音乐合集 · 水星记" });
    await user.click(directPlay);
    await waitFor(() => expect(testBoundary.resolveAudio).toHaveBeenCalledWith({ bvid: "BV-album", cid: 102 }));
    expect(testBoundary.mediaPlay).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /^专辑 1$/ }));
    await user.click(screen.getByRole("button", { name: /立即播放/ }));
    await waitFor(() => expect(testBoundary.resolveAudio).toHaveBeenLastCalledWith({ bvid: "BV-album", cid: 101 }));
    expect(screen.getByRole("button", { name: /队列 2/ })).toBeTruthy();
  });

  it("keeps historical blocked daily tracks in place without a long-term restore action", async () => {
    const blocked = recommendationTrack("blocked-daily", "1", "水星记");
    const playable = recommendationTrack("playable-daily", "2", "晴天");
    testBoundary.aggregate = {
      ...emptyAggregate(),
      tracks: [blocked, playable],
      recommendationBlocklist: { blockedTrackIds: [blocked.id] },
    };
    testBoundary.recommendationsState = {
      phase: "success",
      result: {
        kind: "success",
        daily: {
          tracks: [blocked, playable],
          provenance: {
            modelUpdateCount: 0,
            policySchemaVersion: 1,
            retrievalStrategyVersion: 3,
            localDateKey: "2026-08-17",
            candidateCount: 2,
            cacheState: "hit",
          },
        },
        diagnostics: { seedCount: 0, candidateCount: 2, items: [] },
      },
    };
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /^每日推荐/ }));

    const title = screen.getByText("推荐现场合集 · 水星记");
    const row = title.closest('[role="row"]');
    expect(row).not.toBeNull();
    expect(row?.classList.contains("is-recommendation-blocked")).toBe(true);
    expect(within(row as HTMLElement).queryByRole("button", { name: "撤销减少推荐" })).toBeNull();
    expect(within(row as HTMLElement).queryByRole("button", { name: /本地我喜欢/ })).toBeNull();
    expect(within(row as HTMLElement).getByText("03:00")).toBeTruthy();
    expect(screen.queryByText("今日推荐因拉黑不足 30 首")).toBeNull();

    expect(testBoundary.musicLibraryMutation).not.toHaveBeenCalled();

    await user.click(title);
    expect(screen.getByText("歌曲详情")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "推荐现场合集 · 水星记" })).toBeTruthy();
  });

  it("presents a stale daily fallback as a warning instead of an error", async () => {
    const staleTrack = recommendationTrack("stale-daily", "3", "旧日推歌曲");
    testBoundary.aggregate = {
      ...emptyAggregate(),
      tracks: [staleTrack],
    };
    testBoundary.recommendationsState = {
      phase: "partial",
      result: {
        kind: "partial",
        daily: {
          tracks: [staleTrack],
          provenance: {
            modelUpdateCount: 0,
            policySchemaVersion: 1,
            retrievalStrategyVersion: 3,
            localDateKey: "2026-08-20",
            candidateCount: 1,
            cacheState: "stale",
          },
        },
        diagnostics: { seedCount: 1, candidateCount: 1, items: [] },
      },
    };
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole("button", { name: /^每日推荐/ }));
    const warning = screen.getByText("正在展示旧日推").closest(".actionable-state");
    expect(warning?.classList.contains("is-warning")).toBe(true);
    expect(warning?.getAttribute("role")).toBe("status");
    expect(warning?.querySelector(".state-symbol")).toBeNull();
    await expectNoHeadlessAccessibilityViolations(container);
  });

  it("does not offer source replacement inside the special liked playlist", async () => {
    testBoundary.aggregate = aggregateWithUnavailableLikedTrack();
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", { name: /^我喜欢的音乐/ }),
    );

    expect(screen.getByRole("heading", { name: "我喜欢的音乐" })).toBeTruthy();
    expect(
      (screen.getByRole("button", {
        name: "尝试播放不可用歌曲 已经下架的歌",
      }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      screen.queryByRole("button", { name: "匹配新音源" }),
    ).toBeNull();
  });

  it("owns one audio engine and never creates video or iframe renderers", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(document.querySelectorAll("audio")).toHaveLength(1);
    expect(document.querySelector("video, iframe")).toBeNull();

    await user.click(screen.getByRole("button", { name: "搜索" }));
    expect(document.querySelector("video, iframe")).toBeNull();
  });

  it("starts native window dragging only from a non-interactive titlebar region", () => {
    const { container } = render(<App />);

    fireEvent.mouseDown(container.querySelector(".titlebar-drag")!, { button: 0 });
    expect(testBoundary.startDragging).toHaveBeenCalledTimes(1);

    fireEvent.mouseDown(screen.getByRole("textbox", { name: "搜索歌曲、专辑或 UP 主" }), { button: 0 });
    expect(testBoundary.startDragging).toHaveBeenCalledTimes(1);
  });

  it("suppresses the page reload context menu but preserves editable-field menus", () => {
    render(<App />);
    const pageEvent = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    document.querySelector("main")!.dispatchEvent(pageEvent);
    expect(pageEvent.defaultPrevented).toBe(true);

    const inputEvent = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    screen.getByRole("textbox", { name: "搜索歌曲、专辑或 UP 主" }).dispatchEvent(inputEvent);
    expect(inputEvent.defaultPrevented).toBe(false);
  });

  it("has no detectable headless accessibility violations in the startup empty state", async () => {
    const { container } = render(<App />);

    await expectNoHeadlessAccessibilityViolations(container);
  });

  it("has no detectable headless accessibility violations on the search page", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole("button", { name: "搜索" }));
    await expectNoHeadlessAccessibilityViolations(container);
  });

  it("has no detectable headless accessibility violations for an unavailable liked track", async () => {
    testBoundary.aggregate = aggregateWithUnavailableLikedTrack();
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(
      screen.getByRole("button", { name: /^我喜欢的音乐/ }),
    );
    expect(
      (screen.getByRole("button", {
        name: "尝试播放不可用歌曲 已经下架的歌",
      }) as HTMLButtonElement).disabled,
    ).toBe(false);
    await expectNoHeadlessAccessibilityViolations(container);
  });

  it("keeps the playback queue dialog keyboard reachable and closes it with Escape", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole("button", { name: /^队列/ }));
    expect(
      screen.getByRole("dialog", { name: "播放队列" }),
    ).toBeTruthy();
    const dialog = screen.getByRole("dialog", { name: "播放队列" });
    await waitFor(() => {
      expect(document.activeElement).toBe(dialog);
    });
    expect(dialog.tabIndex).toBe(-1);
    expect(testBoundary.scrollCurrentPlaybackQueueItemIntoView).toHaveBeenCalledWith(dialog);
    expect(screen.queryByRole("button", { name: "关闭播放队列" })).toBeNull();
    await expectNoHeadlessAccessibilityViolations(container);

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "播放队列" }),
    ).toBeNull();
  });

  it("keeps the playback queue open for inside clicks and closes it on outside clicks", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /^队列/ }));
    const dialog = screen.getByRole("dialog", { name: "播放队列" });
    await user.click(screen.getByText("当前没有播放队列"));
    expect(dialog.isConnected).toBe(true);

    await user.click(screen.getByRole("button", { name: "发现音乐" }));
    expect(
      screen.queryByRole("dialog", { name: "播放队列" }),
    ).toBeNull();
  });

  it("keeps the account popover open for inside clicks and closes it outside or with Escape", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /扫码登录/ }));
    const dialog = screen.getByRole("dialog", { name: "B 站账号状态" });
    expect(screen.queryByRole("button", { name: "完成" })).toBeNull();
    await user.click(dialog);
    expect(dialog.isConnected).toBe(true);

    await user.click(screen.getByRole("button", { name: "发现音乐" }));
    expect(screen.queryByRole("dialog", { name: "B 站账号状态" })).toBeNull();

    await user.click(screen.getByRole("button", { name: /扫码登录/ }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "B 站账号状态" })).toBeNull();
  });

  it("keeps the volume popover open for inside changes and closes it on outside clicks", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /客户端音量/ }));
    const dialog = screen.getByRole("dialog", { name: "客户端音量" });
    fireEvent.change(within(dialog).getByRole("slider", { name: "客户端音量" }), {
      target: { value: "45" },
    });
    expect(dialog.isConnected).toBe(true);

    await user.click(screen.getByRole("button", { name: "发现音乐" }));
    expect(screen.queryByRole("dialog", { name: "客户端音量" })).toBeNull();
  });

  it("cycles one playback-mode control and announces the selected mode", async () => {
    const user = userEvent.setup();
    render(<App />);

    const modeButton = screen.getByRole("button", { name: "播放模式：顺序播放；点击切换" });
    await user.click(modeButton);
    expect(screen.getByRole("status").textContent).toBe("随机播放");
    expect(screen.getByRole("button", { name: "播放模式：随机播放；点击切换" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "播放模式：随机播放；点击切换" }));
    expect(screen.getByRole("status").textContent).toBe("单曲循环");
    expect(screen.queryByText("顺序播放", { selector: ".play-status" })).toBeNull();
  });
});
