//! When the notch window is shown.
//!
//! Visible = UI ready && not hidden by the user && (no full-screen app in the
//! foreground on the notch's monitor || the user explicitly showed it anyway).
//! Hiding the native window during full screen means nothing is drawn over
//! games or videos. "Hidden" means parked off-screen (see `window::park`):
//! the window is never activated, so it can't steal focus from the app the
//! user is in.
//!
//! The UI can also put the pill out of sight in a window that stays: while
//! nothing plays, or while it would cover the top of another app's window
//! (`notch://over-window` says when it would).

use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, Runtime};
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL};
use windows::Win32::UI::WindowsAndMessaging::{
    GetAncestor, GetClassNameW, GetForegroundWindow, GetWindowLongW, GetWindowRect, IsIconic, IsWindowVisible,
    GA_ROOTOWNER, GWL_STYLE, MONITORINFOF_PRIMARY, WS_CAPTION, WS_MAXIMIZE, WS_MINIMIZE, WS_THICKFRAME, WS_VISIBLE,
};

use crate::media::player_window::all_windows;
use crate::window::{self, main_window};

pub const FULLSCREEN_EVENT: &str = "notch://fullscreen";
pub const OVER_WINDOW_EVENT: &str = "notch://over-window";
pub const SHOW_EVENT: &str = "notch://show";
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
    // The UI may have put the pill out of sight.
    let _ = app.emit(SHOW_EVENT, ());
}

pub fn hide<R: Runtime>(app: &AppHandle<R>) {
    update(app, "user hide", |s| s.user_hidden = true);
}

pub fn toggle<R: Runtime>(app: &AppHandle<R>) {
    // By what can be seen: a click mustn't hide a pill that is out of sight already.
    if window::pill_area(app).is_some() { hide(app) } else { show(app) }
}

/// Watches for full-screen apps in the foreground on the notch's monitor, and
/// for windows the pill would cover the top of.
pub fn watch_fullscreen<R: Runtime>(app: AppHandle<R>) {
    crate::start_thread("fullscreen-watch", move || {
        let mut last = false;
        let mut last_over = false;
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
            // During full screen the answer stays: the app usually goes back to being
            // the maximised window it was.
            if !fullscreen {
                let over = window::collapsed_area(&app).is_some_and(|pill| is_over_a_window(own, pill));
                if over != last_over {
                    last_over = over;
                    let _ = app.emit(OVER_WINDOW_EVENT, over);
                }
            }
        }
    });
}

/// Whether the pill would cover the top of an app's window. That needn't be the
/// one in front: whatever covers the top of a window there has its own there too.
fn is_over_a_window(own: HWND, pill: window::MonRect) -> bool {
    all_windows().into_iter().any(|w| {
        let style = unsafe { GetWindowLongW(w, GWL_STYLE) } as u32;
        // The desktop, overlays and the like can't be resized.
        let is_app = style & (WS_THICKFRAME.0 | WS_MAXIMIZE.0) != 0;
        let mut rect = RECT::default();
        is_app
            && w != own
            && style & WS_VISIBLE.0 != 0
            && style & WS_MINIMIZE.0 == 0
            && unsafe { GetWindowRect(w, &mut rect) }.is_ok()
            && covers_top(pill, rect_tuple(rect))
            && !is_cloaked(w)
    })
}

/// The pill's lower edge is on the window, and the window's upper edge behind the pill.
pub(crate) fn covers_top(pill: window::MonRect, win: window::MonRect) -> bool {
    win.0 < pill.2 && win.2 > pill.0 && win.1 < pill.3 && win.3 > pill.3
}

/// Windows doesn't draw it although it counts as visible: it's on another virtual
/// desktop, or its app is suspended.
fn is_cloaked(hwnd: HWND) -> bool {
    let mut cloaked = 0u32;
    let size = size_of::<u32>() as u32;
    unsafe { DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, (&raw mut cloaked).cast(), size) }.is_ok() && cloaked != 0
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
    fn finds_windows_whose_top_the_pill_covers() {
        let pill = (828, 0, 1092, 36);
        assert!(covers_top(pill, (-8, -8, 1928, 1160)), "maximised");
        assert!(covers_top(pill, (-7, 0, 967, 1159)), "snapped to the left: its close button is there");
        assert!(covers_top(pill, (500, 20, 1500, 900)), "moved up there");
        assert!(!covers_top(pill, (500, 36, 1500, 900)), "just below the pill");
        assert!(!covers_top(pill, (-7, 0, 647, 1159)), "snapped to the left third");
        assert!(!covers_top(pill, (-8, -1208, 1928, 8)), "maximised on the monitor above");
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
