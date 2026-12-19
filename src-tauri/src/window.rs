//! Notch window placement and hit-testing.
//!
//! The window has a fixed size (large enough for the biggest pill state) so it
//! never moves or resizes while the pill animates; resizing a transparent
//! WebView2 window mid-animation makes the content jump for a frame.
//!
//! So that the transparent part of the window never blocks the desktop, the UI
//! reports the pill's rectangle and a light cursor watcher makes the window
//! click-through (`set_ignore_cursor_events`) whenever the pointer is outside it.

use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewWindow};
use windows::Win32::Foundation::POINT;
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
};

pub const MAIN: &str = "main";
pub const HOVER_EVENT: &str = "notch://hover";
const DISPLAY_CHECK: Duration = Duration::from_secs(2);
/// Off-screen position used while the notch is hidden (physical px).
const PARKED: i32 = -32000;
/// Cursor sampling interval (~30 Hz): responsive, and negligible CPU.
const CURSOR_POLL: Duration = Duration::from_millis(33);

/// Window geometry shared between commands and the watcher threads.
#[derive(Default)]
pub struct Placement {
    inner: Mutex<PlacementInner>,
}

#[derive(Default, Clone, Copy, PartialEq)]
struct PlacementInner {
    logical: (f64, f64),
    display: Option<(i32, i32, u32, f64)>, // work-area x, y, width, scale
    origin: Option<(i32, i32)>,            // window top-left, physical px
    hit: Option<HitRect>,                  // pill rectangle, logical px relative to the window
}

#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub(crate) struct HitRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl HitRect {
    pub(crate) fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.x && x < self.x + self.w && y >= self.y && y < self.y + self.h
    }
}

#[derive(Debug, PartialEq)]
pub(crate) struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

/// Physical rectangle for a window of `logical` size centred at the top of a work area.
pub(crate) fn top_center(area_x: i32, area_y: i32, area_w: u32, scale: f64, logical: (f64, f64)) -> Rect {
    let w = (logical.0 * scale).round() as i32;
    let h = (logical.1 * scale).round() as i32;
    let x = area_x + (area_w as i32 - w) / 2;
    Rect { x, y: area_y, w, h }
}

/// Cursor position (physical screen px) → logical px relative to the window.
pub(crate) fn to_window_logical(cursor: (i32, i32), origin: (i32, i32), scale: f64) -> (f64, f64) {
    ((cursor.0 - origin.0) as f64 / scale, (cursor.1 - origin.1) as f64 / scale)
}

fn state<R: Runtime>(app: &AppHandle<R>) -> Option<PlacementInner> {
    app.try_state::<Placement>()
        .map(|p| *p.inner.lock().unwrap_or_else(|e| e.into_inner()))
}

fn update<R: Runtime>(app: &AppHandle<R>, f: impl FnOnce(&mut PlacementInner)) {
    if let Some(p) = app.try_state::<Placement>() {
        f(&mut p.inner.lock().unwrap_or_else(|e| e.into_inner()));
    }
}

fn apply<R: Runtime>(window: &WebviewWindow<R>, logical: (f64, f64)) -> Result<(), String> {
    let monitor = window
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| window.current_monitor().ok().flatten())
        .ok_or("no monitor found")?;
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    let r = top_center(area.position.x, area.position.y, area.size.width, scale, logical);

    // While hidden the window stays parked off-screen; only remember the size.
    let visible = crate::visibility::is_visible(window.app_handle());
    if visible {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        unsafe {
            SetWindowPos(hwnd, Some(HWND_TOPMOST), r.x, r.y, r.w, r.h, SWP_NOACTIVATE).map_err(|e| e.message())?;
        }
    }

    update(window.app_handle(), |p| {
        p.logical = logical;
        p.display = Some((area.position.x, area.position.y, area.size.width, scale));
        p.origin = visible.then_some((r.x, r.y));
    });
    Ok(())
}

/// Puts the window back at the top centre (no activation, so no focus stealing).
pub fn place<R: Runtime>(app: &AppHandle<R>) {
    let (Some(window), Some(p)) = (main_window(app), state(app)) else { return };
    if p.logical.0 > 0.0
        && let Err(e) = apply(&window, p.logical)
    {
        log::warn!("could not place notch: {e}");
    }
}

/// "Hides" the notch by parking it off-screen. Hiding the native window instead
/// would desync tao's visibility state, and showing it again through tao
/// activates it (steals focus).
pub fn park<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = main_window(app)
        && let Ok(hwnd) = window.hwnd()
    {
        unsafe {
            let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), PARKED, PARKED, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE);
        }
    }
    update(app, |p| p.origin = None);
}

