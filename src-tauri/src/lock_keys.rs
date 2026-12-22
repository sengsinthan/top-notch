//! Tells the UI when Caps Lock or Num Lock is turned on or off.
//!
//! Windows has no notification for lock-key state, so a small background
//! thread reads it a few times a second (a cheap call, no keyboard hook) while
//! the setting (Settings → Alerts → Caps Lock and Num Lock) is on. The first
//! reading only sets the baseline: nothing is shown at startup.

use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime, State};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyState, VIRTUAL_KEY, VK_CAPITAL, VK_NUMLOCK};

use crate::gate::Gate;

pub const LOCK_KEY_EVENT: &str = "system://lock-key";
const POLL: Duration = Duration::from_millis(120);

/// Open while the UI wants to know.
#[derive(Default)]
pub struct LockKeysGate(Gate<()>);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LockKey {
    CapsLock,
    NumLock,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct LockKeyChange {
    pub key: LockKey,
    pub on: bool,
}

const KEYS: [(LockKey, VIRTUAL_KEY); 2] = [(LockKey::CapsLock, VK_CAPITAL), (LockKey::NumLock, VK_NUMLOCK)];

fn is_on(vk: VIRTUAL_KEY) -> bool {
    // The low bit is the toggle state.
    unsafe { GetKeyState(vk.0 as i32) & 1 == 1 }
}

/// Changes between two readings, in `KEYS` order.
fn changes(before: &[bool; 2], now: &[bool; 2]) -> Vec<LockKeyChange> {
    KEYS.iter()
        .zip(before.iter().zip(now))
        .filter(|(_, (b, n))| b != n)
        .map(|((key, _), (_, n))| LockKeyChange { key: *key, on: *n })
        .collect()
}

/// Turns the watcher on or off (it starts off).
#[tauri::command]
pub fn watch_lock_keys(gate: State<'_, LockKeysGate>, on: bool) {
    if on { gate.0.open(()) } else { gate.0.close() }
}

pub fn watch<R: Runtime>(app: AppHandle<R>) {
    let spawned = thread::Builder::new().name("lock-keys".into()).spawn(move || {
        let gate = app.state::<LockKeysGate>();
        let read = || KEYS.map(|(_, vk)| is_on(vk));
        let mut last = read();
        loop {
            if gate.0.wait() {
                // What changed while nobody was asking isn't shown.
                last = read();
            }
            thread::sleep(POLL);
            let now = read();
            for change in changes(&last, &now) {
                let _ = app.emit(LOCK_KEY_EVENT, change);
            }
            last = now;
        }
    });
    if let Err(e) = spawned {
        log::warn!("lock key watcher not started: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_only_what_changed() {
        assert!(changes(&[false, true], &[false, true]).is_empty());
        assert_eq!(
            changes(&[false, true], &[true, true]),
            vec![LockKeyChange { key: LockKey::CapsLock, on: true }]
        );
        assert_eq!(
            changes(&[true, true], &[false, false]),
            vec![
                LockKeyChange { key: LockKey::CapsLock, on: false },
                LockKeyChange { key: LockKey::NumLock, on: false },
            ]
        );
    }

    #[test]
    fn serializes_for_the_ui() {
        let json = serde_json::to_string(&LockKeyChange { key: LockKey::CapsLock, on: true }).unwrap();
        assert_eq!(json, r#"{"key":"capsLock","on":true}"#);
    }
}
