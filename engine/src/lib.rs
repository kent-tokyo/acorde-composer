#[cfg(test)]
use acorde_core::PlaybackEvent;
use acorde_core::{
    AccordionPresetSelection, Command, PlaybackOptions, Score, ScoreEngine,
    compute_playback_position, to_playback_events,
};
use acorde_core::{accordion_preset_capabilities, arrange_accordion_preset};
use acorde_io::{
    parse_abc_with_report, parse_midi, parse_midi_with_report, parse_musicxml,
    parse_musicxml_with_report, parse_mxl_with_report, serialize_abc_with_report, serialize_midi,
    serialize_midi_with_report, serialize_musicxml, serialize_musicxml_with_report,
};
use acorde_layout::{LayoutConfig, PageOrientation, PaperSize, PrintConfig, compute_layout};
use acorde_pdf::export_print_layout_pdf;
use acorde_render_svg::{
    SvgRenderOptions, engrave_print_pages_with_fallback_fonts, render_svg, render_svg_metadata,
};
#[cfg(test)]
use acorde_soundfont::{
    DecodedSample, SampleAction, SampleDecoder, SampleRegion, SampleRenderer, SoundFontPresetZone,
    render_sample_action, schedule_preset_note_on, schedule_sample_note_on,
};
use acorde_soundfont::{
    decode_sf2_pcm16, decode_sf3_vorbis, load as load_soundfont, load_materialized,
    select_preset_zones,
};
use base64::Engine as _;
use serde::{Deserialize, Serialize};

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

fn print_config(paper: &str, landscape: bool, margin_mm: f32) -> Result<PrintConfig, String> {
    if !(0.0..=50.0).contains(&margin_mm) {
        return Err("margin must be between 0 and 50 mm".into());
    }
    let mut config = PrintConfig::default();
    config.paper_size = match paper {
        "a4" => PaperSize::A4,
        "a3" => PaperSize::Custom {
            width_mm: 297.0,
            height_mm: 420.0,
        },
        "a5" => PaperSize::Custom {
            width_mm: 148.0,
            height_mm: 210.0,
        },
        "letter" => PaperSize::Letter,
        _ => return Err(format!("unsupported paper size: {paper}")),
    };
    if landscape {
        config.orientation = PageOrientation::Landscape;
    }
    config.margin_top_mm = margin_mm;
    config.margin_right_mm = margin_mm;
    config.margin_bottom_mm = margin_mm;
    config.margin_left_mm = margin_mm;
    Ok(config)
}

fn export_pdf(
    score: &Score,
    mut config: PrintConfig,
    font: &[u8],
    fallback: &[u8],
) -> Result<serde_json::Value, String> {
    let fallbacks: &[&[u8]] = if fallback.is_empty() {
        &[]
    } else {
        &[fallback]
    };
    // Acorde rejects a page whose margins cannot hold the title block or the part
    // labels, so narrow margins are widened just enough for them.
    let extra_title_lines = [&score.metadata.title, &score.metadata.movement_title]
        .iter()
        .map(|text| text.lines().count().saturating_sub(1))
        .sum::<usize>() as f32;
    config.margin_top_mm = config.margin_top_mm.max(16.0 + 6.0 * extra_title_lines);
    config.margin_left_mm = config.margin_left_mm.max(8.0);
    let printed = engrave_print_pages_with_fallback_fonts(score, &config, font, fallbacks)
        .map_err(|error| error.to_string())?;
    let pdf = export_print_layout_pdf(&printed.layout, &printed.pages, font)
        .map_err(|error| error.to_string())?;
    let pdf = compress_pdf(&pdf)?;
    Ok(serde_json::json!({
        "pages": printed.pages.len(),
        "pdf_base64": base64::engine::general_purpose::STANDARD.encode(pdf),
    }))
}

/// The PDF backend writes page content uncompressed (about 2 MB a page).
fn compress_pdf(pdf: &[u8]) -> Result<Vec<u8>, String> {
    let mut document = lopdf::Document::load_mem(pdf).map_err(|error| error.to_string())?;
    document.compress();
    let mut output = Vec::new();
    document
        .save_to(&mut output)
        .map_err(|error| error.to_string())?;
    Ok(output)
}

/// Chord-name suffix, the chord kind it names, and the kind a standard-bass
/// (major, minor and seventh buttons only) accompaniment may play instead.
const CHORD_SUFFIXES: &[(&str, &str, &str)] = &[
    ("", "major", "major"),
    ("m", "minor", "minor"),
    ("7", "dominant", "dominant"),
    ("maj7", "major-seventh", "major"),
    ("M7", "major-seventh", "major"),
    ("m7", "minor-seventh", "minor"),
    ("dim", "diminished", "minor"),
    ("dim7", "diminished-seventh", "minor"),
    ("m7b5", "half-diminished", "minor"),
    ("aug", "augmented", "major"),
    ("+", "augmented", "major"),
    ("sus2", "suspended-second", "major"),
    ("sus4", "suspended-fourth", "major"),
    ("add9", "major-add9", "major"),
    ("madd9", "minor-add9", "minor"),
    ("6", "major-sixth", "major"),
    ("m6", "minor-sixth", "minor"),
    ("9", "dominant-ninth", "dominant"),
    ("maj9", "major-ninth", "major"),
    ("m9", "minor-ninth", "minor"),
];

struct ChordName<'a> {
    root: &'a str,
    bass: Option<&'a str>,
    kind: &'static str,
    standard_bass_kind: &'static str,
}

fn is_note_name(name: &str) -> bool {
    let mut letters = name.chars();
    letters
        .next()
        .is_some_and(|step| ('A'..='G').contains(&step))
        && matches!(letters.as_str(), "" | "#" | "b")
}

/// Reads names such as `C`, `F#m7`, `Bbdim` or `C/E`.
fn parse_chord_name(name: &str) -> Option<ChordName<'_>> {
    let (chord, bass) = match name.split_once('/') {
        Some((chord, bass)) => (chord, Some(bass)),
        None => (name, None),
    };
    if bass.is_some_and(|bass| !is_note_name(bass)) {
        return None;
    }
    let root_length = if matches!(chord.as_bytes().get(1), Some(b'#' | b'b')) {
        2
    } else {
        1
    };
    let (root, suffix) = chord.split_at_checked(root_length)?;
    if !is_note_name(root) {
        return None;
    }
    let (_, kind, standard_bass_kind) = CHORD_SUFFIXES.iter().find(|entry| entry.0 == suffix)?;
    Some(ChordName {
        root,
        bass,
        kind,
        standard_bass_kind,
    })
}

