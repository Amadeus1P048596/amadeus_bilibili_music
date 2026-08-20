import { useCallback, useEffect, useReducer, useRef } from "react";

import {
  bilibiliBridge,
  BilibiliBridgeContractError,
  isBilibiliError,
  subscribeToBilibiliAuthStatusChanged,
  type AuthStatus,
  type BilibiliError,
  type SubscribeToBilibiliAuthStatusChanged,
} from "../../infrastructure/bilibili";

const AUTH_STATUS_POLL_DELAY_MILLIS = 2_000;

export interface BilibiliAuthGateway {
  getAuthStatus(): Promise<AuthStatus>;
  logout(): Promise<AuthStatus>;
}

export type BilibiliAuthPendingOperation = "refresh" | "logout" | null;

export type BilibiliAuthFailure =
  | {
      readonly kind: "bilibili_command";
      readonly error: BilibiliError;
    }
  | {
      readonly kind: "bridge_contract";
      readonly command: string;
    }
  | {
      readonly kind: "unexpected";
    };

export interface BilibiliAuthMachineState {
  readonly status: AuthStatus;
  readonly pendingOperation: BilibiliAuthPendingOperation;
  readonly failure: BilibiliAuthFailure | null;
  readonly activeRequestId: number;
}

export type BilibiliAuthMachineAction =
  | {
      readonly type: "request_started";
      readonly requestId: number;
      readonly operation: Exclude<BilibiliAuthPendingOperation, null>;
    }
  | {
      readonly type: "request_succeeded";
      readonly requestId: number;
      readonly status: AuthStatus;
    }
  | {
      readonly type: "request_failed";
      readonly requestId: number;
      readonly failure: BilibiliAuthFailure;
    }
  | {
      readonly type: "event_failed";
      readonly failure: BilibiliAuthFailure;
    };

export const initialBilibiliAuthState: BilibiliAuthMachineState = {
  status: { authenticated: false, state: "restoring" },
  pendingOperation: null,
  failure: null,
  activeRequestId: 0,
};

export function reduceBilibiliAuthState(
  state: BilibiliAuthMachineState,
  action: BilibiliAuthMachineAction,
): BilibiliAuthMachineState {
  if (action.type === "event_failed") {
    return {
      ...state,
      failure: action.failure,
    };
  }
  if (action.type === "request_started") {
    return {
      ...state,
      pendingOperation: action.operation,
      failure: null,
      activeRequestId: action.requestId,
    };
  }
  if (action.requestId !== state.activeRequestId) {
    return state;
  }
  if (action.type === "request_succeeded") {
    return {
      status: action.status,
      pendingOperation: null,
      failure: null,
      activeRequestId: state.activeRequestId,
    };
  }
  return {
    ...state,
    pendingOperation: null,
    failure: action.failure,
  };
}

export type WaitForAuthStatusPoll = () => Promise<void>;

export async function pollBilibiliAuthStatus(
  gateway: Pick<BilibiliAuthGateway, "getAuthStatus">,
  waitForNextPoll: WaitForAuthStatusPoll,
  shouldContinue: () => boolean = () => true,
): Promise<AuthStatus> {
  let status = await gateway.getAuthStatus();
  while (status.state === "restoring" && shouldContinue()) {
    await waitForNextPoll();
    if (!shouldContinue()) {
      return status;
    }
    status = await gateway.getAuthStatus();
  }
  return status;
}

export function toBilibiliAuthFailure(error: unknown): BilibiliAuthFailure {
  if (isBilibiliError(error)) {
    return { kind: "bilibili_command", error };
  }
  if (error instanceof BilibiliBridgeContractError) {
    return { kind: "bridge_contract", command: error.command };
  }
  return { kind: "unexpected" };
}

export interface UseBilibiliAuthOptions {
  readonly gateway?: BilibiliAuthGateway;
  readonly waitForNextPoll?: WaitForAuthStatusPoll;
  readonly subscribeToAuthStatusChanged?: SubscribeToBilibiliAuthStatusChanged;
}

const defaultWaitForNextPoll: WaitForAuthStatusPoll = () =>
  new Promise((resolve) => {
    window.setTimeout(resolve, AUTH_STATUS_POLL_DELAY_MILLIS);
  });

export function useBilibiliAuth(options: UseBilibiliAuthOptions = {}) {
  const gateway = options.gateway ?? bilibiliBridge;
  const waitForNextPoll = options.waitForNextPoll ?? defaultWaitForNextPoll;
  const subscribeToAuthStatusChanged =
    options.subscribeToAuthStatusChanged ?? subscribeToBilibiliAuthStatusChanged;
  const [state, dispatch] = useReducer(
    reduceBilibiliAuthState,
    initialBilibiliAuthState,
  );
  const requestGeneration = useRef(0);
  const mounted = useRef(false);

  const beginRequest = useCallback(
    (operation: Exclude<BilibiliAuthPendingOperation, null>): number => {
      const requestId = requestGeneration.current + 1;
      requestGeneration.current = requestId;
      dispatch({ type: "request_started", requestId, operation });
      return requestId;
    },
    [],
  );

  const refreshAuthStatus = useCallback(async (): Promise<AuthStatus> => {
    const requestId = beginRequest("refresh");
    try {
      const status = await pollBilibiliAuthStatus(
        gateway,
        waitForNextPoll,
        () => mounted.current && requestGeneration.current === requestId,
      );
      if (mounted.current && requestGeneration.current === requestId) {
        dispatch({ type: "request_succeeded", requestId, status });
      }
      return status;
    } catch (error) {
      const failure = toBilibiliAuthFailure(error);
      if (mounted.current && requestGeneration.current === requestId) {
        dispatch({ type: "request_failed", requestId, failure });
      }
      throw failure;
    }
  }, [beginRequest, gateway, waitForNextPoll]);

  const refreshAfterQrLogin = useCallback(
    (): Promise<AuthStatus> => refreshAuthStatus(),
    [refreshAuthStatus],
  );

  const logout = useCallback(async (): Promise<AuthStatus> => {
    const requestId = beginRequest("logout");
    try {
      const status = await gateway.logout();
      if (mounted.current && requestGeneration.current === requestId) {
        dispatch({ type: "request_succeeded", requestId, status });
      }
      return status;
    } catch (error) {
      const failure = toBilibiliAuthFailure(error);
      if (mounted.current && requestGeneration.current === requestId) {
        dispatch({ type: "request_failed", requestId, failure });
      }
      throw failure;
    }
  }, [beginRequest, gateway]);

  useEffect(() => {
    mounted.current = true;
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void subscribeToAuthStatusChanged(
      () => {
        if (!mounted.current) return;
        void refreshAuthStatus().catch(() => undefined);
      },
      (error) => {
        if (!mounted.current) return;
        dispatch({
          type: "event_failed",
          failure: toBilibiliAuthFailure(error),
        });
      },
    )
      .then((unsubscribe) => {
        if (disposed) {
          unsubscribe();
          return;
        }
        unlisten = unsubscribe;
      })
      .catch((error: unknown) => {
        if (!mounted.current) return;
        dispatch({
          type: "event_failed",
          failure: toBilibiliAuthFailure(error),
        });
      });
    void refreshAuthStatus().catch(() => undefined);
    return () => {
      disposed = true;
      mounted.current = false;
      requestGeneration.current += 1;
      unlisten?.();
    };
  }, [refreshAuthStatus, subscribeToAuthStatusChanged]);

  return {
    authStatus: state.status,
    pendingOperation: state.pendingOperation,
    failure: state.failure,
    refreshAuthStatus,
    refreshAfterQrLogin,
    logout,
  };
}
