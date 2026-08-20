export interface GlobalSearchShortcutEvent {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
}

export interface ClientPlatformIdentity {
  readonly navigatorPlatform?: string;
  readonly userAgentDataPlatform?: string;
}

export function isGlobalSearchShortcut(
  event: GlobalSearchShortcutEvent,
  platform: ClientPlatformIdentity,
): boolean {
  if (
    event.key.toLowerCase() !== "k" ||
    event.altKey ||
    event.shiftKey
  ) {
    return false;
  }
  const identity = (
    platform.userAgentDataPlatform?.trim() ||
    platform.navigatorPlatform?.trim() ||
    ""
  ).toLowerCase();
  if (identity.includes("mac")) {
    return event.metaKey && !event.ctrlKey;
  }
  if (identity.includes("win") || identity.includes("linux")) {
    return event.ctrlKey && !event.metaKey;
  }
  return false;
}
