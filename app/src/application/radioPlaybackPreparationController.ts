export const RADIO_AUTOMATIC_PREPARATION_RETRIES = 2;

export type RadioPreparationErrorKind =
  | "request_failed"
  | "contract_error"
  | "cancelled";

export interface RadioPreparationRequest<TTrack, TPrepared> {
  /** Called at most once for a slot, including automatic and manual retries. */
  readonly selectTrack: () => TTrack | null;
  readonly prepare: (track: TTrack) => Promise<TPrepared>;
  readonly classifyError: (error: unknown) => RadioPreparationErrorKind;
}

export type RadioPreparationResult<TTrack, TPrepared> =
  | {
      readonly kind: "prepared";
      readonly track: TTrack;
      readonly prepared: TPrepared;
      readonly attempts: number;
    }
  | {
      readonly kind: "paused";
      readonly track: TTrack;
      readonly error: unknown;
      readonly attempts: number;
    }
  | {
      readonly kind: "failed";
      readonly track: TTrack;
      readonly error: unknown;
      readonly attempts: number;
    }
  | { readonly kind: "unavailable" }
  | { readonly kind: "cancelled" };

export type RadioManualRetryResult<TTrack, TPrepared> =
  | RadioPreparationResult<TTrack, TPrepared>
  | { readonly kind: "not_paused" };

interface EmptySlot {
  readonly kind: "empty";
}

interface PreparingSlot<TTrack, TPrepared> {
  readonly kind: "preparing";
  readonly generation: number;
  readonly track: TTrack;
  readonly request: RadioPreparationRequest<TTrack, TPrepared>;
  readonly promise: Promise<RadioPreparationResult<TTrack, TPrepared>>;
}

interface PreparedSlot<TTrack, TPrepared> {
  readonly kind: "prepared";
  readonly track: TTrack;
  readonly prepared: TPrepared;
  readonly attempts: number;
}

interface PausedSlot<TTrack, TPrepared> {
  readonly kind: "paused";
  readonly track: TTrack;
  readonly request: RadioPreparationRequest<TTrack, TPrepared>;
  readonly error: unknown;
  readonly attempts: number;
}

interface FailedSlot<TTrack> {
  readonly kind: "failed";
  readonly track: TTrack;
  readonly error: unknown;
  readonly attempts: number;
}

type RadioPreparationSlot<TTrack, TPrepared> =
  | EmptySlot
  | PreparingSlot<TTrack, TPrepared>
  | PreparedSlot<TTrack, TPrepared>
  | PausedSlot<TTrack, TPrepared>
  | FailedSlot<TTrack>;

/**
 * Owns one Radio look-ahead slot. Selection happens once; only retryable audio
 * preparation is repeated, so recommendation session history is not duplicated.
 */
export class RadioPlaybackPreparationController<TTrack, TPrepared> {
  private generation = 0;
  private slot: RadioPreparationSlot<TTrack, TPrepared> = { kind: "empty" };

  prepareNext(
    request: RadioPreparationRequest<TTrack, TPrepared>,
  ): Promise<RadioPreparationResult<TTrack, TPrepared>> {
    if (this.slot.kind === "preparing") return this.slot.promise;
    if (this.slot.kind === "prepared") {
      return Promise.resolve({
        kind: "prepared",
        track: this.slot.track,
        prepared: this.slot.prepared,
        attempts: this.slot.attempts,
      });
    }
    if (this.slot.kind === "paused") {
      return Promise.resolve({
        kind: "paused",
        track: this.slot.track,
        error: this.slot.error,
        attempts: this.slot.attempts,
      });
    }
    if (this.slot.kind === "failed") {
      return Promise.resolve({
        kind: "failed",
        track: this.slot.track,
        error: this.slot.error,
        attempts: this.slot.attempts,
      });
    }

    let track: TTrack | null;
    try {
      track = request.selectTrack();
    } catch {
      return Promise.resolve({ kind: "unavailable" });
    }
    if (track === null) return Promise.resolve({ kind: "unavailable" });
    return this.startPreparation(track, request);
  }

  retryPaused(): Promise<RadioManualRetryResult<TTrack, TPrepared>> {
    if (this.slot.kind !== "paused") {
      return Promise.resolve({ kind: "not_paused" });
    }
    return this.startPreparation(this.slot.track, this.slot.request);
  }

  takePrepared(): { readonly track: TTrack; readonly prepared: TPrepared } | null {
    if (this.slot.kind !== "prepared") return null;
    const prepared = { track: this.slot.track, prepared: this.slot.prepared };
    this.slot = { kind: "empty" };
    return prepared;
  }

  cancel(): void {
    this.generation += 1;
    this.slot = { kind: "empty" };
  }

  private startPreparation(
    track: TTrack,
    request: RadioPreparationRequest<TTrack, TPrepared>,
  ): Promise<RadioPreparationResult<TTrack, TPrepared>> {
    const generation = this.generation + 1;
    this.generation = generation;
    const promise = this.runPreparation(generation, track, request);
    this.slot = { kind: "preparing", generation, track, request, promise };
    return promise;
  }

  private async runPreparation(
    generation: number,
    track: TTrack,
    request: RadioPreparationRequest<TTrack, TPrepared>,
  ): Promise<RadioPreparationResult<TTrack, TPrepared>> {
    const maximumAttempts = RADIO_AUTOMATIC_PREPARATION_RETRIES + 1;
    for (let attempts = 1; attempts <= maximumAttempts; attempts += 1) {
      try {
        const prepared = await request.prepare(track);
        if (this.generation !== generation) return { kind: "cancelled" };
        const result: RadioPreparationResult<TTrack, TPrepared> = {
          kind: "prepared",
          track,
          prepared,
          attempts,
        };
        this.slot = result;
        return result;
      } catch (error) {
        if (this.generation !== generation) return { kind: "cancelled" };
        const errorKind = request.classifyError(error);
        if (errorKind === "cancelled") {
          this.slot = { kind: "empty" };
          return { kind: "cancelled" };
        }
        if (errorKind !== "request_failed") {
          const result: RadioPreparationResult<TTrack, TPrepared> = {
            kind: "failed",
            track,
            error,
            attempts,
          };
          this.slot = result;
          return result;
        }
        if (attempts === maximumAttempts) {
          const result: RadioPreparationResult<TTrack, TPrepared> = {
            kind: "paused",
            track,
            error,
            attempts,
          };
          this.slot = { ...result, request };
          return result;
        }
      }
    }
    throw new Error("Radio preparation exhausted an unreachable attempt range");
  }
}
