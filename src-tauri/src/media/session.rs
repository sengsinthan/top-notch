//! Media session discovery, event subscription and state building.
//!
//! All WinRT objects live on one dedicated worker thread. Native event handlers
//! only post a message to that thread's channel; the worker coalesces bursts of
//! messages, rebuilds the state once and emits it only when something visible
//! changed. A slow fallback tick (5 s) covers apps that don't raise timeline events.

use std::collections::HashMap;
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use base64::Engine;
use windows::core::{Interface, RuntimeType};
use windows::Foundation::TypedEventHandler;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionMediaProperties as MediaProperties,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as WinStatus,
};
use windows::Storage::Streams::{DataReader, IInputStream};
use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};
use windows_future::{AsyncOperationCompletedHandler, AsyncStatus, IAsyncOperation};

use super::controls::{self, Command};
use super::models::*;

const FALLBACK_TICK: Duration = Duration::from_secs(5);
const RECONNECT_DELAY: Duration = Duration::from_secs(10);
const POST_COMMAND_REFRESH: Duration = Duration::from_millis(400);
/// How long after a player appears its state is checked (see `check_playback`).
const PLAYBACK_CHECK: Duration = Duration::from_millis(500);
const ASYNC_TIMEOUT: Duration = Duration::from_secs(3);
/// A command the worker hasn't got to within this long is dropped: a hung player
/// can keep it busy, and a click carried out much later would only surprise.
const COMMAND_START: Duration = Duration::from_secs(4);
/// How long a command's result is waited for: its start, then the player's answer.
/// Longer than both, so a command reported as timed out doesn't still happen.
const COMMAND_REPLY: Duration = Duration::from_secs(COMMAND_START.as_secs() + ASYNC_TIMEOUT.as_secs() + 1);
/// Timeline drift (ms) beyond which a corrected position is pushed to the UI.
const DRIFT_THRESHOLD_MS: f64 = 1500.0;
const MAX_ARTWORK_BYTES: u64 = 8 * 1024 * 1024;

pub enum Emit {
    State(Box<MediaState>),
    Artwork(Artwork),
}

pub type Reply = Sender<Result<bool, String>>;

pub enum Msg {
    /// A command, and when it was sent (see `COMMAND_START`).
    Command(Command, Instant, Reply),
    Select(Option<String>),
    /// Apps (display names) the notch never shows or controls.
    SetIgnored(Vec<String>),
    SessionsChanged,
    CurrentSessionChanged,
    PropertiesChanged(String),
    PlaybackChanged(String),
    TimelineChanged(String),
    Shutdown,
}

/// Handle owned by the Tauri app: send messages, read the latest snapshot.
pub struct MediaHandle {
    tx: Sender<Msg>,
    snapshot: Arc<Mutex<MediaSnapshot>>,
    thread: Mutex<Option<std::thread::JoinHandle<()>>>,
}

impl MediaHandle {
    pub fn snapshot(&self) -> MediaSnapshot {
        self.snapshot.lock().map(|s| s.clone()).unwrap_or_else(|p| p.into_inner().clone())
    }

    pub fn command(&self, command: Command) -> Result<bool, String> {
        let (reply_tx, reply_rx) = mpsc::channel();
        self.tx
            .send(Msg::Command(command, Instant::now(), reply_tx))
            .map_err(|_| "media worker is not running".to_string())?;
        reply_rx
            .recv_timeout(COMMAND_REPLY)
            .map_err(|_| "media command timed out".to_string())?
    }

    pub fn select(&self, session_id: Option<String>) {
        let _ = self.tx.send(Msg::Select(session_id));
    }

    pub fn set_ignored(&self, apps: Vec<String>) {
        let _ = self.tx.send(Msg::SetIgnored(apps));
    }

    /// Stops the worker and waits for it to release every event handler.
    pub fn shutdown(&self) {
        let _ = self.tx.send(Msg::Shutdown);
        if let Some(t) = self.thread.lock().ok().and_then(|mut t| t.take()) {
            let _ = t.join();
        }
    }
}

pub fn spawn(emit: impl Fn(Emit) + Send + 'static) -> MediaHandle {
    let (tx, rx) = mpsc::channel();
    let snapshot = Arc::new(Mutex::new(MediaSnapshot {
        state: MediaState::empty(true, None),
        artwork: None,
    }));
    let worker_tx = tx.clone();
    let worker_snapshot = snapshot.clone();
    let thread = std::thread::Builder::new()
        .name("media-session".into())
        .spawn(move || run(rx, worker_tx, worker_snapshot, Box::new(emit)))
        .expect("failed to spawn media thread");
    MediaHandle { tx, snapshot, thread: Mutex::new(Some(thread)) }
}

// ---------------------------------------------------------------------------

struct Tracked {
    id: String,
    app_name: String,
    session: Session,
    tokens: [i64; 3],
}

struct CachedProps {
    session_id: String,
    track: Option<TrackInfo>,
    artwork: Option<Artwork>,
}

