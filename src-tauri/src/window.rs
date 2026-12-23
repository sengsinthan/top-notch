//! Notch window placement and hit-testing.
//!
//! The window has a fixed size (large enough for the biggest pill state) so it
//! never moves or resizes while the pill animates; resizing a transparent
//! WebView2 window mid-animation makes the content jump for a frame.
//!
//! So that the transparent part of the window never blocks the desktop, the UI
//! reports the pill's rectangle and a light cursor watcher makes the window
//! click-through (`set_ignore_cursor_events`) whenever the pointer is outside it.
//!
//! The notch sits on one monitor: the primary one, a chosen one, or (in
//! "follow mouse" mode) the one the pointer has rested on for a moment.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Monitor, Runtime, WebviewWindow};
use windows::Win32::Foundation::{POINT, RECT};
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTONULL,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetSystemMetrics, GetWindowRect, SetWindowPos, HWND_TOPMOST, SM_SWAPBUTTON, SWP_NOACTIVATE, SWP_NOMOVE,
    SWP_NOSIZE,
};

pub const MAIN: &str = "main";
pub const HOVER_EVENT: &str = "notch://hover";
pub const TOP_EDGE_EVENT: &str = "notch://top-edge";
const DISPLAY_CHECK: Duration = Duration::from_secs(2);
/// Off-screen position used while the notch is hidden (physical px).
const PARKED: i32 = -32000;
/// Cursor sampling interval (~30 Hz): responsive, and negligible CPU.
const CURSOR_POLL: Duration = Duration::from_millis(33);
/// The same while the notch is hidden (e.g. during a full-screen game): often
/// enough for follow-mouse mode.
const CURSOR_POLL_HIDDEN: Duration = Duration::from_millis(250);
/// In follow-mouse mode, how long the pointer must stay on another monitor
/// before the notch moves there (so sweeping across a monitor doesn't drag it along).
const FOLLOW_DELAY: Duration = Duration::from_millis(350);
/// How long the pointer must rest at the top of the screen to bring back a pill
/// that made room for a window, and how far it may drift meanwhile (physical px).
const EDGE_DELAY: Duration = Duration::from_millis(300);
const EDGE_DRIFT: i32 = 4;
/// How near the top counts where the edge doesn't stop the pointer (logical px).
const EDGE_REACH: f64 = 8.0;
/// How far the pill's shadow reaches past the hit rect (logical px): the window's
/// margins (16 px at the sides, 22 below; see layout.ts) less the hit rect's own
/// 6 px of padding.
const SHADOW_X: f64 = 10.0;
const SHADOW_BOTTOM: f64 = 16.0;

/// Which monitor the notch is on.
#[derive(Debug, Default, Clone, PartialEq)]
pub(crate) enum DisplayChoice {
    #[default]
    Primary,
    FollowCursor,
    /// A monitor by its system name (e.g. `\\.\DISPLAY2`); primary when it isn't connected.
    Named(String),
}

impl DisplayChoice {
    pub(crate) fn parse(s: &str) -> Self {
        match s {
            "" | "primary" => Self::Primary,
            "cursor" => Self::FollowCursor,
            name => Self::Named(name.to_string()),
        }
    }
}

/// Monitor rectangle in physical px: left, top, right, bottom.
pub(crate) type MonRect = (i32, i32, i32, i32);

/// The monitor the notch is placed on (physical px).
#[derive(Debug, Clone, Copy, PartialEq)]
struct Display {
    work: (i32, i32, u32), // work-area x, y, width
    monitor: MonRect,      // the whole monitor
    scale: f64,
}

/// Window geometry shared between commands and the watcher threads.
#[derive(Default)]
pub struct Placement {
    inner: Mutex<PlacementInner>,
}