/// `chords` holds one entry per measure; names separated by spaces split that
/// measure evenly. Chords the preset cannot play are an error unless
/// `simplify` is set, and every substitution is reported.
fn arrange(
    score: &Score,
    preset: &str,
    chords: &[String],
    simplify: bool,
) -> Result<serde_json::Value, String> {
    let capabilities = accordion_preset_capabilities();
    let description = capabilities
        .presets
        .iter()
        .find(|entry| entry.id == preset)
        .ok_or_else(|| format!("unknown preset: {preset}"))?;
    let standard_bass = !description.requires_free_bass;
    let measures = score
        .parts
        .first()
        .and_then(|part| part.staves.first())
        .map(|staff| &staff.measures);
    let mut positioned = Vec::new();
    let mut simplified = Vec::new();
    let mut unplayable = Vec::new();
    for (measure_index, entry) in chords.iter().enumerate() {
        let names: Vec<&str> = entry.split_whitespace().collect();
        let length: f64 = measures
            .and_then(|measures| measures.get(measure_index))
            .and_then(|measure| measure.voices.first())
            .map_or(0.0, |voice| voice.iter().map(|note| note.beats()).sum());
        for (index, name) in names.iter().enumerate() {
            let chord = parse_chord_name(name)
                .ok_or_else(|| format!("measure {}: unknown chord {name:?}", measure_index + 1))?;
            let playable = if standard_bass {
                chord.standard_bass_kind
            } else if chord.kind == "diminished-seventh" {
                "diminished"
            } else if matches!(
                chord.kind,
                "major-sixth" | "minor-sixth" | "dominant-ninth" | "major-ninth" | "minor-ninth"
            ) {
                chord.standard_bass_kind
            } else {
                chord.kind
            };
            if playable != chord.kind {
                let suffix = CHORD_SUFFIXES
                    .iter()
                    .find(|entry| entry.1 == playable)
                    .map_or("", |entry| entry.0);
                let bass = chord
                    .bass
                    .map(|bass| format!("/{bass}"))
                    .unwrap_or_default();
                let substitute = format!("{}{suffix}{bass}", chord.root);
                if simplify {
                    simplified.push(serde_json::json!({
                        "measure": measure_index + 1, "from": name, "to": substitute,
                    }));
                } else {
                    unplayable.push(format!("measure {}: {name}", measure_index + 1));
                }
            }
            positioned.push(serde_json::json!({
                "measure_index": measure_index,
                "offset_beats": length * index as f64 / names.len() as f64,
                "chord": { "root": chord.root, "kind": playable, "bass": chord.bass, "degrees": [] },
            }));
        }
    }
    if !unplayable.is_empty() {
        return Err(format!(
            "chords-need-simplifying: {}",
            unplayable.join(", ")
        ));
    }
    let selection: AccordionPresetSelection = serde_json::from_value(serde_json::json!({
        "chords": positioned,
        "alternative_chords": null,
        "inversion": null,
        "bass_mode": if description.requires_free_bass { "free-bass" } else { "standard-bass" },
    }))
    .map_err(|error| error.to_string())?;
    let result = arrange_accordion_preset(score, selection, preset);
    let mut value = serde_json::to_value(result).map_err(|error| error.to_string())?;
    value["simplified"] = simplified.into();
    Ok(value)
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
        Request::ArrangementPresets => {
            serde_json::to_value(accordion_preset_capabilities()).map_err(|error| error.to_string())
        }
        Request::Arrange {
            score,
            preset,
            chords,
            simplify,
        } => arrange(&score, &preset, &chords, simplify),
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
        Request::ReplaceScore { .. } => Err("replace_score needs an engine session".to_string()),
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
        Request::ApplyCommand { command, label } => {
            let state = engine
                .as_mut()
                .ok_or_else(|| "no score is loaded".to_string())?;
            state
                .batch_apply_labeled(vec![command], label.as_deref().unwrap_or("Composer"))
                .map_err(|error| error.to_string())?;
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
        } => {
            let data = soundfont_source_bytes(data, path, max_bytes)?;
            let asset =
                load_soundfont(&data, provider_version).map_err(|error| error.to_string())?;
            let (selected, diagnostics) = match (bank, program) {
                (Some(bank), Some(program)) => match asset.preset(bank, program) {
                    Ok(preset) => (Some(preset), Vec::<String>::new()),
                    Err(acorde_soundfont::Error::PresetNotFound { .. }) => {
                        (None, vec![format!("missing-preset:{bank}:{program}")])
                    }
                    Err(error) => return Err(error.to_string()),
                },
                (None, None) => (None, Vec::new()),
                _ => return Err("bank and program must be provided together".into()),
            };
            Ok(serde_json::json!({
                "contract_version": acorde_soundfont::PLAYBACK_CONTRACT_VERSION,
                "format": match asset.format { acorde_soundfont::SoundFontFormat::Sf2 => "sf2", acorde_soundfont::SoundFontFormat::Sf3 => "sf3", _ => return Err("unsupported SoundFont format".into()) },
                "checksum": asset.checksum,
                "provider_version": asset.provider_version,
                "preset_count": asset.presets.len(),
                "presets": asset.presets.iter().take(256).map(|preset| serde_json::json!({ "bank": preset.bank, "program": preset.program, "name": preset.name })).collect::<Vec<_>>(),
                "preset": selected.map(|preset| serde_json::json!({ "bank": preset.bank, "program": preset.program, "name": preset.name })),
                "diagnostics": diagnostics,
            }))
        }
        Request::DecodeSoundfontSample {
            format,
            data,
            start_frame,
            end_frame,
            sample_rate,
            channels,
        } => {
            let sample = match format.as_str() {
                "sf2" => decode_sf2_pcm16(
                    &data,
                    start_frame.unwrap_or(0),
                    end_frame.unwrap_or(usize::MAX),
                    sample_rate,
                    channels,
                ),
                "sf3" => decode_sf3_vorbis(&data, sample_rate, channels),
                _ => return Err("unsupported SoundFont format".into()),
            }
            .map_err(|error| error.to_string())?;
            Ok(
                serde_json::json!({ "sample_rate": sample.sample_rate, "channels": sample.channels, "pcm_i16": sample.pcm_i16 }),
            )
        }
        Request::PrepareSoundfontPlayback {
            data,
            path,
            max_bytes,
            provider_version,
            bank,
            program,
            channels,
            events,
        } => {
            if !(1..=2).contains(&channels) {
                return Err("SoundFont channel count must be 1 or 2".into());
            }
            let data = soundfont_source_bytes(data, path, max_bytes)?;
            let materialized =
                load_materialized(&data, provider_version).map_err(|error| error.to_string())?;
            let snapshot = materialized
                .snapshot_for_preset(bank, program)
                .map_err(|error| error.to_string())?;
            let mut samples = serde_json::Map::new();
            let mut prepared = Vec::new();
            let mut diagnostics: Vec<String> = snapshot
                .diagnostics
                .iter()
                .map(|diagnostic| format!("{diagnostic:?}"))
                .collect();
            for event in events {
                if event.is_metronome {
                    prepared.push(serde_json::to_value(event).map_err(|error| error.to_string())?);
                    continue;
                }
                let zones = select_preset_zones(
                    materialized.zones(),
                    bank,
                    program,
                    event.pitch_midi,
                    event.velocity,
                );
                if zones.is_empty() {
                    diagnostics.push(format!(
                        "missing-zone:{}:{}:{}:{}",
                        bank, program, event.pitch_midi, event.velocity
                    ));
                    prepared.push(serde_json::to_value(event).map_err(|error| error.to_string())?);
                    continue;
                }
                let mut prepared_layer = false;
                for (layer, zone) in zones.into_iter().enumerate() {
                    let region = &zone.region;
                    let metadata = zone.resolved_metadata();
                    let cache_key = format!(
                        "sf:{}:{}:{}:{}:{}",
                        snapshot.checksum,
                        region.sample_id,
                        region.start_frame,
                        region.end_frame,
                        metadata.decode_channels
                    );
                    if !samples.contains_key(&cache_key) {
                        let decoded = match metadata.decode_sample_region(&data) {
                            Ok(decoded) => decoded,
                            Err(error) => {
                                diagnostics
                                    .push(format!("decode-failed:{}:{}", region.sample_id, error));
                                continue;
                            }
                        };
                        let loop_points = decoded.loop_points.map(|points| serde_json::json!({ "start": points.start_frame, "end": points.end_frame }));
                        samples.insert(cache_key.clone(), serde_json::json!({
                            "cacheKey": cache_key,
                            "sampleRate": decoded.sample.sample_rate,
                            "channels": decoded.sample.channels,
                            "pcm": decoded.sample.pcm_i16.into_iter().map(|sample| f32::from(sample) / 32768.0).collect::<Vec<_>>(),
                            "rootMidi": region.root_key,
                            "loopStart": loop_points.as_ref().and_then(|points| points.get("start")).and_then(serde_json::Value::as_u64),
                            "loopEnd": loop_points.as_ref().and_then(|points| points.get("end")).and_then(serde_json::Value::as_u64),
                        }));
                    }
                    let mut prepared_event =
                        serde_json::to_value(&event).map_err(|error| error.to_string())?;
                    let fields = prepared_event
                        .as_object_mut()
                        .ok_or_else(|| "playback event is not an object".to_string())?;
                    fields.insert(
                        "soundfont_sample_key".into(),
                        serde_json::Value::String(cache_key),
                    );
                    fields.insert("soundfont_layer".into(), serde_json::json!(layer));
                    fields.insert(
                        "resolved_zone".into(),
                        serde_json::to_value(zone.resolved_metadata())
                            .map_err(|error| error.to_string())?,
                    );
                    fields.insert("sample_envelope".into(), serde_json::json!({ "attack": region.attack_secs, "decay": region.decay_secs, "sustain": region.sustain_level, "release": region.release_secs }));
                    fields.insert(
                        "sample_gain".into(),
                        serde_json::json!(10f32.powf(-region.attenuation_db / 20.0)),
                    );
                    fields.insert(
                        "sample_tuning_cents".into(),
                        serde_json::json!(region.fine_tune_cents),
                    );
                    prepared.push(prepared_event);
                    prepared_layer = true;
                }
                if !prepared_layer {
                    prepared.push(serde_json::to_value(event).map_err(|error| error.to_string())?);
                }
            }
            Ok(serde_json::json!({
                "snapshot": snapshot,
                "events": prepared,
                "samples": samples,
                "diagnostics": diagnostics,
                "channel_layout": "host-supplied",
            }))
        }
    }
}

/// Resolve SoundFont bytes from exactly one of inline `data` or a host-validated
/// local `path`.  Reading the file here keeps large assets out of the JSONL
/// request, which would otherwise expand every byte into a JSON number.
fn soundfont_source_bytes(
    data: Option<Vec<u8>>,
    path: Option<String>,
    max_bytes: Option<u64>,
) -> Result<Vec<u8>, String> {
    match (data, path) {
        (Some(data), None) => Ok(data),
        #[cfg(not(target_arch = "wasm32"))]
        (None, Some(path)) => read_soundfont_file(&path, max_bytes),
        // Browser hosts have no filesystem; they pass bytes out of band.
        #[cfg(target_arch = "wasm32")]
        (None, Some(_)) => {
            let _ = max_bytes;
            Err("soundfont-path-unsupported".into())
        }
        _ => Err("soundfont-source-invalid: provide exactly one of data or path".into()),
    }
}

