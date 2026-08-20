pub mod commands;
mod error;
mod model;
mod service;
#[cfg(desktop)]
mod watch;

use std::sync::Mutex;

pub struct StorageState {
    operation_lock: Mutex<()>,
    #[cfg(desktop)]
    watch_state: watch::SyncDirectoryWatchState,
}

impl Default for StorageState {
    fn default() -> Self {
        Self {
            operation_lock: Mutex::new(()),
            #[cfg(desktop)]
            watch_state: watch::SyncDirectoryWatchState::default(),
        }
    }
}

impl StorageState {
    fn lock(&self) -> Result<std::sync::MutexGuard<'_, ()>, error::StorageError> {
        self.operation_lock
            .lock()
            .map_err(|_| error::StorageError::Internal {
                message: "storage operation lock was poisoned".to_owned(),
            })
    }
}
