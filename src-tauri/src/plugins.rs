//! Plugins made by other people: which are installed, what each may do, and
//! their settings.
//!
//! A plugin is two files, `plugin.json` (the manifest) and `main.js`, in a
//! folder or a zip, and a program of its own if it names one. Only those are ever
//! read, by name, and they are written under names checked here, so nothing in a
//! package can end up anywhere else.
//! Installed ones are copied to `plugins\<id>` in the app's local data folder;
//! a developer's own is read from where it is. `plugins.json` next to it keeps
//! what is switched on, the permissions the user gave, settings and saved data.
//!
//! Their code runs in the UI, in a sandbox that can only send messages (see
//! src/plugins/runner.ts). This side decides what they may do: it says which
//! permissions count, only hands out the code of a plugin that may run, and
//! checks again whatever acts on Windows (`plugin_media`). A plugin's own program
//! has no such limits, so it needs a permission itself (plugin_program.rs).
//!
//! The UI names plugins by id and never sends a path: files and folders are
//! chosen in a Windows dialog opened from here, and what was checked and shown
//! to the user is exactly what gets installed.

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::fs::File;
use std::io::{Read, Seek};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows::Win32::Foundation::{ERROR_CANCELLED, HWND};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
};
use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
use windows::Win32::UI::Shell::{
    FileOpenDialog, IFileOpenDialog, ShellExecuteW, FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
};
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use windows::core::{w, HRESULT, HSTRING};

use crate::media;
use crate::plugin_program::{Event, Program};

pub const WINDOW: &str = "plugins";
/// The list changed: plugins may have to start or stop.
const CHANGED_EVENT: &str = "plugins://changed";
/// Only what the Customise window shows changed: running or not, and the logs.
const STATUS_EVENT: &str = "plugins://status";
/// For the notch: a plugin's own program said something, or ended.
const PROGRAM_EVENT: &str = "plugins://program";

/// What `topNotch` offers plugins. Goes up only when that breaks existing ones.
const API_VERSION: u64 = 1;
const MANIFEST: &str = "plugin.json";
const CODE: &str = "main.js";
const MAX_MANIFEST: u64 = 64 * 1024;
const MAX_CODE: u64 = 1024 * 1024;
const MAX_PROGRAM: u64 = 16 * 1024 * 1024;
const MAX_PACKAGE: u64 = 20 * 1024 * 1024;
/// A plugin's settings, and what it saves, as JSON.
const MAX_DATA: usize = 64 * 1024;
const MAX_LOG: usize = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Permission {
    /// Run its own program. Asked for by naming one.
    #[serde(rename = "program")]
    Program,
    #[serde(rename = "media.read")]
    MediaRead,
    #[serde(rename = "media.control")]
    MediaControl,
    #[serde(rename = "battery.read")]
    BatteryRead,
    #[serde(rename = "popup")]
    Popup,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum Place {
    Icon,
    Button,
    Widget,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Choice {
    value: String,
    label: String,
}

fn one() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Kind {
    Switch { default: bool },
    Number { default: f64, min: f64, max: f64, #[serde(default = "one")] step: f64 },
    Text { default: String },
    Choice { default: String, options: Vec<Choice> },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Setting {
    key: String,
    label: String,
    #[serde(default)]
    hint: Option<String>,
    #[serde(flatten)]
    kind: Kind,
}

/// `plugin.json`. A field it doesn't know is an error, so that a typo is noticed.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Manifest {
    id: String,
    name: String,
    version: String,
    description: String,
    author: String,
    api_version: u64,
    #[serde(default)]
    min_app_version: Option<String>,
    #[serde(default)]
    permissions: Vec<Permission>,
    #[serde(default)]
    places: Vec<Place>,
    #[serde(default)]
    icon: Option<String>,
    #[serde(default)]
    settings: Vec<Setting>,
    /// The file name of its own program.
    #[serde(default)]
    program: Option<String>,
}

/// Lower-case words, joined by any of `joints`, that Windows takes as the name of a file.
fn safe_name(name: &str, joints: &[char]) -> bool {
    let word = |w: &str| !w.is_empty() && w.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit());
    let first = name.split('.').next().unwrap_or("");
    // Windows keeps these names for devices, whatever follows the dot.
    let device = matches!(first, "con" | "prn" | "aux" | "nul")
        || (first.len() == 4 && (first.starts_with("com") || first.starts_with("lpt")) && first.ends_with(|c: char| c.is_ascii_digit()));
    name.len() <= 64 && name.split(joints).all(word) && !device
}

/// Lower-case words joined by dots or dashes ("com.example.my-plugin"). It becomes a folder's name.
fn valid_id(id: &str) -> bool {
    id.contains('.') && safe_name(id, &['.', '-'])
}

/// "my-program.exe": a name only, for a file next to `main.js`.
fn valid_program(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    name.ends_with(".exe") && safe_name(&name, &['.', '-', '_'])
}

/// "1.4.0" as numbers, or None if it isn't a plain version.
fn version(v: &str) -> Option<[u32; 3]> {
    let parts: Vec<u32> = v
        .split('.')
        .map(|p| (p.len() <= 5 && p.bytes().all(|b| b.is_ascii_digit())).then(|| p.parse().ok()).flatten())
        .collect::<Option<_>>()?;
    parts.try_into().ok()
}

/// Shown to the user, so without characters that hide or reorder text.
fn check_text(what: &str, text: &str, min: usize, max: usize) -> Result<(), String> {
    let hidden = |c: char| {
        c.is_control() || matches!(c, '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}')
    };
    let n = text.trim().chars().count();
    if n < min {
        Err(format!("\"{what}\" is empty"))
    } else if text.chars().count() > max {
        Err(format!("\"{what}\" is longer than {max} characters"))
    } else if text.contains(hidden) {
        Err(format!("\"{what}\" has characters that can't be shown"))
    } else {
        Ok(())
    }
}

fn check_setting(s: &Setting) -> Result<(), String> {
    let key = &s.key;
    if key.len() > 40 || !key.starts_with(|c: char| c.is_ascii_alphabetic()) || !key.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err(format!("setting \"{key}\": a key is letters and digits, starting with a letter"));
    }
    check_text(&format!("label of {key}"), &s.label, 1, 60)?;
    check_text(&format!("hint of {key}"), s.hint.as_deref().unwrap_or(""), 0, 120)?;
    let ok = match &s.kind {
        Kind::Switch { .. } => true,
        Kind::Number { default, min, max, step } => min < max && (*min..=*max).contains(default) && *step > 0.0,
        Kind::Text { default } => default.chars().count() <= 200,
        Kind::Choice { default, options } => {
            for o in options {
                check_text(&format!("option of {key}"), &o.label, 1, 40)?;
            }
            (2..=8).contains(&options.len()) && options.iter().any(|o| o.value == *default)
        }
    };
    if ok { Ok(()) } else { Err(format!("setting \"{key}\": the default or the limits don't fit")) }
}

/// Reads and checks a manifest for this version of the app. Errors are for the user (and the plugin's author).
fn parse_manifest(bytes: &[u8], app_version: &str) -> Result<Manifest, String> {
    let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes);
    let json: Value = serde_json::from_slice(bytes).map_err(|e| format!("{MANIFEST} isn't valid JSON: {e}"))?;
    // First: a newer API may well have fields this version doesn't know.
    match json.get("apiVersion").and_then(Value::as_u64) {
        Some(API_VERSION) => {}
        Some(v) if v > API_VERSION => return Err("It was made for a newer version of Top Notch".into()),
        _ => return Err(format!("{MANIFEST}: \"apiVersion\" must be {API_VERSION}")),
    }
    // So may one for a newer Top Notch: its user has to read that, and not the name of a field.
    if let Some(min) = json.get("minAppVersion").and_then(Value::as_str) {
        let min_parts = version(min).ok_or_else(|| format!("{MANIFEST}: \"minAppVersion\" must look like 1.0.0"))?;
        if version(app_version).is_some_and(|app| app < min_parts) {
            return Err(format!("It needs Top Notch {min} or newer (this is {app_version})"));
        }
    }
    let mut m: Manifest = serde_json::from_value(json).map_err(|e| format!("{MANIFEST}: {e}"))?;
    if !valid_id(&m.id) {
        return Err(format!("{MANIFEST}: \"id\" must look like com.example.my-plugin, in lower case"));
    }
    version(&m.version).ok_or_else(|| format!("{MANIFEST}: \"version\" must look like 1.0.0"))?;
    check_text("name", &m.name, 1, 40)?;
    check_text("description", &m.description, 1, 200)?;
    check_text("author", &m.author, 1, 60)?;
    if let Some(icon) = &m.icon {
        let path = icon.len() <= 4000
            && icon.starts_with(['M', 'm'])
            && icon.bytes().all(|b| b"MmLlHhVvCcSsQqTtAaZze0123456789 ,.-+".contains(&b));
        if !path {
            return Err(format!("{MANIFEST}: \"icon\" must be an SVG path (what goes in d=\"…\"), in a 24 × 24 box"));
        }
    }
    if m.settings.len() > 20 {
        return Err(format!("{MANIFEST}: more than 20 settings"));
    }
    for (i, s) in m.settings.iter().enumerate() {
        check_setting(s).map_err(|e| format!("{MANIFEST}: {e}"))?;
        if m.settings[..i].iter().any(|other| other.key == s.key) {
            return Err(format!("{MANIFEST}: two settings are called \"{}\"", s.key));
        }
    }
    match &m.program {
        Some(name) if !valid_program(name) => {
            return Err(format!("{MANIFEST}: \"program\" must be the name of an .exe file next to {CODE}"));
        }
        // The user is asked about this first.
        Some(_) => m.permissions.insert(0, Permission::Program),
        None if m.permissions.contains(&Permission::Program) => {
            return Err(format!("{MANIFEST}: to run a program, name it: \"program\": \"my-program.exe\""));
        }
        None => {}
    }
    let mut seen = Vec::new();
    m.permissions.retain(|p| !seen.contains(p) && { seen.push(*p); true });
    Ok(m)
}

