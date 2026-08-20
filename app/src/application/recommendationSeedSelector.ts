import type { MusicLibraryAggregate } from "./musicLibraryAggregate";
import type {
  RecommendationBehaviorEvent,
  RecommendationBehaviorLog,
} from "../domain/recommendationBehavior";
import type { Track, TrackId } from "../domain/track";

export type RecommendationSeedSource = "liked" | "playlist" | "behavior";
export type SeedEligibleBehaviorKind = Exclude<
  RecommendationBehaviorEvent["kind"],
  "block"
>;

export interface SeedSelectionPolicy {
  readonly maxSeeds: number;
  readonly sourcePriority: readonly RecommendationSeedSource[];
  readonly allowedBehaviorKinds: readonly SeedEligibleBehaviorKind[];
}

export type RecommendationSeedReason =
  | {
      readonly source: "liked" | "playlist";
      readonly sourceKey: string;
      readonly playlistId: string;
      readonly entryId: string;
      readonly trackId: TrackId;
    }
  | {
      readonly source: "behavior";
      readonly sourceKey: string;
      readonly behaviorKind: SeedEligibleBehaviorKind;
      readonly eventId: string;
      readonly occurredAt: string;
      readonly trackId: TrackId;
    };

export interface RecommendationSeed {
  readonly bvid: string;
  readonly reasons: readonly RecommendationSeedReason[];
}

export type RecommendationSeedDiagnostic =
  | {
      readonly kind: "missing_track_reference";
      readonly referenceSource:
        | "playlist_entry"
        | "behavior_event"
        | "blocklist";
      readonly sourceKey: string;
      readonly trackId: TrackId;
    }
  | {
      readonly kind: "missing_playlist_reference";
      readonly referenceSource: "playlist_entry";
      readonly sourceKey: string;
      readonly playlistId: string;
    }
  | {
      readonly kind: "invalid_behavior_occurred_at";
      readonly referenceSource: "behavior_event";
      readonly sourceKey: string;
      readonly eventId: string;
      readonly occurredAt: string;
    };

export interface RecommendationSeedSelectionResult {
  readonly seeds: readonly RecommendationSeed[];
  readonly diagnostics: readonly RecommendationSeedDiagnostic[];
}

export class InvalidSeedSelectionPolicyError extends Error {
  constructor(
    readonly field:
      | "maxSeeds"
      | "sourcePriority"
      | "allowedBehaviorKinds",
  ) {
    super(`Invalid recommendation seed-selection policy: ${field}`);
    this.name = "InvalidSeedSelectionPolicyError";
  }
}

interface RankedReason {
  readonly reason: RecommendationSeedReason;
  readonly occurredAtMillis: number | null;
}

interface RankedSeed {
  readonly seed: RecommendationSeed;
  readonly sourcePriority: number;
  readonly latestBehaviorAtMillis: number;
  readonly stableSourceKey: string;
}

const allSources: readonly RecommendationSeedSource[] = [
  "liked",
  "playlist",
  "behavior",
];
const allEligibleBehaviorKinds: readonly SeedEligibleBehaviorKind[] = [
  "complete",
  "playDuration",
  "skip",
  "replay",
  "playlistAdd",
  "playlistRemove",
  "like",
  "searchClick",
];

