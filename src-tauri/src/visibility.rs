//! When the notch window is shown.
//!
//! Visible = UI ready && not hidden by the user && (no full-screen app in the
//! foreground on the notch's monitor || the user explicitly showed it anyway).
//! Hiding the native window during full screen means nothing is drawn over
//! games or videos. "Hidden" means parked off-screen (see `window::park`):
//! the window is never activated, so it can't steal focus from the app the
//! user is in.

use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, Runtime};
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL};
use windows::Win32::UI::WindowsAndMessaging::{
    GetAncestor, GetClassNameW, GetForegroundWindow, GetWindowLongW, GetWindowRect, IsIconic, IsWindowVisible,
    GA_ROOTOWNER, GWL_STYLE, MONITORINFOF_PRIMARY, WS_CAPTION,
};

use crate::window::{self, main_window};

pub const FULLSCREEN_EVENT: &str = "notch://fullscreen";
const FULLSCREEN_POLL: Duration = Duration::from_millis(300);

#[derive(Default)]
pub struct Visibility {
    inner: Mutex<State>,
}

#[derive(Default, Clone, Copy, Debug, PartialEq)]
pub(crate) struct State {
    pub ready: bool,
    pub user_hidden: bool,
    pub fullscreen: bool,
    /// The user showed the notch while a full-screen app was in front.
    pub override_fullscreen: bool,
    shown: Option<bool>,
}

impl State {
    pub(crate) fn visible(&self) -> bool {
        self.ready && !self.user_hidden && (!self.fullscreen || self.override_fullscreen)
    }
}

fn update<R: Runtime>(app: &AppHandle<R>, reason: &str, f: impl FnOnce(&mut State)) {
    let Some(vis) = app.try_state::<Visibility>() else { return };
    let (visible, changed) = {
        let mut s = vis.inner.lock().unwrap_or_else(|e| e.into_inner());
        f(&mut s);
        let v = s.visible();
        let changed = s.shown != Some(v);
        s.shown = Some(v);
        (v, changed)
    };
    if changed {
        log::info!("notch {} ({reason})", if visible { "shown" } else { "hidden" });
        if visible { window::place(app) } else { window::park(app) }
    }
}

pub fn is_visible<R: Runtime>(app: &AppHandle<R>) -> bool {
    current(app).visible()
}

fn current<R: Runtime>(app: &AppHandle<R>) -> State {
    app.try_state::<Visibility>()
        .map(|v| *v.inner.lock().unwrap_or_else(|e| e.into_inner()))
        .unwrap_or_default()
}

/// Explicit "show me the notch" (tray, second launch, tray → Settings).
pub fn show<R: Runtime>(app: &AppHandle<R>) {
    update(app, "user show", |s| {
        s.user_hidden = false;
        s.override_fullscreen = s.fullscreen;
    });
}

pub fn hide<R: Runtime>(app: &AppHandle<R>) {
    update(app, "user hide", |s| s.user_hidden = true);
}

pub fn toggle<R: Runtime>(app: &AppHandle<R>) {
    if current(app).visible() { hide(app) } else { show(app) }
}

/// Watches for full-screen apps in the foreground on the notch's monitor.
pub fn watch_fullscreen<R: Runtime>(app: AppHandle<R>) {
    std::thread::Builder::new()
        .name("fullscreen-watch".into())
        .spawn(move || {
            let mut last = false;
            loop {
                std::thread::sleep(FULLSCREEN_POLL);
                let Some(window) = main_window(&app) else { break };
                let Ok(own) = window.hwnd() else { continue };
                let fullscreen = foreground_is_fullscreen(own, window::notch_monitor(&app));
                if fullscreen != last {
                    last = fullscreen;
                    log::info!("full-screen app {}", if fullscreen { "detected, hiding notch" } else { "gone, showing notch" });
                    update(&app, "full screen changed", |s| {
                        s.fullscreen = fullscreen;
                        if !fullscreen {
                            s.override_fullscreen = false;
                        }
                    });
                    let _ = app.emit(FULLSCREEN_EVENT, fullscreen);
                }
            }
        })
        .expect("failed to spawn full-screen watcher");
}

