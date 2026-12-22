//! Synced lyrics from LRCLIB (https://lrclib.net), a free lyrics database that
//! needs no account or key. Only the track's title and artist are sent.
//!
//! Players, browsers especially, often report titles like
//! "Artist - Song (Official Video)" with the channel as the artist, so a few
//! cleaned-up variants of the query are tried in turn. Results (including "not
//! found") are kept in memory for the session; network errors are not, so the
//! next play of the song tries again.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::State;

const SEARCH_URL: &str = "https://lrclib.net/api/search";
const TIMEOUT: Duration = Duration::from_secs(8);
/// LRCLIB's own matching allows the duration to differ by this much.
const DURATION_TOLERANCE_S: f64 = 3.0;
const CACHE_LIMIT: usize = 128;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Lyrics {
    /// LRC text with `[mm:ss.xx]` timestamps; parsed by the UI.
    pub synced: Option<String>,
    pub plain: Option<String>,
    pub instrumental: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Record {
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    instrumental: bool,
    #[serde(default)]
    plain_lyrics: Option<String>,
    #[serde(default)]
    synced_lyrics: Option<String>,
}

impl Record {
    fn has_synced(&self) -> bool {
        self.synced_lyrics.as_deref().is_some_and(|s| !s.trim().is_empty())
    }
    fn has_any(&self) -> bool {
        self.has_synced() || self.instrumental || self.plain_lyrics.as_deref().is_some_and(|s| !s.trim().is_empty())
    }
}

#[derive(Default)]
pub struct LyricsState {
    cache: Mutex<HashMap<String, Option<Lyrics>>>,
    client: Mutex<Option<reqwest::Client>>,
}

impl LyricsState {
    fn client(&self) -> Result<reqwest::Client, String> {
        let mut slot = self.client.lock().unwrap();
        if let Some(c) = slot.as_ref() {
            return Ok(c.clone());
        }
        // Same provider the updater installs (ring, deprecated only for lacking
        // post-quantum key exchange); whichever runs first sets it.
        #[allow(deprecated)]
        if rustls::crypto::CryptoProvider::get_default().is_none() {
            let _ = rustls::crypto::ring::default_provider().install_default();
        }
        let client = reqwest::Client::builder()
            .user_agent(concat!("TopNotch/", env!("CARGO_PKG_VERSION")))
            .timeout(TIMEOUT)
            .build()
            .map_err(|e| e.to_string())?;
        *slot = Some(client.clone());
        Ok(client)
    }
}

/// Words that mark a bracketed part of a title as video/upload noise.
const NOISE: &[&str] = &[
    "official", "video", "audio", "lyric", "lyrics", "visualizer", "visualiser", "hd", "4k", "mv", "m/v",
    "remaster", "remastered", "explicit", "clean", "color coded", "live session",
];

/// Drops "(Official Video)", "[Lyrics]", "【MV】" and the like, and extra spaces.
fn clean_title(title: &str) -> String {
    let mut out = String::with_capacity(title.len());
    let mut chars = title.char_indices().peekable();
    while let Some((i, c)) = chars.next() {
        let close = match c {
            '(' => ')',
            '[' => ']',
            '【' => '】',
            _ => {
                out.push(c);
                continue;
            }
        };
        let rest = &title[i + c.len_utf8()..];
        match rest.find(close) {
            Some(end) => {
                let inner = rest[..end].to_lowercase();
                let noisy = NOISE.iter().any(|w| inner.split(|ch: char| !ch.is_alphanumeric() && ch != '/').any(|t| t == *w))
                    || inner.contains("remaster")
                    || inner.contains("official");
                if noisy {
                    // Skip to just after the closing bracket.
                    let skip_to = i + c.len_utf8() + end + close.len_utf8();
                    while chars.peek().is_some_and(|(j, _)| *j < skip_to) {
                        chars.next();
                    }
                } else {
                    out.push(c);
                }
            }
            None => out.push(c),
        }
    }
    // "Song - Remastered 2011" / "Song - 2011 Remaster"
    let mut s = out.split_whitespace().collect::<Vec<_>>().join(" ");
    if let Some(pos) = s.rfind(" - ")
        && s[pos + 3..].to_lowercase().contains("remaster")
    {
        s.truncate(pos);
    }
    s.trim().to_string()
}

/// YouTube's auto-generated "Artist - Topic" channels and "ArtistVEVO".
fn clean_artist(artist: &str) -> String {
    let a = artist.trim();
    let a = a.strip_suffix(" - Topic").unwrap_or(a);
    let a = a.strip_suffix("VEVO").unwrap_or(a);
    a.trim().to_string()
}

/// (artist, title) pairs to try, most likely first, without duplicates.
fn queries(title: &str, artist: &str) -> Vec<(String, String)> {
    let title = clean_title(title);
    let artist = clean_artist(artist);
    let mut out: Vec<(String, String)> = Vec::new();
    let mut push = |a: String, t: String| {
        if !t.is_empty() && !out.iter().any(|(x, y)| x.eq_ignore_ascii_case(&a) && y.eq_ignore_ascii_case(&t)) {
            out.push((a, t));
        }
    };
    // "Artist - Song" in the title, as video sites name uploads.
    if let Some((left, right)) = title.split_once(" - ") {
        let (left, right) = (left.trim().to_string(), clean_title(right));
        if artist.is_empty() || !title.to_lowercase().contains(&artist.to_lowercase()) {
            push(artist.clone(), title.clone());
        }
        push(left, right);
    }
    push(artist, title);
    out
}

/// The best record: within the duration tolerance when the duration is known,
/// preferring synced lyrics, then the closest duration.
fn pick(records: Vec<Record>, duration_s: Option<f64>) -> Option<Record> {
    let distance = |r: &Record| match (duration_s, r.duration) {
        (Some(want), Some(have)) => (want - have).abs(),
        _ => 0.0,
    };
    records
        .into_iter()
        .filter(|r| r.has_any())
        .filter(|r| match (duration_s, r.duration) {
            (Some(_), Some(_)) => distance(r) <= DURATION_TOLERANCE_S,
            _ => true,
        })
        .min_by(|a, b| {
            b.has_synced()
                .cmp(&a.has_synced())
                .then(distance(a).partial_cmp(&distance(b)).unwrap_or(std::cmp::Ordering::Equal))
        })
}

/// A failed request, without its address: that has the song's title and artist
/// in it, and the text goes to the log.
fn describe(e: reqwest::Error) -> String {
    e.without_url().to_string()
}

async fn search(client: &reqwest::Client, artist: &str, title: &str) -> Result<Vec<Record>, String> {
    let mut params = vec![("track_name", title)];
    if !artist.is_empty() {
        params.push(("artist_name", artist));
    }
    let url = reqwest::Url::parse_with_params(SEARCH_URL, &params).map_err(|e| e.to_string())?;
    let response = client.get(url).send().await.map_err(describe)?;
    if !response.status().is_success() {
        return Err(format!("LRCLIB answered {}", response.status()));
    }
    response.json::<Vec<Record>>().await.map_err(describe)
}

fn cache_key(title: &str, artist: &str, album: &str, duration_s: Option<f64>) -> String {
    let d = duration_s.map(|d| d.round() as i64).unwrap_or(-1);
    format!("{}\u{0}{}\u{0}{}\u{0}{d}", title.to_lowercase(), artist.to_lowercase(), album.to_lowercase())
}

/// Lyrics for a track, or `None` when LRCLIB has none. `duration_ms` 0 = unknown.
#[tauri::command]
pub async fn fetch_lyrics(
    state: State<'_, LyricsState>,
    title: String,
    artist: String,
    album: String,
    duration_ms: u64,
) -> Result<Option<Lyrics>, String> {
    let title: String = title.chars().take(300).collect();
    let artist: String = artist.chars().take(300).collect();
    let duration_s = (duration_ms > 0).then(|| duration_ms as f64 / 1000.0);
    let key = cache_key(&title, &artist, &album, duration_s);
    if let Some(hit) = state.cache.lock().unwrap().get(&key) {
        return Ok(hit.clone());
    }

    let client = state.client()?;
    let mut found = None;
    let mut last_error = None;
    for (a, t) in queries(&title, &artist) {
        match search(&client, &a, &t).await {
            Ok(records) => {
                if let Some(r) = pick(records, duration_s) {
                    found = Some(r);
                    break;
                }
            }
            Err(e) => last_error = Some(e),
        }
    }
    let lyrics = found.map(|r| Lyrics {
        synced: r.synced_lyrics.filter(|s| !s.trim().is_empty()),
        plain: r.plain_lyrics.filter(|s| !s.trim().is_empty()),
        instrumental: r.instrumental,
    });
    match (&lyrics, last_error) {
        // Nothing found and a request failed: maybe offline, so don't remember it.
        (None, Some(e)) => {
            log::info!("lyrics lookup failed: {e}");
            return Err(e);
        }
        (None, None) => log::info!("lyrics: none found"),
        (Some(l), _) => log::info!("lyrics: found ({})", if l.synced.is_some() { "synced" } else { "unsynced" }),
    }
    let mut cache = state.cache.lock().unwrap();
    if cache.len() >= CACHE_LIMIT {
        cache.clear();
    }
    cache.insert(key, lyrics.clone());
    Ok(lyrics)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rec(duration: f64, synced: bool) -> Record {
        Record {
            duration: Some(duration),
            instrumental: false,
            plain_lyrics: Some("words".into()),
            synced_lyrics: synced.then(|| "[00:01.00] words".into()),
        }
    }

    #[test]
    fn errors_do_not_name_the_song() {
        // An address that can't be requested, so nothing is sent.
        let client = LyricsState::default().client().unwrap();
        let request = client.get("nowhere://lrclib.net/api/search?track_name=Secret");
        let error = tauri::async_runtime::block_on(request.send()).unwrap_err();
        assert!(error.to_string().contains("Secret"), "reqwest names the address: {error}");
        assert!(!describe(error).contains("Secret"));
    }

    #[test]
    fn cleans_video_titles() {
        assert_eq!(clean_title("Song (Official Video)"), "Song");
        assert_eq!(clean_title("Song [Lyrics] (HD)"), "Song");
        assert_eq!(clean_title("Song 【MV】"), "Song");
        assert_eq!(clean_title("Song - Remastered 2011"), "Song");
        assert_eq!(clean_title("Song (2009 Remaster)"), "Song");
        // Real parts of a title stay.
        assert_eq!(clean_title("Song (feat. Someone)"), "Song (feat. Someone)");
        assert_eq!(clean_title("Song (Acoustic)"), "Song (Acoustic)");
        assert_eq!(clean_title("Unclosed (bracket"), "Unclosed (bracket");
    }

    #[test]
    fn cleans_channel_names() {
        assert_eq!(clean_artist("Artist - Topic"), "Artist");
        assert_eq!(clean_artist("ArtistVEVO"), "Artist");
        assert_eq!(clean_artist(" Artist "), "Artist");
    }

    #[test]
    fn tries_artist_dash_title_from_video_sites() {
        let q = queries("Artist - Song (Official Video)", "Some Channel");
        assert_eq!(q[0], ("Some Channel".to_string(), "Artist - Song".to_string()));
        assert!(q.contains(&("Artist".to_string(), "Song".to_string())));
        // A normal player: just one query.
        assert_eq!(queries("Song", "Artist"), vec![("Artist".to_string(), "Song".to_string())]);
        // Title already starts with the artist: split first.
        let q = queries("Artist - Song", "Artist");
        assert_eq!(q[0], ("Artist".to_string(), "Song".to_string()));
    }

    #[test]
    fn picks_synced_within_duration() {
        let r = pick(vec![rec(200.0, false), rec(201.0, true), rec(260.0, true)], Some(200.0)).unwrap();
        assert!(r.has_synced());
        assert_eq!(r.duration, Some(201.0));
        // Nothing close enough in length: probably another song.
        assert!(pick(vec![rec(260.0, true)], Some(200.0)).is_none());
        // Unknown duration: take the synced one.
        assert!(pick(vec![rec(100.0, false), rec(300.0, true)], None).unwrap().has_synced());
        assert!(pick(vec![], None).is_none());
    }
}
