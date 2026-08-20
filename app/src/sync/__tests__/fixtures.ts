import type {
  DeviceOperationLog,
  SyncOperation,
  SyncRegisterTarget,
} from "../protocol";

const defaultTarget: SyncRegisterTarget = {
  entityType: "playlist",
  entityId: "playlist-a",
  field: "name",
};

export function operation<Value>(input: {
  operationId: string;
  deviceId: string;
  sequence: number;
  logicalTime: number;
  target?: SyncRegisterTarget;
  mutation: SyncOperation<Value>["mutation"];
}): SyncOperation<Value> {
  return {
    operationId: input.operationId,
    datasetId: "dataset-a",
    deviceId: input.deviceId,
    sequence: input.sequence,
    logicalTime: input.logicalTime,
    observedVersionVector: {},
    occurredAt: "2026-08-11T00:00:00.000Z",
    target: input.target ?? defaultTarget,
    mutation: input.mutation,
  };
}

export function deviceLog<Value>(
  deviceId: string,
  operations: readonly SyncOperation<Value>[],
): DeviceOperationLog<Value> {
  return { deviceId, operations };
}
