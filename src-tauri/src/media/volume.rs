//! Per-app volume through Core Audio: the media session's app (identified by
//! its AUMID) is matched to its audio sessions on every active output device,
//! and their volume is read or set together. This is the same per-app volume
//! the Windows volume mixer shows, so the system volume is never touched.
//!
//! Web apps installed from a browser play through the browser's one audio
//! session, so for them (as in the Windows mixer) the whole browser's volume
//! changes.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use windows::core::{Interface, BOOL, GUID, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, PROPERTYKEY, S_OK, TRUE};
use windows::Win32::Media::Audio::{
    eRender, AudioSessionStateExpired, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
    ISimpleAudioVolume, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
};
use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow};
use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowThreadProcessId, IsWindowVisible};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};

/// Reads the volume of `aumid`'s audio, or sets it first when `level` is given
/// (0.0–1.0; unmutes when above 0). `None` when the app has no audio session
/// we can match (e.g. it is not producing audio yet, or its AUMID gives no
/// hint about its process).
pub fn volume(aumid: &str, level: Option<f32>) -> Option<f32> {
    let _com = Com::init();
    let sessions = match sessions_for::<ISimpleAudioVolume>(aumid) {
        Ok(s) => s,
        Err(e) => {
            log::warn!("could not enumerate audio sessions: {e}");
            return None;
        }
    };
    if sessions.is_empty() {
        return None;
    }
    unsafe {
        if let Some(level) = level {
            let level = level.clamp(0.0, 1.0);
            for s in &sessions {
                let _ = s.SetMasterVolume(level, &GUID::zeroed());
                if level > 0.0 && s.GetMute().is_ok_and(|m| m.as_bool()) {
                    let _ = s.SetMute(false, &GUID::zeroed());
                }
            }
        }
        // Several sessions (e.g. browser processes) are reported as the loudest one.
        sessions
            .iter()
            .filter_map(|s| {
                let muted = s.GetMute().is_ok_and(|m| m.as_bool());
                s.GetMasterVolume().ok().map(|v| if muted { 0.0 } else { v })
            })
            .reduce(f32::max)
    }
}

/// Initialises COM on this thread for the duration of a call.
pub(crate) struct Com(bool);

impl Com {
    pub(crate) fn init() -> Self {
        // S_OK / S_FALSE need a matching CoUninitialize; RPC_E_CHANGED_MODE
        // (already initialised differently) does not, and still works.
        Self(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok())
    }
}

impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

/// Every live audio session as (identifier, process name, volume): for the probe example.
pub fn list_sessions() -> Vec<(String, Option<String>, f32)> {
    let _com = Com::init();
    let mut out = Vec::new();
    let _ = each_session(|identifier, exe, volume| {
        let level = unsafe { volume.GetMasterVolume() }.unwrap_or(-1.0);
        out.push((identifier.to_string(), exe.map(str::to_string), level));
    });
    out
}

/// `aumid`'s audio sessions, as interface `T` (volume control, peak meter, ...).
pub(crate) fn sessions_for<T: Interface>(aumid: &str) -> windows::core::Result<Vec<T>> {
    let mut direct = Vec::new();
    let mut by_exe: Vec<(String, T)> = Vec::new();
    each_control(|identifier, exe, control| {
        let Ok(item) = control.cast::<T>() else { return };
        if matches(aumid, identifier, exe) {
            direct.push(item);
        } else if let Some(exe) = exe {
            by_exe.push((exe.to_string(), item));
        }
    })?;
    if !direct.is_empty() {
        return Ok(direct);
    }
    // Audio from a differently named process (e.g. a web app installed from a
    // browser plays through the browser): find the app's window, then its process.
    let Some(exe) = app_exe(aumid) else {
        return Ok(Vec::new());
    };
    Ok(by_exe.into_iter().filter(|(e, _)| e.eq_ignore_ascii_case(&exe)).map(|(_, v)| v).collect())
}

type ExeCache = HashMap<String, (Option<String>, Instant)>;

/// AUMID -> executable name of the process that owns a window tagged with that
/// app ID (how Windows groups windows on the taskbar). Found names are kept;
/// misses are retried after a while (the app may open its window later).
fn app_exe(aumid: &str) -> Option<String> {
    static CACHE: Mutex<Option<ExeCache>> = Mutex::new(None);
    const RETRY: Duration = Duration::from_secs(10);
    let key = aumid.to_lowercase();
    if let Some((exe, at)) = CACHE.lock().ok()?.get_or_insert_with(HashMap::new).get(&key)
        && (exe.is_some() || at.elapsed() < RETRY)
    {
        return exe.clone();
    }
    let exe = find_window_exe(aumid);
    if let Ok(mut cache) = CACHE.lock() {
        cache.get_or_insert_with(HashMap::new).insert(key, (exe.clone(), Instant::now()));
    }
    exe
}

/// System.AppUserModel.ID
const APP_ID_KEY: PROPERTYKEY =
    PROPERTYKEY { fmtid: GUID::from_u128(0x9f4c2855_9f79_4b39_a8d0_e1d42de1d5f3), pid: 5 };

