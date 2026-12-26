//! Chord names and accordion accompaniment arranging.

use acorde_core::{
    AccordionEditionOptions, AccordionPresetSelection, Score, accordion_preset_capabilities,
    arrange_accordion_edition, arrange_accordion_preset, stradella_profile,
};

/// Chord-name suffix, the chord kind it names, and the kind a standard-bass
/// accompaniment plays. Diminished, minor-seventh and major-seventh chords are
/// played by combining buttons; the other kinds without a button are replaced.
const CHORD_SUFFIXES: &[(&str, &str, &str)] = &[
    ("", "major", "major"),
    ("m", "minor", "minor"),
    ("7", "dominant", "dominant"),
    ("maj7", "major-seventh", "major-seventh"),
    ("M7", "major-seventh", "major-seventh"),
    ("m7", "minor-seventh", "minor-seventh"),
    ("dim", "diminished", "diminished"),
    ("dim7", "diminished-seventh", "diminished-seventh"),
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

/// Splits `C G7@3` into its names and where each starts, in quarter notes from the
/// bar line. Without any `@beat` mark the names split the bar evenly; with marks
/// every name after the first needs one. `unit` is one beat in quarter notes.
fn chord_positions(entry: &str, length: f64, unit: f64) -> Result<Vec<(&str, f64)>, String> {
    let names: Vec<&str> = entry.split_whitespace().collect();
    if !names.iter().any(|name| name.contains('@')) {
        return Ok(names
            .iter()
            .enumerate()
            .map(|(index, name)| (*name, length * index as f64 / names.len() as f64))
            .collect());
    }
    let mut placed: Vec<(&str, f64)> = Vec::new();
    for name in names {
        let (chord, offset) = match name.split_once('@') {
            Some((chord, beat)) => {
                let beat: f64 = beat.parse().map_err(|_| format!("bad beat in {name:?}"))?;
                // Positions are kept on the 1/480 quarter grid the files use.
                (chord, ((beat - 1.0) * unit * 480.0).round() / 480.0)
            }
            None if placed.is_empty() => (name, 0.0),
            None => return Err(format!("{name:?} needs a beat, like {name}@3")),
        };
        if !(offset >= 0.0 && offset < length) {
            return Err(format!("{name:?} is outside the bar"));
        }
        if placed.last().is_some_and(|last| offset <= last.1) {
            return Err(format!("{name:?} does not come after the chord before it"));
        }
        placed.push((chord, offset));
    }
    Ok(placed)
}

/// `chords` holds one entry per measure; see [`chord_positions`]. Chords the preset cannot play are an error unless
/// `simplify` is set, and every substitution is reported.
pub(crate) fn arrange(
    score: &Score,
    preset: &str,
    chords: &[String],
    simplify: bool,
    bass_buttons: Option<u16>,
) -> Result<serde_json::Value, String> {
    // Free bass plays any note; a standard-bass instrument only has its buttons.
    let capabilities = accordion_preset_capabilities();
    let description = capabilities
        .presets
        .iter()
        .find(|entry| entry.id == preset)
        .ok_or_else(|| format!("unknown preset: {preset}"))?;
    let standard_bass = !description.requires_free_bass;
    let instrument = match bass_buttons {
        Some(buttons) if standard_bass => {
            let profile = stradella_profile(buttons)?.profile;
            let bass: Vec<u8> = profile.bass_buttons.iter().map(|b| b.midi % 12).collect();
            let chords: Vec<Vec<u8>> = profile
                .chord_buttons
                .iter()
                .map(|button| sorted_classes(button.midi.iter().copied()))
                .collect();
            Some((buttons, bass, chords))
        }
        _ => None,
    };
    let mut outside = Vec::new();
    let measures = score
        .parts
        .first()
        .and_then(|part| part.staves.first())
        .map(|staff| &staff.measures);
    let mut positioned = Vec::new();
    let mut simplified = Vec::new();
    let mut unplayable = Vec::new();
    let mut time = score.settings.time_signature.clone();
    for (measure_index, entry) in chords.iter().enumerate() {
        if let Some(change) = measures
            .and_then(|measures| measures.get(measure_index))
            .and_then(|measure| measure.time_sig.as_ref())
        {
            time = change.clone();
        }
        let unit = 4.0 / f64::from(time.denominator.max(1));
        let length: f64 = measures
            .and_then(|measures| measures.get(measure_index))
            .and_then(|measure| measure.voices.first())
            .map_or(0.0, |voice| voice.iter().map(|note| note.beats()).sum());
        let placed = chord_positions(entry, length, unit)
            .map_err(|error| format!("measure {}: {error}", measure_index + 1))?;
        for (name, offset) in placed {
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
            if let Some((_, bass, buttons)) = &instrument
                && !has_buttons(bass, buttons, chord.root, chord.bass, playable)
            {
                outside.push(format!("measure {}: {name}", measure_index + 1));
            }
            positioned.push(serde_json::json!({
                "measure_index": measure_index,
                "offset_beats": offset,
                "chord": { "root": chord.root, "kind": playable, "bass": chord.bass, "degrees": [] },
            }));
        }
    }
    if let Some((buttons, ..)) = instrument
        && !outside.is_empty()
    {
        return Err(format!(
            "chords-outside-instrument({buttons}): {}",
            outside.join(", ")
        ));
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

fn pitch_class(name: &str) -> u8 {
    let mut letters = name.chars();
    let natural = match letters.next() {
        Some('D') => 2,
        Some('E') => 4,
        Some('F') => 5,
        Some('G') => 7,
        Some('A') => 9,
        Some('B') => 11,
        _ => 0,
    };
    match letters.next() {
        Some('#') => (natural + 1) % 12,
        Some('b') => (natural + 11) % 12,
        _ => natural,
    }
}

fn sorted_classes(midi: impl Iterator<Item = u8>) -> Vec<u8> {
    let mut classes: Vec<u8> = midi.map(|midi| midi % 12).collect();
    classes.sort_unstable();
    classes
}

/// Whether the instrument has the bass button and the chord button for a chord.
/// Combined chords press the button of another root, as acorde voices them.
fn has_buttons(
    basses: &[u8],
    buttons: &[Vec<u8>],
    root: &str,
    bass: Option<&str>,
    kind: &str,
) -> bool {
    let root = pitch_class(root);
    let (shift, intervals): (u8, [u8; 3]) = match kind {
        "minor" => (0, [0, 3, 7]),
        "dominant" => (0, [0, 4, 10]),
        "diminished" | "diminished-seventh" => (0, [0, 3, 9]),
        "minor-seventh" => (3, [0, 4, 7]),
        "major-seventh" => (4, [0, 3, 7]),
        _ => (0, [0, 4, 7]),
    };
    let wanted = sorted_classes(intervals.into_iter().map(|interval| root + shift + interval));
    basses.contains(&bass.map_or(root, pitch_class)) && buttons.contains(&wanted)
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