fn read_limited(name: &str, from: impl Read, max: u64) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    from.take(max + 1).read_to_end(&mut bytes).map_err(|e| format!("{name} can't be read: {e}"))?;
    if bytes.len() as u64 > max {
        return Err(format!("{name} is larger than {} KB", max / 1024));
    }
    Ok(bytes)
}

fn read_file(folder: &Path, name: &str, max: u64) -> Result<Vec<u8>, String> {
    let file = File::open(folder.join(name)).map_err(|_| format!("There's no {name} in the folder"))?;
    read_limited(name, file, max)
}

fn read_code(folder: &Path) -> Result<String, String> {
    code_text(read_file(folder, CODE, MAX_CODE)?)
}

fn code_text(bytes: Vec<u8>) -> Result<String, String> {
    String::from_utf8(bytes).map_err(|_| format!("{CODE} isn't UTF-8 text"))
}

/// Reads files of a zip that are at the top, or in the one folder that Explorer puts there.
fn open_zip(from: impl Read + Seek) -> Result<impl FnMut(&str, u64) -> Result<Vec<u8>, String>, String> {
    let mut zip = zip::ZipArchive::new(from).map_err(|_| "It isn't a zip file, or it's damaged".to_string())?;
    let is_manifest = |n: &str| n == MANIFEST || n.strip_suffix(MANIFEST).is_some_and(|f| f.ends_with('/') && f.matches('/').count() == 1);
    let manifest: String = zip
        .file_names()
        .filter_map(|n| n.ok().map(|n| n.into_owned()))
        .filter(|n| is_manifest(n))
        .min_by_key(String::len)
        .ok_or_else(|| format!("There's no {MANIFEST} in it"))?;
    let folder = manifest.strip_suffix(MANIFEST).unwrap_or("").to_string();
    Ok(move |name: &str, max: u64| {
        let file = zip.by_name(&format!("{folder}{name}")).map_err(|_| format!("There's no {name} next to {MANIFEST}"))?;
        read_limited(name, file, max)
    })
}

/// A plugin that was read and checked, and waits for the user's yes.
struct Package {
    manifest: Manifest,
    manifest_bytes: Vec<u8>,
    code: String,
    program: Option<Vec<u8>>,
    /// Windows' note on a file from the internet. The program keeps it, so that Windows and virus scanners still know.
    origin: Option<Vec<u8>>,
    /// Load it from this folder instead of installing it.
    dev: Option<PathBuf>,
}

/// Where Windows keeps that note.
fn origin_of(file: &Path) -> PathBuf {
    let mut name = file.as_os_str().to_owned();
    name.push(":Zone.Identifier");
    name.into()
}

/// `read` gets a file of the package, by name.
fn check_package(mut read: impl FnMut(&str, u64) -> Result<Vec<u8>, String>, app_version: &str) -> Result<Package, String> {
    let manifest_bytes = read(MANIFEST, MAX_MANIFEST)?;
    let code = code_text(read(CODE, MAX_CODE)?)?;
    let manifest = parse_manifest(&manifest_bytes, app_version)?;
    let program = manifest.program.as_ref().map(|name| read(name, MAX_PROGRAM)).transpose()?;
    // How every Windows program starts.
    if program.as_ref().is_some_and(|p| !p.starts_with(b"MZ")) {
        return Err(format!("{} isn't a Windows program", manifest.program.unwrap_or_default()));
    }
    Ok(Package { manifest, manifest_bytes, code, program, origin: None, dev: None })
}

fn read_package(path: &Path, dev: bool, app_version: &str) -> Result<Package, String> {
    if path.is_dir() {
        let package = check_package(|name, max| read_file(path, name, max), app_version)?;
        let origin = package.manifest.program.as_ref().and_then(|p| std::fs::read(origin_of(&path.join(p))).ok());
        return Ok(Package { origin, dev: dev.then(|| path.to_path_buf()), ..package });
    }
    let file = File::open(path).map_err(|e| format!("It can't be opened: {e}"))?;
    if file.metadata().is_ok_and(|m| m.len() > MAX_PACKAGE) {
        return Err(format!("It's larger than {} MB", MAX_PACKAGE / 1024 / 1024));
    }
    Ok(Package { origin: std::fs::read(origin_of(path)).ok(), ..check_package(open_zip(file)?, app_version)? })
}

