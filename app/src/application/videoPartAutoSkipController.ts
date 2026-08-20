export const VIDEO_PART_AUTO_SKIP_DELAY_MILLIS = 3_000;
export const VIDEO_PART_AUTO_SKIP_LIMIT = 3;

export function videoPartAutoSkipShouldStop(failedTrackCount: number): boolean {
  if (!Number.isSafeInteger(failedTrackCount) || failedTrackCount < 0) {
    throw new Error("failed track count must be a non-negative safe integer");
  }
  return failedTrackCount >= VIDEO_PART_AUTO_SKIP_LIMIT;
}

export interface AutoSkipTimerPort {
  setTimeout(callback: () => void, delayMillis: number): ReturnType<typeof setTimeout>;
  clearTimeout(handle: ReturnType<typeof setTimeout>): void;
}

export class VideoPartAutoSkipController {
  private pending: {
    readonly handle: ReturnType<typeof setTimeout>;
    readonly resolve: (continueSkipping: boolean) => void;
  } | null = null;

  constructor(
    private readonly timer: AutoSkipTimerPort = {
      setTimeout: (callback, delayMillis) => globalThis.setTimeout(callback, delayMillis),
      clearTimeout: (handle) => globalThis.clearTimeout(handle),
    },
  ) {}

  wait(): Promise<boolean> {
    this.cancel();
    return new Promise((resolve) => {
      const handle = this.timer.setTimeout(() => {
        if (this.pending?.handle !== handle) return;
        this.pending = null;
        resolve(true);
      }, VIDEO_PART_AUTO_SKIP_DELAY_MILLIS);
      this.pending = { handle, resolve };
    });
  }

  cancel(): boolean {
    const pending = this.pending;
    if (!pending) return false;
    this.pending = null;
    this.timer.clearTimeout(pending.handle);
    pending.resolve(false);
    return true;
  }

  get isWaiting(): boolean {
    return this.pending !== null;
  }
}
