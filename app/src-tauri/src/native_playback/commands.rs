use tauri::{AppHandle, State};
use tokio::sync::oneshot;

use crate::bilibili::AudioStreamBridgeState;

use super::{
    backend,
    model::{
        NativeCurrentTrackRequest, NativePlaybackCapabilities, NativePlaybackOutputPolicy,
        NativePlaybackSnapshot, NativePreparedTrackRequest,
    },
    NativePlaybackCommandState,
};

#[tauri::command]
pub fn native_player_capabilities() -> NativePlaybackCapabilities {
    backend::capabilities()
}

#[tauri::command]
pub async fn native_player_load_current(
    request: NativeCurrentTrackRequest,
    app: AppHandle,
    audio_streams: State<'_, AudioStreamBridgeState>,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    validate_current_stream_url(&audio_streams, &request.stream_url)?;
    on_main_thread(&app, move || backend::load_current(request)).await
}

#[tauri::command]
pub async fn native_player_prepare_next(
    request: NativePreparedTrackRequest,
    app: AppHandle,
    audio_streams: State<'_, AudioStreamBridgeState>,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    validate_prepared_stream_url(
        &audio_streams,
        &request.stream_session_id,
        &request.stream_url,
    )?;
    on_main_thread(&app, move || backend::prepare_next(request)).await
}

#[tauri::command]
pub async fn native_player_advance_prepared(
    autoplay: Option<bool>,
    app: AppHandle,
    audio_streams: State<'_, AudioStreamBridgeState>,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    let before = on_main_thread(&app, backend::snapshot).await?;
    let prepared_track_key = before
        .prepared_track_key
        .clone()
        .ok_or_else(|| "native player has no prepared track".to_owned())?;
    let session_id = before
        .prepared_stream_session_id
        .as_deref()
        .ok_or_else(|| "native player has no prepared stream session".to_owned())?;
    if !audio_streams
        .is_prepared_session(session_id)
        .map_err(|error| format!("failed to validate prepared audio stream: {error:?}"))?
    {
        return Err("prepared audio stream session is stale".to_owned());
    }
    super::events::reconcile_and_emit(&app).await?;
    let reconciled = on_main_thread(&app, backend::snapshot).await?;
    if reconciled.current_track_key.as_deref() == Some(prepared_track_key.as_str())
        && reconciled.prepared_track_key.is_none()
    {
        return Ok(reconciled);
    }
    let advanced = on_main_thread(&app, move || {
        backend::advance_to_prepared(autoplay.unwrap_or(true))
    })
    .await?;
    if !audio_streams
        .promote_prepared(&advanced.stream_session_id)
        .map_err(|error| format!("failed to promote prepared audio stream: {error:?}"))?
    {
        return Err("prepared audio stream session is stale".to_owned());
    }
    Ok(advanced.snapshot)
}

#[tauri::command]
pub async fn native_player_clear_prepared(
    app: AppHandle,
    audio_streams: State<'_, AudioStreamBridgeState>,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    let snapshot = on_main_thread(&app, backend::clear_prepared).await?;
    audio_streams
        .clear_prepared()
        .map_err(|error| format!("failed to clear prepared audio stream: {error:?}"))?;
    Ok(snapshot)
}

#[tauri::command]
pub async fn native_player_play(
    app: AppHandle,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    on_main_thread(&app, backend::play).await
}

#[tauri::command]
pub async fn native_player_pause(
    app: AppHandle,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    on_main_thread(&app, backend::pause).await
}

#[tauri::command]
pub async fn native_player_seek(
    seconds: f64,
    app: AppHandle,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    on_main_thread(&app, move || backend::seek(seconds)).await
}

#[tauri::command]
pub async fn native_player_stop(
    app: AppHandle,
    audio_streams: State<'_, AudioStreamBridgeState>,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    let snapshot = on_main_thread(&app, backend::stop).await?;
    audio_streams
        .clear_all()
        .map_err(|error| format!("failed to clear native audio streams: {error:?}"))?;
    Ok(snapshot)
}

#[tauri::command]
pub async fn native_player_set_volume(
    volume: f32,
    app: AppHandle,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    on_main_thread(&app, move || backend::set_volume(volume)).await
}

#[tauri::command]
pub async fn native_player_set_output_policy(
    policy: NativePlaybackOutputPolicy,
    app: AppHandle,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    on_main_thread(&app, move || backend::set_output_policy(policy)).await
}

#[tauri::command]
pub async fn native_player_snapshot(
    app: AppHandle,
    operations: State<'_, NativePlaybackCommandState>,
) -> Result<NativePlaybackSnapshot, String> {
    let _operation = operations.lock().await;
    on_main_thread(&app, backend::snapshot).await
}

fn validate_current_stream_url(
    audio_streams: &AudioStreamBridgeState,
    stream_url: &str,
) -> Result<(), String> {
    if audio_streams
        .is_current_local_stream_url(stream_url)
        .map_err(|error| format!("failed to validate current stream URL: {error:?}"))?
    {
        Ok(())
    } else {
        Err("native playback current item requires a current loopback stream URL".to_owned())
    }
}

fn validate_prepared_stream_url(
    audio_streams: &AudioStreamBridgeState,
    stream_session_id: &str,
    stream_url: &str,
) -> Result<(), String> {
    if audio_streams
        .prepared_session_matches_url(stream_session_id, stream_url)
        .map_err(|error| format!("failed to validate prepared stream URL: {error:?}"))?
    {
        Ok(())
    } else {
        Err("native playback prepared item does not match its loopback session".to_owned())
    }
}

pub(crate) async fn on_main_thread<T: Send + 'static>(
    app: &AppHandle,
    operation: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let (sender, receiver) = oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = sender.send(operation());
    })
    .map_err(|error| format!("failed to schedule native playback: {error}"))?;
    receiver
        .await
        .map_err(|_| "native playback main-thread response was dropped".to_owned())?
}
