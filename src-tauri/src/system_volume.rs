//! Watches the system (default output device) volume and mute, and tells the UI
//! when they change, whether from volume keys, the Windows flyout or another
//! app. Event driven: Core Audio calls back on change; nothing is polled.
//!
//! The default microphone's mute is watched the same way (`system://mic`), and
//! `set_mic_mute` mutes or unmutes every microphone (the mute shortcut).
//!
//! `system://output-lost` says that the output device in use has disconnected
//! (headphones, usually), so that the music can pause.
//!
//! The per-app player volume (`media::volume`) is separate and never raises
//! these events.

use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime};
use windows::core::{implement, Result, GUID, HSTRING, PCWSTR};
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::Media::Audio::Endpoints::{
    IAudioEndpointVolume, IAudioEndpointVolumeCallback, IAudioEndpointVolumeCallback_Impl,
};
use windows::Win32::Media::Audio::{
    eCapture, eConsole, eRender, DigitalAudioDisplayDevice, EDataFlow, ERole, IMMDeviceEnumerator,
    IMMNotificationClient, IMMNotificationClient_Impl, MMDeviceEnumerator, PKEY_AudioEndpoint_FormFactor,
    AUDIO_VOLUME_NOTIFICATION_DATA, DEVICE_STATE, DEVICE_STATE_ACTIVE, DEVICE_STATE_NOTPRESENT, DEVICE_STATE_UNPLUGGED,
};
use windows::Win32::System::Com::StructuredStorage::PropVariantToGUID;
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ};

use crate::media::volume::{take_pwstr, Com};

pub const SYSTEM_VOLUME_EVENT: &str = "system://volume";
pub const MIC_EVENT: &str = "system://mic";
pub const OUTPUT_LOST_EVENT: &str = "system://output-lost";
/// Try again this often while there's no Core Audio (it may still be starting
/// when Top Notch launches with Windows) or no output device.
const RETRY: Duration = Duration::from_secs(30);
/// Windows may name the new output device before it marks the old one as gone.
const SETTLE: Duration = Duration::from_millis(250);
/// System.Devices.ContainerId: the thing a device is part of (a headset, say).
const CONTAINER_KEY: PROPERTYKEY =
    PROPERTYKEY { fmtid: GUID::from_u128(0x8c7ed206_3f8a_4827_b3ab_ae9e1faefc6c), pid: 2 };
/// The container of what is built into the PC.
const BUILT_IN: GUID = GUID::from_u128(0x00000000_0000_0000_ffff_ffffffffffff);

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct SystemVolume {
    /// 0.0–1.0
    pub level: f32,
    pub muted: bool,
}

/// The default microphone (Windows' default recording device).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct MicState {
    /// False when there is no microphone.
    pub present: bool,
    pub muted: bool,
}

const NO_MIC: MicState = MicState { present: false, muted: false };

enum Msg {
    Volume(SystemVolume),
    MicMuted(bool),
    /// The default output (eRender) or recording (eCapture) device changed.
    DefaultDeviceChanged(EDataFlow),
}

#[implement(IAudioEndpointVolumeCallback)]
struct VolumeCallback {
    tx: Sender<Msg>,
    /// Watching the microphone rather than the output device.
    mic: bool,
}

impl IAudioEndpointVolumeCallback_Impl for VolumeCallback_Impl {
    fn OnNotify(&self, data: *mut AUDIO_VOLUME_NOTIFICATION_DATA) -> Result<()> {
        // Called on a Core Audio thread: only hand the values over.
        if let Some(d) = unsafe { data.as_ref() } {
            let msg = if self.mic {
                Msg::MicMuted(d.bMuted.as_bool())
            } else {
                Msg::Volume(SystemVolume { level: d.fMasterVolume, muted: d.bMuted.as_bool() })
            };
            let _ = self.tx.send(msg);
        }
        Ok(())
    }
}

#[implement(IMMNotificationClient)]
struct DeviceCallback(Sender<Msg>);

