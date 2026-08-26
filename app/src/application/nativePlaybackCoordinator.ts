import type {
  AudioPlaybackInfo,
  PreparedAudioPlayback,
  ResolveAudioRequest,
} from "../infrastructure/bilibili";
import type {
  AudioQualityKind,
  AudioQualityPreference,
  SelectedAudioStream,
} from "../infrastructure/player/audioQualityPreference";
import type {
  NativeCurrentTrackRequest,
  NativePlaybackSnapshot,
  NativePreparedTrackRequest,
} from "../infrastructure/player/nativePlayback";

export interface NativePlaybackTrackSource extends ResolveAudioRequest {
  readonly trackKey: string;
}

export interface LoadNativeCurrentTrackRequest extends NativePlaybackTrackSource {
  readonly qualityPreference: AudioQualityPreference;
  readonly autoplay?: boolean;
  readonly startSeconds?: number;
}

export interface PrepareNativeTrackRequest extends NativePlaybackTrackSource {
  readonly qualityPreference: AudioQualityPreference;
  /** Used when the prepared stream replaces the current song at another quality. */
  readonly startSeconds?: number;
}

export interface NativePlaybackAudioGateway {
  resolveAudio(request: ResolveAudioRequest): Promise<AudioPlaybackInfo>;
  prepareAudio(request: ResolveAudioRequest): Promise<PreparedAudioPlayback>;
}

export interface NativePlaybackPlayerGateway {
  loadCurrent(request: NativeCurrentTrackRequest): Promise<NativePlaybackSnapshot>;
  prepareNext(request: NativePreparedTrackRequest): Promise<NativePlaybackSnapshot>;
  advancePrepared(autoplay?: boolean): Promise<NativePlaybackSnapshot>;
  clearPrepared(): Promise<NativePlaybackSnapshot>;
  stop(): Promise<NativePlaybackSnapshot>;
}

export type NativePlaybackStreamSelector = (
  playback: AudioPlaybackInfo,
  preference: AudioQualityPreference,
) => SelectedAudioStream;

export interface NativePlaybackTrackSlot extends NativePlaybackTrackSource {
  readonly requestedQuality: AudioQualityPreference;
  readonly actualQuality: AudioQualityKind;
  readonly fellBack: boolean;
  readonly streamUrl: string;
}

export interface NativePreparedPlaybackSlot extends NativePlaybackTrackSlot {
  readonly streamSessionId: string;
  readonly startSeconds?: number;
  readonly readiness: "loading" | "ready";
}

export type NativePlaybackCoordinatorPhase =
  | "idle"
  | "loading_current"
  | "current"
  | "preparing"
  | "prepared"
  | "advancing";

export type NativePlaybackCoordinatorFailureStage =
  | "resolve_current"
  | "load_current"
  | "prepare_audio"
  | "prepare_player"
  | "advance"
  | "cancel_prepared";

export interface NativePlaybackCoordinatorSnapshot {
  readonly phase: NativePlaybackCoordinatorPhase;
  readonly current: NativePlaybackTrackSlot | null;
  readonly prepared: NativePreparedPlaybackSlot | null;
  readonly pendingTrackKey: string | null;
  readonly lastFailure: {
    readonly stage: NativePlaybackCoordinatorFailureStage;
    readonly error: unknown;
  } | null;
}

export type LoadNativeCurrentTrackResult =
  | { readonly kind: "loaded"; readonly current: NativePlaybackTrackSlot }
  | { readonly kind: "stale" }
  | {
      readonly kind: "failed";
      readonly stage: "resolve_current" | "load_current";
      readonly error: unknown;
    };

export type PrepareNativeTrackResult =
  | { readonly kind: "prepared"; readonly prepared: NativePreparedPlaybackSlot }
  | { readonly kind: "stale" }
  | { readonly kind: "unavailable"; readonly reason: "no_current_track" | "advance_in_progress" }
  | {
      readonly kind: "failed";
      readonly stage: "prepare_audio" | "prepare_player";
      readonly error: unknown;
    };

