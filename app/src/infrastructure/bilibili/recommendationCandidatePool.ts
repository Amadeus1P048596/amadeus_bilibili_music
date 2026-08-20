import { RecommendationCandidatePoolService } from "../../application/recommendationCandidatePool";
import { bilibiliCandidateResolver } from "./candidateResolver";
import { bilibiliRecommendationRetriever } from "./recommendationRetriever";

export const bilibiliRecommendationCandidatePool =
  new RecommendationCandidatePoolService(
    bilibiliRecommendationRetriever,
    bilibiliCandidateResolver,
  );
