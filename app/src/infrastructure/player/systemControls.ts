import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const SYSTEM_PLAYER_CONTROL_EVENT =
  "amadeus://player/system-control" as const;
export const SYSTEM_PLAYER_STATE_EVENT =
  "amadeus://player/state-updated" as const;

export type SystemPlayerControl =
  | "previous"
  | "play"
  | "pause"
  | "toggle_playback"
  | "next";

export interface SystemPlayerControlEvent {
  readonly control: SystemPlayerControl;
}

export type SystemPlaybackState = "stopped" | "paused" | "playing";

export interface SystemNowPlayingMetadata {
  readonly title: string;
  readonly artist: string;
  readonly album: string | null;
  readonly durationMillis: number | null;
}

export interface SystemPlayerStateUpdate {
  readonly metadata: SystemNowPlayingMetadata | null;
  readonly playbackState: SystemPlaybackState;
}

export type SystemMenuBarPlayerMode = "popover" | "resident";

export interface SystemMenuBarPlayerConfiguration {
  readonly mode: SystemMenuBarPlayerMode;
  readonly reduceMotion: boolean;
}

export type SystemMediaControlsError =
  | { readonly kind: "capability_unavailable" }
  | {
      readonly kind: "invalid_update";
      readonly field: string;
      readonly message: string;
    }
  | {
      readonly kind: "native_update_failed";
      readonly operation: string;
    }
  | { readonly kind: "internal"; readonly message: string };

export type InvokeSystemMediaCommand = (
  command: string,
  args: Record<string, unknown>,
) => Promise<unknown>;

export interface PlayerControlUpdatePort {
  previousTrack(): void | Promise<void>;
  play(): void | Promise<void>;
  pause(): void | Promise<void>;
  togglePlayback(): void | Promise<void>;
  nextTrack(): void | Promise<void>;
}

export type ListenForSystemPlayerControl = (
  eventName: typeof SYSTEM_PLAYER_CONTROL_EVENT,
  handler: (payload: unknown) => void,
) => Promise<UnlistenFn>;

export type ListenForSystemPlayerState = (
  eventName: typeof SYSTEM_PLAYER_STATE_EVENT,
  handler: (payload: unknown) => void,
) => Promise<UnlistenFn>;

const nativeSystemControlListener: ListenForSystemPlayerControl = (
  eventName,
  handler,
) => listen<unknown>(eventName, (event) => handler(event.payload));

const nativeSystemStateListener: ListenForSystemPlayerState = (
  eventName,
  handler,
) => listen<unknown>(eventName, (event) => handler(event.payload));

export class SystemPlayerControlContractError extends Error {
  readonly kind = "system_player_control_contract";

  constructor() {
    super("The system player control event payload is invalid");
    this.name = "SystemPlayerControlContractError";
  }
}

export class SystemMediaControlsCommandError extends Error {
  readonly systemMediaError: SystemMediaControlsError;

  constructor(systemMediaError: SystemMediaControlsError) {
    super(`System media controls command failed: ${systemMediaError.kind}`);
    this.name = "SystemMediaControlsCommandError";
    this.systemMediaError = systemMediaError;
  }
}

export class SystemMediaControlsContractError extends Error {
  readonly kind = "system_media_controls_contract";

  constructor() {
    super("The system media controls state update is invalid");
    this.name = "SystemMediaControlsContractError";
  }
}

export class SystemMediaControlsProtocolError extends Error {
  readonly command: string;

  constructor(command: string) {
    super(`System media controls command ${command} returned an invalid payload`);
    this.name = "SystemMediaControlsProtocolError";
    this.command = command;
  }
}

export function parseSystemPlayerControlEvent(
  value: unknown,
): SystemPlayerControlEvent {
  if (!isPlainRecord(value) || Object.keys(value).length !== 1) {
    throw new SystemPlayerControlContractError();
  }
  if (!isSystemPlayerControl(value.control)) {
    throw new SystemPlayerControlContractError();
  }
  return { control: value.control };
}

