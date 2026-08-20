import { describe, expect, it } from "vitest";

import { hasSameBilibiliSource } from "../track";
import { testTrack } from "./fixtures";

describe("Track", () => {
  it("uses both bvid and cid to identify its single Bilibili source", () => {
    const firstPart = testTrack({ id: "track-1", bvid: "BV1example", cid: "100" });
    const sameSource = testTrack({ id: "track-2", bvid: "BV1example", cid: "100" });
    const secondPart = testTrack({ id: "track-3", bvid: "BV1example", cid: "101" });

    expect(hasSameBilibiliSource(firstPart, sameSource)).toBe(true);
    expect(hasSameBilibiliSource(firstPart, secondPart)).toBe(false);
  });
});
