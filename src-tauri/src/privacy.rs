//! Which apps are using the microphone or camera right now, for the notch's
//! privacy dot (orange: microphone, green: camera).
//!
//! **Microphone:** Core Audio. An app recording from a microphone has an audio
//! session on that recording device, active while it records (the recording
//! side of what the Windows volume mixer lists). Read once a second.
//!
//! **Camera:** Windows records camera use under
//! `HKCU\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\webcam`:
//! one subkey per packaged app (its package family name) and, under
//! `NonPackaged`, one per program (its path, with `#` for `\`). Each has
//! `LastUsedTimeStart` and `LastUsedTimeStop`; a stop time of 0 means the app
//! is using the camera now. The key is watched with `RegNotifyChangeKeyValue`.
//! Some recent Windows builds (Insider build 26300) no longer write these
//! values; there no app ever shows as using the camera. (The same values exist
//! for the microphone, which is why it isn't read from here.)
//!
//! `system://privacy` is sent only when the apps in use change.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime};
use windows::core::{Interface, HSTRING, PCWSTR, PWSTR};
use windows::Management::Deployment::PackageManager;
use windows::Win32::Foundation::{CloseHandle, ERROR_SUCCESS, HANDLE, S_OK, WAIT_OBJECT_0, WAIT_TIMEOUT};
use windows::Win32::Media::Audio::{
    eCapture, AudioSessionStateActive, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
    MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
};
use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegGetValueW, RegNotifyChangeKeyValue, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER,
    KEY_READ, REG_NOTIFY_CHANGE_LAST_SET, REG_NOTIFY_CHANGE_NAME, RRF_RT_REG_QWORD,
};
use windows::Win32::System::Threading::{
    CreateEventW, OpenProcess, QueryFullProcessImageNameW, WaitForSingleObject, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION,
};

pub const PRIVACY_EVENT: &str = "system://privacy";

const WEBCAM_STORE: &str = r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\webcam";
/// How often the microphone's recording sessions are read.
const MIC_POLL_MS: u32 = 1000;
/// Lets a burst of registry writes (an app starting the camera) settle into one update.
const SETTLE: Duration = Duration::from_millis(250);

/// Apps using each device now, by display name, sorted.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct InUse {
    pub microphone: Vec<String>,
    pub camera: Vec<String>,
}

/// Reads which apps are using the microphone and camera now. Needs COM on this thread.
pub fn read() -> InUse {
    InUse { microphone: mic_apps(), camera: camera_apps() }
}

#[tauri::command]
pub async fn privacy_status() -> InUse {
    tauri::async_runtime::spawn_blocking(|| {
        let _com = crate::media::volume::Com::init();
        read()
    })
    .await
    .unwrap_or_default()
}

/// Starts the watcher thread for the life of the app.
pub fn watch<R: Runtime>(app: AppHandle<R>) {
    let spawned = thread::Builder::new().name("privacy".into()).spawn(move || {
        // Core Audio and package names. Lives for the whole thread.
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        if let Err(e) = run(&app) {
            log::warn!("microphone/camera watcher stopped: {e}");
        }
    });
    if let Err(e) = spawned {
        log::warn!("microphone/camera watcher not started: {e}");
    }
}

fn run<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let event = Event::new().ok_or("no event")?;
    // Without the key (it appears once any app has used the camera) only the microphone is followed.
    let store = Key::open(HKEY_CURRENT_USER, WEBCAM_STORE);
    let arm = || {
        let Some(store) = &store else { return };
        let filter = REG_NOTIFY_CHANGE_NAME | REG_NOTIFY_CHANGE_LAST_SET;
        let r = unsafe { RegNotifyChangeKeyValue(store.0, true, filter, Some(event.0), true) };
        if r != ERROR_SUCCESS {
            log::warn!("camera use not followed: RegNotifyChangeKeyValue {}", r.0);
        }
    };

    arm();
    let mut camera = camera_apps();
    let mut last = InUse { microphone: mic_apps(), camera: camera.clone() };
    log_in_use(&last);
    loop {
        let woke = unsafe { WaitForSingleObject(event.0, MIC_POLL_MS) };
        if woke == WAIT_OBJECT_0 {
            thread::sleep(SETTLE);
            // Re-armed before reading, so a change made while reading isn't missed.
            arm();
            camera = camera_apps();
        } else if woke != WAIT_TIMEOUT {
            return Err("wait failed".into());
        }
        let now = InUse { microphone: mic_apps(), camera: camera.clone() };
        if now != last {
            log_in_use(&now);
            let _ = app.emit(PRIVACY_EVENT, &now);
            last = now;
        }
    }
}

