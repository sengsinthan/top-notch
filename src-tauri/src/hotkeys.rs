//! System-wide keyboard shortcuts (work while another app has focus).
//!
//! Rust only registers the keys and forwards which action was pressed: the UI
//! carries them out, so they behave exactly like the notch's own buttons
//! (optimistic play state, the volume display, the current player).

use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutEvent, ShortcutState};

pub const HOTKEY_EVENT: &str = "notch://hotkey";

/// Ctrl+Alt plus a key. Each press is one action (Windows doesn't repeat
/// these while a key is held).
const BINDINGS: &[(Code, &str)] = &[
    (Code::Space, "toggle"),
    (Code::ArrowRight, "next"),
    (Code::ArrowLeft, "previous"),
    (Code::ArrowUp, "volumeUp"),
    (Code::ArrowDown, "volumeDown"),
    (Code::KeyN, "notch"),
];

const MODS: Modifiers = Modifiers::CONTROL.union(Modifiers::ALT);

fn shortcut(code: Code) -> Shortcut {
    Shortcut::new(Some(MODS), code)
}

/// The action bound to a shortcut, if it is one of ours.
pub(crate) fn action_for(shortcut: &Shortcut) -> Option<&'static str> {
    BINDINGS.iter().find(|(code, _)| shortcut.matches(MODS, code)).map(|(_, a)| *a)
}

pub fn plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event: ShortcutEvent| {
            if event.state != ShortcutState::Pressed {
                return;
            }
            let Some(action) = action_for(shortcut) else { return };
            if action == "notch" {
                // Reveal it first if it was hidden from the tray or by a full-screen app.
                crate::visibility::show(app);
            }
            let _ = app.emit(HOTKEY_EVENT, action);
        })
        .build()
}

/// Turns the shortcuts on or off. Returns the ones that could not be
/// registered (another app already uses them), e.g. "Ctrl+Alt+Space".
#[tauri::command]
pub fn set_hotkeys(app: AppHandle, enabled: bool) -> Vec<String> {
    let gs = app.global_shortcut();
    let mut failed = Vec::new();
    for (code, _) in BINDINGS {
        let s = shortcut(*code);
        let registered = gs.is_registered(s);
        let result = match (enabled, registered) {
            (true, false) => gs.register(s),
            (false, true) => gs.unregister(s),
            _ => Ok(()),
        };
        if let Err(e) = result {
            log::warn!("shortcut {} {}: {e}", label(*code), if enabled { "register" } else { "unregister" });
            if enabled {
                failed.push(label(*code));
            }
        }
    }
    failed
}

fn label(code: Code) -> String {
    let key = match code {
        Code::ArrowRight => "Right".to_string(),
        Code::ArrowLeft => "Left".to_string(),
        Code::ArrowUp => "Up".to_string(),
        Code::ArrowDown => "Down".to_string(),
        other => other.to_string().trim_start_matches("Key").to_string(),
    };
    format!("Ctrl+Alt+{key}")
}

/// Gives the notch keyboard focus (after a shortcut expanded it), so Esc
/// works and clicking elsewhere collapses it.
#[tauri::command]
pub fn focus_notch(app: AppHandle) {
    if let Some(w) = app.get_webview_window(crate::window::MAIN) {
        let _ = w.set_focus();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_shortcuts_to_actions() {
        assert_eq!(action_for(&shortcut(Code::Space)), Some("toggle"));
        assert_eq!(action_for(&shortcut(Code::KeyN)), Some("notch"));
        assert_eq!(action_for(&Shortcut::new(Some(Modifiers::CONTROL), Code::Space)), None);
        assert_eq!(action_for(&shortcut(Code::KeyQ)), None);
    }

    #[test]
    fn labels_are_readable() {
        assert_eq!(label(Code::Space), "Ctrl+Alt+Space");
        assert_eq!(label(Code::KeyN), "Ctrl+Alt+N");
        assert_eq!(label(Code::ArrowUp), "Ctrl+Alt+Up");
    }
}