/// What is kept about a plugin.
#[derive(Default, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Record {
    /// False: uninstalled, but the user kept its settings and data.
    installed: bool,
    enabled: bool,
    /// The developer's folder it is loaded from.
    dev: Option<PathBuf>,
    /// Who made it, as its manifest says.
    author: String,
    /// The permissions the user was asked about, and the ones they gave.
    #[serde(deserialize_with = "known")]
    asked: Vec<Permission>,
    #[serde(deserialize_with = "known")]
    granted: Vec<Permission>,
    settings: Map<String, Value>,
    data: Value,
}

/// Without the permissions that only a newer Top Notch has, which may have been here before this one.
fn known<'de, D: Deserializer<'de>>(from: D) -> Result<Vec<Permission>, D::Error> {
    let all = Vec::<Value>::deserialize(from)?;
    Ok(all.into_iter().filter_map(|p| serde_json::from_value(p).ok()).collect())
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    developer: bool,
    plugins: BTreeMap<String, Record>,
}

/// What `plugins.json` says, and whether all of it could be read. A plugin whose
/// entry can't be is left out, so that it doesn't take the others along.
fn read_saved(bytes: &[u8]) -> serde_json::Result<(Saved, bool)> {
    let mut json: Value = serde_json::from_slice(bytes)?;
    let mut all = true;
    if let Some(plugins) = json.get_mut("plugins").and_then(Value::as_object_mut) {
        plugins.retain(|id, record| {
            let error = Record::deserialize(&*record).err();
            if let Some(e) = &error {
                log::warn!("plugins.json: {id} left out, as it isn't readable: {e}");
                all = false;
            }
            error.is_none()
        });
    }
    Ok((serde_json::from_value(json)?, all))
}

/// What is only known while the app runs.
#[derive(Default)]
struct Live {
    revision: u64,
    running: bool,
    failure: Option<String>,
    log: VecDeque<String>,
    program: Option<Program>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    id: String,
    dev: bool,
    enabled: bool,
    manifest: Option<Manifest>,
    problem: Option<String>,
    granted: Vec<Permission>,
    settings: Map<String, Value>,
    saved: Value,
    revision: u64,
    running: bool,
    failure: Option<String>,
    log: Vec<String>,
}

#[derive(Serialize)]
pub struct List {
    developer: bool,
    plugins: Vec<Info>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    manifest: Manifest,
    dev: bool,
    replaces: Option<String>,
    /// Who made the one whose settings and data it would get, if that was someone else.
    author_before: Option<String>,
    added: Vec<Permission>,
}

struct Store {
    /// The app's local data folder.
    base: PathBuf,
    app_version: String,
    saved: Saved,
    live: HashMap<String, Live>,
    pending: Option<Package>,
}

type Done = Result<(), String>;

