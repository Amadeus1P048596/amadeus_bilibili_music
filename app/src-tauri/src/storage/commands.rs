use tauri::{AppHandle, Manager, Runtime, State};

use super::error::StorageError;
use super::model::{
    AtomicWriteResult, ManifestDocument, MusicLibraryOpenResult, OperationLogResult,
    OperationRecord, ProtocolFiles, RecoverySnapshotReference, SnapshotDocument,
    SyncDirectoryRecoveryStatus, SyncDirectoryStatus, SyncDirectoryWatchRegistration,
};
use super::{service, StorageState};

#[tauri::command]
pub fn storage_default_music_library_directory<R: Runtime>(
    app: AppHandle<R>,
) -> Result<String, StorageError> {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    {
        let app_data = app
            .path()
            .app_local_data_dir()
            .map_err(|_| StorageError::Internal {
                message: "the application data directory is unavailable".to_owned(),
            })?;
        return Ok(service::default_music_library_directory(&app_data));
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = app;
        Err(StorageError::Internal {
            message: "the default music-library directory is unavailable on this platform"
                .to_owned(),
        })
    }
}

#[tauri::command]
pub fn storage_open_default_music_library<R: Runtime>(
    app: AppHandle<R>,
    candidate_dataset_id: String,
    state: State<'_, StorageState>,
) -> Result<MusicLibraryOpenResult, StorageError> {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    {
        let app_data = app
            .path()
            .app_local_data_dir()
            .map_err(|_| StorageError::Internal {
                message: "the application data directory is unavailable".to_owned(),
            })?;
        let _guard = state.lock()?;
        return service::open_or_initialize_default_music_library(&app_data, &candidate_dataset_id);
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (app, candidate_dataset_id, state);
        Err(StorageError::Internal {
            message: "the default music-library directory is unavailable on this platform"
                .to_owned(),
        })
    }
}

#[tauri::command]
pub fn storage_migrate_music_library_to_default<R: Runtime>(
    app: AppHandle<R>,
    source_directory_path: String,
    expected_dataset_id: String,
    state: State<'_, StorageState>,
) -> Result<MusicLibraryOpenResult, StorageError> {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    {
        let app_data = app
            .path()
            .app_local_data_dir()
            .map_err(|_| StorageError::Internal {
                message: "the application data directory is unavailable".to_owned(),
            })?;
        let _guard = state.lock()?;
        return service::migrate_music_library_to_default(
            &source_directory_path,
            &app_data,
            &expected_dataset_id,
        );
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (app, source_directory_path, expected_dataset_id, state);
        Err(StorageError::Internal {
            message: "music-library migration is unavailable on this platform".to_owned(),
        })
    }
}

#[tauri::command]
pub fn storage_initialize_music_library(
    directory_path: String,
    dataset_id: String,
    state: State<'_, StorageState>,
) -> Result<MusicLibraryOpenResult, StorageError> {
    let _guard = state.lock()?;
    service::initialize_music_library(&directory_path, &dataset_id)
}

#[tauri::command]
pub fn storage_open_music_library(
    directory_path: String,
    expected_dataset_id: String,
    state: State<'_, StorageState>,
) -> Result<MusicLibraryOpenResult, StorageError> {
    let _guard = state.lock()?;
    service::open_music_library(&directory_path, &expected_dataset_id)
}

#[tauri::command]
pub fn storage_initialize_sync_directory(
    directory_path: String,
    dataset_id: String,
    state: State<'_, StorageState>,
) -> Result<SyncDirectoryStatus, StorageError> {
    let _guard = state.lock()?;
    service::initialize_sync_directory(&directory_path, &dataset_id)
}

#[tauri::command]
pub fn storage_validate_sync_directory(
    directory_path: String,
    state: State<'_, StorageState>,
) -> Result<SyncDirectoryStatus, StorageError> {
    let _guard = state.lock()?;
    service::validate_sync_directory(&directory_path)
}

#[tauri::command]
pub fn storage_write_manifest(
    directory_path: String,
    manifest: ManifestDocument,
    state: State<'_, StorageState>,
) -> Result<AtomicWriteResult, StorageError> {
    let _guard = state.lock()?;
    service::write_manifest(&directory_path, manifest)
}

#[tauri::command]
pub fn storage_write_snapshot(
    directory_path: String,
    snapshot: SnapshotDocument,
    state: State<'_, StorageState>,
) -> Result<AtomicWriteResult, StorageError> {
    let _guard = state.lock()?;
    service::write_snapshot(&directory_path, snapshot)
}

#[tauri::command]
pub fn storage_append_operation(
    directory_path: String,
    operation: OperationRecord,
    state: State<'_, StorageState>,
) -> Result<OperationLogResult, StorageError> {
    let _guard = state.lock()?;
    service::append_operation(&directory_path, operation)
}

#[tauri::command]
pub fn storage_read_protocol_files(
    directory_path: String,
    state: State<'_, StorageState>,
) -> Result<ProtocolFiles, StorageError> {
    let _guard = state.lock()?;
    service::read_protocol_files(&directory_path)
}

#[tauri::command]
pub fn storage_inspect_sync_directory_recovery(
    directory_path: String,
    state: State<'_, StorageState>,
) -> Result<SyncDirectoryRecoveryStatus, StorageError> {
    let _guard = state.lock()?;
    service::inspect_sync_directory_recovery(&directory_path)
}

#[tauri::command]
pub fn storage_restore_selected_snapshot(
    directory_path: String,
    selected: RecoverySnapshotReference,
    state: State<'_, StorageState>,
) -> Result<SyncDirectoryRecoveryStatus, StorageError> {
    let _guard = state.lock()?;
    service::restore_selected_snapshot(&directory_path, selected)
}

#[cfg(desktop)]
#[tauri::command]
pub fn storage_start_sync_directory_watch(
    directory_path: String,
    app_handle: AppHandle,
    state: State<'_, StorageState>,
) -> Result<SyncDirectoryWatchRegistration, StorageError> {
    let (directory_path, dataset_id) = {
        let _guard = state.lock()?;
        service::prepare_sync_directory_watch(&directory_path)?
    };
    state
        .watch_state
        .start(directory_path, dataset_id, app_handle)
}

#[cfg(not(desktop))]
#[tauri::command]
pub fn storage_start_sync_directory_watch(
    _directory_path: String,
) -> Result<SyncDirectoryWatchRegistration, StorageError> {
    Err(StorageError::WatchUnavailable)
}

#[cfg(desktop)]
#[tauri::command]
pub fn storage_stop_sync_directory_watch(
    state: State<'_, StorageState>,
) -> Result<(), StorageError> {
    state.watch_state.stop()
}

#[cfg(not(desktop))]
#[tauri::command]
pub fn storage_stop_sync_directory_watch() -> Result<(), StorageError> {
    Err(StorageError::WatchUnavailable)
}
