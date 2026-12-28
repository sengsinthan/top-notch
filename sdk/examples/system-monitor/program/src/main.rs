//! Measures the processor and the memory for main.js.
//!
//! Top Notch starts it with the plugin, and ends it with the plugin. They talk in
//! lines of JSON: what main.js passes to `topNotch.program(…)` arrives on stdin
//! (here `true` or `false`: whether to measure), and what is printed goes to
//! `topNotch.on("program", …)`. Whatever is written to stderr, such as a panic,
//! ends up in the plugin's log.

use std::io::{Write, stdin, stdout};
use std::sync::mpsc::{RecvTimeoutError, channel};
use std::thread;
use std::time::Duration;

const EVERY: Duration = Duration::from_secs(2);
/// The first time sooner, as someone has just opened the notch.
const FIRST: Duration = Duration::from_millis(300);

fn main() {
    let (tell, told) = channel();
    // When stdin ends, so does `told`, and with it the program.
    thread::spawn(move || {
        for line in stdin().lines().map_while(Result::ok) {
            let _ = tell.send(line.trim() == "true");
        }
    });

    // Asleep until it has something to do.
    while let Ok(mut measuring) = told.recv() {
        let mut before = Times::now();
        let mut wait = FIRST;
        while measuring {
            match told.recv_timeout(wait) {
                Ok(on) => measuring = on,
                Err(RecvTimeoutError::Disconnected) => return,
                Err(RecvTimeoutError::Timeout) => {
                    let now = Times::now();
                    if writeln!(stdout(), "{}", json(now.busy_since(before), &Memory::now())).is_err() {
                        return;
                    }
                    before = now;
                    wait = EVERY;
                }
            }
        }
    }
}

fn json(cpu: u64, memory: &Memory) -> String {
    let gb = |bytes: u64| bytes as f64 / f64::from(1 << 30);
    format!(
        r#"{{"cpu":{cpu},"memory":{},"used":{:.1},"total":{:.1}}}"#,
        memory.percent,
        gb(memory.total - memory.free),
        gb(memory.total)
    )
}

/// How long all processors together have been idle, and running at all.
#[derive(Clone, Copy)]
struct Times {
    idle: u64,
    all: u64,
}

impl Times {
    fn now() -> Self {
        let [mut idle, mut kernel, mut user] = [FileTime::default(); 3];
        let ok = unsafe { GetSystemTimes(&mut idle, &mut kernel, &mut user) };
        assert!(ok != 0, "GetSystemTimes failed");
        // Windows counts idle time as part of the kernel's.
        Self { idle: idle.ticks(), all: kernel.ticks() + user.ticks() }
    }

    /// 0 to 100.
    fn busy_since(self, before: Self) -> u64 {
        let all = self.all.saturating_sub(before.all);
        let idle = self.idle.saturating_sub(before.idle).min(all);
        ((all - idle) * 100 + all / 2).checked_div(all).unwrap_or(0)
    }
}

struct Memory {
    percent: u32,
    total: u64,
    free: u64,
}

impl Memory {
    fn now() -> Self {
        let mut status = MemoryStatus { length: size_of::<MemoryStatus>() as u32, ..MemoryStatus::default() };
        let ok = unsafe { GlobalMemoryStatusEx(&mut status) };
        assert!(ok != 0, "GlobalMemoryStatusEx failed");
        Self { percent: status.load, total: status.total, free: status.free }
    }
}

// The two functions of Windows it needs. For more than a few, use the `windows` crate.

#[repr(C)]
#[derive(Default, Clone, Copy)]
struct FileTime {
    low: u32,
    high: u32,
}

impl FileTime {
    fn ticks(self) -> u64 {
        u64::from(self.high) << 32 | u64::from(self.low)
    }
}

/// MEMORYSTATUSEX
#[repr(C)]
#[derive(Default)]
struct MemoryStatus {
    length: u32,
    load: u32,
    total: u64,
    free: u64,
    /// The page file and the address space, not used here.
    others: [u64; 5],
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetSystemTimes(idle: *mut FileTime, kernel: *mut FileTime, user: *mut FileTime) -> i32;
    fn GlobalMemoryStatusEx(status: *mut MemoryStatus) -> i32;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn busy_is_what_was_not_idle() {
        let before = Times { idle: 100, all: 1000 };
        assert_eq!(Times { idle: 850, all: 2000 }.busy_since(before), 25);
        assert_eq!(Times { idle: 100, all: 1600 }.busy_since(before), 100);
        assert_eq!(before.busy_since(before), 0);
    }

    #[test]
    fn windows_answers() {
        let memory = Memory::now();
        assert!(memory.percent <= 100 && memory.free <= memory.total && memory.total > 1 << 30);
        assert!(Times::now().all >= Times::now().idle);
        assert_eq!(
            json(7, &Memory { percent: 50, total: 16 << 30, free: 8 << 30 }),
            r#"{"cpu":7,"memory":50,"used":8.0,"total":16.0}"#
        );
    }
}
