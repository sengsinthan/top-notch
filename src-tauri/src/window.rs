//! Notch window placement.
//!
//! The window is only ever as large as the visible pill (plus a small margin for
//! shadows and hover growth), so the transparent area never blocks clicks on the
//! desktop. The frontend asks for a new size before expanding and after collapsing;
//! size and position are applied in one `SetWindowPos` call so the pill never jumps.

use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Manager, Runtime, WebviewWindow};
use windows::Win32::UI::WindowsAndMessaging::{
    SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
};

pub const MAIN: &str = "main";
const DISPLAY_CHECK: Duration = Duration::from_secs(2);

/// Last requested logical size and the display geometry it was placed on.
#[derive(Default)]
pub struct Placement {
    inner: Mutex<PlacementInner>,
}

#[derive(Default, Clone, Copy, PartialEq)]
struct PlacementInner {
    logical: (f64, f64),
    display: Option<(i32, i32, u32, f64)>, // work-area x, y, width, scale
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

fn apply<R: Runtime>(window: &WebviewWindow<R>, logical: (f64, f64)) -> tauri::Result<()> {
    let monitor = window
        .primary_monitor()?
        .or(window.current_monitor()?)
        .ok_or_else(|| tauri::Error::InvalidWindowHandle)?;
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    let r = top_center(area.position.x, area.position.y, area.size.width, scale, logical);

    let hwnd = window.hwnd()?;
    unsafe {
        SetWindowPos(hwnd, Some(HWND_TOPMOST), r.x, r.y, r.w, r.h, SWP_NOACTIVATE)
            .map_err(|e| tauri::Error::Anyhow(e.into()))?;
    }

    if let Some(p) = window.app_handle().try_state::<Placement>()
        && let Ok(mut inner) = p.inner.lock() {
            inner.logical = logical;
            inner.display = Some((area.position.x, area.position.y, area.size.width, scale));
        }
    Ok(())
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
            if !window.is_visible().unwrap_or(false) {
                continue;
            }
            let Some(placement) = app.try_state::<Placement>() else { continue };
            let current = *placement.inner.lock().unwrap_or_else(|p| p.into_inner());
            let Ok(Some(monitor)) = window.primary_monitor() else { continue };
            let area = monitor.work_area();
            let now = (area.position.x, area.position.y, area.size.width, monitor.scale_factor());
            if current.display != Some(now) && current.logical.0 > 0.0 {
                log::info!("display changed, repositioning notch");
                let _ = apply(&window, current.logical);
            } else if let Ok(hwnd) = window.hwnd() {
                unsafe {
                    let _ = SetWindowPos(
                        hwnd,
                        Some(HWND_TOPMOST),
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    );
                }
            }
        })
        .expect("failed to spawn display watcher");
}

pub fn show<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = main_window(app) {
        let _ = w.show();
    }
}

pub fn toggle_visibility<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = main_window(app) {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        } else {
            let _ = w.show();
        }
    }
}

/// Resizes the notch window (logical px) keeping it at the top centre.
#[tauri::command]
pub fn set_notch_size(window: WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    if !(width.is_finite() && height.is_finite() && width >= 40.0 && height >= 20.0 && width <= 1200.0 && height <= 800.0) {
        return Err("invalid notch size".into());
    }
    apply(&window, (width, height)).map_err(|e| e.to_string())
}

/// Called once the UI has rendered its first frame, so the window never shows
/// an unstyled or white frame.
#[tauri::command]
pub fn notch_ready(window: WebviewWindow) -> Result<(), String> {
    window.show().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn hide_notch(window: WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())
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
}
