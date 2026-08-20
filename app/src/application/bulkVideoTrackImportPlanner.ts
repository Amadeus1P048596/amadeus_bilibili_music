import type { Track } from "../domain/track";
import {
  deterministicTrackId,
  formatDuration,
  resolveVideoParts,
  type VideoPartsGateway,
  type VideoPartsResolutionFailure,
} from "./candidateResolver";

export type RemoteVideoImportProvenance =
  | {
      readonly kind: "favorite";
      readonly mediaId: number;
      readonly resourceId: number;
    }
  | {
      readonly kind: "collection";
      readonly uploaderMid: number;
      readonly seasonId: number;
      readonly aid: number;
    };

export type RemoteImportResourceKind =
  | "video"
  | "audio"
  | "video_collection"
  | "unknown";

export type RemoteImportAvailability =
  | "available"
  | "unavailable"
  | "unknown";

export interface RemoteVideoImportItem {
  readonly provenance: RemoteVideoImportProvenance;
  readonly resourceKind: RemoteImportResourceKind;
  readonly availability: RemoteImportAvailability;
  readonly bvid: string | null;
  readonly aid: number;
  readonly title: string;
  readonly coverUrl: string;
  readonly description: string;
  readonly durationSeconds: number;
  readonly publishedAt: number;
  readonly uploader: {
    readonly mid: number;
    readonly name: string;
  } | null;
}

export interface VideoOwnerIdentity {
  readonly mid: number;
  readonly name: string;
}

export interface VideoOwnerGateway {
  getVideoOwner(request: {
    readonly bvid: string;
  }): Promise<{
    readonly bvid: string;
    readonly owner: VideoOwnerIdentity;
  }>;
}

export interface BulkVideoTrackImportPlanningOptions {
  readonly concurrencyLimit: number;
  readonly observedAt: string;
}

export interface PlannedTrackSource {
  readonly inputIndex: number;
  readonly provenance: RemoteVideoImportProvenance;
}

export interface PlannedTrackImport {
  readonly track: Track;
  readonly sources: readonly PlannedTrackSource[];
}

interface BulkVideoTrackImportFailureContext {
  readonly bvid: string | null;
  readonly sources: readonly PlannedTrackSource[];
}

export type BulkVideoTrackImportFailure =
  | (BulkVideoTrackImportFailureContext & {
      readonly kind: "remote_item_unavailable";
    })
  | (BulkVideoTrackImportFailureContext & {
      readonly kind: "remote_item_availability_unknown";
    })
  | (BulkVideoTrackImportFailureContext & {
      readonly kind: "remote_item_not_video";
      readonly resourceKind: Exclude<RemoteImportResourceKind, "video">;
    })
  | (BulkVideoTrackImportFailureContext & {
      readonly kind: "remote_item_missing_bvid";
    })
  | (BulkVideoTrackImportFailureContext & {
      readonly kind: "remote_item_missing_uploader";
    })
  | (BulkVideoTrackImportFailureContext & {
      readonly kind: "video_owner_request_failed";
      readonly bvid: string;
    })
  | (BulkVideoTrackImportFailureContext & {
      readonly kind: "video_owner_contract_failed";
      readonly bvid: string;
      readonly reason: "response_bvid_mismatch" | "invalid_owner";
    })
  | (BulkVideoTrackImportFailureContext & {
      readonly kind: "video_pages_request_failed";
      readonly bvid: string;
      readonly error: unknown;
    })
  | (BulkVideoTrackImportFailureContext & {
      readonly kind: "video_pages_contract_failed";
      readonly bvid: string;
      readonly reason: Extract<
        VideoPartsResolutionFailure,
        { readonly kind: "video_pages_contract_failed" }
      >["reason"];
      readonly invalidPartIndexes: readonly number[];
    });

export interface BulkVideoTrackImportPlan {
  readonly successes: readonly PlannedTrackImport[];
  readonly failures: readonly BulkVideoTrackImportFailure[];
}

export class InvalidBulkVideoTrackImportPlanningOptionsError extends Error {
  constructor(field: "concurrencyLimit" | "observedAt") {
    super(`Invalid bulk video track import planning option: ${field}`);
    this.name = "InvalidBulkVideoTrackImportPlanningOptionsError";
  }
}

interface ValidRemoteVideoItem extends RemoteVideoImportItem {
  readonly resourceKind: "video";
  readonly availability: "available";
  readonly bvid: string;
}

interface ValidRemoteVideoGroup {
  readonly item: ValidRemoteVideoItem;
  providedUploader: VideoOwnerIdentity | null;
  readonly sources: PlannedTrackSource[];
}

