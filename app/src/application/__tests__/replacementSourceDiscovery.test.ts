import { describe, expect, it, vi } from "vitest";

import { testTrack } from "../../domain/__tests__/fixtures";
import {
  ReplacementSourceDiscoveryService,
  suggestReplacementSearchQueries,
  type ReplacementSourceGateway,
} from "../replacementSourceDiscovery";

describe("replacement source discovery", () => {
  it("builds explicit title and uploader queries without choosing a candidate", () => {
    const base = testTrack({ id: "old", bvid: "BV1old", cid: "101" });
    const track = {
      ...base,
      bilibiliSnapshot: {
        ...base.bilibiliSnapshot,
        title: "  Song   Name ",
        uploaderName: " Singer ",
        pageTitle: "Live Version",
      },
    };

    expect(suggestReplacementSearchQueries(track)).toEqual([
      {
        query: "Song Name Singer",
        reason: "video_title_and_uploader",
      },
      { query: "Song Name", reason: "video_title" },
      {
        query: "Live Version Singer",
        reason: "part_title_and_uploader",
      },
    ]);
  });

  it("returns every search result and every part for a later user selection", async () => {
    const gateway: ReplacementSourceGateway = {
      searchVideos: vi.fn(async ({ page }) => ({
        page,
        pageSize: 20,
        totalResults: 2,
        totalPages: 1,
        items: [searchItem("BV1candidateA"), searchItem("BV1candidateB")],
      })),
      getVideoPages: vi.fn(async ({ bvid }) => ({
        bvid,
        pages: [
          { cid: 101, page: 1, part: "P1", durationSeconds: 90 },
          { cid: 102, page: 2, part: "P2", durationSeconds: 120 },
        ],
      })),
    };
    const service = new ReplacementSourceDiscoveryService(gateway);

    const search = await service.search(
      { query: "Song Singer", reason: "video_title_and_uploader" },
      1,
    );
    const parts = await service.listPartsForUserSelection("BV1candidateA");

    expect(search.items.map(({ bvid }) => bvid)).toEqual([
      "BV1candidateA",
      "BV1candidateB",
    ]);
    expect(parts.pages.map(({ cid }) => cid)).toEqual([101, 102]);
  });
});

function searchItem(bvid: string) {
  return {
    bvid,
    aid: 1,
    title: bvid,
    uploaderName: "Fixture uploader",
    uploaderMid: 42,
    durationText: "03:00",
    coverUrl: "https://example.invalid/cover.jpg",
    description: "Fixture",
    publishedAt: 1_700_000_000,
  };
}