export function subscribeToSystemPlayerControls(
  onControl: (control: SystemPlayerControl) => void,
  onContractError: (error: SystemPlayerControlContractError) => void,
  listenForControl: ListenForSystemPlayerControl = nativeSystemControlListener,
): Promise<UnlistenFn> {
  return listenForControl(SYSTEM_PLAYER_CONTROL_EVENT, (payload) => {
    let event: SystemPlayerControlEvent;
    try {
      event = parseSystemPlayerControlEvent(payload);
    } catch {
      onContractError(new SystemPlayerControlContractError());
      return;
    }
    onControl(event.control);
  });
}

export function applySystemPlayerControl(
  control: SystemPlayerControl,
  player: PlayerControlUpdatePort,
): void | Promise<void> {
  switch (control) {
    case "previous":
      return player.previousTrack();
    case "play":
      return player.play();
    case "pause":
      return player.pause();
    case "toggle_playback":
      return player.togglePlayback();
    case "next":
      return player.nextTrack();
  }
}

const nativeSystemMediaInvoker: InvokeSystemMediaCommand = (command, args) =>
  invoke<unknown>(command, args);

export async function updateSystemPlayerState(
  update: SystemPlayerStateUpdate,
  invokeCommand: InvokeSystemMediaCommand = nativeSystemMediaInvoker,
): Promise<void> {
  const guardedUpdate = parseSystemPlayerStateUpdate(update);
  let result: unknown;
  try {
    result = await invokeCommand("system_player_update_state", {
      update: guardedUpdate,
    });
  } catch (error) {
    const systemMediaError = parseSystemMediaControlsError(error);
    if (systemMediaError) {
      throw new SystemMediaControlsCommandError(systemMediaError);
    }
    throw new SystemMediaControlsProtocolError("system_player_update_state");
  }
  if (
    !isPlainRecord(result) ||
    Object.keys(result).length !== 1 ||
    result.updated !== true
  ) {
    throw new SystemMediaControlsProtocolError("system_player_update_state");
  }
}

export async function getSystemPlayerState(
  invokeCommand: InvokeSystemMediaCommand = nativeSystemMediaInvoker,
): Promise<SystemPlayerStateUpdate> {
  const result = await invokeSystemMediaCommand(
    "system_player_get_state",
    {},
    invokeCommand,
  );
  return parseSystemPlayerStateUpdate(result);
}

export async function configureSystemMenuBarPlayer(
  configuration: SystemMenuBarPlayerConfiguration,
  invokeCommand: InvokeSystemMediaCommand = nativeSystemMediaInvoker,
): Promise<void> {
  const guarded = parseSystemMenuBarPlayerConfiguration(configuration);
  const result = await invokeSystemMediaCommand(
    "system_player_configure_menu_bar",
    { configuration: guarded },
    invokeCommand,
  );
  if (
    !isPlainRecord(result) ||
    !hasExactKeys(result, ["updated"]) ||
    result.updated !== true
  ) {
    throw new SystemMediaControlsProtocolError("system_player_configure_menu_bar");
  }
}

export async function sendSystemPlayerControl(
  control: SystemPlayerControl,
  invokeCommand: InvokeSystemMediaCommand = nativeSystemMediaInvoker,
): Promise<void> {
  if (!isSystemPlayerControl(control)) {
    throw new SystemPlayerControlContractError();
  }
  const result = await invokeSystemMediaCommand(
    "system_player_control",
    { control },
    invokeCommand,
  );
  if (
    !isPlainRecord(result) ||
    !hasExactKeys(result, ["emitted"]) ||
    result.emitted !== true
  ) {
    throw new SystemMediaControlsProtocolError("system_player_control");
  }
}

export function subscribeToSystemPlayerState(
  onState: (state: SystemPlayerStateUpdate) => void,
  onContractError: (error: SystemMediaControlsContractError) => void,
  listenForState: ListenForSystemPlayerState = nativeSystemStateListener,
): Promise<UnlistenFn> {
  return listenForState(SYSTEM_PLAYER_STATE_EVENT, (payload) => {
    try {
      onState(parseSystemPlayerStateUpdate(payload));
    } catch {
      onContractError(new SystemMediaControlsContractError());
    }
  });
}

