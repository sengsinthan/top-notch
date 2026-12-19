//! Prints the per-app volume Top Notch would control for a media session.
//! Usage: cargo run --example volume_probe [AUMID [level 0.0-1.0]]
//! Without an AUMID, lists every audio session.
fn main() {
    let mut args = std::env::args().skip(1);
    let Some(aumid) = args.next() else {
        for (identifier, exe, level) in top_notch_lib::media::volume::list_sessions() {
            println!("{:>4.0}%  {:<16} {identifier}", level * 100.0, exe.unwrap_or_else(|| "?".into()));
        }
        return;
    };
    let level = args.next().map(|l| l.parse::<f32>().expect("level must be a number"));
    match top_notch_lib::media::volume::volume(&aumid, level) {
        Some(v) => println!("{aumid}: volume {:.0}%", v * 100.0),
        None => println!("{aumid}: no matching audio session"),
    }
}
