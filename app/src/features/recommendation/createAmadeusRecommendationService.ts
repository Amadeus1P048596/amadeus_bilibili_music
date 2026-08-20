import { CandidateResolver } from "../../application/candidateResolver";
import { RecommendationCandidatePoolService } from "../../application/recommendationCandidatePool";
import { RecommendationController } from "../../application/recommendationController";
import { RecommendationRetrievalService } from "../../application/recommendationRetriever";
import { RecommendationSeedSelector } from "../../application/recommendationSeedSelector";
import {
  RECOMMENDATION_RETRIEVAL_STRATEGY_VERSION,
  type DailyRecommendationCacheStore,
} from "../../application/ports/dailyRecommendationCache";
import type { DailyRecommendationHistoryStore } from "../../application/ports/dailyRecommendationHistory";
import type { RadioCandidateReservoirStore } from "../../application/ports/radioCandidateReservoir";
import type { RandomSource } from "../../recommendation/recommendationEngine";
import { bilibiliBridge } from "../../infrastructure/bilibili/bridge";
import {
  createLocalDailyRecommendationCacheStore,
  createLocalDailyRecommendationHistoryStore,
  createLocalRadioCandidateReservoirStore,
  createRecommendationBehaviorBridge,
  type RecommendationBehaviorBridge,
} from "../../infrastructure/recommendation";
import {
  amadeusRecommendationBaselineV1,
  createRecommendationPolicyFromBaselineV1,
  type AmadeusRecommendationBaselineV1,
} from "./amadeusRecommendationBaselineV1";
import { RecommendationProductService } from "./recommendationProductService";

export function createAmadeusRecommendationService(input: {
  readonly randomSource: RandomSource;
  readonly baseline?: AmadeusRecommendationBaselineV1;
  readonly behaviorReader?: RecommendationBehaviorBridge;
  readonly dailyCacheStore?: DailyRecommendationCacheStore;
  readonly dailyHistoryStore?: DailyRecommendationHistoryStore;
  readonly radioReservoirStore?: RadioCandidateReservoirStore;
}): RecommendationProductService {
  const baseline = input.baseline ?? amadeusRecommendationBaselineV1;
  const controller = new RecommendationController({
    policy: createRecommendationPolicyFromBaselineV1(baseline),
    radioTemperature: baseline.radioTemperature,
    randomSource: input.randomSource,
    dailyCacheStore:
      input.dailyCacheStore ?? createLocalDailyRecommendationCacheStore(),
    retrievalStrategyVersion: RECOMMENDATION_RETRIEVAL_STRATEGY_VERSION,
  });
  return new RecommendationProductService({
    baseline,
    behaviorReader:
      input.behaviorReader ?? createRecommendationBehaviorBridge(),
    seedSelector: new RecommendationSeedSelector(),
    candidatePool: new RecommendationCandidatePoolService(
      new RecommendationRetrievalService(bilibiliBridge),
      new CandidateResolver(bilibiliBridge),
    ),
    controller,
    historyStore:
      input.dailyHistoryStore ?? createLocalDailyRecommendationHistoryStore(),
    reservoirStore:
      input.radioReservoirStore ?? createLocalRadioCandidateReservoirStore(),
  });
}
