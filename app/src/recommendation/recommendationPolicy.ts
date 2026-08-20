import type { RecommendationBehaviorEvent } from "../domain/recommendationBehavior";

export const RECOMMENDATION_POLICY_SCHEMA_VERSION = 1 as const;
export const BLOCK_FEEDBACK_DECAY_DAYS = 30 as const;

export type RecommendationSignalKind = RecommendationBehaviorEvent["kind"];
export type RecommendationSignalMapping = "positive" | "negative" | null;

export interface RecommendationPolicyV1 {
  readonly schemaVersion: typeof RECOMMENDATION_POLICY_SCHEMA_VERSION;
  readonly algorithm: "online-logistic-v1";
  readonly learningRate: number;
  readonly blockFeedbackDecayDays: typeof BLOCK_FEEDBACK_DECAY_DAYS;
  readonly signalMappings: Readonly<
    Record<RecommendationSignalKind, RecommendationSignalMapping>
  >;
  readonly signalThresholds: {
    /** Null means that duration feedback remains raw and does not train. */
    readonly playedDurationMillis: number | null;
  };
  readonly diversity: {
    readonly repeatedUploaderPenalty: number;
    readonly repeatedTitleTokenPenalty: number;
  };
}

export interface RecommendationPolicyV1Input {
  readonly learningRate: number;
  readonly blockFeedbackDecayDays: typeof BLOCK_FEEDBACK_DECAY_DAYS;
  readonly diversity: RecommendationPolicyV1["diversity"];
}

const SIGNAL_KINDS: readonly RecommendationSignalKind[] = [
  "complete",
  "playDuration",
  "skip",
  "replay",
  "playlistAdd",
  "playlistRemove",
  "like",
  "block",
  "searchClick",
];

export class InvalidRecommendationPolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidRecommendationPolicyError";
  }
}

/**
 * The initial policy learns only from unambiguous explicit feedback. Other
 * events stay in the raw behavior log until their mappings are confirmed.
 */
export function createRecommendationPolicyV1(
  input: RecommendationPolicyV1Input,
): RecommendationPolicyV1 {
  const policy: RecommendationPolicyV1 = {
    schemaVersion: RECOMMENDATION_POLICY_SCHEMA_VERSION,
    algorithm: "online-logistic-v1",
    learningRate: input.learningRate,
    blockFeedbackDecayDays: input.blockFeedbackDecayDays,
    signalMappings: {
      complete: null,
      playDuration: null,
      skip: null,
      replay: null,
      playlistAdd: "positive",
      playlistRemove: "negative",
      like: "positive",
      block: "negative",
      searchClick: null,
    },
    signalThresholds: { playedDurationMillis: null },
    diversity: { ...input.diversity },
  };
  validateRecommendationPolicyV1(policy);
  return policy;
}

export function serializeRecommendationPolicyV1(
  policy: RecommendationPolicyV1,
): string {
  validateRecommendationPolicyV1(policy);
  return JSON.stringify(policy);
}

export function deserializeRecommendationPolicyV1(
  serialized: string,
): RecommendationPolicyV1 {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    throw new InvalidRecommendationPolicyError("Policy is not valid JSON");
  }
  validateRecommendationPolicyV1(value);
  return value;
}

export function validateRecommendationPolicyV1(
  value: unknown,
): asserts value is RecommendationPolicyV1 {
  const policy = requireRecord(value, "Policy");
  requireExactKeys(policy, [
    "schemaVersion",
    "algorithm",
    "learningRate",
    "blockFeedbackDecayDays",
    "signalMappings",
    "signalThresholds",
    "diversity",
  ]);
  if (policy.schemaVersion !== RECOMMENDATION_POLICY_SCHEMA_VERSION) {
    invalid("Unsupported policy schemaVersion");
  }
  if (policy.algorithm !== "online-logistic-v1") {
    invalid("Unsupported recommendation algorithm");
  }
  requirePositiveFiniteNumber(policy.learningRate, "learningRate");
  if (policy.blockFeedbackDecayDays !== BLOCK_FEEDBACK_DECAY_DAYS) {
    invalid("blockFeedbackDecayDays must be exactly 30");
  }

  const mappings = requireRecord(policy.signalMappings, "signalMappings");
  requireExactKeys(mappings, SIGNAL_KINDS);
  for (const kind of SIGNAL_KINDS) {
    const mapping = mappings[kind];
    if (mapping !== null && mapping !== "positive" && mapping !== "negative") {
      invalid(`Invalid signal mapping: ${kind}`);
    }
  }

  const thresholds = requireRecord(
    policy.signalThresholds,
    "signalThresholds",
  );
  requireExactKeys(thresholds, ["playedDurationMillis"]);
  if (thresholds.playedDurationMillis !== null) {
    requireNonNegativeFiniteNumber(
      thresholds.playedDurationMillis,
      "signalThresholds.playedDurationMillis",
    );
  }

  const diversity = requireRecord(policy.diversity, "diversity");
  requireExactKeys(diversity, [
    "repeatedUploaderPenalty",
    "repeatedTitleTokenPenalty",
  ]);
  requireNonNegativeFiniteNumber(
    diversity.repeatedUploaderPenalty,
    "diversity.repeatedUploaderPenalty",
  );
  requireNonNegativeFiniteNumber(
    diversity.repeatedTitleTokenPenalty,
    "diversity.repeatedTitleTokenPenalty",
  );
}

function requireRecord(
  value: unknown,
  label: string,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalid(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function requireExactKeys(
  value: Readonly<Record<string, unknown>>,
  expected: readonly string[],
): void {
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  if (
    actual.length !== wanted.length ||
    actual.some((key, index) => key !== wanted[index])
  ) {
    invalid(`Unexpected keys: ${actual.join(",")}`);
  }
}

function requirePositiveFiniteNumber(value: unknown, label: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    invalid(`${label} must be a positive finite number`);
  }
}

function requireNonNegativeFiniteNumber(value: unknown, label: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    invalid(`${label} must be a non-negative finite number`);
  }
}

function invalid(message: string): never {
  throw new InvalidRecommendationPolicyError(message);
}
