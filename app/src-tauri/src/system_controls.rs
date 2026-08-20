use std::{
    ffi::{c_char, c_void, CString},
    sync::{Mutex, MutexGuard},
    time::Duration,
};

use serde::{Deserialize, Serialize};
#[cfg(not(target_os = "macos"))]
use tauri::{
    menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
    PhysicalPosition, Rect, Wry,
};
use tauri::{
    App, AppHandle, Emitter, LogicalPosition, Manager, Position, Runtime, State, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

#[cfg(target_os = "macos")]
use souvlaki::{MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, PlatformConfig};

pub const SYSTEM_PLAYER_CONTROL_EVENT: &str = "amadeus://player/system-control";
pub const SYSTEM_PLAYER_STATE_EVENT: &str = "amadeus://player/state-updated";

const MAIN_WINDOW_LABEL: &str = "main";
#[cfg(not(target_os = "macos"))]
const TRAY_ID: &str = "amadeus-player";
const MINI_PLAYER_WINDOW_LABEL: &str = "mini-player";
#[cfg(not(target_os = "macos"))]
const TOGGLE_WINDOW_MENU_ID: &str = "amadeus.tray.toggle-window";
#[cfg(not(target_os = "macos"))]
const PREVIOUS_MENU_ID: &str = "amadeus.tray.previous";
#[cfg(not(target_os = "macos"))]
const TOGGLE_PLAYBACK_MENU_ID: &str = "amadeus.tray.toggle-playback";
#[cfg(not(target_os = "macos"))]
const NEXT_MENU_ID: &str = "amadeus.tray.next";
#[cfg(not(target_os = "macos"))]
const EXIT_MENU_ID: &str = "amadeus.tray.exit";
const MAX_TEXT_BYTES: usize = 512;
const MAX_JAVASCRIPT_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
const MINI_PLAYER_WIDTH: f64 = 340.0;
const MINI_PLAYER_HEIGHT: f64 = 128.0;

#[cfg(not(target_os = "macos"))]
const MENU_BAR_TEMPLATE_ICON: tauri::image::Image<'static> =
    tauri::include_image!("./icons/menubar-template.png");

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SystemPlayerControl {
    Previous,
    Play,
    Pause,
    TogglePlayback,
    Next,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
pub struct SystemPlayerControlEvent {
    pub control: SystemPlayerControl,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[cfg(not(target_os = "macos"))]
enum TrayMenuAction {
    ToggleWindow,
    Player(SystemPlayerControl),
    Exit,
    Ignore,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SystemPlaybackState {
    Stopped,
    Paused,
    Playing,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SystemNowPlayingMetadata {
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration_millis: Option<u64>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SystemPlayerStateUpdate {
    pub metadata: Option<SystemNowPlayingMetadata>,
    pub playback_state: SystemPlaybackState,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
pub struct SystemPlayerUpdateReceipt {
    pub updated: bool,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SystemMenuBarPlayerMode {
    Popover,
    Resident,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SystemMenuBarPlayerConfiguration {
    pub mode: SystemMenuBarPlayerMode,
    pub reduce_motion: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
pub struct SystemPlayerControlReceipt {
    pub emitted: bool,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SystemMediaControlsError {
    CapabilityUnavailable,
    InvalidUpdate {
        field: &'static str,
        message: &'static str,
    },
    NativeUpdateFailed {
        operation: &'static str,
    },
    Internal {
        message: &'static str,
    },
}

pub struct SystemMediaControlsState {
    backend: Mutex<SystemMediaBackend>,
    latest_update: Mutex<SystemPlayerStateUpdate>,
    menu_bar: Mutex<MenuBarPresentationState>,
    menu_bar_backend: MenuBarBackend,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct MenuBarPresentationState {
    mode: SystemMenuBarPlayerMode,
    reduce_motion: bool,
}

impl Default for MenuBarPresentationState {
    fn default() -> Self {
        Self {
            mode: SystemMenuBarPlayerMode::Popover,
            reduce_motion: false,
        }
    }
}

enum MenuBarBackend {
    #[cfg(target_os = "macos")]
    MacOs(NativeMacMenuBar),
    #[cfg(not(target_os = "macos"))]
    Tauri(TrayIcon<Wry>),
}

enum SystemMediaBackend {
    #[cfg(target_os = "macos")]
    MacOs(MediaControls),
    Unavailable,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum NativeSystemControlEvent {
    Play,
    Pause,
    Toggle,
    Next,
    Previous,
    Unsupported,
}

pub fn install(app: &mut App) -> tauri::Result<()> {
    let menu_bar_backend = install_menu_bar(app)?;
    let backend = create_system_media_backend(app.handle().clone());
    app.manage(SystemMediaControlsState {
        backend: Mutex::new(backend),
        latest_update: Mutex::new(SystemPlayerStateUpdate {
            metadata: None,
            playback_state: SystemPlaybackState::Stopped,
        }),
        menu_bar: Mutex::new(MenuBarPresentationState::default()),
        menu_bar_backend,
    });
    Ok(())
}

fn install_menu_bar(app: &mut App) -> tauri::Result<MenuBarBackend> {
    #[cfg(target_os = "macos")]
    {
        return NativeMacMenuBar::new(app.handle().clone()).map(MenuBarBackend::MacOs);
    }
    #[cfg(not(target_os = "macos"))]
    {
        install_tray(app).map(MenuBarBackend::Tauri)
    }
}

#[cfg(target_os = "macos")]
struct NativeMacMenuBar {
    handle: usize,
    callback_context: usize,
    app_handle: AppHandle,
}

#[cfg(target_os = "macos")]
unsafe impl Send for NativeMacMenuBar {}
#[cfg(target_os = "macos")]
unsafe impl Sync for NativeMacMenuBar {}

#[cfg(target_os = "macos")]
impl NativeMacMenuBar {
    fn new(app_handle: AppHandle) -> tauri::Result<Self> {
        let callback_context = Box::into_raw(Box::new(app_handle)) as usize;
        let icon = include_bytes!("../icons/menubar-template.png");
        let handle = unsafe {
            amadeus_menu_bar_create(
                icon.as_ptr(),
                icon.len(),
                native_menu_bar_callback,
                callback_context as *mut c_void,
            )
        } as usize;
        if handle == 0 {
            unsafe {
                drop(Box::from_raw(callback_context as *mut AppHandle));
            }
            return Err(tauri::Error::AssetNotFound(
                "native macOS menu bar player".to_owned(),
            ));
        }
        Ok(Self {
            handle,
            callback_context,
            app_handle: unsafe { &*(callback_context as *const AppHandle) }.clone(),
        })
    }

    fn configure(
        &self,
        configuration: MenuBarPresentationState,
    ) -> Result<(), SystemMediaControlsError> {
        let handle = self.handle;
        self.app_handle
            .run_on_main_thread(move || unsafe {
                amadeus_menu_bar_configure(
                    handle as *mut c_void,
                    configuration.mode == SystemMenuBarPlayerMode::Resident,
                    configuration.reduce_motion,
                );
            })
            .map_err(|_| SystemMediaControlsError::NativeUpdateFailed {
                operation: "configure_native_menu_bar",
            })
    }

    fn update(
        &self,
        update: &SystemPlayerStateUpdate,
        reduce_motion: bool,
    ) -> Result<(), SystemMediaControlsError> {
        let title = update
            .metadata
            .as_ref()
            .map(|metadata| format!("{} - {}", metadata.title, metadata.artist))
            .unwrap_or_else(|| "Amadeus".to_owned())
            .replace('\0', "");
        let title = CString::new(title).expect("interior nulls were removed");
        let playback_state = match update.playback_state {
            SystemPlaybackState::Stopped => 0,
            SystemPlaybackState::Paused => 1,
            SystemPlaybackState::Playing => 2,
        };
        let handle = self.handle;
        self.app_handle
            .run_on_main_thread(move || unsafe {
                amadeus_menu_bar_update(
                    handle as *mut c_void,
                    title.as_ptr(),
                    playback_state,
                    reduce_motion,
                );
            })
            .map_err(|_| SystemMediaControlsError::NativeUpdateFailed {
                operation: "update_native_menu_bar",
            })
    }
}

#[cfg(target_os = "macos")]
impl Drop for NativeMacMenuBar {
    fn drop(&mut self) {
        let handle = self.handle;
        let callback_context = unsafe { Box::from_raw(self.callback_context as *mut AppHandle) };
        let _ = self.app_handle.run_on_main_thread(move || {
            unsafe {
                amadeus_menu_bar_destroy(handle as *mut c_void);
            }
            drop(callback_context);
        });
    }
}

#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn amadeus_menu_bar_create(
        icon_bytes: *const u8,
        icon_length: usize,
        callback: extern "C" fn(i32, *mut c_void, f64, f64, f64, f64),
        context: *mut c_void,
    ) -> *mut c_void;
    fn amadeus_menu_bar_destroy(handle: *mut c_void);
    fn amadeus_menu_bar_configure(handle: *mut c_void, resident: bool, reduce_motion: bool);
    fn amadeus_menu_bar_update(
        handle: *mut c_void,
        title: *const c_char,
        playback_state: i32,
        reduce_motion: bool,
    );
}

#[cfg(target_os = "macos")]
extern "C" fn native_menu_bar_callback(
    action: i32,
    context: *mut c_void,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) {
    if context.is_null() {
        return;
    }
    let app_handle = unsafe { &*(context as *const AppHandle) };
    match action {
        0 => emit_system_player_control(app_handle, SystemPlayerControl::Previous),
        1 => emit_system_player_control(app_handle, SystemPlayerControl::TogglePlayback),
        2 => emit_system_player_control(app_handle, SystemPlayerControl::Next),
        3 => {
            let _ = toggle_mini_player_at_logical_rect(app_handle, x, y, width, height);
        }
        4 => toggle_main_window(app_handle),
        5 => app_handle.exit(0),
        _ => {}
    }
}

#[cfg(not(target_os = "macos"))]
fn install_tray(app: &mut App) -> tauri::Result<TrayIcon<Wry>> {
    let menu = MenuBuilder::new(app)
        .text(TOGGLE_WINDOW_MENU_ID, "显示/隐藏主窗口")
        .separator()
        .text(PREVIOUS_MENU_ID, "上一首")
        .text(TOGGLE_PLAYBACK_MENU_ID, "播放/暂停")
        .text(NEXT_MENU_ID, "下一首")
        .separator()
        .text(EXIT_MENU_ID, "退出 Amadeus")
        .build()?;
    TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .icon(MENU_BAR_TEMPLATE_ICON)
        .icon_as_template(true)
        .tooltip("Amadeus")
        .on_menu_event(|app_handle, event| {
            handle_tray_menu_action(app_handle, action_for_menu_id(event.id().as_ref()));
        })
        .on_tray_icon_event(handle_tray_icon_event)
        .build(app)
}

#[cfg(not(target_os = "macos"))]
fn handle_tray_icon_event(tray: &TrayIcon<Wry>, event: TrayIconEvent) {
    match event {
        TrayIconEvent::Click {
            rect,
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        } => {
            let _ = toggle_mini_player(tray.app_handle(), rect);
        }
        _ => {}
    }
}

fn refresh_menu_bar_presentation(
    state: &SystemMediaControlsState,
) -> Result<(), SystemMediaControlsError> {
    let menu_bar = *state
        .menu_bar
        .lock()
        .map_err(|_| SystemMediaControlsError::Internal {
            message: "menu bar player state lock was poisoned",
        })?;
    let update = state
        .latest_update
        .lock()
        .map_err(|_| SystemMediaControlsError::Internal {
            message: "system player state lock was poisoned",
        })?
        .clone();
    apply_menu_bar_presentation(&state.menu_bar_backend, menu_bar, &update)
}

fn apply_menu_bar_presentation(
    backend: &MenuBarBackend,
    menu_bar: MenuBarPresentationState,
    update: &SystemPlayerStateUpdate,
) -> Result<(), SystemMediaControlsError> {
    match backend {
        #[cfg(target_os = "macos")]
        MenuBarBackend::MacOs(native) => {
            native.configure(menu_bar)?;
            native.update(update, menu_bar.reduce_motion)?;
        }
        #[cfg(not(target_os = "macos"))]
        MenuBarBackend::Tauri(tray) => {
            tray.set_title::<String>(None).map_err(|_| {
                SystemMediaControlsError::NativeUpdateFailed {
                    operation: "clear_menu_bar_title",
                }
            })?;
            tray.set_icon_with_as_template(Some(MENU_BAR_TEMPLATE_ICON), true)
                .map_err(|_| SystemMediaControlsError::NativeUpdateFailed {
                    operation: "set_menu_bar_icon",
                })?;
        }
    }
    Ok(())
}

#[cfg(not(target_os = "macos"))]
fn toggle_mini_player(app_handle: &AppHandle, tray_rect: Rect) -> tauri::Result<()> {
    let window = mini_player_window(app_handle)?;
    if hide_visible_mini_player(&window)? {
        return Ok(());
    }
    let size = window.outer_size()?;
    let scale_factor = window.scale_factor()?;
    let tray_position = tray_rect.position.to_physical::<f64>(scale_factor);
    let tray_size = tray_rect.size.to_physical::<f64>(scale_factor);
    let x = (tray_position.x + tray_size.width - f64::from(size.width)).round() as i32;
    let y = (tray_position.y + tray_size.height).round() as i32;
    window.set_position(Position::Physical(PhysicalPosition::new(x, y)))?;
    window.show()?;
    window.set_focus()?;
    Ok(())
}

#[cfg(target_os = "macos")]
fn toggle_mini_player_at_logical_rect(
    app_handle: &AppHandle,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> tauri::Result<()> {
    let window = mini_player_window(app_handle)?;
    if hide_visible_mini_player(&window)? {
        return Ok(());
    }
    let scale_factor = window.scale_factor()?;
    let size = window.outer_size()?.to_logical::<f64>(scale_factor);
    window.set_position(Position::Logical(LogicalPosition::new(
        x + width - size.width,
        y + height,
    )))?;
    window.show()?;
    window.set_focus()?;
    Ok(())
}

fn mini_player_window(app_handle: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(window) = app_handle.get_webview_window(MINI_PLAYER_WINDOW_LABEL) {
        return Ok(window);
    }
    let window = WebviewWindowBuilder::new(
        app_handle,
        MINI_PLAYER_WINDOW_LABEL,
        WebviewUrl::App("mini-player.html".into()),
    )
    .title("Amadeus 迷你播放器")
    .inner_size(MINI_PLAYER_WIDTH, MINI_PLAYER_HEIGHT)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .closable(false)
    .decorations(false)
    .shadow(true)
    .always_on_top(true)
    .visible_on_all_workspaces(true)
    .skip_taskbar(true)
    .focused(true)
    .visible(false)
    .build()?;
    let window_for_event = window.clone();
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Focused(false)) {
            let _ = window_for_event.hide();
        }
    });
    Ok(window)
}

fn hide_visible_mini_player(window: &WebviewWindow) -> tauri::Result<bool> {
    if window.is_visible()? {
        window.hide()?;
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
pub fn system_player_update_state(
    update: SystemPlayerStateUpdate,
    state: State<'_, SystemMediaControlsState>,
    app_handle: AppHandle,
) -> Result<SystemPlayerUpdateReceipt, SystemMediaControlsError> {
    validate_state_update(&update)?;
    {
        let mut latest_update =
            state
                .latest_update
                .lock()
                .map_err(|_| SystemMediaControlsError::Internal {
                    message: "system player state lock was poisoned",
                })?;
        *latest_update = update.clone();
    }
    refresh_menu_bar_presentation(&state)?;
    let _ = app_handle.emit(SYSTEM_PLAYER_STATE_EVENT, &update);
    let mut backend = state
        .backend
        .lock()
        .map_err(|_| SystemMediaControlsError::Internal {
            message: "system media controls lock was poisoned",
        })?;
    update_native_system_media(&mut backend, &update)?;
    Ok(SystemPlayerUpdateReceipt { updated: true })
}

#[tauri::command]
pub fn system_player_get_state(
    state: State<'_, SystemMediaControlsState>,
) -> Result<SystemPlayerStateUpdate, SystemMediaControlsError> {
    state
        .latest_update
        .lock()
        .map(|update| update.clone())
        .map_err(|_| SystemMediaControlsError::Internal {
            message: "system player state lock was poisoned",
        })
}

#[tauri::command]
pub fn system_player_configure_menu_bar(
    configuration: SystemMenuBarPlayerConfiguration,
    state: State<'_, SystemMediaControlsState>,
) -> Result<SystemPlayerUpdateReceipt, SystemMediaControlsError> {
    #[cfg(not(target_os = "macos"))]
    if configuration.mode == SystemMenuBarPlayerMode::Resident {
        return Err(SystemMediaControlsError::CapabilityUnavailable);
    }
    {
        let mut menu_bar =
            state
                .menu_bar
                .lock()
                .map_err(|_| SystemMediaControlsError::Internal {
                    message: "menu bar player state lock was poisoned",
                })?;
        menu_bar.mode = configuration.mode;
        menu_bar.reduce_motion = configuration.reduce_motion;
    }
    refresh_menu_bar_presentation(&state)?;
    Ok(SystemPlayerUpdateReceipt { updated: true })
}

#[tauri::command]
pub fn system_player_control(
    control: SystemPlayerControl,
    app_handle: AppHandle,
) -> SystemPlayerControlReceipt {
    emit_system_player_control(&app_handle, control);
    SystemPlayerControlReceipt { emitted: true }
}

#[cfg(not(target_os = "macos"))]
fn action_for_menu_id(menu_id: &str) -> TrayMenuAction {
    match menu_id {
        TOGGLE_WINDOW_MENU_ID => TrayMenuAction::ToggleWindow,
        PREVIOUS_MENU_ID => TrayMenuAction::Player(SystemPlayerControl::Previous),
        TOGGLE_PLAYBACK_MENU_ID => TrayMenuAction::Player(SystemPlayerControl::TogglePlayback),
        NEXT_MENU_ID => TrayMenuAction::Player(SystemPlayerControl::Next),
        EXIT_MENU_ID => TrayMenuAction::Exit,
        _ => TrayMenuAction::Ignore,
    }
}

#[cfg(not(target_os = "macos"))]
fn handle_tray_menu_action<R: Runtime>(app_handle: &AppHandle<R>, action: TrayMenuAction) {
    match action {
        TrayMenuAction::ToggleWindow => toggle_main_window(app_handle),
        TrayMenuAction::Player(control) => emit_system_player_control(app_handle, control),
        TrayMenuAction::Exit => app_handle.exit(0),
        TrayMenuAction::Ignore => {}
    }
}

fn emit_system_player_control<R: Runtime>(app_handle: &AppHandle<R>, control: SystemPlayerControl) {
    let _ = app_handle.emit(
        SYSTEM_PLAYER_CONTROL_EVENT,
        SystemPlayerControlEvent { control },
    );
}

fn player_control_for_native_event(event: NativeSystemControlEvent) -> Option<SystemPlayerControl> {
    match event {
        NativeSystemControlEvent::Play => Some(SystemPlayerControl::Play),
        NativeSystemControlEvent::Pause => Some(SystemPlayerControl::Pause),
        NativeSystemControlEvent::Toggle => Some(SystemPlayerControl::TogglePlayback),
        NativeSystemControlEvent::Next => Some(SystemPlayerControl::Next),
        NativeSystemControlEvent::Previous => Some(SystemPlayerControl::Previous),
        NativeSystemControlEvent::Unsupported => None,
    }
}

fn validate_state_update(update: &SystemPlayerStateUpdate) -> Result<(), SystemMediaControlsError> {
    let Some(metadata) = &update.metadata else {
        return Ok(());
    };
    validate_text(&metadata.title, "metadata.title")?;
    validate_text(&metadata.artist, "metadata.artist")?;
    if let Some(album) = &metadata.album {
        validate_text(album, "metadata.album")?;
    }
    if metadata
        .duration_millis
        .is_some_and(|duration| duration > MAX_JAVASCRIPT_SAFE_INTEGER)
    {
        return Err(SystemMediaControlsError::InvalidUpdate {
            field: "metadata.durationMillis",
            message: "must be an unsigned JavaScript-safe integer",
        });
    }
    Ok(())
}

fn validate_text(value: &str, field: &'static str) -> Result<(), SystemMediaControlsError> {
    if value.trim().is_empty() || value.len() > MAX_TEXT_BYTES {
        return Err(SystemMediaControlsError::InvalidUpdate {
            field,
            message: "must be non-empty and at most 512 bytes",
        });
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn create_system_media_backend<R: Runtime>(app_handle: AppHandle<R>) -> SystemMediaBackend {
    let config = PlatformConfig {
        dbus_name: "amadeus",
        display_name: "Amadeus",
        hwnd: None,
    };
    let Ok(mut controls) = MediaControls::new(config) else {
        return SystemMediaBackend::Unavailable;
    };
    if controls
        .attach(move |event| {
            let normalized = match event {
                MediaControlEvent::Play => NativeSystemControlEvent::Play,
                MediaControlEvent::Pause => NativeSystemControlEvent::Pause,
                MediaControlEvent::Toggle => NativeSystemControlEvent::Toggle,
                MediaControlEvent::Next => NativeSystemControlEvent::Next,
                MediaControlEvent::Previous => NativeSystemControlEvent::Previous,
                // Position, seek and every unmodeled command are intentionally
                // not forwarded: the frontend port has no seek contract.
                _ => NativeSystemControlEvent::Unsupported,
            };
            if let Some(control) = player_control_for_native_event(normalized) {
                emit_system_player_control(&app_handle, control);
            }
        })
        .is_err()
    {
        return SystemMediaBackend::Unavailable;
    }
    SystemMediaBackend::MacOs(controls)
}

#[cfg(not(target_os = "macos"))]
fn create_system_media_backend<R: Runtime>(_app_handle: AppHandle<R>) -> SystemMediaBackend {
    SystemMediaBackend::Unavailable
}

#[cfg(target_os = "macos")]
fn update_native_system_media(
    backend: &mut MutexGuard<'_, SystemMediaBackend>,
    update: &SystemPlayerStateUpdate,
) -> Result<(), SystemMediaControlsError> {
    let SystemMediaBackend::MacOs(controls) = &mut **backend else {
        return Err(SystemMediaControlsError::CapabilityUnavailable);
    };
    if let Some(metadata) = &update.metadata {
        controls
            .set_metadata(MediaMetadata {
                title: Some(&metadata.title),
                artist: Some(&metadata.artist),
                album: metadata.album.as_deref(),
                duration: metadata.duration_millis.map(Duration::from_millis),
                cover_url: None,
            })
            .map_err(|_| SystemMediaControlsError::NativeUpdateFailed {
                operation: "set_metadata",
            })?;
    }
    let playback = match update.playback_state {
        SystemPlaybackState::Stopped => MediaPlayback::Stopped,
        SystemPlaybackState::Paused => MediaPlayback::Paused { progress: None },
        SystemPlaybackState::Playing => MediaPlayback::Playing { progress: None },
    };
    controls
        .set_playback(playback)
        .map_err(|_| SystemMediaControlsError::NativeUpdateFailed {
            operation: "set_playback",
        })
}

#[cfg(not(target_os = "macos"))]
fn update_native_system_media(
    _backend: &mut MutexGuard<'_, SystemMediaBackend>,
    _update: &SystemPlayerStateUpdate,
) -> Result<(), SystemMediaControlsError> {
    Err(SystemMediaControlsError::CapabilityUnavailable)
}

fn toggle_main_window<R: Runtime>(app_handle: &AppHandle<R>) {
    let Some(window) = app_handle.get_webview_window(MAIN_WINDOW_LABEL) else {
        return;
    };

    match window.is_visible() {
        Ok(true) => {
            let _ = window.hide();
        }
        Ok(false) => {
            let _ = window.show();
            let _ = window.set_focus();
        }
        Err(_) => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn maps_player_menu_ids_to_typed_controls() {
        assert_eq!(
            action_for_menu_id(PREVIOUS_MENU_ID),
            TrayMenuAction::Player(SystemPlayerControl::Previous)
        );
        assert_eq!(
            action_for_menu_id(TOGGLE_PLAYBACK_MENU_ID),
            TrayMenuAction::Player(SystemPlayerControl::TogglePlayback)
        );
        assert_eq!(
            action_for_menu_id(NEXT_MENU_ID),
            TrayMenuAction::Player(SystemPlayerControl::Next)
        );
    }

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn maps_window_exit_and_unknown_menu_ids_without_player_state() {
        assert_eq!(
            action_for_menu_id(TOGGLE_WINDOW_MENU_ID),
            TrayMenuAction::ToggleWindow
        );
        assert_eq!(action_for_menu_id(EXIT_MENU_ID), TrayMenuAction::Exit);
        assert_eq!(action_for_menu_id("unknown"), TrayMenuAction::Ignore);
    }

    #[test]
    fn serializes_the_frontend_event_contract() {
        let payload = SystemPlayerControlEvent {
            control: SystemPlayerControl::TogglePlayback,
        };

        assert_eq!(
            serde_json::to_value(payload).expect("payload should serialize"),
            serde_json::json!({ "control": "toggle_playback" })
        );
    }

    #[test]
    fn maps_only_supported_native_media_events() {
        assert_eq!(
            player_control_for_native_event(NativeSystemControlEvent::Play),
            Some(SystemPlayerControl::Play)
        );
        assert_eq!(
            player_control_for_native_event(NativeSystemControlEvent::Pause),
            Some(SystemPlayerControl::Pause)
        );
        assert_eq!(
            player_control_for_native_event(NativeSystemControlEvent::Toggle),
            Some(SystemPlayerControl::TogglePlayback)
        );
        assert_eq!(
            player_control_for_native_event(NativeSystemControlEvent::Previous),
            Some(SystemPlayerControl::Previous)
        );
        assert_eq!(
            player_control_for_native_event(NativeSystemControlEvent::Next),
            Some(SystemPlayerControl::Next)
        );
        assert_eq!(
            player_control_for_native_event(NativeSystemControlEvent::Unsupported),
            None
        );
    }

    #[test]
    fn validates_metadata_without_accepting_progress_or_seek() {
        let update = SystemPlayerStateUpdate {
            metadata: Some(SystemNowPlayingMetadata {
                title: "Song".to_owned(),
                artist: "Artist".to_owned(),
                album: Some("Album".to_owned()),
                duration_millis: Some(180_000),
            }),
            playback_state: SystemPlaybackState::Playing,
        };
        assert_eq!(validate_state_update(&update), Ok(()));
        assert!(
            serde_json::from_value::<SystemPlayerStateUpdate>(serde_json::json!({
                "metadata": {
                    "title": "Song",
                    "artist": "Artist",
                    "album": null,
                    "durationMillis": 180000
                },
                "playbackState": "playing",
                "positionMillis": 1000
            }))
            .is_err()
        );
    }
}
