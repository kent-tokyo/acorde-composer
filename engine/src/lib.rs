#[cfg(test)]
use acorde_core::PlaybackEvent;
use acorde_core::accordion_preset_capabilities;
use acorde_core::{
    Command, PlaybackOptions, Score, ScoreEngine, compute_playback_position, to_playback_events,
};
use acorde_io::{
    parse_abc_with_report, parse_midi, parse_midi_with_report, parse_musicxml,
    parse_musicxml_with_report, parse_mxl_with_report, serialize_abc_with_report, serialize_midi,
    serialize_midi_with_report, serialize_musicxml, serialize_musicxml_with_report,
};
use acorde_layout::{LayoutConfig, compute_layout};
use acorde_render_svg::{SvgRenderOptions, render_svg, render_svg_metadata};
#[cfg(test)]
use acorde_soundfont::{
    DecodedSample, SampleAction, SampleDecoder, SampleRegion, SampleRenderer, SoundFontPresetZone,
    render_sample_action, schedule_preset_note_on, schedule_sample_note_on,
};
use serde::{Deserialize, Serialize};

mod arrange;
mod instrument;
mod pages;
mod patch;
mod pdf;
mod soundfont;

use arrange::{arrange, edition};
use instrument::set_instrument;
use pages::render_pages;
use pdf::{export_pdf, print_config};

#[derive(Debug, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
enum Request {
    InspectEngine,
    ParseMusicxml {
        xml: String,
    },
    ArrangementPresets,
    /// Adds an accordion accompaniment to a one-staff melody. See [`arrange`].
    Arrange {
        score: Score,
        preset: String,
        chords: Vec<String>,
        #[serde(default)]
        simplify: bool,
    },
    /// A complete accordion edition of a one-staff melody in one step: left
    /// hand, right-hand chords and fingering, bellows and register.
    AccordionEdition {
        score: Score,
        bass_buttons: u16,
        #[serde(default)]
        right_hand_chords: bool,
        #[serde(default)]
        right_hand_fingering: bool,
    },
    /// Makes a part a transposing instrument (or a concert-pitch one, with 0)
    /// without changing how it sounds. See [`set_instrument`].
    SetInstrument {
        score: Score,
        part_index: usize,
        semitones: i8,
    },
    /// Vector PDF of the whole score. `data` holds the text font followed by the
    /// fallback font (the first `font_bytes` bytes are the text font).
    ExportPdf {
        score: Score,
        paper: String,
        #[serde(default)]
        landscape: bool,
        margin_mm: f32,
        font_bytes: usize,
        #[serde(default)]
        data: Vec<u8>,
    },
    /// Print pages of the current score as SVG. Fonts are passed as for
    /// [`Request::ExportPdf`].
    RenderCurrentPages {
        paper: String,
        #[serde(default)]
        landscape: bool,
        margin_mm: f32,
        font_bytes: usize,
        #[serde(default)]
        data: Vec<u8>,
    },
    ParseAbcReport {
        text: String,
    },
    SerializeMusicxml {
        score: Score,
    },
    Layout {
        score: Score,
        measures_per_row: Option<usize>,
    },
    RenderSvg {
        score: Score,
        width: Option<f32>,
        staff_size: Option<f32>,
        measures_per_system: Option<usize>,
        interactive: Option<bool>,
    },
    RenderSvgMetadata {
        score: Score,
        width: Option<f32>,
        staff_size: Option<f32>,
        measures_per_system: Option<usize>,
        interactive: Option<bool>,
    },
    LoadScore {
        score: Score,
    },
    /// Loads the score of the last `parse_*_report` answer without the host
    /// sending it back. Only an engine session keeps that score.
    LoadParsed,
    /// Replaces the whole score as one undoable step (arranging, and removing
    /// an arrangement).
    ReplaceScore {
        score: Score,
    },
    ExtractPart {
        score: Score,
        part_index: usize,
    },
    ApplyCommand {
        command: Command,
        label: Option<String>,
        /// Answer with only the changed measures where that is safe.
        #[serde(default)]
        patch: bool,
    },
    Undo,
    Redo,
    SerializeCurrent,
    RenderCurrent {
        width: Option<f32>,
        staff_size: Option<f32>,
        measures_per_system: Option<usize>,
        interactive: Option<bool>,
    },
    PlaybackEvents {
        score: Score,
        bpm: Option<u16>,
        loop_region: Option<(usize, usize)>,
    },
    PlaybackPosition {
        elapsed_secs: f64,
        bpm: Option<u16>,
    },
    ParseMidi {
        #[serde(default)]
        data: Vec<u8>,
    },
    SerializeMidi {
        score: Score,
    },
    SerializeMusicxmlReport {
        score: Score,
    },
    SerializeAbcReport {
        score: Score,
    },
    SerializeMidiReport {
        score: Score,
    },
    ParseMusicxmlReport {
        xml: String,
    },
    ParseMidiReport {
        #[serde(default)]
        data: Vec<u8>,
    },
    ParseMxlReport {
        #[serde(default)]
        data: Vec<u8>,
    },
    InspectSoundfont {
        #[serde(default)]
        data: Option<Vec<u8>>,
        #[serde(default)]
        path: Option<String>,
        #[serde(default)]
        max_bytes: Option<u64>,
        provider_version: String,
        bank: Option<u16>,
        program: Option<u16>,
    },
    DecodeSoundfontSample {
        format: String,
        #[serde(default)]
        data: Vec<u8>,
        start_frame: Option<usize>,
        end_frame: Option<usize>,
        sample_rate: u32,
        channels: u8,
    },
    PrepareSoundfontPlayback {
        #[serde(default)]
        data: Option<Vec<u8>>,
        #[serde(default)]
        path: Option<String>,
        #[serde(default)]
        max_bytes: Option<u64>,
        provider_version: String,
        bank: u16,
        program: u16,
        channels: u8,
        events: Vec<acorde_core::PlaybackEvent>,
    },
}

