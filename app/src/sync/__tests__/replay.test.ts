import { describe, expect, it } from "vitest";

import {
  createEmptySyncState,
  materializeRegister,
  replayOperations,
  replaySnapshot,
} from "../replay";
import { deviceLog, operation } from "./fixtures";

describe("replayOperations", () => {
  it("is deterministic for duplicate and out-of-order operations", () => {
    const older = operation({
      operationId: "device-a-1",
      deviceId: "device-a",
      sequence: 1,
      logicalTime: 1,
      mutation: { kind: "set", value: "旧名称" },
    });
    const newer = operation({
      operationId: "device-b-1",
      deviceId: "device-b",
      sequence: 1,
      logicalTime: 2,
      mutation: { kind: "set", value: "新名称" },
    });

    const forward = replayOperations(createEmptySyncState("dataset-a"), [
      older,
      newer,
      older,
    ]);
    const reversed = replayOperations(createEmptySyncState("dataset-a"), [
      newer,
      older,
      newer,
    ]);

    expect(materializeRegister(forward, older.target)).toEqual({
      kind: "value",
      value: "新名称",
    });
    expect(materializeRegister(reversed, older.target)).toEqual(
      materializeRegister(forward, older.target),
    );
    expect(forward.appliedOperationIds.size).toBe(2);
    expect(reversed.appliedOperationIds.size).toBe(2);
  });

  it("merges unrelated registers independently", () => {
    const name = operation({
      operationId: "device-a-1",
      deviceId: "device-a",
      sequence: 1,
      logicalTime: 1,
      target: {
        entityType: "playlist",
        entityId: "playlist-a",
        field: "name",
      },
      mutation: { kind: "set", value: "通勤" },
    });
    const description = operation({
      operationId: "device-b-1",
      deviceId: "device-b",
      sequence: 1,
      logicalTime: 1,
      target: {
        entityType: "playlist",
        entityId: "playlist-a",
        field: "description",
      },
      mutation: { kind: "set", value: "早高峰" },
    });

    const state = replayOperations(createEmptySyncState("dataset-a"), [
      description,
      name,
    ]);

    expect(materializeRegister(state, name.target)).toEqual({
      kind: "value",
      value: "通勤",
    });
    expect(materializeRegister(state, description.target)).toEqual({
      kind: "value",
      value: "早高峰",
    });
  });

  it("keeps a newer tombstone when an older value arrives later", () => {
    const value = operation({
      operationId: "device-a-1",
      deviceId: "device-a",
      sequence: 1,
      logicalTime: 1,
      mutation: { kind: "set", value: "存在" },
    });
    const deleted = operation<string>({
      operationId: "device-b-1",
      deviceId: "device-b",
      sequence: 1,
      logicalTime: 2,
      mutation: { kind: "tombstone" },
    });

    const state = replayOperations(createEmptySyncState("dataset-a"), [
      deleted,
      value,
    ]);

    expect(materializeRegister(state, value.target)).toEqual({
      kind: "tombstone",
    });
  });

  it("replays per-device logs on top of a snapshot", () => {
    const snapshotted = operation({
      operationId: "device-a-1",
      deviceId: "device-a",
      sequence: 1,
      logicalTime: 1,
      mutation: { kind: "set", value: "快照名称" },
    });
    const snapshotState = replayOperations(
      createEmptySyncState("dataset-a"),
      [snapshotted],
    );
    const latest = operation({
      operationId: "device-b-1",
      deviceId: "device-b",
      sequence: 1,
      logicalTime: 2,
      mutation: { kind: "set", value: "日志名称" },
    });

    const replayed = replaySnapshot(
      { datasetId: "dataset-a", state: snapshotState },
      [
        deviceLog("device-a", [snapshotted]),
        deviceLog("device-b", [latest]),
      ],
    );

    expect(materializeRegister(replayed, latest.target)).toEqual({
      kind: "value",
      value: "日志名称",
    });
    expect(replayed.appliedOperationIds.size).toBe(2);
  });
});