/// Tries a few times: just after a program has ended, Windows or a virus scanner may still hold its file.
fn patiently(f: impl Fn() -> std::io::Result<()>) -> std::io::Result<()> {
    for _ in 0..20 {
        if f().is_ok() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    f()
}

impl Store {
    fn open(base: PathBuf, app_version: &str) -> Self {
        let file = base.join("plugins.json");
        // Kept, as the next change writes a new one.
        let keep = || std::fs::copy(&file, base.join("plugins.json.bad"));
        let saved = match std::fs::read(&file).map(|bytes| read_saved(&bytes)) {
            Ok(Ok((saved, all))) => {
                if !all {
                    let _ = keep();
                }
                saved
            }
            Ok(Err(e)) => {
                log::warn!("plugins.json not readable, starting without plugins: {e}");
                let _ = keep();
                Saved::default()
            }
            Err(_) => Saved::default(),
        };
        Self { base, app_version: app_version.into(), saved, live: HashMap::new(), pending: None }
    }

    fn save(&self) -> Done {
        let file = self.base.join("plugins.json");
        // Written whole, then put in place of the old file: quitting mid-write can't leave half a list.
        let temp = file.with_extension("json.tmp");
        std::fs::create_dir_all(&self.base)
            .and_then(|_| std::fs::write(&temp, serde_json::to_vec_pretty(&self.saved).unwrap_or_default()))
            .and_then(|_| std::fs::rename(&temp, &file))
            .map_err(|e| format!("Couldn't save that: {e}"))
    }

    /// Where installed plugins are.
    fn root(&self) -> PathBuf {
        self.base.join("plugins")
    }

    /// The folder of an installed or loaded plugin.
    fn folder(&self, id: &str) -> Result<PathBuf, String> {
        let record = self.record(id)?;
        Ok(record.dev.clone().unwrap_or_else(|| self.root().join(id)))
    }

    /// Only for ids in the list, and those are valid: an id is part of a path.
    fn record(&self, id: &str) -> Result<&Record, String> {
        self.saved.plugins.get(id).filter(|r| r.installed && valid_id(id)).ok_or_else(|| "There's no such plugin".into())
    }

    fn record_mut(&mut self, id: &str) -> Result<&mut Record, String> {
        self.record(id)?;
        self.saved.plugins.get_mut(id).ok_or_else(|| "There's no such plugin".into())
    }

    fn manifest(&self, id: &str) -> Result<Manifest, String> {
        let folder = self.folder(id)?;
        let manifest = parse_manifest(&read_file(&folder, MANIFEST, MAX_MANIFEST)?, &self.app_version)?;
        if manifest.id != id {
            return Err(format!("{MANIFEST} now has another id: load the folder again"));
        }
        Ok(manifest)
    }

    /// Its manifest, if it may run now; else why not.
    fn runnable(&self, id: &str) -> Result<Manifest, String> {
        let record = self.record(id)?;
        if record.dev.is_some() && !self.saved.developer {
            return Err("Developer mode is off".into());
        }
        self.manifest(id)
    }

    /// Whether it may do that now. Asked for everything a plugin does to Windows.
    fn check(&self, id: &str, permission: Permission) -> Done {
        let manifest = self.runnable(id)?;
        let record = self.record(id)?;
        let given = record.enabled && record.granted.contains(&permission) && manifest.permissions.contains(&permission);
        if given { Ok(()) } else { Err("Not allowed".into()) }
    }

    fn code(&self, id: &str) -> Result<String, String> {
        self.runnable(id)?;
        if !self.record(id)?.enabled {
            return Err("It's switched off".into());
        }
        read_code(&self.folder(id)?)
    }

    fn list(&self) -> List {
        let info = |(id, r): (&String, &Record)| {
            let manifest = self.manifest(id);
            let live = self.live.get(id);
            Info {
                id: id.clone(),
                dev: r.dev.is_some(),
                enabled: r.enabled,
                problem: self.runnable(id).err(),
                // What it no longer asks for doesn't count.
                granted: r.granted.iter().copied().filter(|p| manifest.as_ref().is_ok_and(|m| m.permissions.contains(p))).collect(),
                manifest: manifest.ok(),
                settings: r.settings.clone(),
                saved: r.data.clone(),
                revision: live.map_or(0, |l| l.revision),
                running: live.is_some_and(|l| l.running),
                failure: live.and_then(|l| l.failure.clone()),
                log: live.map_or_else(Vec::new, |l| l.log.iter().cloned().collect()),
            }
        };
        let shown = self.saved.plugins.iter().filter(|(id, r)| r.installed && valid_id(id));
        List { developer: self.saved.developer, plugins: shown.map(info).collect() }
    }

    /// Reads and checks a package, and keeps it for `install`.
    fn preview(&mut self, path: &Path, dev: bool) -> Result<Preview, String> {
        self.pending = None;
        let package = read_package(path, dev, &self.app_version)?;
        let id = &package.manifest.id;
        let old = self.record(id).ok();
        match old {
            Some(r) if r.dev.is_none() && dev => return Err("It's installed already. Uninstall it before loading your own copy".into()),
            Some(r) if r.dev.is_some() && !dev => return Err("It's loaded from a development folder. Remove it there first".into()),
            _ => {}
        }
        let replaces = old.map(|_| self.manifest(id).map_or_else(|_| "?".into(), |m| m.version));
        let added = old.map_or_else(Vec::new, |r| {
            package.manifest.permissions.iter().copied().filter(|p| !r.asked.contains(p)).collect()
        });
        // Also of one that was uninstalled, if its settings and data were kept.
        let author = self.saved.plugins.get(id).map(|r| r.author.clone());
        let author_before = author.filter(|a| !dev && !a.is_empty() && *a != package.manifest.author);
        let preview = Preview { manifest: package.manifest.clone(), dev, replaces, author_before, added };
        self.pending = Some(package);
        Ok(preview)
    }

    /// Installs what `preview` showed; its id.
    fn install(&mut self) -> Result<String, String> {
        let p = self.pending.take().ok_or("Choose a plugin first")?;
        let id = p.manifest.id.clone();
        // Ends the old one's program, whose file is in use until then.
        self.restart(&id);
        if p.dev.is_none() {
            self.put_files(&id, &p)?;
        }
        let old = self.saved.plugins.remove(&id).unwrap_or_default();
        // A permission the user took back stays that way in an update.
        let refused = |x: &Permission| old.installed && old.asked.contains(x) && !old.granted.contains(x);
        let granted = p.manifest.permissions.iter().copied().filter(|x| !refused(x)).collect();
        self.saved.plugins.insert(id.clone(), Record {
            installed: true,
            enabled: true,
            dev: p.dev,
            author: p.manifest.author.clone(),
            asked: p.manifest.permissions.clone(),
            granted,
            settings: old.settings,
            data: old.data,
        });
        self.save()?;
        self.restart(&id);
        log::info!("plugin {id} {}: installed", p.manifest.version);
        Ok(id)
    }

    /// Writes the files next to the old version, then swaps them, so that a failure leaves the old one working.
    fn put_files(&self, id: &str, p: &Package) -> Done {
        // (No plugin can have these names: an id starts with a letter or digit.)
        let (root, new, old) = (self.root(), self.root().join(".new"), self.root().join(".old"));
        let target = root.join(id);
        let write = || -> std::io::Result<()> {
            for left in [&new, &old] {
                if left.exists() {
                    std::fs::remove_dir_all(left)?;
                }
            }
            std::fs::create_dir_all(&new)?;
            std::fs::write(new.join(MANIFEST), &p.manifest_bytes)?;
            std::fs::write(new.join(CODE), &p.code)?;
            if let (Some(name), Some(program)) = (&p.manifest.program, &p.program) {
                std::fs::write(new.join(name), program)?;
                if let Some(origin) = &p.origin {
                    let _ = std::fs::write(origin_of(&new.join(name)), origin);
                }
            }
            if target.exists() {
                patiently(|| std::fs::rename(&target, &old))?;
            }
            std::fs::rename(&new, &target).inspect_err(|_| {
                let _ = std::fs::rename(&old, &target);
            })?;
            let _ = std::fs::remove_dir_all(&old);
            Ok(())
        };
        write().map_err(|e| format!("It couldn't be installed: {e}"))
    }

    fn uninstall(&mut self, id: &str, keep_data: bool) -> Done {
        let record = self.record(id)?.clone();
        self.restart(id); // ends its program
        // A developer's folder is theirs: it is only forgotten.
        if record.dev.is_none() {
            let folder = self.root().join(id);
            if folder.exists() {
                patiently(|| std::fs::remove_dir_all(&folder)).map_err(|e| format!("Its files couldn't be removed: {e}"))?;
            }
        }
        if keep_data {
            let kept = Record { author: record.author, settings: record.settings, data: record.data, ..Record::default() };
            self.saved.plugins.insert(id.into(), kept);
        } else {
            self.saved.plugins.remove(id);
        }
        self.live.remove(id);
        log::info!("plugin {id}: removed");
        self.save()
    }

    fn set_enabled(&mut self, id: &str, on: bool) -> Done {
        self.record_mut(id)?.enabled = on;
        self.restart(id);
        log::info!("plugin {id}: {}", if on { "on" } else { "off" });
        self.save()
    }

    fn set_permission(&mut self, id: &str, permission: Permission, on: bool) -> Done {
        if on && !self.manifest(id)?.permissions.contains(&permission) {
            return Err("It doesn't ask for that".into());
        }
        let record = self.record_mut(id)?;
        record.granted.retain(|p| *p != permission);
        if on {
            record.granted.push(permission);
        }
        if !record.asked.contains(&permission) {
            record.asked.push(permission);
        }
        self.restart(id);
        self.save()
    }

    fn set_settings(&mut self, id: &str, settings: Map<String, Value>) -> Done {
        fits(&settings)?;
        self.record_mut(id)?.settings = settings;
        self.save()
    }

    fn set_data(&mut self, id: &str, data: Value) -> Done {
        fits(&data)?;
        self.record_mut(id)?.data = data;
        self.save()
    }

    fn set_developer(&mut self, on: bool) -> Done {
        self.saved.developer = on;
        for (id, live) in &mut self.live {
            if !on && self.saved.plugins.get(id).is_some_and(|r| r.dev.is_some()) {
                live.program = None;
            }
        }
        self.save()
    }

    /// Ends its program and has the UI start it afresh, with the files as they are now.
    fn restart(&mut self, id: &str) {
        let live = self.live.entry(id.into()).or_default();
        *live = Live { revision: live.revision + 1, ..Live::default() };
    }

    fn report(&mut self, id: &str, revision: u64, running: bool, failure: Option<String>) -> Done {
        let version = self.manifest(id).map_or_else(|_| "?".into(), |m| m.version);
        let live = self.live.entry(id.into()).or_default();
        // About a run that has been replaced meanwhile.
        if live.revision != revision {
            return Ok(());
        }
        // (The reason can quote the plugin, and so a song: it stays out of the log file.)
        if failure.is_some() {
            live.program = None;
            log::warn!("plugin {id} {version}: stopped by an error");
        } else if running {
            log::info!("plugin {id} {version}: running");
        }
        live.running = running;
        live.failure = failure;
        Ok(())
    }

    /// Starts the plugin's own program, in place of one still running (after the UI was reloaded).
    fn start_program(&mut self, id: &str, revision: u64, on: impl Fn(Event) + Clone + Send + 'static) -> Done {
        self.check(id, Permission::Program)?;
        let folder = self.folder(id)?;
        let file = folder.join(self.manifest(id)?.program.unwrap_or_default());
        let live = self.live.entry(id.into()).or_default();
        if live.revision != revision {
            return Err("It has been restarted meanwhile".into());
        }
        live.program = None;
        live.program = Some(Program::start(Command::new(file).current_dir(folder), on)?);
        log::info!("plugin {id}: its program started");
        Ok(())
    }

    fn send_to_program(&self, id: &str, message: &Value) -> Done {
        self.live.get(id).and_then(|l| l.program.as_ref()).ok_or("Its program isn't running")?.send(message)
    }

    /// In memory only: a plugin that sees the music may well write down songs.
    fn log(&mut self, id: &str, lines: Vec<String>) -> Done {
        self.record(id)?;
        let log = &mut self.live.entry(id.into()).or_default().log;
        log.extend(lines.into_iter().map(|l| l.chars().take(400).collect()));
        log.drain(..log.len().saturating_sub(MAX_LOG));
        Ok(())
    }
}

fn fits(json: &impl Serialize) -> Done {
    let size = serde_json::to_vec(json).map_or(usize::MAX, |v| v.len());
    if size > MAX_DATA { Err(format!("That's more than {} KB", MAX_DATA / 1024)) } else { Ok(()) }
}

#[derive(Default)]
pub struct Plugins(Mutex<Option<Store>>);

/// Runs `f` on the list, which is read from disk the first time.
fn with<T>(app: &AppHandle, f: impl FnOnce(&mut Store) -> Result<T, String>) -> Result<T, String> {
    let plugins: State<'_, Plugins> = app.state();
    let mut store = plugins.0.lock().unwrap_or_else(|e| e.into_inner());
    if store.is_none() {
        let base = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
        *store = Some(Store::open(base, &app.package_info().version.to_string()));
    }
    match store.as_mut() {
        Some(store) => f(store),
        None => Err("The plugins can't be read".into()),
    }
}

/// The same, and tells both windows.
fn change<T>(app: &AppHandle, event: &str, f: impl FnOnce(&mut Store) -> Result<T, String>) -> Result<T, String> {
    let result = with(app, f);
    let _ = app.emit(event, ());
    result
}

// The commands work with files, so none runs on the main thread: `(async)`.

#[tauri::command(async)]
pub fn plugins_list(app: AppHandle) -> Result<List, String> {
    with(&app, |s| Ok(s.list()))
}

/// Lets the user choose a plugin: a zip ("file"), a folder, or a folder to load it from ("dev").
/// None when they cancel.
#[tauri::command]
pub async fn plugin_pick(app: AppHandle, window: WebviewWindow, kind: String) -> Result<Option<Preview>, String> {
    let owner = window.hwnd().map(|h| h.0 as isize).unwrap_or_default();
    let folder = kind != "file";
    let (tx, rx) = std::sync::mpsc::channel();
    crate::start_thread("plugin-pick", move || {
        let com = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok();
        let _ = tx.send(pick(owner, folder).map_err(|e| e.message()));
        if com {
            unsafe { CoUninitialize() };
        }
    });
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv()).await.map_err(|e| e.to_string())?;
    match picked.map_err(|e| e.to_string())?? {
        Some(path) => with(&app, |s| s.preview(&path, kind == "dev")).map(Some),
        None => Ok(None),
    }
}

