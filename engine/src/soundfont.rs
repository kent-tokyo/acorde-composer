//! SoundFont inspection, decoding and playback preparation.

use acorde_core::PlaybackEvent;
use acorde_soundfont::{
    decode_sf2_pcm16, decode_sf3_vorbis, load as load_soundfont, load_materialized,
    select_preset_zones,
};

pub(crate) fn inspect(
    data: Option<Vec<u8>>,
    path: Option<String>,
    max_bytes: Option<u64>,
    provider_version: String,
    bank: Option<u16>,
    program: Option<u16>,
) -> Result<serde_json::Value, String> {
    let data = soundfont_source_bytes(data, path, max_bytes)?;
    let asset = load_soundfont(&data, provider_version).map_err(|error| error.to_string())?;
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

pub(crate) fn decode_sample(
    format: String,
    data: Vec<u8>,
    start_frame: Option<usize>,
    end_frame: Option<usize>,
    sample_rate: u32,
    channels: u8,
) -> Result<serde_json::Value, String> {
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

pub(crate) fn prepare_playback(
    data: Option<Vec<u8>>,
    path: Option<String>,
    max_bytes: Option<u64>,
    provider_version: String,
    bank: u16,
    program: u16,
    channels: u8,
    events: Vec<PlaybackEvent>,
) -> Result<serde_json::Value, String> {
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
                        diagnostics.push(format!("decode-failed:{}:{}", region.sample_id, error));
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

/// Resolve SoundFont bytes from exactly one of inline `data` or a host-validated
/// local `path`.  Reading the file here keeps large assets out of the JSONL
/// request, which would otherwise expand every byte into a JSON number.
pub(crate) fn soundfont_source_bytes(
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