#[derive(Default, Clone, PartialEq)]
struct PlacementInner {
    logical: (f64, f64),
    choice: DisplayChoice,
    display: Option<Display>,
    origin: Option<(i32, i32)>, // window top-left, physical px
    hit: Option<HitRect>,       // pill rectangle, logical px relative to the window
    /// The collapsed pill's width and lower edge (logical px), while it has to make
    /// room for windows (Settings → Behaviour → Hide over maximised windows).
    collapsed: Option<(f64, f64)>,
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

/// Index of the monitor that contains `point` (physical px), if any.
pub(crate) fn monitor_at(monitors: &[MonRect], point: (i32, i32)) -> Option<usize> {
    monitors
        .iter()
        .position(|m| point.0 >= m.0 && point.0 < m.2 && point.1 >= m.1 && point.1 < m.3)
}

/// Cursor position (physical screen px) → logical px relative to the window.
pub(crate) fn to_window_logical(cursor: (i32, i32), origin: (i32, i32), scale: f64) -> (f64, f64) {
    ((cursor.0 - origin.0) as f64 / scale, (cursor.1 - origin.1) as f64 / scale)
}

/// The pill with its shadow, from the window's top edge down: left, top, right,
/// bottom in physical px relative to the window. None for an empty hit rect.
pub(crate) fn pill_region(hit: HitRect, scale: f64) -> Option<(i32, i32, i32, i32)> {
    if hit.w <= 0.0 || hit.h <= 0.0 {
        return None;
    }
    Some((
        ((hit.x - SHADOW_X).max(0.0) * scale).floor() as i32,
        0,
        ((hit.x + hit.w + SHADOW_X) * scale).ceil() as i32,
        ((hit.y + hit.h + SHADOW_BOTTOM) * scale).ceil() as i32,
    ))
}

fn state<R: Runtime>(app: &AppHandle<R>) -> Option<PlacementInner> {
    app.try_state::<Placement>()
        .map(|p| p.inner.lock().unwrap_or_else(|e| e.into_inner()).clone())
}

fn update<R: Runtime>(app: &AppHandle<R>, f: impl FnOnce(&mut PlacementInner)) {
    if let Some(p) = app.try_state::<Placement>() {
        f(&mut p.inner.lock().unwrap_or_else(|e| e.into_inner()));
    }
}

fn mon_rect(m: &Monitor) -> MonRect {
    let (p, s) = (m.position(), m.size());
    (p.x, p.y, p.x + s.width as i32, p.y + s.height as i32)
}

fn cursor_pos() -> Option<(i32, i32)> {
    let mut pt = POINT::default();
    unsafe { GetCursorPos(&mut pt) }.ok().map(|_| (pt.x, pt.y))
}

/// The monitor the notch should be on for `choice`; the primary one as a fallback.
fn target_monitor<R: Runtime>(window: &WebviewWindow<R>, choice: &DisplayChoice) -> Option<Monitor> {
    let picked = match choice {
        DisplayChoice::Primary => None,
        DisplayChoice::FollowCursor => {
            let monitors = window.available_monitors().unwrap_or_default();
            let rects: Vec<MonRect> = monitors.iter().map(mon_rect).collect();
            cursor_pos().and_then(|pt| monitor_at(&rects, pt)).map(|i| monitors[i].clone())
        }
        DisplayChoice::Named(name) => window
            .available_monitors()
            .unwrap_or_default()
            .into_iter()
            .find(|m| m.name() == Some(name)),
    };
    picked
        .or_else(|| window.primary_monitor().ok().flatten())
        .or_else(|| window.current_monitor().ok().flatten())
}

fn display_of(m: &Monitor) -> Display {
    let area = m.work_area();
    Display {
        work: (area.position.x, area.position.y, area.size.width),
        monitor: mon_rect(m),
        scale: m.scale_factor(),
    }
}

fn apply<R: Runtime>(window: &WebviewWindow<R>, logical: (f64, f64)) -> Result<(), String> {
    let previous = state(window.app_handle()).unwrap_or_default();
    let display = display_of(&target_monitor(window, &previous.choice).ok_or("no monitor found")?);
    let (ax, ay, aw) = display.work;
    let r = top_center(ax, ay, aw, display.scale, logical);

    // While hidden the window stays parked off-screen; only remember the size.
    let visible = crate::visibility::is_visible(window.app_handle());
    if visible {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        unsafe {
            SetWindowPos(hwnd, Some(HWND_TOPMOST), r.x, r.y, r.w, r.h, SWP_NOACTIVATE).map_err(|e| e.message())?;
            // Moving onto a monitor with another scale makes Windows resize the
            // window for the new DPI (WM_DPICHANGED) during the call: set it again.
            if previous.display.map(|d| d.scale) != Some(display.scale) {
                let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), r.x, r.y, r.w, r.h, SWP_NOACTIVATE);
            }
        }
    }

    update(window.app_handle(), |p| {
        p.logical = logical;
        p.display = Some(display);
        p.origin = visible.then_some((r.x, r.y));
    });
    Ok(())
}

