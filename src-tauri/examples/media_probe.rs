//! Prints live Windows media session state: `cargo run --example media_probe`.
//! Useful for checking what a player exposes through SMTC.
use std::time::Duration;
use top_notch_lib::media::session::{self, Emit};

fn main() {
    let handle = session::spawn(|e| match e {
        Emit::State(s) => println!("STATE {}", serde_json::to_string_pretty(&s).unwrap()),
        Emit::Artwork(a) => println!("ARTWORK id={} bytes(base64)={} prefix={}", a.id, a.data_url.len(), &a.data_url[..30.min(a.data_url.len())]),
    });
    let secs = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(4);
    std::thread::sleep(Duration::from_secs(secs));
    handle.shutdown();
    println!("shutdown ok");
}
