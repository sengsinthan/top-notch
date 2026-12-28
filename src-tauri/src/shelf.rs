//! File shelf: files dropped on the notch are held there, by reference (their
//! paths, nothing is copied), until they are dragged out again or removed.
//!
//! Rust owns the list: files only get on it through a real drop on the window,
//! and the UI's commands name items by id, never by path, so the page can only
//! open or drag what the user put there. The list is kept in `shelf.json` in
//! the app's local data folder. Files that no longer exist are dropped from it
//! at startup, after a drag out (which can move them away: checked for a while,
//! as Explorer moves them a moment after the drop) and when one is opened.
//! Files on a drive or share that isn't connected just now are kept.
//!
//! The file system is only touched on worker threads, outside the list's lock:
//! a file on a sleeping drive or an offline share can take seconds to answer,
//! and the main thread runs the window, the drops and the commands.
//!
//! Dragging out uses the shell's own drag and drop (`SHDoDragDrop`) on the main
//! thread, so Explorer, mail clients, browsers and chat apps all accept the
//! files and the usual drag image is shown.

use std::collections::HashMap;
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use base64::Engine;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime, State, WebviewWindow};
use windows::Win32::Foundation::{HWND, SIZE};
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, CreateRectRgn, DeleteDC, DeleteObject, GetDIBits, GetObjectW, SetWindowRgn, BITMAP, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP,
};
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, IBindCtx, IDataObject, COINIT_APARTMENTTHREADED};
use windows::Win32::System::Ole::{IDropSource, DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_MOVE};
use windows::Win32::UI::Shell::Common::ITEMIDLIST;
use windows::Win32::UI::Shell::{
    ILCreateFromPathW, ILFree, IShellItemImageFactory, SHCreateItemFromParsingName, SHCreateShellItemArrayFromIDLists,
    SHDoDragDrop, SHOpenFolderAndSelectItems, ShellExecuteW, BHID_DataObject, SIIGBF_RESIZETOFIT,
};
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use windows::core::{w, PCWSTR};

pub const ITEMS_EVENT: &str = "shelf://items";
/// The oldest files fall off beyond this many.
const MAX_ITEMS: usize = 48;
/// Icon / thumbnail size in physical px (shown at 40 logical px, sharp up to 160 %).
const ICON_PX: i32 = 64;
const FILE_NAME: &str = "shelf.json";
/// After a drag out, the waits between checks for dragged files that were moved
/// away (Explorer moves them on a thread of its own after the drop): 30 s in all.
const RECHECKS: [Duration; 5] = [
    Duration::ZERO,
    Duration::from_secs(1),
    Duration::from_secs(2),
    Duration::from_secs(7),
    Duration::from_secs(20),
];

#[derive(Clone)]
struct Item {
    id: u64,
    path: PathBuf,
    is_dir: bool,
    /// PNG data URL; filled in the background after the file is added.
    icon: Option<String>,
}

/// What the UI sees of an item.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ItemView {
    id: u64,
    name: String,
    path: String,
    is_dir: bool,
    icon: Option<String>,
}

#[derive(Default)]
pub struct Shelf {
    items: Mutex<Vec<Item>>,
    next_id: AtomicU64,
    /// A drag out is in progress: drops (onto the notch itself) are ignored meanwhile.
    dragging: AtomicBool,
    /// Turned off in Settings: drops are ignored, and what is on the shelf stays for when it's back on.
    off: AtomicBool,
    /// Held while shelf.json is written, so the last save writes the latest list.
    saving: Mutex<()>,
}

impl Shelf {
    fn items(&self) -> std::sync::MutexGuard<'_, Vec<Item>> {
        self.items.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn takes_drops(&self) -> bool {
        !self.off.load(Ordering::SeqCst) && !self.dragging.load(Ordering::SeqCst)
    }

