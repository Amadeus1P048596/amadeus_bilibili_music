import { describe, expect, it, vi } from "vitest";

import {
  createMusicLibraryAggregate,
  importSearchTrackIntoPlaylist,
  TrackIdConflictError,
  type MusicLibraryAggregate,
} from "../../../application/musicLibraryAggregate";
import { MusicLibraryOperationBatch } from "../../../application/musicLibraryOperationBatch";
import { testTrack } from "../../../domain/__tests__/fixtures";
import type { RecommendationExclusion } from "../../../domain/recommendationExclusion";
import {
  executeRecommendationBlockMutation,
  planRecommendationBlockMutation,
} from "../recommendationBlockMutation";

const blockedAt = "2026-08-17T00:00:00.000Z";

describe("recommendation block mutation", () => {
  it("resolves the canonical local source and makes repeat blocking idempotent", () => {
    const track = testTrack({ id: "track-a", bvid: "BV1block", cid: "100" });
    const aggregate = importSearchTrackIntoPlaylist(
      createMusicLibraryAggregate("liked"),
      { playlistId: "liked", entryId: "entry-a", track },
    );

    const first = planRecommendationBlockMutation(aggregate, track, blockedAt);
    const duplicate = planRecommendationBlockMutation(first.aggregate, track, blockedAt);

    expect(first).toMatchObject({ trackId: track.id, blocked: true });
    expect(first.aggregate.library).toBe(aggregate.library);
    expect(first.aggregate.tracks).toBe(aggregate.tracks);
    expect(first.aggregate.recommendationExclusions).toEqual([first.exclusion]);
    expect(duplicate.blocked).toBe(false);
    expect(duplicate.aggregate).toBe(first.aggregate);
  });

  it("stores a hidden exclusion without registering a MusicLibrary Track", () => {
    const candidate = testTrack({ id: "candidate-track", bvid: "BV1candidate", cid: "999" });
    const mutation = planRecommendationBlockMutation(
      createMusicLibraryAggregate("liked"),
      candidate,
      blockedAt,
    );

    expect(mutation.aggregate.tracks).toEqual([]);
    expect(mutation.aggregate.library.entries).toEqual([]);
    expect(mutation.exclusion).toEqual({
      id: candidate.id,
      bvid: candidate.bvid,
      cid: candidate.cid,
      blocked: true,
      blockedAt,
      features: {
        title: candidate.bilibiliSnapshot.title,
        uploaderMid: candidate.bilibiliSnapshot.uploaderMid,
        uploaderName: candidate.bilibiliSnapshot.uploaderName,
      },
    });
    expect(mutation.aggregate.recommendationBlocklist.blockedTrackIds).toEqual([candidate.id]);
  });

  it("reuses a canonical same-source identity without overwriting its snapshot", () => {
    const canonical = testTrack({ id: "canonical", bvid: "BV1same", cid: "100" });
    const incoming = {
      ...testTrack({ id: "incoming", bvid: "BV1same", cid: "100" }),
      bilibiliSnapshot: { ...canonical.bilibiliSnapshot, title: "newer candidate snapshot" },
    };
    const aggregate = importSearchTrackIntoPlaylist(
      createMusicLibraryAggregate("liked"),
      { playlistId: "liked", entryId: "canonical-entry", track: canonical },
    );

    const mutation = planRecommendationBlockMutation(aggregate, incoming, blockedAt);

    expect(mutation.trackId).toBe(canonical.id);
    expect(mutation.exclusion.features?.title).toBe(canonical.bilibiliSnapshot.title);
    expect(mutation.aggregate.tracks).toEqual([canonical]);
  });

  it("rejects an exclusion id already bound to another source", () => {
    const existing = testTrack({ id: "conflicting-id", bvid: "BV1existing", cid: "100" });
    const aggregate = importSearchTrackIntoPlaylist(
      createMusicLibraryAggregate("liked"),
      { playlistId: "liked", entryId: "existing-entry", track: existing },
    );
    const conflicting = testTrack({ id: "conflicting-id", bvid: "BV1different", cid: "200" });

    expect(() => planRecommendationBlockMutation(aggregate, conflicting, blockedAt))
      .toThrow(TrackIdConflictError);
  });

  it("persists only the hidden exclusion and nothing on repeat", async () => {
    const track = testTrack({ id: "track-a", bvid: "BV1block", cid: "100" });
    const aggregate = createMusicLibraryAggregate("liked");
    let operationTargets: readonly { readonly entityType: string; readonly field: string }[] = [];
    const persist = vi.fn(async (
      _next: MusicLibraryAggregate,
      exclusion: RecommendationExclusion,
    ) => {
      const batch = new MusicLibraryOperationBatch({
        deviceId: "device-a",
        datasetId: "dataset-a",
        sequence: 0,
        logicalTime: 0,
        versionVector: {},
      });
      batch.setRecommendationExclusion(exclusion);
      operationTargets = batch.complete().operations.map(({ target }) => target);
    });
    const first = await executeRecommendationBlockMutation(aggregate, track, blockedAt, persist);
    const duplicate = await executeRecommendationBlockMutation(first.aggregate, track, blockedAt, persist);

    expect(first.blocked).toBe(true);
    expect(duplicate.blocked).toBe(false);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledWith(first.aggregate, first.exclusion);
    expect(operationTargets).toEqual([
      { entityType: "recommendation_exclusion", entityId: track.id, field: "value" },
    ]);
  });
});
