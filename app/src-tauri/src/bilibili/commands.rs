use std::future::Future;

use tauri::{AppHandle, Emitter, State};

use super::dto::{
    AudioPlaybackInfo, AuthStatus, BackendHealth, BilibiliAccountProfile, CollectionCatalogPage,
    CollectionItemsPage, FavoriteFolderList, FavoriteItemsPage, MusicRankingResult,
    PreparedAudioPlayback, QrLoginPollResult, QrLoginTicket, RelatedVideoCandidates, SearchPage,
    UploaderFollowResult, UploaderSearchItem, UploaderVideosPage, VideoCoinResult,
    VideoContextResult, VideoLikeResult, VideoOwnerResult, VideoPagesResult, VideoSearchItem,
};
use super::error::BilibiliError;
use super::{AudioStreamBridgeState, BilibiliState};
use crate::native_playback::NativePlaybackCommandState;

pub const BILIBILI_AUTH_STATUS_CHANGED_EVENT: &str = "amadeus://bilibili/auth-status-changed";

async fn run_authenticated_api_call<T>(
    state: &BilibiliState,
    app: &AppHandle,
    operation: impl Future<Output = Result<T, BilibiliError>>,
) -> Result<T, BilibiliError> {
    let context = state.authenticated_request_context()?;
    let result = operation.await;
    let error = match result {
        Ok(value) => return Ok(value),
        Err(error) if !error.is_remote_authentication_required() => return Err(error),
        Err(error) => error,
    };

    match state.invalidate_expired_session(context).await {
        Ok(false) => Err(error),
        Ok(true) => {
            emit_auth_status_changed(app, state);
            Err(error)
        }
        Err(credential_error) => {
            if state
                .auth_status()
                .is_ok_and(|status| status.state == super::dto::AuthState::NeedsRelogin)
            {
                emit_auth_status_changed(app, state);
            }
            Err(credential_error)
        }
    }
}

fn emit_auth_status_changed(app: &AppHandle, state: &BilibiliState) {
    if let Ok(status) = state.auth_status() {
        let _ = app.emit(BILIBILI_AUTH_STATUS_CHANGED_EVENT, status);
    }
}

#[tauri::command]
pub fn backend_health() -> BackendHealth {
    BackendHealth {
        status: "ok",
        backend: "Amadeus",
        version: env!("CARGO_PKG_VERSION"),
    }
}

#[tauri::command]
pub async fn bilibili_create_qr_login(
    state: State<'_, BilibiliState>,
) -> Result<QrLoginTicket, BilibiliError> {
    state.create_qr_login().await
}

#[tauri::command]
pub async fn bilibili_poll_qr_login(
    qrcode_key: String,
    state: State<'_, BilibiliState>,
) -> Result<QrLoginPollResult, BilibiliError> {
    state.poll_qr_login(&qrcode_key).await
}

#[tauri::command]
pub fn bilibili_auth_status(state: State<'_, BilibiliState>) -> Result<AuthStatus, BilibiliError> {
    state.auth_status()
}

#[tauri::command]
pub async fn bilibili_logout(state: State<'_, BilibiliState>) -> Result<AuthStatus, BilibiliError> {
    state.logout().await
}

#[tauri::command]
pub async fn bilibili_account_profile(
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<BilibiliAccountProfile, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.current_account_profile()).await
}

#[tauri::command]
pub async fn bilibili_search_videos(
    keyword: String,
    page: u32,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<SearchPage<VideoSearchItem>, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.search_videos(&keyword, page)).await
}

#[tauri::command]
pub async fn bilibili_music_ranking(
    state: State<'_, BilibiliState>,
) -> Result<MusicRankingResult, BilibiliError> {
    state.music_ranking().await
}

#[tauri::command]
pub async fn bilibili_search_uploaders(
    keyword: String,
    page: u32,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<SearchPage<UploaderSearchItem>, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.search_uploaders(&keyword, page)).await
}

#[tauri::command]
pub async fn bilibili_list_uploader_videos(
    uploader_mid: u64,
    page: u32,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<UploaderVideosPage, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.list_uploader_videos(uploader_mid, page)).await
}

#[tauri::command]
pub async fn bilibili_get_video_pages(
    bvid: String,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<VideoPagesResult, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.get_video_pages(&bvid)).await
}