/// How many apps, not which: the log would otherwise be a history of calls and recordings.
fn log_in_use(now: &InUse) {
    log::info!("in use: microphone by {} app(s), camera by {} app(s)", now.microphone.len(), now.camera.len());
}

/// Apps with an active session on any microphone.
fn mic_apps() -> Vec<String> {
    let mut apps = Vec::new();
    let own = std::process::id();
    unsafe {
        let Ok(enumerator) = CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) else {
            return apps;
        };
        let Ok(devices) = enumerator.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE) else { return apps };
        for d in 0..devices.GetCount().unwrap_or(0) {
            let Ok(device) = devices.Item(d) else { continue };
            let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { continue };
            let Ok(sessions) = manager.GetSessionEnumerator() else { continue };
            for i in 0..sessions.GetCount().unwrap_or(0) {
                let Ok(control) = sessions.GetSession(i) else { continue };
                if !control.GetState().is_ok_and(|s| s == AudioSessionStateActive) {
                    continue;
                }
                let Ok(control2) = control.cast::<IAudioSessionControl2>() else { continue };
                if control2.IsSystemSoundsSession() == S_OK {
                    continue;
                }
                let Ok(pid) = control2.GetProcessId() else { continue };
                if pid == 0 || pid == own {
                    continue;
                }
                if let Some(path) = process_path(pid) {
                    apps.push(display_name(&path, false));
                }
            }
        }
    }
    tidy(apps)
}

/// Apps the registry says are using the camera.
fn camera_apps() -> Vec<String> {
    let Some(key) = Key::open(HKEY_CURRENT_USER, WEBCAM_STORE) else { return Vec::new() };
    let mut apps = Vec::new();
    for name in key.subkeys() {
        if name == "NonPackaged" {
            let Some(programs) = key.sub("NonPackaged") else { continue };
            for program in programs.subkeys() {
                if programs.sub(&program).is_some_and(|k| in_use(&k)) {
                    apps.push(display_name(&program_path(&program), false));
                }
            }
        } else if key.sub(&name).is_some_and(|k| in_use(&k)) {
            apps.push(display_name(&name, true));
        }
    }
    tidy(apps)
}

fn tidy(mut apps: Vec<String>) -> Vec<String> {
    apps.sort_by_key(|a| a.to_lowercase());
    apps.dedup();
    apps
}

fn in_use(key: &Key) -> bool {
    is_in_use(key.qword("LastUsedTimeStart"), key.qword("LastUsedTimeStop"))
}

/// Started at some point and not stopped since.
pub(crate) fn is_in_use(start: Option<u64>, stop: Option<u64>) -> bool {
    start.is_some_and(|t| t != 0) && stop == Some(0)
}

fn process_path(pid: u32) -> Option<String> {
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
        let _ = CloseHandle(process);
        ok.ok()?;
        Some(String::from_utf16_lossy(&buf[..len as usize]))
    }
}

/// Display names, looked up once per program or package.
static NAMES: LazyLock<Mutex<HashMap<String, String>>> = LazyLock::new(Default::default);

/// A program's (by path) or package's (by family name) name for people.
fn display_name(entry: &str, packaged: bool) -> String {
    if let Some(name) = NAMES.lock().unwrap().get(entry) {
        return name.clone();
    }
    let looked_up = if packaged { package_display_name(entry) } else { file_description(entry) };
    let name = looked_up.unwrap_or_else(|| fallback_name(entry, packaged));
    NAMES.lock().unwrap().insert(entry.to_owned(), name.clone());
    name
}

/// "C:#Program Files#Zoom#Zoom.exe" → "C:\Program Files\Zoom\Zoom.exe".
pub(crate) fn program_path(entry: &str) -> String {
    entry.replace('#', "\\")
}

