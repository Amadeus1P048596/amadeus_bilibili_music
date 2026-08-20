pub mod commands;
mod error;
mod model;
mod service;

use std::sync::Mutex;

#[derive(Default)]
pub struct RecommendationBehaviorState {
    operation_lock: Mutex<()>,
}

impl RecommendationBehaviorState {
    fn lock(&self) -> Result<std::sync::MutexGuard<'_, ()>, error::RecommendationBehaviorError> {
        self.operation_lock
            .lock()
            .map_err(|_| error::RecommendationBehaviorError::Internal {
                message: "recommendation behavior lock was poisoned".to_owned(),
            })
    }
}
