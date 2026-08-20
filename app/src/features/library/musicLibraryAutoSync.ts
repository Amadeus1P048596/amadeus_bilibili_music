export class MusicLibraryOperationGate {
  private active = false;
  private disposed = false;
  private readonly settledWaiters = new Set<(settled: boolean) => void>();

  get isActive(): boolean {
    return this.active;
  }

  tryBegin(): boolean {
    if (this.active || this.disposed) return false;
    this.active = true;
    return true;
  }

  end(): void {
    if (!this.active) return;
    this.active = false;
    this.resolveWaiters(true);
  }

  waitUntilSettled(): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    if (!this.active) return Promise.resolve(true);
    return new Promise((resolve) => {
      this.settledWaiters.add(resolve);
    });
  }

  dispose(): void {
    this.disposed = true;
    this.active = false;
    this.resolveWaiters(false);
  }

  activate(): void {
    this.disposed = false;
  }

  private resolveWaiters(settled: boolean): void {
    const waiters = [...this.settledWaiters];
    this.settledWaiters.clear();
    for (const resolve of waiters) resolve(settled);
  }
}

export async function refreshWhenMusicLibrarySettles(
  gate: MusicLibraryOperationGate,
  refresh: () => Promise<"completed" | "busy">,
): Promise<void> {
  while (await gate.waitUntilSettled()) {
    if ((await refresh()) === "completed") return;
  }
}