    /// Puts `found` files (each with whether it's a folder) on the shelf: ahead
    /// of what is there if `first`, else after it. Each file once, the oldest
    /// falling off beyond `MAX_ITEMS`; files already on it keep their ids and icons.
    fn put(&self, found: Vec<(PathBuf, bool)>, first: bool) {
        let incoming: Vec<PathBuf> = found.iter().map(|(p, _)| p.clone()).collect();
        let mut items = self.items();
        let current: Vec<PathBuf> = items.iter().map(|i| i.path.clone()).collect();
        let order = if first { merge(&current, &incoming, MAX_ITEMS) } else { merge(&incoming, &current, MAX_ITEMS) };
        let old = std::mem::take(&mut *items);
        *items = order
            .into_iter()
            .map(|path| match old.iter().find(|i| same_path(&i.path, &path)) {
                Some(item) => item.clone(),
                None => Item {
                    id: self.next_id.fetch_add(1, Ordering::Relaxed) + 1,
                    is_dir: found.iter().any(|(p, dir)| *dir && *p == path),
                    path,
                    icon: None,
                },
            })
            .collect();
    }
}

/// Runs `f` on a worker thread (see the module notes on the file system).
fn in_background(f: impl FnOnce() + Send + 'static) {
    crate::start_thread("shelf", f);
}

/// Those of `paths` that exist, each with whether it's a folder. Worker threads only.
fn existing(paths: Vec<PathBuf>) -> Vec<(PathBuf, bool)> {
    paths.into_iter().filter_map(|p| std::fs::metadata(&p).ok().map(|m| (p, m.is_dir()))).collect()
}

/// Whether `path` is a folder, or why that can't be told. Worker threads only.
fn probe(path: &Path) -> io::Result<bool> {
    std::fs::metadata(path).map(|m| m.is_dir())
}

/// The drive or share a path is on: "C:\", "\\server\share\".
fn root_of(path: &Path) -> &Path {
    path.ancestors().last().unwrap_or(path)
}

/// What became of a file on the shelf.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Found {
    There { is_dir: bool },
    /// Moved away, renamed or deleted: its drive answers, but it isn't there.
    Gone,
    /// Its drive or share isn't connected (or can't be read) just now.
    Offline,
}

/// Looks for a file on the shelf. `roots` remembers which drives and shares
/// answer, so one that's offline (which can take seconds to tell) is asked once.
fn look(path: &Path, roots: &mut HashMap<PathBuf, bool>, probe: impl Fn(&Path) -> io::Result<bool>) -> Found {
    let root = root_of(path);
    if !*roots.entry(root.to_path_buf()).or_insert_with(|| probe(root).is_ok()) {
        return Found::Offline;
    }
    match probe(path) {
        Ok(is_dir) => Found::There { is_dir },
        Err(e) if e.kind() == io::ErrorKind::NotFound => Found::Gone,
        Err(_) => Found::Offline,
    }
}

/// The saved files to put back on the shelf, each with whether it's a folder:
/// all but the ones that are gone. (An offline one counts as a file; that only
/// decides which icon stands in until its own can be read.)
fn still_shelved(saved: Vec<PathBuf>, probe: impl Fn(&Path) -> io::Result<bool>) -> Vec<(PathBuf, bool)> {
    let mut roots = HashMap::new();
    saved
        .into_iter()
        .filter_map(|p| match look(&p, &mut roots, &probe) {
            Found::There { is_dir } => Some((p, is_dir)),
            Found::Offline => Some((p, false)),
            Found::Gone => None,
        })
        .collect()
}

/// Paths compared as Windows compares them: case-insensitively, either slash.
fn same_path(a: &Path, b: &Path) -> bool {
    let norm = |p: &Path| p.to_string_lossy().replace('/', "\\").trim_end_matches('\\').to_lowercase();
    norm(a) == norm(b)
}

/// The shelf after dropping `incoming` on `existing`: the new files first (in
/// the order dropped), each file once, at most `max` (the oldest fall off).
pub(crate) fn merge(existing: &[PathBuf], incoming: &[PathBuf], max: usize) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::with_capacity(existing.len() + incoming.len());
    for p in incoming.iter().chain(existing) {
        if !out.iter().any(|q| same_path(p, q)) {
            out.push(p.clone());
        }
    }
    out.truncate(max);
    out
}

/// File name for display; the whole path for a drive root ("C:\").
fn display_name(path: &Path) -> String {
    path.file_name().map_or_else(|| path.to_string_lossy().into_owned(), |n| n.to_string_lossy().into_owned())
}

