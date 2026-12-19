//! Prints live Windows media session state, optionally sending a command first.
//!
//!   cargo run --example media_probe [seconds] [play|pause|toggle|next|previous]
//!
//! Useful for checking what a player exposes through SMTC.
use std::time::Duration;

use top_notch_lib::media::session::{self, Emit};
use top_notch_lib::media::Command;

fn main() {
    let handle = session::spawn(|e| match e {
        Emit::State(s) => println!("STATE {}", serde_json::to_string_pretty(&s).unwrap()),
        Emit::Artwork(a) => println!("ARTWORK id={} base64_len={}", a.id, a.data_url.len()),
    });
    let mut args = std::env::args().skip(1);
    let secs = args.next().and_then(|s| s.parse().ok()).unwrap_or(4);
    if let Some(cmd) = args.next() {
        let command = match cmd.as_str() {
            "play" => Command::Play,
            "pause" => Command::Pause,
            "toggle" => Command::Toggle,
            "next" => Command::Next,
            "previous" => Command::Previous,
            other => panic!("unknown command {other}"),
        };
        std::thread::sleep(Duration::from_millis(800)); // let the worker discover sessions
        println!("COMMAND {cmd} -> {:?}", handle.command(command));
    }
    std::thread::sleep(Duration::from_secs(secs));
    handle.shutdown();
    println!("shutdown ok");
}
