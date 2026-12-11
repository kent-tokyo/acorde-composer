use acorde_composer_engine::EngineSession;
use std::io::{self, BufRead, Write};

fn main() {
    let stdin = io::stdin();
    let mut stdout = io::BufWriter::new(io::stdout().lock());
    let mut session = EngineSession::new();
    for line in stdin.lock().lines() {
        let response = match line {
            Ok(line) => session.handle_json(&line),
            Err(error) => {
                serde_json::json!({ "ok": false, "error": error.to_string() }).to_string()
            }
        };
        if stdout.write_all(response.as_bytes()).is_err()
            || stdout.write_all(b"\n").is_err()
            || stdout.flush().is_err()
        {
            break;
        }
    }
}