type VideoOwnerResolution =
  | { readonly owner: VideoOwnerIdentity; readonly failure: null }
  | {
      readonly owner: null;
      readonly failure: Extract<
        BulkVideoTrackImportFailure,
        {
          readonly kind:
            | "video_owner_request_failed"
            | "video_owner_contract_failed";
        }
      >;
    };

interface ResolvedRemoteVideoGroup {
  readonly group: ValidRemoteVideoGroup;
  readonly ownerResolution: VideoOwnerResolution;
  readonly partsResolution: Awaited<ReturnType<typeof resolveVideoParts>> | null;
}

interface IndexedPlanningFailure {
  readonly inputIndex: number;
  readonly failure: BulkVideoTrackImportFailure;
}

/** Plans local Tracks only. It deliberately has no playlist or persistence port. */
export class BulkVideoTrackImportPlanner {
  constructor(
    private readonly videoPartsGateway: VideoPartsGateway,
    private readonly videoOwnerGateway: VideoOwnerGateway,
  ) {}

  async plan(
    items: readonly RemoteVideoImportItem[],
    options: BulkVideoTrackImportPlanningOptions,
  ): Promise<BulkVideoTrackImportPlan> {
    assertPlanningOptions(options);
    const indexedFailures: IndexedPlanningFailure[] = [];
    const groupsByBvid = new Map<string, ValidRemoteVideoGroup>();

    items.forEach((item, inputIndex) => {
      const source = { inputIndex, provenance: item.provenance };
      const validationFailure = validateRemoteItem(item, source);
      if (validationFailure) {
        indexedFailures.push({ inputIndex, failure: validationFailure });
        return;
      }

      const validItem = item as ValidRemoteVideoItem;
      const existing = groupsByBvid.get(validItem.bvid);
      if (existing) {
        if (existing.providedUploader === null && validItem.uploader !== null) {
          existing.providedUploader = validItem.uploader;
        }
        existing.sources.push(source);
        return;
      }
      groupsByBvid.set(validItem.bvid, {
        item: validItem,
        providedUploader: validItem.uploader,
        sources: [source],
      });
    });

    const resolvedGroups = await mapWithConcurrencyPreservingOrder(
      [...groupsByBvid.values()],
      options.concurrencyLimit,
      async (group): Promise<ResolvedRemoteVideoGroup> => {
        const ownerResolution = group.providedUploader
          ? { owner: group.providedUploader, failure: null }
          : await resolveVideoOwner(this.videoOwnerGateway, group);
        if (ownerResolution.failure) {
          return { group, ownerResolution, partsResolution: null };
        }
        return {
          group,
          ownerResolution,
          partsResolution: await resolveVideoParts(
            this.videoPartsGateway,
            group.item.bvid,
          ),
        };
      },
    );

    const successes: PlannedTrackImport[] = [];
    const successIndexBySource = new Map<string, number>();
    for (const { group, ownerResolution, partsResolution } of resolvedGroups) {
      if (ownerResolution.failure) {
        indexedFailures.push({
          inputIndex: group.sources[0].inputIndex,
          failure: ownerResolution.failure,
        });
        continue;
      }
      if (partsResolution === null) continue;
      if (partsResolution.failure) {
        indexedFailures.push({
          inputIndex: group.sources[0].inputIndex,
          failure: planningFailure(group, partsResolution.failure),
        });
      }
      for (const page of partsResolution.pages) {
        const cid = String(page.cid);
        const sourceKey = bilibiliSourceKey(group.item.bvid, cid);
        const existingSuccessIndex = successIndexBySource.get(sourceKey);
        if (existingSuccessIndex !== undefined) {
          const existing = successes[existingSuccessIndex];
          successes[existingSuccessIndex] = {
            ...existing,
            sources: appendUniqueSources(existing.sources, group.sources),
          };
          continue;
        }

        successIndexBySource.set(sourceKey, successes.length);
        successes.push({
          track: buildTrack(
            group.item,
            ownerResolution.owner,
            page,
            options.observedAt,
          ),
          sources: [...group.sources],
        });
      }
    }
    const failures = indexedFailures
      .sort((left, right) => left.inputIndex - right.inputIndex)
      .map(({ failure }) => failure);
    return { successes, failures };
  }
}