/// When no proper name can be found: the program's file name ("…\Discord.exe"
/// → "Discord"), or the package's own name ("Microsoft.WindowsCamera_8wekyb3d8bbwe"
/// → "WindowsCamera").
pub(crate) fn fallback_name(entry: &str, packaged: bool) -> String {
    let name = if packaged {
        let family = entry.rsplit_once('_').map_or(entry, |(name, _publisher)| name);
        family.rsplit('.').next().unwrap_or(family)
    } else {
        let file = entry.rsplit(['\\', '/']).next().unwrap_or(entry);
        file.len().checked_sub(4).filter(|&i| file[i..].eq_ignore_ascii_case(".exe")).map_or(file, |i| &file[..i])
    };
    let mut chars = name.chars();
    match chars.next() {
        Some(c) => c.to_uppercase().chain(chars).collect(),
        None => entry.to_owned(),
    }
}

/// "MSTeams_8wekyb3d8bbwe" → "Microsoft Teams".
fn package_display_name(family: &str) -> Option<String> {
    let manager = PackageManager::new().ok()?;
    let packages = manager.FindPackagesByUserSecurityIdPackageFamilyName(&HSTRING::new(), &HSTRING::from(family)).ok()?;
    let first = packages.First().ok()?;
    if !first.HasCurrent().ok()? {
        return None;
    }
    let name = first.Current().ok()?.DisplayName().ok()?.to_string_lossy();
    let name = name.trim();
    (!name.is_empty()).then(|| name.to_owned())
}

/// The program's description from its version information ("Zoom Meetings").
fn file_description(path: &str) -> Option<String> {
    let path = wide(path);
    unsafe {
        let size = GetFileVersionInfoSizeW(PCWSTR(path.as_ptr()), None);
        if size == 0 {
            return None;
        }
        let mut data = vec![0u8; size as usize];
        GetFileVersionInfoW(PCWSTR(path.as_ptr()), None, size, data.as_mut_ptr().cast()).ok()?;

        // The first language listed, then US English as a fallback.
        let mut translations = Vec::new();
        let mut ptr = std::ptr::null_mut();
        let mut len = 0u32;
        let query = wide(r"\VarFileInfo\Translation");
        if VerQueryValueW(data.as_ptr().cast(), PCWSTR(query.as_ptr()), &mut ptr, &mut len).as_bool()
            && let [lang, codepage] = words(&data, offset_in(&data, ptr), (len as usize / 2).min(2))[..]
        {
            translations.push((lang, codepage));
        }
        translations.push((0x0409, 0x04B0));

        for (lang, codepage) in translations {
            let query = wide(&format!(r"\StringFileInfo\{lang:04x}{codepage:04x}\FileDescription"));
            let mut ptr = std::ptr::null_mut();
            let mut len = 0u32;
            if VerQueryValueW(data.as_ptr().cast(), PCWSTR(query.as_ptr()), &mut ptr, &mut len).as_bool() {
                let text = text_of(&words(&data, offset_in(&data, ptr), len as usize));
                if !text.is_empty() {
                    return Some(text);
                }
            }
        }
        None
    }
}

/// Where `ptr`, given by `VerQueryValueW`, points in `data`.
fn offset_in(data: &[u8], ptr: *const core::ffi::c_void) -> usize {
    (ptr as usize).wrapping_sub(data.as_ptr() as usize)
}

/// Up to `count` 16-bit values at `offset` in `data`. The count comes from the
/// program's own file, which can be wrong: never reads past the end.
fn words(data: &[u8], offset: usize, count: usize) -> Vec<u16> {
    let rest = data.get(offset..).unwrap_or_default();
    rest.as_chunks::<2>().0.iter().take(count).map(|b| u16::from_le_bytes(*b)).collect()
}

