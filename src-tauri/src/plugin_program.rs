//! A plugin's own program (`program` in plugin.json), written in whatever its
//! author likes.
//!
//! It runs beside Top Notch, not inside it: a crash there ends only that
//! program, and it needn't be built again for each version of Top Notch. The two
//! talk through its input and output, one JSON value per line. Anything else it
//! writes goes to the plugin's log.
//!
//! Unlike `main.js`, nothing limits what it can do. The user is told so before
//! installing it, and can take it back (`Permission::Program`).

use std::fmt::Display;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::windows::io::{AsHandle, AsRawHandle, FromRawHandle, OwnedHandle};
use std::os::windows::process::CommandExt;
use std::process::{Command, ExitStatus, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{SyncSender, TrySendError, channel, sync_channel};
use std::time::{Duration, Instant};

use serde_json::Value;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JobObjectExtendedLimitInformation, SetInformationJobObject, TerminateJobObject,
};
use windows::Win32::System::Threading::{CREATE_NO_WINDOW, WaitForSingleObject};

use crate::start_thread;

const MAX_LINE: u64 = 64 * 1024;
const MAX_LINES_PER_SECOND: u32 = 100;
/// Messages it hasn't read yet.
const MAX_WAITING: usize = 100;
/// Ending it takes a moment; this is far more than that.
const END_MS: u32 = 3000;
/// For reading the last of what it wrote.
const LAST_WORDS: Duration = Duration::from_millis(500);

#[derive(Debug, PartialEq)]
pub enum Event {
    Message(Value),
    Log(String),
    /// It ended by itself; with the reason if something was wrong. The last event.
    Ended(Option<String>),
}

/// A running program. Dropping it ends it.
pub struct Program {
    /// Holds it and whatever it starts. Windows ends all of them when this closes,
    /// so none is left behind, even if Top Notch crashes.
    job: OwnedHandle,
    process: OwnedHandle,
    input: SyncSender<String>,
    stopped: Arc<AtomicBool>,
}

fn raw(handle: &OwnedHandle) -> HANDLE {
    HANDLE(handle.as_raw_handle())
}

fn new_job() -> windows::core::Result<OwnedHandle> {
    let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    unsafe {
        let job = OwnedHandle::from_raw_handle(CreateJobObjectW(None, None)?.0);
        SetInformationJobObject(raw(&job), JobObjectExtendedLimitInformation, (&raw const limits).cast(), size_of_val(&limits) as u32)?;
        Ok(job)
    }
}

impl Program {
    /// Starts it without a window. `on` is called from threads of its own.
    pub fn start(command: &mut Command, on: impl Fn(Event) + Clone + Send + 'static) -> Result<Self, String> {
        fn failed(e: impl Display) -> String {
            format!("Its program couldn't be started: {e}")
        }
        let job = new_job().map_err(failed)?;
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .creation_flags(CREATE_NO_WINDOW.0)
            .spawn()
            .map_err(failed)?;
        let held = child.as_handle().try_clone_to_owned().map_err(failed).and_then(|process| {
            unsafe { AssignProcessToJobObject(raw(&job), raw(&process)) }.map_err(failed)?;
            Ok(process)
        });
        let (process, mut stdin, stdout, stderr) = match (held, child.stdin.take(), child.stdout.take(), child.stderr.take()) {
            (Ok(process), Some(i), Some(o), Some(e)) => (process, i, o, e),
            (held, ..) => {
                let _ = child.kill();
                return Err(held.err().unwrap_or_else(|| failed("no way to talk to it")));
            }
        };

        let stopped = Arc::new(AtomicBool::new(false));
        // Once it has ended, or was ended from here, whatever it still wrote is of no use.
        let tell = {
            let stopped = stopped.clone();
            move |event| {
                let last = matches!(event, Event::Ended(_));
                if !(if last { stopped.swap(true, Ordering::SeqCst) } else { stopped.load(Ordering::SeqCst) }) {
                    on(event);
                }
            }
        };
        // Closes when both readers below are done.
        let (reading, read) = channel::<()>();
        // Writing waits while the program isn't reading, so it has a thread.
        let (input, lines) = sync_channel::<String>(MAX_WAITING);
        start_thread("plugin-input", move || {
            for line in lines {
                if stdin.write_all(line.as_bytes()).is_err() {
                    break;
                }
            }
        });
        let (log, held) = (tell.clone(), reading.clone());
        start_thread("plugin-errors", move || {
            let _held = held;
            let mut rate = Rate::new();
            read_lines(stderr, |line| {
                // Too many are left out: it's only a log.
                if !rate.exceeded() {
                    log(Event::Log(line));
                }
                true
            });
        });
        let (say, held) = (tell.clone(), reading);
        start_thread("plugin-output", move || {
            let _held = held;
            let mut rate = Rate::new();
            let read_all = read_lines(stdout, |line| {
                if rate.exceeded() {
                    return false;
                }
                say(serde_json::from_str(&line).map_or_else(|_| Event::Log(line), Event::Message));
                true
            });
            if !read_all {
                say(Event::Ended(Some("Its program sent too much at once".into())));
            }
        });
        start_thread("plugin-program", move || {
            let status = child.wait();
            // Not until the end of its output: what it started may still be running, and keeps that open.
            let _ = read.recv_timeout(LAST_WORDS);
            tell(Event::Ended(status.ok().and_then(reason)));
        });
        Ok(Self { job, process, input, stopped })
    }

    pub fn send(&self, message: &Value) -> Result<(), String> {
        self.input.try_send(format!("{message}\n")).map_err(|e| match e {
            TrySendError::Full(_) => "Its program doesn't read its messages".into(),
            TrySendError::Disconnected(_) => "Its program has ended".into(),
        })
    }
}

