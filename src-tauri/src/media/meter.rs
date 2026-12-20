//! Live loudness of the current player, for the notch's waveform.
//!
//! Windows keeps a peak meter for every app's audio session (the bars in the
//! volume mixer). While the UI asks for it (music playing) and the notch is
//! on screen, this thread reads the player's meters 10 times a second (the
//! rate the waveform steps at) and emits the level when it visibly changes;
//! otherwise it sleeps. It is loudness only, not a spectrum.
//!
//! Most music is mastered loud, so its raw level barely changes on any fixed
//! scale. The level sent is therefore relative to the last few seconds
//! (automatic gain, like a VU meter's): 0 at the recent quietest, 1 at the
//! recent loudest, so the bars move for loud and quiet tracks alike.

use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Runtime, State};
use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;

use super::volume::{sessions_for, Com};

pub const LEVEL_EVENT: &str = "media://level";
/// The waveform steps 10 times a second on its own ticker (`TICK_MS` in
/// Waveform.tsx), each time with the latest level: reading faster isn't seen.
const TICK: Duration = Duration::from_millis(100);
/// While the notch is hidden (a full-screen app, or hidden from the tray)
/// nothing is read: just check this often whether it is back.
const HIDDEN_TICK: Duration = Duration::from_millis(500);
/// Finding the player's sessions takes tens of milliseconds (every audio
/// session and its process), so the ones found are kept. Sessions come and go
/// (a browser starts a new audio process), so look again: this often while
/// the player is heard,
const RELOOK: Duration = Duration::from_secs(20);
/// this often once it has been silent for `QUIET_FOR` (its audio may have moved),
const RELOOK_QUIET: Duration = Duration::from_secs(3);
const QUIET_FOR: Duration = Duration::from_secs(2);
/// and this often while none are found.
const RELOOK_MISSING: Duration = Duration::from_secs(5);
/// Levels are sent in these steps (finer isn't visible in a 16 px bar).
const STEP: f32 = 0.05;

/// Tells the meter thread which player (AUMID) to follow, or none.
pub struct Meter(Mutex<Sender<Option<String>>>);

pub fn start<R: Runtime>(app: AppHandle<R>) -> Meter {
    let (tx, rx) = mpsc::channel();
    let spawned = thread::Builder::new().name("audio-meter".into()).spawn(move || run(app, rx));
    if let Err(e) = spawned {
        log::warn!("audio meter not started: {e}");
    }
    Meter(Mutex::new(tx))
}

/// Below this peak the player counts as silent.
const SILENT: f32 = 0.005;
/// The smallest range stretched to full height, so near-constant noise stays small.
const MIN_RANGE: f32 = 0.08;
/// How fast the remembered quietest/loudest drift back toward the current
/// level, per tick (10 a second: about 3 s to mostly forget a peak).
const DRIFT: f32 = 0.045;

/// Automatic gain: tracks the recent quietest and loudest peaks.
#[derive(Debug, Clone, Copy, Default)]
pub struct AutoRange {
    lo: f32,
    hi: f32,
    primed: bool,
}

impl AutoRange {
    /// Takes a linear peak (0–1) and returns where it sits in the recent range (0–1).
    pub fn level(&mut self, peak: f32) -> f32 {
        let peak = if peak.is_finite() { peak.clamp(0.0, 1.0) } else { 0.0 };
        if peak < SILENT {
            return 0.0;
        }
        if !self.primed {
            *self = Self { lo: peak, hi: peak, primed: true };
        }
        self.hi = if peak > self.hi { peak } else { self.hi - (self.hi - peak) * DRIFT };
        self.lo = if peak < self.lo { peak } else { self.lo + (peak - self.lo) * DRIFT };
        ((peak - self.lo) / (self.hi - self.lo).max(MIN_RANGE)).clamp(0.0, 1.0)
    }
}

fn run<R: Runtime>(app: AppHandle<R>, rx: Receiver<Option<String>>) {
    let _com = Com::init();
    let mut target: Option<String> = None;
    let mut meters: Vec<IAudioMeterInformation> = Vec::new();
    let mut looked: Option<Instant> = None;
    let mut heard_at = Instant::now();
    let mut last_sent: Option<Option<f32>> = None;
    let mut range = AutoRange::default();

    loop {
        // Idle: wait for a target. Following: wake every tick (slowly while hidden).
        let visible = crate::visibility::is_visible(&app);
        let msg = match &target {
            Some(_) => rx.recv_timeout(if visible { TICK } else { HIDDEN_TICK }),
            None => rx.recv().map_err(|_| RecvTimeoutError::Disconnected),
        };
        match msg {
            Ok(next) => {
                if next != target {
                    target = next;
                    meters.clear();
                    looked = None;
                    last_sent = None;
                    range = AutoRange::default();
                }
                continue;
            }
            Err(RecvTimeoutError::Disconnected) => return,
            Err(RecvTimeoutError::Timeout) => {}
        }
        let Some(aumid) = target.as_deref() else { continue };
        if !visible {
            // Nobody sees the waveform: send the current level again once back.
            last_sent = None;
            continue;
        }

        let quiet = heard_at.elapsed() >= QUIET_FOR;
        if relook_due(looked.map(|t| t.elapsed()), meters.is_empty(), quiet) {
            meters = sessions_for::<IAudioMeterInformation>(aumid).unwrap_or_default();
            looked = Some(Instant::now());
            heard_at = Instant::now();
        }
        // None: this player's audio can't be found (the UI keeps its own animation).
        let level = if meters.is_empty() {
            None
        } else {
            let peak = meters.iter().filter_map(|m| unsafe { m.GetPeakValue() }.ok()).fold(0.0f32, f32::max);
            if peak >= SILENT {
                heard_at = Instant::now();
            }
            Some(quantize(range.level(peak)))
        };
        // Only changes are sent; meanwhile the waveform steps the last level again.
        if last_sent != Some(level) {
            let _ = app.emit(LEVEL_EVENT, level);
            last_sent = Some(level);
        }
    }
}