#[cfg(not(target_arch = "wasm32"))]
fn read_soundfont_file(path: &str, max_bytes: Option<u64>) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let limit = max_bytes
        .ok_or_else(|| "soundfont-file-limit-missing".to_string())?
        .min(acorde_soundfont::MAX_ASSET_BYTES as u64);
    let file_path = std::path::Path::new(path);
    let extension = file_path
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase);
    if !matches!(extension.as_deref(), Some("sf2") | Some("sf3")) {
        return Err("soundfont-file-unsupported-extension".into());
    }
    let metadata =
        std::fs::metadata(file_path).map_err(|_| "soundfont-file-missing".to_string())?;
    if !metadata.is_file() {
        return Err("soundfont-file-not-file".into());
    }
    if metadata.len() > limit {
        return Err(format!(
            "soundfont-file-too-large:{}:{}",
            metadata.len(),
            limit
        ));
    }
    let file =
        std::fs::File::open(file_path).map_err(|_| "soundfont-file-unreadable".to_string())?;
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    // Re-check while reading in case the file grows after the metadata check.
    file.take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "soundfont-file-unreadable".to_string())?;
    if bytes.len() as u64 > limit {
        return Err(format!(
            "soundfont-file-too-large:{}:{}",
            bytes.len(),
            limit
        ));
    }
    Ok(bytes)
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
                let loads = matches!(request, Request::LoadScore { .. });
                let edits = matches!(request, Request::ApplyCommand { .. });
                let result = handle(request, &mut self.engine)?;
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
mod tests {
    fn options_at_120_bpm() -> PlaybackOptions {
        let mut options = PlaybackOptions::default();
        options.bpm_override = Some(120);
        options
    }

    // `SampleRegion` cannot be built field by field outside Acorde, so tests start
    // from a real region of the CC0 SF2 fixture and overwrite what they assert on.
    fn base_region() -> SampleRegion {
        let data = std::fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../acorde/tests/fixtures/UprightPianoKW-small-20190703.sf2"
        ))
        .expect("real CC0 SF2 fixture");
        let materialized =
            load_materialized(&data, "fixture-provider").expect("real SF2 materializes");
        materialized
            .zones()
            .first()
            .expect("SF2 zone")
            .region
            .clone()
    }

    use super::*;

    const FIXTURE: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Round trip fixture</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>480</divisions><key><fifths>0</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>480</duration><voice>1</voice><type>quarter</type></note>
    <note><rest/><duration>1440</duration><voice>1</voice><type>half</type><dot/></note>
  </measure></part>
</score-partwise>"#;

    const TWO_MEASURE_FIXTURE: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1"><attributes><divisions>480</divisions><key><fifths>0</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>1920</duration><voice>1</voice><type>whole</type></note></measure>
    <measure number="2"><note><pitch><step>G</step><octave>4</octave></pitch><duration>1920</duration><voice>1</voice><type>whole</type></note></measure>
  </part>
</score-partwise>"#;

    const MULTI_VOICE_FIXTURE: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Two voice fixture</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>480</divisions><key><fifths>0</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>480</duration><voice>1</voice><type>quarter</type></note>
    <note><pitch><step>E</step><octave>4</octave></pitch><duration>480</duration><voice>1</voice><type>quarter</type></note>
    <forward><duration>960</duration><voice>1</voice></forward>
    <backup><duration>1920</duration></backup>
    <note><pitch><step>G</step><octave>3</octave></pitch><duration>480</duration><voice>2</voice><type>quarter</type></note>
    <note><rest/><duration>1440</duration><voice>2</voice><type>half</type><dot/></note>
  </measure></part>
