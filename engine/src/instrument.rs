//! Transposing instruments: rewrite a part's written notes for another
//! instrument while its sounding pitch stays the same.

use acorde_core::{Clef, Score, transpose_checked};

/// `semitones` is the sounding pitch minus the written pitch, so a clarinet in
/// B flat is -2 and a concert-pitch instrument is 0. Notes, chord symbols and
/// key signatures of every staff in the part are respelled.
pub(crate) fn set_instrument(
    mut score: Score,
    part_index: usize,
    semitones: i8,
) -> Result<Score, String> {
    if !(-48..=48).contains(&semitones) {
        return Err("transposition must be between -48 and 48 semitones".into());
    }
    let mut part = score
        .extract_part(part_index)
        .ok_or_else(|| format!("part {part_index} not found"))?;
    if part.parts[0].midi_channel == 9
        || part.parts[0]
            .staves
            .iter()
            .any(|staff| staff.clef == Clef::Percussion)
    {
        return Err("a percussion part cannot be transposed".into());
    }
    let current = part.parts[0]
        .staves
        .first()
        .map_or(0, |staff| staff.transpose_semitones);
    if part.parts[0]
        .staves
        .iter()
        .any(|staff| staff.transpose_semitones != current)
    {
        return Err("the staves of this part have different transpositions".into());
    }
    // Written pitch is sounding pitch minus the transposition.
    let written = current.saturating_sub(semitones);
    part = transpose_checked(&part, written).map_err(|error| error.to_string())?;
    let key = part.settings.key_signature.clone();
    let mut staves = std::mem::take(&mut part.parts[0].staves);
    for staff in &mut staves {
        staff.transpose_semitones = semitones;
        // The score's key stays in concert pitch for the other parts, so the
        // part carries its written key in its first measure.
        if let Some(first) = staff.measures.first_mut() {
            first.key_sig.get_or_insert_with(|| key.clone());
        }
    }
    score.parts[part_index].staves = staves;
    Ok(score)
}
