import type { Track } from "../domain/track";

export interface RemotePlaylistImportPort {
  addTrackToPlaylist(track: Track, playlistId: string): Promise<boolean>;
}

export interface RemotePlaylistImportRequestFailure {
  readonly track: Track;
  /** Stable presentation category; the caught error never crosses into UI state. */
  readonly reason: "local_write_failed";
}

export interface RemotePlaylistImportExecutionResult {
  readonly added: readonly Track[];
  readonly duplicates: readonly Track[];
  readonly requestFailures: readonly RemotePlaylistImportRequestFailure[];
  readonly cancelled: readonly Track[];
}

export interface RemotePlaylistImportProgress {
  readonly completed: number;
  readonly total: number;
  readonly pending: number;
  readonly failures: number;
}

export interface RemotePlaylistImportCancellation {
  isCancellationRequested(): boolean;
}

/**
 * Applies planned Tracks in source order. Each successful write is durable
 * before the next item starts, which makes partial success and cancellation
 * explicit instead of pretending the whole remote list is one transaction.
 */
export async function executeRemotePlaylistImport(
  tracks: readonly Track[],
  playlistId: string,
  port: RemotePlaylistImportPort,
  cancellation: RemotePlaylistImportCancellation,
  onProgress: (progress: RemotePlaylistImportProgress) => void,
): Promise<RemotePlaylistImportExecutionResult> {
  const added: Track[] = [];
  const duplicates: Track[] = [];
  const requestFailures: RemotePlaylistImportRequestFailure[] = [];

  for (const [index, track] of tracks.entries()) {
    if (cancellation.isCancellationRequested()) {
      return {
        added,
        duplicates,
        requestFailures,
        cancelled: tracks.slice(index),
      };
    }

    try {
      const changed = await port.addTrackToPlaylist(track, playlistId);
      (changed ? added : duplicates).push(track);
    } catch {
      requestFailures.push({
        track,
        reason: "local_write_failed",
      });
    }
    const completed = index + 1;
    onProgress({
      completed,
      total: tracks.length,
      pending: tracks.length - completed,
      failures: requestFailures.length,
    });
  }

  return { added, duplicates, requestFailures, cancelled: [] };
}
