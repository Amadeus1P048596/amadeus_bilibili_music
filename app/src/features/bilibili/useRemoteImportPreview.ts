import { useCallback, useEffect, useRef, useState } from "react";

import {
  BulkVideoTrackImportPlanner,
  type BulkVideoTrackImportFailure,
  type BulkVideoTrackImportPlan,
  type RemoteVideoImportItem,
} from "../../application/bulkVideoTrackImportPlanner";
import {
  collectReadonlyRemoteList,
  type ReadonlyRemoteListCollectionFailure,
} from "../../application/readonlyRemoteListCollector";
import {
  bilibiliBridge,
  bilibiliVideoOwnerGateway,
  type CollectionArchiveItem,
  type FavoriteResourceItem,
} from "../../infrastructure/bilibili";
import type { Track } from "../../domain/track";
import { bilibiliReadonlyLibraryService } from "./readonlyLibraryService";

export type RemoteImportPreviewSource =
  | {
      readonly kind: "favorite_folder";
      readonly mediaId: number;
    }
  | {
      readonly kind: "uploader_season";
      readonly uploaderMid: number;
      readonly seasonId: number;
    };

export interface RemoteImportPreviewFailure {
  readonly kind: string;
  readonly message: string;
  readonly category: "unavailable" | "request_failed";
  readonly retryItems: readonly RemoteVideoImportItem[];
}

export interface PlannedTrackPreview {
  readonly track: Track;
  readonly id: string;
  readonly title: string;
  readonly pageNumber: number;
  readonly pageTitle: string;
  readonly bvid: string;
  readonly cid: string;
}

export interface RemoteImportPreviewPlan {
  readonly successes: readonly PlannedTrackPreview[];
  readonly failures: readonly RemoteImportPreviewFailure[];
}

export interface RemoteImportPreviewResult {
  readonly source: RemoteImportPreviewSource;
  readonly pagesRead: number;
  readonly itemsRead: number;
  readonly scanFailure: RemoteImportPreviewFailure | null;
  readonly plan: RemoteImportPreviewPlan | null;
}

export type RemoteImportPreviewState =
  | { readonly phase: "idle" }
  | {
      readonly phase: "collecting";
      readonly source: RemoteImportPreviewSource;
    }
  | {
      readonly phase: "planning";
      readonly source: RemoteImportPreviewSource;
      readonly pagesRead: number;
      readonly itemsRead: number;
    }
  | { readonly phase: "complete"; readonly result: RemoteImportPreviewResult }
  | {
      readonly phase: "error";
      readonly source: RemoteImportPreviewSource;
      readonly reason: "preview_pipeline_failed";
    };

export interface FavoriteFolderPreviewRequest {
  readonly mediaId: number;
  readonly maxPages: number;
}

export interface UploaderSeasonPreviewRequest {
  readonly uploaderMid: number;
  readonly seasonId: number;
  readonly maxPages: number;
}

export interface FavoriteItemsPreviewRequest {
  readonly mediaId: number;
  readonly items: readonly FavoriteResourceItem[];
}

export interface UploaderSeasonItemsPreviewRequest {
  readonly uploaderMid: number;
  readonly seasonId: number;
  readonly items: readonly CollectionArchiveItem[];
}

export function sameRemoteImportPreviewSource(
  left: RemoteImportPreviewSource,
  right: RemoteImportPreviewSource,
): boolean {
  if (left.kind !== right.kind) return false;
  return left.kind === "favorite_folder" && right.kind === "favorite_folder"
    ? left.mediaId === right.mediaId
    : left.kind === "uploader_season" && right.kind === "uploader_season"
      ? left.uploaderMid === right.uploaderMid && left.seasonId === right.seasonId
      : false;
}

export function remoteImportPreviewPlanForSource(
  state: RemoteImportPreviewState,
  source: RemoteImportPreviewSource,
): RemoteImportPreviewPlan | null {
  return state.phase === "complete" &&
    sameRemoteImportPreviewSource(state.result.source, source)
    ? state.result.plan
    : null;
}

const bulkPlanner = new BulkVideoTrackImportPlanner(
  bilibiliBridge,
  bilibiliVideoOwnerGateway,
);

/**
 * Builds a read-only preview. This hook deliberately exposes no playlist or
 * persistence dependency, so completing a preview cannot mutate local data.
 */
