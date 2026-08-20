import type { SeedSelectionPolicy } from "../../application/recommendationSeedSelector";
import {
  BLOCK_FEEDBACK_DECAY_DAYS,
  createRecommendationPolicyV1,
  type RecommendationPolicyV1,
} from "../../recommendation/recommendationPolicy";

export const AMADEUS_RECOMMENDATION_BASELINE_SCHEMA_VERSION = 1 as const;

export interface AmadeusRecommendationBaselineV1 {
  readonly schemaVersion: typeof AMADEUS_RECOMMENDATION_BASELINE_SCHEMA_VERSION;
  readonly status: "experimental";
  readonly seedSelection: SeedSelectionPolicy;
  readonly candidatePool: {
    readonly seedBatchSize: number;
    readonly maxVideos: number;
    readonly retrievalConcurrency: number;
    readonly resolveConcurrency: number;
  };
  readonly model: {
    readonly learningRate: number;
    readonly blockFeedbackDecayDays: typeof BLOCK_FEEDBACK_DECAY_DAYS;
    readonly diversity: RecommendationPolicyV1["diversity"];
  };
  readonly radioTemperature: number;
  readonly dailyExactExclusionDays: 7;
  readonly radioRecentTrackWindow: 50;
}

export class InvalidAmadeusRecommendationBaselineError extends Error {
  constructor(readonly field: string) {
    super(`Invalid experimental recommendation baseline: ${field}`);
    this.name = "InvalidAmadeusRecommendationBaselineError";
  }
}

/**
 * Experimental local-only baseline, not a recommendation-quality claim.
 *
 * Request budget rationale: at most four related-video requests plus two
 * search requests per seed (12 metadata requests total), followed by at most
 * 90 video-page resolutions. This fills the persistent Radio reservoir while
 * preserving room for a 30-track daily selection. Concurrency 2/3
 * avoids a burst of requests. Learning/diversity/temperature values are
 * conservative first-run calibration values and require local evaluation
 * before any quality claim.
 */
export const amadeusRecommendationBaselineV1: AmadeusRecommendationBaselineV1 =
  Object.freeze({
    schemaVersion: AMADEUS_RECOMMENDATION_BASELINE_SCHEMA_VERSION,
    status: "experimental",
    seedSelection: Object.freeze({
      maxSeeds: 8,
      sourcePriority: Object.freeze(["liked", "playlist", "behavior"] as const),
      allowedBehaviorKinds: Object.freeze([
        "like",
        "playlistAdd",
        "complete",
        "replay",
      ] as const),
    }),
    candidatePool: Object.freeze({
      seedBatchSize: 4,
      maxVideos: 90,
      retrievalConcurrency: 2,
      resolveConcurrency: 3,
    }),
    model: Object.freeze({
      learningRate: 0.1,
      blockFeedbackDecayDays: BLOCK_FEEDBACK_DECAY_DAYS,
      diversity: Object.freeze({
        repeatedUploaderPenalty: 0.04,
        repeatedTitleTokenPenalty: 0.01,
      }),
    }),
    radioTemperature: 0.9,
    dailyExactExclusionDays: 7,
    radioRecentTrackWindow: 50,
  });

validateAmadeusRecommendationBaselineV1(amadeusRecommendationBaselineV1);

export function createRecommendationPolicyFromBaselineV1(
  baseline: AmadeusRecommendationBaselineV1,
): RecommendationPolicyV1 {
  validateAmadeusRecommendationBaselineV1(baseline);
  return createRecommendationPolicyV1({
    learningRate: baseline.model.learningRate,
    blockFeedbackDecayDays: baseline.model.blockFeedbackDecayDays,
    diversity: baseline.model.diversity,
  });
}