fn view(item: &Item) -> ItemView {
    ItemView {
        id: item.id,
        name: display_name(&item.path),
        path: item.path.to_string_lossy().into_owned(),
        is_dir: item.is_dir,
        icon: item.icon.clone(),
    }
}

fn snapshot<R: Runtime>(app: &AppHandle<R>) -> Vec<ItemView> {
    app.try_state::<Shelf>().map(|s| s.items().iter().map(view).collect()).unwrap_or_default()
}

fn emit<R: Runtime>(app: &AppHandle<R>) {
    let _ = app.emit(ITEMS_EVENT, snapshot(app));
}

fn store_path<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    app.path().app_local_data_dir().ok().map(|d| d.join(FILE_NAME))
}

fn save<R: Runtime>(app: &AppHandle<R>) {
    let (Some(shelf), Some(file)) = (app.try_state::<Shelf>(), store_path(app)) else { return };
    let _saving = shelf.saving.lock().unwrap_or_else(|e| e.into_inner());
    let paths: Vec<String> = shelf.items().iter().map(|i| i.path.to_string_lossy().into_owned()).collect();
    // Written whole, then put in place of the old file: quitting mid-write can't leave half a list.
    let temp = file.with_extension("json.tmp");
    let result = file
        .parent()
        .map_or(Ok(()), std::fs::create_dir_all)
        .and_then(|_| std::fs::write(&temp, serde_json::to_vec(&paths).unwrap_or_default()))
        .and_then(|_| std::fs::rename(&temp, &file));
    if let Err(e) = result {
        log::warn!("shelf not saved: {e}");
    }
}

/// After the list changed: tells the UI and saves it (on a worker thread, as
/// commands run on the main thread).
fn changed<R: Runtime>(app: &AppHandle<R>) {
    emit(app);
    let app = app.clone();
    in_background(move || save(&app));
}

/// Reads the saved shelf (startup), skipping files that are gone.
pub fn load<R: Runtime>(app: &AppHandle<R>) {
    let app = app.clone();
    in_background(move || {
        let Some(file) = store_path(&app) else { return };
        let Ok(bytes) = std::fs::read(&file) else { return };
        let saved: Vec<String> = match serde_json::from_slice(&bytes) {
            Ok(saved) => saved,
            Err(e) => {
                log::warn!("saved shelf not readable: {e}");
                return;
            }
        };
        let saved: Vec<PathBuf> = saved.into_iter().map(PathBuf::from).take(MAX_ITEMS).collect();
        let count = saved.len();
        let found = still_shelved(saved, probe);
        log::info!("shelf: {count} saved file(s), {} kept", found.len());
        let Some(shelf) = app.try_state::<Shelf>() else { return };
        // Files dropped while this ran are newer: they stay first.
        shelf.put(found, false);
        changed(&app);
        load_icons(app.clone());
    });
}

/// Files dropped on the notch (called on the main thread).
pub fn add<R: Runtime>(app: &AppHandle<R>, dropped: &[PathBuf]) {
    let Some(shelf) = app.try_state::<Shelf>() else { return };
    if !shelf.takes_drops() || dropped.is_empty() {
        return;
    }
    log::info!("shelf: {} file(s) dropped", dropped.len());
    let (app, dropped) = (app.clone(), dropped.to_vec());
    in_background(move || {
        let found = existing(dropped);
        let Some(shelf) = app.try_state::<Shelf>() else { return };
        if found.is_empty() {
            return;
        }
        shelf.put(found, true);
        changed(&app);
        load_icons(app.clone());
    });
}

/// Takes those of `ids` whose files are gone (moved away, renamed, deleted) off
/// the shelf. Worker threads only. Returns how many of `ids` are still on it.
fn drop_missing<R: Runtime>(app: &AppHandle<R>, ids: &[u64]) -> usize {
    let Some(shelf) = app.try_state::<Shelf>() else { return 0 };
    let check: Vec<(u64, PathBuf)> =
        shelf.items().iter().filter(|i| ids.contains(&i.id)).map(|i| (i.id, i.path.clone())).collect();
    let mut roots = HashMap::new();
    let gone: Vec<u64> =
        check.iter().filter(|(_, p)| look(p, &mut roots, probe) == Found::Gone).map(|(id, _)| *id).collect();
    if !gone.is_empty() {
        shelf.items().retain(|i| !gone.contains(&i.id));
        log::info!("shelf: {} file(s) no longer there", gone.len());
        changed(app);
    }
    check.len() - gone.len()
}