function validateRemoteItem(
  item: RemoteVideoImportItem,
  source: PlannedTrackSource,
): BulkVideoTrackImportFailure | null {
  const context = { bvid: item.bvid, sources: [source] } as const;
  if (item.availability === "unavailable") {
    return { ...context, kind: "remote_item_unavailable" };
  }
  if (item.availability === "unknown") {
    return { ...context, kind: "remote_item_availability_unknown" };
  }
  if (item.resourceKind !== "video") {
    return {
      ...context,
      kind: "remote_item_not_video",
      resourceKind: item.resourceKind,
    };
  }
  if (item.bvid === null || item.bvid.trim().length === 0) {
    return { ...context, kind: "remote_item_missing_bvid" };
  }
  if (
    item.uploader !== null &&
    (!Number.isSafeInteger(item.uploader.mid) ||
      item.uploader.mid <= 0 ||
      item.uploader.name.trim().length === 0)
  ) {
    return { ...context, kind: "remote_item_missing_uploader" };
  }
  return null;
}

async function resolveVideoOwner(
  gateway: VideoOwnerGateway,
  group: ValidRemoteVideoGroup,
): Promise<VideoOwnerResolution> {
  let response: Awaited<ReturnType<VideoOwnerGateway["getVideoOwner"]>>;
  try {
    response = await gateway.getVideoOwner({ bvid: group.item.bvid });
  } catch {
    return {
      owner: null,
      failure: {
        kind: "video_owner_request_failed",
        bvid: group.item.bvid,
        sources: [...group.sources],
      },
    };
  }
  if (response.bvid !== group.item.bvid) {
    return {
      owner: null,
      failure: {
        kind: "video_owner_contract_failed",
        bvid: group.item.bvid,
        reason: "response_bvid_mismatch",
        sources: [...group.sources],
      },
    };
  }
  if (
    !Number.isSafeInteger(response.owner.mid) ||
    response.owner.mid <= 0 ||
    response.owner.name.trim().length === 0
  ) {
    return {
      owner: null,
      failure: {
        kind: "video_owner_contract_failed",
        bvid: group.item.bvid,
        reason: "invalid_owner",
        sources: [...group.sources],
      },
    };
  }
  return { owner: response.owner, failure: null };
}

function planningFailure(
  group: ValidRemoteVideoGroup,
  failure: VideoPartsResolutionFailure,
): BulkVideoTrackImportFailure {
  return failure.kind === "video_pages_request_failed"
    ? { ...failure, sources: [...group.sources] }
    : { ...failure, sources: [...group.sources] };
}

function buildTrack(
  item: ValidRemoteVideoItem,
  uploader: VideoOwnerIdentity,
  page: Awaited<ReturnType<typeof resolveVideoParts>>["pages"][number],
  observedAt: string,
): Track {
  const cid = String(page.cid);
  return {
    id: deterministicTrackId(item.bvid, cid),
    bvid: item.bvid,
    cid,
    bilibiliSnapshot: {
      aid: item.aid,
      title: item.title,
      uploaderName: uploader.name,
      uploaderMid: uploader.mid,
      durationText: formatDuration(item.durationSeconds),
      coverUrl: item.coverUrl,
      description: item.description,
      publishedAt: item.publishedAt,
      pageNumber: page.page,
      pageTitle: page.part,
      pageDurationSeconds: page.durationSeconds,
    },
    availability: "available",
    unavailableReason: null,
    createdAt: observedAt,
    updatedAt: observedAt,
  };
}

function appendUniqueSources(
  existing: readonly PlannedTrackSource[],
  additions: readonly PlannedTrackSource[],
): readonly PlannedTrackSource[] {
  const seen = new Set(existing.map(({ inputIndex }) => inputIndex));
  return [
    ...existing,
    ...additions.filter(({ inputIndex }) => !seen.has(inputIndex)),
  ];
}

function bilibiliSourceKey(bvid: string, cid: string): string {
  return `${bvid}\u0000${cid}`;
}

function assertPlanningOptions(
  options: BulkVideoTrackImportPlanningOptions,
): void {
  if (
    !Number.isSafeInteger(options.concurrencyLimit) ||
    options.concurrencyLimit <= 0
  ) {
    throw new InvalidBulkVideoTrackImportPlanningOptionsError(
      "concurrencyLimit",
    );
  }
  if (typeof options.observedAt !== "string") {
    throw new InvalidBulkVideoTrackImportPlanningOptionsError("observedAt");
  }
  const observedAtMillis = Date.parse(options.observedAt);
  if (
    Number.isNaN(observedAtMillis) ||
    new Date(observedAtMillis).toISOString() !== options.observedAt
  ) {
    throw new InvalidBulkVideoTrackImportPlanningOptionsError("observedAt");
  }
}

async function mapWithConcurrencyPreservingOrder<TInput, TResult>(
  items: readonly TInput[],
  concurrencyLimit: number,
  worker: (item: TInput) => Promise<TResult>,
): Promise<readonly TResult[]> {
  const results = new Array<TResult>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(concurrencyLimit, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await worker(items[index]);
      }
    }),
  );
  return results;
}