impl IMMNotificationClient_Impl for DeviceCallback_Impl {
    fn OnDeviceStateChanged(&self, _id: &PCWSTR, _state: DEVICE_STATE) -> Result<()> {
        crate::privacy::devices_changed();
        Ok(())
    }
    fn OnDeviceAdded(&self, _id: &PCWSTR) -> Result<()> {
        crate::privacy::devices_changed();
        Ok(())
    }
    fn OnDeviceRemoved(&self, _id: &PCWSTR) -> Result<()> {
        crate::privacy::devices_changed();
        Ok(())
    }
    fn OnDefaultDeviceChanged(&self, flow: EDataFlow, role: ERole, _id: &PCWSTR) -> Result<()> {
        if role == eConsole && (flow == eRender || flow == eCapture) {
            let _ = self.0.send(Msg::DefaultDeviceChanged(flow));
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

/// The default output or recording device's volume control, subscribed to `callback`.
struct Endpoint {
    id: HSTRING,
    volume: IAudioEndpointVolume,
    callback: IAudioEndpointVolumeCallback,
}

impl Endpoint {
    fn open(
        enumerator: &IMMDeviceEnumerator,
        flow: EDataFlow,
        callback: IAudioEndpointVolumeCallback,
    ) -> Result<(Self, SystemVolume)> {
        unsafe {
            let device = enumerator.GetDefaultAudioEndpoint(flow, eConsole)?;
            let id = HSTRING::from(take_pwstr(device.GetId()?));
            let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
            let current =
                SystemVolume { level: volume.GetMasterVolumeLevelScalar()?, muted: volume.GetMute()?.as_bool() };
            volume.RegisterControlChangeNotify(&callback)?;
            Ok((Self { id, volume, callback }, current))
        }
    }
}

impl Drop for Endpoint {
    fn drop(&mut self) {
        let _ = unsafe { self.volume.UnregisterControlChangeNotify(&self.callback) };
    }
}

/// Whether an output device disconnected: unplugged or out of reach, not just
/// switched away from. The built-in speakers don't count, as they go for a moment
/// after sleep, and on some PCs while headphones are plugged in. Nor does a
/// monitor, which goes whenever it sleeps. The rest does, whatever it says it is:
/// USB headphones often call themselves speakers.
fn has_disconnected(state: DEVICE_STATE, container: GUID, form: u32) -> bool {
    (state == DEVICE_STATE_UNPLUGGED || state == DEVICE_STATE_NOTPRESENT)
        && container != BUILT_IN
        && form != DigitalAudioDisplayDevice.0 as u32
}

/// `has_disconnected` for the output device with this id, now or in a moment.
fn is_lost(enumerator: &IMMDeviceEnumerator, id: &HSTRING) -> bool {
    let look = || -> Result<bool> {
        unsafe {
            let device = enumerator.GetDevice(id)?;
            let about = device.OpenPropertyStore(STGM_READ)?;
            let container = PropVariantToGUID(&about.GetValue(&CONTAINER_KEY)?)?;
            let form = u32::try_from(&about.GetValue(&PKEY_AudioEndpoint_FormFactor)?)?;
            Ok(has_disconnected(device.GetState()?, container, form))
        }
    };
    look().unwrap_or(false) || {
        std::thread::sleep(SETTLE);
        look().unwrap_or(false)
    }
}

/// Starts the watcher thread for the life of the app.
pub fn watch<R: Runtime>(app: AppHandle<R>) {
    crate::start_thread("system-volume", move || {
        let mut warned = false;
        // It only fails before it has started watching.
        while let Err(e) = run(&app) {
            if !warned {
                log::warn!("system volume can't be watched yet, trying again: {e}");
                warned = true;
            }
            std::thread::sleep(RETRY);
        }
    });
}

fn run<R: Runtime>(app: &AppHandle<R>) -> Result<()> {
    // Lives for the whole process, so COM is never uninitialised.
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.ok()?;
    let (tx, rx): (Sender<Msg>, Receiver<Msg>) = mpsc::channel();
    let enumerator = enumerator()?;
    let devices: IMMNotificationClient = DeviceCallback(tx.clone()).into();
    unsafe { enumerator.RegisterEndpointNotificationCallback(&devices)? };

    let mut last: Option<SystemVolume> = None;
    // `had`: there was one until now, so losing it is worth a line in the log.
    let open = |last: &mut Option<SystemVolume>, had: bool| {
        match Endpoint::open(&enumerator, eRender, VolumeCallback { tx: tx.clone(), mic: false }.into()) {
            Ok((e, current)) => {
                // A new device's level is the baseline, not a change to show.
                *last = Some(current);
                Some(e)
            }
            Err(e) => {
                if had {
                    log::warn!("no default output device to watch: {e}");
                }
                None
            }
        }
    };
    let mut endpoint = open(&mut last, true);

    // No microphone is normal on a desktop PC: nothing to warn about.
    let open_mic = || match Endpoint::open(&enumerator, eCapture, VolumeCallback { tx: tx.clone(), mic: true }.into()) {
        Ok((e, current)) => (Some(e), MicState { present: true, muted: current.muted }),
        Err(_) => (None, NO_MIC),
    };
    let (mut mic, mut mic_state) = open_mic();
    log::info!("microphone: {mic_state:?}");
    // The UI may have asked before Core Audio was ready.
    let _ = app.emit(MIC_EVENT, mic_state);

    loop {
        let msg = if endpoint.is_some() { rx.recv().map_err(RecvTimeoutError::from) } else { rx.recv_timeout(RETRY) };
        let msg = match msg {
            Ok(msg) => msg,
            Err(RecvTimeoutError::Timeout) => {
                // Still no output device: look for both devices again.
                let _ = tx.send(Msg::DefaultDeviceChanged(eRender));
                let _ = tx.send(Msg::DefaultDeviceChanged(eCapture));
                continue;
            }
            Err(RecvTimeoutError::Disconnected) => return Ok(()),
        };
        match msg {
            Msg::Volume(v) => {
                if is_visible_change(last, v) {
                    last = Some(v);
                    let _ = app.emit(SYSTEM_VOLUME_EVENT, v);
                }
            }
            // Also sent for level changes (call apps adjust the mic level): only mute counts.
            Msg::MicMuted(muted) => {
                if mic_state.present && muted != mic_state.muted {
                    mic_state.muted = muted;
                    let _ = app.emit(MIC_EVENT, mic_state);
                }
            }
            Msg::DefaultDeviceChanged(flow) if flow == eCapture => {
                drop(mic.take());
                let (m, state) = open_mic();
                mic = m;
                if state != mic_state {
                    log::info!("microphone: {state:?}");
                    mic_state = state;
                    let _ = app.emit(MIC_EVENT, mic_state);
                }
            }
            Msg::DefaultDeviceChanged(_) => {
                let old = endpoint.take().map(|e| e.id.clone());
                endpoint = open(&mut last, old.is_some());
                if old.is_some_and(|id| is_lost(&enumerator, &id)) {
                    log::info!("the output device disconnected");
                    let _ = app.emit(OUTPUT_LOST_EVENT, ());
                }
            }
        }
    }
}

/// The default microphone's mute.
#[tauri::command]
pub async fn mic_state() -> MicState {
    tauri::async_runtime::spawn_blocking(|| {
        let _com = Com::init();
        read_mic().unwrap_or(NO_MIC)
    })
    .await
    .unwrap_or(NO_MIC)
}

/// Mutes or unmutes every microphone (so the one a call app picked is covered
/// too) and returns the default microphone's state afterwards.
#[tauri::command]
pub async fn set_mic_mute(muted: bool) -> std::result::Result<MicState, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _com = Com::init();
        set_all_mics(muted).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn enumerator() -> Result<IMMDeviceEnumerator> {
    unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }
}

fn read_mic() -> Result<MicState> {
    unsafe {
        let Ok(device) = enumerator()?.GetDefaultAudioEndpoint(eCapture, eConsole) else { return Ok(NO_MIC) };
        let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
        Ok(MicState { present: true, muted: volume.GetMute()?.as_bool() })
    }
}

fn set_all_mics(muted: bool) -> Result<MicState> {
    unsafe {
        let devices = enumerator()?.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)?;
        let count = devices.GetCount()?;
        let mut changed = 0;
        for i in 0..count {
            let set = devices.Item(i).and_then(|d| {
                let volume: IAudioEndpointVolume = d.Activate(CLSCTX_ALL, None)?;
                volume.SetMute(muted, std::ptr::null())
            });
            match set {
                Ok(()) => changed += 1,
                Err(e) => log::warn!("microphone {i}: could not {}: {e}", if muted { "mute" } else { "unmute" }),
            }
        }
        log::info!("{} {changed} of {count} microphones", if muted { "muted" } else { "unmuted" });
    }
    read_mic()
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

    #[test]
    fn tells_a_disconnect_from_other_changes_of_device() {
        use windows::Win32::Media::Audio::{Headphones, Speakers, DEVICE_STATE_DISABLED};
        let (headphones, speakers) = (Headphones.0 as u32, Speakers.0 as u32);
        let external = GUID::from_u128(1);
        assert!(has_disconnected(DEVICE_STATE_UNPLUGGED, external, headphones));
        assert!(has_disconnected(DEVICE_STATE_NOTPRESENT, external, speakers), "USB headphones");
        // Another device was picked in Windows, or this one turned off there.
        assert!(!has_disconnected(DEVICE_STATE_ACTIVE, external, headphones));
        assert!(!has_disconnected(DEVICE_STATE_DISABLED, external, headphones));
        // Headphones were plugged in, the PC woke up, a monitor went to sleep.
        assert!(!has_disconnected(DEVICE_STATE_UNPLUGGED, BUILT_IN, speakers));
        assert!(!has_disconnected(DEVICE_STATE_NOTPRESENT, BUILT_IN, speakers));
        assert!(!has_disconnected(DEVICE_STATE_NOTPRESENT, external, DigitalAudioDisplayDevice.0 as u32));
    }

    #[test]
    fn serializes_mic_state_for_the_ui() {
        let json = serde_json::to_string(&MicState { present: true, muted: true }).unwrap();
        assert_eq!(json, r#"{"present":true,"muted":true}"#);
    }
}
