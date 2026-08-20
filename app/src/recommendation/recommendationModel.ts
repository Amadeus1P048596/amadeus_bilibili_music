import type {
  RecommendationBehaviorEvent,
  RecommendationBehaviorLog,
} from "../domain/recommendationBehavior";
import type { Track, TrackId } from "../domain/track";
import type { RecommendationExclusion } from "../domain/recommendationExclusion";
import {
  recommendationFeaturesForExclusion,
  recommendationFeaturesForTrack,
  type RecommendationFeatureVector,
} from "./recommendationFeatures";
import type { RecommendationPolicyV1 } from "./recommendationPolicy";

export const RECOMMENDATION_MODEL_SCHEMA_VERSION = 1 as const;

export interface RecommendationModelV1 {
  readonly schemaVersion: typeof RECOMMENDATION_MODEL_SCHEMA_VERSION;
  readonly algorithm: "online-logistic-v1";
  readonly updateCount: number;
  readonly weights: Readonly<Record<string, number>>;
}

export class InvalidRecommendationModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidRecommendationModelError";
  }
}

export class RecommendationFeedbackTrackNotFoundError extends Error {
  constructor(trackId: TrackId) {
    super(`Recommendation feedback track not found: ${trackId}`);
    this.name = "RecommendationFeedbackTrackNotFoundError";
  }
}

export type InvalidRecommendationTrainingTimeReason =
  | "invalid_observed_at"
  | "invalid_block_occurred_at"
  | "block_occurred_in_future";

export class InvalidRecommendationTrainingTimeError extends Error {
  constructor(
    readonly reason: InvalidRecommendationTrainingTimeReason,
    readonly eventId: string | null,
  ) {
    super(
      eventId === null
        ? `Invalid recommendation training time: ${reason}`
        : `Invalid recommendation training time for ${eventId}: ${reason}`,
    );
    this.name = "InvalidRecommendationTrainingTimeError";
  }
}

export function createRecommendationModelV1(): RecommendationModelV1 {
  return {
    schemaVersion: RECOMMENDATION_MODEL_SCHEMA_VERSION,
    algorithm: "online-logistic-v1",
    updateCount: 0,
    weights: {},
  };
}

/**
 * The behavior log is immutable input and remains the source of raw signals.
 * Only events mapped by policy update the model.
 */
export function trainRecommendationModelV1(
  model: RecommendationModelV1,
  policy: RecommendationPolicyV1,
  behaviorLog: RecommendationBehaviorLog,
  tracks: readonly Track[],
  observedAt: string,
  exclusions: readonly RecommendationExclusion[] = [],
): RecommendationModelV1 {
  const observedAtMillis = canonicalInstantMillis(observedAt);
  if (observedAtMillis === null) {
    throw new InvalidRecommendationTrainingTimeError(
      "invalid_observed_at",
      null,
    );
  }
  const tracksById = new Map(tracks.map((track) => [track.id, track]));
  const exclusionFeaturesById = new Map(
    exclusions.flatMap((exclusion) => {
      const features = recommendationFeaturesForExclusion(exclusion);
      return features ? [[exclusion.id, features] as const] : [];
    }),
  );
  return behaviorLog.events.reduce((trained, event) => {
    const label = trainingLabel(event, policy);
    if (label === null) return trained;
    const multiplier = trainingMultiplier(event, policy, observedAtMillis);

    const track = tracksById.get(event.trackId);
    const features = track
      ? recommendationFeaturesForTrack(track)
      : exclusionFeaturesById.get(event.trackId);
    if (!features) {
      if (event.kind === "block") return trained;
      throw new RecommendationFeedbackTrackNotFoundError(event.trackId);
    }
    return updateOnlineLogisticModel(
      trained,
      features,
      label,
      policy.learningRate,
      multiplier,
    );
  }, model);
}

export function recommendationLogit(
  model: RecommendationModelV1,
  features: RecommendationFeatureVector,
): number {
  return Object.entries(features).reduce(
    (score, [feature, value]) => score + (model.weights[feature] ?? 0) * value,
    0,
  );
}

