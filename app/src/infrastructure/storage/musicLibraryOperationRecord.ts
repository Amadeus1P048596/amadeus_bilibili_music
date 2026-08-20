import {
  assertMusicLibraryOperation,
  type MusicLibraryOperation,
} from "../../sync/musicLibraryOperation";
import type { JsonValue, OperationRecord } from "./types";

export function musicLibraryOperationToRecord(
  operation: MusicLibraryOperation,
): OperationRecord {
  assertMusicLibraryOperation(operation);
  return {
    schemaVersion: operation.schemaVersion,
    operationId: operation.operationId,
    datasetId: operation.datasetId,
    deviceId: operation.deviceId,
    sequence: operation.sequence,
    observedVersionVector: operation.observedVersionVector,
    logicalTime: operation.logicalTime,
    entityType: operation.target.entityType,
    entityId: operation.target.entityId,
    semanticOperation: operation.target.field,
    payload: { mutation: operation.mutation } as JsonValue,
    occurredAt: operation.occurredAt,
  };
}

export function musicLibraryOperationFromRecord(
  record: OperationRecord,
): MusicLibraryOperation {
  if (
    typeof record.payload !== "object" ||
    record.payload === null ||
    Array.isArray(record.payload) ||
    Object.keys(record.payload).length !== 1 ||
    !("mutation" in record.payload) ||
    record.occurredAt === null
  ) {
    throw new Error("Music-library operation record payload is invalid");
  }
  const operation: unknown = {
    schemaVersion: record.schemaVersion,
    operationId: record.operationId,
    datasetId: record.datasetId,
    deviceId: record.deviceId,
    sequence: record.sequence,
    observedVersionVector: record.observedVersionVector,
    logicalTime: record.logicalTime,
    occurredAt: record.occurredAt,
    target: {
      entityType: record.entityType,
      entityId: record.entityId,
      field: record.semanticOperation,
    },
    mutation: record.payload.mutation,
  };
  assertMusicLibraryOperation(operation);
  return operation;
}