fn find_window_exe(aumid: &str) -> Option<String> {
    unsafe extern "system" fn collect(hwnd: HWND, list: LPARAM) -> BOOL {
        unsafe {
            if IsWindowVisible(hwnd).as_bool() {
                (*(list.0 as *mut Vec<HWND>)).push(hwnd);
            }
        }
        TRUE
    }
    let mut windows: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut windows as *mut _ as isize));
        for hwnd in windows {
            let Ok(store) = SHGetPropertyStoreForWindow::<IPropertyStore>(hwnd) else { continue };
            let Ok(value) = store.GetValue(&APP_ID_KEY) else { continue };
            let Ok(id) = PropVariantToStringAlloc(&value) else { continue };
            if take_pwstr(id).eq_ignore_ascii_case(aumid) {
                let mut pid = 0u32;
                GetWindowThreadProcessId(hwnd, Some(&mut pid));
                return exe_stem(pid);
            }
        }
    }
    None
}

fn each_session(mut f: impl FnMut(&str, Option<&str>, ISimpleAudioVolume)) -> windows::core::Result<()> {
    each_control(|identifier, exe, control| {
        if let Ok(volume) = control.cast::<ISimpleAudioVolume>() {
            f(identifier, exe, volume);
        }
    })
}

/// Every live, non-system audio session on every active output device.
fn each_control(mut f: impl FnMut(&str, Option<&str>, &IAudioSessionControl2)) -> windows::core::Result<()> {
    unsafe {
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let devices = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        for d in 0..devices.GetCount()? {
            let Ok(device) = devices.Item(d) else { continue };
            let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { continue };
            let Ok(sessions) = manager.GetSessionEnumerator() else { continue };
            for i in 0..sessions.GetCount()? {
                let Ok(control) = sessions.GetSession(i) else { continue };
                if control.GetState().is_ok_and(|s| s == AudioSessionStateExpired) {
                    continue;
                }
                let Ok(control2) = control.cast::<IAudioSessionControl2>() else { continue };
                if control2.IsSystemSoundsSession() == S_OK {
                    continue;
                }
                let identifier = control2.GetSessionIdentifier().map(|p| take_pwstr(p)).unwrap_or_default();
                let exe = control2.GetProcessId().ok().and_then(exe_stem);
                f(&identifier, exe.as_deref(), &control2);
            }
        }
    }
    Ok(())
}

/// Copies and frees a COM-allocated string.
unsafe fn take_pwstr(p: PWSTR) -> String {
    if p.is_null() {
        return String::new();
    }
    unsafe {
        let s = p.to_string().unwrap_or_default();
        CoTaskMemFree(Some(p.0 as *const _));
        s
    }
}

/// The executable name without extension, e.g. "msedge" for a pid.
fn exe_stem(pid: u32) -> Option<String> {
    if pid == 0 {
        return None;
    }
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
        let _ = CloseHandle(process);
        ok.ok()?;
        let path = String::from_utf16_lossy(&buf[..len as usize]);
        let file = path.rsplit(['\\', '/']).next()?;
        Some(file.rsplit_once('.').map_or(file, |(stem, _)| stem).to_string())
    }
}

/// Whether an audio session belongs to the media session's app.
///
/// * Packaged apps (`Publisher.App_hash!AppId`): the session identifier
///   contains the AUMID, or the process is named like the AppId.
/// * Desktop apps report their executable (`Spotify.exe`) or a short name
///   (`Chrome`, `MSEdge.<site>` for an installed web app): compare the part
///   before the first dot with the process name.
fn matches(aumid: &str, identifier: &str, exe: Option<&str>) -> bool {
    let aumid = aumid.trim();
    if aumid.is_empty() {
        return false;
    }
    if aumid.contains('!') && identifier.to_lowercase().contains(&aumid.to_lowercase()) {
        return true;
    }
    let Some(exe) = exe else { return false };
    let hint = match aumid.split_once('!') {
        Some((_, app_id)) => app_id,
        None => aumid.split('.').next().unwrap_or(aumid),
    };
    !hint.is_empty() && hint.eq_ignore_ascii_case(exe)
}

#[cfg(test)]
mod tests {
    use super::matches;

    const SPOTIFY_STORE: &str = "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify";

    #[test]
    fn desktop_apps_match_by_process_name() {
        assert!(matches("Spotify.exe", "", Some("Spotify")));
        assert!(matches("Chrome", "", Some("chrome")));
        assert!(matches("MSEdge", "", Some("msedge")));
        assert!(matches("MSEdge.127.0.0.1_/.edgeprofile.Default", "", Some("msedge")));
        assert!(!matches("Spotify.exe", "", Some("chrome")));
        assert!(!matches("Chrome", "", None));
    }

    #[test]
    fn packaged_apps_match_by_identifier_or_app_id() {
        let id = format!("{{0.0.0.00000000}}.{{abc}}|#%b{{00}}|1%b{SPOTIFY_STORE}");
        assert!(matches(SPOTIFY_STORE, &id, None));
        assert!(matches(SPOTIFY_STORE, "", Some("Spotify")));
        assert!(!matches(SPOTIFY_STORE, "", Some("SpotifyAB")));
        assert!(!matches("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", "", Some("Spotify")));
    }

    #[test]
    fn opaque_ids_do_not_match_everything() {
        assert!(!matches("", "anything", Some("")));
        assert!(!matches("308046B0AF4A39CB", "", Some("firefox")));
    }
}