/// Whether the visible window is no longer where `apply` put it.
fn misplaced<R: Runtime>(window: &WebviewWindow<R>, p: &PlacementInner) -> bool {
    let Ok(hwnd) = window.hwnd() else { return false };
    let mut rect = RECT::default();
    if unsafe { GetWindowRect(hwnd, &mut rect) }.is_err() {
        return false;
    }
    is_misplaced(p, Rect { x: rect.left, y: rect.top, w: rect.right - rect.left, h: rect.bottom - rect.top })
}

/// `misplaced` for a window that is at `now`. No origin means it's still parked
/// although the notch is shown: showing and hiding it at the same moment (from two
/// threads) can end in the wrong order, and placing it can fail.
fn is_misplaced(p: &PlacementInner, now: Rect) -> bool {
    let (Some((x, y)), Some(d)) = (p.origin, p.display) else { return true };
    let want = top_center(d.work.0, d.work.1, d.work.2, d.scale, p.logical);
    now != Rect { x, y, ..want }
}

/// Whether any of the window is on a monitor (it isn't while parked).
fn on_screen<R: Runtime>(window: &WebviewWindow<R>) -> bool {
    window.hwnd().is_ok_and(|hwnd| !unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONULL) }.is_invalid())
}

/// Where the visible pill and its shadow are in the notch window (see
/// `pill_region`); None while the notch is hidden or not laid out yet.
pub fn pill_area<R: Runtime>(app: &AppHandle<R>) -> Option<(i32, i32, i32, i32)> {
    let p = state(app)?;
    p.origin?;
    pill_region(p.hit?, p.display?.scale)
}

/// Whether the primary mouse button is held: the right one when the buttons are
/// swapped (GetAsyncKeyState reads the physical buttons).
pub fn primary_button_down() -> bool {
    unsafe {
        let vk = if GetSystemMetrics(SM_SWAPBUTTON) != 0 { VK_RBUTTON } else { VK_LBUTTON };
        (GetAsyncKeyState(vk.0 as i32) as u16 & 0x8000) != 0
    }
}

/// Where the collapsed pill belongs on the screen (physical px), while it has to
/// make room for windows there.
pub fn collapsed_area<R: Runtime>(app: &AppHandle<R>) -> Option<MonRect> {
    collapsed_rect(&state(app)?)
}

fn collapsed_rect(p: &PlacementInner) -> Option<MonRect> {
    let (size, d) = (p.collapsed?, p.display?);
    let r = top_center(d.work.0, d.work.1, d.work.2, d.scale, size);
    Some((r.x, r.y, r.x + r.w, r.y + r.h))
}

