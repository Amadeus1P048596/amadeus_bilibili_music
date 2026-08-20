import { useEffect, useRef, useState } from "react";

import {
  addPlaylistToAggregate,
  deletePlaylistFromAggregate,
  importSearchTrackIntoPlaylist,
  renamePlaylistInAggregate,
  toggleLikedTrackInAggregate,
  createMusicLibraryAggregate,
  saveAlbumInAggregate,
  removeSavedAlbumFromAggregate,
  type MusicLibraryAggregate,
} from "../../application/musicLibraryAggregate";
import { MusicLibraryOperationBatch } from "../../application/musicLibraryOperationBatch";
import {
  applyTrackSourceAvailabilityObservation,
  type TrackSourceAvailabilityObservation,
} from "../../application/trackSourceAvailability";
import {
  configureMusicLibraryDirectory,
  loadConfiguredMusicLibrary,
  loadOrInitializeDefaultMusicLibrary,
  MusicLibraryPersistenceWriteError,
  persistMusicLibraryAggregate,
  refreshPersistedMusicLibrarySession,
  type PersistedMusicLibrarySession,
} from "../../application/musicLibraryPersistence";
import {
  entriesForPlaylist,
  isTrackLiked,
  type PlaylistEntry,
} from "../../domain/playlist";
import type { BilibiliMediaSnapshot, Track } from "../../domain/track";
import type { SavedAlbum } from "../../domain/savedAlbum";
import {
  createStorageBridge,
  StorageCommandError,
} from "../../infrastructure/storage/storageBridge";
import type {
  RecoverySnapshotReference,
  SyncDirectoryRecoveryStatus,
} from "../../infrastructure/storage/types";
import {
  SyncDirectoryAutoRefreshController,
  SyncDirectoryAutoRefreshLifecycleError,
  SyncDirectoryAutoRefreshUnavailableError,
} from "../../infrastructure/storage/syncDirectoryAutoRefreshController";
import { pickSyncDirectory } from "../../infrastructure/storage/syncDirectoryPicker";
import { subscribeToSyncProtocolChanged } from "../../infrastructure/storage/syncDirectoryWatch";
import { createSyncDeviceStatePreference } from "../../infrastructure/storage/syncDeviceStatePreference";
import {
  createSyncDirectoryPreference,
  type SyncDirectoryConfiguration,
} from "../../infrastructure/storage/syncDirectoryPreference";
import { executeRecommendationBlockMutation } from "./recommendationBlockMutation";
import { executeRecommendationUnblockMutation } from "./recommendationUnblockMutation";
import {
  appendManualTrackReplacementOperations,
  planManualTrackReplacementMutation,
} from "./manualTrackReplacementMutation";
import type { UserSelectedBilibiliSource } from "../../application/manualTrackReplacement";
import {
  appendPlaylistEntriesRemovalOperations,
  appendPlaylistEntryRemovalOperation,
  planPlaylistEntriesRemovalMutation,
  planPlaylistEntryRemovalMutation,
} from "./playlistEntryRemovalMutation";
import {
  appendPlaylistEntryMoveOperation,
  planPlaylistEntryMoveMutation,
} from "./playlistEntryMoveMutation";
import {
  appendPlaylistEditOperations,
  planPlaylistEditMutation,
} from "./playlistEditMutation";
import {
  appendPlaylistEntryTransferOperations,
  planPlaylistEntryTransferMutation,
  type PlaylistEntryTransferMode,
} from "./playlistEntryTransferMutation";
import {
  MusicLibraryOperationGate,
  refreshWhenMusicLibrarySettles,
} from "./musicLibraryAutoSync";
import { deterministicTrackId } from "../../application/candidateResolver";
import { planRecommendationExclusionMaintenance } from "../../application/recommendationExclusionMaintenance";

type LibraryPhase = "loading" | "unconfigured" | "ready" | "saving" | "error";

export interface MusicLibraryState {
  readonly phase: LibraryPhase;
  readonly aggregate: MusicLibraryAggregate;
  readonly directoryPath?: string;
  readonly error?: string;
}

export type MusicLibraryAutoSyncPhase =
  | "inactive"
  | "starting"
  | "active"
  | "unavailable"
  | "error";

export interface MusicLibraryAutoSyncState {
  readonly phase: MusicLibraryAutoSyncPhase;
  readonly message: string;
}