export function validateAmadeusRecommendationBaselineV1(
  value: unknown,
): asserts value is AmadeusRecommendationBaselineV1 {
  const baseline = exactRecord(value, [
    "schemaVersion",
    "status",
    "seedSelection",
    "candidatePool",
    "model",
    "radioTemperature",
    "dailyExactExclusionDays",
    "radioRecentTrackWindow",
  ], "root");
  if (baseline.schemaVersion !== AMADEUS_RECOMMENDATION_BASELINE_SCHEMA_VERSION) {
    invalid("schemaVersion");
  }
  if (baseline.status !== "experimental") invalid("status");
  const seedSelection = exactRecord(
    baseline.seedSelection,
    ["maxSeeds", "sourcePriority", "allowedBehaviorKinds"],
    "seedSelection",
  );
  positiveSafeInteger(seedSelection.maxSeeds, "seedSelection.maxSeeds");
  if (
    !Array.isArray(seedSelection.sourcePriority) ||
    seedSelection.sourcePriority.join("\0") !==
    ["liked", "playlist", "behavior"].join("\0")
  ) {
    invalid("seedSelection.sourcePriority");
  }
  if (
    !Array.isArray(seedSelection.allowedBehaviorKinds) ||
    seedSelection.allowedBehaviorKinds.join("\0") !==
    ["like", "playlistAdd", "complete", "replay"].join("\0")
  ) {
    invalid("seedSelection.allowedBehaviorKinds");
  }
  const candidatePool = exactRecord(
    baseline.candidatePool,
    ["seedBatchSize", "maxVideos", "retrievalConcurrency", "resolveConcurrency"],
    "candidatePool",
  );
  positiveSafeInteger(candidatePool.maxVideos, "candidatePool.maxVideos");
  positiveSafeInteger(candidatePool.seedBatchSize, "candidatePool.seedBatchSize");
  if ((candidatePool.seedBatchSize as number) > (seedSelection.maxSeeds as number)) {
    invalid("candidatePool.seedBatchSize");
  }
  positiveSafeInteger(
    candidatePool.retrievalConcurrency,
    "candidatePool.retrievalConcurrency",
  );
  positiveSafeInteger(
    candidatePool.resolveConcurrency,
    "candidatePool.resolveConcurrency",
  );
  const model = exactRecord(
    baseline.model,
    ["learningRate", "blockFeedbackDecayDays", "diversity"],
    "model",
  );
  positiveFinite(model.learningRate, "model.learningRate");
  if (model.blockFeedbackDecayDays !== BLOCK_FEEDBACK_DECAY_DAYS) {
    invalid("model.blockFeedbackDecayDays");
  }
  const diversity = exactRecord(
    model.diversity,
    ["repeatedUploaderPenalty", "repeatedTitleTokenPenalty"],
    "model.diversity",
  );
  nonNegativeFinite(
    diversity.repeatedUploaderPenalty,
    "model.diversity.repeatedUploaderPenalty",
  );
  nonNegativeFinite(
    diversity.repeatedTitleTokenPenalty,
    "model.diversity.repeatedTitleTokenPenalty",
  );
  positiveFinite(baseline.radioTemperature, "radioTemperature");
  if (baseline.dailyExactExclusionDays !== 7) invalid("dailyExactExclusionDays");
  if (baseline.radioRecentTrackWindow !== 50) invalid("radioRecentTrackWindow");
}

function exactRecord(
  value: unknown,
  expectedKeys: readonly string[],
  field: string,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalid(field);
  }
  const record = value as Record<string, unknown>;
  const actual = Object.keys(record).sort();
  const expected = [...expectedKeys].sort();
  if (
    actual.length !== expected.length ||
    actual.some((key, index) => key !== expected[index])
  ) {
    invalid(field);
  }
  return record;
}

function positiveSafeInteger(value: unknown, field: string): void {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) invalid(field);
}

function positiveFinite(value: unknown, field: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    invalid(field);
  }
}

function nonNegativeFinite(value: unknown, field: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    invalid(field);
  }
}

function invalid(field: string): never {
  throw new InvalidAmadeusRecommendationBaselineError(field);
}
