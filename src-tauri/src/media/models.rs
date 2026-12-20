//! Serializable data sent to the frontend. Field names are camelCase to match
//! `src/types/media.ts`.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PlaybackStatus {
    Closed,
    Opened,
    Changing,
    Stopped,
    Playing,
    Paused,
}

/// The player's repeat mode (Windows' MediaPlaybackAutoRepeatMode).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RepeatMode {
    None,
    Track,
    List,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackInfo {
    pub title: String,
    pub artist: String,
    pub album: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ControlSupport {
    pub play: bool,
    pub pause: bool,
    pub toggle: bool,
    pub next: bool,
    pub previous: bool,
    pub seek: bool,
    pub shuffle: bool,
    pub repeat: bool,
}

/// Playback position as observed at `captured_at_ms` (Unix ms). The frontend
/// extrapolates forward while playing, so no periodic position events are needed.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Timeline {
    pub position_ms: f64,
    pub duration_ms: f64,
    pub captured_at_ms: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    pub app_name: String,
    pub is_playing: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaState {
    /// False when the Windows media session API could not be reached.
    pub available: bool,
    pub error: Option<String>,
    pub session_id: Option<String>,
    pub app_name: Option<String>,
    /// True when the user pinned a session instead of following Windows' current one.
    pub pinned: bool,
    pub track: Option<TrackInfo>,
    pub artwork_id: Option<String>,
    pub status: PlaybackStatus,
    pub playback_rate: f64,
    pub controls: ControlSupport,
    /// None when the player doesn't report it.
    pub shuffle: Option<bool>,
    pub repeat: Option<RepeatMode>,
    pub timeline: Option<Timeline>,
    pub sessions: Vec<SessionSummary>,
    /// Every app with an open media session, ignored ones included (Settings → Players).
    pub apps: Vec<String>,
}

impl MediaState {
    pub fn empty(available: bool, error: Option<String>) -> Self {
        Self {
            available,
            error,
            session_id: None,
            app_name: None,
            pinned: false,
            track: None,
            artwork_id: None,
            status: PlaybackStatus::Closed,
            playback_rate: 1.0,
            controls: ControlSupport::default(),
            shuffle: None,
            repeat: None,
            timeline: None,
            sessions: Vec::new(),
            apps: Vec::new(),
        }
    }

    /// Equality that ignores the timeline, which changes continuously.
    pub fn same_except_timeline(&self, other: &Self) -> bool {
        let mut a = self.clone();
        a.timeline = other.timeline;
        a == *other
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Artwork {
    pub id: String,
    /// `data:<mime>;base64,...`
    pub data_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSnapshot {
    pub state: MediaState,
    pub artwork: Option<Artwork>,
}

/// Turns an AppUserModelId (e.g. `Spotify.exe`, `MSEdge`,
/// `Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic`) into a display name.
pub fn friendly_app_name(aumid: &str) -> String {
    let lower = aumid.to_ascii_lowercase();
    let known: &[(&str, &str)] = &[
        ("music.youtube.com", "YouTube Music"),
        ("spotify", "Spotify"),
        ("msedge", "Edge"),
        ("chrome", "Chrome"),
        ("firefox", "Firefox"),
        ("308046b0af4a39cb", "Firefox"),
        ("opera", "Opera"),
        ("brave", "Brave"),
        ("vivaldi", "Vivaldi"),
        ("zunemusic", "Media Player"),
        ("zunevideo", "Movies & TV"),
        ("applemusic", "Apple Music"),
        ("itunes", "iTunes"),
        ("tidal", "TIDAL"),
        ("deezer", "Deezer"),
        ("amazonmusic", "Amazon Music"),
        ("foobar2000", "foobar2000"),
        ("musicbee", "MusicBee"),
        ("vlc", "VLC"),
        ("youtube music", "YouTube Music"),
        ("soundcloud", "SoundCloud"),
    ];
    if let Some((_, name)) = known.iter().find(|(k, _)| lower.contains(k)) {
        return (*name).to_string();
    }
    // Packaged apps: "Publisher.AppName_hash!App" -> "AppName"
    let base = aumid.split('!').next().unwrap_or(aumid);
    let base = base.split('_').next().unwrap_or(base);
    // Installed web apps: "site.example.com-1A2B3C4D_hash!App" -> "site.example.com"
    if let Some((site, tag)) = base.rsplit_once('-')
        && site.contains('.')
        && tag.len() == 8
        && tag.chars().all(|c| c.is_ascii_hexdigit())
    {
        return site.trim_start_matches("www.").to_string();
    }
    let base = base.rsplit(['\\', '/']).next().unwrap_or(base);
    let base = base.strip_suffix(".exe").or_else(|| base.strip_suffix(".EXE")).unwrap_or(base);
    let base = base.rsplit('.').next().filter(|s| !s.is_empty()).unwrap_or(base);
    if base.is_empty() { "Media".to_string() } else { base.to_string() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn friendly_names() {
        assert_eq!(friendly_app_name("Spotify.exe"), "Spotify");
        assert_eq!(friendly_app_name("MSEdge"), "Edge");
        assert_eq!(friendly_app_name("Chrome"), "Chrome");
        assert_eq!(friendly_app_name("308046B0AF4A39CB"), "Firefox");
        assert_eq!(
            friendly_app_name("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic"),
            "Media Player"
        );
        assert_eq!(friendly_app_name("SomeVendor.CoolPlayer_abc123!App"), "CoolPlayer");
        assert_eq!(friendly_app_name("C:\\Apps\\player.exe"), "player");
        assert_eq!(friendly_app_name("music.youtube.com-5929F88E_vezhnr0wkvrcy!App"), "YouTube Music");
        assert_eq!(friendly_app_name("www.example.org-0A1B2C3D_abc!App"), "example.org");
        assert_eq!(friendly_app_name(""), "Media");
    }

    #[test]
    fn equality_ignores_timeline() {
        let mut a = MediaState::empty(true, None);
        let mut b = a.clone();
        a.timeline = Some(Timeline { position_ms: 1.0, duration_ms: 10.0, captured_at_ms: 5.0 });
        b.timeline = None;
        assert!(a.same_except_timeline(&b));
        b.status = PlaybackStatus::Playing;
        assert!(!a.same_except_timeline(&b));
    }
}
