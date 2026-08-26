pub mod commands;
pub mod events;
pub mod model;

#[derive(Default)]
pub struct NativePlaybackCommandState {
    operations: tokio::sync::Mutex<()>,
}

impl NativePlaybackCommandState {
    pub(crate) async fn lock(&self) -> tokio::sync::MutexGuard<'_, ()> {
        self.operations.lock().await
    }
}

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
use macos as backend;

#[cfg(not(target_os = "macos"))]
mod fallback;
#[cfg(not(target_os = "macos"))]
use fallback as backend;