struct Worker {
    tx: Sender<Msg>,
    emit: Box<dyn Fn(Emit) + Send>,
    shared: Arc<Mutex<MediaSnapshot>>,
    manager: Option<(Manager, [i64; 2])>,
    sessions: Vec<Tracked>,
    pinned: Option<String>,
    /// App display names to leave out (lower case).
    ignored: Vec<String>,
    props: Option<CachedProps>,
    last_state: Option<MediaState>,
    last_artwork_id: Option<String>,
    refresh_at: Option<Instant>,
    check_at: Option<Instant>,
    // Dirty flags, set while draining a burst of messages.
    sessions_dirty: bool,
    props_dirty: bool,
    state_dirty: bool,
}

fn run(rx: Receiver<Msg>, tx: Sender<Msg>, shared: Arc<Mutex<MediaSnapshot>>, emit: Box<dyn Fn(Emit) + Send>) {
    // The worker is a plain thread: join the multithreaded apartment so WinRT
    // proxies and event callbacks work without a message pump.
    let _ = unsafe { RoInitialize(RO_INIT_MULTITHREADED) };

    let mut w = Worker::new(tx, emit, shared);

    loop {
        if w.manager.is_none()
            && let Err(e) = w.connect() {
                log::warn!("media session manager unavailable: {e}");
                w.publish(MediaState::empty(false, Some(e)), true);
                match rx.recv_timeout(RECONNECT_DELAY) {
                    Ok(m) => {
                        if !w.handle_unavailable(m) {
                            break;
                        }
                    }
                    Err(RecvTimeoutError::Timeout) => {}
                    Err(RecvTimeoutError::Disconnected) => break,
                }
                continue;
            }

        if w.sessions_dirty || w.props_dirty || w.state_dirty {
            w.refresh();
            if w.manager.is_none() {
                continue; // the connection was lost: connect again
            }
        }

        let timeout = w.next_timeout();
        let first = match rx.recv_timeout(timeout) {
            Ok(m) => Some(m),
            Err(RecvTimeoutError::Timeout) => None,
            Err(RecvTimeoutError::Disconnected) => break,
        };
        match first {
            None => {
                // Fallback tick, or a scheduled refresh or check.
                w.refresh_at = None;
                w.state_dirty = true;
                w.check_connection();
                if w.check_at.is_some_and(|at| at <= Instant::now()) {
                    w.check_at = None;
                    w.check_playback();
                }
            }
            Some(Msg::Shutdown) => break,
            Some(m) => {
                if !w.handle(m) {
                    break;
                }
                // Coalesce whatever else is already queued.
                let mut stop = false;
                while let Ok(m) = rx.try_recv() {
                    if !w.handle(m) {
                        stop = true;
                        break;
                    }
                }
                if stop {
                    break;
                }
            }
        }
    }

    w.disconnect();
}

impl Worker {
    fn new(tx: Sender<Msg>, emit: Box<dyn Fn(Emit) + Send>, shared: Arc<Mutex<MediaSnapshot>>) -> Self {
        Self {
            tx,
            emit,
            shared,
            manager: None,
            sessions: Vec::new(),
            pinned: None,
            ignored: Vec::new(),
            props: None,
            last_state: None,
            last_artwork_id: None,
            refresh_at: None,
            check_at: None,
            sessions_dirty: true,
            props_dirty: true,
            state_dirty: true,
        }
    }

    fn connect(&mut self) -> Result<(), String> {
        let op = Manager::RequestAsync().map_err(|e| e.message())?;
        let manager = wait(op).map_err(|e| format!("could not open media session manager: {e}"))?;
        // A manager that can't list its sessions is no use: try again later instead.
        manager.GetSessions().map_err(|e| format!("could not list media sessions: {e}"))?;

        let tx = self.tx.clone();
        let t1 = manager
            .SessionsChanged(&TypedEventHandler::new(move |_, _| {
                let _ = tx.send(Msg::SessionsChanged);
                Ok(())
            }))
            .map_err(|e| e.message())?;
        let tx = self.tx.clone();
        let t2 = manager
            .CurrentSessionChanged(&TypedEventHandler::new(move |_, _| {
                let _ = tx.send(Msg::CurrentSessionChanged);
                Ok(())
            }))
            .map_err(|e| e.message())?;

        self.manager = Some((manager, [t1, t2]));
        self.sessions_dirty = true;
        self.props_dirty = true;
        self.state_dirty = true;
        Ok(())
    }

    fn disconnect(&mut self) {
        self.unsubscribe_sessions();
        if let Some((m, [t1, t2])) = self.manager.take() {
            let _ = m.RemoveSessionsChanged(t1);
            let _ = m.RemoveCurrentSessionChanged(t2);
        }
        self.props = None;
    }

    /// If Windows' media service fails (e.g. it restarted), nothing says so and
    /// the manager is no use any more: lets go of it, so the worker connects again.
    fn check_connection(&mut self) {
        let Some((manager, _)) = &self.manager else { return };
        if let Err(e) = manager.GetSessions() {
            self.connection_lost(&e);
        }
    }