const SHELL_CLASSES: &[&str] = &["Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"];

/// `notch_monitor`: the notch's monitor rectangle; the primary monitor when not yet known.
fn foreground_is_fullscreen(own: HWND, notch_monitor: Option<window::MonRect>) -> bool {
    unsafe {
        // Judge the top-level owner, not a popup/toast it shows on top
        // (e.g. a browser notification over a full-screen video).
        let active = GetForegroundWindow();
        if active.is_invalid() {
            return false;
        }
        let root = GetAncestor(active, GA_ROOTOWNER);
        let fg = if root.is_invalid() { active } else { root };
        if fg.is_invalid() || fg == own || !IsWindowVisible(fg).as_bool() || IsIconic(fg).as_bool() {
            return false;
        }
        let mut class = [0u16; 64];
        let len = GetClassNameW(fg, &mut class).max(0) as usize;
        let class = String::from_utf16_lossy(&class[..len]);
        if SHELL_CLASSES.contains(&class.as_str()) {
            return false;
        }
        // Normal windows (title bar) are never "full screen", even when maximized
        // over an auto-hidden taskbar.
        let style = GetWindowLongW(fg, GWL_STYLE) as u32;
        let has_caption = style & WS_CAPTION.0 == WS_CAPTION.0;

        let monitor = MonitorFromWindow(fg, MONITOR_DEFAULTTONULL);
        if monitor.is_invalid() {
            return false;
        }
        let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        if !GetMonitorInfoW(monitor, &mut info).as_bool() {
            return false;
        }
        let mon = rect_tuple(info.rcMonitor);
        let on_notch_monitor = match notch_monitor {
            Some(m) => m == mon,
            None => info.dwFlags & MONITORINFOF_PRIMARY != 0,
        };
        let mut rect = RECT::default();
        if GetWindowRect(fg, &mut rect).is_err() {
            return false;
        }
        is_fullscreen(on_notch_monitor, has_caption, rect_tuple(rect), mon)
    }
}

fn rect_tuple(r: RECT) -> (i32, i32, i32, i32) {
    (r.left, r.top, r.right, r.bottom)
}

/// A window is full screen on the notch's monitor when it has no title bar
/// and covers the entire monitor.
pub(crate) fn is_fullscreen(on_notch_monitor: bool, has_caption: bool, win: (i32, i32, i32, i32), mon: (i32, i32, i32, i32)) -> bool {
    on_notch_monitor && !has_caption && win.0 <= mon.0 && win.1 <= mon.1 && win.2 >= mon.2 && win.3 >= mon.3
}

/// Called once the UI has rendered its first frame, so the window never shows
/// an unstyled or white frame.
#[tauri::command]
pub fn notch_ready(app: AppHandle) {
    update(&app, "ui ready", |s| s.ready = true);
}

#[tauri::command]
pub fn hide_notch(app: AppHandle) {
    log::info!("hide requested by the UI");
    hide(&app);
}

#[cfg(test)]
mod tests {
    use super::*;

    const MON: (i32, i32, i32, i32) = (0, 0, 1920, 1200);

    #[test]
    fn detects_borderless_fullscreen() {
        assert!(is_fullscreen(true, false, MON, MON));
        // Exclusive-fullscreen style windows often overhang by a few pixels.
        assert!(is_fullscreen(true, false, (-8, -8, 1928, 1208), MON));
    }

    #[test]
    fn ignores_normal_secondary_and_partial_windows() {
        assert!(!is_fullscreen(true, true, MON, MON), "maximized window with title bar");
        assert!(!is_fullscreen(false, false, MON, MON), "full screen on a monitor without the notch");
        assert!(!is_fullscreen(true, false, (0, 0, 1920, 1152), MON), "covers only the work area");
    }

    #[test]
    fn visibility_rules() {
        let mut s = State { ready: true, ..Default::default() };
        assert!(s.visible());
        s.fullscreen = true;
        assert!(!s.visible());
        s.override_fullscreen = true;
        assert!(s.visible());
        s.user_hidden = true;
        assert!(!s.visible());
        let not_ready = State::default();
        assert!(!not_ready.visible());
    }
}