export function useRemoteImportPreview(enabled: boolean) {
  const [state, setState] = useState<RemoteImportPreviewState>({ phase: "idle" });
  const generationRef = useRef(0);

  const reset = useCallback(() => {
    generationRef.current += 1;
    setState({ phase: "idle" });
  }, []);

  useEffect(() => {
    if (!enabled) reset();
  }, [enabled, reset]);

  const previewFavoriteFolder = useCallback(
    async (request: FavoriteFolderPreviewRequest) => {
      const generation = beginPreview(generationRef);
      const source = {
        kind: "favorite_folder",
        mediaId: request.mediaId,
      } as const;
      setState({ phase: "collecting", source });

      try {
        const scan = await collectReadonlyRemoteList(
          bilibiliReadonlyLibraryService,
          { ...source, maxPages: request.maxPages },
        );
        if (generationRef.current !== generation) return;
        if (scan.failure) {
          setState({
            phase: "complete",
            result: scanFailureResult(
              source,
              scan.pages.length,
              scan.items.length,
              scan.failure,
            ),
          });
          return;
        }

        setState({
          phase: "planning",
          source,
          pagesRead: scan.pages.length,
          itemsRead: scan.items.length,
        });
        const planningItems = scan.items.map((item) =>
          favoriteItemForPlanning(request.mediaId, item)
        );
        const plan = await bulkPlanner.plan(planningItems, planningOptions());
        if (generationRef.current !== generation) return;
        setState({
          phase: "complete",
          result: {
            source,
            pagesRead: scan.pages.length,
            itemsRead: scan.items.length,
            scanFailure: null,
            plan: presentPlan(plan, planningItems),
          },
        });
      } catch {
        if (generationRef.current !== generation) return;
        setState({ phase: "error", source, reason: "preview_pipeline_failed" });
      }
    },
    [],
  );

  const previewUploaderSeason = useCallback(
    async (request: UploaderSeasonPreviewRequest) => {
      const generation = beginPreview(generationRef);
      const source = {
        kind: "uploader_season",
        uploaderMid: request.uploaderMid,
        seasonId: request.seasonId,
      } as const;
      setState({ phase: "collecting", source });

      try {
        const scan = await collectReadonlyRemoteList(
          bilibiliReadonlyLibraryService,
          { ...source, maxPages: request.maxPages },
        );
        if (generationRef.current !== generation) return;
        if (scan.failure) {
          setState({
            phase: "complete",
            result: scanFailureResult(
              source,
              scan.pages.length,
              scan.items.length,
              scan.failure,
            ),
          });
          return;
        }

        setState({
          phase: "planning",
          source,
          pagesRead: scan.pages.length,
          itemsRead: scan.items.length,
        });
        const planningItems = scan.items.map((item) =>
          collectionItemForPlanning(source, item)
        );
        const plan = await bulkPlanner.plan(planningItems, planningOptions());
        if (generationRef.current !== generation) return;
        setState({
          phase: "complete",
          result: {
            source,
            pagesRead: scan.pages.length,
            itemsRead: scan.items.length,
            scanFailure: null,
            plan: presentPlan(plan, planningItems),
          },
        });
      } catch {
        if (generationRef.current !== generation) return;
        setState({ phase: "error", source, reason: "preview_pipeline_failed" });
      }
    },
    [],
  );

  const previewFavoriteItems = useCallback(
    async (request: FavoriteItemsPreviewRequest) => {
      const source = { kind: "favorite_folder", mediaId: request.mediaId } as const;
      const planningItems = request.items.map((item) =>
        favoriteItemForPlanning(request.mediaId, item)
      );
      await previewExplicitItems(
        generationRef,
        setState,
        source,
        planningItems,
      );
    },
    [],
  );

  const previewUploaderSeasonItems = useCallback(
    async (request: UploaderSeasonItemsPreviewRequest) => {
      const source = {
        kind: "uploader_season",
        uploaderMid: request.uploaderMid,
        seasonId: request.seasonId,
      } as const;
      const planningItems = request.items.map((item) =>
        collectionItemForPlanning(source, item)
      );
      await previewExplicitItems(
        generationRef,
        setState,
        source,
        planningItems,
      );
    },
    [],
  );

  const retryFailures = useCallback(
    async (
      failures: readonly RemoteImportPreviewFailure[],
    ): Promise<RemoteImportPreviewPlan> => {
      const retryItems = uniqueRetryItems(
        failures
          .filter(({ category }) => category === "request_failed")
          .flatMap(({ retryItems: items }) => items),
      );
      if (!retryItems.length) return { successes: [], failures: [] };
      const plan = await bulkPlanner.plan(retryItems, planningOptions());
      return presentPlan(plan, retryItems);
    },
    [],
  );

  return {
    state,
    previewFavoriteFolder,
    previewUploaderSeason,
    previewFavoriteItems,
    previewUploaderSeasonItems,
    retryFailures,
    reset,
  };
}