    /// Windows can lose a change that a player makes just as it appears. Here its
    /// session then keeps the old state until the next change: a song that plays
    /// shows as paused, and can't be seeked. A manager opened afterwards has it
    /// right, so if that one says something else, the worker connects again.
    fn check_playback(&mut self) {
        let Some((manager, _)) = &self.manager else { return };
        let Ok(new) = Manager::RequestAsync().and_then(wait) else { return };
        if playback_by_app(manager) != playback_by_app(&new) {
            log::info!("a media session was out of date, connecting again");
            self.disconnect();
        }
    }

    fn connection_lost(&mut self, e: &windows::core::Error) {
        log::warn!("lost the media session manager, connecting again: {e}");
        self.disconnect();
    }

    /// Handles a message while media sessions are unavailable: settings still
    /// count (the UI sends them only once), commands can't be carried out.
    /// Returns false when the worker should stop.
    fn handle_unavailable(&mut self, msg: Msg) -> bool {
        if let Msg::Command(_, _, reply) = msg {
            let _ = reply.send(Err("Windows media sessions are unavailable".into()));
            return true;
        }
        self.handle(msg)
    }

    /// Returns false when the worker should stop.
    fn handle(&mut self, msg: Msg) -> bool {
        match msg {
            Msg::Shutdown => return false,
            Msg::SessionsChanged => {
                self.sessions_dirty = true;
                self.state_dirty = true;
                self.check_at = Some(Instant::now() + PLAYBACK_CHECK);
            }
            Msg::CurrentSessionChanged => self.state_dirty = true,
            Msg::PropertiesChanged(id) => {
                if self.props.as_ref().is_none_or(|p| p.session_id == id) {
                    self.props_dirty = true;
                }
                self.state_dirty = true;
            }
            Msg::PlaybackChanged(_) | Msg::TimelineChanged(_) => self.state_dirty = true,
            Msg::Select(id) => {
                self.pinned = id.filter(|id| self.visible().any(|s| &s.id == id));
                self.state_dirty = true;
            }
            Msg::SetIgnored(apps) => {
                self.ignored = apps.iter().map(|a| a.to_lowercase()).collect();
                if self.pinned.as_ref().is_some_and(|p| !self.visible().any(|s| &s.id == p)) {
                    self.pinned = None;
                }
                log::info!("ignored players: {}", apps.len());
                self.state_dirty = true;
            }
            Msg::Command(_, sent, reply) if sent.elapsed() >= COMMAND_START => {
                log::warn!("media command dropped: the player kept the worker busy for {:.1?}", sent.elapsed());
                let _ = reply.send(Err("The player took too long to answer".into()));
            }
            Msg::Command(cmd, _, reply) => {
                // Apply pending session changes first so the command hits the right target.
                if self.sessions_dirty {
                    self.resubscribe();
                }
                let result = match self.current() {
                    Some(t) => controls::execute(&t.session, cmd),
                    None => Err("No media session is active".to_string()),
                };
                let _ = reply.send(result);
                self.refresh_at = Some(Instant::now() + POST_COMMAND_REFRESH);
                self.state_dirty = true;
            }
        }
        true
    }

    fn next_timeout(&self) -> Duration {
        let tick = if self.last_state.as_ref().is_some_and(|s| s.session_id.is_some()) {
            FALLBACK_TICK
        } else {
            // Nothing to keep fresh; session events will wake us.
            Duration::from_secs(60)
        };
        match self.refresh_at.into_iter().chain(self.check_at).min() {
            Some(at) => at.saturating_duration_since(Instant::now()).min(tick),
            None => tick,
        }
    }

    // --- sessions ----------------------------------------------------------

    fn unsubscribe_sessions(&mut self) {
        for t in self.sessions.drain(..) {
            let _ = t.session.RemoveMediaPropertiesChanged(t.tokens[0]);
            let _ = t.session.RemovePlaybackInfoChanged(t.tokens[1]);
            let _ = t.session.RemoveTimelinePropertiesChanged(t.tokens[2]);
        }
    }

    fn resubscribe(&mut self) {
        self.sessions_dirty = false;
        self.unsubscribe_sessions();
        let Some((manager, _)) = &self.manager else { return };
        let list = match manager.GetSessions() {
            Ok(l) => l,
            Err(e) => return self.connection_lost(&e),
        };
        let count = list.Size().unwrap_or(0);
        let mut tracked = Vec::with_capacity(count as usize);
        for i in 0..count {
            let Ok(session) = list.GetAt(i) else { continue };
            let aumid = session.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default();
            let id = unique_id(&aumid, &tracked);
            match subscribe(&session, &id, &self.tx) {
                Ok(tokens) => tracked.push(Tracked {
                    app_name: friendly_app_name(&aumid),
                    id,
                    session,
                    tokens,
                }),
                Err(e) => log::warn!("could not subscribe to session {aumid}: {e}"),
            }
        }
        self.sessions = tracked;
        if self.pinned.as_ref().is_some_and(|p| !self.visible().any(|s| &s.id == p)) {
            // The pinned player went away: follow Windows again.
            self.pinned = None;
        }
    }

