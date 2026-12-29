use acorde_core::accordion_preset_capabilities;
#[cfg(test)]
use acorde_core::{Command, PlaybackEvent};
use acorde_core::{
    PlaybackOptions, Score, ScoreEngine, compute_playback_position, to_playback_events,
};
use acorde_io::{
    parse_abc_with_report, parse_midi, parse_midi_with_report, parse_musicxml,
    parse_musicxml_with_report, parse_mxl_with_report, serialize_abc_with_report,
    serialize_mei_with_report, serialize_midi, serialize_midi_with_report,
    serialize_mscz_with_report, serialize_musicxml, serialize_musicxml_with_report,
};
use acorde_layout::{LayoutConfig, compute_layout};
use acorde_render_svg::{SvgRenderOptions, render_svg, render_svg_metadata};
#[cfg(test)]
use acorde_soundfont::{
    DecodedSample, SampleAction, SampleDecoder, SampleRegion, SampleRenderer, SoundFontPresetZone,
    render_sample_action, schedule_preset_note_on, schedule_sample_note_on,
};

mod arrange;
mod import;
mod instrument;
mod pages;
mod patch;
mod pdf;
mod request;
mod session;
mod soundfont;

use arrange::{arrange, edition};
use instrument::set_instrument;
use pages::render_pages;
use pdf::{export_pdf, print_config};
use request::Request;
pub use session::EngineSession;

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
    // Lines the score sets itself come first; when they do not fit, the usual ones do.
    let authored = pdf::longest_authored_system(score).filter(|bars| *bars > requested);
    let mut last_width_error = None;
    for measures_per_system in authored.into_iter().chain((1..=requested).rev()) {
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

/// The text font and the fallback fonts packed one after another in `data`.
fn split_fonts<'a>(
    data: &'a [u8],
    font_bytes: usize,
    fallback_bytes: &[usize],
) -> Result<(&'a [u8], Vec<&'a [u8]>), String> {
    let short = "font data is shorter than its stated lengths";
    let (font, mut rest) = data.split_at_checked(font_bytes).ok_or(short)?;
    let mut fallbacks = Vec::new();
    for &length in fallback_bytes {
        let (fallback, after) = rest.split_at_checked(length).ok_or(short)?;
        fallbacks.push(fallback);
        rest = after;
    }
    if !rest.is_empty() {
        fallbacks.push(rest);
    }
    Ok((font, fallbacks))
}

fn handle(request: Request, engine: &mut Option<ScoreEngine>) -> Result<serde_json::Value, String> {
    match request {
        Request::ExportPdf {
            score,
            paper,
            landscape,
            margin_mm,
            font_bytes,
            fallback_bytes,
            data,
        } => {
            let (font, fallbacks) = split_fonts(&data, font_bytes, &fallback_bytes)?;
            export_pdf(
                &score,
                print_config(&paper, landscape, margin_mm)?,
                font,
                &fallbacks,
            )
        }
        Request::RenderCurrentPages {
            paper,
            landscape,
            margin_mm,
            font_bytes,
            fallback_bytes,
            data,
        } => {
            let (font, fallbacks) = split_fonts(&data, font_bytes, &fallback_bytes)?;
            let config = print_config(&paper, landscape, margin_mm)?;
            render_pages(&current_engine(engine)?.score, config, font, &fallbacks)
        }
        Request::ArrangementPresets => {
            serde_json::to_value(accordion_preset_capabilities()).map_err(|error| error.to_string())
        }
        Request::Arrange {
            score,
            preset,
            chords,
            simplify,
            bass_buttons,
        } => arrange(&score, &preset, &chords, simplify, bass_buttons),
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
        Request::SerializeMsczReport { score } => serde_json::to_value(
            serialize_mscz_with_report(&score).map_err(|error| error.to_string())?,
        )
        .map_err(|error| error.to_string()),
        Request::SerializeMeiReport { score } => serde_json::to_value(
            serialize_mei_with_report(&score).map_err(|error| error.to_string())?,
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
        Request::ImportScoreReport { format, data } => {
            serde_json::to_value(import::import_score(format, &data)?)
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

#[cfg(test)]
mod tests;
