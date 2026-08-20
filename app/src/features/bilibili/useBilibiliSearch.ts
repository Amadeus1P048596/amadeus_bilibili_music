import { useReducer, useRef } from "react";

import {
  bilibiliBridge,
  type SearchPage,
  type UploaderSearchItem,
  type VideoSearchItem,
} from "../../infrastructure/bilibili";
import { type ActionableError, presentBilibiliError } from "./errorPresentation";

export type BilibiliSearchType = "video" | "uploader";

export type SearchState =
  | { readonly phase: "idle" }
  | {
      readonly phase: "loading";
      readonly type: BilibiliSearchType;
      readonly query: string;
      readonly page: number;
    }
  | {
      readonly phase: "success";
      readonly type: "video";
      readonly query: string;
      readonly page: SearchPage<VideoSearchItem>;
    }
  | {
      readonly phase: "success";
      readonly type: "uploader";
      readonly query: string;
      readonly page: SearchPage<UploaderSearchItem>;
    }
  | {
      readonly phase: "error";
      readonly type: BilibiliSearchType;
      readonly query: string;
      readonly page: number;
      readonly error: ActionableError;
    };

export interface BilibiliSearchGateway {
  searchVideos(request: {
    readonly keyword: string;
    readonly page: number;
  }): Promise<SearchPage<VideoSearchItem>>;
  searchUploaders(request: {
    readonly keyword: string;
    readonly page: number;
  }): Promise<SearchPage<UploaderSearchItem>>;
}

export type BilibiliSearchServiceResult =
  | {
      readonly type: "video";
      readonly page: SearchPage<VideoSearchItem>;
    }
  | {
      readonly type: "uploader";
      readonly page: SearchPage<UploaderSearchItem>;
    };

export class InvalidBilibiliSearchPageError extends Error {
  constructor(readonly page: number) {
    super("Bilibili search page must be a positive safe integer");
    this.name = "InvalidBilibiliSearchPageError";
  }
}

export async function requestBilibiliSearchPage(
  gateway: BilibiliSearchGateway,
  input: {
    readonly query: string;
    readonly type: BilibiliSearchType;
    readonly page: number;
  },
): Promise<BilibiliSearchServiceResult> {
  assertSearchPage(input.page);
  if (input.type === "video") {
    return {
      type: input.type,
      page: await gateway.searchVideos({
        keyword: input.query,
        page: input.page,
      }),
    };
  }
  return {
    type: input.type,
    page: await gateway.searchUploaders({
      keyword: input.query,
      page: input.page,
    }),
  };
}

interface SearchMachineState {
  readonly activeRequestId: number;
  readonly view: SearchState;
}

export type SearchMachineAction =
  | {
      readonly kind: "request_started";
      readonly requestId: number;
      readonly type: BilibiliSearchType;
      readonly query: string;
      readonly page: number;
    }
  | {
      readonly kind: "request_succeeded";
      readonly requestId: number;
      readonly query: string;
      readonly result: BilibiliSearchServiceResult;
    }
  | {
      readonly kind: "request_failed";
      readonly requestId: number;
      readonly type: BilibiliSearchType;
      readonly query: string;
      readonly page: number;
      readonly error: ActionableError;
    }
  | { readonly kind: "reset"; readonly requestId: number };

export const initialSearchMachineState: SearchMachineState = {
  activeRequestId: 0,
  view: { phase: "idle" },
};

export function reduceSearchMachineState(
  state: SearchMachineState,
  action: SearchMachineAction,
): SearchMachineState {
  if (action.kind === "reset") {
    return { activeRequestId: action.requestId, view: { phase: "idle" } };
  }
  if (action.kind === "request_started") {
    return {
      activeRequestId: action.requestId,
      view: {
        phase: "loading",
        type: action.type,
        query: action.query,
        page: action.page,
      },
    };
  }
  if (action.requestId !== state.activeRequestId) return state;
  if (action.kind === "request_failed") {
    return {
      activeRequestId: state.activeRequestId,
      view: {
        phase: "error",
        type: action.type,
        query: action.query,
        page: action.page,
        error: action.error,
      },
    };
  }
  if (action.result.type === "video") {
    return {
      activeRequestId: state.activeRequestId,
      view: {
        phase: "success",
        type: action.result.type,
        query: action.query,
        page: action.result.page,
      },
    };
  }
  return {
    activeRequestId: state.activeRequestId,
    view: {
      phase: "success",
      type: action.result.type,
      query: action.query,
      page: action.result.page,
    },
  };
}

export function useBilibiliSearch(
  gateway: BilibiliSearchGateway = bilibiliBridge,
) {
  const [machine, dispatch] = useReducer(
    reduceSearchMachineState,
    initialSearchMachineState,
  );
  const requestGeneration = useRef(0);

  const search = async (
    query: string,
    type: BilibiliSearchType,
    page: number,
  ) => {
    assertSearchPage(page);
    const keyword = query.trim();
    if (!keyword) {
      reset();
      return;
    }

    const requestId = requestGeneration.current + 1;
    requestGeneration.current = requestId;
    dispatch({
      kind: "request_started",
      requestId,
      type,
      query: keyword,
      page,
    });

    try {
      const result = await requestBilibiliSearchPage(gateway, {
        query: keyword,
        type,
        page,
      });
      dispatch({
        kind: "request_succeeded",
        requestId,
        query: keyword,
        result,
      });
    } catch (error) {
      dispatch({
        kind: "request_failed",
        requestId,
        type,
        query: keyword,
        page,
        error: presentBilibiliError(error),
      });
    }
  };

  const reset = () => {
    const requestId = requestGeneration.current + 1;
    requestGeneration.current = requestId;
    dispatch({ kind: "reset", requestId });
  };

  return { state: machine.view, search, reset };
}

function assertSearchPage(page: number): void {
  if (!Number.isSafeInteger(page) || page < 1) {
    throw new InvalidBilibiliSearchPageError(page);
  }
}