#[derive(Debug, Serialize)]
struct Response {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

fn current_engine(engine: &Option<ScoreEngine>) -> Result<&ScoreEngine, String> {
    engine
        .as_ref()
        .ok_or_else(|| "no score is loaded".to_string())
}

fn render_current_adaptive(
    score: &Score,
    width: f32,
    staff_size: f32,
    requested_measures_per_system: usize,
    interactive: bool,
) -> Result<String, String> {
    let requested = requested_measures_per_system.clamp(1, 16);
    let mut last_width_error = None;
    for measures_per_system in (1..=requested).rev() {
        let options = SvgRenderOptions {
            width,
            staff_size,
            measures_per_system,
            interactive,
        };
        match render_svg(score, &options) {
            Ok(svg) => return Ok(svg),
            Err(error) => {
                let message = error.to_string();
                let recoverable = message
                    .contains("minimum measure widths exceed the available system width")
                    || message.contains("leave no usable measure width");
                if !recoverable {
                    return Err(message);
                }
                last_width_error = Some(message);
            }
        }
    }
    Err(last_width_error.unwrap_or_else(|| "adaptive score rendering failed".into()))
}

fn handle(request: Request, engine: &mut Option<ScoreEngine>) -> Result<serde_json::Value, String> {
    match request {
        Request::ExportPdf {
            score,
            paper,
            landscape,
            margin_mm,
            font_bytes,
            data,
        } => {
            let (font, fallback) = data
                .split_at_checked(font_bytes)
                .ok_or("font data is shorter than font_bytes")?;
            export_pdf(
                &score,
                print_config(&paper, landscape, margin_mm)?,
                font,
                fallback,
            )
        }
        Request::RenderCurrentPages {
            paper,
            landscape,
            margin_mm,
            font_bytes,
            data,
        } => {
            let (font, fallback) = data
                .split_at_checked(font_bytes)
                .ok_or("font data is shorter than font_bytes")?;
            let config = print_config(&paper, landscape, margin_mm)?;
            render_pages(&current_engine(engine)?.score, config, font, fallback)
        }
        Request::ArrangementPresets => {
            serde_json::to_value(accordion_preset_capabilities()).map_err(|error| error.to_string())
        }
        Request::Arrange {
            score,
            preset,
            chords,
            simplify,
        } => arrange(&score, &preset, &chords, simplify),
        Request::AccordionEdition {
            score,
            bass_buttons,
            right_hand_chords,
            right_hand_fingering,
        } => edition(
            &score,
            bass_buttons,
            right_hand_chords,
            right_hand_fingering,
        ),
        Request::InspectEngine => Ok(serde_json::json!({ "ready": true })),
        Request::ParseMusicxml { xml } => {
            let score = parse_musicxml(&xml).map_err(|error| error.to_string())?;
            serde_json::to_value(score).map_err(|error| error.to_string())
        }
        Request::ParseAbcReport { text } => {
            serde_json::to_value(parse_abc_with_report(&text).map_err(|error| error.to_string())?)
                .map_err(|error| error.to_string())
        }
        Request::SerializeMusicxml { score } => serialize_musicxml(&score)
            .map(serde_json::Value::String)
            .map_err(|error| error.to_string()),
        Request::Layout {
            score,
            measures_per_row,
        } => {
            let config = LayoutConfig {
                measures_per_row: measures_per_row.unwrap_or(4),
                ..Default::default()
            };
            serde_json::to_value(compute_layout(&score, &config)).map_err(|error| error.to_string())
        }
        Request::RenderSvg {
            score,
            width,
            staff_size,
            measures_per_system,
            interactive,
        } => {
            let options = SvgRenderOptions {
                width: width.unwrap_or(900.0),
                staff_size: staff_size.unwrap_or(10.0),
                measures_per_system: measures_per_system.unwrap_or(4),
                interactive: interactive.unwrap_or(true),
            };
            render_svg(&score, &options)
                .map(serde_json::Value::String)
                .map_err(|error| error.to_string())
        }
        Request::RenderSvgMetadata {
            score,
            width,
            staff_size,
            measures_per_system,
            interactive,
        } => {
            let options = SvgRenderOptions {
                width: width.unwrap_or(900.0),
                staff_size: staff_size.unwrap_or(10.0),
                measures_per_system: measures_per_system.unwrap_or(4),
                interactive: interactive.unwrap_or(true),
            };
            let layout = compute_layout(
                &score,
                &LayoutConfig {
                    measures_per_row: options.measures_per_system,
                    ..Default::default()
                },
            );
            serde_json::to_value(
                render_svg_metadata(&score, &layout, &options)
                    .map_err(|error| error.to_string())?,
            )
            .map_err(|error| error.to_string())
        }
        Request::SetInstrument {
            score,
            part_index,
            semitones,
        } => serde_json::to_value(set_instrument(score, part_index, semitones)?)
            .map_err(|error| error.to_string()),
        Request::ReplaceScore { .. } => Err("replace_score needs an engine session".to_string()),
        Request::LoadParsed => Err("load_parsed needs an engine session".to_string()),
        Request::LoadScore { score } => {
            let mut next = ScoreEngine::new();
            next.replace_score(score);
            let result = serde_json::to_value(&next.score).map_err(|error| error.to_string())?;
            *engine = Some(next);
            Ok(result)
        }
        Request::ExtractPart { score, part_index } => serde_json::to_value(
            score
                .extract_part(part_index)
                .ok_or_else(|| format!("part {part_index} not found"))?,
        )
        .map_err(|error| error.to_string()),
        Request::ApplyCommand {
            command,
            label,
            patch,
        } => {
            let state = engine
                .as_mut()
                .ok_or_else(|| "no score is loaded".to_string())?;
            let before = (patch && patch::can_patch(&command)).then(|| patch::shape(&state.score));
            let hint = state
                .batch_apply_labeled(vec![command], label.as_deref().unwrap_or("Composer"))
                .map_err(|error| error.to_string())?;
            if let Some(patched) =
                before.and_then(|before| patch::measure_patch(&mut state.score, &hint, &before))
            {
                return patched;
            }
            serde_json::to_value(&state.score).map_err(|error| error.to_string())
        }
        Request::Undo => {
            let state = engine
                .as_mut()
                .ok_or_else(|| "no score is loaded".to_string())?;
            state.undo().map_err(|error| error.to_string())?;
            serde_json::to_value(&state.score).map_err(|error| error.to_string())
        }
        Request::Redo => {
            let state = engine
                .as_mut()
                .ok_or_else(|| "no score is loaded".to_string())?;
            state.redo().map_err(|error| error.to_string())?;
            serde_json::to_value(&state.score).map_err(|error| error.to_string())
        }
        Request::SerializeCurrent => {
            let state = current_engine(engine)?;
            serialize_musicxml(&state.score)
                .map(serde_json::Value::String)
                .map_err(|error| error.to_string())
        }
        Request::RenderCurrent {
            width,
            staff_size,
            measures_per_system,
            interactive,
        } => {
            let state = current_engine(engine)?;
            render_current_adaptive(
                &state.score,
                width.unwrap_or(900.0),
                staff_size.unwrap_or(10.0),
                measures_per_system.unwrap_or(4),
                interactive.unwrap_or(true),
            )
            .map(serde_json::Value::String)
        }
        Request::PlaybackEvents {
            score,
            bpm,
            loop_region,
        } => {
            let mut options = PlaybackOptions::default();
            options.bpm_override = bpm;
            options.loop_region = loop_region;
            serde_json::to_value(to_playback_events(&score, &options))
                .map_err(|error| error.to_string())
        }
        Request::PlaybackPosition { elapsed_secs, bpm } => {
            let state = current_engine(engine)?;
            let mut options = PlaybackOptions::default();
            options.bpm_override = bpm;
            serde_json::to_value(compute_playback_position(
                &state.score,
                &options,
                elapsed_secs,
            ))
            .map_err(|error| error.to_string())
        }
        Request::ParseMidi { data } => {
            let score = parse_midi(&data).map_err(|error| error.to_string())?;
            serde_json::to_value(score).map_err(|error| error.to_string())
        }
        Request::SerializeMidi { score } => serialize_midi(&score)
            .map(|data| serde_json::to_value(data).expect("serialize MIDI bytes"))
            .map_err(|error| error.to_string()),
        Request::SerializeMusicxmlReport { score } => serde_json::to_value(
            serialize_musicxml_with_report(&score).map_err(|error| error.to_string())?,
        )
        .map_err(|error| error.to_string()),
        Request::SerializeAbcReport { score } => serde_json::to_value(
            serialize_abc_with_report(&score).map_err(|error| error.to_string())?,
        )
        .map_err(|error| error.to_string()),
        Request::SerializeMidiReport { score } => serde_json::to_value(
            serialize_midi_with_report(&score).map_err(|error| error.to_string())?,
        )
        .map_err(|error| error.to_string()),
        Request::ParseMusicxmlReport { xml } => serde_json::to_value(
            parse_musicxml_with_report(&xml).map_err(|error| error.to_string())?,
        )
        .map_err(|error| error.to_string()),
        Request::ParseMidiReport { data } => {
            serde_json::to_value(parse_midi_with_report(&data).map_err(|error| error.to_string())?)
                .map_err(|error| error.to_string())
        }
        Request::ParseMxlReport { data } => {
            serde_json::to_value(parse_mxl_with_report(&data).map_err(|error| error.to_string())?)
                .map_err(|error| error.to_string())
        }
        Request::InspectSoundfont {
            data,
            path,
            max_bytes,
            provider_version,
            bank,
            program,
        } => soundfont::inspect(data, path, max_bytes, provider_version, bank, program),
        Request::DecodeSoundfontSample {
            format,
            data,
            start_frame,
            end_frame,
            sample_rate,
            channels,
        } => soundfont::decode_sample(format, data, start_frame, end_frame, sample_rate, channels),
        Request::PrepareSoundfontPlayback {
            data,
            path,
            max_bytes,
            provider_version,
            bank,
            program,
            channels,
            events,
        } => soundfont::prepare_playback(
            data,
            path,
            max_bytes,
            provider_version,
            bank,
            program,
            channels,
            events,
        ),
    }
}

/// A stateful engine session shared by the native stdin/stdout host and the
/// browser (WASM) host. Each request is one JSON object with an `op` tag; each
/// response is one JSON object `{ ok, result?, error? }`.
#[derive(Default)]
pub struct EngineSession {
    engine: Option<ScoreEngine>,
    /// Engines from before each `ReplaceScore`, so undo can cross it.
    replaced: Vec<ScoreEngine>,
    /// Undone replacements, each with the score it was made from.
    undone: Vec<(ScoreEngine, serde_json::Value)>,
    /// The score of the last parsed file, until [`Request::LoadParsed`].
    parsed: Option<serde_json::Value>,
}

/// Replacements that stay undoable.
const MAX_REPLACEMENTS: usize = 20;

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
                    self.replaced.push(previous);
                    if self.replaced.len() > MAX_REPLACEMENTS {
                        self.replaced.remove(0);
                    }
                }
                self.undone.clear();
                self.engine = next;
                Ok(result)
            }
            Request::Undo
                if self.engine.as_ref().is_some_and(|e| !e.commands.can_undo())
                    && !self.replaced.is_empty() =>
            {
                let previous = self.replaced.pop().expect("checked above");
                let from = serde_json::to_value(&previous.score).map_err(|e| e.to_string())?;
                if let Some(current) = self.engine.replace(previous) {
                    self.undone.push((current, from));
                }
                let state = current_engine(&self.engine)?;
                serde_json::to_value(&state.score).map_err(|error| error.to_string())
            }
            Request::Redo
                if self.undone.last().is_some_and(|(_, from)| {
                    self.engine
                        .as_ref()
                        .is_some_and(|e| serde_json::to_value(&e.score).is_ok_and(|v| v == *from))
                }) =>
            {
                let (next, _) = self.undone.pop().expect("checked above");
                if let Some(current) = self.engine.replace(next) {
                    self.replaced.push(current);
                }
                let state = current_engine(&self.engine)?;
                serde_json::to_value(&state.score).map_err(|error| error.to_string())
            }
            request => {
                let loads = matches!(request, Request::LoadScore { .. } | Request::LoadParsed);
                let edits = matches!(request, Request::ApplyCommand { .. });
                let parses = matches!(
                    request,
                    Request::ParseMusicxmlReport { .. }
                        | Request::ParseAbcReport { .. }
                        | Request::ParseMidiReport { .. }
                        | Request::ParseMxlReport { .. }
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
                if parses {
                    self.parsed = result.get("score").cloned();
                }
                if loads {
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

fn attach_bytes(request: Request, bytes: Vec<u8>) -> Result<Request, String> {
    const CONFLICT: &str = "binary payload conflicts with inline data or path";
    match request {
        Request::ParseMidi { data } if data.is_empty() => Ok(Request::ParseMidi { data: bytes }),
        Request::ParseMidiReport { data } if data.is_empty() => {
            Ok(Request::ParseMidiReport { data: bytes })
        }
        Request::RenderCurrentPages {
            paper,
            landscape,
            margin_mm,
            font_bytes,
            data,
        } if data.is_empty() => Ok(Request::RenderCurrentPages {
            paper,
            landscape,
            margin_mm,
            font_bytes,
            data: bytes,
        }),
        Request::ParseMxlReport { data } if data.is_empty() => {
            Ok(Request::ParseMxlReport { data: bytes })
        }
        Request::ExportPdf {
            score,
            paper,
            landscape,
            margin_mm,
            font_bytes,
            data,
        } if data.is_empty() => Ok(Request::ExportPdf {
            score,
            paper,
            landscape,
            margin_mm,
            font_bytes,
            data: bytes,
        }),
        Request::DecodeSoundfontSample {
            format,
            data,
            start_frame,
            end_frame,
            sample_rate,
            channels,
        } if data.is_empty() => Ok(Request::DecodeSoundfontSample {
            format,
            data: bytes,
            start_frame,
            end_frame,
            sample_rate,
            channels,
        }),
        Request::InspectSoundfont {
            data: None,
            path: None,
            max_bytes,
            provider_version,
            bank,
            program,
        } => Ok(Request::InspectSoundfont {
            data: Some(bytes),
            path: None,
            max_bytes,
            provider_version,
            bank,
            program,
        }),
        Request::PrepareSoundfontPlayback {
            data: None,
            path: None,
            max_bytes,
            provider_version,
            bank,
            program,
            channels,
            events,
        } => Ok(Request::PrepareSoundfontPlayback {
            data: Some(bytes),
            path: None,
            max_bytes,
            provider_version,
            bank,
            program,
            channels,
            events,
        }),
        Request::ParseMidi { .. }
        | Request::ParseMidiReport { .. }
        | Request::ParseMxlReport { .. }
        | Request::DecodeSoundfontSample { .. }
        | Request::InspectSoundfont { .. }
        | Request::PrepareSoundfontPlayback { .. } => Err(CONFLICT.into()),
        _ => Err("request does not accept a binary payload".into()),
    }
}
#[cfg(test)]
mod tests;
