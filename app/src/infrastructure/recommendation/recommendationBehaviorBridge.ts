import { invoke } from "@tauri-apps/api/core";

import {
  RecommendationBehaviorCommandError,
  RecommendationBehaviorProtocolError,
} from "./errors";
import {
  guardAppendRecommendationBehaviorResult,
  guardRecommendationBehaviorLog,
  parseRecommendationBehaviorError,
} from "./guards";
import type {
  AppendRecommendationBehaviorResult,
  RecommendationBehaviorEvent,
  RecommendationBehaviorInvoker,
  RecommendationBehaviorLog,
} from "./types";

export interface RecommendationBehaviorBridge {
  appendBehaviorEvent(
    event: RecommendationBehaviorEvent,
  ): Promise<AppendRecommendationBehaviorResult>;
  readBehaviorEvents(): Promise<RecommendationBehaviorLog>;
}

const tauriInvoker: RecommendationBehaviorInvoker = (command, args) =>
  invoke<unknown>(command, args);

export function createRecommendationBehaviorBridge(
  invokeCommand: RecommendationBehaviorInvoker = tauriInvoker,
): RecommendationBehaviorBridge {
  return {
    appendBehaviorEvent(event) {
      return callRecommendationBehaviorCommand(
        invokeCommand,
        "recommendation_append_behavior_event",
        { event },
        guardAppendRecommendationBehaviorResult,
      );
    },
    readBehaviorEvents() {
      return callRecommendationBehaviorCommand(
        invokeCommand,
        "recommendation_read_behavior_events",
        {},
        guardRecommendationBehaviorLog,
      );
    },
  };
}

async function callRecommendationBehaviorCommand<Result>(
  invokeCommand: RecommendationBehaviorInvoker,
  command: string,
  args: Record<string, unknown>,
  guard: (value: unknown) => Result,
): Promise<Result> {
  let result: unknown;
  try {
    result = await invokeCommand(command, args);
  } catch (error) {
    const behaviorError = parseRecommendationBehaviorError(error);
    if (behaviorError) {
      throw new RecommendationBehaviorCommandError(behaviorError);
    }
    throw new RecommendationBehaviorProtocolError(command);
  }
  try {
    return guard(result);
  } catch {
    throw new RecommendationBehaviorProtocolError(command);
  }
}
