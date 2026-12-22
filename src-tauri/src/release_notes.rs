//! Opens a version's release page (its notes and downloads) on GitHub in the
//! default browser. The URL is built here from a plain version number, so the UI
//! can't open anything else.

use std::path::Path;

use windows::core::{w, HSTRING};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

const RELEASES: &str = "https://github.com/sengsinthan/top-notch/releases/tag/v";

/// The release page for `version` ("1.4.0"), or None if it isn't a plain version.
fn notes_url(version: &str) -> Option<String> {
    let parts: Vec<&str> = version.split('.').collect();
    let plain = parts.len() == 3 && parts.iter().all(|p| !p.is_empty() && p.len() <= 5 && p.bytes().all(|b| b.is_ascii_digit()));
    plain.then(|| format!("{RELEASES}{version}"))
}

#[tauri::command]
pub fn open_release_notes(version: String) -> Result<(), String> {
    let url = notes_url(&version).ok_or_else(|| format!("not a version: {version}"))?;
    // ShellExecute returns a value above 32 on success.
    let result = unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(url.as_str()), None, None, SW_SHOWNORMAL) };
    if result.0 as isize > 32 {
        Ok(())
    } else {
        Err("Couldn't open the browser".into())
    }
}

/// Whether this is the portable copy. An update would install a second copy and
/// leave this one as it is, so the UI opens the release page instead.
#[tauri::command]
pub fn is_portable() -> bool {
    std::env::current_exe().is_ok_and(|exe| !installed(&exe))
}

/// The installer puts its uninstaller next to the app.
fn installed(exe: &Path) -> bool {
    exe.with_file_name("uninstall.exe").exists()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_an_installed_copy_from_a_portable_one() {
        let dir = std::env::temp_dir().join(format!("top-notch-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("TopNotch.exe");
        assert!(!installed(&exe));
        std::fs::write(dir.join("uninstall.exe"), "").unwrap();
        assert!(installed(&exe));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn builds_urls_only_for_plain_versions() {
        assert_eq!(
            notes_url("1.4.0").as_deref(),
            Some("https://github.com/sengsinthan/top-notch/releases/tag/v1.4.0")
        );
        for bad in ["", "1.4", "1.4.0.1", "v1.4.0", "1.4.0-beta", "1..0", "1.4.0/../x", "1.4.0?x=1"] {
            assert_eq!(notes_url(bad), None, "{bad}");
        }
    }
}
