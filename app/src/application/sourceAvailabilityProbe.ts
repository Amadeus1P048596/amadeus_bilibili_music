import type { TrackSourceAvailabilityObservation } from "./trackSourceAvailability";
import type { Track } from "../domain/track";

export interface SourceAvailabilityProbeGateway {
  getVideoPages(request: { readonly bvid: string }): Promise<unknown>;
}

export class SourceAvailabilityProbeService {
  constructor(private readonly gateway: SourceAvailabilityProbeGateway) {}

  async probe(
    source: Pick<Track, "bvid" | "cid">,
  ): Promise<TrackSourceAvailabilityObservation> {
    if (!isValidSource(source)) {
      return {
        kind: "unknown",
        reason: { kind: "invalid_track_source" },
      };
    }

    let response: unknown;
    try {
      response = await this.gateway.getVideoPages({ bvid: source.bvid });
    } catch {
      // Network, HTTP, remote and bridge-contract failures are deliberately
      // indistinguishable here: none proves that a video part was removed.
      return { kind: "unknown", reason: { kind: "probe_failed" } };
    }

    const pages = parseMatchingVideoPages(response, source.bvid);
    if (!pages) {
      return {
        kind: "unknown",
        reason: { kind: "probe_contract_changed" },
      };
    }
    if (pages.some((cid) => String(cid) === source.cid)) {
      return { kind: "confirmed_available" };
    }
    return {
      kind: "confirmed_unavailable",
      reason: {
        kind: "video_part_missing",
        bvid: source.bvid,
        cid: source.cid,
      },
    };
  }
}

function isValidSource(source: Pick<Track, "bvid" | "cid">): boolean {
  return Boolean(source.bvid.trim()) && /^[1-9]\d*$/.test(source.cid);
}

function parseMatchingVideoPages(
  value: unknown,
  expectedBvid: string,
): readonly number[] | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.bvid !== expectedBvid || !Array.isArray(record.pages)) return null;

  const cids: number[] = [];
  for (const page of record.pages) {
    if (typeof page !== "object" || page === null) return null;
    const cid = (page as Record<string, unknown>).cid;
    if (!Number.isSafeInteger(cid) || (cid as number) <= 0) return null;
    cids.push(cid as number);
  }
  return cids;
}
