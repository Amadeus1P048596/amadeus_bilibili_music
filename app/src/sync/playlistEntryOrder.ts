import type { DeviceId, OperationId } from "./protocol";

export interface LegacyPlaylistEntryPosition {
  readonly logicalTime: number;
  readonly deviceId: DeviceId;
  readonly operationId: OperationId;
}

export interface PlaylistEntryOrderPathComponent {
  /** Canonical signed decimal integer; string avoids JSON precision loss. */
  readonly digit: string;
  /** Operation identity makes concurrent allocation in one gap deterministic. */
  readonly site: string;
}

export interface PathPlaylistEntryPosition {
  readonly kind: "order_path_v1";
  readonly components: readonly PlaylistEntryOrderPathComponent[];
}

export type PlaylistEntryPosition =
  | LegacyPlaylistEntryPosition
  | PathPlaylistEntryPosition;

export interface PlaylistEntryPositionBounds {
  readonly after: PlaylistEntryPosition | null;
  readonly before: PlaylistEntryPosition | null;
}

export interface PlaylistEntryPositionIdentity {
  readonly logicalTime: number;
  readonly deviceId: DeviceId;
  readonly operationId: OperationId;
}

export class PlaylistEntryOrderKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlaylistEntryOrderKeyError";
  }
}

/**
 * Allocates a Logoot-style absolute path inside the visible neighbor interval.
 * The path's site segment prevents concurrent inserts into the same interval
 * from colliding; a later insert between such siblings extends the left path.
 */
export function allocatePlaylistEntryPosition(
  bounds: PlaylistEntryPositionBounds,
  identity: PlaylistEntryPositionIdentity,
): PathPlaylistEntryPosition {
  assertIdentity(identity);
  if (bounds.after === null && bounds.before === null) {
    throw new PlaylistEntryOrderKeyError(
      "A move position requires at least one visible neighbor",
    );
  }
  const after = bounds.after === null ? null : positionAsPath(bounds.after);
  const before = bounds.before === null ? null : positionAsPath(bounds.before);
  if (after && before && comparePaths(after, before) >= 0) {
    throw new PlaylistEntryOrderKeyError(
      "Move position neighbors are not in ascending order",
    );
  }

  const site = encodeSite(identity.deviceId, identity.operationId);
  let components: readonly PlaylistEntryOrderPathComponent[];
  if (after === null) {
    const first = requirePath(before)[0];
    components = [{ digit: (parseDigit(first.digit) - 1n).toString(), site }];
  } else if (before === null) {
    components = [...after, { digit: "0", site }];
  } else {
    components = allocateBetween(after, before, site);
  }
  return { kind: "order_path_v1", components };
}

export function comparePlaylistEntryPositions(
  left: PlaylistEntryPosition,
  right: PlaylistEntryPosition,
): number {
  return comparePaths(positionAsPath(left), positionAsPath(right));
}

export function assertPlaylistEntryPosition(
  value: unknown,
): asserts value is PlaylistEntryPosition {
  if (isRecord(value) && value.kind === "order_path_v1") {
    assertExactKeys(value, ["kind", "components"]);
    if (!Array.isArray(value.components) || value.components.length === 0) {
      throw new PlaylistEntryOrderKeyError(
        "Order path components must be a non-empty array",
      );
    }
    for (const component of value.components) {
      assertPathComponent(component);
    }
    return;
  }
  if (!isRecord(value)) {
    throw new PlaylistEntryOrderKeyError("Position must be an object");
  }
  assertExactKeys(value, ["logicalTime", "deviceId", "operationId"]);
  assertIdentity({
    logicalTime: value.logicalTime,
    deviceId: value.deviceId,
    operationId: value.operationId,
  });
}

function allocateBetween(
  after: readonly PlaylistEntryOrderPathComponent[],
  before: readonly PlaylistEntryOrderPathComponent[],
  site: string,
): readonly PlaylistEntryOrderPathComponent[] {
  const commonLength = commonPrefixLength(after, before);
  const left = after[commonLength];
  const right = before[commonLength];
  if (!left && right) {
    return [
      ...after,
      { digit: (parseDigit(right.digit) - 1n).toString(), site },
    ];
  }
  if (left && right) {
    const leftDigit = parseDigit(left.digit);
    const rightDigit = parseDigit(right.digit);
    if (leftDigit + 1n < rightDigit) {
      return [
        ...after.slice(0, commonLength),
        {
          digit: (leftDigit + (rightDigit - leftDigit) / 2n).toString(),
          site,
        },
      ];
    }
  }
  // Copying the complete left key and extending it is strictly greater than
  // left (prefix rule), while the first existing difference keeps it below
  // right. This also handles siblings allocated concurrently in one gap.
  return [...after, { digit: "0", site }];
}