</score-partwise>"#;

    const ADVANCED_NOTATION_FIXTURE: &str =
        include_str!("../../qa/fixtures/notation-advanced.musicxml");

    fn soundfont_fixture(ogg: bool) -> Vec<u8> {
        let mut preset = vec![0u8; 38 * 2];
        preset[..6].copy_from_slice(b"Piano\0");
        preset[20..22].copy_from_slice(&0u16.to_le_bytes());
        preset[22..24].copy_from_slice(&0u16.to_le_bytes());
        preset[38..42].copy_from_slice(b"EOP\0");
        let mut phdr = b"phdr".to_vec();
        phdr.extend((preset.len() as u32).to_le_bytes());
        phdr.extend(preset);
        let mut list = b"LIST".to_vec();
        list.extend(((phdr.len() + 4) as u32).to_le_bytes());
        list.extend(b"pdta");
        list.extend(phdr);
        let mut out = b"RIFFxxxxsfbk".to_vec();
        out.extend(list);
        if ogg {
            out.extend(b"data");
            out.extend(4u32.to_le_bytes());
            out.extend(b"OggS");
        }
        out
    }

    #[test]
    fn musicxml_report_round_trip_preserves_score_identity_fields() {
        let parsed = parse_musicxml_with_report(FIXTURE).expect("fixture parses");
        assert!(parsed.diagnostics.is_empty());
        assert_eq!(parsed.score.metadata.title, "Round trip fixture");

        let exported = serialize_musicxml_with_report(&parsed.score).expect("fixture serializes");
        assert!(exported.output.contains("<score-partwise"));
        assert!(exported.output.contains("Round trip fixture"));
        let reparsed =
            parse_musicxml_with_report(&exported.output).expect("serialized XML reparses");
        assert_eq!(reparsed.score.metadata.title, parsed.score.metadata.title);
        assert_eq!(reparsed.score.parts.len(), parsed.score.parts.len());
        assert_eq!(reparsed.score.parts[0].staves[0].measures.len(), 1);
        let original_voice = &parsed.score.parts[0].staves[0].measures[0].voices[0];
        let round_tripped_voice = &reparsed.score.parts[0].staves[0].measures[0].voices[0];
        assert_eq!(round_tripped_voice.len(), original_voice.len());
        assert_eq!(round_tripped_voice[0].pitches, original_voice[0].pitches);
        assert_eq!(round_tripped_voice[0].duration, original_voice[0].duration);
        assert_eq!(round_tripped_voice[1].is_rest, original_voice[1].is_rest);
        assert_eq!(
            round_tripped_voice[1].dot_count,
            original_voice[1].dot_count
        );
    }

    #[test]
    fn abc_report_round_trip_preserves_basic_melody() {
        let source = "X:1\nT:ABC fixture\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\n^C [EG] z D |\n";
        let parsed = parse_abc_with_report(source).expect("ABC fixture parses");
        assert_eq!(parsed.format, "abc");
        assert_eq!(parsed.score.metadata.title, "ABC fixture");
        let original_voice = &parsed.score.parts[0].staves[0].measures[0].voices[0];
        assert_eq!(original_voice.len(), 4);

        let exported = serialize_abc_with_report(&parsed.score).expect("ABC fixture serializes");
        assert_eq!(exported.format, "abc");
        assert!(exported.output.contains("T:ABC fixture\n"));
        let reparsed = parse_abc_with_report(&exported.output).expect("serialized ABC reparses");
        let round_tripped_voice = &reparsed.score.parts[0].staves[0].measures[0].voices[0];
        assert_eq!(round_tripped_voice.len(), original_voice.len());
        assert_eq!(round_tripped_voice[0].pitches, original_voice[0].pitches);
        assert_eq!(round_tripped_voice[0].duration, original_voice[0].duration);
        assert_eq!(round_tripped_voice[1].pitches.len(), 2);
        assert!(round_tripped_voice[2].is_rest);
    }

    #[test]
    fn midi_report_round_trip_returns_a_score_and_diagnostics() {
        let score = parse_musicxml(FIXTURE).expect("fixture parses");
        let exported = serialize_midi_with_report(&score).expect("fixture exports to MIDI");
        assert!(!exported.output.is_empty());
        let reparsed = parse_midi_with_report(&exported.output).expect("MIDI reparses");
        assert!(!reparsed.score.parts.is_empty());
        assert_eq!(reparsed.score.parts[0].staves[0].measures.len(), 1);
        assert!(!reparsed.score.parts[0].staves[0].measures[0].voices[0].is_empty());
    }

    #[test]
    fn playback_fixture_preserves_address_timing_and_measure_position() {
        let score = parse_musicxml(FIXTURE).expect("fixture parses");
        let events = to_playback_events(&score, &options_at_120_bpm());
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].address.as_deref(), Some("0:0:0:0:0"));
        assert_eq!(events[0].time_beats, 0.0);
        assert_eq!(events[0].time_secs, 0.0);
        assert!((events[0].duration_beats - 1.0).abs() < f64::EPSILON);
        assert!((events[0].duration_secs - 0.5).abs() < f64::EPSILON);

        let position = compute_playback_position(&score, &options_at_120_bpm(), 0.75)
            .expect("position exists inside the fixture");
        assert_eq!(position.measure_index, 0);
        assert!(position.beat > 1.0);
    }

    #[test]
    fn playback_fixture_preserves_measure_boundary_timing_and_order() {
        let score = parse_musicxml(TWO_MEASURE_FIXTURE).expect("two measure fixture parses");
        let events = to_playback_events(&score, &options_at_120_bpm());
        assert_eq!(events.len(), 2);
        assert_eq!(events[0].address.as_deref(), Some("0:0:0:0:0"));
        assert_eq!(events[1].address.as_deref(), Some("0:0:1:0:0"));
        assert_eq!(events[0].time_beats, 0.0);
        assert_eq!(events[1].time_beats, 4.0);
        assert_eq!(events[0].time_secs, 0.0);
        assert_eq!(events[1].time_secs, 2.0);
        let position = compute_playback_position(&score, &options_at_120_bpm(), 2.01)
            .expect("position exists just after the second measure boundary");
        assert_eq!(position.measure_index, 1);
        assert!(position.beat > 0.0);
    }

    #[test]
    fn playback_events_cross_json_ipc_boundary() {
        let score = parse_musicxml(TWO_MEASURE_FIXTURE).expect("two measure fixture parses");
        let mut engine = None;
        let value = handle(
            Request::PlaybackEvents {
                score,
                bpm: Some(120),
                loop_region: None,
            },
            &mut engine,
        )
        .expect("PlaybackEvents request succeeds");
        let events = value
            .as_array()
            .expect("PlaybackEvents response is an array");
        assert_eq!(events.len(), 2);
        assert_eq!(events[0]["address"], "0:0:0:0:0");
        assert_eq!(events[1]["address"], "0:0:1:0:0");
        assert_eq!(events[1]["time_beats"], 4.0);
        assert_eq!(events[1]["time_secs"], 2.0);
    }

    #[test]
    fn interchange_reports_cross_json_ipc_boundaries() {
        let mut engine = None;
        let musicxml = handle(
            Request::ParseMusicxmlReport {
                xml: FIXTURE.into(),
            },
            &mut engine,
        )
        .expect("MusicXML report request succeeds");
        assert_eq!(musicxml["format"], "musicxml");
        assert!(
            musicxml["score"]["parts"]
                .as_array()
                .is_some_and(|parts| !parts.is_empty())
        );

        let abc = handle(
            Request::ParseAbcReport {
                text: "X:1\nT:IPC ABC\nM:4/4\nL:1/4\nK:C\nC D E F |\n".into(),
            },
            &mut engine,
        )
        .expect("ABC report request succeeds");
        assert_eq!(abc["format"], "abc");
        assert_eq!(abc["score"]["metadata"]["title"], "IPC ABC");

        let score = parse_musicxml(FIXTURE).expect("fixture parses");
        let midi = handle(Request::SerializeMidiReport { score }, &mut engine)
            .expect("MIDI report request succeeds");
        assert_eq!(midi["format"], "midi");
        assert!(
            midi["output"]
                .as_array()
                .is_some_and(|bytes| !bytes.is_empty())
        );
    }

    fn temp_soundfont_path(name: &str, bytes: &[u8]) -> std::path::PathBuf {
        let dir =
            std::env::temp_dir().join(format!("acorde-composer-sf-{}-{name}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("temp dir");
        let path = dir.join(name);
        std::fs::write(&path, bytes).expect("write SoundFont fixture");
        path
    }

    fn inspect_path(
        path: &std::path::Path,
        max_bytes: Option<u64>,
    ) -> Result<serde_json::Value, String> {
        let mut engine = None;
        handle(
            Request::InspectSoundfont {
                data: None,
                path: Some(path.to_string_lossy().into_owned()),
                max_bytes,
                provider_version: "test-provider".into(),
                bank: Some(0),
                program: Some(0),
            },
            &mut engine,
        )
    }

    #[test]
    fn soundfont_file_path_matches_inline_metadata() {
        let bytes = soundfont_fixture(false);
        let path = temp_soundfont_path("piano.sf2", &bytes);
        let value = inspect_path(&path, Some(1024 * 1024)).expect("path inspect succeeds");
        assert_eq!(value["format"], "sf2");
        assert_eq!(value["preset"]["name"], "Piano");
        let mut engine = None;
        let inline = handle(
            Request::InspectSoundfont {
                data: Some(bytes),
                path: None,
                max_bytes: None,
                provider_version: "test-provider".into(),
                bank: Some(0),
                program: Some(0),
            },
            &mut engine,
        )
        .expect("inline inspect succeeds");
        assert_eq!(value["checksum"], inline["checksum"]);
    }

    #[test]
    fn soundfont_file_path_reports_structured_errors() {
        let bytes = soundfont_fixture(false);
        let path = temp_soundfont_path("limit.sf2", &bytes);
        let too_large = inspect_path(&path, Some(8)).expect_err("limit enforced");
        assert_eq!(
            too_large,
            format!("soundfont-file-too-large:{}:8", bytes.len())
        );
        assert_eq!(
            inspect_path(&path, None).expect_err("limit required"),
            "soundfont-file-limit-missing"
        );
        let missing = path.with_file_name("missing.sf2");
        assert_eq!(
            inspect_path(&missing, Some(1024)).expect_err("missing"),
            "soundfont-file-missing"
        );
        let wav = temp_soundfont_path("piano.wav", &bytes);
        assert_eq!(
            inspect_path(&wav, Some(1024 * 1024)).expect_err("extension"),
            "soundfont-file-unsupported-extension"
        );
        let dir = temp_soundfont_path("dir.sf2.keep", b"").with_file_name("folder.sf2");
        std::fs::create_dir_all(&dir).expect("dir");
        assert_eq!(
            inspect_path(&dir, Some(1024)).expect_err("not file"),
            "soundfont-file-not-file"
        );
        let malformed = temp_soundfont_path("bad.sf3", b"not a soundfont");
        assert!(inspect_path(&malformed, Some(1024)).is_err());
    }

    #[test]
    fn soundfont_source_requires_exactly_one_input() {
        let mut engine = None;
        let error = handle(
            Request::InspectSoundfont {
                data: Some(soundfont_fixture(false)),
                path: Some("/tmp/piano.sf2".into()),
                max_bytes: Some(1024),
                provider_version: "test-provider".into(),
                bank: None,
                program: None,
            },
            &mut engine,
        )
        .expect_err("ambiguous source rejected");
        assert!(error.starts_with("soundfont-source-invalid"));
    }

    #[test]
    fn soundfont_file_path_loads_asset_too_large_for_inline_json() {
        // 10 MiB padding chunk: as an inline JSON byte array this request would
        // be ~20+ MiB of zeros and commas, and far larger for real sample data.
        let mut bytes = soundfont_fixture(false);
        let padding = 10 * 1024 * 1024;
        bytes.extend(b"JUNK");
        bytes.extend((padding as u32).to_le_bytes());
        bytes.extend(std::iter::repeat_n(0xA5u8, padding));
        let path = temp_soundfont_path("large.sf2", &bytes);
        let value =
            inspect_path(&path, Some(64 * 1024 * 1024)).expect("large path inspect succeeds");
        assert_eq!(value["preset"]["name"], "Piano");
        let inline_json = serde_json::to_string(&bytes).expect("json");
        assert!(inline_json.len() > 25 * 1024 * 1024);
    }

    #[test]
    fn soundfont_path_request_is_small_on_the_json_wire() {
        // A 9.5 MiB asset as an inline byte array exceeds 25 MiB of JSON; the
        // path form stays a few hundred bytes regardless of asset size.
        let request = serde_json::json!({ "op": "inspect_soundfont", "path": "/assets/UprightPianoKW.sf2", "max_bytes": 67108864u64, "provider_version": "acorde-soundfont/2.0.0" });
        let wire = serde_json::to_string(&request).expect("json");
        assert!(wire.len() < 256);
        let inline = serde_json::to_string(&vec![255u8; 9_500_000]).expect("json");
        assert!(inline.len() > 25 * 1024 * 1024);
        let parsed: Request = serde_json::from_str(&wire).expect("path request parses");
        assert!(matches!(
            parsed,
            Request::InspectSoundfont {
                data: None,
                path: Some(_),
                ..
            }
        ));
    }

    #[test]
    fn soundfont_metadata_crosses_json_ipc_boundary() {
        let mut engine = None;
        let value = handle(
            Request::InspectSoundfont {
                data: Some(soundfont_fixture(false)),
                path: None,
                max_bytes: None,
                provider_version: "test-provider".into(),
                bank: Some(0),
                program: Some(0),
            },
            &mut engine,
        )
        .expect("SoundFont metadata request succeeds");
        assert_eq!(value["contract_version"], 1);
        assert_eq!(value["format"], "sf2");
        assert_eq!(value["provider_version"], "test-provider");
        assert_eq!(value["preset"]["name"], "Piano");
        assert_eq!(value["preset_count"], 1);
        assert!(
            value["diagnostics"]
                .as_array()
                .is_some_and(|items| items.is_empty())
        );
    }

    #[test]
    fn soundfont_missing_preset_is_a_diagnostic_not_an_ipc_failure() {
        let mut engine = None;
        let value = handle(
            Request::InspectSoundfont {
                data: Some(soundfont_fixture(false)),
                path: None,
                max_bytes: None,
                provider_version: "test-provider".into(),
                bank: Some(0),
                program: Some(99),
            },
            &mut engine,
        )
        .expect("missing preset remains a valid metadata response");
        assert!(value["preset"].is_null());
        assert_eq!(value["diagnostics"][0], "missing-preset:0:99");
    }

    #[test]
    fn soundfont_decoder_action_renderer_boundary_preserves_fixture_event() {
        #[derive(Debug)]
        struct FixtureError;
        impl std::fmt::Display for FixtureError {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("fixture error")
            }
        }
        impl std::error::Error for FixtureError {}
        struct FixtureDecoder;
        impl SampleDecoder for FixtureDecoder {
            type Error = FixtureError;
            fn decode(&self, _region: &SampleRegion) -> Result<DecodedSample, Self::Error> {
                DecodedSample::new(44_100, 1, vec![0, 8_192, -8_192, 0]).map_err(|_| FixtureError)
            }
        }
        struct FixtureRenderer {
            rendered: Vec<(u64, Option<String>, usize)>,
        }
        impl SampleRenderer for FixtureRenderer {
            type Error = FixtureError;
            fn render(
                &mut self,
                sample: &DecodedSample,
                action: &SampleAction,
            ) -> Result<(), Self::Error> {
                if let SampleAction::Start {
                    voice_id, event, ..
                } = action
                {
                    self.rendered
                        .push((*voice_id, event.address.clone(), sample.pcm_i16.len()));
                }
                Ok(())
            }
        }
        let region = {
            let mut value = base_region();
            value.sample_id = 7;
            value.start_frame = 0;
            value.end_frame = 4;
            value.key_min = 60;
            value.key_max = 60;
            value.velocity_min = 1;
            value.velocity_max = 127;
            value.root_key = 60;
            value.fine_tune_cents = 0;
            value.attenuation_db = 0.0;
            value.sample_rate = 44_100;
            value.compression = acorde_soundfont::SampleCompression::Pcm16;
            value.loop_points = None;
            value.attack_secs = 0.0;
            value.decay_secs = 0.0;
            value.sustain_level = 1.0;
            value.release_secs = 0.1;
            value
        };
        let event = {
            let mut value = PlaybackEvent::default();
            value.address = Some("0:0:0:0:0".into());
            value.source = None;
            value.source_voice_number = None;
            value.time_beats = 0.0;
            value.time_secs = 0.0;
            value.pitch_midi = 60;
            value.pitch_midi_cents = 0;
            value.pitch_bend_curve = Vec::new();
            value.post_note_pause_beats = 0.0;
            value.articulations = Vec::new();
            value.chord_symbol = None;
            value.guitar_technique = None;
            value.velocity = 100;
            value.duration_beats = 1.0;
            value.duration_secs = 0.5;
            value.pedal = false;
            value.part_index = 0;
            value.channel = 0;
            value.program = 0;
            value.instrument_id = None;
            value.is_metronome = false;
            value
        };
        let action =
            schedule_sample_note_on(3, event, &region, 1.0).expect("fixture region schedules");
        let sample = FixtureDecoder
            .decode(&region)
            .expect("fixture decoder returns bounded PCM");
        let mut renderer = FixtureRenderer {
            rendered: Vec::new(),
        };
        renderer
            .render(&sample, &action)
            .expect("fixture renderer accepts provider action");
        assert_eq!(renderer.rendered, vec![(3, Some("0:0:0:0:0".into()), 4)]);
    }

    #[test]
    fn acorde_v1_1_0_preset_zone_mapping_preserves_playback_address() {
        let region = {
            let mut value = base_region();
            value.sample_id = 11;
            value.start_frame = 0;
            value.end_frame = 4;
            value.key_min = 60;
            value.key_max = 72;
            value.velocity_min = 1;
            value.velocity_max = 127;
            value.root_key = 60;
            value.fine_tune_cents = 0;
            value.attenuation_db = 0.0;
            value.sample_rate = 44_100;
            value.compression = acorde_soundfont::SampleCompression::Pcm16;
            value.loop_points = None;
            value.attack_secs = 0.0;
            value.decay_secs = 0.0;
            value.sustain_level = 1.0;
            value.release_secs = 0.1;
            value
        };
        let zone = SoundFontPresetZone::new(0, 0, region).expect("valid preset zone");
        let event = {
            let mut value = PlaybackEvent::default();
            value.address = Some("0:0:1:1:0".into());
            value.source = None;
            value.source_voice_number = None;
            value.time_beats = 0.0;
            value.time_secs = 0.0;
            value.pitch_midi = 64;
            value.pitch_midi_cents = 0;
            value.pitch_bend_curve = Vec::new();
            value.post_note_pause_beats = 0.0;
            value.articulations = Vec::new();
            value.chord_symbol = None;
            value.guitar_technique = None;
            value.velocity = 96;
            value.duration_beats = 1.0;
            value.duration_secs = 0.5;
            value.pedal = false;
            value.part_index = 0;
            value.channel = 0;
            value.program = 0;
            value.instrument_id = None;
            value.is_metronome = false;
            value
        };
        let action =
            schedule_preset_note_on(7, event, &[zone], 0, 0, 1.0).expect("preset zone schedules");
        match action {
            SampleAction::Start {
                voice_id,
                sample_id,
                event,
                ..
            } => {
                assert_eq!(voice_id, 7);
                assert_eq!(sample_id, 11);
                assert_eq!(event.address.as_deref(), Some("0:0:1:1:0"));
            }
            _ => panic!("expected start action"),
        }
    }

    #[test]
    fn acorde_v1_0_7_decodes_and_renders_sf2_pcm_fixture() {
        let mut sf2 = b"RIFFxxxxsfbk".to_vec();
        sf2.extend(b"LIST".as_slice());
        sf2.extend(20u32.to_le_bytes());
        sf2.extend(b"sdta".as_slice());
        sf2.extend(b"smpl".as_slice());
        sf2.extend(8u32.to_le_bytes());
        for value in [1000i16, -1000, 2000, -2000] {
            sf2.extend(value.to_le_bytes());
        }
        let sample = decode_sf2_pcm16(&sf2, 0, 4, 2, 1).expect("acorde decodes SF2 PCM");
        let region = {
            let mut value = base_region();
            value.sample_id = 9;
            value.start_frame = 0;
            value.end_frame = 4;
            value.key_min = 60;
            value.key_max = 60;
            value.velocity_min = 1;
            value.velocity_max = 127;
            value.root_key = 60;
            value.fine_tune_cents = 0;
            value.attenuation_db = 0.0;
            value.sample_rate = 2;
            value.compression = acorde_soundfont::SampleCompression::Pcm16;
            value.loop_points = None;
            value.attack_secs = 0.0;
            value.decay_secs = 0.0;
            value.sustain_level = 1.0;
            value.release_secs = 0.0;
            value
        };
        let event = {
            let mut value = PlaybackEvent::default();
            value.address = Some("0:0:0:1:0".into());
            value.source = None;
            value.source_voice_number = None;
            value.time_beats = 0.0;
            value.time_secs = 0.0;
            value.pitch_midi = 60;
            value.pitch_midi_cents = 0;
            value.pitch_bend_curve = Vec::new();
            value.post_note_pause_beats = 0.0;
            value.articulations = Vec::new();
            value.chord_symbol = None;
            value.guitar_technique = None;
            value.velocity = 127;
            value.duration_beats = 1.0;
            value.duration_secs = 1.0;
            value.pedal = false;
            value.part_index = 0;
            value.channel = 0;
            value.program = 0;
            value.instrument_id = None;
            value.is_metronome = false;
            value
        };
        let action = schedule_sample_note_on(4, event, &region, 1.0)
            .expect("acorde schedules sample action");
        let rendered =
            render_sample_action(&sample, &action, 2).expect("acorde renders sample action");
        assert_eq!(rendered, vec![1000, -1000]);
    }

    #[test]
    fn soundfont_decode_request_crosses_engine_json_boundary() {
        let mut sf2 = b"RIFFxxxxsfbk".to_vec();
        sf2.extend(b"LIST".as_slice());
        sf2.extend(16u32.to_le_bytes());
        sf2.extend(b"sdta".as_slice());
        sf2.extend(b"smpl".as_slice());
        sf2.extend(4u32.to_le_bytes());
        for value in [123i16, -456] {
            sf2.extend(value.to_le_bytes());
        }
        let mut engine = None;
        let value = handle(
            Request::DecodeSoundfontSample {
                format: "sf2".into(),
                data: sf2,
                start_frame: Some(0),
                end_frame: Some(2),
                sample_rate: 2,
                channels: 1,
            },
            &mut engine,
        )
        .expect("decode request succeeds");
        assert_eq!(value["sample_rate"], 2);
        assert_eq!(value["channels"], 1);
        assert_eq!(value["pcm_i16"], serde_json::json!([123, -456]));
    }

    #[test]
    fn soundfont_sf3_decode_request_crosses_engine_json_boundary() {
        let value = handle(
            Request::DecodeSoundfontSample {
                format: "sf3".into(),
                data: include_bytes!("../../acorde/tests/fixtures/synthetic.sf3").to_vec(),
                start_frame: None,
                end_frame: None,
                sample_rate: 8_000,
                channels: 2,
            },
            &mut None,
        )
        .expect("SF3 decode request succeeds");
        assert_eq!(value["sample_rate"], 8_000);
        assert_eq!(value["channels"], 2);
        assert!(
            value["pcm_i16"]
                .as_array()
                .is_some_and(|samples| !samples.is_empty())
        );
    }

    fn soundfont_playback_event(key: u8, velocity: u8) -> PlaybackEvent {
        {
            let mut value = PlaybackEvent::default();
            value.address = Some("0:0:0:0:0".into());
            value.source = None;
            value.source_voice_number = Some(1);
            value.time_beats = 0.0;
            value.time_secs = 0.0;
            value.pitch_midi = key;
            value.pitch_midi_cents = 0;
            value.pitch_bend_curve = Vec::new();
            value.post_note_pause_beats = 0.0;
            value.articulations = Vec::new();
            value.chord_symbol = None;
            value.guitar_technique = None;
            value.velocity = velocity;
            value.duration_beats = 1.0;
            value.duration_secs = 0.5;
            value.pedal = false;
            value.part_index = 0;
            value.channel = 0;
            value.program = 0;
            value.instrument_id = None;
            value.is_metronome = false;
            value
        }
    }

    #[test]
    fn materialized_sf2_prepares_real_pcm_for_the_web_audio_boundary() {
        let data = std::fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../acorde/tests/fixtures/UprightPianoKW-small-20190703.sf2"
        ))
        .expect("real CC0 SF2 fixture");
        let materialized =
            load_materialized(&data, "fixture-provider").expect("real SF2 materializes");
        let preset = materialized.asset.presets.first().expect("SF2 preset");
        let zone = materialized
            .zones()
            .iter()
            .find(|zone| zone.bank == preset.bank && zone.program == preset.program)
            .expect("SF2 zone");
        let key = zone.region.key_min;
        let velocity = zone.region.velocity_min.max(1);
        let value = handle(
            Request::PrepareSoundfontPlayback {
                data: Some(data),
                path: None,
                max_bytes: None,
                provider_version: "fixture-provider".into(),
                bank: preset.bank,
                program: preset.program,
                channels: 1,
                events: vec![soundfont_playback_event(key, velocity)],
            },
            &mut None,
        )
        .expect("SF2 playback prep");
        assert_eq!(value["snapshot"]["format"], "Sf2");
        assert!(
            value["events"]
                .as_array()
                .is_some_and(|events| !events.is_empty())
        );
        assert!(
            value["events"][0]["soundfont_sample_key"]
                .as_str()
                .is_some()
        );
        assert!(
            value["samples"]
                .as_object()
                .is_some_and(|samples| samples.values().any(|sample| sample["pcm"]
                    .as_array()
                    .is_some_and(|pcm| pcm
                        .iter()
                        .any(|value| value.as_f64().is_some_and(|sample| sample != 0.0)))))
        );
    }

    #[test]
    fn materialized_sf3_prepares_real_pcm_with_explicit_host_channel_layout() {
        let data = std::fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../acorde/tests/fixtures/FluidR3Mono_GM.sf3"
        ))
        .expect("real SF3 fixture");
        let materialized =
            load_materialized(&data, "fixture-provider").expect("real SF3 materializes");
        let zone = materialized.zones().first().expect("SF3 zone");
        let value = handle(
            Request::PrepareSoundfontPlayback {
                data: Some(data),
                path: None,
                max_bytes: None,
                provider_version: "fixture-provider".into(),
                bank: zone.bank,
                program: zone.program,
                channels: 1,
                events: vec![soundfont_playback_event(
                    zone.region.key_min,
                    zone.region.velocity_min.max(1),
                )],
            },
            &mut None,
        )
        .expect("SF3 playback prep");
        assert_eq!(value["snapshot"]["format"], "Sf3");
        assert_eq!(value["channel_layout"], "host-supplied");
        assert!(
            value["events"]
                .as_array()
                .is_some_and(|events| !events.is_empty())
        );
        assert!(
            value["events"][0]["soundfont_sample_key"]
                .as_str()
                .is_some()
        );
        assert!(
            value["samples"]
                .as_object()
                .is_some_and(|samples| samples.values().any(|sample| sample["pcm"]
                    .as_array()
                    .is_some_and(|pcm| pcm
                        .iter()
                        .any(|value| value.as_f64().is_some_and(|sample| sample != 0.0)))))
        );
    }

    #[test]
    fn svg_render_and_metadata_preserve_geometry_and_accessible_text() {
        let score = parse_musicxml(FIXTURE).expect("fixture parses");
        let svg = render_svg(
            &score,
            &SvgRenderOptions {
                width: 900.0,
                ..Default::default()
            },
        )
        .expect("SVG renders");
        assert!(svg.starts_with("<svg"));
        assert!(svg.contains("width=\"900"));
        assert!(svg.contains("viewBox=\""));
        assert!(svg.contains("data-acorde-kind=\"note\""));

        let layout = compute_layout(&score, &LayoutConfig::default());
        let metadata = render_svg_metadata(
            &score,
            &layout,
            &SvgRenderOptions {
                width: 900.0,
                ..Default::default()
            },
        )
        .expect("SVG metadata renders");
        assert_eq!(metadata.note_count, 2);
        assert_eq!(metadata.measure_count, 1);
        assert!(!metadata.accessible_text.is_empty());
    }

    #[test]
    fn notation_commands_cross_json_ipc_boundary() {
        let score = parse_musicxml(FIXTURE).expect("fixture parses");
        let mut engine = None;
        handle(Request::LoadScore { score }, &mut engine).expect("score loads");
        let command: Command = serde_json::from_value(serde_json::json!({
            "type": "set_dynamic",
            "part_index": 0,
            "staff_index": 0,
            "measure_index": 0,
            "voice": 0,
            "note_index": 0,
            "dynamic": "Mf"
        }))
        .expect("Composer command schema matches acorde");
        let value = handle(
            Request::ApplyCommand {
                command,
                label: Some("SetDynamic".into()),
            },
            &mut engine,
        )
        .expect("command applies");
        assert_eq!(
            value["parts"][0]["staves"][0]["measures"][0]["voices"][0][0]["dynamic"],
            "Mf"
        );

        let clear_repeat: Command = serde_json::from_value(serde_json::json!({
            "type": "set_barline",
            "measure_index": 0,
            "side": "left",
            "barline": "Normal"
        }))
        .expect("Composer repeat-clear schema matches acorde");
        handle(
            Request::ApplyCommand {
                command: clear_repeat,
                label: Some("ClearBarline".into()),
            },
            &mut engine,
        )
        .expect("repeat clear command applies");

        let clear_ottava: Command = serde_json::from_value(serde_json::json!({
            "type": "set_ottava",
            "part_index": 0,
            "staff_index": 0,
            "measure_index": 0,
            "voice": 0,
            "note_index": 0,
            "ottava_start": null,
            "ottava_end": false
        }))
        .expect("Composer ottava-clear schema matches acorde");
        handle(
            Request::ApplyCommand {
                command: clear_ottava,
                label: Some("ClearOttava".into()),
            },
            &mut engine,
        )
        .expect("ottava clear command applies");
    }

    #[test]
    fn multi_voice_fixture_preserves_voice_structure_and_roundtrip() {
        let parsed =
            parse_musicxml_with_report(MULTI_VOICE_FIXTURE).expect("multi voice fixture parses");
        assert!(parsed.diagnostics.is_empty());
        let measure = &parsed.score.parts[0].staves[0].measures[0];
        assert!(measure.voices.len() >= 2);
        assert!(measure.voices[0].len() >= 2);
        assert!(measure.voices.iter().skip(1).any(|voice| !voice.is_empty()));

        let exported =
            serialize_musicxml_with_report(&parsed.score).expect("multi voice fixture serializes");
        assert!(exported.output.contains("<backup>"));
        assert!(exported.output.contains("<voice>1</voice>"));
        assert!(exported.output.contains("<voice>2</voice>"));
        let reparsed = parse_musicxml_with_report(&exported.output)
            .expect("serialized multi voice XML reparses");
        let round_tripped = &reparsed.score.parts[0].staves[0].measures[0];
        assert_eq!(round_tripped.voices.len(), measure.voices.len());
        assert!(
            round_tripped
                .voices
                .iter()
                .skip(1)
                .flatten()
                .any(|item| item.is_rest)
        );
    }

    #[test]
    fn multi_voice_fixture_preserves_playback_addresses() {
        let parsed =
            parse_musicxml_with_report(MULTI_VOICE_FIXTURE).expect("multi voice fixture parses");
        let events = to_playback_events(&parsed.score, &PlaybackOptions::default());
        assert!(events.iter().any(|event| {
            event
                .address
                .as_deref()
                .is_some_and(|address| address.split(':').nth(3).is_some_and(|voice| voice != "0"))
        }));
    }

    #[test]
    fn multi_voice_edit_keeps_source_voice_numbers_timing_and_playback_identity() {
        let parsed =
            parse_musicxml_with_report(MULTI_VOICE_FIXTURE).expect("multi voice fixture parses");
        let mut engine = None;
        handle(
            Request::LoadScore {
                score: parsed.score,
            },
            &mut engine,
        )
        .expect("multi voice score loads");
        let add_note: Command = serde_json::from_value(serde_json::json!({
            "type": "add_note", "part_index": 0, "staff_index": 0, "measure_index": 0,
            "voice": 1, "position": 1, "pitch": { "step": "D", "octave": 3, "alter": 0 },
            "duration": "Quarter", "dot_count": 0, "is_rest": false, "tuplet": null
        }))
        .expect("voice two add-note command deserializes");
        handle(
            Request::ApplyCommand {
                command: add_note,
                label: Some("AddNote".into()),
            },
            &mut engine,
        )
        .expect("voice two note inserts");
        let exported =
            handle(Request::SerializeCurrent, &mut engine).expect("edited score serializes");
        let xml = exported.as_str().expect("MusicXML string");
        assert!(xml.contains("<voice>1</voice>"));
        assert!(xml.contains("<voice>2</voice>"));
        assert!(xml.contains("<backup>"));
        let reparsed = parse_musicxml_with_report(xml).expect("edited MusicXML reparses");
        let measure = &reparsed.score.parts[0].staves[0].measures[0];
        assert_eq!(measure.source_voice_numbers[0], Some(1));
        assert_eq!(measure.source_voice_numbers[1], Some(2));
        let events = to_playback_events(&reparsed.score, &PlaybackOptions::default());
        assert!(events.iter().any(|event| {
            event.source_voice_number == Some(2)
                && event
                    .source
                    .as_ref()
                    .is_some_and(|source| source.voice == 1)
        }));
    }

    #[test]
    fn advanced_notation_commands_roundtrip_glissando_and_cross_staff() {
        let parsed =
            parse_musicxml_with_report(ADVANCED_NOTATION_FIXTURE).expect("advanced fixture parses");
        assert!(parsed.diagnostics.is_empty());
        assert_eq!(parsed.score.parts[0].staves.len(), 1);
        assert_eq!(
            parsed.score.parts[0].staves[0].measures[0].voices[1][0]
                .cross_staff
                .as_ref()
                .map(|value| value.target_staff),
            Some(1)
        );
        let mut engine = None;
        handle(
            Request::LoadScore {
                score: parsed.score.clone(),
            },
            &mut engine,
        )
        .expect("advanced score loads");
        let glissando: Command = serde_json::from_value(serde_json::json!({
            "type": "set_glissando", "part_index": 0, "staff_index": 0, "measure_index": 0,
            "voice": 0, "note_index": 0, "start": true, "end": false
        }))
        .expect("glissando command deserializes");
        handle(
            Request::ApplyCommand {
                command: glissando,
                label: Some("SetGlissando".into()),
            },
            &mut engine,
        )
        .expect("glissando applies");
        let exported = handle(Request::SerializeCurrent, &mut engine)
            .expect("edited advanced score serializes");
        let xml = exported.as_str().expect("serialized MusicXML string");
        assert!(xml.contains("<glissando"));
        assert!(xml.contains("<staff>2</staff>"));
        let reparsed = parse_musicxml_with_report(xml).expect("advanced XML reparses");
        let notes: Vec<_> = reparsed
            .score
            .parts
            .iter()
            .flat_map(|part| part.staves.iter())
            .flat_map(|staff| staff.measures.iter())
            .flat_map(|measure| measure.voices.iter())
            .flat_map(|voice| voice.iter())
            .collect();
        assert!(notes.iter().any(|note| note.glissando_start));
        assert!(
            notes
                .iter()
                .any(|note| note.cross_staff.as_ref().map(|value| value.target_staff) == Some(1))
        );
    }

    #[test]
    fn typed_spanner_update_remove_and_undo_cross_the_composer_engine_boundary() {
        let parsed = parse_musicxml_with_report(ADVANCED_NOTATION_FIXTURE)
            .expect("typed spanner fixture parses");
        let mut updated = parsed
            .score
            .spanners
            .first()
            .expect("fixture has a typed spanner")
            .clone();
        updated.text = Some("port.".into());
        updated.line_type = Some("wavy".into());
        let mut engine = None;
        handle(
            Request::LoadScore {
                score: parsed.score,
            },
            &mut engine,
        )
        .expect("typed spanner score loads");
        let update: Command = serde_json::from_value(
            serde_json::json!({ "type": "update_spanner", "spanner": updated }),
        )
        .expect("update spanner command deserializes");
        handle(
            Request::ApplyCommand {
                command: update,
                label: Some("UpdateSpanner".into()),
            },
            &mut engine,
        )
        .expect("spanner update applies");
        let updated_xml =
            handle(Request::SerializeCurrent, &mut engine).expect("updated spanner serializes");
        assert!(
            updated_xml
                .as_str()
                .is_some_and(|xml| xml.contains("port.") && xml.contains("line-type=\"wavy\""))
        );
        handle(Request::Undo, &mut engine).expect("spanner update undoes");
        let restored_xml =
            handle(Request::SerializeCurrent, &mut engine).expect("restored spanner serializes");
        assert!(
            restored_xml
                .as_str()
                .is_some_and(|xml| xml.contains("gliss.") && !xml.contains("port."))
        );
        handle(Request::Redo, &mut engine).expect("spanner update redoes");
        let remove: Command = serde_json::from_value(
            serde_json::json!({ "type": "remove_spanner", "id": updated.id }),
        )
        .expect("remove spanner command deserializes");
        let removed = handle(
            Request::ApplyCommand {
                command: remove,
                label: Some("RemoveSpanner".into()),
            },
            &mut engine,
        )
        .expect("spanner removal applies");
        assert!(removed["spanners"].as_array().is_some_and(Vec::is_empty));
        let restored = handle(Request::Undo, &mut engine).expect("spanner removal undoes");
        assert!(
            restored["spanners"]
                .as_array()
                .is_some_and(|spanners| spanners.len() == 1 && spanners[0]["text"] == "port.")
        );
        let reloaded = handle(Request::SerializeCurrent, &mut engine)
            .expect("restored updated spanner serializes");
        assert!(
            reloaded
                .as_str()
                .is_some_and(|xml| xml.contains("port.") && xml.contains("<glissando"))
        );
    }

    #[test]
    fn advanced_notation_svg_contains_glissando_and_accessible_geometry() {
        let parsed =
            parse_musicxml(ADVANCED_NOTATION_FIXTURE).expect("advanced fixture parses for SVG");
        let svg = render_svg(
            &parsed,
            &SvgRenderOptions {
                width: 1200.0,
                ..Default::default()
            },
        )
        .expect("advanced SVG renders");
        assert!(svg.contains("acorde-glissando"));
        assert!(svg.contains("data-acorde-kind=\"note\""));
        assert!(svg.contains("viewBox=\""));
        let layout = compute_layout(&parsed, &LayoutConfig::default());
        let metadata = render_svg_metadata(
            &parsed,
            &layout,
            &SvgRenderOptions {
                width: 1200.0,
                ..Default::default()
            },
        )
        .expect("advanced SVG metadata renders");
        assert!(metadata.note_count >= 3);
        assert!(!metadata.accessible_text.is_empty());
    }

    #[test]
    fn adaptive_current_render_survives_measure_growth_and_narrow_widths() {
        let score = parse_musicxml(FIXTURE).expect("adaptive render fixture parses");
        let mut engine = None;
        handle(Request::LoadScore { score }, &mut engine).expect("adaptive render fixture loads");
        for after_index in 0..99 {
            let command: Command = serde_json::from_value(serde_json::json!({
                "type": "add_measure", "after_index": after_index
            }))
            .expect("add-measure command deserializes");
            handle(
                Request::ApplyCommand {
                    command,
                    label: Some("AddMeasure".into()),
                },
                &mut engine,
            )
            .expect("measure growth remains valid");
            if after_index == 2 {
                let four_measures =
                    current_engine(&engine).expect("four-measure score stays loaded");
                assert_eq!(four_measures.score.parts[0].staves[0].measures.len(), 4);
                let svg = render_current_adaptive(&four_measures.score, 560.0, 10.0, 4, true)
                    .expect("fourth measure does not trigger a width allocation failure");
                assert!(svg.contains("<svg"));
            }
        }
        let state = current_engine(&engine).expect("grown score stays loaded");
        assert_eq!(state.score.parts[0].staves[0].measures.len(), 100);
        for width in [560.0, 699.0, 700.0, 900.0, 1200.0, 1600.0] {
            let svg = render_current_adaptive(&state.score, width, 10.0, 4, true)
                .expect("adaptive density renders a 100-measure score");
            assert!(svg.contains("<svg"));
        }
        for measure_index in (50..100).rev() {
            let command: Command = serde_json::from_value(serde_json::json!({
                "type": "delete_measure", "measure_index": measure_index
            }))
            .expect("delete-measure command deserializes");
            handle(
                Request::ApplyCommand {
                    command,
                    label: Some("DeleteMeasure".into()),
                },
                &mut engine,
            )
            .expect("measure deletion remains valid");
        }
        let reduced = current_engine(&engine).expect("reduced score stays loaded");
        assert_eq!(reduced.score.parts[0].staves[0].measures.len(), 50);
        let svg = render_current_adaptive(&reduced.score, 560.0, 10.0, 4, true)
            .expect("reduced score renders at the narrow boundary");
        assert!(svg.contains("<svg"));

        handle(Request::Undo, &mut engine).expect("measure deletion undoes");
        let restored = current_engine(&engine).expect("undo keeps score loaded");
        assert_eq!(restored.score.parts[0].staves[0].measures.len(), 51);
        let svg = render_current_adaptive(&restored.score, 900.0, 10.0, 4, true)
            .expect("undone score renders without corrupting history");
        assert!(svg.contains("<svg"));
    }

    #[test]
    fn replacing_the_score_is_one_undo_step_that_keeps_earlier_edits() {
        let mut session = EngineSession::new();
        let score = parse_musicxml(FIXTURE).expect("fixture parses");
        let mut call = |request: serde_json::Value| -> serde_json::Value {
            let response: serde_json::Value =
                serde_json::from_str(&session.handle_json(&request.to_string())).unwrap();
            assert_eq!(response["ok"], true, "{response}");
            response["result"].clone()
        };
        let tempo = |bpm: u16| {
            serde_json::json!({"op": "apply_command", "label": "SetTempo",
                "command": {"type": "set_tempo", "bpm": bpm}})
        };
        call(serde_json::json!({"op": "load_score", "score": score}));
        let first = call(tempo(80));
        let mut other = score.clone();
        other.metadata.title = "Replaced".into();
        let replaced = call(serde_json::json!({"op": "replace_score", "score": other}));
        let edited = call(tempo(90));
        let undo = serde_json::json!({"op": "undo"});
        let redo = serde_json::json!({"op": "redo"});
        assert_eq!(call(undo.clone()), replaced);
        assert_eq!(call(undo.clone()), first);
        call(undo.clone());
        assert_eq!(call(redo.clone()), first);
        assert_eq!(call(redo.clone()), replaced);
        assert_eq!(call(redo), edited);
    }

    #[test]
    fn session_round_trips_json_requests() {
        let mut session = EngineSession::new();
        let response: serde_json::Value =
            serde_json::from_str(&session.handle_json(r#"{"op":"inspect_engine"}"#)).unwrap();
        assert_eq!(response["ok"], true);
        assert_eq!(response["result"]["ready"], true);
        let response: serde_json::Value =
            serde_json::from_str(&session.handle_json("not json")).unwrap();
        assert_eq!(response["ok"], false);
        assert!(
            response["error"]
                .as_str()
                .unwrap()
                .starts_with("invalid request")
        );
    }

    #[test]
    fn session_attaches_out_of_band_bytes() {
        let mut session = EngineSession::new();
        let midi = serialize_midi(&parse_musicxml(FIXTURE).unwrap()).unwrap();
        let response: serde_json::Value =
            serde_json::from_str(&session.handle_json_with_bytes(r#"{"op":"parse_midi"}"#, midi))
                .unwrap();
        assert_eq!(response["ok"], true, "{response}");
        let response: serde_json::Value = serde_json::from_str(
            &session.handle_json_with_bytes(r#"{"op":"undo"}"#, vec![1, 2, 3]),
        )
        .unwrap();
        assert_eq!(response["ok"], false);
        let response: serde_json::Value = serde_json::from_str(&session.handle_json_with_bytes(
            r#"{"op":"inspect_soundfont","path":"/x.sf2","max_bytes":1,"provider_version":"1"}"#,
            vec![0],
        ))
        .unwrap();
        assert_eq!(response["ok"], false);
        assert!(response["error"].as_str().unwrap().contains("conflicts"));
    }

    #[test]
    fn exports_every_paper_size_as_a_pdf_with_japanese_text() {
        let text = include_bytes!("../../src/fonts/NotoSans-Regular.ttf");
        let fallback = include_bytes!("../../src/fonts/NotoSansJP-Regular.ttf");
        let mut score = parse_musicxml(FIXTURE).expect("fixture parses");
        score.metadata.title = "荒城の月".into();
        for paper in ["a4", "a3", "a5", "letter"] {
            let value = handle(
                Request::ExportPdf {
                    score: score.clone(),
                    paper: paper.into(),
                    landscape: paper == "a5",
                    margin_mm: 14.0,
                    font_bytes: text.len(),
                    data: [text.as_slice(), fallback.as_slice()].concat(),
                },
                &mut None,
            )
            .unwrap_or_else(|error| panic!("{paper}: {error}"));
            assert_eq!(value["pages"], 1, "{paper}");
            let pdf = base64::engine::general_purpose::STANDARD
                .decode(value["pdf_base64"].as_str().expect("base64 PDF"))
                .expect("valid base64");
            assert!(pdf.starts_with(b"%PDF"), "{paper}");
        }
    }

    #[test]
    fn chord_names_keep_their_quality_and_bass() {
        let kinds: Vec<_> = [
            "C", "Am", "G7", "Am7", "Bdim", "Cmaj7", "C/E", "Dsus4", "F#m7b5",
        ]
        .iter()
        .map(|name| {
            let chord = parse_chord_name(name).expect("chord name reads");
            (chord.root, chord.kind, chord.bass)
        })
        .collect();
        assert_eq!(
            kinds,
            [
                ("C", "major", None),
                ("A", "minor", None),
                ("G", "dominant", None),
                ("A", "minor-seventh", None),
                ("B", "diminished", None),
                ("C", "major-seventh", None),
                ("C", "major", Some("E")),
                ("D", "suspended-fourth", None),
                ("F#", "half-diminished", None),
            ]
        );
        assert!(parse_chord_name("H7").is_none());
        assert!(parse_chord_name("Cfoo").is_none());
    }

    #[test]
    fn standard_bass_simplifies_chords_only_when_asked() {
        let score = parse_musicxml(FIXTURE).expect("fixture parses");
        let chords = vec!["Cmaj7 G7".to_string()];
        let refused = arrange(&score, "held-chord", &chords, false).expect_err("needs consent");
        assert_eq!(refused, "chords-need-simplifying: measure 1: Cmaj7");
        let value = arrange(&score, "held-chord", &chords, true).expect("arranges");
        assert_eq!(
            value["simplified"],
            serde_json::json!([{ "measure": 1, "from": "Cmaj7", "to": "C" }])
        );
    }

    #[test]
    fn arranges_an_accompaniment_under_a_melody_without_changing_it() {
        let bar = "<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note>".repeat(4);
        let xml = format!(
            "<score-partwise version=\"4.0\"><part-list><score-part id=\"P1\"><part-name>Melody</part-name></score-part></part-list><part id=\"P1\"><measure number=\"1\"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>{bar}</measure><measure number=\"2\">{bar}</measure></part></score-partwise>"
        );
        let score = parse_musicxml(&xml).expect("melody parses");
        let presets = handle(Request::ArrangementPresets, &mut None).expect("presets");
        for preset in presets["presets"].as_array().expect("preset list") {
            let id = preset["id"].as_str().expect("preset id");
            let value = handle(
                Request::Arrange {
                    score: score.clone(),
                    preset: id.into(),
                    chords: vec!["C".into(), "Am".into()],
                    simplify: false,
                },
                &mut None,
            )
            .expect("arrange request");
            assert!(id != "bass-pulse" || !value["score"].is_null(), "{value}");
            // Waltz patterns need triple time; the rest must produce notes.
            if value["score"].is_null() {
                assert!(!value["diagnostics"].as_array().unwrap().is_empty(), "{id}");
            } else {
                assert!(
                    !value["generated_notes"].as_array().unwrap().is_empty(),
                    "{id}"
                );
            }
        }
    }

    #[test]
    fn rejects_an_unknown_chord_name() {
        let score = parse_musicxml(FIXTURE).expect("fixture parses");
        let error = handle(
            Request::Arrange {
                score,
                preset: "bass-pulse".into(),
                chords: vec!["H".into()],
                simplify: false,
            },
            &mut None,
        )
        .expect_err("unknown chord");
        assert!(error.contains("measure 1"), "{error}");
    }
}
