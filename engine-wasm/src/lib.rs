//! Browser binding for the Acorde Composer engine.
//!
//! The browser host speaks the same JSON `op` protocol as the native
//! stdin/stdout engine, so the UI can switch hosts without changing requests.
//! Binary payloads (MIDI, MXL, SoundFont, sample bytes) are passed as a
//! `Uint8Array` instead of a JSON number array.

use acorde_composer_engine::EngineSession;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct ComposerEngine {
    session: EngineSession,
}

impl Default for ComposerEngine {
    fn default() -> Self {
        Self::new()
    }
}

#[wasm_bindgen]
impl ComposerEngine {
    #[wasm_bindgen(constructor)]
    pub fn new() -> ComposerEngine {
        ComposerEngine {
            session: EngineSession::new(),
        }
    }

    /// Handle one JSON request; returns one JSON response `{ ok, result?, error? }`.
    pub fn handle(&mut self, request_json: &str) -> String {
        self.session.handle_json(request_json)
    }

    /// Handle one JSON request whose `data` field is supplied as raw bytes.
    #[wasm_bindgen(js_name = handleWithBytes)]
    pub fn handle_with_bytes(&mut self, request_json: &str, bytes: Vec<u8>) -> String {
        self.session.handle_json_with_bytes(request_json, bytes)
    }
}
