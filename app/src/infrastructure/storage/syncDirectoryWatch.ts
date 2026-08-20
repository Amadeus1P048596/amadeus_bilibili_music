import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { SyncProtocolChangedEvent } from "./types";

export const SYNC_PROTOCOL_CHANGED_EVENT =
  "amadeus://storage/sync-protocol-changed" as const;

export type ListenForSyncProtocolChanged = (
  eventName: typeof SYNC_PROTOCOL_CHANGED_EVENT,
  handler: (payload: unknown) => void,
) => Promise<UnlistenFn>;

export type SubscribeToSyncProtocolChanged = (
  onProtocolChanged: (event: SyncProtocolChangedEvent) => void,
  onContractError: (error: SyncProtocolChangedEventContractError) => void,
) => Promise<UnlistenFn>;

export interface SyncProtocolChangeSubscription {
  readonly ready: Promise<void>;
  dispose(): void;
}

const nativeSyncProtocolListener: ListenForSyncProtocolChanged = (
  eventName,
  handler,
) => listen<unknown>(eventName, (event) => handler(event.payload));

export class SyncProtocolChangedEventContractError extends Error {
  readonly kind = "sync_protocol_changed_event_contract";

  constructor() {
    super("The sync protocol changed event payload is invalid");
    this.name = "SyncProtocolChangedEventContractError";
  }
}

export function parseSyncProtocolChangedEvent(
  value: unknown,
): SyncProtocolChangedEvent {
  if (
    !isPlainRecord(value) ||
    !hasExactKeys(value, ["datasetId", "kind", "watchId"])
  ) {
    throw new SyncProtocolChangedEventContractError();
  }
  if (
    value.kind !== "protocol_changed" ||
    !isBoundedNonEmptyString(value.watchId) ||
    !isBoundedNonEmptyString(value.datasetId)
  ) {
    throw new SyncProtocolChangedEventContractError();
  }
  return {
    watchId: value.watchId,
    datasetId: value.datasetId,
    kind: value.kind,
  };
}

export function subscribeToSyncProtocolChanged(
  onProtocolChanged: (event: SyncProtocolChangedEvent) => void,
  onContractError: (error: SyncProtocolChangedEventContractError) => void,
  listenForProtocolChanged: ListenForSyncProtocolChanged =
    nativeSyncProtocolListener,
): Promise<UnlistenFn> {
  return listenForProtocolChanged(SYNC_PROTOCOL_CHANGED_EVENT, (payload) => {
    try {
      onProtocolChanged(parseSyncProtocolChangedEvent(payload));
    } catch {
      onContractError(new SyncProtocolChangedEventContractError());
    }
  });
}

export function createSyncProtocolChangeSubscription(
  onProtocolChanged: (event: SyncProtocolChangedEvent) => void,
  onContractError: (error: SyncProtocolChangedEventContractError) => void,
  subscribe: SubscribeToSyncProtocolChanged = subscribeToSyncProtocolChanged,
): SyncProtocolChangeSubscription {
  let disposed = false;
  let unlisten: UnlistenFn | undefined;
  const ready = subscribe(onProtocolChanged, onContractError).then(
    (registeredUnlisten) => {
      if (disposed) {
        registeredUnlisten();
        return;
      }
      unlisten = registeredUnlisten;
    },
  );
  return {
    ready,
    dispose() {
      if (disposed) return;
      disposed = true;
      unlisten?.();
      unlisten = undefined;
    },
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(
  record: Record<string, unknown>,
  expectedKeys: readonly string[],
): boolean {
  const actual = Object.keys(record).sort();
  const expected = [...expectedKeys].sort();
  return (
    actual.length === expected.length &&
    actual.every((key, index) => key === expected[index])
  );
}

function isBoundedNonEmptyString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 512 &&
    ![...value].some((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || code === 127;
    })
  );
}
