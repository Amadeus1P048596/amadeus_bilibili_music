import { invoke } from "@tauri-apps/api/core";

export type NativePlaybackOutputPolicy = "continuous" | "bit_perfect";
export type NativePlaybackPhase =
  | "idle"
  | "loaded"
  | "waiting"
  | "playing"
  | "paused"
  | "failed";

export interface NativePlaybackCapabilities {
  readonly backend: string;
  readonly available: boolean;
  readonly defaultOutputPolicy: NativePlaybackOutputPolicy;
  readonly supportedOutputPolicies: readonly NativePlaybackOutputPolicy[];
}

export interface NativePlaybackSnapshot {
  readonly backend: string;
  readonly phase: NativePlaybackPhase;
  readonly currentTrackKey: string | null;
  readonly preparedTrackKey: string | null;
  readonly preparedStreamSessionId: string | null;
  readonly outputPolicy: NativePlaybackOutputPolicy;
  readonly currentSeconds: number;
  readonly durationSeconds: number | null;
  readonly volume: number;
}

export interface NativeCurrentTrackRequest {
  readonly trackKey: string;
  readonly streamUrl: string;
  readonly autoplay?: boolean;
  /** Position used when replacing the current stream at another quality. */
  readonly startSeconds?: number;
}

export type NativePlaybackEventKind =
  | "ready"
  | "waiting"
  | "playing"
  | "paused"
  | "ended"
  | "error"
  | "time"
  | "current_item_change";

export interface NativePlaybackEvent {
  readonly kind: NativePlaybackEventKind;
  readonly slot: "current" | "prepared";
  readonly trackKey: string | null;
  readonly streamSessionId: string | null;
  readonly message: string | null;
  readonly snapshot: NativePlaybackSnapshot;
}

export interface NativePreparedTrackRequest {
  readonly trackKey: string;
  readonly streamUrl: string;
  readonly streamSessionId: string;
  /** Position reserved for same-track quality replacement. */
  readonly startSeconds?: number;
}

const command = {
  capabilities: "native_player_capabilities",
  loadCurrent: "native_player_load_current",
  prepareNext: "native_player_prepare_next",
  advancePrepared: "native_player_advance_prepared",
  clearPrepared: "native_player_clear_prepared",
  play: "native_player_play",
  pause: "native_player_pause",
  seek: "native_player_seek",
  stop: "native_player_stop",
  setVolume: "native_player_set_volume",
  setOutputPolicy: "native_player_set_output_policy",
  snapshot: "native_player_snapshot",
} as const;

export const nativePlaybackBridge = {
  capabilities(): Promise<NativePlaybackCapabilities> {
    return invoke(command.capabilities);
  },
  loadCurrent(request: NativeCurrentTrackRequest): Promise<NativePlaybackSnapshot> {
    return invoke(command.loadCurrent, { request });
  },
  prepareNext(request: NativePreparedTrackRequest): Promise<NativePlaybackSnapshot> {
    return invoke(command.prepareNext, { request });
  },
  advancePrepared(autoplay = true): Promise<NativePlaybackSnapshot> {
    return invoke(command.advancePrepared, { autoplay });
  },
  clearPrepared(): Promise<NativePlaybackSnapshot> {
    return invoke(command.clearPrepared);
  },
  play(): Promise<NativePlaybackSnapshot> {
    return invoke(command.play);
  },
  pause(): Promise<NativePlaybackSnapshot> {
    return invoke(command.pause);
  },
  seek(seconds: number): Promise<NativePlaybackSnapshot> {
    return invoke(command.seek, { seconds });
  },
  stop(): Promise<NativePlaybackSnapshot> {
    return invoke(command.stop);
  },
  setVolume(volume: number): Promise<NativePlaybackSnapshot> {
    return invoke(command.setVolume, { volume });
  },
  setOutputPolicy(policy: NativePlaybackOutputPolicy): Promise<NativePlaybackSnapshot> {
    return invoke(command.setOutputPolicy, { policy });
  },
  snapshot(): Promise<NativePlaybackSnapshot> {
    return invoke(command.snapshot);
  },
};
