//! CLI worker: READY on stderr, wav paths on stdin → text on stdout.

use std::io::{self, BufRead, Write};
use std::path::Path;

use local_ai_stt::{transcribe_file, warm_model};

fn main() {
    if warm_model().is_err() {
        eprintln!("FAILED model load");
        std::process::exit(1);
    }
    eprintln!("READY");
    let _ = io::stderr().flush();
    for line in io::stdin().lock().lines() {
        let Ok(path) = line else { break };
        let text = transcribe_file(Path::new(path.trim()))
            .unwrap_or_default()
            .replace('\n', " ");
        println!("{text}");
        let _ = io::stdout().flush();
    }
}