/// The text up to the first NUL, without spaces around it.
fn text_of(words: &[u16]) -> String {
    let end = words.iter().position(|w| *w == 0).unwrap_or(words.len());
    String::from_utf16_lossy(&words[..end]).trim().to_owned()
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// An open registry key, closed when dropped.
struct Key(HKEY);

impl Key {
    fn open(parent: HKEY, path: &str) -> Option<Self> {
        let path = wide(path);
        let mut key = HKEY::default();
        let r = unsafe { RegOpenKeyExW(parent, PCWSTR(path.as_ptr()), None, KEY_READ, &mut key) };
        (r == ERROR_SUCCESS).then_some(Self(key))
    }

    fn sub(&self, name: &str) -> Option<Self> {
        Self::open(self.0, name)
    }

    fn subkeys(&self) -> Vec<String> {
        let mut names = Vec::new();
        let mut buf = [0u16; 512];
        for i in 0.. {
            let mut len = buf.len() as u32;
            let r = unsafe { RegEnumKeyExW(self.0, i, Some(PWSTR(buf.as_mut_ptr())), &mut len, None, None, None, None) };
            if r != ERROR_SUCCESS {
                break; // ERROR_NO_MORE_ITEMS, or a name too long to be an app
            }
            names.push(String::from_utf16_lossy(&buf[..len as usize]));
        }
        names
    }

    fn qword(&self, value: &str) -> Option<u64> {
        let value = wide(value);
        let mut data = 0u64;
        let mut size = std::mem::size_of::<u64>() as u32;
        let r = unsafe {
            RegGetValueW(
                self.0,
                PCWSTR::null(),
                PCWSTR(value.as_ptr()),
                RRF_RT_REG_QWORD,
                None,
                Some((&mut data as *mut u64).cast()),
                Some(&mut size),
            )
        };
        (r == ERROR_SUCCESS).then_some(data)
    }
}

impl Drop for Key {
    fn drop(&mut self) {
        let _ = unsafe { RegCloseKey(self.0) };
    }
}

/// An auto-reset event for registry change notifications.
struct Event(HANDLE);

impl Event {
    fn new() -> Option<Self> {
        unsafe { CreateEventW(None, false, false, PCWSTR::null()) }.ok().map(Self)
    }
}

impl Drop for Event {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.0) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn in_use_only_while_started_and_not_stopped() {
        assert!(is_in_use(Some(134_390_120_681_007_133), Some(0)));
        assert!(!is_in_use(Some(134_390_120_681_007_133), Some(134_390_127_619_949_357)));
        // Never used, or values missing.
        assert!(!is_in_use(None, None));
        assert!(!is_in_use(Some(0), Some(0)));
        assert!(!is_in_use(Some(134_390_120_681_007_133), None));
    }

    #[test]
    fn version_text_never_reads_past_the_end() {
        let data: Vec<u8> = "xxZoom \0junk".encode_utf16().flat_map(u16::to_le_bytes).collect();
        assert_eq!(text_of(&words(&data, 4, 6)), "Zoom");
        // A length that's far too long, as some programs' files have.
        assert_eq!(text_of(&words(&data, 4, 60_000)), "Zoom");
        assert_eq!(words(&data, 4, usize::MAX).len(), data.len() / 2 - 2);
        // At, past and nowhere near the end; an odd byte left over.
        assert!(words(&data, data.len(), 5).is_empty());
        assert!(words(&data, data.len() + 1, 5).is_empty());
        assert!(words(&data, offset_in(&data, std::ptr::null()), 5).is_empty());
        assert!(words(&data, data.len() - 1, 5).is_empty());
        assert_eq!(text_of(&[]), "");
    }

    #[test]
    fn reads_a_real_program_description() {
        let windows = std::env::var("SystemRoot").unwrap_or(r"C:\Windows".into());
        assert!(file_description(&format!(r"{windows}\explorer.exe")).is_some_and(|d| !d.is_empty()));
        assert_eq!(file_description(r"C:\no\such\program.exe"), None);
    }

    #[test]
    fn program_paths() {
        assert_eq!(program_path(r"C:#Users#me#AppData#Roaming#Zoom#bin#Zoom.exe"), r"C:\Users\me\AppData\Roaming\Zoom\bin\Zoom.exe");
    }

    #[test]
    fn fallback_names() {
        assert_eq!(fallback_name(r"C:\Users\me\AppData\Local\Discord\app-1.0\Discord.exe", false), "Discord");
        assert_eq!(fallback_name(r"C:\Program Files\Google\Chrome\Application\chrome.EXE", false), "Chrome");
        assert_eq!(fallback_name("Microsoft.WindowsCamera_8wekyb3d8bbwe", true), "WindowsCamera");
        assert_eq!(fallback_name("MSTeams_8wekyb3d8bbwe", true), "MSTeams");
        assert_eq!(fallback_name(r"C:\Tools\run", false), "Run");
    }
}