export type AdvanceNativePreparedTrackResult =
  | { readonly kind: "advanced"; readonly current: NativePlaybackTrackSlot }
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed"; readonly error: unknown };

export type CancelNativePreparedTrackResult =
  | { readonly kind: "cancelled" }
  | { readonly kind: "failed"; readonly error: unknown };

/**
 * Owns the current and one look-ahead native playback slot. Stream-registry
 * mutations are serialized because the Tauri bridge exposes one current and one
 * prepared session; overlapping publications would otherwise make a valid URL
 * stale behind the coordinator's back.
 */
export class NativePlaybackCoordinator {
  private currentGeneration = 0;
  private publishedCurrentGeneration = 0;
  private loadedCurrentGeneration = 0;
  private preparationGeneration = 0;
  private operationTail: Promise<void> = Promise.resolve();
  private state: NativePlaybackCoordinatorSnapshot = emptySnapshot();

  constructor(
    private readonly audio: NativePlaybackAudioGateway,
    private readonly player: NativePlaybackPlayerGateway,
    private readonly selectStream: NativePlaybackStreamSelector,
  ) {}

  snapshot(): NativePlaybackCoordinatorSnapshot {
    return this.state;
  }

  loadCurrent(request: LoadNativeCurrentTrackRequest): Promise<LoadNativeCurrentTrackResult> {
    const generation = ++this.currentGeneration;
    ++this.preparationGeneration;
    const previousCurrent = this.state.current;
    this.state = {
      phase: "loading_current",
      current: previousCurrent,
      prepared: null,
      pendingTrackKey: request.trackKey,
      lastFailure: null,
    };

    return this.enqueue(async () => {
      if (generation !== this.currentGeneration) return { kind: "stale" };
      await this.clearPreparedBestEffort();

      let playback: AudioPlaybackInfo;
      try {
        playback = await this.audio.resolveAudio(sourceRequest(request));
      } catch (error) {
        if (generation !== this.currentGeneration) return { kind: "stale" };
        if (this.publishedCurrentGeneration !== this.loadedCurrentGeneration) {
          await this.stopBestEffort();
          this.loadedCurrentGeneration = 0;
          return this.failCurrentLoad(null, "resolve_current", error);
        }
        return this.failCurrentLoad(previousCurrent, "resolve_current", error);
      }
      // resolveAudio publishes the single current loopback session before its
      // promise resolves. Record that side effect even when this request became
      // stale while awaiting the response.
      this.publishedCurrentGeneration = generation;
      if (generation !== this.currentGeneration) return { kind: "stale" };

      let current: NativePlaybackTrackSlot;
      try {
        current = this.selectTrackSlot(request, playback);
        await this.player.loadCurrent({
          trackKey: current.trackKey,
          streamUrl: current.streamUrl,
          autoplay: request.autoplay,
          startSeconds: request.startSeconds,
        });
      } catch (error) {
        if (generation !== this.currentGeneration) return { kind: "stale" };
        await this.stopBestEffort();
        this.loadedCurrentGeneration = 0;
        return this.failCurrentLoad(null, "load_current", error);
      }
      if (generation !== this.currentGeneration) return { kind: "stale" };
      this.loadedCurrentGeneration = generation;

      this.state = {
        phase: "current",
        current,
        prepared: null,
        pendingTrackKey: null,
        lastFailure: null,
      };
      return { kind: "loaded", current };
    });
  }

