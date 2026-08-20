import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import { BilibiliBridgeContractError, parseAuthStatus } from "./guards";
import type { AuthStatus } from "./types";

export const BILIBILI_AUTH_STATUS_CHANGED_EVENT =
  "amadeus://bilibili/auth-status-changed" as const;

export type ListenForBilibiliAuthStatusChanged = (
  eventName: typeof BILIBILI_AUTH_STATUS_CHANGED_EVENT,
  handler: (payload: unknown) => void,
) => Promise<UnlistenFn>;

export type SubscribeToBilibiliAuthStatusChanged = (
  onStatusChanged: (status: AuthStatus) => void,
  onContractError: (error: BilibiliBridgeContractError) => void,
) => Promise<UnlistenFn>;

const nativeAuthStatusListener: ListenForBilibiliAuthStatusChanged = (
  eventName,
  handler,
) => listen<unknown>(eventName, (event) => handler(event.payload));

export function subscribeToBilibiliAuthStatusChanged(
  onStatusChanged: (status: AuthStatus) => void,
  onContractError: (error: BilibiliBridgeContractError) => void,
  listenForStatusChanged: ListenForBilibiliAuthStatusChanged =
    nativeAuthStatusListener,
): Promise<UnlistenFn> {
  return listenForStatusChanged(BILIBILI_AUTH_STATUS_CHANGED_EVENT, (payload) => {
    try {
      onStatusChanged(
        parseAuthStatus(payload, BILIBILI_AUTH_STATUS_CHANGED_EVENT),
      );
    } catch (error) {
      onContractError(
        error instanceof BilibiliBridgeContractError
          ? error
          : new BilibiliBridgeContractError(
              BILIBILI_AUTH_STATUS_CHANGED_EVENT,
            ),
      );
    }
  });
}