/// The whole rectangle of the monitor the notch is on (physical px), used to
/// decide whether a full-screen app covers it.
pub fn notch_monitor<R: Runtime>(app: &AppHandle<R>) -> Option<MonRect> {
    state(app).and_then(|p| p.display).map(|d| d.monitor)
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

/// Re-places the window when its monitor's resolution, work area or scale
/// changes, when the chosen monitor is (dis)connected, or when something else
/// moved the window (or parks it again, if it's hidden), and re-asserts topmost
/// (Windows can drop it when the taskbar or a full-screen app is activated).
pub fn watch_display<R: Runtime>(app: AppHandle<R>) {
    crate::start_thread("display-watch", move || loop {
        std::thread::sleep(DISPLAY_CHECK);
        let Some(window) = main_window(&app) else { break };
        if !crate::visibility::is_visible(&app) {
            // Asked again last: it may have been shown just now.
            if on_screen(&window) && !crate::visibility::is_visible(&app) {
                log::info!("notch is hidden but on screen, parking it");
                park(&app);
            }
            continue;
        }
        let Some(current) = state(&app) else { continue };
        if current.logical.0 <= 0.0 {
            continue;
        }
        let Some(monitor) = target_monitor(&window, &current.choice) else { continue };
        if current.display != Some(display_of(&monitor)) || misplaced(&window, &current) {
            log::info!("display changed, repositioning notch");
            let _ = apply(&window, current.logical);
        } else if let Ok(hwnd) = window.hwnd() {
            unsafe {
                let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            }
        }
    });
}

/// Whole rectangle of the monitor under `pt` (cheap: no Tauri round trip).
fn monitor_under(pt: (i32, i32)) -> Option<MonRect> {
    unsafe {
        let m = MonitorFromPoint(POINT { x: pt.0, y: pt.1 }, MONITOR_DEFAULTTONEAREST);
        let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        GetMonitorInfoW(m, &mut info).as_bool().then(|| {
            let r = info.rcMonitor;
            (r.left, r.top, r.right, r.bottom)
        })
    }
}

/// Whether the pointer is at the top of the screen where the collapsed pill
/// belongs. With more screen above it (`open`: another monitor, or a taskbar at the
/// top) the edge doesn't stop the pointer, so being near it is enough.
fn at_top_edge(pill: MonRect, pt: (i32, i32), open: bool, scale: f64) -> bool {
    let reach = if open { (EDGE_REACH * scale) as i32 } else { 1 };
    (pill.0..pill.2).contains(&pt.0) && (pill.1..=pill.1 + reach).contains(&pt.1)
}

/// Tells a pointer resting at the top of the screen from one on its way to
/// something up there (a browser's tabs): it stays put for a moment, unclicked.
#[derive(Default)]
struct EdgeRest {
    /// Since when it has been at this x.
    since: Option<(Instant, i32)>,
    clicked: bool,
    resting: bool,
}

impl EdgeRest {
    /// `x` is the pointer's while it's at the edge. Returns whether it rests there,
    /// when that has changed.
    fn step(&mut self, x: Option<i32>, clicked: bool, now: Instant) -> Option<bool> {
        let was = self.resting;
        if let Some(x) = x {
            self.clicked |= clicked;
            let (since, at) = *self.since.get_or_insert((now, x));
            if (x - at).abs() > EDGE_DRIFT {
                self.since = Some((now, x));
            } else if !self.clicked && now.duration_since(since) >= EDGE_DELAY {
                self.resting = true; // until it leaves the edge
            }
        } else {
            *self = Self::default();
        }
        (self.resting != was).then_some(self.resting)
    }
}

/// Makes the window click-through outside the pill and tells the UI when the
/// pointer enters or leaves it (the webview can't see the pointer while
/// click-through, so this replaces DOM hover events).
pub fn watch_cursor<R: Runtime>(app: AppHandle<R>) {
    crate::start_thread("cursor-watch", move || {
        let mut inside_last: Option<bool> = None;
        // The left button, at the last sample, and whether it was pressed over the pill.
        let mut was_down = false;
        let mut pressed_inside = false;
        let mut edge = EdgeRest::default();
        // Follow mouse: since when the pointer has been on another monitor.
        let mut away_since: Option<Instant> = None;
        let mut poll = CURSOR_POLL;
        loop {
            std::thread::sleep(poll);
            let Some(window) = main_window(&app) else { break };
            let Some(p) = state(&app) else { continue };
            poll = if p.origin.is_some() { CURSOR_POLL } else { CURSOR_POLL_HIDDEN };
            let Some(pt) = cursor_pos() else { continue };
            let buttons = [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON].map(|k| unsafe { GetAsyncKeyState(k.0 as i32) } as u16);
            let button_down = buttons[0] & 0x8000 != 0;

            if p.choice == DisplayChoice::FollowCursor && p.logical.0 > 0.0 {
                let current = p.display.map(|d| d.monitor);
                // Not while a button is held: a drag that started on the pill keeps it put.
                let away = !button_down && monitor_under(pt).is_some_and(|m| Some(m) != current);
                match away_since {
                    _ if !away => away_since = None,
                    None => away_since = Some(Instant::now()),
                    Some(t) if t.elapsed() >= FOLLOW_DELAY => {
                        away_since = None;
                        log::info!("pointer rests on another monitor, moving notch");
                        let _ = apply(&window, p.logical);
                        continue;
                    }
                    Some(_) => {}
                }
            }

            let (Some(origin), Some(display), Some(hit)) = (p.origin, p.display, p.hit) else {
                continue;
            };
            let (x, y) = to_window_logical(pt, origin, display.scale);
            let in_rect = hit.contains(x, y);
            let pressed = button_down && !was_down;
            if pressed {
                pressed_inside = in_rect;
            }
            was_down = button_down;
            if let Some(pill) = collapsed_rect(&p) {
                let above = POINT { x: pt.0, y: pill.1 - 1 };
                let open = !unsafe { MonitorFromPoint(above, MONITOR_DEFAULTTONULL) }.is_invalid();
                let at_edge = at_top_edge(pill, pt, open, display.scale);
                // The low bit: pressed since the last sample, however briefly (a touchpad
                // tap). Windows gives it to whoever asks first, so a second copy of the app
                // can miss one. A button held since before (files being dragged) is no click.
                let clicked = pressed || buttons.iter().any(|b| b & 1 != 0);
                if let Some(resting) = edge.step(at_edge.then_some(pt.0), clicked, Instant::now()) {
                    let _ = app.emit(TOP_EDGE_EVENT, resting);
                }
            }
            // Keep receiving input while a drag that started on the pill continues
            // (e.g. scrubbing the progress bar past its end, or dragging a file off
            // the shelf). Not for a drag that started elsewhere and only passes over
            // the pill (files dragged from Explorer): it must be let go as it leaves.
            let inside = in_rect || (button_down && pressed_inside && inside_last == Some(true));
            if inside_last != Some(inside) {
                inside_last = Some(inside);
                let _ = window.set_ignore_cursor_events(!inside);
                let _ = app.emit(HOVER_EVENT, inside);
            }
        }
    });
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

/// Watches for windows under the collapsed pill, `width` wide and down to `bottom`
/// (logical px), and for the pointer resting at the top of the screen there. A
/// width of 0 stops that.
#[tauri::command]
pub fn watch_over_window(app: AppHandle, width: f64, bottom: f64) -> Result<(), String> {
    if !(width.is_finite() && bottom.is_finite() && (0.0..=1200.0).contains(&width) && (0.0..=800.0).contains(&bottom)) {
        return Err("invalid pill".into());
    }
    update(&app, |p| p.collapsed = (width > 0.0).then_some((width, bottom)));
    Ok(())
}

/// Chooses the notch's monitor: `primary`, `cursor` (follow mouse) or a
/// monitor id from `list_displays`.
#[tauri::command]
pub fn set_notch_display(app: AppHandle, choice: String) {
    let choice = DisplayChoice::parse(&choice);
    let changed = state(&app).is_some_and(|p| p.choice != choice);
    if changed {
        log::info!("notch display: {choice:?}");
        update(&app, |p| p.choice = choice);
        place(&app);
    }
}

#[derive(Serialize)]
pub struct DisplayInfo {
    /// Pass to `set_notch_display`.
    id: String,
    /// e.g. "Display 2 · 2560×1440".
    label: String,
    primary: bool,
}

/// Connected monitors, left to right.
#[tauri::command]
pub fn list_displays(window: WebviewWindow) -> Vec<DisplayInfo> {
    let primary = window.primary_monitor().ok().flatten().and_then(|m| m.name().cloned());
    let mut monitors = window.available_monitors().unwrap_or_default();
    monitors.sort_by_key(|m| (m.position().x, m.position().y));
    monitors
        .iter()
        .enumerate()
        .filter_map(|(i, m)| {
            let id = m.name()?.clone();
            let size = m.size();
            Some(DisplayInfo {
                label: format!("{} · {}×{}", display_label(&id, i), size.width, size.height),
                primary: primary.as_ref() == Some(&id),
                id,
            })
        })
        .collect()
}

/// "Display N" from a system name like `\\.\DISPLAY2`, or from its position.
pub(crate) fn display_label(name: &str, index: usize) -> String {
    let start = name.trim_end_matches(|c: char| c.is_ascii_digit()).len();
    match &name[start..] {
        "" => format!("Display {}", index + 1),
        n => format!("Display {n}"),
    }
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
    fn notices_a_window_that_is_not_in_its_place() {
        let display = Display { work: (0, 0, 1920), monitor: (0, 0, 1920, 1080), scale: 1.0 };
        let placed =
            PlacementInner { logical: (300.0, 60.0), display: Some(display), origin: Some((810, 0)), ..Default::default() };
        let at = |x, y| Rect { x, y, w: 300, h: 60 };
        assert!(!is_misplaced(&placed, at(810, 0)));
        assert!(is_misplaced(&placed, at(700, 0)), "moved by something else");
        assert!(is_misplaced(&placed, Rect { x: 810, y: 0, w: 450, h: 90 }), "resized");
        assert!(is_misplaced(&placed, at(PARKED, PARKED)), "parked, but believed to be in place");
        let parked = PlacementInner { origin: None, ..placed };
        assert!(is_misplaced(&parked, at(PARKED, PARKED)), "shown, but still parked");
    }

    #[test]
    fn finds_monitor_under_point() {
        // Primary 1920×1080 at the origin, one monitor to its left, one above.
        let mons = [(0, 0, 1920, 1080), (-2560, -360, 0, 1080), (0, -1440, 2560, 0)];
        assert_eq!(monitor_at(&mons, (100, 100)), Some(0));
        assert_eq!(monitor_at(&mons, (-1, 500)), Some(1));
        assert_eq!(monitor_at(&mons, (1919, 1079)), Some(0));
        assert_eq!(monitor_at(&mons, (1920, 500)), None, "right edge is exclusive");
        assert_eq!(monitor_at(&mons, (10, -1)), Some(2));
    }

    #[test]
    fn parses_display_choice() {
        assert_eq!(DisplayChoice::parse("primary"), DisplayChoice::Primary);
        assert_eq!(DisplayChoice::parse(""), DisplayChoice::Primary);
        assert_eq!(DisplayChoice::parse("cursor"), DisplayChoice::FollowCursor);
        assert_eq!(DisplayChoice::parse(r"\\.\DISPLAY2"), DisplayChoice::Named(r"\\.\DISPLAY2".into()));
    }

    #[test]
    fn labels_displays() {
        assert_eq!(display_label(r"\\.\DISPLAY2", 0), "Display 2");
        assert_eq!(display_label(r"\\.\DISPLAY12", 0), "Display 12");
        assert_eq!(display_label("Generic", 1), "Display 2");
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

    #[test]
    fn pill_region_takes_in_the_shadow() {
        // The shelf (420×150) in a 452 px wide window with a 0 px gap: hit rect 10, 0, 432, 162.
        let hit = HitRect { x: 10.0, y: 0.0, w: 432.0, h: 162.0 };
        assert_eq!(pill_region(hit, 1.0), Some((0, 0, 452, 178)));
        assert_eq!(pill_region(hit, 1.5), Some((0, 0, 678, 267)));
        // A narrower pill keeps its shadow on both sides, from the top of the window.
        let compact = HitRect { x: 88.0, y: 2.0, w: 276.0, h: 48.0 };
        assert_eq!(pill_region(compact, 1.25), Some((97, 0, 468, 83)));
        assert_eq!(pill_region(HitRect::default(), 1.0), None);
    }

    #[test]
    fn finds_the_collapsed_pill_on_the_screen() {
        // At 150% on a monitor to the right, below a taskbar at the top.
        let display = Display { work: (1920, 48, 2560), monitor: (1920, 0, 4480, 1440), scale: 1.5 };
        let p = PlacementInner { display: Some(display), collapsed: Some((264.0, 44.0)), ..Default::default() };
        assert_eq!(collapsed_rect(&p), Some((3002, 48, 3398, 114)));
        assert_eq!(collapsed_rect(&PlacementInner { collapsed: None, ..p }), None, "setting off");
    }

    #[test]
    fn the_edge_reaches_further_where_nothing_stops_the_pointer() {
        let pill = (828, 0, 1092, 36);
        assert!(at_top_edge(pill, (960, 1), false, 1.0));
        assert!(!at_top_edge(pill, (960, 2), false, 1.0));
        assert!(!at_top_edge(pill, (1092, 0), false, 1.0), "beside the pill's place");
        // Another monitor above: it has to be near, and still on this one.
        assert!(at_top_edge(pill, (960, 12), true, 1.5));
        assert!(!at_top_edge(pill, (960, 13), true, 1.5));
        assert!(!at_top_edge(pill, (960, -1), true, 1.5));
    }

    #[test]
    fn tells_a_pointer_resting_at_the_edge() {
        let t0 = Instant::now();
        let at = |ms| t0 + Duration::from_millis(ms);
        let mut edge = EdgeRest::default();
        assert_eq!(edge.step(Some(900), false, at(0)), None);
        assert_eq!(edge.step(Some(902), false, at(200)), None, "not for long enough");
        assert_eq!(edge.step(Some(902), false, at(300)), Some(true));
        assert_eq!(edge.step(Some(990), true, at(400)), None, "until it leaves");
        assert_eq!(edge.step(None, false, at(500)), Some(false));
        // On its way to a tab: still moving, then a click, then staying there to read.
        assert_eq!(edge.step(Some(900), false, at(600)), None);
        assert_eq!(edge.step(Some(960), false, at(950)), None);
        assert_eq!(edge.step(Some(960), true, at(1100)), None);
        assert_eq!(edge.step(Some(960), false, at(9000)), None);
        // Away and back: it counts again.
        assert_eq!(edge.step(None, false, at(9100)), None);
        assert_eq!(edge.step(Some(960), false, at(9200)), None);
        assert_eq!(edge.step(Some(960), false, at(9500)), Some(true));
    }
}
