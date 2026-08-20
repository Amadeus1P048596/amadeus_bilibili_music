import { describe, expect, it, vi } from "vitest";

import {
  executeRemotePlaylistImport,
  type RemotePlaylistImportPort,
} from "../remotePlaylistImportExecutor";
import type { Track } from "../../domain/track";

describe("executeRemotePlaylistImport", () => {
  it("retains successes, reports duplicates and continues after request failures", async () => {
    const tracks = [track("1"), track("2"), track("3")];
    const addTrackToPlaylist = vi
      .fn<RemotePlaylistImportPort["addTrackToPlaylist"]>()
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new Error("同步目录不可写"))
      .mockResolvedValueOnce(false);
    const progress = vi.fn();

    const result = await executeRemotePlaylistImport(
      tracks,
      "playlist-a",
      { addTrackToPlaylist },
      { isCancellationRequested: () => false },
      progress,
    );

    expect(result.added).toEqual([tracks[0]]);
    expect(result.duplicates).toEqual([tracks[2]]);
    expect(result.requestFailures).toEqual([
      { track: tracks[1], reason: "local_write_failed" },
    ]);
    expect(result.cancelled).toEqual([]);
    expect(addTrackToPlaylist).toHaveBeenCalledTimes(3);
    expect(addTrackToPlaylist).toHaveBeenNthCalledWith(
      1,
      tracks[0],
      "playlist-a",
    );
    expect(progress).toHaveBeenLastCalledWith({
      completed: 3,
      total: 3,
      pending: 0,
      failures: 1,
    });
  });

  it("stops before the next item when cancelled and preserves completed items", async () => {
    const tracks = [track("1"), track("2"), track("3")];
    let cancelled = false;
    const addTrackToPlaylist = vi.fn(async () => {
      cancelled = true;
      return true;
    });

    const result = await executeRemotePlaylistImport(
      tracks,
      "playlist-a",
      { addTrackToPlaylist },
      { isCancellationRequested: () => cancelled },
      vi.fn(),
    );

    expect(result.added).toEqual([tracks[0]]);
    expect(result.cancelled).toEqual([tracks[1], tracks[2]]);
    expect(addTrackToPlaylist).toHaveBeenCalledTimes(1);
  });
});

function track(cid: string): Track {
  return {
    id: `bilibili:7:BV1test:${cid}`,
    bvid: "BV1test",
    cid,
    bilibiliSnapshot: {
      aid: 1,
      title: `歌曲 ${cid}`,
      uploaderName: "测试 UP",
      uploaderMid: 2,
      durationText: "03:00",
      coverUrl: "",
      description: "",
      publishedAt: 1,
      pageNumber: Number(cid),
      pageTitle: `P${cid}`,
      pageDurationSeconds: 180,
    },
    availability: "available",
    unavailableReason: null,
    createdAt: "2026-08-11T00:00:00.000Z",
    updatedAt: "2026-08-11T00:00:00.000Z",
  };
}
