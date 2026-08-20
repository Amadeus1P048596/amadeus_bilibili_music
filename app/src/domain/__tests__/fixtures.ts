import type { Track } from "../track";

export function testTrack(input: {
  readonly id: string;
  readonly bvid: string;
  readonly cid: string;
}): Track {
  return {
    ...input,
    bilibiliSnapshot: {
      aid: 1,
      title: input.bvid,
      uploaderName: "测试 UP 主",
      uploaderMid: 2,
      durationText: "03:00",
      coverUrl: "https://example.invalid/cover.jpg",
      description: "测试曲目",
      publishedAt: 0,
      pageNumber: 1,
      pageTitle: "P1",
      pageDurationSeconds: 180,
    },
    availability: "available",
    unavailableReason: null,
    createdAt: "2026-08-11T00:00:00.000Z",
    updatedAt: "2026-08-11T00:00:00.000Z",
  };
}