/// Whether to look for the player's audio sessions again, given how long ago
/// they were last looked for (None: never), whether none were found, and
/// whether the player has been silent a while.
fn relook_due(since: Option<Duration>, missing: bool, quiet: bool) -> bool {
    let Some(since) = since else { return true };
    since >= if missing { RELOOK_MISSING } else if quiet { RELOOK_QUIET } else { RELOOK }
}

/// A level rounded to `STEP`.
fn quantize(level: f32) -> f32 {
    ((level / STEP).round() * STEP * 100.0).round() / 100.0
}

/// The loudest current peak (0–1, linear) of `aumid`'s audio sessions, or None
/// if none can be found. For the meter_probe example.
pub fn read_peak(aumid: &str) -> Option<f32> {
    let _com = Com::init();
    let meters = sessions_for::<IAudioMeterInformation>(aumid).ok()?;
    if meters.is_empty() {
        return None;
    }
    Some(meters.iter().filter_map(|m| unsafe { m.GetPeakValue() }.ok()).fold(0.0, f32::max))
}

/// Follow `session_id`'s audio level (an AUMID), or stop with None.
#[tauri::command]
pub fn set_audio_meter(meter: State<'_, Meter>, session_id: Option<String>) {
    if let Ok(tx) = meter.0.lock() {
        let _ = tx.send(session_id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Peaks measured from Spotify playing a loud pop master (raw 0.24–0.52).
    const LOUD_MASTER: [f32; 20] = [
        0.327, 0.510, 0.325, 0.287, 0.291, 0.337, 0.361, 0.382, 0.253, 0.249, 0.490, 0.305, 0.317, 0.313, 0.519,
        0.291, 0.329, 0.239, 0.430, 0.306,
    ];

    #[test]
    fn a_loud_master_uses_most_of_the_height() {
        let mut r = AutoRange::default();
        // Settle on the track for a few seconds first.
        for _ in 0..3 {
            for p in LOUD_MASTER {
                r.level(p);
            }
        }
        let out: Vec<f32> = LOUD_MASTER.iter().map(|&p| r.level(p)).collect();
        let (min, max) = out.iter().fold((1.0f32, 0.0f32), |(a, b), &x| (a.min(x), b.max(x)));
        assert!(max - min > 0.7, "range {min}..{max}");
    }

    #[test]
    fn the_same_track_quieter_moves_the_same() {
        let (mut a, mut b) = (AutoRange::default(), AutoRange::default());
        for _ in 0..3 {
            for p in LOUD_MASTER {
                a.level(p);
                b.level(p * 0.4);
            }
        }
        for p in LOUD_MASTER {
            assert!((a.level(p) - b.level(p * 0.4)).abs() < 0.15);
        }
    }

    #[test]
    fn sessions_are_looked_for_again_sooner_when_silent_or_missing() {
        let s = Duration::from_secs;
        assert!(relook_due(None, false, false));
        assert!(!relook_due(Some(s(10)), false, false));
        assert!(relook_due(Some(s(20)), false, false));
        assert!(!relook_due(Some(s(2)), false, true));
        assert!(relook_due(Some(s(3)), false, true));
        assert!(!relook_due(Some(s(4)), true, false));
        assert!(relook_due(Some(s(5)), true, true));
    }

    #[test]
    fn levels_are_sent_in_visible_steps() {
        assert_eq!(quantize(0.0), 0.0);
        assert_eq!(quantize(0.52), 0.5);
        assert_eq!(quantize(0.53), 0.55);
        assert_eq!(quantize(1.0), 1.0);
        assert_eq!(quantize(0.15), 0.15);
    }

    #[test]
    fn silence_and_steady_noise_stay_low() {
        let mut r = AutoRange::default();
        assert_eq!(r.level(0.0), 0.0);
        assert_eq!(r.level(f32::NAN), 0.0);
        for i in 0..60 {
            let hum = 0.2 + if i % 2 == 0 { 0.005 } else { -0.005 };
            assert!(r.level(hum) < 0.15);
        }
    }
}