    /// Sessions of apps that aren't ignored (Settings → Players).
    fn visible(&self) -> impl Iterator<Item = &Tracked> {
        self.sessions.iter().filter(|t| !is_ignored(&self.ignored, &t.app_name))
    }

    /// The session the notch shows and controls.
    fn current(&self) -> Option<&Tracked> {
        let visible: Vec<&Tracked> = self.visible().collect();
        let ids: Vec<&str> = visible.iter().map(|t| t.id.as_str()).collect();
        let windows_current = || {
            let cur = self.manager.as_ref()?.0.GetCurrentSession().ok()?;
            visible.iter().position(|t| t.session == cur).or_else(|| {
                let aumid = cur.SourceAppUserModelId().ok()?.to_string();
                ids.iter().position(|id| *id == aumid)
            })
        };
        let playing = |i: usize| status_of(&visible[i].session) == PlaybackStatus::Playing;
        choose(&ids, self.pinned.as_deref(), windows_current, playing).map(|i| visible[i])
    }

    // --- state ---------------------------------------------------------------

    fn refresh(&mut self) {
        if self.sessions_dirty {
            self.resubscribe();
            if self.manager.is_none() {
                return; // lost just now: what's on screen stays until it's back
            }
        }
        self.state_dirty = false;

        let mut apps: Vec<String> = Vec::new();
        for t in &self.sessions {
            if !apps.contains(&t.app_name) {
                apps.push(t.app_name.clone());
            }
        }
        let sessions: Vec<SessionSummary> = self
            .visible()
            .map(|t| SessionSummary {
                id: t.id.clone(),
                app_name: t.app_name.clone(),
                is_playing: status_of(&t.session) == PlaybackStatus::Playing,
            })
            .collect();

        let Some(cur) = self.current() else {
            self.props = None;
            self.props_dirty = false;
            let mut s = MediaState::empty(true, None);
            s.sessions = sessions;
            s.apps = apps;
            self.publish(s, false);
            return;
        };
        let (cur_id, cur_name, session) = (cur.id.clone(), cur.app_name.clone(), cur.session.clone());

        if self.props_dirty || self.props.as_ref().is_none_or(|p| p.session_id != cur_id) {
            self.props_dirty = false;
            let (track, artwork) = read_properties(&session);
            self.props = Some(CachedProps { session_id: cur_id.clone(), track, artwork });
        }
        let props = self.props.as_ref().expect("props set above");

        let mut state = MediaState::empty(true, None);
        state.session_id = Some(cur_id);
        state.app_name = Some(cur_name);
        state.pinned = self.pinned.is_some();
        state.track = props.track.clone();
        state.artwork_id = props.artwork.as_ref().map(|a| a.id.clone());
        state.sessions = sessions;
        state.apps = apps;

        read_playback(&session, &mut state);
        state.timeline = read_timeline(&session, state.status, state.playback_rate);

        self.publish(state, false);
    }

    /// Stores the state and emits it when it differs from what the UI already has.
    fn publish(&mut self, state: MediaState, force: bool) {
        // Several MB at worst, and usually the same as last time: copied only when it's new.
        let artwork = self.props.as_ref().and_then(|p| p.artwork.as_ref());
        let artwork_id = artwork.map(|a| a.id.as_str());

        if let Ok(mut shared) = self.shared.lock() {
            shared.state = state.clone();
            if shared.artwork.as_ref().map(|a| a.id.as_str()) != artwork_id {
                shared.artwork = artwork.cloned();
            }
        }

        if let Some(a) = artwork
            && self.last_artwork_id.as_deref() != artwork_id {
                self.last_artwork_id = Some(a.id.clone());
                (self.emit)(Emit::Artwork(a.clone()));
            }

        let changed = match &self.last_state {
            None => true,
            Some(last) => force || !last.same_except_timeline(&state) || timeline_drifted(last, &state),
        };
        if changed {
            self.last_state = Some(state.clone());
            (self.emit)(Emit::State(Box::new(state)));
        }
    }
}

/// Which of the sessions that aren't ignored (by id) the notch shows: the pinned
/// one, else Windows' current one, else (there is none, or it's ignored) one that
/// is playing, else the first. `windows_current` and `playing` ask Windows, so
/// they're only called when needed.
fn choose(
    ids: &[&str],
    pinned: Option<&str>,
    windows_current: impl FnOnce() -> Option<usize>,
    playing: impl Fn(usize) -> bool,
) -> Option<usize> {
    pinned
        .and_then(|p| ids.iter().position(|id| *id == p))
        .or_else(windows_current)
        .or_else(|| (0..ids.len()).find(|&i| playing(i)))
        .or_else(|| (!ids.is_empty()).then_some(0))
}