impl Drop for Program {
    fn drop(&mut self) {
        self.stopped.store(true, Ordering::SeqCst);
        unsafe {
            let _ = TerminateJobObject(raw(&self.job), 1);
            // Its file can't be replaced or removed before it's gone.
            WaitForSingleObject(raw(&self.process), END_MS);
        }
    }
}

/// Passes on each line that isn't empty, until the end. False if `each` wanted no more, or a line was too long.
fn read_lines(from: impl Read, mut each: impl FnMut(String) -> bool) -> bool {
    let mut from = BufReader::new(from);
    let mut line = Vec::new();
    loop {
        line.clear();
        match from.by_ref().take(MAX_LINE + 1).read_until(b'\n', &mut line) {
            Ok(0) | Err(_) => return true,
            Ok(n) if n as u64 > MAX_LINE => return false,
            Ok(_) => {
                let text = String::from_utf8_lossy(&line);
                if !text.trim().is_empty() && !each(text.trim().into()) {
                    return false;
                }
            }
        }
    }
}

struct Rate {
    since: Instant,
    count: u32,
}

impl Rate {
    fn new() -> Self {
        Self { since: Instant::now(), count: 0 }
    }
    /// Counts one more.
    fn exceeded(&mut self) -> bool {
        if self.since.elapsed() >= Duration::from_secs(1) {
            *self = Self::new();
        }
        self.count += 1;
        self.count > MAX_LINES_PER_SECOND
    }
}

/// Why it ended, unless all was well.
fn reason(status: ExitStatus) -> Option<String> {
    match status.code()? {
        0 => None,
        // Windows' own codes, such as 0xc0000005.
        code if code < 0 => Some(format!("Its program crashed ({code:#x})")),
        code => Some(format!("Its program stopped with an error (exit code {code})")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::mpsc::{Receiver, channel};

    /// Runs a line of cmd.exe as if it were a plugin's program.
    fn cmd(line: &str) -> (Program, Receiver<Event>) {
        let (tx, rx) = channel();
        let program = Program::start(Command::new("cmd.exe").arg("/d").arg("/c").raw_arg(line), move |e| {
            let _ = tx.send(e);
        });
        (program.unwrap(), rx)
    }

    fn next(rx: &Receiver<Event>) -> Event {
        rx.recv_timeout(Duration::from_secs(10)).unwrap()
    }

    #[test]
    fn json_is_a_message_and_the_rest_is_logged() {
        let (_program, rx) = cmd(r#"echo {"cpu": 12}& echo.& echo hello& exit 3"#);
        assert_eq!(next(&rx), Event::Message(json!({ "cpu": 12 })));
        assert_eq!(next(&rx), Event::Log("hello".into()));
        assert_eq!(next(&rx), Event::Ended(Some("Its program stopped with an error (exit code 3)".into())));
        let (_program, rx) = cmd("echo oops 1>&2");
        let both = [next(&rx), next(&rx)];
        assert!(both.contains(&Event::Log("oops".into())) && both.contains(&Event::Ended(None)), "{both:?}");
    }

    #[test]
    fn its_end_is_noticed_while_what_it_started_goes_on() {
        let (_program, rx) = cmd("start /b ping -n 60 127.0.0.1 >nul & echo 1& exit 3");
        assert_eq!(next(&rx), Event::Message(json!(1)));
        assert_eq!(next(&rx), Event::Ended(Some("Its program stopped with an error (exit code 3)".into())));
    }

    #[test]
    fn it_gets_messages_one_per_line() {
        let (program, rx) = cmd("set /p line=& call echo %^line%");
        program.send(&json!({ "text": "a\nb" })).unwrap();
        assert_eq!(next(&rx), Event::Message(json!({ "text": "a\nb" })));
        assert_eq!(next(&rx), Event::Ended(None));
    }

    #[test]
    fn dropping_it_ends_it_and_what_it_started() {
        // ping, started by cmd, would go on for a minute and keep the output open.
        let (program, rx) = cmd("echo 1& ping -n 60 127.0.0.1 >nul");
        assert_eq!(next(&rx), Event::Message(json!(1)));
        let before = Instant::now();
        drop(program);
        // The sender is gone only when the thread that reads the output is, and that needs both programs to be.
        assert!(rx.recv_timeout(Duration::from_secs(10)).is_err(), "nothing is told any more");
        assert!(before.elapsed() < Duration::from_secs(5), "{:?}", before.elapsed());
    }

    #[test]
    fn floods_are_cut_off() {
        let (_program, rx) = cmd("for /l %i in (1,1,5000) do @echo %i");
        let events: Vec<_> = rx.iter().take(MAX_LINES_PER_SECOND as usize + 1).collect();
        // (A slow PC may not manage that many in a second, and is then right to go on.)
        assert!(events.len() > MAX_LINES_PER_SECOND as usize);
        assert!(!read_lines(vec![b'x'; MAX_LINE as usize + 1].as_slice(), |_| true), "a line without an end");
        let mut n = 0;
        assert!(read_lines(b"1\r\n\n2\n3".as_slice(), |_| { n += 1; true }) && n == 3);
    }

    #[test]
    fn a_missing_program_is_an_error() {
        let error = Program::start(&mut Command::new("C:\\not\\there.exe"), |_| {}).err().unwrap();
        assert!(error.starts_with("Its program couldn't be started"), "{error}");
        let status = |code: i32| Command::new("cmd.exe").arg("/c").raw_arg(format!("exit {code}")).status().unwrap();
        assert_eq!(reason(status(0)), None);
        assert_eq!(reason(status(0xC000_0005_u32 as i32)).unwrap(), "Its program crashed (0xc0000005)");
    }
}
