//! Battery and Windows Do Not Disturb, for the notch's alerts.
//!
//! One small thread reads both once a second (two cheap calls) and tells the
//! UI only about changes:
//! - `system://battery`: plugged in, unplugged, low (20 %), very low (10 %),
//!   fully charged. Each low/full alert shows once until the situation resets.
//! - `system://dnd`: Windows' Do Not Disturb (quiet hours) turned on or off.
//!
//! The first reading only sets the baseline: nothing is shown at startup.

use std::ffi::c_void;
use std::sync::LazyLock;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime};
use windows::core::{s, w};
use windows::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

pub const BATTERY_EVENT: &str = "system://battery";
pub const DND_EVENT: &str = "system://dnd";
const POLL: Duration = Duration::from_secs(1);

const LOW: u8 = 20;
const CRITICAL: u8 = 10;
/// "Fully charged" shows again only after the level has dropped below this.
const FULL_RESET: u8 = 95;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Battery {
    pub percent: u8,
    pub plugged_in: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum BatteryKind {
    PluggedIn,
    Unplugged,
    Low,
    Critical,
    Full,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryAlert {
    pub kind: BatteryKind,
    pub percent: u8,
    pub plugged_in: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemStatus {
    /// None on a PC without a battery.
    pub battery: Option<BatteryInfo>,
    /// None when Windows' Do Not Disturb can't be read.
    pub windows_dnd: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryInfo {
    pub percent: u8,
    pub plugged_in: bool,
}

fn read_battery() -> Option<Battery> {
    let mut s = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut s) }.ok()?;
    // 128: no system battery; 255: unknown status or level.
    if s.BatteryFlag & 128 != 0 || s.BatteryFlag == 255 || s.BatteryLifePercent > 100 {
        return None;
    }
    Some(Battery { percent: s.BatteryLifePercent, plugged_in: s.ACLineStatus == 1 })
}

// Windows publishes its quiet-hours profile as a WNF state (undocumented but
// stable since Windows 10; used for Focus assist and Windows 11's Do Not
// Disturb): 0 = off, 1 = priority only, 2 = alarms only.
const WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED: u64 = 0x0D83_063E_A3BF_1C75;

/// `NtQueryWnfStateData(state_name, type_id, explicit_scope, change_stamp, buffer, buffer_size)`
type QueryWnf =
    unsafe extern "system" fn(*const u64, *const c_void, *const c_void, *mut u32, *mut c_void, *mut u32) -> i32;

/// Looked up while running, not linked to: if a future Windows drops it, only
/// this feature is lost, instead of the app not starting.
static QUERY_WNF: LazyLock<Option<QueryWnf>> = LazyLock::new(|| unsafe {
    let ntdll = GetModuleHandleW(w!("ntdll.dll")).ok()?;
    let f = GetProcAddress(ntdll, s!("NtQueryWnfStateData"))?;
    Some(std::mem::transmute::<unsafe extern "system" fn() -> isize, QueryWnf>(f))
});

fn read_windows_dnd() -> Option<bool> {
    let query = (*QUERY_WNF)?;
    let name = WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED;
    let mut stamp = 0u32;
    let mut value = 0u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    let status = unsafe {
        query(
            &name,
            std::ptr::null(),
            std::ptr::null(),
            &mut stamp,
            (&mut value as *mut u32).cast(),
            &mut size,
        )
    };
    // Never published yet (size 0) means it has never been turned on.
    (status >= 0).then_some(size > 0 && value != 0)
}

/// Remembers what was already shown, so each alert appears once per situation.
#[derive(Default)]
struct Tracker {
    last: Option<Battery>,
    low_shown: bool,
    critical_shown: bool,
    full_shown: bool,
}

impl Tracker {
    fn update(&mut self, now: Battery) -> Vec<BatteryAlert> {
        let alert = |kind| BatteryAlert { kind, percent: now.percent, plugged_in: now.plugged_in };
        let mut out = Vec::new();
        let Some(last) = self.last.replace(now) else {
            // Baseline: don't announce what was already true at startup.
            self.low_shown = !now.plugged_in && now.percent <= LOW;
            self.critical_shown = !now.plugged_in && now.percent <= CRITICAL;
            self.full_shown = now.plugged_in && now.percent >= 100;
            return out;
        };

        if now.plugged_in != last.plugged_in {
            out.push(alert(if now.plugged_in { BatteryKind::PluggedIn } else { BatteryKind::Unplugged }));
        }
        if now.plugged_in {
            self.low_shown = false;
            self.critical_shown = false;
            if now.percent >= 100 && !self.full_shown && last.plugged_in {
                out.push(alert(BatteryKind::Full));
            }
            if now.percent >= 100 {
                self.full_shown = true;
            }
        } else {
            if now.percent <= CRITICAL && !self.critical_shown {
                self.critical_shown = true;
                self.low_shown = true;
                out.push(alert(BatteryKind::Critical));
            } else if now.percent <= LOW && !self.low_shown {
                self.low_shown = true;
                out.push(alert(BatteryKind::Low));
            }
        }
        if now.percent < FULL_RESET {
            self.full_shown = false;
        }
        if now.percent > LOW {
            self.low_shown = false;
        }
        if now.percent > CRITICAL {
            self.critical_shown = false;
        }
        out
    }
}

#[tauri::command]
pub fn system_status() -> SystemStatus {
    SystemStatus {
        battery: read_battery().map(|b| BatteryInfo { percent: b.percent, plugged_in: b.plugged_in }),
        windows_dnd: read_windows_dnd(),
    }
}

pub fn watch<R: Runtime>(app: AppHandle<R>) {
    crate::start_thread("system-status", move || {
        let mut tracker = Tracker::default();
        let mut dnd = read_windows_dnd();
        log::info!(
            "system status: battery {}, windows dnd {}",
            read_battery().map_or("none".into(), |b| format!("{}%{}", b.percent, if b.plugged_in { " plugged in" } else { "" })),
            dnd.map_or("unreadable".into(), |d| d.to_string())
        );
        loop {
            if let Some(b) = read_battery() {
                for a in tracker.update(b) {
                    log::info!("battery: {:?} at {}%", a.kind, a.percent);
                    let _ = app.emit(BATTERY_EVENT, a);
                }
            }
            let now = read_windows_dnd();
            if now != dnd {
                dnd = now;
                if let Some(on) = now {
                    log::info!("windows do not disturb: {on}");
                    let _ = app.emit(DND_EVENT, on);
                }
            }
            thread::sleep(POLL);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn b(percent: u8, plugged_in: bool) -> Battery {
        Battery { percent, plugged_in }
    }
    fn kinds(t: &mut Tracker, now: Battery) -> Vec<BatteryKind> {
        t.update(now).into_iter().map(|a| a.kind).collect()
    }

    #[test]
    fn finds_the_do_not_disturb_function() {
        assert!(QUERY_WNF.is_some());
        read_windows_dnd(); // calls it: on or off, but no crash
    }

    #[test]
    fn nothing_at_startup() {
        let mut t = Tracker::default();
        assert!(kinds(&mut t, b(15, false)).is_empty());
        // Already low at startup: not announced again while still low.
        assert!(kinds(&mut t, b(14, false)).is_empty());
    }

    #[test]
    fn plug_and_unplug() {
        let mut t = Tracker::default();
        kinds(&mut t, b(60, false));
        assert_eq!(kinds(&mut t, b(60, true)), vec![BatteryKind::PluggedIn]);
        assert_eq!(kinds(&mut t, b(60, false)), vec![BatteryKind::Unplugged]);
        assert!(kinds(&mut t, b(60, false)).is_empty());
    }

    #[test]
    fn low_then_critical_once_each() {
        let mut t = Tracker::default();
        kinds(&mut t, b(22, false));
        assert!(kinds(&mut t, b(21, false)).is_empty());
        assert_eq!(kinds(&mut t, b(20, false)), vec![BatteryKind::Low]);
        assert!(kinds(&mut t, b(15, false)).is_empty());
        assert_eq!(kinds(&mut t, b(10, false)), vec![BatteryKind::Critical]);
        assert!(kinds(&mut t, b(9, false)).is_empty());
        // Charging resets them.
        assert_eq!(kinds(&mut t, b(9, true)), vec![BatteryKind::PluggedIn]);
        // Unplugging while very low warns again straight away.
        assert_eq!(kinds(&mut t, b(9, false)), vec![BatteryKind::Unplugged, BatteryKind::Critical]);
        assert!(kinds(&mut t, b(8, false)).is_empty());
    }

    #[test]
    fn jumping_straight_to_critical_shows_only_critical() {
        let mut t = Tracker::default();
        kinds(&mut t, b(30, false));
        assert_eq!(kinds(&mut t, b(9, false)), vec![BatteryKind::Critical]);
        assert!(kinds(&mut t, b(8, false)).is_empty());
    }

    #[test]
    fn full_once_while_charging() {
        let mut t = Tracker::default();
        kinds(&mut t, b(98, true));
        assert!(kinds(&mut t, b(99, true)).is_empty());
        assert_eq!(kinds(&mut t, b(100, true)), vec![BatteryKind::Full]);
        assert!(kinds(&mut t, b(100, true)).is_empty());
        // Unplug and plug back in at 100 %: no second "fully charged".
        kinds(&mut t, b(100, false));
        assert_eq!(kinds(&mut t, b(100, true)), vec![BatteryKind::PluggedIn]);
        assert!(kinds(&mut t, b(100, true)).is_empty());
        // After dropping below 95 %, it can show again.
        kinds(&mut t, b(90, false));
        kinds(&mut t, b(90, true));
        kinds(&mut t, b(99, true));
        assert_eq!(kinds(&mut t, b(100, true)), vec![BatteryKind::Full]);
    }

    #[test]
    fn serializes_for_the_ui() {
        let json = serde_json::to_string(&BatteryAlert { kind: BatteryKind::PluggedIn, percent: 64, plugged_in: true }).unwrap();
        assert_eq!(json, r#"{"kind":"pluggedIn","percent":64,"pluggedIn":true}"#);
    }
}