/// After a drag out: takes the dragged files off the shelf once they're gone.
/// Explorer moves files a moment after the drop, so this checks for a while,
/// until none of them are left on the shelf.
fn recheck_dragged<R: Runtime>(app: AppHandle<R>, ids: Vec<u64>) {
    in_background(move || {
        for wait in RECHECKS {
            std::thread::sleep(wait);
            if drop_missing(&app, &ids) == 0 {
                break;
            }
        }
    });
}

fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain(Some(0)).collect()
}

/// Runs `f` on a new thread with COM (single-threaded apartment), as the shell expects.
fn on_sta_thread(f: impl FnOnce() + Send + 'static) {
    crate::start_thread("shelf-shell", move || {
        let com = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok();
        f();
        if com {
            unsafe { CoUninitialize() };
        }
    });
}

/// Fills in the icons (thumbnails for pictures and videos) that are missing.
/// Each drive or share has its own thread, so one that's offline doesn't hold up
/// the other files' icons.
fn load_icons<R: Runtime>(app: AppHandle<R>) {
    let Some(shelf) = app.try_state::<Shelf>() else { return };
    let mut missing: HashMap<PathBuf, Vec<(u64, PathBuf)>> = HashMap::new();
    for i in shelf.items().iter().filter(|i| i.icon.is_none()) {
        missing.entry(root_of(&i.path).to_path_buf()).or_default().push((i.id, i.path.clone()));
    }
    for files in missing.into_values() {
        let app = app.clone();
        on_sta_thread(move || {
            let icons: Vec<(u64, String)> =
                files.into_iter().filter_map(|(id, path)| icon_data_url(&path).map(|icon| (id, icon))).collect();
            if icons.is_empty() {
                return;
            }
            if let Some(shelf) = app.try_state::<Shelf>() {
                for item in shelf.items().iter_mut() {
                    if let Some((_, icon)) = icons.iter().find(|(id, _)| *id == item.id) {
                        item.icon = Some(icon.clone());
                    }
                }
            }
            emit(&app);
        });
    }
}

/// The file's thumbnail or icon, as Explorer shows it, as a PNG data URL.
fn icon_data_url(path: &Path) -> Option<String> {
    let path = wide(path);
    unsafe {
        let factory: IShellItemImageFactory = SHCreateItemFromParsingName(PCWSTR(path.as_ptr()), None::<&IBindCtx>).ok()?;
        let bitmap = factory.GetImage(SIZE { cx: ICON_PX, cy: ICON_PX }, SIIGBF_RESIZETOFIT).ok()?;
        let png = bitmap_png(bitmap);
        let _ = DeleteObject(bitmap.into());
        Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png?)))
    }
}

unsafe fn bitmap_png(bitmap: HBITMAP) -> Option<Vec<u8>> {
    let mut bm = BITMAP::default();
    if unsafe { GetObjectW(bitmap.into(), size_of::<BITMAP>() as i32, Some(&mut bm as *mut _ as *mut _)) } == 0 {
        return None;
    }
    let (w, h) = (bm.bmWidth, bm.bmHeight.abs());
    if w <= 0 || h <= 0 || w > 1024 || h > 1024 {
        return None;
    }
    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h, // top-down rows
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut pixels = vec![0u8; (w * h * 4) as usize];
    let lines = unsafe {
        let dc = CreateCompatibleDC(None);
        let lines = GetDIBits(dc, bitmap, 0, h as u32, Some(pixels.as_mut_ptr().cast()), &mut info, DIB_RGB_COLORS);
        let _ = DeleteDC(dc);
        lines
    };
    if lines != h {
        return None;
    }
    to_rgba(&mut pixels);
    let mut png = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png, w as u32, h as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.write_header().ok()?.write_image_data(&pixels).ok()?;
    }
    Some(png)
}