function positionAsPath(
  position: PlaylistEntryPosition,
): readonly PlaylistEntryOrderPathComponent[] {
  if ("kind" in position) {
    assertPlaylistEntryPosition(position);
    return position.components;
  }
  assertIdentity(position);
  return [{
    digit: position.logicalTime.toString(),
    site: encodeSite(position.deviceId, position.operationId),
  }];
}

function comparePaths(
  left: readonly PlaylistEntryOrderPathComponent[],
  right: readonly PlaylistEntryOrderPathComponent[],
): number {
  const sharedLength = Math.min(left.length, right.length);
  for (let index = 0; index < sharedLength; index += 1) {
    const componentOrder = compareComponents(left[index], right[index]);
    if (componentOrder !== 0) return componentOrder;
  }
  return left.length === right.length ? 0 : left.length < right.length ? -1 : 1;
}

function compareComponents(
  left: PlaylistEntryOrderPathComponent,
  right: PlaylistEntryOrderPathComponent,
): number {
  const leftDigit = parseDigit(left.digit);
  const rightDigit = parseDigit(right.digit);
  if (leftDigit !== rightDigit) return leftDigit < rightDigit ? -1 : 1;
  return compareText(left.site, right.site);
}

function commonPrefixLength(
  left: readonly PlaylistEntryOrderPathComponent[],
  right: readonly PlaylistEntryOrderPathComponent[],
): number {
  const limit = Math.min(left.length, right.length);
  let index = 0;
  while (index < limit && compareComponents(left[index], right[index]) === 0) {
    index += 1;
  }
  return index;
}

function assertPathComponent(
  value: unknown,
): asserts value is PlaylistEntryOrderPathComponent {
  if (!isRecord(value)) {
    throw new PlaylistEntryOrderKeyError("Order path component must be an object");
  }
  assertExactKeys(value, ["digit", "site"]);
  if (typeof value.digit !== "string") {
    throw new PlaylistEntryOrderKeyError("Order path digit must be a string");
  }
  parseDigit(value.digit);
  if (typeof value.site !== "string" || !value.site) {
    throw new PlaylistEntryOrderKeyError("Order path site must be non-empty");
  }
}

function parseDigit(value: string): bigint {
  if (!/^(?:0|-[1-9]\d*|[1-9]\d*)$/.test(value)) {
    throw new PlaylistEntryOrderKeyError("Order path digit is not canonical");
  }
  return BigInt(value);
}

function encodeSite(deviceId: string, operationId: string): string {
  // Device ids cannot contain NUL, so the separator preserves the protocol's
  // deviceId -> operationId tuple order without exposing it to product logic.
  return `${deviceId}\u0000${operationId}`;
}

function requirePath(
  value: readonly PlaylistEntryOrderPathComponent[] | null,
): readonly PlaylistEntryOrderPathComponent[] {
  if (!value?.length) {
    throw new PlaylistEntryOrderKeyError("Position bound is missing");
  }
  return value;
}

function assertIdentity(value: {
  readonly logicalTime: unknown;
  readonly deviceId: unknown;
  readonly operationId: unknown;
}): void {
  if (!Number.isSafeInteger(value.logicalTime) || (value.logicalTime as number) < 0) {
    throw new PlaylistEntryOrderKeyError("Position logicalTime is invalid");
  }
  if (
    typeof value.deviceId !== "string" ||
    !/^[A-Za-z0-9._-]{1,128}$/.test(value.deviceId)
  ) {
    throw new PlaylistEntryOrderKeyError("Position deviceId is invalid");
  }
  if (typeof value.operationId !== "string" || !value.operationId) {
    throw new PlaylistEntryOrderKeyError("Position operationId is invalid");
  }
}

function compareText(left: string, right: string): number {
  return left === right ? 0 : left < right ? -1 : 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
): void {
  const actual = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  if (
    actual.length !== sortedExpected.length ||
    actual.some((key, index) => key !== sortedExpected[index])
  ) {
    throw new PlaylistEntryOrderKeyError("Position contains unsupported fields");
  }
}
