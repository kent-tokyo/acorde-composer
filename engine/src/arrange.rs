//! Chord names and accordion accompaniment arranging.

use acorde_core::{
    AccordionEditionOptions, AccordionPresetSelection, Score, accordion_preset_capabilities,
    arrange_accordion_edition, arrange_accordion_preset,
};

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

pub(crate) struct ChordName<'a> {
    pub(crate) root: &'a str,
    pub(crate) bass: Option<&'a str>,
    pub(crate) kind: &'static str,
    pub(crate) standard_bass_kind: &'static str,
}

fn is_note_name(name: &str) -> bool {
    let mut letters = name.chars();
    letters
        .next()
        .is_some_and(|step| ('A'..='G').contains(&step))
        && matches!(letters.as_str(), "" | "#" | "b")
}

/// Reads names such as `C`, `F#m7`, `Bbdim` or `C/E`.
pub(crate) fn parse_chord_name(name: &str) -> Option<ChordName<'_>> {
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
pub(crate) fn arrange(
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

/// Chords come from the score's symbols, or are proposed from the melody.
pub(crate) fn edition(
    score: &Score,
    bass_buttons: u16,
    right_hand_chords: bool,
    right_hand_fingering: bool,
) -> Result<serde_json::Value, String> {
    let waltz = score.settings.time_signature.numerator == 3
        && score.settings.time_signature.denominator == 4;
    let options: AccordionEditionOptions = serde_json::from_value(serde_json::json!({
        "pattern": if waltz { "waltz-alternating-bass" } else { "alternating-bass" },
        "selection": {
            "chords": [], "alternative_chords": null, "inversion": null,
            "bass_mode": "standard-bass",
        },
        "bass_buttons": bass_buttons,
        "allow_chord_omissions": true,
        "right_hand_chords": right_hand_chords,
        "right_hand_fingering": right_hand_fingering,
    }))
    .map_err(|error| error.to_string())?;
    let mut result = arrange_accordion_edition(score, &options);
    // General MIDI 22 (0-based 21): the edition sounds like an accordion.
    if let Some(part) = result
        .score
        .as_mut()
        .and_then(|score| score.parts.first_mut())
    {
        part.midi_program = 21;
    }
    serde_json::to_value(result).map_err(|error| error.to_string())
}
