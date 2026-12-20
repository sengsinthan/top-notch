//! System-wide keyboard shortcuts (work while another app has focus).
//!
//! The UI owns the bindings (Settings → Shortcuts lets you change them) and
//! sends them here; Rust registers them and forwards which action was pressed.
//! The UI carries the action out, so shortcuts behave exactly like the notch's
//! own buttons (optimistic play state, the volume display, the current player).
//!
//! A binding is written like "Ctrl+Alt+Space": modifiers (Ctrl, Alt, Shift,
//! Win) then a key, named as in the browser's `KeyboardEvent.code` ("KeyN",
//! "ArrowUp", "Digit1", "F5"). Ctrl, Alt or Win is required, so a shortcut
//! can never swallow ordinary typing.

use std::str::FromStr;
use std::sync::Mutex;

use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager, Runtime, State};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutEvent, ShortcutState};

pub const HOTKEY_EVENT: &str = "notch://hotkey";

/// What the UI can bind; anything else is ignored.
const ACTIONS: &[&str] = &["toggle", "next", "previous", "volumeUp", "volumeDown", "notch", "micMute"];

#[derive(Debug, Clone, Deserialize)]
pub struct Binding {
    pub action: String,
    pub keys: String,
}

/// The shortcuts registered now, with their actions.
#[derive(Default)]
pub struct Hotkeys(Mutex<Vec<(Shortcut, &'static str)>>);

/// "Ctrl+Alt+KeyN" → the shortcut; None if it isn't a valid, safe combination.
pub(crate) fn parse(keys: &str) -> Option<Shortcut> {
    let mut parts: Vec<&str> = keys.split('+').map(str::trim).collect();
    let key = parts.pop()?;
    let mut mods = Modifiers::empty();
    for p in parts {
        mods |= match p {
            "Ctrl" => Modifiers::CONTROL,
            "Alt" => Modifiers::ALT,
            "Shift" => Modifiers::SHIFT,
            "Win" => Modifiers::SUPER,
            _ => return None,
        };
    }
    if !mods.intersects(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER) {
        return None;
    }
    let code = Code::from_str(key).ok()?;
    let modifier_key = matches!(
        code,
        Code::ControlLeft | Code::ControlRight | Code::AltLeft | Code::AltRight | Code::ShiftLeft | Code::ShiftRight | Code::MetaLeft | Code::MetaRight
    );
    (!modifier_key).then(|| Shortcut::new(Some(mods), code))
}

pub fn plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event: ShortcutEvent| {
            if event.state != ShortcutState::Pressed {
                return;
            }
            let action = {
                let state = app.state::<Hotkeys>();
                let registered = state.0.lock().unwrap();
                registered.iter().find(|(s, _)| s == shortcut).map(|(_, a)| *a)
            };
            let Some(action) = action else { return };
            if action == "notch" {
                // Reveal it first if it was hidden from the tray or by a full-screen app.
                crate::visibility::show(app);
            }
            let _ = app.emit(HOTKEY_EVENT, action);
        })
        .build()
}

/// Replaces the registered shortcuts with `bindings` (none when `enabled` is
/// false). Returns the bindings that couldn't be registered, as written
/// (e.g. "Ctrl+Alt+Space"): another app already uses them, or they're invalid.
#[tauri::command]
pub fn set_hotkeys(app: AppHandle, state: State<'_, Hotkeys>, enabled: bool, bindings: Vec<Binding>) -> Vec<String> {
    let gs = app.global_shortcut();
    let mut registered = state.0.lock().unwrap();
    for (s, _) in registered.drain(..) {
        if let Err(e) = gs.unregister(s) {
            log::warn!("shortcut unregister failed: {e}");
        }
    }
    let mut failed = Vec::new();
    if !enabled {
        return failed;
    }
    for b in bindings.iter().take(ACTIONS.len()) {
        let Some(action) = ACTIONS.iter().find(|a| **a == b.action) else { continue };
        if b.keys.is_empty() {
            continue; // unassigned
        }
        let Some(shortcut) = parse(&b.keys) else {
            log::warn!("shortcut {}: not a valid combination", b.keys);
            failed.push(b.keys.clone());
            continue;
        };
        if registered.iter().any(|(s, _)| *s == shortcut) {
            failed.push(b.keys.clone());
            continue;
        }
        match gs.register(shortcut) {
            Ok(()) => registered.push((shortcut, action)),
            Err(e) => {
                log::warn!("shortcut {} register: {e}", b.keys);
                failed.push(b.keys.clone());
            }
        }
    }
    failed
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
    fn parses_bindings() {
        let mods = Modifiers::CONTROL | Modifiers::ALT;
        assert_eq!(parse("Ctrl+Alt+Space"), Some(Shortcut::new(Some(mods), Code::Space)));
        assert_eq!(parse("Ctrl+Alt+KeyN"), Some(Shortcut::new(Some(mods), Code::KeyN)));
        assert_eq!(
            parse("Win+Shift+ArrowUp"),
            Some(Shortcut::new(Some(Modifiers::SUPER | Modifiers::SHIFT), Code::ArrowUp))
        );
        assert_eq!(parse("Alt+F5"), Some(Shortcut::new(Some(Modifiers::ALT), Code::F5)));
    }

    #[test]
    fn rejects_unsafe_or_invalid_bindings() {
        for bad in ["", "Space", "Shift+KeyA", "Ctrl+Alt+Nope", "Hyper+KeyA", "Ctrl+Alt+ControlLeft", "Ctrl+"] {
            assert_eq!(parse(bad), None, "{bad}");
        }
    }
}
