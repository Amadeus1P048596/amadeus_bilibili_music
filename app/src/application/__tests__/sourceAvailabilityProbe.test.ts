import { describe, expect, it, vi } from "vitest";

import {
  SourceAvailabilityProbeService,
  type SourceAvailabilityProbeGateway,
} from "../sourceAvailabilityProbe";

describe("SourceAvailabilityProbeService", () => {
  it("confirms availability only when the matching BVID response contains the CID", async () => {
    const service = serviceWith(async () => ({
      bvid: "BV1source",
      pages: [{ cid: 101 }, { cid: 102 }],
    }));

    await expect(
      service.probe({ bvid: "BV1source", cid: "102" }),
    ).resolves.toEqual({ kind: "confirmed_available" });
  });

  it("confirms unavailability when a valid successful response no longer contains the CID", async () => {
    const service = serviceWith(async () => ({
      bvid: "BV1source",
      pages: [{ cid: 101 }],
    }));

    await expect(
      service.probe({ bvid: "BV1source", cid: "999" }),
    ).resolves.toEqual({
      kind: "confirmed_unavailable",
      reason: {
        kind: "video_part_missing",
        bvid: "BV1source",
        cid: "999",
      },
    });
  });

  it("keeps network, HTTP, remote and thrown contract failures unknown", async () => {
    const failures = [
      { kind: "network", capability: "video_pages" },
      { kind: "http_status", status: 503 },
      { kind: "remote", code: -412 },
      new Error("bridge contract changed"),
    ];

    for (const failure of failures) {
      const service = serviceWith(async () => {
        throw failure;
      });
      await expect(
        service.probe({ bvid: "BV1source", cid: "101" }),
      ).resolves.toEqual({
        kind: "unknown",
        reason: { kind: "probe_failed" },
      });
    }
  });

  it("keeps mismatched identities and malformed page contracts unknown", async () => {
    const mismatch = serviceWith(async () => ({
      bvid: "BV1other",
      pages: [{ cid: 101 }],
    }));
    const malformed = serviceWith(async () => ({
      bvid: "BV1source",
      pages: [{ cid: "101" }],
    }));

    await expect(
      mismatch.probe({ bvid: "BV1source", cid: "101" }),
    ).resolves.toEqual({
      kind: "unknown",
      reason: { kind: "probe_contract_changed" },
    });
    await expect(
      malformed.probe({ bvid: "BV1source", cid: "101" }),
    ).resolves.toEqual({
      kind: "unknown",
      reason: { kind: "probe_contract_changed" },
    });
  });
});

function serviceWith(
  getVideoPages: SourceAvailabilityProbeGateway["getVideoPages"],
): SourceAvailabilityProbeService {
  return new SourceAvailabilityProbeService({
    getVideoPages: vi.fn(getVideoPages),
  });
}
