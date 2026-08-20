import { describe, expect, it } from "vitest";
import { testTrack } from "../../../domain/__tests__/fixtures";
import { createRadioCandidateReservoir } from "../../../application/radioCandidateReservoir";
import {
  deserializeRadioCandidateReservoirV1,
  RadioCandidateReservoirCorruptError,
  serializeRadioCandidateReservoirV1,
} from "../radioCandidateReservoirStore";

describe("radio candidate reservoir store", () => {
  it("round-trips metadata without audio URLs or credentials", () => {
    const reservoir = createRadioCandidateReservoir({
      generationDateKey: "2026-08-18",
      observedAt: "2026-08-17T23:00:00.000Z",
      candidates: [testTrack({ id: "track", bvid: "BV-track", cid: "1" })],
    });
    expect(deserializeRadioCandidateReservoirV1(serializeRadioCandidateReservoirV1(reservoir)))
      .toEqual(reservoir);
  });

  it("rejects sensitive or malformed persisted state", () => {
    expect(() => deserializeRadioCandidateReservoirV1(JSON.stringify({ token: "secret" })))
      .toThrow(RadioCandidateReservoirCorruptError);
  });
});