  prepareNext(request: PrepareNativeTrackRequest): Promise<PrepareNativeTrackResult> {
    if (!this.state.current) {
      return Promise.resolve({ kind: "unavailable", reason: "no_current_track" });
    }
    if (this.state.phase === "advancing") {
      return Promise.resolve({ kind: "unavailable", reason: "advance_in_progress" });
    }

    const generation = ++this.preparationGeneration;
    this.state = {
      ...this.state,
      phase: "preparing",
      prepared: null,
      pendingTrackKey: request.trackKey,
      lastFailure: null,
    };

    return this.enqueue(async () => {
      if (generation !== this.preparationGeneration) return { kind: "stale" };

      let preparedPlayback: PreparedAudioPlayback;
      try {
        preparedPlayback = await this.audio.prepareAudio(sourceRequest(request));
      } catch (error) {
        if (generation !== this.preparationGeneration) return { kind: "stale" };
        await this.clearPreparedBestEffort();
        return this.failPreparation("prepare_audio", error);
      }
      if (generation !== this.preparationGeneration) return { kind: "stale" };

      let prepared: NativePreparedPlaybackSlot;
      try {
        const selected = this.selectTrackSlot(request, preparedPlayback.playback);
        prepared = {
          ...selected,
          streamSessionId: preparedPlayback.sessionId,
          startSeconds: request.startSeconds,
          readiness: "loading",
        };
        this.state = {
          ...this.state,
          phase: "prepared",
          prepared,
          pendingTrackKey: null,
          lastFailure: null,
        };
        await this.player.prepareNext({
          trackKey: prepared.trackKey,
          streamUrl: prepared.streamUrl,
          streamSessionId: prepared.streamSessionId,
          startSeconds: prepared.startSeconds,
        });
      } catch (error) {
        if (generation !== this.preparationGeneration) return { kind: "stale" };
        await this.clearPreparedBestEffort();
        return this.failPreparation("prepare_player", error);
      }
      if (generation !== this.preparationGeneration) return { kind: "stale" };

      return { kind: "prepared", prepared };
    });
  }

  markPreparedReady(identity: {
    readonly trackKey: string;
    readonly streamSessionId?: string;
  }): boolean {
    const prepared = this.state.prepared;
    if (
      !prepared ||
      prepared.trackKey !== identity.trackKey ||
      (identity.streamSessionId !== undefined &&
        prepared.streamSessionId !== identity.streamSessionId)
    ) {
      return false;
    }
    this.state = {
      ...this.state,
      prepared: { ...prepared, readiness: "ready" },
    };
    return true;
  }

  /**
   * Commits a natural AVQueuePlayer item transition that the native layer has
   * already paired with prepared-session promotion. It deliberately does not
   * invoke advancePrepared again.
   */
  commitNaturallyAdvancedPrepared(identity: {
    readonly trackKey: string;
    readonly streamSessionId: string;
  }): boolean {
    const prepared = this.state.prepared;
    if (
      !prepared ||
      prepared.trackKey !== identity.trackKey ||
      prepared.streamSessionId !== identity.streamSessionId
    ) {
      return false;
    }
    ++this.preparationGeneration;
    this.state = {
      phase: "current",
      current: withoutPreparedFields(prepared),
      prepared: null,
      pendingTrackKey: null,
      lastFailure: null,
    };
    return true;
  }

  advancePrepared(options: { readonly autoplay?: boolean } = {}): Promise<AdvanceNativePreparedTrackResult> {
    const prepared = this.state.prepared;
    if (!prepared || this.state.phase === "advancing") {
      return Promise.resolve({ kind: "unavailable" });
    }
    const generation = ++this.preparationGeneration;
    this.state = {
      ...this.state,
      phase: "advancing",
      pendingTrackKey: prepared.trackKey,
      lastFailure: null,
    };

    return this.enqueue(async () => {
      if (
        generation !== this.preparationGeneration ||
        this.state.prepared?.streamSessionId !== prepared.streamSessionId
      ) {
        return { kind: "unavailable" };
      }
      try {
        // The native command promotes the prepared stream session before it
        // resolves. A following prepare therefore cannot invalidate the new
        // current stream when callers await this result.
        await this.player.advancePrepared(options.autoplay);
      } catch (error) {
        await this.stopBestEffort();
        await this.clearPreparedBestEffort();
        this.loadedCurrentGeneration = 0;
        this.state = {
          phase: "idle",
          current: null,
          prepared: null,
          pendingTrackKey: null,
          lastFailure: { stage: "advance", error },
        };
        return { kind: "failed", error };
      }
      const current = withoutPreparedFields(prepared);
      this.state = {
        phase: "current",
        current,
        prepared: null,
        pendingTrackKey: null,
        lastFailure: null,
      };
      return { kind: "advanced", current };
    });
  }