async function previewExplicitItems(
  generationRef: { current: number },
  setState: (state: RemoteImportPreviewState) => void,
  source: RemoteImportPreviewSource,
  planningItems: readonly RemoteVideoImportItem[],
): Promise<void> {
  const generation = beginPreview(generationRef);
  setState({ phase: "planning", source, pagesRead: 0, itemsRead: planningItems.length });
  try {
    const plan = await bulkPlanner.plan(planningItems, planningOptions());
    if (generationRef.current !== generation) return;
    setState({
      phase: "complete",
      result: {
        source,
        pagesRead: 0,
        itemsRead: planningItems.length,
        scanFailure: null,
        plan: presentPlan(plan, planningItems),
      },
    });
  } catch {
    if (generationRef.current !== generation) return;
    setState({ phase: "error", source, reason: "preview_pipeline_failed" });
  }
}

function beginPreview(generationRef: { current: number }): number {
  const generation = generationRef.current + 1;
  generationRef.current = generation;
  return generation;
}

function planningOptions() {
  return {
    concurrencyLimit: 1,
    observedAt: new Date().toISOString(),
  } as const;
}

function favoriteItemForPlanning(
  mediaId: number,
  item: FavoriteResourceItem,
): RemoteVideoImportItem {
  return {
    provenance: {
      kind: "favorite",
      mediaId,
      resourceId: item.resourceId,
    },
    resourceKind: item.resourceKind,
    availability: item.availability,
    bvid: item.bvid,
    aid: item.resourceId,
    title: item.title,
    coverUrl: item.coverUrl,
    description: item.description,
    durationSeconds: item.durationSeconds,
    publishedAt: item.publishedAt,
    uploader: item.uploader
      ? { mid: item.uploader.mid, name: item.uploader.name }
      : null,
  };
}

function collectionItemForPlanning(
  source: Extract<RemoteImportPreviewSource, { readonly kind: "uploader_season" }>,
  item: CollectionArchiveItem,
): RemoteVideoImportItem {
  return {
    provenance: {
      kind: "collection",
      uploaderMid: source.uploaderMid,
      seasonId: source.seasonId,
      aid: item.aid,
    },
    resourceKind: "video",
    availability: item.availability,
    bvid: item.bvid,
    aid: item.aid,
    title: item.title,
    coverUrl: item.coverUrl,
    description: "",
    durationSeconds: item.durationSeconds,
    publishedAt: item.publishedAt,
    uploader: null,
  };
}

function scanFailureResult(
  source: RemoteImportPreviewSource,
  pagesRead: number,
  itemsRead: number,
  failure: ReadonlyRemoteListCollectionFailure,
): RemoteImportPreviewResult {
  return {
    source,
    pagesRead,
    itemsRead,
    scanFailure: presentRemoteListCollectionFailure(failure),
    plan: null,
  };
}

function presentPlan(
  plan: BulkVideoTrackImportPlan,
  items: readonly RemoteVideoImportItem[],
): RemoteImportPreviewPlan {
  return {
    successes: plan.successes.map(({ track }) => ({
      track,
      id: track.id,
      title: track.bilibiliSnapshot.title,
      pageNumber: track.bilibiliSnapshot.pageNumber,
      pageTitle: track.bilibiliSnapshot.pageTitle,
      bvid: track.bvid,
      cid: track.cid,
    })),
    failures: plan.failures.map((failure) =>
      presentBulkVideoTrackImportFailure(failure, items)
    ),
  };
}

