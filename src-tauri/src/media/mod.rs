//! Windows media integration through the Global System Media Transport
//! Controls (GSMTC) WinRT API: the same source the Windows volume flyout uses.

pub mod controls;
pub mod meter;
pub mod models;
pub(crate) mod player_window;
pub mod session;
pub mod volume;

use tauri::{AppHandle, Emitter, Manager, State};

pub use controls::Command;
pub use models::MediaSnapshot;
pub use session::MediaHandle;

pub const STATE_EVENT: &str = "media://state";
pub const ARTWORK_EVENT: &str = "media://artwork";

/// Starts the media worker and registers its handle as managed state.
pub fn init(app: &AppHandle) {
    let emitter = app.clone();
    let handle = session::spawn(move |e| {
        let result = match e {
            session::Emit::State(s) => emitter.emit(STATE_EVENT, s),
            session::Emit::Artwork(a) => emitter.emit(ARTWORK_EVENT, a),
        };
        if let Err(err) = result {
            log::warn!("failed to emit media event: {err}");
        }
    });
    app.manage(handle);
    app.manage(meter::start(app.clone()));
}

pub fn shutdown(app: &AppHandle) {
    if let Some(h) = app.try_state::<MediaHandle>() {
        h.shutdown();
    }
}

#[tauri::command]
pub fn media_snapshot(media: State<'_, MediaHandle>) -> MediaSnapshot {
    media.snapshot()
}

#[tauri::command]
pub async fn media_command(app: AppHandle, command: Command) -> Result<bool, String> {
    // The worker blocks while the target app answers: keep that off the async runtime.
    tauri::async_runtime::spawn_blocking(move || app.state::<MediaHandle>().command(command))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn media_select_session(media: State<'_, MediaHandle>, session_id: Option<String>) {
    media.select(session_id);
}

/// Apps (display names, as in `MediaState::apps`) the notch never shows or controls.
#[tauri::command]
pub fn media_set_ignored(media: State<'_, MediaHandle>, apps: Vec<String>) {
    let apps = apps.into_iter().filter(|a| !a.is_empty()).take(100).map(|a| a.chars().take(200).collect()).collect();
    media.set_ignored(apps);
}

/// Brings the window of the player the notch shows to the front (clicking the
/// artwork). False when that didn't work.
#[tauri::command]
pub async fn media_open_player(app: AppHandle) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<MediaHandle>().snapshot().state;
        let (Some(id), Some(name)) = (state.session_id, state.app_name) else { return false };
        let song = state.track.map(|t| t.title).unwrap_or_default();
        player_window::open(session::aumid_of(&id), &name, &song)
    })
    .await
    .map_err(|e| e.to_string())
}

/// Reads (and with `level`, first sets) the volume of a media session's app.
/// `None` when no audio session of that app can be found.
#[tauri::command]
pub async fn media_volume(session_id: String, level: Option<f32>) -> Result<Option<f32>, String> {
    tauri::async_runtime::spawn_blocking(move || volume::volume(&session_id, level))
        .await
        .map_err(|e| e.to_string())
}