  cancelPrepared(): Promise<CancelNativePreparedTrackResult> {
    ++this.preparationGeneration;
    this.state = {
      ...this.state,
      phase: this.state.current ? "current" : "idle",
      prepared: null,
      pendingTrackKey: null,
      lastFailure: null,
    };
    return this.enqueue(async () => {
      try {
        await this.player.clearPrepared();
        return { kind: "cancelled" };
      } catch (error) {
        this.state = {
          ...this.state,
          lastFailure: { stage: "cancel_prepared", error },
        };
        return { kind: "failed", error };
      }
    });
  }

  private selectTrackSlot(
    request: NativePlaybackTrackSource & { readonly qualityPreference: AudioQualityPreference },
    playback: AudioPlaybackInfo,
  ): NativePlaybackTrackSlot {
    assertPlaybackIdentity(request, playback);
    const selected = this.selectStream(playback, request.qualityPreference);
    if (!selected.stream.baseUrl) {
      throw new Error("Selected native playback stream has no URL");
    }
    return {
      trackKey: request.trackKey,
      bvid: request.bvid,
      cid: request.cid,
      requestedQuality: request.qualityPreference,
      actualQuality: selected.actualQuality,
      fellBack: selected.fellBack,
      streamUrl: selected.stream.baseUrl,
    };
  }

  private failCurrentLoad(
    current: NativePlaybackTrackSlot | null,
    stage: "resolve_current" | "load_current",
    error: unknown,
  ): LoadNativeCurrentTrackResult {
    this.state = {
      phase: current ? "current" : "idle",
      current,
      prepared: null,
      pendingTrackKey: null,
      lastFailure: { stage, error },
    };
    return { kind: "failed", stage, error };
  }

  private failPreparation(
    stage: "prepare_audio" | "prepare_player",
    error: unknown,
  ): PrepareNativeTrackResult {
    this.state = {
      ...this.state,
      phase: this.state.current ? "current" : "idle",
      prepared: null,
      pendingTrackKey: null,
      lastFailure: { stage, error },
    };
    return { kind: "failed", stage, error };
  }

  private async clearPreparedBestEffort(): Promise<void> {
    try {
      await this.player.clearPrepared();
    } catch {
      // The primary operation reports its own stage; cleanup must not replace it.
    }
  }

  private async stopBestEffort(): Promise<void> {
    try {
      await this.player.stop();
    } catch {
      // The primary operation reports its own stage; cleanup must not replace it.
    }
  }

  private enqueue<TResult>(operation: () => Promise<TResult>): Promise<TResult> {
    const result = this.operationTail.then(operation, operation);
    this.operationTail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

function emptySnapshot(): NativePlaybackCoordinatorSnapshot {
  return {
    phase: "idle",
    current: null,
    prepared: null,
    pendingTrackKey: null,
    lastFailure: null,
  };
}

function sourceRequest(source: NativePlaybackTrackSource): ResolveAudioRequest {
  return { bvid: source.bvid, cid: source.cid };
}

function assertPlaybackIdentity(
  source: NativePlaybackTrackSource,
  playback: AudioPlaybackInfo,
): void {
  if (playback.bvid !== source.bvid || playback.cid !== source.cid) {
    throw new Error("Resolved native playback source does not match the requested track");
  }
}

function withoutPreparedFields(prepared: NativePreparedPlaybackSlot): NativePlaybackTrackSlot {
  return {
    trackKey: prepared.trackKey,
    bvid: prepared.bvid,
    cid: prepared.cid,
    requestedQuality: prepared.requestedQuality,
    actualQuality: prepared.actualQuality,
    fellBack: prepared.fellBack,
    streamUrl: prepared.streamUrl,
  };
}
