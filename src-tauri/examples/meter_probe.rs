//! Prints the live peak level Top Notch's waveform would follow.
//! Usage: cargo run --example meter_probe AUMID [seconds]
use std::time::{Duration, Instant};

use top_notch_lib::media::meter::{read_peak, AutoRange};

fn main() {
    let mut args = std::env::args().skip(1);
    let aumid = args.next().expect("usage: meter_probe AUMID [seconds]");
    let secs: u64 = args.next().and_then(|s| s.parse().ok()).unwrap_or(5);
    let start = Instant::now();
    let mut range = AutoRange::default();
    while start.elapsed() < Duration::from_secs(secs) {
        match read_peak(&aumid) {
            Some(p) => println!("{:>5}ms peak {:.3}  level {:.2}", start.elapsed().as_millis(), p, range.level(p)),
            None => println!("no matching audio session"),
        }
        // The meter's rate: AutoRange's drift is tuned per 100 ms reading.
        std::thread::sleep(Duration::from_millis(100));
    }
}
