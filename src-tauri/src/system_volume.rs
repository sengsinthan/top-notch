//! Watches the system (default output device) volume and mute, and tells the UI
//! when they change, whether from volume keys, the Windows flyout or another
//! app. Event driven: Core Audio calls back on change; nothing is polled.
//!
//! The per-app player volume (`media::volume`) is separate and never raises
//! these events.

use std::sync::mpsc::{self, Receiver, Sender};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime};
use windows::core::{implement, Result, PCWSTR};
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::Media::Audio::Endpoints::{
    IAudioEndpointVolume, IAudioEndpointVolumeCallback, IAudioEndpointVolumeCallback_Impl,
};
use windows::Win32::Media::Audio::{
    eConsole, eRender, EDataFlow, ERole, IMMDeviceEnumerator, IMMNotificationClient, IMMNotificationClient_Impl,
    MMDeviceEnumerator, AUDIO_VOLUME_NOTIFICATION_DATA, DEVICE_STATE,
};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};

pub const SYSTEM_VOLUME_EVENT: &str = "system://volume";

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct SystemVolume {
    /// 0.0–1.0
    pub level: f32,
    pub muted: bool,
}

enum Msg {
    Volume(SystemVolume),
    DefaultDeviceChanged,
}

#[implement(IAudioEndpointVolumeCallback)]
struct VolumeCallback(Sender<Msg>);

impl IAudioEndpointVolumeCallback_Impl for VolumeCallback_Impl {
    fn OnNotify(&self, data: *mut AUDIO_VOLUME_NOTIFICATION_DATA) -> Result<()> {
        // Called on a Core Audio thread: only hand the values over.
        if let Some(d) = unsafe { data.as_ref() } {
            let _ = self.0.send(Msg::Volume(SystemVolume { level: d.fMasterVolume, muted: d.bMuted.as_bool() }));
        }
        Ok(())
    }
}

#[implement(IMMNotificationClient)]
struct DeviceCallback(Sender<Msg>);

impl IMMNotificationClient_Impl for DeviceCallback_Impl {
    fn OnDeviceStateChanged(&self, _id: &PCWSTR, _state: DEVICE_STATE) -> Result<()> {
        Ok(())
    }
    fn OnDeviceAdded(&self, _id: &PCWSTR) -> Result<()> {
        Ok(())
    }
    fn OnDeviceRemoved(&self, _id: &PCWSTR) -> Result<()> {
        Ok(())
    }
    fn OnDefaultDeviceChanged(&self, flow: EDataFlow, role: ERole, _id: &PCWSTR) -> Result<()> {
        if flow == eRender && role == eConsole {
            let _ = self.0.send(Msg::DefaultDeviceChanged);
        }
        Ok(())
    }
    fn OnPropertyValueChanged(&self, _id: &PCWSTR, _key: &PROPERTYKEY) -> Result<()> {
        Ok(())
    }
}

/// Whether a notification is worth showing: Core Audio also notifies for
/// per-channel (balance) changes and repeats the same level.
pub(crate) fn is_visible_change(last: Option<SystemVolume>, new: SystemVolume) -> bool {
    let pct = |v: SystemVolume| (v.level * 100.0).round() as i32;
    last.is_none_or(|l| l.muted != new.muted || pct(l) != pct(new))
}

/// The default output device's volume control, subscribed to `callback`.
struct Endpoint {
    volume: IAudioEndpointVolume,
    callback: IAudioEndpointVolumeCallback,
}

impl Endpoint {
    fn open(enumerator: &IMMDeviceEnumerator, callback: IAudioEndpointVolumeCallback) -> Result<(Self, SystemVolume)> {
        unsafe {
            let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
            let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
            let current =
                SystemVolume { level: volume.GetMasterVolumeLevelScalar()?, muted: volume.GetMute()?.as_bool() };
            volume.RegisterControlChangeNotify(&callback)?;
            Ok((Self { volume, callback }, current))
        }
    }
}

impl Drop for Endpoint {
    fn drop(&mut self) {
        let _ = unsafe { self.volume.UnregisterControlChangeNotify(&self.callback) };
    }
}

/// Starts the watcher thread for the life of the app.
pub fn watch<R: Runtime>(app: AppHandle<R>) {
    std::thread::Builder::new()
        .name("system-volume".into())
        .spawn(move || {
            if let Err(e) = run(&app) {
                log::warn!("system volume watcher stopped: {e}");
            }
        })
        .expect("failed to spawn system volume watcher");
}

fn run<R: Runtime>(app: &AppHandle<R>) -> Result<()> {
    // Lives for the whole process, so COM is never uninitialised.
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.ok()?;
    let (tx, rx): (Sender<Msg>, Receiver<Msg>) = mpsc::channel();
    let enumerator: IMMDeviceEnumerator = unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)? };
    let devices: IMMNotificationClient = DeviceCallback(tx.clone()).into();
    unsafe { enumerator.RegisterEndpointNotificationCallback(&devices)? };

    let mut last: Option<SystemVolume> = None;
    let open = |last: &mut Option<SystemVolume>| {
        match Endpoint::open(&enumerator, VolumeCallback(tx.clone()).into()) {
            Ok((e, current)) => {
                // A new device's level is the baseline, not a change to show.
                *last = Some(current);
                Some(e)
            }
            Err(e) => {
                log::warn!("no default output device to watch: {e}");
                None
            }
        }
    };
    let mut endpoint = open(&mut last);

    while let Ok(msg) = rx.recv() {
        match msg {
            Msg::Volume(v) => {
                if is_visible_change(last, v) {
                    last = Some(v);
                    let _ = app.emit(SYSTEM_VOLUME_EVENT, v);
                }
            }
            Msg::DefaultDeviceChanged => {
                drop(endpoint.take());
                endpoint = open(&mut last);
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const fn v(level: f32, muted: bool) -> SystemVolume {
        SystemVolume { level, muted }
    }

    #[test]
    fn shows_level_and_mute_changes() {
        assert!(is_visible_change(None, v(0.5, false)));
        assert!(is_visible_change(Some(v(0.5, false)), v(0.52, false)));
        assert!(is_visible_change(Some(v(0.5, false)), v(0.5, true)));
    }

    #[test]
    fn ignores_repeats_and_balance_only_changes() {
        assert!(!is_visible_change(Some(v(0.5, false)), v(0.5, false)));
        assert!(!is_visible_change(Some(v(0.5, false)), v(0.501, false)));
    }
}
