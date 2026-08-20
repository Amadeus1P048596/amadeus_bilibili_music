import { describe, expect, it } from "vitest";
import type { SavedAlbum } from "../../domain/savedAlbum";
import { createEmptySyncState } from "../replay";
import {
  createSavedAlbumTombstoneOperation,
  createSavedAlbumValueOperation,
  type MusicLibraryOperationMetadata,
  type MusicLibraryRegisterValue,
} from "../musicLibraryOperation";
import { replayMusicLibraryOperations } from "../musicLibraryProjection";

const album: SavedAlbum = {
  id: "video:BV-saved", source: { kind: "video", bvid: "BV-saved", aid: 1 },
  title: "合集", uploaderName: "UP", uploaderMid: 2,
  coverUrl: "", description: "", publishedAt: 0, savedAt: "2026-08-17T00:00:00Z",
  lastCheckedAt: "2026-08-17T00:00:00Z", sections: [{ id: "video", title: "歌曲" }], parts: [],
};

function metadata(sequence: number): MusicLibraryOperationMetadata {
  return {
    operationId: `device-a-${sequence}`, datasetId: "dataset-a", deviceId: "device-a",
    sequence, logicalTime: sequence, observedVersionVector: { "device-a": sequence - 1 },
    occurredAt: `2026-08-17T00:00:0${sequence}Z`,
  };
}

describe("saved album projection", () => {
  it("persists and tombstones saved albums without touching playlists", () => {
    const saved = createSavedAlbumValueOperation(metadata(1), album);
    const projected = replayMusicLibraryOperations(
      createEmptySyncState<MusicLibraryRegisterValue>("dataset-a"),
      [saved],
      "liked",
    );
    expect(projected.aggregate.savedAlbums).toEqual([album]);
    expect(projected.aggregate.library.playlists).toEqual([{ id: "liked", kind: "liked", name: "我喜欢的音乐" }]);

    const removed = replayMusicLibraryOperations(
      projected.replayState,
      [createSavedAlbumTombstoneOperation(metadata(2), album.id)],
      "liked",
    );
    expect(removed.aggregate.savedAlbums).toEqual([]);
  });
});
