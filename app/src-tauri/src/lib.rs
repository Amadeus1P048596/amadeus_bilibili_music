mod bilibili;
mod credential;
mod native_playback;
mod recommendation;
mod storage;
#[cfg(desktop)]
mod system_controls;

use bilibili::{commands, AudioStreamBridgeState, BilibiliState};
use native_playback::NativePlaybackCommandState;
use recommendation::RecommendationBehaviorState;
use storage::StorageState;
#[cfg(desktop)]
use system_controls::{
    system_player_configure_menu_bar, system_player_control, system_player_get_state,
    system_player_update_state,
};
use tauri::Manager;

#[cfg(not(desktop))]
#[tauri::command]
fn system_player_update_state(_update: serde_json::Value) -> Result<(), &'static str> {
    Err("system media controls are unavailable on this target")
}

#[cfg(not(desktop))]
#[tauri::command]
fn system_player_get_state() -> Result<(), &'static str> {
    Err("system media controls are unavailable on this target")
}

#[cfg(not(desktop))]
#[tauri::command]
fn system_player_configure_menu_bar(_configuration: serde_json::Value) -> Result<(), &'static str> {
    Err("system media controls are unavailable on this target")
}

#[cfg(not(desktop))]
#[tauri::command]
fn system_player_control(_control: serde_json::Value) -> Result<(), &'static str> {
    Err("system media controls are unavailable on this target")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(BilibiliState::new())
        .manage(NativePlaybackCommandState::default())
        .manage(RecommendationBehaviorState::default())
        .manage(StorageState::default())
        .setup(|app| {
            app.manage(AudioStreamBridgeState::start()?);
            native_playback::events::install(app);

            #[cfg(desktop)]
            system_controls::install(app)?;

            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                app_handle
                    .state::<BilibiliState>()
                    .restore_session_from_vault()
                    .await;
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::backend_health,
            commands::bilibili_create_qr_login,
            commands::bilibili_poll_qr_login,
            commands::bilibili_auth_status,
            commands::bilibili_account_profile,
            commands::bilibili_logout,
            commands::bilibili_search_videos,
            commands::bilibili_music_ranking,
            commands::bilibili_search_uploaders,
            commands::bilibili_list_uploader_videos,
            commands::bilibili_get_video_pages,
            commands::bilibili_get_video_owner,
            commands::bilibili_get_video_context,
            commands::bilibili_resolve_audio,
            commands::bilibili_prepare_audio,
            commands::bilibili_promote_prepared_audio,
            commands::bilibili_clear_prepared_audio,
            native_playback::commands::native_player_capabilities,
            native_playback::commands::native_player_load_current,
            native_playback::commands::native_player_prepare_next,
            native_playback::commands::native_player_advance_prepared,
            native_playback::commands::native_player_clear_prepared,
            native_playback::commands::native_player_play,
            native_playback::commands::native_player_pause,
            native_playback::commands::native_player_seek,
            native_playback::commands::native_player_stop,
            native_playback::commands::native_player_set_volume,
            native_playback::commands::native_player_set_output_policy,
            native_playback::commands::native_player_snapshot,
            commands::bilibili_related_videos,
            commands::bilibili_list_uploader_collections,
            commands::bilibili_list_collection_items,
            recommendation::commands::recommendation_append_behavior_event,
            recommendation::commands::recommendation_read_behavior_events,
            system_player_update_state,
            system_player_get_state,
            system_player_configure_menu_bar,
            system_player_control,
            storage::commands::storage_default_music_library_directory,
            storage::commands::storage_open_default_music_library,
            storage::commands::storage_migrate_music_library_to_default,
            storage::commands::storage_initialize_music_library,
            storage::commands::storage_open_music_library,
            storage::commands::storage_initialize_sync_directory,
            storage::commands::storage_validate_sync_directory,
            storage::commands::storage_write_manifest,
            storage::commands::storage_write_snapshot,
            storage::commands::storage_append_operation,
            storage::commands::storage_read_protocol_files,
            storage::commands::storage_inspect_sync_directory_recovery,
            storage::commands::storage_restore_selected_snapshot,
            storage::commands::storage_start_sync_directory_watch,
            storage::commands::storage_stop_sync_directory_watch,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Amadeus");
}
