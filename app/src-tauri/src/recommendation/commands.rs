use std::path::PathBuf;

use serde_json::Value;
use tauri::{AppHandle, Manager, Runtime, State};

use super::error::RecommendationBehaviorError;
use super::model::{AppendRecommendationBehaviorResult, RecommendationBehaviorLog};
use super::{service, RecommendationBehaviorState};

#[tauri::command]
pub fn recommendation_append_behavior_event<R: Runtime>(
    event: Value,
    app: AppHandle<R>,
    state: State<'_, RecommendationBehaviorState>,
) -> Result<AppendRecommendationBehaviorResult, RecommendationBehaviorError> {
    let _guard = state.lock()?;
    let event = service::parse_behavior_event(event)?;
    service::append_behavior_event(&behavior_root(&app)?, event)
}

#[tauri::command]
pub fn recommendation_read_behavior_events<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, RecommendationBehaviorState>,
) -> Result<RecommendationBehaviorLog, RecommendationBehaviorError> {
    let _guard = state.lock()?;
    service::read_behavior_events(&behavior_root(&app)?)
}

fn behavior_root<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, RecommendationBehaviorError> {
    app.path()
        .app_local_data_dir()
        .map(|directory| directory.join("recommendation"))
        .map_err(|_| RecommendationBehaviorError::AppLocalDataUnavailable {
            message: "the operating system did not provide an app-local data directory".to_owned(),
        })
}