/// Shell bitmaps are BGRA with premultiplied alpha (or no alpha at all, all
/// zero): to straight RGBA, as PNG wants.
pub(crate) fn to_rgba(pixels: &mut [u8]) {
    let has_alpha = pixels.as_chunks::<4>().0.iter().any(|p| p[3] != 0);
    for p in pixels.as_chunks_mut::<4>().0 {
        p.swap(0, 2);
        if !has_alpha {
            p[3] = 255;
        } else if p[3] > 0 && p[3] < 255 {
            let a = p[3] as u32;
            for c in &mut p[..3] {
                *c = ((*c as u32 * 255 + a / 2) / a).min(255) as u8;
            }
        }
    }
}

fn path_of<R: Runtime>(app: &AppHandle<R>, id: u64) -> Result<PathBuf, String> {
    let shelf = app.try_state::<Shelf>().ok_or("no shelf")?;
    let path = shelf.items().iter().find(|i| i.id == id).map(|i| i.path.clone()).ok_or("not on the shelf")?;
    Ok(path)
}

/// Turns the shelf on or off (it starts on).
#[tauri::command]
pub fn shelf_set_enabled(shelf: State<'_, Shelf>, on: bool) {
    shelf.off.store(!on, Ordering::SeqCst);
}

#[tauri::command]
pub fn shelf_items(app: AppHandle) -> Vec<ItemView> {
    snapshot(&app)
}

#[tauri::command]
pub fn shelf_remove(app: AppHandle, id: u64) {
    let Some(shelf) = app.try_state::<Shelf>() else { return };
    shelf.items().retain(|i| i.id != id);
    changed(&app);
}

#[tauri::command]
pub fn shelf_clear(app: AppHandle) {
    let Some(shelf) = app.try_state::<Shelf>() else { return };
    shelf.items().clear();
    log::info!("shelf cleared");
    changed(&app);
}

/// Opens the file with its default app (a folder in Explorer).
#[tauri::command]
pub fn shelf_open(app: AppHandle, id: u64) -> Result<(), String> {
    let path = path_of(&app, id)?;
    on_sta_thread(move || {
        // Gone since it was put on the shelf (or since the last check): its tile goes.
        if drop_missing(&app, &[id]) == 0 {
            return;
        }
        let file = wide(&path);
        let r = unsafe { ShellExecuteW(None, w!("open"), PCWSTR(file.as_ptr()), None, None, SW_SHOWNORMAL) };
        // ShellExecute reports success as a value above 32.
        if r.0 as usize <= 32 {
            log::warn!("shelf: could not open a file ({})", r.0 as usize);
        }
    });
    Ok(())
}

/// Shows the file, selected, in its Explorer folder.
#[tauri::command]
pub fn shelf_reveal(app: AppHandle, id: u64) -> Result<(), String> {
    let path = path_of(&app, id)?;
    on_sta_thread(move || unsafe {
        if drop_missing(&app, &[id]) == 0 {
            return;
        }
        let pidl = ILCreateFromPathW(PCWSTR(wide(&path).as_ptr()));
        if pidl.is_null() {
            return;
        }
        if let Err(e) = SHOpenFolderAndSelectItems(pidl, None, 0) {
            log::warn!("shelf: could not show a file in Explorer: {e}");
        }
        ILFree(Some(pidl));
    });
    Ok(())
}

