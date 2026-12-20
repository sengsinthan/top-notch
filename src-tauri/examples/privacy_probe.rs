//! Prints which apps are using the microphone and camera, as the notch's
//! privacy dot sees them, once a second.
//!
//!   cargo run --example privacy_probe [seconds]
use std::time::Duration;

use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

fn main() {
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let secs: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(1);
    for i in 0..secs {
        if i > 0 {
            std::thread::sleep(Duration::from_secs(1));
        }
        let now = top_notch_lib::privacy::read();
        println!("microphone: {:?}  camera: {:?}", now.microphone, now.camera);
    }
}
