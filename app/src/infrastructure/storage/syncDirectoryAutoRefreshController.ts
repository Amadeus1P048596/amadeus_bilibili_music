import type {
  SyncDirectoryWatchRegistration,
  SyncProtocolChangedEvent,
} from "./types";

export type StopListening = () => void;

export interface SyncDirectoryAutoRefreshPort {
  startWatch(directoryPath: string): Promise<SyncDirectoryWatchRegistration>;
  stopWatch(): Promise<void>;
  subscribe(
    listener: (event: SyncProtocolChangedEvent) => void,
  ): Promise<StopListening>;
  refresh(): Promise<void>;
}

export type SyncDirectoryAutoRefreshLifecycleFailure =
  | "controller_disposed"
  | "generation_superseded"
  | "start_watch_failed"
  | "stop_watch_failed"
  | "subscribe_failed";

export class SyncDirectoryAutoRefreshLifecycleError extends Error {
  readonly kind = "sync_directory_auto_refresh_lifecycle";

  constructor(readonly failure: SyncDirectoryAutoRefreshLifecycleFailure) {
    super(`Sync directory auto refresh lifecycle failed: ${failure}`);
    this.name = "SyncDirectoryAutoRefreshLifecycleError";
  }
}

export class SyncDirectoryAutoRefreshUnavailableError extends Error {
  readonly kind = "sync_directory_auto_refresh_unavailable";

  constructor() {
    super("Sync directory auto refresh is unavailable");
    this.name = "SyncDirectoryAutoRefreshUnavailableError";
  }
}

interface WatchSession {
  readonly generation: number;
  readonly eventsBeforeRegistration: Set<string>;
  registration?: SyncDirectoryWatchRegistration;
  unlisten?: StopListening;
  stale: boolean;
  refreshing: boolean;
  pendingRefresh: boolean;
}

export class SyncDirectoryAutoRefreshController {
  private generation = 0;
  private disposed = false;
  private activeSession: WatchSession | undefined;
  private lifecycle: Promise<void> = Promise.resolve();

  constructor(private readonly port: SyncDirectoryAutoRefreshPort) {}

  start(directoryPath: string): Promise<SyncDirectoryWatchRegistration> {
    if (this.disposed) {
      return Promise.reject(
        new SyncDirectoryAutoRefreshLifecycleError("controller_disposed"),
      );
    }
    const generation = this.invalidateActiveSession();
    return this.enqueueLifecycle(() =>
      this.startGeneration(generation, directoryPath),
    );
  }

  stop(): Promise<void> {
    this.invalidateActiveSession();
    return this.enqueueLifecycle(() => this.stopNativeWatch());
  }

  dispose(): Promise<void> {
    if (this.disposed) return this.lifecycle;
    this.disposed = true;
    this.invalidateActiveSession();
    return this.enqueueLifecycle(() => this.stopNativeWatch());
  }

  private async startGeneration(
    generation: number,
    directoryPath: string,
  ): Promise<SyncDirectoryWatchRegistration> {
    this.assertCurrentGeneration(generation);
    await this.stopNativeWatch();
    this.assertCurrentGeneration(generation);

    const session: WatchSession = {
      generation,
      eventsBeforeRegistration: new Set(),
      stale: false,
      refreshing: false,
      pendingRefresh: false,
    };
    this.activeSession = session;

    let unlisten: StopListening;
    try {
      unlisten = await this.port.subscribe((event) => {
        this.receiveProtocolChanged(session, event);
      });
    } catch {
      if (this.activeSession === session) this.activeSession = undefined;
      throw new SyncDirectoryAutoRefreshLifecycleError("subscribe_failed");
    }
    if (!this.isCurrentSession(session)) {
      unlisten();
      throw new SyncDirectoryAutoRefreshLifecycleError("generation_superseded");
    }
    session.unlisten = unlisten;

    let registration: SyncDirectoryWatchRegistration;
    try {
      registration = await this.port.startWatch(directoryPath);
    } catch (error) {
      this.invalidateSession(session);
      if (error instanceof SyncDirectoryAutoRefreshUnavailableError) {
        throw error;
      }
      throw new SyncDirectoryAutoRefreshLifecycleError("start_watch_failed");
    }
    if (!this.isCurrentSession(session)) {
      await this.stopNativeWatch();
      throw new SyncDirectoryAutoRefreshLifecycleError("generation_superseded");
    }
    session.registration = registration;
    const registrationKey = eventRegistrationKey(registration);
    if (session.eventsBeforeRegistration.has(registrationKey)) {
      this.requestRefresh(session);
    }
    session.eventsBeforeRegistration.clear();
    return registration;
  }

  private receiveProtocolChanged(
    session: WatchSession,
    event: SyncProtocolChangedEvent,
  ): void {
    if (!this.isCurrentSession(session)) return;
    if (!session.registration) {
      session.eventsBeforeRegistration.add(eventRegistrationKey(event));
      return;
    }
    if (!sameRegistration(session.registration, event)) return;
    this.requestRefresh(session);
  }

  private requestRefresh(session: WatchSession): void {
    if (!this.isCurrentSession(session)) return;
    if (session.refreshing) {
      session.pendingRefresh = true;
      return;
    }
    session.refreshing = true;
    void this.runRefreshes(session);
  }

  private async runRefreshes(session: WatchSession): Promise<void> {
    do {
      session.pendingRefresh = false;
      try {
        await this.port.refresh();
      } catch {
        // The refresh port owns user-facing error handling. The controller only
        // preserves single-flight and later-event semantics without retaining payloads.
      }
    } while (this.isCurrentSession(session) && session.pendingRefresh);
    session.refreshing = false;
  }

  private invalidateActiveSession(): number {
    this.generation += 1;
    if (this.activeSession) {
      this.invalidateSession(this.activeSession);
    }
    return this.generation;
  }

  private invalidateSession(session: WatchSession): void {
    session.stale = true;
    session.pendingRefresh = false;
    session.eventsBeforeRegistration.clear();
    session.unlisten?.();
    session.unlisten = undefined;
    if (this.activeSession === session) this.activeSession = undefined;
  }

  private isCurrentSession(session: WatchSession): boolean {
    return (
      !session.stale &&
      !this.disposed &&
      this.activeSession === session &&
      this.generation === session.generation
    );
  }

  private assertCurrentGeneration(generation: number): void {
    if (this.disposed) {
      throw new SyncDirectoryAutoRefreshLifecycleError("controller_disposed");
    }
    if (this.generation !== generation) {
      throw new SyncDirectoryAutoRefreshLifecycleError(
        "generation_superseded",
      );
    }
  }

  private async stopNativeWatch(): Promise<void> {
    try {
      await this.port.stopWatch();
    } catch (error) {
      if (error instanceof SyncDirectoryAutoRefreshUnavailableError) {
        throw error;
      }
      throw new SyncDirectoryAutoRefreshLifecycleError("stop_watch_failed");
    }
  }

  private enqueueLifecycle<Result>(
    operation: () => Promise<Result>,
  ): Promise<Result> {
    const result = this.lifecycle.then(operation, operation);
    this.lifecycle = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

function sameRegistration(
  registration: SyncDirectoryWatchRegistration,
  event: SyncProtocolChangedEvent,
): boolean {
  return (
    registration.watchId === event.watchId &&
    registration.datasetId === event.datasetId
  );
}

function eventRegistrationKey(
  value: SyncDirectoryWatchRegistration | SyncProtocolChangedEvent,
): string {
  return `${value.watchId}\u0000${value.datasetId}`;
}