/// Starts dragging these items out of the notch (call while the mouse button is
/// held). Resolves when the drag ends: true if they were dropped somewhere.
#[tauri::command]
pub async fn shelf_drag_out(app: AppHandle, window: WebviewWindow, ids: Vec<u64>) -> Result<bool, String> {
    let shelf = app.try_state::<Shelf>().ok_or("no shelf")?;
    let paths: Vec<PathBuf> = shelf.items().iter().filter(|i| ids.contains(&i.id)).map(|i| i.path.clone()).collect();
    // Only what's there now: on the main thread, the shell would wait for an offline share.
    let paths = tauri::async_runtime::spawn_blocking(move || {
        let mut roots = HashMap::new();
        let there = |p: &PathBuf| matches!(look(p, &mut roots, probe), Found::There { .. });
        paths.into_iter().filter(there).collect::<Vec<_>>()
    })
    .await
    .map_err(|e| e.to_string())?;
    if paths.is_empty() {
        recheck_dragged(app.clone(), ids);
        return Ok(false);
    }
    // HWND isn't Send: pass its value.
    let hwnd = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    let pill = crate::window::pill_area(&app);
    shelf.dragging.store(true, Ordering::SeqCst);
    let (tx, rx) = std::sync::mpsc::channel();
    let started = app.run_on_main_thread(move || {
        let _ = tx.send(drag_files(HWND(hwnd as *mut _), &paths, pill));
    });
    let result = match started {
        Ok(()) => tauri::async_runtime::spawn_blocking(move || rx.recv())
            .await
            .map_err(|e| e.to_string())
            .and_then(|r| r.map_err(|e| e.to_string()))
            .and_then(|r| r),
        Err(e) => Err(e.to_string()),
    };
    shelf.dragging.store(false, Ordering::SeqCst);
    // A move (Explorer's default on the same drive) takes the file off its old path.
    recheck_dragged(app.clone(), ids);
    result
}