#[tauri::command]
pub async fn bilibili_get_video_owner(
    bvid: String,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<VideoOwnerResult, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.get_video_owner(&bvid)).await
}

#[tauri::command]
pub async fn bilibili_get_video_context(
    bvid: String,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<VideoContextResult, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.get_video_context(&bvid)).await
}

#[tauri::command]
pub async fn bilibili_resolve_audio(
    bvid: String,
    cid: u64,
    state: State<'_, BilibiliState>,
    audio_streams: State<'_, AudioStreamBridgeState>,
    native_operations: State<'_, NativePlaybackCommandState>,
    app: AppHandle,
) -> Result<AudioPlaybackInfo, BilibiliError> {
    let playback =
        run_authenticated_api_call(&state, &app, state.resolve_audio(&bvid, cid)).await?;
    let _operation = native_operations.lock().await;
    audio_streams.publish(playback)
}

#[tauri::command]
pub async fn bilibili_prepare_audio(
    bvid: String,
    cid: u64,
    state: State<'_, BilibiliState>,
    audio_streams: State<'_, AudioStreamBridgeState>,
    native_operations: State<'_, NativePlaybackCommandState>,
    app: AppHandle,
) -> Result<PreparedAudioPlayback, BilibiliError> {
    let playback =
        run_authenticated_api_call(&state, &app, state.resolve_audio(&bvid, cid)).await?;
    let _operation = native_operations.lock().await;
    crate::native_playback::events::reconcile_and_emit(&app)
        .await
        .map_err(|message| BilibiliError::contract("audio_playback", message))?;
    audio_streams.publish_prepared(playback)
}

#[tauri::command]
pub async fn bilibili_promote_prepared_audio(
    session_id: String,
    audio_streams: State<'_, AudioStreamBridgeState>,
    native_operations: State<'_, NativePlaybackCommandState>,
) -> Result<bool, BilibiliError> {
    let _operation = native_operations.lock().await;
    audio_streams.promote_prepared(&session_id)
}

#[tauri::command]
pub async fn bilibili_clear_prepared_audio(
    audio_streams: State<'_, AudioStreamBridgeState>,
    native_operations: State<'_, NativePlaybackCommandState>,
) -> Result<bool, BilibiliError> {
    let _operation = native_operations.lock().await;
    audio_streams.clear_prepared()
}

#[tauri::command]
pub async fn bilibili_set_video_like(
    bvid: String,
    liked: bool,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<VideoLikeResult, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.set_video_like(&bvid, liked)).await
}

#[tauri::command]
pub async fn bilibili_coin_video(
    bvid: String,
    multiply: u8,
    also_like: bool,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<VideoCoinResult, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.coin_video(&bvid, multiply, also_like)).await
}

#[tauri::command]
pub async fn bilibili_set_uploader_follow(
    uploader_mid: u64,
    following: bool,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<UploaderFollowResult, BilibiliError> {
    run_authenticated_api_call(
        &state,
        &app,
        state.set_uploader_follow(uploader_mid, following),
    )
    .await
}

#[tauri::command]
pub async fn bilibili_related_videos(
    seed_bvid: String,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<RelatedVideoCandidates, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.related_videos(&seed_bvid)).await
}

#[tauri::command]
pub async fn bilibili_list_favorite_folders(
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<FavoriteFolderList, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.list_favorite_folders()).await
}

#[tauri::command]
pub async fn bilibili_list_favorite_items(
    media_id: u64,
    page: u32,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<FavoriteItemsPage, BilibiliError> {
    run_authenticated_api_call(&state, &app, state.list_favorite_items(media_id, page)).await
}

#[tauri::command]
pub async fn bilibili_list_uploader_collections(
    uploader_mid: u64,
    page: u32,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<CollectionCatalogPage, BilibiliError> {
    run_authenticated_api_call(
        &state,
        &app,
        state.list_uploader_collections(uploader_mid, page),
    )
    .await
}

#[tauri::command]
pub async fn bilibili_list_collection_items(
    uploader_mid: u64,
    season_id: u64,
    page: u32,
    state: State<'_, BilibiliState>,
    app: AppHandle,
) -> Result<CollectionItemsPage, BilibiliError> {
    run_authenticated_api_call(
        &state,
        &app,
        state.list_collection_items(uploader_mid, season_id, page),
    )
    .await
}
