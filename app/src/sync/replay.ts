import { compareOperationOrder } from "./operationOrder";
import type {
  DatasetId,
  DeviceOperationLog,
  SyncOperation,
  SyncRegisterTarget,
  SyncReplayState,
  SyncSnapshot,
} from "./protocol";

export class SyncDatasetMismatchError extends Error {
  constructor(expected: DatasetId, actual: DatasetId) {
    super(`Sync dataset mismatch: expected ${expected}, received ${actual}`);
    this.name = "SyncDatasetMismatchError";
  }
}

export function createEmptySyncState<Value>(
  datasetId: DatasetId,
): SyncReplayState<Value> {
  return {
    datasetId,
    registers: new Map(),
    appliedOperationIds: new Set(),
  };
}

export function replayOperations<Value>(
  initialState: SyncReplayState<Value>,
  operations: readonly SyncOperation<Value>[],
): SyncReplayState<Value> {
  for (const operation of operations) {
    if (operation.datasetId !== initialState.datasetId) {
      throw new SyncDatasetMismatchError(
        initialState.datasetId,
        operation.datasetId,
      );
    }
  }

  const unseenByOperationId = new Map<string, SyncOperation<Value>>();
  for (const operation of operations) {
    if (
      !initialState.appliedOperationIds.has(operation.operationId) &&
      !unseenByOperationId.has(operation.operationId)
    ) {
      unseenByOperationId.set(operation.operationId, operation);
    }
  }

  const orderedOperations = [...unseenByOperationId.values()].sort(
    compareOperationOrder,
  );
  const registers = new Map(initialState.registers);
  const appliedOperationIds = new Set(initialState.appliedOperationIds);

  for (const operation of orderedOperations) {
    const key = registerKey(operation.target);
    const current = registers.get(key);
    if (
      !current ||
      compareOperationOrder(current.operation, operation) < 0
    ) {
      registers.set(key, {
        target: operation.target,
        mutation: operation.mutation,
        operation,
      });
    }
    appliedOperationIds.add(operation.operationId);
  }

  return {
    datasetId: initialState.datasetId,
    registers,
    appliedOperationIds,
  };
}

export function replaySnapshot<Value>(
  snapshot: SyncSnapshot<Value>,
  deviceLogs: readonly DeviceOperationLog<Value>[],
): SyncReplayState<Value> {
  if (snapshot.datasetId !== snapshot.state.datasetId) {
    throw new SyncDatasetMismatchError(
      snapshot.datasetId,
      snapshot.state.datasetId,
    );
  }

  return replayOperations(
    snapshot.state,
    deviceLogs.flatMap(({ operations }) => operations),
  );
}

export function materializeRegister<Value>(
  state: SyncReplayState<Value>,
  target: SyncRegisterTarget,
): { readonly kind: "value"; readonly value: Value } | {
  readonly kind: "tombstone";
} | undefined {
  const register = state.registers.get(registerKey(target));
  if (!register) {
    return undefined;
  }
  if (register.mutation.kind === "tombstone") {
    return { kind: "tombstone" };
  }
  return { kind: "value", value: register.mutation.value };
}

function registerKey(target: SyncRegisterTarget): string {
  return JSON.stringify([target.entityType, target.entityId, target.field]);
}