/// Windows' own dialog for a zip or a folder. None when cancelled.
fn pick(owner: isize, folder: bool) -> windows::core::Result<Option<PathBuf>> {
    unsafe {
        let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
        let kind = if folder { FOS_PICKFOLDERS } else { FOS_FILEMUSTEXIST };
        dialog.SetOptions(dialog.GetOptions()? | FOS_FORCEFILESYSTEM | kind)?;
        if !folder {
            dialog.SetFileTypes(&[COMDLG_FILTERSPEC { pszName: w!("Plugin (zip)"), pszSpec: w!("*.zip") }])?;
        }
        match dialog.Show(Some(HWND(owner as _))) {
            Err(e) if e.code() == HRESULT::from_win32(ERROR_CANCELLED.0) => return Ok(None),
            shown => shown?,
        }
        let name = dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
        let path = HSTRING::from_wide(name.as_wide());
        CoTaskMemFree(Some(name.0 as _));
        Ok(Some(PathBuf::from(path.to_os_string())))
    }
}

/// Installs (or loads) the plugin that was picked, after the user has seen what it may do.
#[tauri::command(async)]
pub fn plugin_install(app: AppHandle) -> Result<String, String> {
    change(&app, CHANGED_EVENT, Store::install)
}

#[tauri::command(async)]
pub fn plugin_uninstall(app: AppHandle, id: String, keep_data: bool) -> Result<(), String> {
    change(&app, CHANGED_EVENT, |s| s.uninstall(&id, keep_data))
}

#[tauri::command(async)]
pub fn plugin_set_enabled(app: AppHandle, id: String, on: bool) -> Result<(), String> {
    change(&app, CHANGED_EVENT, |s| s.set_enabled(&id, on))
}

#[tauri::command(async)]
pub fn plugin_set_permission(app: AppHandle, id: String, permission: Permission, on: bool) -> Result<(), String> {
    change(&app, CHANGED_EVENT, |s| s.set_permission(&id, permission, on))
}

#[tauri::command(async)]
pub fn plugin_set_settings(app: AppHandle, id: String, settings: Map<String, Value>) -> Result<(), String> {
    change(&app, CHANGED_EVENT, |s| s.set_settings(&id, settings))
}

/// Starts it again: after an error, or with a developer's changes.
#[tauri::command(async)]
pub fn plugin_restart(app: AppHandle, id: String) -> Result<(), String> {
    change(&app, CHANGED_EVENT, |s| {
        s.record(&id)?;
        s.restart(&id);
        Ok(())
    })
}

#[tauri::command(async)]
pub fn plugins_set_developer(app: AppHandle, on: bool) -> Result<(), String> {
    change(&app, CHANGED_EVENT, |s| s.set_developer(on))
}

#[tauri::command(async)]
pub fn plugin_open_folder(app: AppHandle, id: String) -> Result<(), String> {
    let folder = with(&app, |s| s.folder(&id))?;
    let r = unsafe { ShellExecuteW(None, w!("explore"), &HSTRING::from(folder.as_path()), None, None, SW_SHOWNORMAL) };
    // ShellExecute reports success as a value above 32.
    if r.0 as usize > 32 { Ok(()) } else { Err("The folder couldn't be opened".into()) }
}

/// The code of a plugin that may run now.
#[tauri::command(async)]
pub fn plugin_code(app: AppHandle, id: String) -> Result<String, String> {
    with(&app, |s| s.code(&id))
}