export class RecommendationSeedSelector {
  select(
    aggregate: MusicLibraryAggregate,
    behaviorLog: RecommendationBehaviorLog,
    policy: SeedSelectionPolicy,
  ): RecommendationSeedSelectionResult {
    validatePolicy(policy);

    const tracksById = new Map(
      aggregate.tracks.map((track) => [track.id, track] as const),
    );
    const diagnostics: RecommendationSeedDiagnostic[] = [];
    const blockedBvids = collectBlockedBvids(
      aggregate,
      behaviorLog,
      tracksById,
      diagnostics,
    );
    const reasonsByBvid = new Map<string, RankedReason[]>();
    const playlistsById = new Map(
      aggregate.library.playlists.map((playlist) => [playlist.id, playlist] as const),
    );

    for (const entry of aggregate.library.entries) {
      const sourceKey = playlistEntrySourceKey(entry.playlistId, entry.id);
      const track = tracksById.get(entry.trackId);
      if (!track) {
        diagnostics.push({
          kind: "missing_track_reference",
          referenceSource: "playlist_entry",
          sourceKey,
          trackId: entry.trackId,
        });
        continue;
      }
      const playlist = playlistsById.get(entry.playlistId);
      if (!playlist) {
        diagnostics.push({
          kind: "missing_playlist_reference",
          referenceSource: "playlist_entry",
          sourceKey,
          playlistId: entry.playlistId,
        });
        continue;
      }
      if (blockedBvids.has(track.bvid)) continue;

      const source = playlist.kind === "liked" ? "liked" : "playlist";
      appendReason(reasonsByBvid, track.bvid, {
        reason: {
          source,
          sourceKey,
          playlistId: playlist.id,
          entryId: entry.id,
          trackId: track.id,
        },
        occurredAtMillis: null,
      });
    }

    const allowedBehaviorKinds = new Set(policy.allowedBehaviorKinds);
    for (const event of behaviorLog.events) {
      if (event.kind === "block") continue;
      const sourceKey = behaviorSourceKey(event.eventId, event.trackId);
      const track = tracksById.get(event.trackId);
      if (!track) {
        diagnostics.push({
          kind: "missing_track_reference",
          referenceSource: "behavior_event",
          sourceKey,
          trackId: event.trackId,
        });
        continue;
      }
      if (!allowedBehaviorKinds.has(event.kind)) continue;
      if (blockedBvids.has(track.bvid)) continue;

      const occurredAtMillis = Date.parse(event.occurredAt);
      if (Number.isNaN(occurredAtMillis)) {
        diagnostics.push({
          kind: "invalid_behavior_occurred_at",
          referenceSource: "behavior_event",
          sourceKey,
          eventId: event.eventId,
          occurredAt: event.occurredAt,
        });
        continue;
      }
      appendReason(reasonsByBvid, track.bvid, {
        reason: {
          source: "behavior",
          sourceKey,
          behaviorKind: event.kind,
          eventId: event.eventId,
          occurredAt: event.occurredAt,
          trackId: event.trackId,
        },
        occurredAtMillis,
      });
    }

    const priorityBySource = new Map(
      policy.sourcePriority.map((source, priority) => [source, priority] as const),
    );
    const rankedSeeds = [...reasonsByBvid.entries()].map(([bvid, reasons]) =>
      rankSeed(bvid, deduplicateReasons(reasons), priorityBySource),
    );
    rankedSeeds.sort(compareRankedSeeds);
    diagnostics.sort((left, right) =>
      left.sourceKey.localeCompare(right.sourceKey),
    );

    return {
      seeds: rankedSeeds.slice(0, policy.maxSeeds).map(({ seed }) => seed),
      diagnostics,
    };
  }
}

function collectBlockedBvids(
  aggregate: MusicLibraryAggregate,
  behaviorLog: RecommendationBehaviorLog,
  tracksById: ReadonlyMap<TrackId, Track>,
  diagnostics: RecommendationSeedDiagnostic[],
): ReadonlySet<string> {
  const blockedBvids = new Set<string>();
  const exclusionsById = new Map(
    (aggregate.recommendationExclusions ?? []).map((exclusion) => [exclusion.id, exclusion] as const),
  );
  for (const exclusion of exclusionsById.values()) {
    if (exclusion.blocked) blockedBvids.add(exclusion.bvid);
  }
  for (const trackId of aggregate.recommendationBlocklist.blockedTrackIds) {
    if (exclusionsById.has(trackId)) continue;
    const sourceKey = `blocklist:${trackId}`;
    const track = tracksById.get(trackId);
    if (!track) {
      diagnostics.push({
        kind: "missing_track_reference",
        referenceSource: "blocklist",
        sourceKey,
        trackId,
      });
      continue;
    }
    blockedBvids.add(track.bvid);
  }
  for (const event of behaviorLog.events) {
    if (event.kind !== "block") continue;
    const sourceKey = behaviorSourceKey(event.eventId, event.trackId);
    const track = tracksById.get(event.trackId);
    const exclusion = exclusionsById.get(event.trackId);
    if (exclusion) {
      if (exclusion.blocked) blockedBvids.add(exclusion.bvid);
      continue;
    }
    if (!track) {
      diagnostics.push({
        kind: "missing_track_reference",
        referenceSource: "behavior_event",
        sourceKey,
        trackId: event.trackId,
      });
      continue;
    }
    blockedBvids.add(track.bvid);
  }
  return blockedBvids;
}

