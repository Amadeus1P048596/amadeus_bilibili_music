import { describe, expect, it } from "vitest";
import { testTrack } from "../../domain/__tests__/fixtures";
import {
  createRadioCandidateReservoir,
  radioEligibleCandidates,
  radioReservoirNeedsRefill,
  recordRadioReservoirSelection,
  recordReservoirDailySelection,
} from "../radioCandidateReservoir";

const tracks = (count: number) => Array.from({ length: count }, (_, index) =>
  testTrack({ id: `track-${index}`, bvid: `BV-${index}`, cid: `${index}` }));

describe("radio candidate reservoir", () => {
  it("fills to at most 90 and reports the 30-track low watermark", () => {
    const reservoir = createRadioCandidateReservoir({
      generationDateKey: "2026-08-18",
      observedAt: "2026-08-17T23:00:00.000Z",
      candidates: tracks(100),
    });
    expect(reservoir.candidates).toHaveLength(90);
    let consumed = reservoir;
    for (const track of reservoir.candidates.slice(0, 61)) {
      consumed = recordRadioReservoirSelection(consumed, track);
    }
    expect(radioReservoirNeedsRefill(consumed)).toBe(true);
  });

  it("keeps daily tracks out of Radio without creating negative feedback", () => {
    const reservoir = createRadioCandidateReservoir({
      generationDateKey: "2026-08-18",
      observedAt: "2026-08-17T23:00:00.000Z",
      candidates: tracks(40),
    });
    const daily = reservoir.candidates.slice(0, 30);
    const updated = recordReservoirDailySelection(reservoir, "2026-08-18", daily);
    expect(radioEligibleCandidates(updated).map(({ id }) => id))
      .toEqual(reservoir.candidates.slice(30).map(({ id }) => id));
  });

  it("atomically replaces a generation while preserving recent Radio history", () => {
    const old = recordRadioReservoirSelection(createRadioCandidateReservoir({
      generationDateKey: "2026-08-18",
      observedAt: "2026-08-17T23:00:00.000Z",
      candidates: tracks(40),
    }), tracks(1)[0]);
    const next = createRadioCandidateReservoir({
      generationDateKey: "2026-08-19",
      observedAt: "2026-08-18T23:00:00.000Z",
      candidates: tracks(35).map((track, index) => ({ ...track, id: `new-${index}`, bvid: `NEW-${index}` })),
      previous: old,
    });
    expect(next.generationDateKey).toBe("2026-08-19");
    expect(next.recentSourceKeys).toEqual(old.recentSourceKeys);
    expect(next.candidates.every(({ bvid }) => bvid.startsWith("NEW-"))).toBe(true);
  });

  it("limits a UGC season to two tracks in the recent twenty-track window", () => {
    const seasonTracks = tracks(4).map((track) => ({ ...track, ugcSeasonId: 301 }));
    let reservoir = createRadioCandidateReservoir({ generationDateKey: "2026-08-20", observedAt: "2026-08-20T00:00:00.000Z", candidates: [...seasonTracks, ...tracks(10).map((track, index) => ({ ...track, id: `other-${index}`, bvid: `OTHER-${index}` }))] });
    reservoir = recordRadioReservoirSelection(reservoir, seasonTracks[0]);
    reservoir = recordRadioReservoirSelection(reservoir, seasonTracks[1]);
    expect(radioEligibleCandidates(reservoir).some(({ ugcSeasonId }) => ugcSeasonId === 301)).toBe(false);
  });
});