export function expectedRemotePageCount(
  totalItems: number,
  pageSize: number,
): number | null {
  if (
    !Number.isSafeInteger(totalItems) ||
    totalItems < 0 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize <= 0
  ) {
    return null;
  }
  return Math.max(1, Math.ceil(totalItems / pageSize));
}

function presentRemoteListCollectionFailure(
  failure: ReadonlyRemoteListCollectionFailure,
): RemoteImportPreviewFailure {
  switch (failure.kind) {
    case "invalid_remote_page_cap":
      return previewFailure(failure.kind, `分页上限无效：${failure.maxPages}`);
    case "remote_page_request_failed":
      return previewFailure(
        failure.kind,
        `读取第 ${failure.requestedPage} 页失败`,
        "request_failed",
      );
    case "remote_list_identity_mismatch":
      return previewFailure(failure.kind, `第 ${failure.requestedPage} 页返回了其他远端列表`);
    case "remote_page_sequence_violation":
      return previewFailure(failure.kind, `请求第 ${failure.requestedPage} 页时返回第 ${failure.actualPage} 页`);
    case "invalid_remote_pagination_metadata":
      return previewFailure(failure.kind, `第 ${failure.page} 页的分页元数据无效`);
    case "empty_remote_page_with_more_expected":
      return previewFailure(failure.kind, `第 ${failure.page} 页为空，但接口仍表示存在下一页`);
    case "remote_page_cap_exceeded":
      return previewFailure(failure.kind, `已读取 ${failure.maxPages} 页，接口仍表示存在第 ${failure.nextPage} 页`);
  }
}

function presentBulkVideoTrackImportFailure(
  failure: BulkVideoTrackImportFailure,
  items: readonly RemoteVideoImportItem[],
): RemoteImportPreviewFailure {
  const source = failure.sources
    .map(({ provenance }) =>
      provenance.kind === "favorite"
        ? `收藏条目 ${provenance.resourceId}`
        : `合集条目 ${provenance.aid}`,
    )
    .join("、");
  const retryItems = failure.sources.flatMap(({ inputIndex }) =>
    items[inputIndex] ? [items[inputIndex]] : []
  );
  switch (failure.kind) {
    case "remote_item_unavailable":
      return previewFailure(failure.kind, `${source}：视频已下架或失效`, "unavailable", retryItems);
    case "remote_item_availability_unknown":
      return previewFailure(failure.kind, `${source}：B 站返回了未知可用状态`, "unavailable", retryItems);
    case "remote_item_not_video":
      return previewFailure(failure.kind, `${source}：条目类型 ${failure.resourceKind} 不是视频稿件`, "unavailable", retryItems);
    case "remote_item_missing_bvid":
      return previewFailure(failure.kind, `${source}：缺少 BVID`, "unavailable", retryItems);
    case "remote_item_missing_uploader":
      return previewFailure(failure.kind, `${source}：UP 主信息无效`, "unavailable", retryItems);
    case "video_owner_request_failed":
      return previewFailure(failure.kind, `${source} · ${failure.bvid}：读取真实 UP 主失败`, "request_failed", retryItems);
    case "video_owner_contract_failed":
      return previewFailure(failure.kind, `${source} · ${failure.bvid}：UP 主数据不符合契约（${failure.reason}）`, "unavailable", retryItems);
    case "video_pages_request_failed":
      return previewFailure(failure.kind, `${source} · ${failure.bvid}：读取分 P 失败`, "request_failed", retryItems);
    case "video_pages_contract_failed":
      return previewFailure(failure.kind, `${source} · ${failure.bvid}：分 P 数据不符合契约（${failure.reason}）`, "unavailable", retryItems);
  }
}

function previewFailure(
  kind: string,
  message: string,
  category: RemoteImportPreviewFailure["category"] = "unavailable",
  retryItems: readonly RemoteVideoImportItem[] = [],
): RemoteImportPreviewFailure {
  return { kind, message, category, retryItems };
}

function uniqueRetryItems(
  items: readonly RemoteVideoImportItem[],
): readonly RemoteVideoImportItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const provenance = item.provenance;
    const key = provenance.kind === "favorite"
      ? `favorite:${provenance.mediaId}:${provenance.resourceId}`
      : `collection:${provenance.uploaderMid}:${provenance.seasonId}:${provenance.aid}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