function appendReason(
  reasonsByBvid: Map<string, RankedReason[]>,
  bvid: string,
  reason: RankedReason,
): void {
  const reasons = reasonsByBvid.get(bvid) ?? [];
  reasons.push(reason);
  reasonsByBvid.set(bvid, reasons);
}

function deduplicateReasons(
  reasons: readonly RankedReason[],
): readonly RankedReason[] {
  const reasonsBySourceKey = new Map<string, RankedReason>();
  for (const reason of reasons) {
    if (!reasonsBySourceKey.has(reason.reason.sourceKey)) {
      reasonsBySourceKey.set(reason.reason.sourceKey, reason);
    }
  }
  return [...reasonsBySourceKey.values()];
}

function rankSeed(
  bvid: string,
  reasons: readonly RankedReason[],
  priorityBySource: ReadonlyMap<RecommendationSeedSource, number>,
): RankedSeed {
  const sortedReasons = [...reasons].sort((left, right) => {
    const sourceDifference =
      requirePriority(priorityBySource, left.reason.source) -
      requirePriority(priorityBySource, right.reason.source);
    if (sourceDifference !== 0) return sourceDifference;
    const occurredAtDifference =
      (right.occurredAtMillis ?? Number.NEGATIVE_INFINITY) -
      (left.occurredAtMillis ?? Number.NEGATIVE_INFINITY);
    if (occurredAtDifference !== 0) return occurredAtDifference;
    return left.reason.sourceKey.localeCompare(right.reason.sourceKey);
  });
  const sourcePriority = requirePriority(
    priorityBySource,
    sortedReasons[0].reason.source,
  );
  const samePriorityReasons = sortedReasons.filter(
    ({ reason }) =>
      requirePriority(priorityBySource, reason.source) === sourcePriority,
  );
  const latestBehaviorAtMillis = Math.max(
    ...sortedReasons.map(
      ({ occurredAtMillis }) => occurredAtMillis ?? Number.NEGATIVE_INFINITY,
    ),
  );
  const stableSourceKey = samePriorityReasons
    .map(({ reason }) => reason.sourceKey)
    .sort((left, right) => left.localeCompare(right))[0];

  return {
    seed: { bvid, reasons: sortedReasons.map(({ reason }) => reason) },
    sourcePriority,
    latestBehaviorAtMillis,
    stableSourceKey,
  };
}

function compareRankedSeeds(left: RankedSeed, right: RankedSeed): number {
  const sourceDifference = left.sourcePriority - right.sourcePriority;
  if (sourceDifference !== 0) return sourceDifference;
  const occurredAtDifference =
    right.latestBehaviorAtMillis - left.latestBehaviorAtMillis;
  if (occurredAtDifference !== 0) return occurredAtDifference;
  const sourceKeyDifference = left.stableSourceKey.localeCompare(
    right.stableSourceKey,
  );
  if (sourceKeyDifference !== 0) return sourceKeyDifference;
  return left.seed.bvid.localeCompare(right.seed.bvid);
}

function requirePriority(
  priorityBySource: ReadonlyMap<RecommendationSeedSource, number>,
  source: RecommendationSeedSource,
): number {
  const priority = priorityBySource.get(source);
  if (priority === undefined) {
    throw new InvalidSeedSelectionPolicyError("sourcePriority");
  }
  return priority;
}

function validatePolicy(policy: SeedSelectionPolicy): void {
  if (!Number.isSafeInteger(policy.maxSeeds) || policy.maxSeeds < 0) {
    throw new InvalidSeedSelectionPolicyError("maxSeeds");
  }
  if (
    policy.sourcePriority.length !== allSources.length ||
    new Set(policy.sourcePriority).size !== allSources.length ||
    policy.sourcePriority.some((source) => !allSources.includes(source))
  ) {
    throw new InvalidSeedSelectionPolicyError("sourcePriority");
  }
  if (
    new Set(policy.allowedBehaviorKinds).size !==
      policy.allowedBehaviorKinds.length ||
    policy.allowedBehaviorKinds.some(
      (kind) => !allEligibleBehaviorKinds.includes(kind),
    )
  ) {
    throw new InvalidSeedSelectionPolicyError("allowedBehaviorKinds");
  }
}

function playlistEntrySourceKey(playlistId: string, entryId: string): string {
  return `playlist:${playlistId}:entry:${entryId}`;
}

function behaviorSourceKey(eventId: string, trackId: TrackId): string {
  return `behavior:${eventId}:track:${trackId}`;
}
