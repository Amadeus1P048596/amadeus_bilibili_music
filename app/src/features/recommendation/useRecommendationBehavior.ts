import { useCallback, useEffect, useReducer, useRef } from "react";

import type { TrackId } from "../../domain/track";
import {
  RecommendationBehaviorCommandError,
  RecommendationBehaviorProtocolError,
  type RecommendationBehaviorError,
  type RecommendationBehaviorEvent,
} from "../../infrastructure/recommendation";
import {
  createRecommendationBehaviorService,
  type RecordedRecommendationBehavior,
  type RecommendationBehaviorService,
} from "./recommendationBehaviorService";

export type RecommendationBehaviorFailure =
  | {
      readonly kind: "command";
      readonly error: RecommendationBehaviorError;
    }
  | {
      readonly kind: "protocol";
      readonly command: string;
    }
  | { readonly kind: "unexpected" };

export interface RecommendationBehaviorState {
  readonly events: readonly RecommendationBehaviorEvent[];
  readonly isLoading: boolean;
  readonly pendingWrites: number;
  readonly failure: RecommendationBehaviorFailure | null;
}

export type RecommendationBehaviorAction =
  | { readonly type: "load_started" }
  | {
      readonly type: "load_succeeded";
      readonly events: readonly RecommendationBehaviorEvent[];
    }
  | { readonly type: "load_failed"; readonly failure: RecommendationBehaviorFailure }
  | { readonly type: "write_started" }
  | {
      readonly type: "write_succeeded";
      readonly recorded: RecordedRecommendationBehavior;
    }
  | { readonly type: "write_failed"; readonly failure: RecommendationBehaviorFailure };

export const initialRecommendationBehaviorState: RecommendationBehaviorState = {
  events: [],
  isLoading: true,
  pendingWrites: 0,
  failure: null,
};

export function reduceRecommendationBehaviorState(
  state: RecommendationBehaviorState,
  action: RecommendationBehaviorAction,
): RecommendationBehaviorState {
  switch (action.type) {
    case "load_started":
      return { ...state, isLoading: true, failure: null };
    case "load_succeeded":
      return {
        ...state,
        events: mergeByEventId(action.events, state.events),
        isLoading: false,
        failure: null,
      };
    case "load_failed":
      return { ...state, isLoading: false, failure: action.failure };
    case "write_started":
      return {
        ...state,
        pendingWrites: state.pendingWrites + 1,
        failure: null,
      };
    case "write_succeeded": {
      const pendingWrites = Math.max(0, state.pendingWrites - 1);
      return {
        ...state,
        pendingWrites,
        events: action.recorded.result.appended
          ? mergeByEventId(state.events, [action.recorded.event])
          : state.events,
        failure: null,
      };
    }
    case "write_failed":
      return {
        ...state,
        pendingWrites: Math.max(0, state.pendingWrites - 1),
        failure: action.failure,
      };
  }
}

export function toRecommendationBehaviorFailure(
  error: unknown,
): RecommendationBehaviorFailure {
  if (error instanceof RecommendationBehaviorCommandError) {
    return { kind: "command", error: error.behaviorError };
  }
  if (error instanceof RecommendationBehaviorProtocolError) {
    return { kind: "protocol", command: error.command };
  }
  return { kind: "unexpected" };
}

function mergeByEventId(
  first: readonly RecommendationBehaviorEvent[],
  second: readonly RecommendationBehaviorEvent[],
): readonly RecommendationBehaviorEvent[] {
  const events = [...first];
  const eventIds = new Set(events.map((event) => event.eventId));
  for (const event of second) {
    if (!eventIds.has(event.eventId)) {
      events.push(event);
      eventIds.add(event.eventId);
    }
  }
  return events;
}

const defaultRecommendationBehaviorService = createRecommendationBehaviorService();

export interface UseRecommendationBehaviorOptions {
  readonly service?: RecommendationBehaviorService;
}

export function useRecommendationBehavior(
  options: UseRecommendationBehaviorOptions = {},
) {
  const service = options.service ?? defaultRecommendationBehaviorService;
  const [state, dispatch] = useReducer(
    reduceRecommendationBehaviorState,
    initialRecommendationBehaviorState,
  );
  const mounted = useRef(false);

  const refresh = useCallback(async () => {
    dispatch({ type: "load_started" });
    try {
      const log = await service.readBehaviorEvents();
      if (mounted.current) {
        dispatch({ type: "load_succeeded", events: log.events });
      }
      return log;
    } catch (error) {
      const failure = toRecommendationBehaviorFailure(error);
      if (mounted.current) {
        dispatch({ type: "load_failed", failure });
      }
      throw failure;
    }
  }, [service]);

  const record = useCallback(
    async (
      operation: () => Promise<RecordedRecommendationBehavior>,
    ): Promise<RecordedRecommendationBehavior> => {
      dispatch({ type: "write_started" });
      try {
        const recorded = await operation();
        if (mounted.current) {
          dispatch({ type: "write_succeeded", recorded });
        }
        return recorded;
      } catch (error) {
        const failure = toRecommendationBehaviorFailure(error);
        if (mounted.current) {
          dispatch({ type: "write_failed", failure });
        }
        throw failure;
      }
    },
    [],
  );

  useEffect(() => {
    mounted.current = true;
    void refresh().catch(() => undefined);
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  return {
    events: state.events,
    isLoading: state.isLoading,
    isSaving: state.pendingWrites > 0,
    failure: state.failure,
    refresh,
    recordComplete: (trackId: TrackId) =>
      record(() => service.recordComplete(trackId)),
    recordPlayedDuration: (trackId: TrackId, playedDurationMillis: number) =>
      record(() => service.recordPlayedDuration(trackId, playedDurationMillis)),
    recordSkip: (trackId: TrackId) => record(() => service.recordSkip(trackId)),
    recordReplay: (trackId: TrackId) => record(() => service.recordReplay(trackId)),
    recordPlaylistAdd: (trackId: TrackId) =>
      record(() => service.recordPlaylistAdd(trackId)),
    recordPlaylistRemove: (trackId: TrackId) =>
      record(() => service.recordPlaylistRemove(trackId)),
    recordLike: (trackId: TrackId) => record(() => service.recordLike(trackId)),
    recordBlock: (trackId: TrackId) => record(() => service.recordBlock(trackId)),
    recordSearchClick: (trackId: TrackId) =>
      record(() => service.recordSearchClick(trackId)),
  };
}
