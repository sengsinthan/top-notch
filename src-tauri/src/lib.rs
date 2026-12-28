mod gate;
mod hotkeys;
mod lock_keys;
mod lyrics;
mod plugin_program;
mod plugins;
pub mod privacy;
mod process;
mod release_notes;
pub mod media;
mod shelf;
mod system_status;
mod system_volume;
mod visibility;
mod window;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, DragDropEvent, Emitter, Manager, RunEvent, WindowEvent};

/// Asks the UI to open its settings panel (tray menu → Settings).
const OPEN_SETTINGS_EVENT: &str = "notch://open-settings";

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "Show / hide notch", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?;
    let customise = MenuItem::with_id(app, "customise", "Customise…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Top Notch", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&toggle, &settings, &customise, &separator, &quit])?;

    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("Top Notch")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => {
                log::info!("tray menu: toggle");
                visibility::toggle(app)
            }
            "settings" => {
                visibility::show(app);
                let _ = app.emit(OPEN_SETTINGS_EVENT, ());
            }
            "customise" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move { plugins::open_window(&app) });
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                log::info!("tray icon click: toggle");
                visibility::toggle(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

/// Writes crashes to the log: a release build has no console, and a panic on any
/// thread ends the app (`panic = "abort"`), which would otherwise leave no trace.
fn log_panics() {
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let thread = std::thread::current();
        log::error!("crashed on thread {}: {info}", thread.name().unwrap_or("(unnamed)"));
        log::logger().flush();
        default(info);
    }));
}

/// Runs one of the app's features on its own thread. If the thread can't start,
/// that feature doesn't work but the rest does.
pub(crate) fn start_thread(name: &str, f: impl FnOnce() + Send + 'static) {
    if let Err(e) = std::thread::Builder::new().name(name.into()).spawn(f) {
        log::error!("{name} not started: {e}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    log_panics();
    let app = tauri::Builder::default()
        // Must be first: a second launch just reveals the running notch.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| visibility::show(app)))
        .plugin(
            // Default targets: stdout + a file in the app log directory.
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .max_file_size(512 * 1024)
                .build(),
        )
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(hotkeys::plugin())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(window::Placement::default())
        .manage(visibility::Visibility::default())
        .manage(lyrics::LyricsState::default())
        .manage(hotkeys::Hotkeys::default())
        .manage(shelf::Shelf::default())
        .manage(plugins::Plugins::default())
        .manage(privacy::PrivacyGate::default())
        .manage(lock_keys::LockKeysGate::default())
        .setup(|app| {
            let handle = app.handle().clone();
            build_tray(&handle)?;
            shelf::load(&handle);
            media::init(&handle);
            system_volume::watch(handle.clone());
            lock_keys::watch(handle.clone());
            system_status::watch(handle.clone());
            privacy::watch(handle.clone());
            window::watch_display(handle.clone());
            window::watch_cursor(handle.clone());
            visibility::watch_fullscreen(handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            // The Customise window is an ordinary one.
            if window.label() != window::MAIN {
                return;
            }
            // Files dropped on the notch go on the shelf.
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                shelf::add(window.app_handle(), paths);
            }
            // Alt+F4 hides the notch; quitting goes through the tray or settings.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                log::info!("close requested (Alt+F4): hiding");
                visibility::hide(window.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            media::media_snapshot,
            media::media_command,
            media::media_select_session,
            media::media_set_ignored,
            media::media_open_player,
            media::media_volume,
            media::meter::set_audio_meter,
            lyrics::fetch_lyrics,
            window::set_notch_size,
            window::set_hit_rect,
            window::set_notch_display,
            window::watch_over_window,
            window::list_displays,
            visibility::notch_ready,
            visibility::hide_notch,
            hotkeys::set_hotkeys,
            hotkeys::focus_notch,
            release_notes::open_release_notes,
            release_notes::is_portable,
            system_status::system_status,
            system_volume::mic_state,
            system_volume::set_mic_mute,
            privacy::watch_privacy,
            lock_keys::watch_lock_keys,
            shelf::shelf_set_enabled,
            shelf::shelf_items,
            shelf::shelf_remove,
            shelf::shelf_clear,
            shelf::shelf_open,
            shelf::shelf_reveal,
            shelf::shelf_drag_out,
            plugins::open_plugins,
            plugins::plugins_list,
            plugins::plugins_set_developer,
            plugins::plugin_pick,
            plugins::plugin_install,
            plugins::plugin_uninstall,
            plugins::plugin_set_enabled,
            plugins::plugin_set_permission,
            plugins::plugin_set_settings,
            plugins::plugin_restart,
            plugins::plugin_open_folder,
            plugins::plugin_code,
            plugins::plugin_report,
            plugins::plugin_log,
            plugins::plugin_save,
            plugins::plugin_media,
            plugins::plugin_program_start,
            plugins::plugin_program_send,
            log_event,
            window::quit_app,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            media::shutdown(app);
        }
    });
}

/// A line from the UI for the log file (update checks and the like, or an `error`).
#[tauri::command]
fn log_event(message: String, error: bool) {
    let message: String = message.chars().filter(|c| !c.is_control()).take(300).collect();
    let level = if error { log::Level::Error } else { log::Level::Info };
    log::log!(level, "ui: {message}");
}
