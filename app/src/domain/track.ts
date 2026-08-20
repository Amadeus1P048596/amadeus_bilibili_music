export type TrackId = string;

export interface BilibiliMediaSnapshot {
  readonly aid: number;
  readonly title: string;
  readonly uploaderName: string;
  readonly uploaderMid: number;
  readonly durationText: string;
  readonly coverUrl: string;
  readonly description: string;
  readonly publishedAt: number;
  readonly pageNumber: number;
  readonly pageTitle: string;
  readonly pageDurationSeconds: number;
}

export type TrackAvailability = "unknown" | "available" | "unavailable";

/** A local track binds directly to exactly one Bilibili video part. */
export interface Track {
  readonly id: TrackId;
  readonly bvid: string;
  readonly cid: string;
  /** Bilibili UGC season membership belongs to the BVID, not the CID. */
  readonly ugcSeasonId?: number | null;
  readonly bilibiliSnapshot: BilibiliMediaSnapshot;
  readonly availability: TrackAvailability;
  readonly unavailableReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export function hasSameBilibiliSource(left: Track, right: Track): boolean {
  return left.bvid === right.bvid && left.cid === right.cid;
}