/// The shell's drag and drop for `paths`; runs a modal loop until the drop.
/// Must be called on the window's (OLE-initialised) thread. `pill`: the part of
/// the window that may still take the drop (physical px, relative to it).
fn drag_files(hwnd: HWND, paths: &[PathBuf], pill: Option<(i32, i32, i32, i32)>) -> Result<bool, String> {
    // A quick flick can let go of the button before this runs; the shell would
    // then drop the files at once, wherever the pointer is.
    if !crate::window::primary_button_down() {
        return Ok(false);
    }
    let names: Vec<Vec<u16>> = paths.iter().map(|p| wide(p)).collect();
    unsafe {
        // Tauri can't make the window click-through while this modal loop runs
        // (that waits for it to return), so the window's invisible part, far
        // bigger than the pill, would take drops meant for what's below it.
        // Until the drag ends, the window is cut down to the pill and its shadow.
        let clipped = pill.is_some_and(|(left, top, right, bottom)| {
            let region = CreateRectRgn(left, top, right, bottom);
            let set = SetWindowRgn(hwnd, Some(region), true) != 0;
            if !set {
                let _ = DeleteObject(region.into());
            }
            set
        });
        let pidls: Vec<*mut ITEMIDLIST> =
            names.iter().map(|n| ILCreateFromPathW(PCWSTR(n.as_ptr()))).filter(|p| !p.is_null()).collect();
        let result = (|| {
            let list: Vec<*const ITEMIDLIST> = pidls.iter().map(|p| *p as *const _).collect();
            let items = SHCreateShellItemArrayFromIDLists(&list)?;
            let data: IDataObject = items.BindToHandler(None::<&IBindCtx>, &BHID_DataObject)?;
            // No drop source of our own: the shell supplies one, with the drag image.
            SHDoDragDrop(Some(hwnd), &data, None::<&IDropSource>, DROPEFFECT_COPY | DROPEFFECT_MOVE | DROPEFFECT_LINK)
        })();
        for p in pidls {
            ILFree(Some(p));
        }
        if clipped {
            let _ = SetWindowRgn(hwnd, None, true);
        }
        match result {
            Ok(effect) => Ok(effect.0 != 0),
            Err(e) => {
                log::warn!("shelf: drag out failed: {e}");
                Err(e.message())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(s: &str) -> PathBuf {
        PathBuf::from(s)
    }

    #[test]
    fn takes_drops_unless_off_or_dragging_out() {
        let shelf = Shelf::default();
        assert!(shelf.takes_drops());
        shelf.off.store(true, Ordering::SeqCst);
        assert!(!shelf.takes_drops());
        shelf.off.store(false, Ordering::SeqCst);
        shelf.dragging.store(true, Ordering::SeqCst);
        assert!(!shelf.takes_drops());
    }

    #[test]
    fn new_files_go_first_without_duplicates() {
        let existing = [p(r"C:\a.txt"), p(r"C:\b.txt")];
        let merged = merge(&existing, &[p(r"C:\c.txt"), p(r"c:/A.TXT")], 10);
        assert_eq!(merged, vec![p(r"C:\c.txt"), p(r"c:/A.TXT"), p(r"C:\b.txt")]);
    }

    #[test]
    fn oldest_fall_off() {
        let existing = [p(r"C:\1"), p(r"C:\2"), p(r"C:\3")];
        assert_eq!(merge(&existing, &[p(r"C:\4")], 3), vec![p(r"C:\4"), p(r"C:\1"), p(r"C:\2")]);
    }

    /// A PC with C: and a connected share; D: and the other share aren't connected.
    fn fake_probe(path: &Path) -> io::Result<bool> {
        match path.to_str().unwrap() {
            r"C:\" | r"C:\folder" | r"\\nas\on\" => Ok(true),
            r"C:\a.txt" | r"\\nas\on\b.txt" => Ok(false),
            r"C:\locked\c.txt" => Err(io::ErrorKind::PermissionDenied.into()),
            // Windows says "path not found" for a missing drive too.
            _ => Err(io::ErrorKind::NotFound.into()),
        }
    }

    #[test]
    fn tells_gone_files_from_offline_drives() {
        let found = |path: &str| look(&p(path), &mut HashMap::new(), fake_probe);
        assert_eq!(found(r"C:\a.txt"), Found::There { is_dir: false });
        assert_eq!(found(r"C:\folder"), Found::There { is_dir: true });
        assert_eq!(found(r"C:\deleted.txt"), Found::Gone);
        assert_eq!(found(r"\\nas\on\deleted.txt"), Found::Gone);
        assert_eq!(found(r"D:\usb.txt"), Found::Offline);
        assert_eq!(found(r"\\nas\off\d.txt"), Found::Offline);
        assert_eq!(found(r"C:\locked\c.txt"), Found::Offline, "can't tell: keep it");
    }

    #[test]
    fn startup_keeps_files_on_offline_drives() {
        let saved = vec![p(r"D:\usb.txt"), p(r"C:\folder"), p(r"C:\deleted.txt"), p(r"\\nas\off\d.txt"), p(r"C:\a.txt")];
        let kept = still_shelved(saved, fake_probe);
        assert_eq!(
            kept,
            vec![(p(r"D:\usb.txt"), false), (p(r"C:\folder"), true), (p(r"\\nas\off\d.txt"), false), (p(r"C:\a.txt"), false)]
        );
    }

    #[test]
    fn an_offline_share_is_asked_only_once() {
        let asked = std::cell::RefCell::new(Vec::new());
        let probe = |path: &Path| {
            asked.borrow_mut().push(path.to_path_buf());
            fake_probe(path)
        };
        still_shelved(vec![p(r"\\nas\off\1"), p(r"\\nas\off\2"), p(r"\\nas\off\3")], probe);
        assert_eq!(*asked.borrow(), vec![p(r"\\nas\off\")]);
    }

    #[test]
    fn finds_real_files() {
        let dir = std::env::temp_dir();
        let mut roots = HashMap::new();
        assert_eq!(look(&dir, &mut roots, probe), Found::There { is_dir: true });
        assert_eq!(look(&dir.join("top-notch-no-such-file"), &mut roots, probe), Found::Gone);
        assert_eq!(look(&dir.join("no-such-folder").join("file"), &mut roots, probe), Found::Gone);
    }

    #[test]
    fn names_for_display() {
        assert_eq!(display_name(&p(r"C:\Users\me\photo.jpg")), "photo.jpg");
        assert_eq!(display_name(&p(r"C:\Users\me\Folder")), "Folder");
        assert_eq!(display_name(&p(r"C:\")), r"C:\");
    }

    #[test]
    fn premultiplied_bgra_to_rgba() {
        // Opaque blue, half-transparent premultiplied red (128 → 255), fully transparent.
        let mut px = [255, 0, 0, 255, 0, 0, 64, 128, 0, 0, 0, 0];
        to_rgba(&mut px);
        assert_eq!(px, [0, 0, 255, 255, 128, 0, 0, 128, 0, 0, 0, 0]);
    }

    #[test]
    fn bitmap_without_alpha_is_opaque() {
        let mut px = [10, 20, 30, 0, 40, 50, 60, 0];
        to_rgba(&mut px);
        assert_eq!(px, [30, 20, 10, 255, 60, 50, 40, 255]);
    }
}
