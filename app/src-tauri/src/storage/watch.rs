use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

use super::error::StorageError;
use super::model::SyncDirectoryWatchRegistration;

pub const SYNC_PROTOCOL_CHANGED_EVENT: &str = "amadeus://storage/sync-protocol-changed";

const MANIFEST_FILE: &str = "manifest.json";
const SNAPSHOTS_DIRECTORY: &str = "snapshots";
const OPERATIONS_DIRECTORY: &str = "operations";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncProtocolChangedEvent {
    watch_id: String,
    dataset_id: String,
    kind: &'static str,
}

struct ActiveSyncDirectoryWatch {
    _watcher: RecommendedWatcher,
}

struct WatchSlot {
    next_sequence: u64,
    active: Option<ActiveSyncDirectoryWatch>,
}

pub struct SyncDirectoryWatchState {
    slot: Mutex<WatchSlot>,
    active_sequence: Arc<AtomicU64>,
}

impl Default for SyncDirectoryWatchState {
    fn default() -> Self {
        Self {
            slot: Mutex::new(WatchSlot {
                next_sequence: 1,
                active: None,
            }),
            active_sequence: Arc::new(AtomicU64::new(0)),
        }
    }
}

impl SyncDirectoryWatchState {
    pub fn start(
        &self,
        directory_path: String,
        dataset_id: String,
        app_handle: AppHandle,
    ) -> Result<SyncDirectoryWatchRegistration, StorageError> {
        let mut slot = self.lock_slot()?;
        let sequence = slot.next_sequence;
        slot.next_sequence =
            slot.next_sequence
                .checked_add(1)
                .ok_or_else(|| StorageError::WatchFailed {
                    operation: "allocate_watch_id",
                    message: "sync directory watch id space was exhausted".to_owned(),
                })?;

        let registration = SyncDirectoryWatchRegistration {
            watch_id: format!("watch-{sequence}"),
            dataset_id,
        };
        let watched_root = PathBuf::from(directory_path);
        let callback_root = watched_root.clone();
        let callback_registration = registration.clone();
        let callback_sequence = Arc::clone(&self.active_sequence);
        let mut watcher = RecommendedWatcher::new(
            move |result: notify::Result<Event>| {
                let Ok(event) = result else {
                    return;
                };
                if callback_sequence.load(Ordering::Acquire) != sequence
                    || !is_protocol_change(&callback_root, &event.kind, &event.paths)
                {
                    return;
                }
                let _ = app_handle.emit(
                    SYNC_PROTOCOL_CHANGED_EVENT,
                    SyncProtocolChangedEvent {
                        watch_id: callback_registration.watch_id.clone(),
                        dataset_id: callback_registration.dataset_id.clone(),
                        kind: "protocol_changed",
                    },
                );
            },
            Config::default().with_follow_symlinks(false),
        )
        .map_err(|error| StorageError::WatchFailed {
            operation: "create_watcher",
            message: error.to_string(),
        })?;
        watcher
            .watch(&watched_root, RecursiveMode::Recursive)
            .map_err(|error| StorageError::WatchFailed {
                operation: "watch_directory",
                message: error.to_string(),
            })?;

        self.active_sequence.store(sequence, Ordering::Release);
        let previous = slot
            .active
            .replace(ActiveSyncDirectoryWatch { _watcher: watcher });
        drop(slot);
        drop(previous);
        Ok(registration)
    }

    pub fn stop(&self) -> Result<(), StorageError> {
        let mut slot = self.lock_slot()?;
        self.active_sequence.store(0, Ordering::Release);
        let active = slot.active.take();
        drop(slot);
        drop(active);
        Ok(())
    }

    fn lock_slot(&self) -> Result<std::sync::MutexGuard<'_, WatchSlot>, StorageError> {
        self.slot.lock().map_err(|_| StorageError::WatchFailed {
            operation: "lock_watcher_state",
            message: "sync directory watcher state lock was poisoned".to_owned(),
        })
    }
}

impl Drop for SyncDirectoryWatchState {
    fn drop(&mut self) {
        self.active_sequence.store(0, Ordering::Release);
        if let Ok(slot) = self.slot.get_mut() {
            slot.active.take();
        }
    }
}

fn is_protocol_change(root: &Path, kind: &EventKind, paths: &[PathBuf]) -> bool {
    if !matches!(
        kind,
        EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)
    ) {
        return false;
    }
    paths.iter().any(|path| is_protocol_path(root, path))
}

fn is_protocol_path(root: &Path, path: &Path) -> bool {
    let Ok(relative) = path.strip_prefix(root) else {
        return false;
    };
    if relative == Path::new(MANIFEST_FILE)
        || relative == Path::new(SNAPSHOTS_DIRECTORY)
        || relative == Path::new(OPERATIONS_DIRECTORY)
    {
        return true;
    }

    let file_name = relative.file_name().and_then(|value| value.to_str());
    if relative.starts_with(Path::new(SNAPSHOTS_DIRECTORY)) {
        return file_name.is_some_and(|file_name| {
            file_name.starts_with("snapshot-") && file_name.ends_with(".json")
        });
    }
    relative.starts_with(Path::new(OPERATIONS_DIRECTORY))
        && file_name.is_some_and(|file_name| file_name.ends_with(".jsonl"))
}

#[cfg(test)]
mod tests {
    use notify::event::{CreateKind, ModifyKind, RemoveKind, RenameMode};
    use serde_json::json;

    use super::*;

    #[test]
    fn accepts_protocol_file_changes_and_atomic_renames() {
        let root = Path::new("/sync");
        assert!(is_protocol_change(
            root,
            &EventKind::Create(CreateKind::File),
            &[root.join("operations/device-a.jsonl")],
        ));
        assert!(is_protocol_change(
            root,
            &EventKind::Modify(ModifyKind::Name(RenameMode::Both)),
            &[root.join(".tmpabcdef"), root.join("manifest.json"),],
        ));
        assert!(is_protocol_change(
            root,
            &EventKind::Remove(RemoveKind::Folder),
            &[root.join("snapshots")],
        ));
    }

    #[test]
    fn ignores_access_events_temporary_files_and_unrelated_paths() {
        let root = Path::new("/sync");
        assert!(!is_protocol_change(
            root,
            &EventKind::Create(CreateKind::File),
            &[root.join("operations/.tmpabcdef")],
        ));
        assert!(!is_protocol_change(
            root,
            &EventKind::Create(CreateKind::File),
            &[root.join("cover.png")],
        ));
        assert!(!is_protocol_change(
            root,
            &EventKind::Access(notify::event::AccessKind::Any),
            &[root.join("manifest.json")],
        ));
    }

    #[test]
    fn event_payload_contains_no_path_or_file_content() {
        let value = serde_json::to_value(SyncProtocolChangedEvent {
            watch_id: "watch-1".to_owned(),
            dataset_id: "dataset-a".to_owned(),
            kind: "protocol_changed",
        })
        .unwrap();
        assert_eq!(
            value,
            json!({
                "watchId": "watch-1",
                "datasetId": "dataset-a",
                "kind": "protocol_changed",
            }),
        );
    }
}
