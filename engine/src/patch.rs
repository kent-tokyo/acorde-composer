//! Answers an edit with only what it changed, so a long score is not written
//! out and read back again for every note.

use acorde_core::{ChangeHint, ChangeScope, Command, Score};
use serde_json::{Value, json};

/// Commands that change nothing outside the measures their hint names, apart
/// from fields of the score, its parts and staves, which are always sent.
const MEASURE_LOCAL: &[&str] = &[
    "add_note",
    "add_pitch",
    "delete_note",
    "paste_voice",
    "set_chord_symbol",
    "set_duration",
    "set_dynamic",
    "set_fingering",
    "set_grace",
    "set_lyric",
    "set_measure_text",
    "set_stem",
    "set_tuplet",
    "toggle_articulation",
];

fn is_measure_local(command: &Value) -> bool {
    match command["type"].as_str() {
        Some("batch") => command["commands"]
            .as_array()
            .is_some_and(|commands| commands.iter().all(is_measure_local)),
        Some(kind) => MEASURE_LOCAL.contains(&kind),
        None => false,
    }
}

/// Whether the edit may be answered with a patch.
pub(crate) fn can_patch(command: &Command) -> bool {
    serde_json::to_value(command).is_ok_and(|value| is_measure_local(&value))
}

/// Measures per staff, to notice an edit that added or removed one.
pub(crate) fn shape(score: &Score) -> Vec<Vec<usize>> {
    score
        .parts
        .iter()
        .map(|part| {
            part.staves
                .iter()
                .map(|staff| staff.measures.len())
                .collect()
        })
        .collect()
}

/// `{ patch: { part, staff, start, measures }, score }`, where `score` has every
/// measure list left empty. `None` when the whole score has to be sent.
pub(crate) fn measure_patch(
    score: &mut Score,
    hint: &ChangeHint,
    before: &[Vec<usize>],
) -> Option<Result<Value, String>> {
    let ChangeScope::Measures {
        part,
        staff,
        start,
        end,
    } = hint.scope
    else {
        return None;
    };
    if shape(score) != before {
        return None;
    }
    let measures = &score.parts.get(part)?.staves.get(staff)?.measures;
    let end = end.min(measures.len());
    let changed = serde_json::to_value(measures.get(start..end)?);
    // The rest of the score is small once the measures are set aside.
    let aside: Vec<_> = score
        .parts
        .iter_mut()
        .flat_map(|part| part.staves.iter_mut())
        .map(|staff| std::mem::take(&mut staff.measures))
        .collect();
    let rest = serde_json::to_value(&*score);
    for (staff, measures) in score
        .parts
        .iter_mut()
        .flat_map(|part| part.staves.iter_mut())
        .zip(aside)
    {
        staff.measures = measures;
    }
    Some(match (changed, rest) {
        (Ok(changed), Ok(rest)) => Ok(json!({
            "patch": { "part": part, "staff": staff, "start": start, "measures": changed },
            "score": rest,
        })),
        (Err(error), _) | (_, Err(error)) => Err(error.to_string()),
    })
}