/// The UI's word on a plugin it started: running, or stopped by an error.
#[tauri::command(async)]
pub fn plugin_report(app: AppHandle, id: String, revision: u64, running: bool, failure: Option<String>) -> Result<(), String> {
    change(&app, STATUS_EVENT, |s| s.report(&id, revision, running, failure))
}

#[tauri::command(async)]
pub fn plugin_log(app: AppHandle, id: String, lines: Vec<String>) -> Result<(), String> {
    change(&app, STATUS_EVENT, |s| s.log(&id, lines))
}

/// What the plugin itself wants to keep.
#[tauri::command(async)]
pub fn plugin_save(app: AppHandle, id: String, value: Value) -> Result<(), String> {
    with(&app, |s| s.set_data(&id, value))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PlayerCommand {
    Toggle,
    Next,
    Previous,
}

/// A plugin plays, pauses or skips.
#[tauri::command]
pub async fn plugin_media(app: AppHandle, id: String, command: PlayerCommand) -> Result<bool, String> {
    with(&app, |s| s.check(&id, Permission::MediaControl))?;
    let command = match command {
        PlayerCommand::Toggle => media::Command::Toggle,
        PlayerCommand::Next => media::Command::Next,
        PlayerCommand::Previous => media::Command::Previous,
    };
    media::media_command(app, command).await
}

/// Starts a plugin's own program, just before the plugin itself.
#[tauri::command(async)]
pub fn plugin_program_start(app: AppHandle, id: String, revision: u64) -> Result<(), String> {
    let on = {
        let (app, id) = (app.clone(), id.clone());
        move |event| match event {
            Event::Message(message) => {
                let _ = app.emit(PROGRAM_EVENT, json!({ "id": id, "revision": revision, "message": message }));
            }
            Event::Log(line) => {
                let _ = change(&app, STATUS_EVENT, |s| s.log(&id, vec![line]));
            }
            Event::Ended(reason) => {
                log::info!("plugin {id}: its program ended{}", if reason.is_some() { " with an error" } else { "" });
                let _ = app.emit(PROGRAM_EVENT, json!({ "id": id, "revision": revision, "ended": reason }));
            }
        }
    };
    with(&app, |s| s.start_program(&id, revision, on))
}

#[tauri::command(async)]
pub fn plugin_program_send(app: AppHandle, id: String, message: Value) -> Result<(), String> {
    with(&app, |s| s.send_to_program(&id, &message))
}

#[tauri::command]
pub async fn open_plugins(app: AppHandle) {
    open_window(&app);
}

/// Shows the Customise window (plugins, and arranging the notch). Not from the main thread's own events (the tray menu):
/// making a window there hangs on Windows, so those go through `async_runtime::spawn`.
pub fn open_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.unminimize();
        let _ = window.set_focus();
        return;
    }
    // The notch's own (tauri.conf.json): windows that share their data can't have different ones.
    let args = app.config().app.windows.first().and_then(|w| w.additional_browser_args.clone()).unwrap_or_default();
    let built = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("index.html#plugins".into()))
        .additional_browser_args(&args)
        .title("Customise Top Notch")
        .inner_size(560.0, 640.0)
        .min_inner_size(460.0, 400.0)
        .background_color(tauri::window::Color(20, 20, 22, 255))
        .disable_drag_drop_handler()
        .center()
        .build();
    if let Err(e) = built {
        log::error!("customise window not opened: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Cursor, Write};

    const APP: &str = "1.13.0";

    fn manifest() -> Value {
        json!({ "id": "com.example.test", "name": "Test", "version": "1.0.0", "description": "A test", "author": "Me", "apiVersion": 1 })
    }

    fn with_fields(fields: Value) -> Vec<u8> {
        let mut m = manifest();
        m.as_object_mut().unwrap().extend(fields.as_object().unwrap().clone());
        m.to_string().into_bytes()
    }

    fn error(fields: Value) -> String {
        parse_manifest(&with_fields(fields), APP).map(|_| ()).unwrap_err()
    }

    /// An empty folder for one test, removed at the end.
    struct Temp(PathBuf);
    impl Temp {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("top-notch-plugins-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
        /// A plugin's folder with these fields in its manifest.
        fn plugin(&self, folder: &str, fields: Value) -> PathBuf {
            let dir = self.0.join(folder);
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join(MANIFEST), with_fields(fields)).unwrap();
            std::fs::write(dir.join(CODE), "topNotch.log('hi')").unwrap();
            dir
        }
        fn store(&self) -> Store {
            Store::open(self.0.join("app"), APP)
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn zip_of(files: &[(&str, &[u8])]) -> Cursor<Vec<u8>> {
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, bytes) in files {
            zip.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap()
    }

    #[test]
    fn ids_are_safe_folder_names() {
        for ok in ["com.example.my-plugin", "me.x1", "a.b"] {
            assert!(valid_id(ok), "{ok}");
        }
        for bad in ["", "plugin", "..", "../x.y", "a..b", ".a.b", "a.b.", "A.b", "a/b.c", "a\\b.c", "a.b c", "con.x", "com1.x", "c:.x", "-a.b", "a.b-"] {
            assert!(!valid_id(bad), "{bad}");
        }
        assert!(!valid_id(&format!("a.{}", "b".repeat(80))));
    }

    #[test]
    fn programs_are_files_next_to_the_code() {
        for ok in ["cpu.exe", "My_Program-2.exe", "a.b.EXE"] {
            assert!(valid_program(ok), "{ok}");
        }
        for bad in ["", ".exe", "cpu", "cpu.bat", "..\\cpu.exe", "bin/cpu.exe", "c:cpu.exe", "cpu.exe:x.exe", "nul.exe", "a b.exe", "cpu.exe."] {
            assert!(!valid_program(bad), "{bad}");
        }
        assert!(error(json!({ "program": "cmd /c del.exe" })).contains("\"program\""));
        assert!(error(json!({ "permissions": ["program"] })).contains("name it"));
        let m = parse_manifest(&with_fields(json!({ "program": "a.exe", "permissions": ["popup", "program"] })), APP).unwrap();
        assert_eq!(m.permissions, [Permission::Program, Permission::Popup]);
    }

    #[test]
    fn manifests_are_checked() {
        assert!(parse_manifest(&with_fields(json!({})), APP).is_ok());
        assert!(parse_manifest(&[b"\xef\xbb\xbf".as_slice(), &with_fields(json!({}))].concat(), APP).is_ok());
        assert!(error(json!({ "apiVersion": 2, "newThing": true })).contains("newer version"));
        assert!(error(json!({ "apiVersion": "1" })).contains("apiVersion"));
        assert!(error(json!({ "permisions": [] })).contains("permisions"));
        assert!(error(json!({ "permissions": ["files.read"] })).contains("files.read"));
        assert!(parse_manifest(&with_fields(json!({ "places": ["widget", "button", "icon"] })), APP).is_ok());
        assert!(error(json!({ "places": ["window"] })).contains("window"));
        assert!(error(json!({ "id": "../../evil.x" })).contains("\"id\""));
        assert!(error(json!({ "version": "1.0" })).contains("\"version\""));
        assert!(error(json!({ "name": " " })).contains("empty"));
        assert!(error(json!({ "name": "abc\u{202e}gnp" })).contains("can't be shown"));
        assert!(error(json!({ "icon": "M0 0\"/><script>" })).contains("\"icon\""));
        assert!(error(json!({ "minAppVersion": "1.14.0" })).contains("1.14.0 or newer"));
        assert!(parse_manifest(&with_fields(json!({ "minAppVersion": "1.9.0" })), APP).is_ok());
        assert!(error(json!({ "minAppVersion": "soon" })).contains("must look like 1.0.0"));
        // Whatever a newer version adds, the user reads which version it needs.
        for new in [json!({ "newThing": 1 }), json!({ "permissions": ["files.read"] }), json!({ "places": ["window"] }), json!({ "settings": [{ "key": "a", "label": "A", "type": "colour" }] })] {
            let mut fields = new.clone();
            fields["minAppVersion"] = json!("1.14.0");
            assert!(error(fields).contains("1.14.0 or newer"), "{new}");
            assert!(!error(new).contains("or newer"));
        }
        assert_eq!(parse_manifest(&with_fields(json!({ "permissions": ["popup", "popup"] })), APP).unwrap().permissions, [Permission::Popup]);
    }

    #[test]
    fn settings_are_checked() {
        let setting = |s: Value| parse_manifest(&with_fields(json!({ "settings": [s] })), APP);
        assert!(setting(json!({ "key": "a", "label": "A", "type": "number", "default": 2, "min": 1, "max": 3 })).is_ok());
        assert!(setting(json!({ "key": "a", "label": "A", "type": "number", "default": 9, "min": 1, "max": 3 })).is_err());
        assert!(setting(json!({ "key": "__proto__", "label": "A", "type": "switch", "default": true })).is_err());
        assert!(setting(json!({ "key": "a", "label": "A", "type": "choice", "default": "x", "options": [{ "value": "y", "label": "Y" }, { "value": "z", "label": "Z" }] })).is_err());
        let s = json!({ "key": "a", "label": "A", "type": "switch", "default": true });
        assert!(error(json!({ "settings": [s, s] })).contains("two settings"));
    }

    #[test]
    fn only_its_own_files_are_taken_from_a_zip() {
        let read = |files: &[(&str, &[u8])]| check_package(open_zip(zip_of(files))?, APP);
        let error = |files: &[(&str, &[u8])]| read(files).err().unwrap();
        let m = with_fields(json!({}));
        let p = read(&[(MANIFEST, &m), (CODE, b"x"), ("evil.exe", b"MZ"), ("../../evil.exe", b"MZ")]).unwrap();
        assert_eq!((p.manifest_bytes, p.code, p.program), (m.clone(), "x".into(), None));
        // As Explorer packs a folder.
        assert_eq!(read(&[("test/plugin.json", &m), ("test/main.js", b"y")]).unwrap().code, "y");
        assert!(error(&[("a/b/plugin.json", &m), ("a/b/main.js", b"y")]).contains("no plugin.json"));
        assert!(error(&[(MANIFEST, &m)]).contains("no main.js"));
        assert!(open_zip(Cursor::new(b"not a zip".to_vec())).is_err());
        // Small in the zip, huge once unpacked.
        assert!(error(&[(MANIFEST, &m), (CODE, &vec![b' '; MAX_CODE as usize + 1])]).contains("larger than"));
        let m = with_fields(json!({ "program": "cpu.exe" }));
        assert_eq!(read(&[("a/plugin.json", &m), ("a/main.js", b""), ("a/cpu.exe", b"MZ1")]).unwrap().program.unwrap(), b"MZ1");
        assert!(error(&[(MANIFEST, &m), (CODE, b"")]).contains("no cpu.exe"));
        assert!(error(&[(MANIFEST, &m), (CODE, b""), ("cpu.exe", b"#!/bin/sh")]).contains("isn't a Windows program"));
    }

    /// Windows' own sort.exe stands in for a plugin's program: it runs until its input ends.
    #[test]
    fn a_running_program_can_be_updated_and_removed() {
        let t = Temp::new("program");
        let mut s = t.store();
        let folder = t.plugin("p", json!({ "program": "cpu.exe" }));
        let sort = PathBuf::from(std::env::var("SystemRoot").unwrap()).join("System32\\sort.exe");
        std::fs::copy(sort, folder.join("cpu.exe")).unwrap();
        std::fs::write(origin_of(&folder.join("cpu.exe")), "[ZoneTransfer]\r\nZoneId=3").unwrap();
        s.preview(&folder, false).unwrap();
        let id = s.install().unwrap();
        let installed = s.root().join(&id).join("cpu.exe");
        assert!(std::fs::read_to_string(origin_of(&installed)).unwrap().contains("ZoneId=3"));

        let start = |s: &mut Store| s.start_program(&id, s.live[&id].revision, |_| {});
        // Windows lets nobody write to a program that runs.
        let running = || {
            std::thread::sleep(Duration::from_millis(300)); // had it ended at once, it would be over by now
            File::options().write(true).open(&installed).is_err()
        };
        assert!(!running());
        assert!(s.start_program(&id, 99, |_| {}).is_err(), "not for a run that is over");
        start(&mut s).unwrap();
        assert!(s.send_to_program(&id, &json!(1)).is_ok() && running());
        s.preview(&folder, false).unwrap();
        s.install().unwrap();
        assert!(s.send_to_program(&id, &json!(1)).is_err() && !running(), "the update ended it");

        start(&mut s).unwrap();
        s.set_permission(&id, Permission::Program, false).unwrap();
        assert!(!running() && start(&mut s).is_err(), "not allowed any more");
        s.set_permission(&id, Permission::Program, true).unwrap();
        start(&mut s).unwrap();
        assert!(running());
        s.uninstall(&id, false).unwrap();
        assert!(!s.root().join(&id).exists() && s.send_to_program(&id, &json!(1)).is_err());
    }

    #[test]
    fn installs_updates_and_removes() {
        let t = Temp::new("install");
        let mut s = t.store();
        let v1 = t.plugin("v1", json!({ "permissions": ["popup", "media.control"] }));
        assert!(s.preview(&v1, false).unwrap().replaces.is_none());
        let id = s.install().unwrap();
        assert!(s.install().is_err(), "nothing is waiting any more");
        assert!(s.code(&id).unwrap().contains("hi"));
        assert!(s.check(&id, Permission::MediaControl).is_ok());
        assert!(s.check(&id, Permission::MediaRead).is_err(), "it never asked for that");

        s.set_permission(&id, Permission::MediaControl, false).unwrap();
        assert!(s.check(&id, Permission::MediaControl).is_err());
        assert!(s.set_permission(&id, Permission::BatteryRead, true).is_err());
        s.set_settings(&id, json!({ "a": 1 }).as_object().unwrap().clone()).unwrap();

        // An update asks for one more, and doesn't get back what was taken away.
        let v2 = t.plugin("v2", json!({ "version": "2.0.0", "permissions": ["popup", "media.control", "media.read"] }));
        let preview = s.preview(&v2, false).unwrap();
        assert_eq!((preview.replaces.as_deref(), preview.added), (Some("1.0.0"), vec![Permission::MediaRead]));
        s.install().unwrap();
        assert!(s.check(&id, Permission::MediaRead).is_ok() && s.check(&id, Permission::MediaControl).is_err());

        // A bad one leaves it as it was.
        assert!(s.preview(&t.plugin("bad", json!({ "version": "x" })), false).is_err());
        assert!(s.install().is_err());

        // Everything is still there after a restart of the app.
        let mut s = t.store();
        let list = s.list();
        assert_eq!((list.plugins.len(), list.plugins[0].settings["a"].clone(), list.plugins[0].enabled), (1, json!(1), true));
        assert_eq!(list.plugins[0].manifest.as_ref().unwrap().version, "2.0.0");

        s.set_enabled(&id, false).unwrap();
        assert!(s.code(&id).is_err() && s.check(&id, Permission::Popup).is_err());

        s.uninstall(&id, true).unwrap();
        assert!(s.list().plugins.is_empty() && s.code(&id).is_err() && !s.root().join(&id).exists());
        s.preview(&v1, false).unwrap();
        s.install().unwrap();
        assert_eq!(s.list().plugins[0].settings["a"], json!(1), "its settings were kept");
        assert!(s.check(&id, Permission::MediaControl).is_ok(), "asked for again, and given");
        s.uninstall(&id, false).unwrap();
        assert!(s.saved.plugins.is_empty());
    }

    #[test]
    fn another_author_is_pointed_out() {
        let t = Temp::new("author");
        let mut s = t.store();
        let mine = t.plugin("mine", json!({}));
        let other = t.plugin("other", json!({ "version": "2.0.0", "author": "Someone else" }));
        assert!(s.preview(&mine, false).unwrap().author_before.is_none());
        let id = s.install().unwrap();
        assert!(s.preview(&mine, false).unwrap().author_before.is_none());
        assert_eq!(s.preview(&other, false).unwrap().author_before.as_deref(), Some("Me"));
        // Uninstalled, but what it would take over is still there.
        s.uninstall(&id, true).unwrap();
        let mut s = t.store();
        let preview = s.preview(&other, false).unwrap();
        assert_eq!((preview.replaces, preview.author_before.as_deref()), (None, Some("Me")));
        s.install().unwrap();
        assert!(s.preview(&other, false).unwrap().author_before.is_none());
        s.uninstall(&id, false).unwrap();
        assert!(s.preview(&mine, false).unwrap().author_before.is_none());
    }

    #[test]
    fn a_developers_folder_is_only_read() {
        let t = Temp::new("dev");
        let mut s = t.store();
        let folder = t.plugin("mine", json!({ "permissions": ["popup"] }));
        assert!(s.preview(&folder, true).unwrap().dev);
        let id = s.install().unwrap();
        assert!(s.code(&id).is_err(), "developer mode is off");
        s.set_developer(true).unwrap();
        assert!(s.code(&id).is_ok());
        assert!(s.preview(&folder, false).is_err(), "it can't be both");
        // A permission added while developing isn't given by itself.
        t.plugin("mine", json!({ "permissions": ["popup", "media.control"] }));
        assert!(s.check(&id, Permission::MediaControl).is_err());
        s.uninstall(&id, false).unwrap();
        assert!(folder.join(CODE).exists());
    }

    #[test]
    fn damaged_files_are_survived() {
        let t = Temp::new("damaged");
        let mut s = t.store();
        s.preview(&t.plugin("p", json!({})), false).unwrap();
        let id = s.install().unwrap();
        std::fs::write(s.root().join(&id).join(MANIFEST), "{").unwrap();
        let list = s.list();
        assert!(list.plugins[0].manifest.is_none() && list.plugins[0].problem.is_some() && s.code(&id).is_err());
        s.uninstall(&id, false).unwrap();
        std::fs::write(s.base.join("plugins.json"), "junk").unwrap();
        assert!(t.store().list().plugins.is_empty());
        assert!(s.base.join("plugins.json.bad").exists());
        // One entry that can't be read, and one with a permission of a newer version.
        let saved = json!({ "plugins": {
            "a.odd": { "installed": true, "enabled": "perhaps" },
            "a.newer": { "installed": true, "enabled": true, "asked": ["popup", "files.read"], "granted": ["files.read", "popup"], "settings": { "n": 1 }, "newThing": [] },
        } });
        std::fs::write(s.base.join("plugins.json"), saved.to_string()).unwrap();
        let s = t.store();
        assert_eq!(s.saved.plugins.keys().collect::<Vec<_>>(), ["a.newer"]);
        let newer = &s.saved.plugins["a.newer"];
        assert_eq!((&newer.asked[..], &newer.granted[..], &newer.settings["n"]), (&[Permission::Popup][..], &[Permission::Popup][..], &json!(1)));
        assert!(std::fs::read_to_string(s.base.join("plugins.json.bad")).unwrap().contains("a.odd"), "a copy is kept");
        // Someone wrote an id by hand that would lead out of the folder.
        std::fs::write(s.base.join("plugins.json"), json!({ "plugins": { "../../x.y": { "installed": true, "enabled": true } } }).to_string()).unwrap();
        let mut s = t.store();
        assert!(s.list().plugins.is_empty() && s.uninstall("../../x.y", false).is_err());
    }

    #[test]
    fn saved_data_and_logs_have_limits() {
        let t = Temp::new("limits");
        let mut s = t.store();
        s.preview(&t.plugin("p", json!({})), false).unwrap();
        let id = s.install().unwrap();
        assert!(s.set_data(&id, json!("x".repeat(MAX_DATA))).is_err());
        assert!(s.set_data(&id, json!({ "n": 1 })).is_ok());
        s.log(&id, vec!["x".repeat(9999); 500]).unwrap();
        let log = &s.list().plugins[0].log;
        assert!(log.len() == MAX_LOG && log[0].len() == 400);
        // A word on a run that has ended doesn't count for the new one.
        let old = s.live[&id].revision;
        s.restart(&id);
        s.report(&id, old, false, Some("old".into())).unwrap();
        assert!(s.list().plugins[0].failure.is_none());
    }

    #[test]
    fn the_sdks_plugins_are_valid() {
        let sdk = Path::new(env!("CARGO_MANIFEST_DIR")).join("../sdk");
        let folders = std::fs::read_dir(sdk.join("examples")).unwrap().map(|e| e.unwrap().path()).chain([sdk.join("template")]);
        let checked = folders.map(|f| {
            // Their programs aren't in the repository, as they are built from their source.
            let read = |name: &str, max| if name.ends_with(".exe") { Ok(b"MZ".to_vec()) } else { read_file(&f, name, max) };
            check_package(read, APP).map(|_| ()).unwrap_or_else(|e| panic!("{}: {e}", f.display()))
        });
        assert!(checked.count() >= 3);
    }
}
