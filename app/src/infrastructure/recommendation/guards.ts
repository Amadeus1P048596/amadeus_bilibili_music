import type {
  AppendRecommendationBehaviorResult,
  RecommendationBehaviorError,
  RecommendationBehaviorEvent,
  RecommendationBehaviorLog,
} from "./types";

export function guardRecommendationBehaviorEvent(
  value: unknown,
): RecommendationBehaviorEvent {
  const record = exactRecord(value, "RecommendationBehaviorEvent");
  const kind = stringField(record, "kind");
  const expectedKeys = kind === "playDuration"
    ? ["eventId", "occurredAt", "kind", "playedDurationMillis", "trackId"]
    : ["eventId", "occurredAt", "kind", "trackId"];
  assertExactKeys(record, expectedKeys, "RecommendationBehaviorEvent");

  const identity = {
    eventId: nonEmptyStringField(record, "eventId"),
    occurredAt: nonEmptyStringField(record, "occurredAt"),
    trackId: nonEmptyStringField(record, "trackId"),
  };
  switch (kind) {
    case "complete":
    case "skip":
    case "replay":
    case "playlistAdd":
    case "playlistRemove":
    case "like":
    case "block":
    case "searchClick":
      return { ...identity, kind };
    case "playDuration":
      return {
        ...identity,
        kind,
        playedDurationMillis: unsignedIntegerField(
          record,
          "playedDurationMillis",
        ),
      };
    default:
      throw new Error("RecommendationBehaviorEvent kind is unsupported");
  }
}

export function guardAppendRecommendationBehaviorResult(
  value: unknown,
): AppendRecommendationBehaviorResult {
  const record = exactRecord(value, "AppendRecommendationBehaviorResult");
  assertExactKeys(record, ["appended", "eventCount"], "AppendRecommendationBehaviorResult");
  return {
    appended: booleanField(record, "appended"),
    eventCount: unsignedIntegerField(record, "eventCount"),
  };
}

export function guardRecommendationBehaviorLog(
  value: unknown,
): RecommendationBehaviorLog {
  const record = exactRecord(value, "RecommendationBehaviorLog");
  assertExactKeys(record, ["events"], "RecommendationBehaviorLog");
  if (!Array.isArray(record.events)) {
    throw new Error("RecommendationBehaviorLog events must be an array");
  }
  return { events: record.events.map(guardRecommendationBehaviorEvent) };
}

export function parseRecommendationBehaviorError(
  value: unknown,
): RecommendationBehaviorError | undefined {
  if (!isRecord(value) || typeof value.kind !== "string") return undefined;
  switch (value.kind) {
    case "app_local_data_unavailable": {
      if (!hasExactStringFields(value, ["message"])) return undefined;
      return {
        kind: "app_local_data_unavailable",
        message: value.message as string,
      };
    }
    case "internal": {
      if (!hasExactStringFields(value, ["message"])) return undefined;
      return { kind: "internal", message: value.message as string };
    }
    case "permission_denied": {
      if (!hasExactStringFields(value, ["operation"])) return undefined;
      return { kind: "permission_denied", operation: value.operation as string };
    }
    case "io": {
      if (!hasExactStringFields(value, ["operation", "message"])) return undefined;
      return {
        kind: "io",
        operation: value.operation as string,
        message: value.message as string,
      };
    }
    case "corrupt_file": {
      if (
        !hasExactStringFields(value, ["relative_path", "message"], ["line"]) ||
        (value.line !== null && !isUnsignedInteger(value.line))
      ) {
        return undefined;
      }
      return {
        kind: "corrupt_file",
        relative_path: value.relative_path as string,
        line: value.line as number | null,
        message: value.message as string,
      };
    }
    case "invalid_event": {
      if (!hasExactStringFields(value, ["field", "message"])) return undefined;
      return {
        kind: "invalid_event",
        field: value.field as string,
        message: value.message as string,
      };
    }
    case "sensitive_data_rejected": {
      if (!hasExactStringFields(value, ["field", "category"])) return undefined;
      return {
        kind: "sensitive_data_rejected",
        field: value.field as string,
        category: value.category as string,
      };
    }
    case "event_conflict": {
      if (!hasExactStringFields(value, ["event_id", "message"])) return undefined;
      return {
        kind: "event_conflict",
        event_id: value.event_id as string,
        message: value.message as string,
      };
    }
    default:
      return undefined;
  }
}

function exactRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`${label} must be an object`);
  return value;
}

function assertExactKeys(
  record: Record<string, unknown>,
  expected: readonly string[],
  label: string,
): void {
  const actual = Object.keys(record).sort();
  const sortedExpected = [...expected].sort();
  if (
    actual.length !== sortedExpected.length ||
    actual.some((key, index) => key !== sortedExpected[index])
  ) {
    throw new Error(`${label} fields are invalid`);
  }
}

function nonEmptyStringField(
  record: Record<string, unknown>,
  key: string,
): string {
  const value = stringField(record, key);
  if (!value.trim()) throw new Error(`${key} must not be empty`);
  return value;
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string") throw new Error(`${key} must be a string`);
  return value;
}

function unsignedIntegerField(
  record: Record<string, unknown>,
  key: string,
): number {
  const value = record[key];
  if (!isUnsignedInteger(value)) {
    throw new Error(`${key} must be an unsigned safe integer`);
  }
  return value;
}

function booleanField(record: Record<string, unknown>, key: string): boolean {
  const value = record[key];
  if (typeof value !== "boolean") throw new Error(`${key} must be a boolean`);
  return value;
}

function hasExactStringFields(
  value: Record<string, unknown>,
  stringFields: readonly string[],
  otherFields: readonly string[] = [],
): boolean {
  const expected = ["kind", ...stringFields, ...otherFields].sort();
  const actual = Object.keys(value).sort();
  return (
    actual.length === expected.length &&
    actual.every((key, index) => key === expected[index]) &&
    stringFields.every((key) => typeof value[key] === "string")
  );
}

function isUnsignedInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
