import type { RecommendationBehaviorError } from "./types";

export class RecommendationBehaviorCommandError extends Error {
  readonly behaviorError: RecommendationBehaviorError;

  constructor(behaviorError: RecommendationBehaviorError) {
    super(`Recommendation behavior command failed: ${behaviorError.kind}`);
    this.name = "RecommendationBehaviorCommandError";
    this.behaviorError = behaviorError;
  }
}

export class RecommendationBehaviorProtocolError extends Error {
  readonly command: string;

  constructor(command: string) {
    super(`Recommendation behavior command ${command} returned an invalid payload`);
    this.name = "RecommendationBehaviorProtocolError";
    this.command = command;
  }
}
