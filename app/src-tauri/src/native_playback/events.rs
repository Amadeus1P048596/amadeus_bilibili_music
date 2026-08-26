use std::time::Duration;

use tauri::{App, AppHandle, Emitter, Manager};

use crate::bilibili::AudioStreamBridgeState;

use super::{
    backend,
    commands::on_main_thread,
    model::{NativePlaybackEvent, NativePlaybackEventKind, NativePlaybackTrackSlot},
    NativePlaybackCommandState,
};

pub const NATIVE_PLAYBACK_EVENT: &str = "amadeus://native-playback/event";
const OBSERVATION_INTERVAL: Duration = Duration::from_millis(50);

pub fn install(app: &mut App) {
    let app_handle = app.handle().clone();
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(OBSERVATION_INTERVAL);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            let operations = app_handle.state::<NativePlaybackCommandState>();
            let _operation = operations.lock().await;
            let _ = reconcile_and_emit(&app_handle).await;
        }
    });
}

pub(crate) async fn reconcile_and_emit(app_handle: &AppHandle) -> Result<(), String> {
    let observation = on_main_thread(app_handle, backend::observe).await?;
    if let Some(stream_session_id) = observation.naturally_advanced_stream_session_id {
        let promoted = app_handle
            .state::<AudioStreamBridgeState>()
            .promote_prepared(&stream_session_id)
            .map_err(|error| format!("failed to promote naturally advanced stream: {error:?}"))?;
        if !promoted {
            let observed_snapshot = observation
                .events
                .last()
                .map(|event| event.snapshot.clone());
            let stopped_snapshot = on_main_thread(app_handle, backend::stop).await.ok();
            if let Some(snapshot) = stopped_snapshot.or(observed_snapshot) {
                let _ = app_handle.emit(
                    NATIVE_PLAYBACK_EVENT,
                    NativePlaybackEvent {
                        kind: NativePlaybackEventKind::Error,
                        slot: NativePlaybackTrackSlot::Current,
                        track_key: snapshot.current_track_key.clone(),
                        stream_session_id: Some(stream_session_id),
                        message: Some("prepared audio stream session is stale".to_owned()),
                        snapshot,
                    },
                );
            }
            return Err("prepared audio stream session is stale".to_owned());
        }
    }
    for event in observation.events {
        let _ = app_handle.emit(NATIVE_PLAYBACK_EVENT, event);
    }
    Ok(())
}
