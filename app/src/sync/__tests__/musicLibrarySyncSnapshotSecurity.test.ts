import { describe, expect, it } from "vitest";

import { testTrack } from "../../domain/__tests__/fixtures";
import {
  createTrackValueOperation,
  MusicLibraryOperationValidationError,
  type MusicLibraryOperationMetadata,
  type MusicLibraryRegisterValue,
} from "../musicLibraryOperation";
import {
  deserializeMusicLibrarySyncSnapshotV1,
  serializeMusicLibrarySyncSnapshotV1,
} from "../musicLibrarySyncSnapshot";
import { createEmptySyncState, replayOperations } from "../replay";

const DATASET_ID = "dataset-security";

describe("music-library sync snapshot security boundary", () => {
  it("rejects common secret and temporary-audio fields without echoing values", () => {
    const operation = createTrackValueOperation(
      metadata(),
      testTrack({ id: "track-a", bvid: "BV1security", cid: "100" }),
    );
    const replayState = replayOperations<MusicLibraryRegisterValue>(
      createEmptySyncState(DATASET_ID),
      [operation],
    );
    const snapshot = serializeMusicLibrarySyncSnapshotV1({
      replayState,
      likedPlaylistId: "liked",
      versionVector: { "device-a": 1 },
      maxLogicalTime: 1,
    });

    for (const field of [
      "cookie",
      "apiKey",
      "authorization",
      "refreshToken",
      "qrCodeKey",
      "audioUrl",
      "playbackUrl",
      "baseUrl",
      "backupUrls",
    ]) {
      const secret = `must-not-cross-${field}`;
      const tainted = JSON.parse(JSON.stringify(snapshot)) as {
        registerOperations: Array<{
          mutation: { value: Record<string, unknown> };
        }>;
      };
      tainted.registerOperations[0].mutation.value[field] = secret;

      const error = captureError(() =>
        deserializeMusicLibrarySyncSnapshotV1(tainted, DATASET_ID),
      );
      expect(error).toBeInstanceOf(MusicLibraryOperationValidationError);
      expect(String(error)).not.toContain(secret);
      expect(JSON.stringify(error)).not.toContain(secret);
    }
  });
});

function metadata(): MusicLibraryOperationMetadata {
  return {
    operationId: "device-a-1",
    datasetId: DATASET_ID,
    deviceId: "device-a",
    sequence: 1,
    logicalTime: 1,
    observedVersionVector: {},
    occurredAt: "2026-08-11T08:00:00.000Z",
  };
}

function captureError(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error("Expected action to fail");
}