fn subscribe(session: &Session, id: &str, tx: &Sender<Msg>) -> windows::core::Result<[i64; 3]> {
    let (tx1, id1) = (tx.clone(), id.to_string());
    let t1 = session.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
        let _ = tx1.send(Msg::PropertiesChanged(id1.clone()));
        Ok(())
    }))?;
    let (tx2, id2) = (tx.clone(), id.to_string());
    let t2 = match session.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
        let _ = tx2.send(Msg::PlaybackChanged(id2.clone()));
        Ok(())
    })) {
        Ok(t) => t,
        Err(e) => {
            let _ = session.RemoveMediaPropertiesChanged(t1);
            return Err(e);
        }
    };
    let (tx3, id3) = (tx.clone(), id.to_string());
    let t3 = match session.TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
        let _ = tx3.send(Msg::TimelineChanged(id3.clone()));
        Ok(())
    })) {
        Ok(t) => t,
        Err(e) => {
            let _ = session.RemoveMediaPropertiesChanged(t1);
            let _ = session.RemovePlaybackInfoChanged(t2);
            return Err(e);
        }
    };
    Ok([t1, t2, t3])
}

/// `ignored` is lower case already.
fn is_ignored(ignored: &[String], app_name: &str) -> bool {
    !ignored.is_empty() && ignored.contains(&app_name.to_lowercase())
}

/// Session ids are the app's AUMID, suffixed when one app exposes several sessions.
fn unique_id(aumid: &str, existing: &[Tracked]) -> String {
    let base = if aumid.is_empty() { "unknown" } else { aumid };
    let mut id = base.to_string();
    let mut n = 2;
    while existing.iter().any(|t| t.id == id) {
        id = format!("{base}#{n}");
        n += 1;
    }
    id
}

/// The app's AUMID in a session id made by `unique_id`.
pub(super) fn aumid_of(session_id: &str) -> &str {
    match session_id.rsplit_once('#') {
        Some((aumid, n)) if n.parse::<u32>().is_ok() => aumid,
        _ => session_id,
    }
}

fn status_of(session: &Session) -> PlaybackStatus {
    session
        .GetPlaybackInfo()
        .and_then(|i| i.PlaybackStatus())
        .map(map_status)
        .unwrap_or(PlaybackStatus::Closed)
}

fn map_status(s: WinStatus) -> PlaybackStatus {
    match s {
        WinStatus::Opened => PlaybackStatus::Opened,
        WinStatus::Changing => PlaybackStatus::Changing,
        WinStatus::Stopped => PlaybackStatus::Stopped,
        WinStatus::Playing => PlaybackStatus::Playing,
        WinStatus::Paused => PlaybackStatus::Paused,
        _ => PlaybackStatus::Closed,
    }
}

fn map_repeat(m: windows::Media::MediaPlaybackAutoRepeatMode) -> RepeatMode {
    use windows::Media::MediaPlaybackAutoRepeatMode as W;
    match m {
        W::Track => RepeatMode::Track,
        W::List => RepeatMode::List,
        _ => RepeatMode::None,
    }
}

/// Fills in what the player is doing, and what it can do.
fn read_playback(session: &Session, state: &mut MediaState) {
    let Ok(info) = session.GetPlaybackInfo() else { return };
    state.status = info.PlaybackStatus().map(map_status).unwrap_or(PlaybackStatus::Closed);
    state.playback_rate = info
        .PlaybackRate()
        .and_then(|r| r.Value())
        .ok()
        .filter(|r| r.is_finite() && *r > 0.0)
        .unwrap_or(1.0);
    if let Ok(c) = info.Controls() {
        state.controls = ControlSupport {
            play: c.IsPlayEnabled().unwrap_or(false),
            pause: c.IsPauseEnabled().unwrap_or(false),
            toggle: c.IsPlayPauseToggleEnabled().unwrap_or(false),
            next: c.IsNextEnabled().unwrap_or(false),
            previous: c.IsPreviousEnabled().unwrap_or(false),
            seek: c.IsPlaybackPositionEnabled().unwrap_or(false),
            shuffle: c.IsShuffleEnabled().unwrap_or(false),
            repeat: c.IsRepeatEnabled().unwrap_or(false),
        };
    }
    state.shuffle = info.IsShuffleActive().and_then(|r| r.Value()).ok();
    state.repeat = info.AutoRepeatMode().and_then(|r| r.Value()).ok().map(map_repeat);
}

/// `read_playback` for every session that a manager knows, to compare two managers.
fn playback_by_app(manager: &Manager) -> HashMap<String, MediaState> {
    let Ok(list) = manager.GetSessions() else { return HashMap::new() };
    (0..list.Size().unwrap_or(0))
        .filter_map(|i| list.GetAt(i).ok())
        .map(|session| {
            let mut state = MediaState::empty(true, None);
            read_playback(&session, &mut state);
            (session.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default(), state)
        })
        .collect()
}

