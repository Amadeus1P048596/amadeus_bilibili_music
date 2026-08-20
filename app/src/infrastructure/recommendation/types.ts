import type { RecommendationBehaviorEvent } from "../../domain/recommendationBehavior";

export type { RecommendationBehaviorEvent } from "../../domain/recommendationBehavior";

export interface AppendRecommendationBehaviorResult {
  readonly appended: boolean;
  readonly eventCount: number;
}

export interface RecommendationBehaviorLog {
  readonly events: readonly RecommendationBehaviorEvent[];
}

export type RecommendationBehaviorError =
  | { readonly kind: "app_local_data_unavailable"; readonly message: string }
  | { readonly kind: "permission_denied"; readonly operation: string }
  | {
      readonly kind: "io";
      readonly operation: string;
      readonly message: string;
    }
  | {
      readonly kind: "corrupt_file";
      readonly relative_path: string;
      readonly line: number | null;
      readonly message: string;
    }
  | {
      readonly kind: "invalid_event";
      readonly field: string;
      readonly message: string;
    }
  | {
      readonly kind: "sensitive_data_rejected";
      readonly field: string;
      readonly category: string;
    }
  | {
      readonly kind: "event_conflict";
      readonly event_id: string;
      readonly message: string;
    }
  | { readonly kind: "internal"; readonly message: string };

export type RecommendationBehaviorInvoker = (
  command: string,
  args?: Record<string, unknown>,
) => Promise<unknown>;
