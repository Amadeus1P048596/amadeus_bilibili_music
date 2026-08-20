import type { Track } from "../domain/track";

export interface AudioStreamGeneration {
  readonly generation: number;
  readonly bvid: string;
  readonly cid: string;
}

export interface AudioStreamRecoveryState {
  readonly generation: AudioStreamGeneration | null;
  readonly automaticRefresh: "unused" | "used";
}

export interface ResolvedAudioStream {
  readonly bvid: string;
  readonly cid: number;
  readonly streams: readonly { readonly baseUrl: string }[];
}

export interface AudioStreamRecoveryGateway {
  resolveAudio(request: {
    readonly bvid: string;
    readonly cid: number;
  }): Promise<ResolvedAudioStream>;
}

export interface AudioStreamRecoveryAdapter {
  /** Synchronously invalidates pending work from every older generation. */
  activateGeneration(generation: number): void;
  loadTemporaryUrlAndWaitForMetadata(request: {
    readonly generation: number;
    readonly url: string;
  }): Promise<"loadedmetadata" | "stale">;
  restoreInternalPositionMillis(request: {
    readonly generation: number;
    readonly positionMillis: number;
  }): "restored" | "stale";
  play(request: {
    readonly generation: number;
  }): Promise<"playing" | "stale">;
}

export type AudioStreamRecoveryResult =
  | { readonly kind: "recovered"; readonly generation: number }
  | {
      readonly kind: "discarded_stale_generation";
      readonly generation: number;
    }
  | {
      readonly kind: "exhausted";
      readonly generation: number;
      readonly reason: "automatic_refresh_already_used";
    }
  | {
      readonly kind: "failed";
      readonly generation: number;
      readonly stage:
        | "invalid_source"
        | "invalid_position"
        | "resolve"
        | "resolve_contract"
        | "load"
        | "restore"
        | "play";
    };

export function createAudioStreamRecoveryState(): AudioStreamRecoveryState {
  return { generation: null, automaticRefresh: "unused" };
}

export function beginAudioStreamGeneration(
  state: AudioStreamRecoveryState,
  source: Pick<Track, "bvid" | "cid">,
): { readonly state: AudioStreamRecoveryState; readonly token: AudioStreamGeneration } {
  const token: AudioStreamGeneration = {
    generation: (state.generation?.generation ?? 0) + 1,
    bvid: source.bvid,
    cid: source.cid,
  };
  return {
    state: { generation: token, automaticRefresh: "unused" },
    token,
  };
}

export class AudioStreamRecoveryController {
  private state: AudioStreamRecoveryState = createAudioStreamRecoveryState();

  constructor(
    private readonly gateway: AudioStreamRecoveryGateway,
    private readonly adapter: AudioStreamRecoveryAdapter,
  ) {}

  beginGeneration(
    source: Pick<Track, "bvid" | "cid">,
  ): AudioStreamGeneration {
    const next = beginAudioStreamGeneration(this.state, source);
    this.state = next.state;
    this.adapter.activateGeneration(next.token.generation);
    return next.token;
  }

  snapshot(): AudioStreamRecoveryState {
    return this.state;
  }

  async recoverAfterMediaError(input: {
    readonly generation: AudioStreamGeneration;
    readonly currentTimeMillis: number;
  }): Promise<AudioStreamRecoveryResult> {
    if (!this.isCurrent(input.generation)) {
      return stale(input.generation.generation);
    }
    if (this.state.automaticRefresh === "used") {
      return {
        kind: "exhausted",
        generation: input.generation.generation,
        reason: "automatic_refresh_already_used",
      };
    }
    // Claim before any await so concurrent media errors cannot start a second
    // refresh in the same generation.
    this.state = { ...this.state, automaticRefresh: "used" };

    const cid = parseCid(input.generation.cid);
    if (cid === null) {
      return failed(input.generation.generation, "invalid_source");
    }
    if (
      !Number.isFinite(input.currentTimeMillis) ||
      input.currentTimeMillis < 0
    ) {
      return failed(input.generation.generation, "invalid_position");
    }

    let resolved: ResolvedAudioStream;
    try {
      resolved = await this.gateway.resolveAudio({
        bvid: input.generation.bvid,
        cid,
      });
    } catch {
      if (!this.isCurrent(input.generation)) {
        return stale(input.generation.generation);
      }
      return failed(input.generation.generation, "resolve");
    }
    if (!this.isCurrent(input.generation)) {
      return stale(input.generation.generation);
    }
    const url = resolvedStreamUrl(resolved, input.generation, cid);
    if (!url) {
      return failed(input.generation.generation, "resolve_contract");
    }

    let loadResult: "loadedmetadata" | "stale";
    try {
      loadResult = await this.adapter.loadTemporaryUrlAndWaitForMetadata({
        generation: input.generation.generation,
        url,
      });
    } catch {
      if (!this.isCurrent(input.generation)) {
        return stale(input.generation.generation);
      }
      return failed(input.generation.generation, "load");
    }
    if (
      loadResult === "stale" ||
      !this.isCurrent(input.generation)
    ) {
      return stale(input.generation.generation);
    }

    let restoreResult: "restored" | "stale";
    try {
      restoreResult = this.adapter.restoreInternalPositionMillis({
        generation: input.generation.generation,
        positionMillis: input.currentTimeMillis,
      });
    } catch {
      return failed(input.generation.generation, "restore");
    }
    if (
      restoreResult === "stale" ||
      !this.isCurrent(input.generation)
    ) {
      return stale(input.generation.generation);
    }

    try {
      const playResult = await this.adapter.play({
        generation: input.generation.generation,
      });
      if (playResult === "stale" || !this.isCurrent(input.generation)) {
        return stale(input.generation.generation);
      }
    } catch {
      if (!this.isCurrent(input.generation)) {
        return stale(input.generation.generation);
      }
      return failed(input.generation.generation, "play");
    }
    return { kind: "recovered", generation: input.generation.generation };
  }

  private isCurrent(generation: AudioStreamGeneration): boolean {
    const current = this.state.generation;
    return (
      current?.generation === generation.generation &&
      current.bvid === generation.bvid &&
      current.cid === generation.cid
    );
  }
}

function parseCid(cid: string): number | null {
  if (!/^[1-9]\d*$/.test(cid)) return null;
  const value = Number(cid);
  return Number.isSafeInteger(value) ? value : null;
}

function resolvedStreamUrl(
  resolved: ResolvedAudioStream,
  generation: AudioStreamGeneration,
  cid: number,
): string | null {
  if (
    resolved.bvid !== generation.bvid ||
    resolved.cid !== cid ||
    !Array.isArray(resolved.streams)
  ) {
    return null;
  }
  const url = resolved.streams[0]?.baseUrl;
  return typeof url === "string" && url.trim() ? url : null;
}

function stale(generation: number): AudioStreamRecoveryResult {
  return { kind: "discarded_stale_generation", generation };
}

function failed(
  generation: number,
  stage: Extract<AudioStreamRecoveryResult, { readonly kind: "failed" }>["stage"],
): AudioStreamRecoveryResult {
  return { kind: "failed", generation, stage };
}