fn read_properties(session: &Session) -> (Option<TrackInfo>, Option<Artwork>) {
    let props: MediaProperties = match session.TryGetMediaPropertiesAsync().and_then(wait) {
        Ok(p) => p,
        Err(e) => {
            log::debug!("media properties unavailable: {e}");
            return (None, None);
        }
    };
    let text = |r: windows::core::Result<windows::core::HSTRING>| {
        r.map(|h| h.to_string().trim().to_string()).unwrap_or_default()
    };
    let title = text(props.Title());
    let mut artist = text(props.Artist());
    if artist.is_empty() {
        artist = text(props.AlbumArtist());
    }
    let album = text(props.AlbumTitle());
    let track = if title.is_empty() && artist.is_empty() {
        None
    } else {
        Some(TrackInfo { title, artist, album })
    };
    (track, read_artwork(&props))
}

fn read_artwork(props: &MediaProperties) -> Option<Artwork> {
    let reference = props.Thumbnail().ok()?;
    let stream = reference.OpenReadAsync().and_then(wait).ok()?;
    let size = stream.Size().ok()?;
    if size == 0 || size > MAX_ARTWORK_BYTES {
        return None;
    }
    let declared = stream.ContentType().map(|h| h.to_string()).unwrap_or_default();
    let input: IInputStream = stream.cast().ok()?;
    let reader = DataReader::CreateDataReader(&input).ok()?;
    let loaded = reader.LoadAsync(size as u32).and_then(wait).ok()?;
    let mut bytes = vec![0u8; loaded as usize];
    reader.ReadBytes(&mut bytes).ok()?;
    let _ = reader.Close();
    artwork_from_bytes(&bytes, &declared)
}

pub(crate) fn artwork_from_bytes(bytes: &[u8], declared_mime: &str) -> Option<Artwork> {
    if bytes.is_empty() {
        return None;
    }
    let mime = sniff_mime(bytes)
        .map(str::to_string)
        .or_else(|| declared_mime.starts_with("image/").then(|| declared_mime.to_string()))
        .unwrap_or_else(|| "image/jpeg".to_string());
    let mut h = DefaultHasher::new();
    bytes.hash(&mut h);
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Some(Artwork { id: format!("{:016x}", h.finish()), data_url: format!("data:{mime};base64,{encoded}") })
}

fn sniff_mime(b: &[u8]) -> Option<&'static str> {
    match b {
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [0xFF, 0xD8, 0xFF, ..] => Some("image/jpeg"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("image/webp"),
        [b'B', b'M', ..] => Some("image/bmp"),
        _ => None,
    }
}

fn read_timeline(session: &Session, status: PlaybackStatus, rate: f64) -> Option<Timeline> {
    let tl = session.GetTimelineProperties().ok()?;
    let start = tl.StartTime().ok()?.Duration;
    let end = tl.EndTime().ok()?.Duration;
    let position = tl.Position().ok()?.Duration;
    let updated = tl.LastUpdatedTime().ok().map(|d| d.UniversalTime).unwrap_or(0);
    compute_timeline(start, end, position, updated, status, rate, unix_now_ms())
}

/// Ticks are 100 ns. `updated_utc_ticks` counts from 1601-01-01 (Windows FILETIME).
pub(crate) fn compute_timeline(
    start_ticks: i64,
    end_ticks: i64,
    position_ticks: i64,
    updated_utc_ticks: i64,
    status: PlaybackStatus,
    rate: f64,
    now_ms: f64,
) -> Option<Timeline> {
    let duration_ms = (end_ticks - start_ticks) as f64 / 10_000.0;
    if duration_ms.is_nan() || duration_ms <= 0.0 {
        return None;
    }
    let mut position_ms = (position_ticks - start_ticks) as f64 / 10_000.0;
    if status == PlaybackStatus::Playing && updated_utc_ticks > 0 {
        let updated_ms = filetime_to_unix_ms(updated_utc_ticks);
        let elapsed = now_ms - updated_ms;
        // Ignore clocks in the future and absurdly stale stamps.
        if elapsed > 0.0 && elapsed < duration_ms {
            position_ms += elapsed * rate;
        }
    }
    Some(Timeline {
        position_ms: position_ms.clamp(0.0, duration_ms),
        duration_ms,
        captured_at_ms: now_ms,
    })
}

fn timeline_drifted(last: &MediaState, next: &MediaState) -> bool {
    match (&last.timeline, &next.timeline) {
        (None, None) => false,
        (Some(a), Some(b)) => {
            if (a.duration_ms - b.duration_ms).abs() > 500.0 {
                return true;
            }
            let mut predicted = a.position_ms;
            if last.status == PlaybackStatus::Playing {
                predicted += (b.captured_at_ms - a.captured_at_ms) * last.playback_rate;
            }
            (predicted.min(a.duration_ms) - b.position_ms).abs() > DRIFT_THRESHOLD_MS
        }
        _ => true,
    }
}

