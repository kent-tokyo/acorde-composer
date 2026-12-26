//! The requests the engine understands, one per `op`.
use acorde_core::{Command, Score};
use serde::Deserialize;

use crate::import::ImportFormat;

#[derive(Debug, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
pub(crate) enum Request {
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
        /// Refuse chords this instrument size has no buttons for.
        #[serde(default)]
        bass_buttons: Option<u16>,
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
    /// fallback fonts: the first `font_bytes` bytes are the text font, and
    /// `fallback_bytes` gives each fallback's length (empty: the rest is one).
    ExportPdf {
        score: Score,
        paper: String,
        #[serde(default)]
        landscape: bool,
        margin_mm: f32,
        font_bytes: usize,
        #[serde(default)]
        fallback_bytes: Vec<usize>,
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
        fallback_bytes: Vec<usize>,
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
    SerializeMsczReport {
        score: Score,
    },
    SerializeMeiReport {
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
    /// Imports a score from a format Composer does not save back to. See
    /// [`crate::import`].
    ImportScoreReport {
        format: ImportFormat,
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

/// Puts a binary payload sent out of band into the request's `data` field.
pub(crate) fn attach_bytes(request: Request, bytes: Vec<u8>) -> Result<Request, String> {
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
            fallback_bytes,
            data,
        } if data.is_empty() => Ok(Request::RenderCurrentPages {
            paper,
            landscape,
            margin_mm,
            font_bytes,
            fallback_bytes,
            data: bytes,
        }),
        Request::ParseMxlReport { data } if data.is_empty() => {
            Ok(Request::ParseMxlReport { data: bytes })
        }
        Request::ImportScoreReport { format, data } if data.is_empty() => {
            Ok(Request::ImportScoreReport {
                format,
                data: bytes,
            })
        }
        Request::ExportPdf {
            score,
            paper,
            landscape,
            margin_mm,
            font_bytes,
            fallback_bytes,
            data,
        } if data.is_empty() => Ok(Request::ExportPdf {
            score,
            paper,
            landscape,
            margin_mm,
            font_bytes,
            fallback_bytes,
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
        | Request::ImportScoreReport { .. }
        | Request::DecodeSoundfontSample { .. }
        | Request::InspectSoundfont { .. }
        | Request::PrepareSoundfontPlayback { .. } => Err(CONFLICT.into()),
        _ => Err("request does not accept a binary payload".into()),
    }
}
