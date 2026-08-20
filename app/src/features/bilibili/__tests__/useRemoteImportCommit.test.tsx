// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Track } from "../../../domain/track";
import type { RemoteImportPreviewPlan } from "../useRemoteImportPreview";
import {
  RemoteImportRetryPlanningError,
  useRemoteImportCommit,
} from "../useRemoteImportCommit";

describe("useRemoteImportCommit", () => {
  it("retries only failed tracks and keeps the original target playlist", async () => {
    const plannedTrack = track("1");
    const addTrackToPlaylist = vi
      .fn<(track: Track, playlistId: string) => Promise<boolean>>()
      .mockRejectedValueOnce(new Error("第一次写入失败"))
      .mockResolvedValueOnce(true);
    const retryPlanningFailures = vi.fn(async () => ({
      successes: [],
      failures: [],
    }));
    const { result } = renderHook(() =>
      useRemoteImportCommit({ addTrackToPlaylist, retryPlanningFailures }),
    );

    await act(async () => {
      await result.current.start(plan(plannedTrack), "playlist-a");
    });
    expect(result.current.state.phase).toBe("complete");

    await act(async () => {
      await result.current.retryFailures();
    });

    expect(addTrackToPlaylist).toHaveBeenCalledTimes(2);
    expect(addTrackToPlaylist).toHaveBeenNthCalledWith(
      2,
      plannedTrack,
      "playlist-a",
    );
    expect(retryPlanningFailures).toHaveBeenCalledWith([]);
    expect(result.current.state).toEqual(
      expect.objectContaining({
        phase: "complete",
        playlistId: "playlist-a",
        result: expect.objectContaining({
          added: [plannedTrack],
          requestFailures: [],
        }),
      }),
    );
  });

  it("restores the completed result when rebuilding remote failures fails", async () => {
    const plannedTrack = track("1");
    const addTrackToPlaylist = vi
      .fn<(track: Track, playlistId: string) => Promise<boolean>>()
      .mockRejectedValueOnce(new Error("private directory path"));
    const retryPlanningFailures = vi.fn(async () => {
      throw new Error("remote payload must not enter state");
    });
    const { result } = renderHook(() =>
      useRemoteImportCommit({ addTrackToPlaylist, retryPlanningFailures }),
    );

    await act(async () => {
      await result.current.start(plan(plannedTrack), "playlist-a");
    });
    const completed = result.current.state;

    await expect(
      act(async () => result.current.retryFailures()),
    ).rejects.toBeInstanceOf(RemoteImportRetryPlanningError);
    expect(result.current.state).toEqual(completed);
    expect(JSON.stringify(result.current.state)).not.toContain(
      "private directory path",
    );
    expect(JSON.stringify(result.current.state)).not.toContain(
      "remote payload",
    );
  });
});

function plan(track: Track): RemoteImportPreviewPlan {
  return {
    successes: [
      {
        track,
        id: track.id,
        title: track.bilibiliSnapshot.title,
        pageNumber: track.bilibiliSnapshot.pageNumber,
        pageTitle: track.bilibiliSnapshot.pageTitle,
        bvid: track.bvid,
        cid: track.cid,
      },
    ],
    failures: [],
  };
}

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
