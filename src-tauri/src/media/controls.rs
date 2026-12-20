//! Transport controls for a single session. Each `Try*Async` call returns
//! whether the target app accepted the request; apps may reject or ignore it.

use serde::Deserialize;
use windows::Media::MediaPlaybackAutoRepeatMode as WinRepeat;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as WinStatus,
};

use super::models::RepeatMode;
use super::session::wait;

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Command {
    Play,
    Pause,
    Toggle,
    Next,
    Previous,
    /// Absolute position in milliseconds from the start of the track.
    Seek { position_ms: f64 },
    Shuffle { on: bool },
    Repeat { mode: RepeatMode },
}

pub fn execute(session: &Session, command: Command) -> Result<bool, String> {
    let info = session.GetPlaybackInfo().map_err(|e| e.message())?;
    let controls = info.Controls().map_err(|e| e.message())?;
    let enabled = |r: windows::core::Result<bool>| r.unwrap_or(false);

    let op = match command {
        Command::Play => session.TryPlayAsync(),
        Command::Pause => session.TryPauseAsync(),
        Command::Toggle => {
            if enabled(controls.IsPlayPauseToggleEnabled()) {
                session.TryTogglePlayPauseAsync()
            } else if info.PlaybackStatus().ok() == Some(WinStatus::Playing) {
                session.TryPauseAsync()
            } else {
                session.TryPlayAsync()
            }
        }
        Command::Next => {
            if !enabled(controls.IsNextEnabled()) {
                return Ok(false);
            }
            session.TrySkipNextAsync()
        }
        Command::Previous => {
            if !enabled(controls.IsPreviousEnabled()) {
                return Ok(false);
            }
            session.TrySkipPreviousAsync()
        }
        Command::Seek { position_ms } => {
            if !enabled(controls.IsPlaybackPositionEnabled()) || !position_ms.is_finite() {
                return Ok(false);
            }
            // The requested position is relative to the timeline's StartTime.
            let start = session
                .GetTimelineProperties()
                .and_then(|t| t.StartTime())
                .map(|t| t.Duration)
                .unwrap_or(0);
            let ticks = start + (position_ms.max(0.0) * 10_000.0) as i64;
            session.TryChangePlaybackPositionAsync(ticks)
        }
        Command::Shuffle { on } => {
            if !enabled(controls.IsShuffleEnabled()) {
                return Ok(false);
            }
            session.TryChangeShuffleActiveAsync(on)
        }
        Command::Repeat { mode } => {
            if !enabled(controls.IsRepeatEnabled()) {
                return Ok(false);
            }
            session.TryChangeAutoRepeatModeAsync(to_win_repeat(mode))
        }
    };

    op.and_then(wait).map_err(|e| e.message())
}

fn to_win_repeat(mode: RepeatMode) -> WinRepeat {
    match mode {
        RepeatMode::None => WinRepeat::None,
        RepeatMode::Track => WinRepeat::Track,
        RepeatMode::List => WinRepeat::List,
    }
}