export interface BilibiliTrackSource {
  readonly bvid: string;
  readonly cid: string;
  readonly snapshot: BilibiliMediaSnapshot;
}

const storage = createStorageBridge();
const preference = createSyncDirectoryPreference();
const devicePreference = createSyncDeviceStatePreference();

export function useMusicLibrary() {
  const initialAggregateRef = useRef(createMusicLibraryAggregate("liked"));
  const [state, setState] = useState<MusicLibraryState>({
    phase: "loading",
    aggregate: initialAggregateRef.current,
  });
  const sessionRef = useRef<PersistedMusicLibrarySession | null>(null);
  const aggregateRef = useRef<MusicLibraryAggregate | null>(
    initialAggregateRef.current,
  );
  const mountedRef = useRef(true);
  const configurationGenerationRef = useRef(0);
  const autoSyncGenerationRef = useRef(0);
  const recommendationMaintenanceDatasetRef = useRef<string | null>(null);
  const operationGateRef = useRef<MusicLibraryOperationGate | null>(null);
  if (!operationGateRef.current) {
    operationGateRef.current = new MusicLibraryOperationGate();
  }
  const operationGate = operationGateRef.current;
  const refreshForAutoSyncRef = useRef<() => Promise<void>>(
    async () => undefined,
  );
  const [autoSync, setAutoSync] = useState<MusicLibraryAutoSyncState>(
    AUTO_SYNC_INACTIVE,
  );
  const autoSyncControllerRef = useRef<SyncDirectoryAutoRefreshController | null>(
    null,
  );
  if (!autoSyncControllerRef.current) {
    autoSyncControllerRef.current = new SyncDirectoryAutoRefreshController({
      async startWatch(directoryPath) {
        try {
          return await storage.startSyncDirectoryWatch(directoryPath);
        } catch (error) {
          if (
            error instanceof StorageCommandError &&
            error.storageError.kind === "watch_unavailable"
          ) {
            throw new SyncDirectoryAutoRefreshUnavailableError();
          }
          throw error;
        }
      },
      async stopWatch() {
        try {
          await storage.stopSyncDirectoryWatch();
        } catch (error) {
          if (
            error instanceof StorageCommandError &&
            error.storageError.kind === "watch_unavailable"
          ) {
            throw new SyncDirectoryAutoRefreshUnavailableError();
          }
          throw error;
        }
      },
      subscribe: (listener) =>
        subscribeToSyncProtocolChanged(listener, () => {
          if (mountedRef.current) setAutoSync(AUTO_SYNC_ERROR);
        }),
      refresh: () => refreshForAutoSyncRef.current(),
    });
  }
  const autoSyncController = autoSyncControllerRef.current;

  const startAutoSyncForSession = async (
    session: PersistedMusicLibrarySession,
  ): Promise<void> => {
    const generation = autoSyncGenerationRef.current + 1;
    autoSyncGenerationRef.current = generation;
    if (mountedRef.current) setAutoSync(AUTO_SYNC_STARTING);
    try {
      const registration = await autoSyncController.start(
        session.configuration.directoryPath,
      );
      if (
        !mountedRef.current ||
        autoSyncGenerationRef.current !== generation ||
        !hasCurrentConfiguration(sessionRef.current, session.configuration)
      ) {
        return;
      }
      if (registration.datasetId !== session.configuration.datasetId) {
        await autoSyncController.stop();
        if (mountedRef.current) setAutoSync(AUTO_SYNC_ERROR);
        return;
      }
      setAutoSync(AUTO_SYNC_ACTIVE);
    } catch (error) {
      if (
        !mountedRef.current ||
        autoSyncGenerationRef.current !== generation ||
        !hasCurrentConfiguration(sessionRef.current, session.configuration) ||
        isSupersededAutoSyncLifecycle(error)
      ) {
        return;
      }
      setAutoSync(
        error instanceof SyncDirectoryAutoRefreshUnavailableError
          ? AUTO_SYNC_UNAVAILABLE
          : AUTO_SYNC_ERROR,
      );
    }
  };

  useEffect(() => {
    let cancelled = false;
    const startupGeneration = configurationGenerationRef.current;
    const startupConfiguration = preference.read();
    mountedRef.current = true;
    operationGate.activate();

    void loadOrInitializeDefaultMusicLibrary(
      storage,
      preference,
      devicePreference,
    )
      .then((startup) => {
        if (
          cancelled ||
          configurationGenerationRef.current !== startupGeneration
        ) {
          return;
        }
        if (startup.kind === "unconfigured") {
          aggregateRef.current = startup.aggregate;
          setState({ phase: "unconfigured", aggregate: startup.aggregate });
          setAutoSync(AUTO_SYNC_INACTIVE);
          return;
        }
        sessionRef.current = startup.session;
        aggregateRef.current = startup.session.aggregate;
        setState({
          phase: "ready",
          aggregate: startup.session.aggregate,
          directoryPath: startup.session.configuration.directoryPath,
        });
        void startAutoSyncForSession(startup.session);
      })
      .catch((error: unknown) => {
        if (
          cancelled ||
          configurationGenerationRef.current !== startupGeneration
        ) {
          return;
        }
        const aggregate = requireAggregate(aggregateRef.current);
        setState({
          phase: "error",
          aggregate,
          directoryPath: startupConfiguration?.directoryPath,
          error: presentLibraryError(error),
        });
      });

    return () => {
      cancelled = true;
      mountedRef.current = false;
      configurationGenerationRef.current += 1;
      autoSyncGenerationRef.current += 1;
      operationGate.dispose();
      void autoSyncController.stop().catch(() => undefined);
    };
  }, []);

  const configureDirectory = async (
    configuration: SyncDirectoryConfiguration,
  ) => {
    const configurationGeneration = configurationGenerationRef.current + 1;
    configurationGenerationRef.current = configurationGeneration;
    try {
      const session = await configureMusicLibraryDirectory(
        storage,
        preference,
        devicePreference,
        configuration,
      );
      if (
        !mountedRef.current ||
        configurationGenerationRef.current !== configurationGeneration
      ) {
        return;
      }
      sessionRef.current = session;
      aggregateRef.current = session.aggregate;
      setState({
        phase: "ready",
        aggregate: session.aggregate,
        directoryPath: session.configuration.directoryPath,
      });
      void startAutoSyncForSession(session);
    } catch (error) {
      if (
        !mountedRef.current ||
        configurationGenerationRef.current !== configurationGeneration
      ) {
        throw error;
      }
      const aggregate = aggregateRef.current;
      if (!aggregate) throw error;
      setState({ phase: "error", aggregate, error: presentLibraryError(error) });
      throw error;
    }
  };

  const pickAndConfigureDirectory = async (): Promise<boolean> => {
    try {
      const directoryPath = await pickSyncDirectory();
      if (!directoryPath) return false;

      let datasetId: string;
      try {
        const status = await storage.validateSyncDirectory(directoryPath);
        datasetId = status.datasetId;
      } catch (error) {
        if (
          !(error instanceof StorageCommandError) ||
          error.storageError.kind !== "not_found"
        ) {
          throw error;
        }
        datasetId = crypto.randomUUID();
      }

      await configureDirectory({ directoryPath, datasetId });
      return true;
    } catch (error) {
      const aggregate = requireAggregate(aggregateRef.current);
      setState({
        phase: "error",
        aggregate,
        directoryPath: sessionRef.current?.configuration.directoryPath,
        error: presentLibraryError(error),
      });
      return false;
    }
  };

  const addSourceToPlaylist = async (
    source: BilibiliTrackSource,
    playlistId: string,
  ) => {
    const now = new Date().toISOString();
    const track: Track = {
      id: deterministicTrackId(source.bvid, source.cid),
      bvid: source.bvid,
      cid: source.cid,
      bilibiliSnapshot: source.snapshot,
      availability: "available" as const,
      unavailableReason: null,
      createdAt: now,
      updatedAt: now,
    };
    return addPlannedTrackToPlaylist(track, playlistId);
  };

  const addPlannedTrackToPlaylist = async (
    plannedTrack: Track,
    playlistId: string,
  ): Promise<boolean> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const existing = aggregate.tracks.find(
      (track) =>
        track.bvid === plannedTrack.bvid && track.cid === plannedTrack.cid,
    );
    const track = existing ?? plannedTrack;
    const entryId = crypto.randomUUID();
    const next = importSearchTrackIntoPlaylist(aggregate, {
      playlistId,
      entryId,
      track,
    });
    if (next === aggregate) return false;
    const batch = operationBatch();
    if (!existing) batch.addTrack(track);
    batch.appendPlaylistEntry({ id: entryId, playlistId, trackId: track.id });
    await commit(next, batch.complete());
    return true;
  };

  const addPlannedTracksToPlaylist = async (
    plannedTracks: readonly Track[],
    playlistId: string,
  ): Promise<{ readonly addedCount: number; readonly duplicateCount: number }> => {
    const aggregate = requireAggregate(aggregateRef.current);
    let next = aggregate;
    let addedCount = 0;
    let duplicateCount = 0;
    const batch = operationBatch();
    for (const plannedTrack of plannedTracks) {
      const existing = next.tracks.find(
        (track) => track.bvid === plannedTrack.bvid && track.cid === plannedTrack.cid,
      );
      const track = existing ?? plannedTrack;
      const entryId = crypto.randomUUID();
      const candidate = importSearchTrackIntoPlaylist(next, { playlistId, entryId, track });
      if (candidate === next) {
        duplicateCount += 1;
        continue;
      }
      if (!existing) batch.addTrack(track);
      batch.appendPlaylistEntry({ id: entryId, playlistId, trackId: track.id });
      next = candidate;
      addedCount += 1;
    }
    if (next !== aggregate) await commit(next, batch.complete());
    return { addedCount, duplicateCount };
  };

  const createPlaylist = async (name: string): Promise<string> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const playlistId = crypto.randomUUID();
    const next = addPlaylistToAggregate(aggregate, { id: playlistId, name });
    const playlist = next.library.playlists.find(({ id }) => id === playlistId);
    if (!playlist) throw new Error("Created playlist is missing");
    const batch = operationBatch();
    batch.createPlaylist(playlistId, playlist.name);
    await commit(next, batch.complete());
    return playlistId;
  };

  const renamePlaylist = async (
    playlistId: string,
    name: string,
  ): Promise<boolean> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const next = renamePlaylistInAggregate(aggregate, { playlistId, name });
    if (next === aggregate) return false;
    const playlist = next.library.playlists.find(({ id }) => id === playlistId);
    if (!playlist) throw new Error("Renamed playlist is missing");
    const batch = operationBatch();
    batch.renamePlaylist(playlistId, playlist.name);
    await commit(next, batch.complete());
    return true;
  };

  const deletePlaylist = async (playlistId: string): Promise<void> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const visibleEntryIds = entriesForPlaylist(
      aggregate.library,
      playlistId,
    ).map(({ id }) => id);
    const next = deletePlaylistFromAggregate(aggregate, playlistId);
    const batch = operationBatch();
    batch.deletePlaylist(playlistId, visibleEntryIds);
    await commit(next, batch.complete());
  };

  const toggleLikedSource = async (source: BilibiliTrackSource) => {
    const aggregate = requireAggregate(aggregateRef.current);
    const existing = aggregate.tracks.find(
      (track) => track.bvid === source.bvid && track.cid === source.cid,
    );
    const likedPlaylist = aggregate.library.playlists.find(
      ({ kind }) => kind === "liked",
    );
    if (!likedPlaylist) throw new Error("Liked playlist is missing");
    const likedEntry = existing
      ? aggregate.library.entries.find(
          (entry) =>
            entry.playlistId === likedPlaylist.id &&
            entry.trackId === existing.id,
        )
      : undefined;

    const now = new Date().toISOString();
    const entryId = likedEntry?.id ?? crypto.randomUUID();
    const track = existing ?? {
      id: deterministicTrackId(source.bvid, source.cid),
      bvid: source.bvid,
      cid: source.cid,
      bilibiliSnapshot: source.snapshot,
      availability: "available" as const,
      unavailableReason: null,
      createdAt: now,
      updatedAt: now,
    };
    const next = existing
      ? toggleLikedTrackInAggregate(aggregate, {
          trackId: existing.id,
          entryId,
        })
      : importSearchTrackIntoPlaylist(aggregate, {
          playlistId: likedPlaylist.id,
          entryId,
          track,
        });
    const batch = operationBatch();
    if (!existing) batch.addTrack(track);
    if (likedEntry) {
      batch.deletePlaylistEntry(likedEntry.id);
    } else {
      batch.appendPlaylistEntry({
        id: entryId,
        playlistId: likedPlaylist.id,
        trackId: track.id,
      });
    }
    await commit(next, batch.complete());
  };

  const blockSourceForRecommendations = async (
    candidate: Track,
  ): Promise<{
    readonly blocked: boolean;
    readonly trackId: string;
    readonly trackRegistered: boolean;
  }> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const mutation = await executeRecommendationBlockMutation(
      aggregate,
      candidate,
      new Date().toISOString(),
      async (next, exclusion) => {
        const batch = operationBatch();
        batch.setRecommendationExclusion(exclusion);
        await commit(next, batch.complete());
      },
    );
    return {
      blocked: mutation.blocked,
      trackId: mutation.trackId,
      trackRegistered: false,
    };
  };

  const unblockTrackForRecommendations = async (
    trackId: string,
  ): Promise<boolean> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const mutation = await executeRecommendationUnblockMutation(
      aggregate,
      trackId,
      async (next, exclusion, legacyTrackId) => {
        const batch = operationBatch();
        if (exclusion) batch.setRecommendationExclusion(exclusion);
        if (legacyTrackId) batch.unblockTrack(legacyTrackId);
        await commit(next, batch.complete());
      },
    );
    return mutation.unblocked;
  };

  const recordTrackSourceAvailability = async (
    trackId: string,
    observation: TrackSourceAvailabilityObservation,
    observedAt: string,
  ): Promise<boolean> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const next = applyTrackSourceAvailabilityObservation(aggregate, {
      trackId,
      observation,
      observedAt,
    });
    if (next === aggregate) return false;
    const updatedTrack = next.tracks.find(({ id }) => id === trackId);
    if (!updatedTrack) throw new Error("Updated track is missing");

    const batch = operationBatch();
    batch.addTrack(updatedTrack);
    await commit(next, batch.complete());
    return true;
  };

  const saveAlbum = async (album: SavedAlbum): Promise<boolean> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const existing = (aggregate.savedAlbums ?? []).find(({ id }) => id === album.id);
    if (existing && JSON.stringify(existing) === JSON.stringify(album)) return false;
    const next = saveAlbumInAggregate(aggregate, album);
    const batch = operationBatch();
    batch.saveAlbum(album);
    await commit(next, batch.complete());
    return true;
  };

  const removeSavedAlbum = async (albumId: string): Promise<boolean> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const next = removeSavedAlbumFromAggregate(aggregate, albumId);
    if (next === aggregate) return false;
    const batch = operationBatch();
    batch.removeSavedAlbum(albumId);
    await commit(next, batch.complete());
    return true;
  };

  const replaceTrackSourceInPlaylist = async (input: {
    readonly playlistId: string;
    readonly replacedEntryId: string;
    readonly replacementTrack: Track;
    readonly selectedSource: UserSelectedBilibiliSource;
  }): Promise<
    | {
        readonly changed: false;
        readonly reason: "replacement_source_already_in_playlist";
        readonly replacementEntry: null;
        readonly trackRegistered: false;
      }
    | {
        readonly changed: true;
        readonly replacementEntry: PlaylistEntry;
        readonly trackRegistered: boolean;
      }
  > => {
    const aggregate = requireAggregate(aggregateRef.current);
    const replacementEntryId = crypto.randomUUID();
    const mutation = planManualTrackReplacementMutation(aggregate, {
      ...input,
      replacementEntryId,
    });
    if (!mutation.changed) {
      return {
        changed: false,
        reason: mutation.reason,
        replacementEntry: null,
        trackRegistered: false,
      };
    }

    const batch = operationBatch();
    appendManualTrackReplacementOperations(
      batch,
      mutation,
      input.replacedEntryId,
    );
    await commit(mutation.aggregate, batch.complete());
    return {
      changed: true,
      replacementEntry: mutation.replacementEntry,
      trackRegistered: mutation.registeredTrack !== null,
    };
  };

  const removePlaylistEntries = async (input: {
    readonly playlistId: string;
    readonly entryIds: readonly string[];
  }): Promise<{
    readonly removed: true;
    readonly removedEntries: readonly PlaylistEntry[];
  }> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const mutation = planPlaylistEntriesRemovalMutation(aggregate, input);
    const batch = operationBatch();
    appendPlaylistEntriesRemovalOperations(batch, mutation);
    await commit(mutation.aggregate, batch.complete());
    return { removed: true, removedEntries: mutation.removedEntries };
  };

  const removePlaylistEntry = async (input: {
    readonly playlistId: string;
    readonly entryId: string;
  }): Promise<{ readonly removed: true; readonly removedEntry: PlaylistEntry }> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const mutation = planPlaylistEntryRemovalMutation(aggregate, input);
    const batch = operationBatch();
    appendPlaylistEntryRemovalOperation(batch, mutation);
    await commit(mutation.aggregate, batch.complete());
    return { removed: true, removedEntry: mutation.removedEntry };
  };

  const movePlaylistEntry = async (input: {
    readonly playlistId: string;
    readonly entryId: string;
    readonly beforeEntryId: string | null;
  }): Promise<{ readonly changed: boolean; readonly movedEntry: PlaylistEntry | null }> => {
    const session = sessionRef.current;
    if (!session) {
      throw new Error("请先通过原生目录选择器配置同步目录。");
    }
    const aggregate = requireAggregate(aggregateRef.current);
    const mutation = planPlaylistEntryMoveMutation(
      aggregate,
      session.replayState,
      input,
    );
    if (!mutation) return { changed: false, movedEntry: null };

    const batch = operationBatch();
    appendPlaylistEntryMoveOperation(batch, mutation);
    await commit(mutation.aggregate, batch.complete());
    return { changed: true, movedEntry: mutation.movedEntry };
  };

  const applyPlaylistEdit = async (input: {
    readonly playlistId: string;
    readonly orderedEntryIds: readonly string[];
    readonly removedEntryIds: readonly string[];
  }): Promise<{
    readonly changed: boolean;
    readonly removedEntries: readonly PlaylistEntry[];
  }> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const mutation = planPlaylistEditMutation(aggregate, input);
    if (!mutation) return { changed: false, removedEntries: [] };

    const batch = operationBatch();
    appendPlaylistEditOperations(batch, mutation);
    await commit(mutation.aggregate, batch.complete());
    return { changed: true, removedEntries: mutation.removedEntries };
  };

  const transferPlaylistEntries = async (input: {
    readonly sourcePlaylistId: string;
    readonly targetPlaylistId: string;
    readonly entryIds: readonly string[];
    readonly mode: PlaylistEntryTransferMode;
  }): Promise<{
    readonly addedCount: number;
    readonly duplicateCount: number;
    readonly removedEntries: readonly PlaylistEntry[];
  }> => {
    const aggregate = requireAggregate(aggregateRef.current);
    const newEntryIds = Object.fromEntries(
      input.entryIds.map((entryId) => [entryId, crypto.randomUUID()]),
    );
    const mutation = planPlaylistEntryTransferMutation(aggregate, {
      ...input,
      newEntryIds,
    });
    if (mutation.aggregate !== aggregate) {
      const batch = operationBatch();
      appendPlaylistEntryTransferOperations(batch, mutation);
      await commit(mutation.aggregate, batch.complete());
    }
    return {
      addedCount: mutation.addedEntries.length,
      duplicateCount: mutation.duplicateEntries.length,
      removedEntries: mutation.removedEntries,
    };
  };

  const refreshSyncDirectory = async (): Promise<
    | { readonly refreshed: true; readonly aggregate: MusicLibraryAggregate }
    | {
        readonly refreshed: false;
        readonly reason:
          | "not_configured"
          | "mutation_in_flight"
          | "session_changed"
          | "read_failed";
        readonly safeError: string;
      }
  > => {
    const session = sessionRef.current;
    if (!session) {
      return {
        refreshed: false,
        reason: "not_configured",
        safeError: "请先配置同步目录。",
      };
    }
    if (operationGate.isActive) {
      return {
        refreshed: false,
        reason: "mutation_in_flight",
        safeError: "音乐库正在保存，请稍后再刷新。",
      };
    }

    if (!operationGate.tryBegin()) {
      return {
        refreshed: false,
        reason: "mutation_in_flight",
        safeError: "音乐库正在保存，请稍后再刷新。",
      };
    }
    try {
      const result = await refreshPersistedMusicLibrarySession(
        storage,
        devicePreference,
        session,
      );
      if (sessionRef.current !== session) {
        return {
          refreshed: false,
          reason: "session_changed",
          safeError: "同步目录已切换，本次刷新结果已忽略。",
        };
      }
      if (result.kind === "read_failed") {
        const current = requireAggregate(aggregateRef.current);
        setState({
          phase: "error",
          aggregate: current,
          directoryPath: session.configuration.directoryPath,
          error: result.safeError,
        });
        return {
          refreshed: false,
          reason: "read_failed",
          safeError: result.safeError,
        };
      }

      sessionRef.current = result.session;
      aggregateRef.current = result.session.aggregate;
      setState({
        phase: "ready",
        aggregate: result.session.aggregate,
        directoryPath: result.session.configuration.directoryPath,
      });
      return { refreshed: true, aggregate: result.session.aggregate };
    } finally {
      operationGate.end();
    }
  };

  const inspectSyncDirectoryRecovery = async (): Promise<SyncDirectoryRecoveryStatus> => {
    const session = sessionRef.current;
    const directoryPath = session?.configuration.directoryPath ??
      preference.read()?.directoryPath;
    if (!directoryPath) throw new Error("请先配置同步目录。");
    if (operationGate.isActive) throw new Error("音乐库正在保存，请稍后检查恢复状态。");
    return storage.inspectSyncDirectoryRecovery(directoryPath);
  };

  const restoreSyncDirectorySnapshot = async (
    selected: RecoverySnapshotReference,
  ): Promise<SyncDirectoryRecoveryStatus> => {
    const session = sessionRef.current;
    const configuration = session?.configuration ?? preference.read();
    if (!configuration) throw new Error("请先配置同步目录。");
    if (!operationGate.tryBegin()) {
      throw new Error("音乐库正在保存，请稍后恢复。");
    }
    try {
      const status = await storage.restoreSelectedSnapshot(
        configuration.directoryPath,
        selected,
      );
      if (status.accessMode === "read_write") {
        const startup = await loadConfiguredMusicLibrary(
          storage,
          preference,
          devicePreference,
        );
        if (startup.kind !== "ready") {
          throw new Error("恢复后的同步目录没有产生可读取会话。");
        }
        sessionRef.current = startup.session;
        aggregateRef.current = startup.session.aggregate;
        setState({
          phase: "ready",
          aggregate: startup.session.aggregate,
          directoryPath: startup.session.configuration.directoryPath,
        });
        void startAutoSyncForSession(startup.session);
      }
      return status;
    } finally {
      operationGate.end();
    }
  };

  refreshForAutoSyncRef.current = () =>
    refreshWhenMusicLibrarySettles(operationGate, async () => {
      const result = await refreshSyncDirectory();
      return !result.refreshed && result.reason === "mutation_in_flight"
        ? "busy"
        : "completed";
    });

  const operationBatch = (): MusicLibraryOperationBatch => {
    const session = sessionRef.current;
    if (!session) {
      throw new Error("请先通过原生目录选择器配置同步目录。");
    }
    return new MusicLibraryOperationBatch(session.deviceState);
  };

  const commit = async (
    next: MusicLibraryAggregate,
    batch: ReturnType<MusicLibraryOperationBatch["complete"]>,
  ) => {
    const session = sessionRef.current;
    if (!session) {
      throw new Error("请先通过原生目录选择器配置同步目录。");
    }
    if (!operationGate.tryBegin()) {
      throw new Error("音乐库正在保存，请稍后再试。");
    }

    const current = requireAggregate(aggregateRef.current);
    setState({
      phase: "saving",
      aggregate: current,
      directoryPath: session.configuration.directoryPath,
    });
    try {
      const persisted = await persistMusicLibraryAggregate(
        storage,
        devicePreference,
        session,
        next,
        batch,
      );
      sessionRef.current = persisted;
      aggregateRef.current = persisted.aggregate;
      setState({
        phase: "ready",
        aggregate: persisted.aggregate,
        directoryPath: persisted.configuration.directoryPath,
      });
    } catch (error) {
      const recovered =
        error instanceof MusicLibraryPersistenceWriteError
          ? error.recoveredSession
          : undefined;
      if (recovered) {
        sessionRef.current = recovered;
        aggregateRef.current = recovered.aggregate;
      }
      setState({
        phase: "error",
        aggregate: recovered?.aggregate ?? current,
        directoryPath: session.configuration.directoryPath,
        error: presentLibraryError(error),
      });
      throw error;
    } finally {
      operationGate.end();
    }
  };

  useEffect(() => {
    const session = sessionRef.current;
    if (
      state.phase !== "ready" ||
      !session ||
      recommendationMaintenanceDatasetRef.current === session.configuration.datasetId
    ) {
      return;
    }
    recommendationMaintenanceDatasetRef.current = session.configuration.datasetId;
    const plan = planRecommendationExclusionMaintenance(
      session.aggregate,
      new Date().toISOString(),
    );
    if (!plan.changed) return;
    const batch = operationBatch();
    for (const exclusion of plan.exclusionsToPersist) {
      batch.setRecommendationExclusion(exclusion);
    }
    for (const trackId of plan.legacyTrackIdsToUnblock) {
      batch.unblockTrack(trackId);
    }
    for (const trackId of plan.orphanTrackIdsToDelete) {
      batch.deleteTrack(trackId);
    }
    void commit(plan.aggregate, batch.complete()).catch(() => {
      recommendationMaintenanceDatasetRef.current = null;
    });
  }, [state.phase, state.directoryPath]);

  return {
    state,
    autoSync,
    configureDirectory,
    pickAndConfigureDirectory,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addSourceToPlaylist,
    addPlannedTrackToPlaylist,
    addPlannedTracksToPlaylist,
    toggleLikedSource,
    blockSourceForRecommendations,
    unblockTrackForRecommendations,
    recordTrackSourceAvailability,
    saveAlbum,
    removeSavedAlbum,
    replaceTrackSourceInPlaylist,
    removePlaylistEntries,
    removePlaylistEntry,
    movePlaylistEntry,
    applyPlaylistEdit,
    transferPlaylistEntries,
    refreshSyncDirectory,
    inspectSyncDirectoryRecovery,
    restoreSyncDirectorySnapshot,
    trackIdForSource(source: BilibiliTrackSource): string | null {
      const aggregate = aggregateRef.current;
      return aggregate?.tracks.find(
        (candidate) =>
          candidate.bvid === source.bvid && candidate.cid === source.cid,
      )?.id ?? null;
    },
    isSourceLiked(source: BilibiliTrackSource): boolean {
      const aggregate = aggregateRef.current;
      const track = aggregate?.tracks.find(
        (candidate) =>
          candidate.bvid === source.bvid && candidate.cid === source.cid,
      );
      return Boolean(track && aggregate && isTrackLiked(aggregate.library, track.id));
    },
    tracksForPlaylist(playlistId: string): readonly Track[] {
      const aggregate = aggregateRef.current;
      if (!aggregate) return [];
      const byId = new Map(aggregate.tracks.map((track) => [track.id, track]));
      return entriesForPlaylist(aggregate.library, playlistId).flatMap((entry) => {
        const track = byId.get(entry.trackId);
        return track ? [track] : [];
      });
    },
  };
}

