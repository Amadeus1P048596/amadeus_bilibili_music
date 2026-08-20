import type { SyncOperation } from "./protocol";

type OrderedOperation = Pick<
  SyncOperation<unknown>,
  "logicalTime" | "deviceId" | "operationId"
>;

export function compareOperationOrder(
  left: OrderedOperation,
  right: OrderedOperation,
): number {
  if (left.logicalTime !== right.logicalTime) {
    return left.logicalTime < right.logicalTime ? -1 : 1;
  }
  if (left.deviceId !== right.deviceId) {
    return left.deviceId < right.deviceId ? -1 : 1;
  }
  if (left.operationId === right.operationId) {
    return 0;
  }
  return left.operationId < right.operationId ? -1 : 1;
}