const FILETIME_UNIX_EPOCH_TICKS: i64 = 116_444_736_000_000_000;

pub(crate) fn filetime_to_unix_ms(ticks: i64) -> f64 {
    (ticks - FILETIME_UNIX_EPOCH_TICKS) as f64 / 10_000.0
}

fn unix_now_ms() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs_f64() * 1000.0).unwrap_or(0.0)
}

/// Blocks on a WinRT async operation with a timeout, so a hung media app can't
/// freeze the worker.
pub(crate) fn wait<T: RuntimeType + 'static>(op: IAsyncOperation<T>) -> windows::core::Result<T> {
    if op.Status()? == AsyncStatus::Started {
        let (tx, rx) = mpsc::channel::<()>();
        op.SetCompleted(&AsyncOperationCompletedHandler::new(move |_, _| {
            let _ = tx.send(());
            Ok(())
        }))?;
        if rx.recv_timeout(ASYNC_TIMEOUT).is_err() {
            let _ = op.Cancel();
            return Err(windows::core::Error::new(
                windows::Win32::Foundation::E_ABORT,
                "operation timed out",
            ));
        }
    }
    op.GetResults()
}

#[cfg(test)]
mod tests {
    use super::*;

    const SEC: i64 = 10_000_000;

    /// A worker that isn't connected to Windows, as at startup.
    fn worker() -> Worker {
        let shared = MediaSnapshot { state: MediaState::empty(true, None), artwork: None };
        Worker::new(mpsc::channel().0, Box::new(|_| {}), Arc::new(Mutex::new(shared)))
    }

    /// The worker's answer to a command sent `ago`.
    fn answer(w: &mut Worker, ago: Duration) -> String {
        let (tx, rx) = mpsc::channel();
        let sent = Instant::now().checked_sub(ago).expect("the clock goes back far enough");
        assert!(w.handle(Msg::Command(Command::Toggle, sent, tx)));
        rx.try_recv().expect("answered").unwrap_err()
    }

    #[test]
    fn commands_that_waited_too_long_are_dropped() {
        let mut w = worker();
        assert!(answer(&mut w, COMMAND_START).contains("too long"));
        assert!(w.refresh_at.is_none(), "nothing was sent to the player");
        // In time: carried out (here there's nothing to control).
        assert!(answer(&mut w, Duration::from_secs(1)).contains("No media session"));
        assert!(w.refresh_at.is_some());
    }

    #[test]
    fn a_new_player_is_checked_soon_after() {
        let mut w = worker();
        assert!(w.next_timeout() > PLAYBACK_CHECK);
        assert!(w.handle(Msg::SessionsChanged));
        assert!(w.next_timeout() <= PLAYBACK_CHECK);
        // A refresh due sooner still comes first.
        w.refresh_at = Some(Instant::now());
        assert_eq!(w.next_timeout(), Duration::ZERO);
    }

    #[test]
    fn a_timed_out_command_can_no_longer_start() {
        assert!(COMMAND_REPLY > COMMAND_START + ASYNC_TIMEOUT);
    }

    #[test]
    fn settings_count_while_sessions_are_unavailable() {
        let mut w = worker();
        assert!(w.handle_unavailable(Msg::SetIgnored(vec!["Chrome".into()])));
        assert!(is_ignored(&w.ignored, "Chrome"));

        let (tx, rx) = mpsc::channel();
        assert!(w.handle_unavailable(Msg::Command(Command::Next, Instant::now(), tx)));
        assert!(rx.try_recv().unwrap().unwrap_err().contains("unavailable"));
        assert!(!w.handle_unavailable(Msg::Shutdown));
    }

    #[test]
    fn artwork_is_copied_and_sent_only_when_it_changes() {
        let (tx, sent) = mpsc::channel();
        let mut w = worker();
        w.emit = Box::new(move |e| {
            if let Emit::Artwork(a) = e {
                let _ = tx.send(a.id);
            }
        });
        let play = |w: &mut Worker, artwork: Option<&str>| {
            let artwork = artwork.map(|id| Artwork { id: id.into(), data_url: "data:".into() });
            w.props = Some(CachedProps { session_id: "Spotify.exe".into(), track: None, artwork });
            w.publish(MediaState::empty(true, None), true);
        };
        // The stored copy's id, and where its data is: the same place as long as it isn't copied again.
        let stored = |w: &Worker| {
            let shared = w.shared.lock().unwrap();
            shared.artwork.as_ref().map(|a| (a.id.clone(), a.data_url.as_ptr() as usize))
        };

        play(&mut w, Some("a"));
        let first = stored(&w).expect("stored");
        play(&mut w, Some("a"));
        assert_eq!(stored(&w), Some(first), "not copied again");
        play(&mut w, Some("b"));
        assert_eq!(stored(&w).unwrap().0, "b");
        play(&mut w, None);
        assert_eq!(stored(&w), None, "a song without artwork doesn't keep the last one's");
        assert_eq!(sent.try_iter().collect::<Vec<_>>(), ["a", "b"]);
    }

