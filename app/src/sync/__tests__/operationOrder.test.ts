import { describe, expect, it } from "vitest";

import { compareOperationOrder } from "../operationOrder";
import { operation } from "./fixtures";

describe("compareOperationOrder", () => {
  it("orders by logicalTime, then deviceId, then operationId", () => {
    const logicalEarlier = operation({
      operationId: "z-1",
      deviceId: "z",
      sequence: 1,
      logicalTime: 1,
      mutation: { kind: "set", value: "first" },
    });
    const deviceEarlier = operation({
      operationId: "a-2",
      deviceId: "a",
      sequence: 2,
      logicalTime: 2,
      mutation: { kind: "set", value: "second" },
    });
    const operationEarlier = operation({
      operationId: "a-1",
      deviceId: "a",
      sequence: 1,
      logicalTime: 2,
      mutation: { kind: "set", value: "third" },
    });
    const laterDevice = operation({
      operationId: "b-1",
      deviceId: "b",
      sequence: 1,
      logicalTime: 2,
      mutation: { kind: "set", value: "fourth" },
    });

    expect(compareOperationOrder(logicalEarlier, deviceEarlier)).toBeLessThan(0);
    expect(compareOperationOrder(deviceEarlier, laterDevice)).toBeLessThan(0);
    expect(compareOperationOrder(operationEarlier, deviceEarlier)).toBeLessThan(0);
  });
});