pub fn main_window<R: Runtime>(app: &AppHandle<R>) -> Option<WebviewWindow<R>> {
    app.get_webview_window(MAIN)
}

/// Re-places the window when the primary display's resolution, work area or
/// scale changes, and re-asserts topmost (Windows can drop it when the taskbar
/// or a full-screen app is activated).
pub fn watch_display<R: Runtime>(app: AppHandle<R>) {
    std::thread::Builder::new()
        .name("display-watch".into())
        .spawn(move || loop {
            std::thread::sleep(DISPLAY_CHECK);
            let Some(window) = main_window(&app) else { break };
            if !crate::visibility::is_visible(&app) {
                continue;
            }
            let Some(current) = state(&app) else { continue };
            let Ok(Some(monitor)) = window.primary_monitor() else { continue };
            let area = monitor.work_area();
            let now = (area.position.x, area.position.y, area.size.width, monitor.scale_factor());
            if current.display != Some(now) && current.logical.0 > 0.0 {
                log::info!("display changed, repositioning notch");
                let _ = apply(&window, current.logical);
            } else if let Ok(hwnd) = window.hwnd() {
                unsafe {
                    let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                }
            }
        })
        .expect("failed to spawn display watcher");
}

/// Makes the window click-through outside the pill and tells the UI when the
/// pointer enters or leaves it (the webview can't see the pointer while
/// click-through, so this replaces DOM hover events).
pub fn watch_cursor<R: Runtime>(app: AppHandle<R>) {
    std::thread::Builder::new()
        .name("cursor-watch".into())
        .spawn(move || {
            let mut inside_last: Option<bool> = None;
            loop {
                std::thread::sleep(CURSOR_POLL);
                let Some(window) = main_window(&app) else { break };
                let Some(p) = state(&app) else { continue };
                let (Some(origin), Some((_, _, _, scale)), Some(hit)) = (p.origin, p.display, p.hit) else {
                    continue;
                };
                let mut pt = POINT::default();
                if unsafe { GetCursorPos(&mut pt) }.is_err() {
                    continue;
                }
                let (x, y) = to_window_logical((pt.x, pt.y), origin, scale);
                let mut inside = hit.contains(x, y);
                // Keep receiving input while a drag that started on the pill continues
                // (e.g. scrubbing the progress bar past its end).
                let button_down = (unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) } as u16 & 0x8000) != 0;
                if !inside && button_down && inside_last == Some(true) {
                    inside = true;
                }
                if inside_last != Some(inside) {
                    inside_last = Some(inside);
                    let _ = window.set_ignore_cursor_events(!inside);
                    let _ = app.emit(HOVER_EVENT, inside);
                }
            }
        })
        .expect("failed to spawn cursor watcher");
}

/// Sets the (fixed) notch window size in logical px, kept at the top centre.
#[tauri::command]
pub fn set_notch_size(window: WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    if !(width.is_finite() && height.is_finite() && (40.0..=1200.0).contains(&width) && (20.0..=800.0).contains(&height)) {
        return Err("invalid notch size".into());
    }
    apply(&window, (width, height))
}

/// The interactive (pill) rectangle in logical px relative to the window.
#[tauri::command]
pub fn set_hit_rect(app: AppHandle, x: f64, y: f64, width: f64, height: f64) -> Result<(), String> {
    if ![x, y, width, height].iter().all(|v| v.is_finite()) || width < 0.0 || height < 0.0 {
        return Err("invalid hit rect".into());
    }
    update(&app, |p| p.hit = Some(HitRect { x, y, w: width, h: height }));
    Ok(())
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn centres_on_work_area() {
        assert_eq!(top_center(0, 0, 1920, 1.0, (300.0, 60.0)), Rect { x: 810, y: 0, w: 300, h: 60 });
    }

    #[test]
    fn respects_scale_and_offset_monitor() {
        // 150% scaling on a 2560 px wide monitor that sits right of the primary.
        let r = top_center(1920, 40, 2560, 1.5, (300.0, 60.0));
        assert_eq!(r, Rect { x: 1920 + (2560 - 450) / 2, y: 40, w: 450, h: 90 });
    }

    #[test]
    fn hit_testing_in_logical_space() {
        let hit = HitRect { x: 94.0, y: 8.0, w: 264.0, h: 36.0 };
        // Window at physical (734, 0) on a 150% display.
        let (x, y) = to_window_logical((734 + 150, 30), (734, 0), 1.5);
        assert_eq!((x, y), (100.0, 20.0));
        assert!(hit.contains(x, y));
        assert!(!hit.contains(93.9, 20.0));
        assert!(!hit.contains(200.0, 44.0));
        assert!(!hit.contains(200.0, 7.0));
    }
}