function parseSystemMenuBarPlayerConfiguration(
  value: unknown,
): SystemMenuBarPlayerConfiguration {
  if (
    !isPlainRecord(value) ||
    !hasExactKeys(value, ["mode", "reduceMotion"]) ||
    (value.mode !== "popover" && value.mode !== "resident") ||
    typeof value.reduceMotion !== "boolean"
  ) {
    throw new SystemMediaControlsContractError();
  }
  return { mode: value.mode, reduceMotion: value.reduceMotion };
}

async function invokeSystemMediaCommand(
  command: string,
  args: Record<string, unknown>,
  invokeCommand: InvokeSystemMediaCommand,
): Promise<unknown> {
  try {
    return await invokeCommand(command, args);
  } catch (error) {
    const systemMediaError = parseSystemMediaControlsError(error);
    if (systemMediaError) {
      throw new SystemMediaControlsCommandError(systemMediaError);
    }
    throw new SystemMediaControlsProtocolError(command);
  }
}

export function parseSystemPlayerStateUpdate(
  value: unknown,
): SystemPlayerStateUpdate {
  if (
    !isPlainRecord(value) ||
    !hasExactKeys(value, ["metadata", "playbackState"]) ||
    !isSystemPlaybackState(value.playbackState)
  ) {
    throw new SystemMediaControlsContractError();
  }
  return {
    metadata: parseSystemNowPlayingMetadata(value.metadata),
    playbackState: value.playbackState,
  };
}

function parseSystemNowPlayingMetadata(
  value: unknown,
): SystemNowPlayingMetadata | null {
  if (value === null) return null;
  if (
    !isPlainRecord(value) ||
    !hasExactKeys(value, ["album", "artist", "durationMillis", "title"]) ||
    !isNonEmptyBoundedString(value.title) ||
    !isNonEmptyBoundedString(value.artist) ||
    (value.album !== null && !isNonEmptyBoundedString(value.album)) ||
    (value.durationMillis !== null && !isUnsignedSafeInteger(value.durationMillis))
  ) {
    throw new SystemMediaControlsContractError();
  }
  return {
    title: value.title,
    artist: value.artist,
    album: value.album,
    durationMillis: value.durationMillis,
  };
}

function parseSystemMediaControlsError(
  value: unknown,
): SystemMediaControlsError | undefined {
  if (!isPlainRecord(value) || typeof value.kind !== "string") return undefined;
  switch (value.kind) {
    case "capability_unavailable":
      return hasExactKeys(value, ["kind"])
        ? { kind: "capability_unavailable" }
        : undefined;
    case "invalid_update":
      return hasExactKeys(value, ["field", "kind", "message"]) &&
        typeof value.field === "string" &&
        typeof value.message === "string"
        ? {
            kind: "invalid_update",
            field: value.field,
            message: value.message,
          }
        : undefined;
    case "native_update_failed":
      return hasExactKeys(value, ["kind", "operation"]) &&
        typeof value.operation === "string"
        ? { kind: "native_update_failed", operation: value.operation }
        : undefined;
    case "internal":
      return hasExactKeys(value, ["kind", "message"]) &&
        typeof value.message === "string"
        ? { kind: "internal", message: value.message }
        : undefined;
    default:
      return undefined;
  }
}

function isSystemPlayerControl(value: unknown): value is SystemPlayerControl {
  return (
    value === "previous" ||
    value === "play" ||
    value === "pause" ||
    value === "toggle_playback" ||
    value === "next"
  );
}

function isSystemPlaybackState(value: unknown): value is SystemPlaybackState {
  return value === "stopped" || value === "paused" || value === "playing";
}

function isNonEmptyBoundedString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    new TextEncoder().encode(value).length <= 512
  );
}

function isUnsignedSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function hasExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
): boolean {
  const actual = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  return (
    actual.length === sortedExpected.length &&
    actual.every((key, index) => key === sortedExpected[index])
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