    #[test]
    fn chooses_the_session_to_show() {
        let ids = ["Spotify.exe", "Chrome", "vlc.exe"];
        let none = || None;
        let quiet = |_| false;
        // Pinned first, then Windows' choice, then whatever plays, then the first.
        assert_eq!(choose(&ids, Some("vlc.exe"), || Some(1), |i| i == 0), Some(2));
        assert_eq!(choose(&ids, None, || Some(1), |i| i == 0), Some(1));
        assert_eq!(choose(&ids, None, none, |i| i == 2), Some(2));
        assert_eq!(choose(&ids, None, none, quiet), Some(0));
        // A pinned player that closed (or is ignored, so not listed) doesn't count.
        assert_eq!(choose(&ids, Some("foobar2000.exe"), || Some(1), quiet), Some(1));
        assert_eq!(choose(&[], Some("Chrome"), none, quiet), None);
    }

    #[test]
    fn a_pinned_session_does_not_ask_windows() {
        let asked = || panic!("not needed");
        assert_eq!(choose(&["Chrome"], Some("Chrome"), asked, |_| panic!("not needed")), Some(0));
    }

    #[test]
    fn ignores_apps_by_name_in_any_case() {
        let ignored = vec!["chrome".to_string(), "youtube music".to_string()];
        assert!(is_ignored(&ignored, "Chrome"));
        assert!(is_ignored(&ignored, "YouTube Music"));
        assert!(!is_ignored(&ignored, "Spotify"));
        assert!(!is_ignored(&[], "Chrome"));
    }

    #[test]
    fn reads_the_app_in_a_session_id() {
        assert_eq!(aumid_of("vlc.exe"), "vlc.exe");
        assert_eq!(aumid_of("vlc.exe#2"), "vlc.exe");
        assert_eq!(aumid_of("Some#App"), "Some#App");
    }

    #[test]
    fn filetime_epoch() {
        assert_eq!(filetime_to_unix_ms(FILETIME_UNIX_EPOCH_TICKS), 0.0);
        assert_eq!(filetime_to_unix_ms(FILETIME_UNIX_EPOCH_TICKS + SEC), 1000.0);
    }

    #[test]
    fn timeline_paused_uses_raw_position() {
        let now = 1_000_000.0;
        let t = compute_timeline(0, 200 * SEC, 30 * SEC, 1, PlaybackStatus::Paused, 1.0, now).unwrap();
        assert_eq!(t.position_ms, 30_000.0);
        assert_eq!(t.duration_ms, 200_000.0);
        assert_eq!(t.captured_at_ms, now);
    }

    #[test]
    fn timeline_playing_extrapolates_from_last_update() {
        let now = 2_000_000.0;
        let updated = FILETIME_UNIX_EPOCH_TICKS + ((now as i64 - 4_000) * 10_000); // 4 s ago
        let t = compute_timeline(0, 200 * SEC, 30 * SEC, updated, PlaybackStatus::Playing, 1.0, now).unwrap();
        assert_eq!(t.position_ms, 34_000.0);
    }

    #[test]
    fn timeline_clamps_and_rejects_empty() {
        assert!(compute_timeline(0, 0, 0, 0, PlaybackStatus::Playing, 1.0, 0.0).is_none());
        let t = compute_timeline(10 * SEC, 20 * SEC, 25 * SEC, 0, PlaybackStatus::Paused, 1.0, 0.0).unwrap();
        assert_eq!(t.position_ms, 10_000.0);
        assert_eq!(t.duration_ms, 10_000.0);
    }

    #[test]
    fn drift_detection() {
        let mut a = MediaState::empty(true, None);
        a.status = PlaybackStatus::Playing;
        a.timeline = Some(Timeline { position_ms: 10_000.0, duration_ms: 100_000.0, captured_at_ms: 0.0 });
        let mut b = a.clone();
        b.timeline = Some(Timeline { position_ms: 15_200.0, duration_ms: 100_000.0, captured_at_ms: 5_000.0 });
        assert!(!timeline_drifted(&a, &b), "on-schedule position should not re-emit");
        b.timeline = Some(Timeline { position_ms: 60_000.0, duration_ms: 100_000.0, captured_at_ms: 5_000.0 });
        assert!(timeline_drifted(&a, &b), "a seek should re-emit");
    }

    #[test]
    fn artwork_sniffs_mime_and_hashes() {
        let png = [0x89, b'P', b'N', b'G', 1, 2, 3];
        let a = artwork_from_bytes(&png, "").unwrap();
        assert!(a.data_url.starts_with("data:image/png;base64,"));
        let b = artwork_from_bytes(&png, "image/jpeg").unwrap();
        assert_eq!(a.id, b.id);
        assert!(artwork_from_bytes(&[], "").is_none());
        let unknown = artwork_from_bytes(&[1, 2, 3], "image/webp").unwrap();
        assert!(unknown.data_url.starts_with("data:image/webp;"));
    }
}