export function recommendationProbability(
  model: RecommendationModelV1,
  features: RecommendationFeatureVector,
): number {
  const logit = recommendationLogit(model, features);
  if (logit >= 0) return 1 / (1 + Math.exp(-logit));
  const exponent = Math.exp(logit);
  return exponent / (1 + exponent);
}

export function serializeRecommendationModelV1(
  model: RecommendationModelV1,
): string {
  validateRecommendationModelV1(model);
  const weights = Object.fromEntries(
    Object.entries(model.weights).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );
  return JSON.stringify({ ...model, weights });
}

export function deserializeRecommendationModelV1(
  serialized: string,
): RecommendationModelV1 {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    throw new InvalidRecommendationModelError("Model is not valid JSON");
  }
  validateRecommendationModelV1(value);
  return value;
}

export function validateRecommendationModelV1(
  value: unknown,
): asserts value is RecommendationModelV1 {
  const model = requireRecord(value, "Model");
  requireExactKeys(model, ["schemaVersion", "algorithm", "updateCount", "weights"]);
  if (model.schemaVersion !== RECOMMENDATION_MODEL_SCHEMA_VERSION) {
    invalid("Unsupported model schemaVersion");
  }
  if (model.algorithm !== "online-logistic-v1") {
    invalid("Unsupported recommendation algorithm");
  }
  if (
    typeof model.updateCount !== "number" ||
    !Number.isSafeInteger(model.updateCount) ||
    model.updateCount < 0
  ) {
    invalid("updateCount must be a non-negative safe integer");
  }
  const weights = requireRecord(model.weights, "weights");
  for (const [feature, weight] of Object.entries(weights)) {
    if (feature.length === 0) invalid("Feature key must not be empty");
    if (typeof weight !== "number" || !Number.isFinite(weight)) {
      invalid(`Weight must be finite: ${feature}`);
    }
  }
}

function trainingLabel(
  event: RecommendationBehaviorEvent,
  policy: RecommendationPolicyV1,
): 0 | 1 | null {
  if (
    event.kind === "playDuration" &&
    policy.signalThresholds.playedDurationMillis !== null &&
    event.playedDurationMillis < policy.signalThresholds.playedDurationMillis
  ) {
    return null;
  }
  const mapping = policy.signalMappings[event.kind];
  return mapping === "positive" ? 1 : mapping === "negative" ? 0 : null;
}

function updateOnlineLogisticModel(
  model: RecommendationModelV1,
  features: RecommendationFeatureVector,
  label: 0 | 1,
  learningRate: number,
  multiplier: number,
): RecommendationModelV1 {
  const prediction = recommendationProbability(model, features);
  const error = label - prediction;
  const weights: Record<string, number> = { ...model.weights };
  for (const [feature, value] of Object.entries(features)) {
    weights[feature] =
      (weights[feature] ?? 0) + learningRate * multiplier * error * value;
  }
  return { ...model, updateCount: model.updateCount + 1, weights };
}

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1_000;

function trainingMultiplier(
  event: RecommendationBehaviorEvent,
  policy: RecommendationPolicyV1,
  observedAtMillis: number,
): number {
  if (event.kind !== "block") return 1;
  const occurredAtMillis = canonicalInstantMillis(event.occurredAt);
  if (occurredAtMillis === null) {
    throw new InvalidRecommendationTrainingTimeError(
      "invalid_block_occurred_at",
      event.eventId,
    );
  }
  if (occurredAtMillis > observedAtMillis) {
    throw new InvalidRecommendationTrainingTimeError(
      "block_occurred_in_future",
      event.eventId,
    );
  }
  const elapsedDays =
    (observedAtMillis - occurredAtMillis) / MILLISECONDS_PER_DAY;
  return Math.max(0, 1 - elapsedDays / policy.blockFeedbackDecayDays);
}

function canonicalInstantMillis(value: string): number | null {
  const millis = Date.parse(value);
  if (Number.isNaN(millis) || new Date(millis).toISOString() !== value) {
    return null;
  }
  return millis;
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

function invalid(message: string): never {
  throw new InvalidRecommendationModelError(message);
}
