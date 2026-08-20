import type { PlaylistEntry } from "../domain/playlist";
import type { Track } from "../domain/track";
import type { SavedAlbum } from "../domain/savedAlbum";
import type { RecommendationExclusion } from "../domain/recommendationExclusion";
import type { SyncDeviceState } from "../infrastructure/storage/syncDeviceStatePreference";
import {
  createBlockTrackOperation,
  createUnblockTrackOperation,
  createPlaylistEntryAppendPositionOperation,
  createPlaylistEntryMovePositionOperation,
  createPlaylistEntryReindexPositionOperation,
  createPlaylistEntryPlaylistOperation,
  createPlaylistEntryTombstoneOperation,
  createPlaylistEntryTrackOperation,
  createPlaylistKindOperation,
  createPlaylistNameOperation,
  createPlaylistTombstoneOperation,
  createTrackValueOperation,
  createTrackTombstoneOperation,
  createRecommendationExclusionOperation,
  createSavedAlbumValueOperation,
  createSavedAlbumTombstoneOperation,
  type MusicLibraryOperation,
  type MusicLibraryOperationMetadata,
} from "../sync/musicLibraryOperation";
import type { PlaylistEntryPositionBounds } from "../sync/playlistEntryOrder";

export interface CompletedMusicLibraryOperationBatch {
  readonly operations: readonly MusicLibraryOperation[];
  readonly deviceState: SyncDeviceState;
}

export class MusicLibraryOperationBatch {
  private readonly operations: MusicLibraryOperation[] = [];
  private deviceState: SyncDeviceState;

  constructor(initialDeviceState: SyncDeviceState) {
    this.deviceState = initialDeviceState;
  }

  addTrack(track: Track): void {
    this.operations.push(createTrackValueOperation(this.nextMetadata(), track));
  }

  deleteTrack(trackId: string): void {
    this.operations.push(createTrackTombstoneOperation(this.nextMetadata(), trackId));
  }

  createPlaylist(playlistId: string, name: string): void {
    this.operations.push(
      createPlaylistKindOperation(
        this.nextMetadata(),
        playlistId,
        "regular",
      ),
      createPlaylistNameOperation(this.nextMetadata(), playlistId, name),
    );
  }

  renamePlaylist(playlistId: string, name: string): void {
    this.operations.push(
      createPlaylistNameOperation(this.nextMetadata(), playlistId, name),
    );
  }

  deletePlaylist(playlistId: string, visibleEntryIds: readonly string[]): void {
    for (const entryId of visibleEntryIds) {
      this.operations.push(
        createPlaylistEntryTombstoneOperation(this.nextMetadata(), entryId),
      );
    }
    this.operations.push(
      createPlaylistTombstoneOperation(this.nextMetadata(), playlistId),
    );
  }

  appendPlaylistEntry(entry: PlaylistEntry): void {
    this.operations.push(
      createPlaylistEntryPlaylistOperation(
        this.nextMetadata(),
        entry.id,
        entry.playlistId,
      ),
      createPlaylistEntryTrackOperation(
        this.nextMetadata(),
        entry.id,
        entry.trackId,
      ),
      createPlaylistEntryAppendPositionOperation(
        this.nextMetadata(),
        entry.id,
      ),
    );
  }

  deletePlaylistEntry(entryId: string): void {
    this.operations.push(
      createPlaylistEntryTombstoneOperation(this.nextMetadata(), entryId),
    );
  }

  movePlaylistEntry(
    entryId: string,
    bounds: PlaylistEntryPositionBounds,
  ): void {
    this.operations.push(
      createPlaylistEntryMovePositionOperation(
        this.nextMetadata(),
        entryId,
        bounds,
      ),
    );
  }

  reindexPlaylistEntries(entryIds: readonly string[]): void {
    entryIds.forEach((entryId, index) => {
      this.operations.push(
        createPlaylistEntryReindexPositionOperation(
          this.nextMetadata(),
          entryId,
          index,
        ),
      );
    });
  }

  blockTrack(trackId: string): void {
    this.operations.push(
      createBlockTrackOperation(this.nextMetadata(), trackId),
    );
  }

  unblockTrack(trackId: string): void {
    this.operations.push(
      createUnblockTrackOperation(this.nextMetadata(), trackId),
    );
  }

  setRecommendationExclusion(exclusion: RecommendationExclusion): void {
    this.operations.push(
      createRecommendationExclusionOperation(this.nextMetadata(), exclusion),
    );
  }

  saveAlbum(album: SavedAlbum): void {
    this.operations.push(
      createSavedAlbumValueOperation(this.nextMetadata(), album),
    );
  }

  removeSavedAlbum(albumId: string): void {
    this.operations.push(
      createSavedAlbumTombstoneOperation(this.nextMetadata(), albumId),
    );
  }

  complete(): CompletedMusicLibraryOperationBatch {
    return {
      operations: [...this.operations],
      deviceState: this.deviceState,
    };
  }

  private nextMetadata(): MusicLibraryOperationMetadata {
    const sequence = Math.max(
      this.deviceState.sequence,
      this.deviceState.versionVector[this.deviceState.deviceId] ?? 0,
    ) + 1;
    const logicalTime = this.deviceState.logicalTime + 1;
    const metadata: MusicLibraryOperationMetadata = {
      operationId: `${this.deviceState.deviceId}-${sequence}`,
      datasetId: this.deviceState.datasetId,
      deviceId: this.deviceState.deviceId,
      sequence,
      logicalTime,
      observedVersionVector: this.deviceState.versionVector,
      occurredAt: new Date().toISOString(),
    };
    this.deviceState = {
      ...this.deviceState,
      sequence,
      logicalTime,
      versionVector: {
        ...this.deviceState.versionVector,
        [this.deviceState.deviceId]: sequence,
      },
    };
    return metadata;
  }
}