function requireAggregate(
  aggregate: MusicLibraryAggregate | null,
): MusicLibraryAggregate {
  if (!aggregate) throw new Error("音乐库仍在加载。");
  return aggregate;
}

function presentLibraryError(error: unknown): string {
  return error instanceof Error ? error.message : "本地音乐库发生未知错误。";
}

const AUTO_SYNC_INACTIVE: MusicLibraryAutoSyncState = {
  phase: "inactive",
  message: "自动同步未启动，仍可手动刷新同步目录。",
};

const AUTO_SYNC_STARTING: MusicLibraryAutoSyncState = {
  phase: "starting",
  message: "正在启动同步目录监听。",
};

const AUTO_SYNC_ACTIVE: MusicLibraryAutoSyncState = {
  phase: "active",
  message: "同步目录变更监听已开启。",
};

const AUTO_SYNC_UNAVAILABLE: MusicLibraryAutoSyncState = {
  phase: "unavailable",
  message: "当前平台不支持自动同步监听，仍可手动刷新。",
};

const AUTO_SYNC_ERROR: MusicLibraryAutoSyncState = {
  phase: "error",
  message: "自动同步监听暂不可用，仍可手动刷新。",
};

function isSupersededAutoSyncLifecycle(error: unknown): boolean {
  return error instanceof SyncDirectoryAutoRefreshLifecycleError &&
    (error.failure === "generation_superseded" ||
      error.failure === "controller_disposed");
}

function hasCurrentConfiguration(
  current: PersistedMusicLibrarySession | null,
  expected: SyncDirectoryConfiguration,
): boolean {
  return (
    current?.configuration.directoryPath === expected.directoryPath &&
    current.configuration.datasetId === expected.datasetId
  );
}
