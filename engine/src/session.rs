//! The engine session: what persists between requests, and the JSON envelope.
use acorde_core::{Command, ScoreEngine};
use serde::Serialize;

use crate::request::{Request, attach_bytes};
use crate::{current_engine, handle};

#[derive(Debug, Serialize)]
struct Response {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

/// A stateful engine session shared by the native stdin/stdout host and the
/// browser (WASM) host. Each request is one JSON object with an `op` tag; each
/// response is one JSON object `{ ok, result?, error? }`.
#[derive(Default)]
pub struct EngineSession {
    engine: Option<ScoreEngine>,
    /// How many edits `engine` can undo. Two different moments can have the
    /// same score, so redo goes by this (formal/tla/Replace.tla).
    depth: usize,
    /// Engines from before each `ReplaceScore`, with their depth, so undo can
    /// cross it.
    replaced: Vec<(ScoreEngine, usize)>,
    /// Undone replacements, each with the depth it was undone at.
    undone: Vec<(ScoreEngine, usize)>,
    /// The score of the last parsed file, until [`Request::LoadParsed`].
    parsed: Option<serde_json::Value>,
}

/// Replacements that stay undoable.
const MAX_REPLACEMENTS: usize = 20;
/// Edits acorde keeps; older ones are dropped (`ScoreEngine::new`).
const MAX_HISTORY: usize = 200;

impl EngineSession {
    pub fn new() -> Self {
        Self::default()
    }

    /// Handle one JSON request and return one JSON response.
    pub fn handle_json(&mut self, line: &str) -> String {
        self.respond(serde_json::from_str::<Request>(line))
    }

    /// Handle one JSON request whose binary payload (MIDI, MXL, SoundFont or
    /// sample bytes) is passed out of band instead of as a JSON number array.
    /// The bytes fill the request's `data` field; a request that also carries
    /// inline `data` or a `path` is rejected.
    pub fn handle_json_with_bytes(&mut self, line: &str, bytes: Vec<u8>) -> String {
        let request = serde_json::from_str::<Request>(line)
            .and_then(|request| attach_bytes(request, bytes).map_err(serde::de::Error::custom));
        self.respond(request)
    }

    /// Handles the history that spans whole-score replacements, and passes
    /// everything else to [`handle`].
    fn dispatch(&mut self, request: Request) -> Result<serde_json::Value, String> {
        match request {
            Request::ReplaceScore { score } => {
                let mut next = None;
                let result = handle(Request::LoadScore { score }, &mut next)?;
                if let Some(previous) = self.engine.take() {
                    self.replaced.push((previous, self.depth));
                    if self.replaced.len() > MAX_REPLACEMENTS {
                        self.replaced.remove(0);
                    }
                }
                self.undone.clear();
                self.depth = 0;
                self.engine = next;
                Ok(result)
            }
            Request::Undo
                if self.engine.as_ref().is_some_and(|e| !e.commands.can_undo())
                    && !self.replaced.is_empty() =>
            {
                let (previous, depth) = self.replaced.pop().expect("checked above");
                if let Some(current) = self.engine.replace(previous) {
                    self.undone.push((current, depth));
                }
                self.depth = depth;
                let state = current_engine(&self.engine)?;
                serde_json::to_value(&state.score).map_err(|error| error.to_string())
            }
            Request::Redo
                if self
                    .undone
                    .last()
                    .is_some_and(|&(_, depth)| depth == self.depth) =>
            {
                let (next, _) = self.undone.pop().expect("checked above");
                if let Some(current) = self.engine.replace(next) {
                    self.replaced.push((current, self.depth));
                }
                self.depth = 0;
                let state = current_engine(&self.engine)?;
                serde_json::to_value(&state.score).map_err(|error| error.to_string())
            }
            request => {
                let loads = matches!(request, Request::LoadScore { .. } | Request::LoadParsed);
                let edits = matches!(request, Request::ApplyCommand { .. });
                let undoes = matches!(request, Request::Undo);
                let redoes = matches!(request, Request::Redo);
                // An empty batch leaves no step in the history.
                let records = !matches!(
                    &request,
                    Request::ApplyCommand { command: Command::Batch(batch), .. } if batch.commands.is_empty()
                );
                let parses = matches!(
                    request,
                    Request::ParseMusicxmlReport { .. }
                        | Request::ParseAbcReport { .. }
                        | Request::ParseMidiReport { .. }
                        | Request::ParseMxlReport { .. }
                        | Request::ImportScoreReport { .. }
                );
                let result = if matches!(request, Request::LoadParsed) {
                    let score = self.parsed.take().ok_or("no parsed score to load")?;
                    let score = serde_json::from_value(score).map_err(|e| e.to_string())?;
                    let mut next = ScoreEngine::new();
                    next.replace_score(score);
                    self.engine = Some(next);
                    serde_json::Value::Null
                } else {
                    handle(request, &mut self.engine)?
                };
                if edits && records {
                    self.depth += 1;
                    // The oldest edit was dropped, so undo can no longer reach
                    // the replacement it started from.
                    if self.depth > MAX_HISTORY {
                        self.depth = MAX_HISTORY;
                        self.replaced.clear();
                    }
                } else if undoes {
                    self.depth = self.depth.saturating_sub(1);
                } else if redoes {
                    self.depth += 1;
                }
                if parses {
                    self.parsed = result.get("score").cloned();
                }
                if loads {
                    self.depth = 0;
                    self.replaced.clear();
                }
                if loads || edits {
                    self.undone.clear();
                }
                Ok(result)
            }
        }
    }

    fn respond(&mut self, request: Result<Request, serde_json::Error>) -> String {
        let response = match request {
            Ok(request) => match self.dispatch(request) {
                Ok(result) => Response {
                    ok: true,
                    result: Some(result),
                    error: None,
                },
                Err(error) => Response {
                    ok: false,
                    result: None,
                    error: Some(error),
                },
            },
            Err(error) => Response {
                ok: false,
                result: None,
                error: Some(format!("invalid request: {error}")),
            },
        };
        serde_json::to_string(&response).unwrap_or_else(|error| {
            format!(r#"{{"ok":false,"error":"response serialization failed: {error}"}}"#)
        })
    }
}
