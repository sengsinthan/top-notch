//! The windows of a player's app: finding them, and bringing one to the front
//! (clicking the artwork).

use windows::core::{BOOL, GUID, HSTRING, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, PROPERTYKEY, TRUE};
use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow};
use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindow, GetWindowLongW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    SetForegroundWindow, ShowWindowAsync, GWL_EXSTYLE, GW_OWNER, SW_RESTORE, SW_SHOWNORMAL, WS_EX_TOOLWINDOW,
};

use super::volume::{exe_stem, matches, take_pwstr, Com};

/// System.AppUserModel.ID
const APP_ID_KEY: PROPERTYKEY =
    PROPERTYKEY { fmtid: GUID::from_u128(0x9f4c2855_9f79_4b39_a8d0_e1d42de1d5f3), pid: 5 };

/// Every top-level window, front to back.
pub(super) fn all_windows() -> Vec<HWND> {
    unsafe extern "system" fn collect(hwnd: HWND, list: LPARAM) -> BOOL {
        unsafe { (*(list.0 as *mut Vec<HWND>)).push(hwnd) };
        TRUE
    }
    let mut windows: Vec<HWND> = Vec::new();
    let _ = unsafe { EnumWindows(Some(collect), LPARAM(&mut windows as *mut _ as isize)) };
    windows
}

/// The app ID a window is tagged with (how Windows groups windows on the
/// taskbar). Needs COM on this thread.
pub(super) fn app_id(hwnd: HWND) -> Option<String> {
    unsafe {
        let store = SHGetPropertyStoreForWindow::<IPropertyStore>(hwnd).ok()?;
        let value = store.GetValue(&APP_ID_KEY).ok()?;
        Some(take_pwstr(PropVariantToStringAlloc(&value).ok()?))
    }
}

/// The process a window belongs to.
pub(super) fn pid(hwnd: HWND) -> u32 {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    pid
}

/// What says whose window it is.
#[derive(Default)]
struct Window {
    app_id: Option<String>,
    /// The program's name, without ".exe".
    exe: Option<String>,
    title: String,
}

impl Window {
    fn read(hwnd: HWND) -> Self {
        let mut title = [0u16; 512];
        let len = unsafe { GetWindowTextW(hwnd, &mut title) }.max(0) as usize;
        Self { app_id: app_id(hwnd), exe: exe_stem(pid(hwnd)), title: String::from_utf16_lossy(&title[..len]) }
    }

    /// How likely the player is to be in this window (lower is likelier); None
    /// when it's another app's. A browser has several, some of them web apps
    /// installed from it: the one playing `song` usually has it in its title.
    fn rank(&self, aumid: &str, app_name: &str, song: &str) -> Option<u8> {
        let tagged = self.app_id.as_deref().is_some_and(|id| id.eq_ignore_ascii_case(aumid));
        // The name too: some app IDs say nothing about the program (Firefox's).
        let exe = self.exe.as_deref();
        if !tagged && !matches(aumid, "", exe) && !exe.is_some_and(|e| e.eq_ignore_ascii_case(app_name)) {
            return None;
        }
        let shows_song = !song.is_empty() && self.title.to_lowercase().contains(&song.to_lowercase());
        Some(u8::from(!shows_song) * 2 + u8::from(!tagged))
    }
}

/// Whether a window is one the taskbar shows, not a helper or a pop-up.
fn on_taskbar(hwnd: HWND) -> bool {
    unsafe {
        IsWindowVisible(hwnd).as_bool()
            && GetWindow(hwnd, GW_OWNER).is_err()
            && GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 == 0
    }
}

/// Brings the player's window to the front. An app without one (closed to the
/// tray) is started again: one that is already running then shows itself.
/// Returns whether that worked.
pub fn open(aumid: &str, app_name: &str, song: &str) -> bool {
    let _com = Com::init();
    let mut best: Option<(u8, HWND)> = None;
    let mut hidden = None;
    for hwnd in all_windows() {
        let window = Window::read(hwnd);
        let Some(rank) = window.rank(aumid, app_name, song) else { continue };
        if window.title.is_empty() || !on_taskbar(hwnd) {
            hidden = hidden.or(Some(hwnd));
        } else if best.is_none_or(|(r, _)| rank < r) {
            best = Some((rank, hwnd)); // of equals, the front one
        }
    }
    match best {
        Some((_, hwnd)) => to_front(hwnd),
        None => {
            start(&format!(r"shell:AppsFolder\{aumid}"))
                || hidden.and_then(|w| crate::process::path(pid(w))).is_some_and(|program| start(&program))
        }
    }
}

/// Windows allows this because the notch was just clicked: it's in front itself.
fn to_front(hwnd: HWND) -> bool {
    unsafe {
        if IsIconic(hwnd).as_bool() {
            // Async: a player that hangs must not hold this up.
            let _ = ShowWindowAsync(hwnd, SW_RESTORE);
        }
        SetForegroundWindow(hwnd).as_bool()
    }
}

/// Opens a program, or an app in the Start menu (`shell:AppsFolder\<app ID>`).
/// The notch says so when it can't, instead of a Windows message box.
fn start(what: &str) -> bool {
    let file = HSTRING::from(what);
    let mut info = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC,
        lpFile: PCWSTR(file.as_ptr()),
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    unsafe { ShellExecuteExW(&mut info) }.is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn window(app_id: &str, exe: &str, title: &str) -> Window {
        Window { app_id: Some(app_id.into()), exe: Some(exe.into()), title: title.into() }
    }

    #[test]
    fn a_web_app_is_told_from_its_browser() {
        const MUSIC: &str = "music.youtube.com-5929F88E_vezhnr0wkvrcy!App";
        let rank = |w: Window| w.rank(MUSIC, "YouTube Music", "Song");
        assert_eq!(rank(window(MUSIC, "msedge", "YouTube Music")), Some(2));
        assert_eq!(rank(window("MSEdge", "msedge", "News - Microsoft Edge")), None);
        assert_eq!(rank(window("", "explorer", "Song")), None, "a folder with the song's name");
    }

    #[test]
    fn of_a_browsers_windows_the_one_showing_the_song_comes_first() {
        let rank = |w: Window| w.rank("MSEdge", "Edge", "My Song").unwrap();
        let playing = rank(window("MSEdge", "msedge", "Artist - my song (Live) - YouTube"));
        let other = rank(window("MSEdge", "msedge", "News"));
        // Another profile's window, or an installed web app's: tagged differently.
        let web_app = rank(window("mail.example.com-1A2B3C4D_abc!App", "msedge", "Mail"));
        let playing_in_profile = rank(window("MSEdge.UserData.Profile1", "msedge", "My Song - YouTube"));
        assert!(playing < playing_in_profile && playing_in_profile < other && other < web_app);
    }

    #[test]
    fn finds_the_program_when_the_window_has_no_app_id() {
        let spotify = Window { exe: Some("Spotify".into()), title: "Artist - Song".into(), ..Default::default() };
        assert!(spotify.rank("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "Spotify", "Song").is_some());
        assert!(spotify.rank("Spotify.exe", "Spotify", "").is_some());
        assert_eq!(spotify.rank("Chrome", "Chrome", "Song"), None);
        // An app ID that says nothing: by the app's name.
        assert!(window("", "firefox", "News").rank("308046B0AF4A39CB", "Firefox", "Song").is_some());
    }
}
