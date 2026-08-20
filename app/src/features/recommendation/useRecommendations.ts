import { useCallback, useEffect, useReducer, useRef } from "react";

import type { MusicLibraryAggregate } from "../../application/musicLibraryAggregate";
import type { RadioRecommendationResult } from "../../application/recommendationController";
import type {
  RecommendationProductLoadResult,
  RecommendationProductService,
} from "./recommendationProductService";

export type RecommendationsState =
  | { readonly phase: "loading" }
  | {
      readonly phase: "success" | "partial";
      readonly result: Extract<
        RecommendationProductLoadResult,
        { readonly kind: "success" | "partial" }
      >;
    }
  | {
      readonly phase: "cold_start";
      readonly result: Extract<
        RecommendationProductLoadResult,
        { readonly kind: "cold_start" }
      >;
    }
  | {
      readonly phase: "error";
      readonly result: Extract<
        RecommendationProductLoadResult,
        { readonly kind: "error" }
      >;
    };

export type RecommendationsAction =
  | { readonly type: "load_started" }
  | { readonly type: "load_finished"; readonly result: RecommendationProductLoadResult };

export const initialRecommendationsState: RecommendationsState = {
  phase: "loading",
};

export function reduceRecommendationsState(
  _state: RecommendationsState,
  action: RecommendationsAction,
): RecommendationsState {
  if (action.type === "load_started") return { phase: "loading" };
  const { result } = action;
  switch (result.kind) {
    case "success":
    case "partial":
      return { phase: result.kind, result };
    case "cold_start":
      return { phase: "cold_start", result };
    case "error":
      return { phase: "error", result };
  }
}

export interface UseRecommendationsInput {
  readonly aggregate: MusicLibraryAggregate;
  readonly localDateKey: string;
  readonly observedAt: string;
  readonly service: RecommendationProductService;
  readonly enabled?: boolean;
}

export function useRecommendations(input: UseRecommendationsInput) {
  const [state, dispatch] = useReducer(
    reduceRecommendationsState,
    initialRecommendationsState,
  );
  const mounted = useRef(false);
  const maintenanceInFlight = useRef<Promise<void> | null>(null);

  const maintainReservoir = useCallback(() => {
    if (maintenanceInFlight.current) return maintenanceInFlight.current;
    const now = new Date();
    const maintenance = input.service.maintainReservoir({
      aggregate: input.aggregate,
      localDateKey: recommendationMaintenanceDateKey(now),
      observedAt: now.toISOString(),
    }).catch(() => undefined).finally(() => { maintenanceInFlight.current = null; });
    maintenanceInFlight.current = maintenance;
    return maintenance;
  }, [input.aggregate, input.service]);

  const refresh = useCallback(async () => {
    dispatch({ type: "load_started" });
    let result: RecommendationProductLoadResult;
    try {
      result = await input.service.loadDaily({
        aggregate: input.aggregate,
        localDateKey: input.localDateKey,
        observedAt: input.observedAt,
      });
    } catch {
      result = {
        kind: "error",
        error: { kind: "unexpected" },
        diagnostics: { seedCount: 0, candidateCount: 0, items: [] },
      };
    }
    if (mounted.current) dispatch({ type: "load_finished", result });
    return result;
  }, [input.aggregate, input.localDateKey, input.observedAt, input.service]);

  useEffect(() => {
    mounted.current = true;
    if (input.enabled !== false) void refresh();
    return () => {
      mounted.current = false;
    };
  }, [input.enabled, refresh]);

  useEffect(() => {
    if (input.enabled === false) return;
    let timer: number | null = null;
    const schedule = () => {
      const now = new Date();
      timer = window.setTimeout(() => {
        void maintainReservoir().finally(schedule);
      }, millisecondsUntilNextLocalHour(now));
    };
    schedule();
    return () => { if (timer !== null) window.clearTimeout(timer); };
  }, [input.enabled, maintainReservoir]);

  return {
    state,
    refresh,
    nextRadio(): RadioRecommendationResult {
      const result = input.service.nextRadio(input.aggregate.recommendationBlocklist);
      if (input.service.radioNeedsRefill()) void maintainReservoir();
      return result;
    },
  };
}

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function recommendationMaintenanceDateKey(now: Date): string {
  const target = new Date(now);
  if (now.getHours() >= 23) target.setDate(target.getDate() + 1);
  return localDateKey(target);
}

export function millisecondsUntilNextLocalHour(now: Date): number {
  const next = new Date(now);
  next.setHours(next.getHours() + 1, 0, 0, 0);
  return Math.max(1, next.getTime() - now.getTime());
}
