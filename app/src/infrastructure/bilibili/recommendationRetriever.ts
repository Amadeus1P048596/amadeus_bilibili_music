import { RecommendationRetrievalService } from "../../application/recommendationRetriever";
import { bilibiliBridge } from "./bridge";

export const bilibiliRecommendationRetriever =
  new RecommendationRetrievalService(bilibiliBridge);
