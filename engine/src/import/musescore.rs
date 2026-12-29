//! What a MuseScore file says beyond the notes acorde reads: the title frame, the
//! automatic beams, the systems locked in the layout, the connector left of the staves,
//! and which chord symbol losses are only about position.
use acorde_core::{Barline, BeamState, Clef, Duration, PartGroupSymbol, Score};
use acorde_io::ImportReport;
use roxmltree::{Document, Node};

const HARMONY: &str = "mscx.unsupported-element.Harmony";
/// Harmony children acorde keeps.
const HARMONY_KEPT: &[&str] = &[
    "name",
    "root",
    "harmonyInfo",
    "eid",
    "base",
    "bass",
    "placement",
    "function",
];
/// Harmony children that only say where or how large the symbol is drawn.
const HARMONY_LAYOUT: &[&str] = &[
    "offset",
    "minDistance",
    "autoplace",
    "align",
    "size",
    "color",
];

pub(super) fn complete(mut report: ImportReport, xml: &str) -> ImportReport {
    // MuseScore beams by the metre and stores only the exceptions.
    report.score.apply_auto_beams();
    if !xml.contains("<BeamMode>") {
        beam_half_bars(&mut report.score);
    }
    part_voice_rests(&mut report.score);
    final_barline(&mut report.score);
    let Ok(document) = Document::parse(xml) else {
        return report;
    };
    let Some(score) = document
        .root_element()
        .children()
        .find(|node| node.has_tag_name("Score"))
    else {
        return report;
    };
    title_frame(&mut report, score);
    system_locks(&mut report, score);
    staff_connectors(&mut report, score);
    lone_instrument_name(&mut report, score);
    harmony_positions(&mut report, score);
    report
}

/// MuseScore closes a score with a final barline and writes it only when it is changed.
fn final_barline(score: &mut Score) {
    for staff in score.parts.iter_mut().flat_map(|part| &mut part.staves) {
        if let Some(last) = staff.measures.last_mut()
            && last.barline_right == Barline::Normal
        {
            last.barline_right = Barline::Final;
        }
    }
}

/// In 4/4 MuseScore joins the four eighths of a half bar; acorde beams them by the beat.
fn beam_half_bars(score: &mut Score) {
    let opening = score.settings.time_signature.clone();
    for staff in score.parts.iter_mut().flat_map(|part| &mut part.staves) {
        let mut meter = opening.clone();
        for measure in &mut staff.measures {
            if let Some(change) = &measure.time_sig {
                meter = change.clone();
            }
            if (meter.numerator, meter.denominator) != (4, 4) {
                continue;
            }
            for voice in &mut measure.voices {
                let mut onset = 0.0;
                for index in 0..voice.len() {
                    let start = onset;
                    onset += if voice[index].is_grace {
                        0.0
                    } else {
                        voice[index].beats()
                    };
                    let Some(group) = voice.get_mut(index..index + 4) else {
                        break;
                    };
                    let halves = [
                        BeamState::Begin,
                        BeamState::End,
                        BeamState::Begin,
                        BeamState::End,
                    ];
                    if (start == 0.0 || start == 2.0)
                        && group.iter().zip(&halves).all(|(note, beam)| {
                            note.beam == *beam
                                && note.duration == Duration::Eighth
                                && note.beats() == 0.5
                        })
                    {
                        group[1].beam = BeamState::Continue;
                        group[2].beam = BeamState::Continue;
                    }
                }
            }
        }
    }
}

/// Where two voices share a staff, MuseScore sets a rest of the lower one under the note
/// the upper one plays with it, and the other way round, instead of over that note.
fn part_voice_rests(score: &mut Score) {
    for staff in score.parts.iter_mut().flat_map(|part| &mut part.staves) {
        let mut clef = staff.clef.clone();
        for measure in &mut staff.measures {
            if let Some(change) = &measure.clef {
                clef = change.clone();
            }
            // Diatonic step of the middle line, counted from C0.
            let middle = match clef {
                Clef::Treble => 34,
                Clef::Bass => 22,
                _ => continue,
            };
            let mut notes: Vec<(usize, f64, f64)> = Vec::new();
            for (voice, events) in measure.voices.iter().enumerate() {
                let mut onset = 0.0;
                for note in events.iter().filter(|note| !note.is_grace) {
                    if !note.is_rest && !note.hidden {
                        // Spaces below the middle line, negative above it.
                        notes.extend(note.pitches.iter().map(|pitch| {
                            let step = i32::from(pitch.octave) * 7 + pitch.step.clone() as i32;
                            (voice, onset, f64::from(middle - step) / 2.0)
                        }));
                    }
                    onset += note.beats();
                }
            }
            for (voice, events) in measure.voices.iter_mut().enumerate().take(2) {
                let mut onset = 0.0;
                for rest in events.iter_mut().filter(|note| !note.is_grace) {
                    let start = onset;
                    onset += rest.beats();
                    if !rest.is_rest || rest.offset_y.is_some() || rest.relative_y.is_some() {
                        continue;
                    }
                    let side = if voice == 1 { 1.0 } else { -1.0 };
                    let reach = notes
                        .iter()
                        .filter(|(other, at, _)| *other == 1 - voice && *at == start)
                        .map(|(.., depth)| side * depth + REST_CLEARANCE)
                        .reduce(f64::max);
                    if let Some(reach) = reach.filter(|reach| *reach > 0.0) {
                        // Whole spaces keep the rest on the lines; the field is in tenths.
                        rest.offset_y = Some(side * reach.ceil() * 10.0);
                    }
                }
            }
        }
    }
}

/// Spaces between a note and the middle of a rest beside it.
const REST_CLEARANCE: f64 = 2.0;

fn collapsed(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn child<'a, 'i>(node: Node<'a, 'i>, name: &str) -> Option<Node<'a, 'i>> {
    node.children().find(|child| child.has_tag_name(name))
}

/// Uses the frame above the first bar as the title, subtitle, composer and
/// lyricist. That is what MuseScore prints; the file's properties often still
/// hold the "Untitled score" of a new file.
fn title_frame(report: &mut ImportReport, score: Node) {
    let Some(staff) = child(score, "Staff") else {
        return;
    };
    let texts = staff
        .children()
        .filter(Node::is_element)
        .take_while(|node| !node.has_tag_name("Measure"))
        .filter(|node| node.has_tag_name("VBox"))
        .flat_map(|frame| frame.children().filter(|node| node.has_tag_name("Text")));
    for node in texts {
        let style = child(node, "style")
            .and_then(|style| style.text())
            .unwrap_or_default()
            .trim()
            .to_ascii_lowercase();
        let Some(content) = child(node, "text") else {
            continue;
        };
        let text = collapsed(
            &content
                .descendants()
                .filter_map(|node| node.is_text().then(|| node.text()).flatten())
                .collect::<String>(),
        );
        if text.is_empty() {
            continue;
        }
        let metadata = &mut report.score.metadata;
        match style.as_str() {
            "title" => {
                metadata.title = text.clone();
                metadata.print_title = text.clone();
            }
            "subtitle" => metadata.print_subtitle = text.clone(),
            "composer" => metadata.composer = text.clone(),
            "lyricist" | "poet" => metadata.lyricist = text.clone(),
            _ => continue,
        }
        // Now a credit; as a loose text it would also keep pages from being engraved.
        let texts = &mut report.score.texts;
        if let Some(index) = texts.iter().position(|item| collapsed(&item.text) == text) {
            texts.remove(index);
        }
    }
}

/// Breaks the lines where MuseScore 4.5 and later lock them: a locked system holds
/// exactly the bars from its first to its last.
fn system_locks(report: &mut ImportReport, score: Node) {
    let (Some(locks), Some(staff)) = (child(score, "SystemLocks"), child(score, "Staff")) else {
        return;
    };
    let bars: Vec<Option<&str>> = staff
        .children()
        .filter(|node| node.has_tag_name("Measure"))
        .map(|bar| child(bar, "eid").and_then(|eid| eid.text()).map(str::trim))
        .collect();
    let Some(measures) = report
        .score
        .parts
        .first_mut()
        .and_then(|part| part.staves.first_mut())
        .map(|staff| &mut staff.measures)
        .filter(|measures| measures.len() == bars.len())
    else {
        return;
    };
    let bar_of = |lock: Node, name: &str| {
        let id = child(lock, name)?.text()?.trim();
        bars.iter().position(|bar| *bar == Some(id))
    };
    for lock in locks
        .children()
        .filter(|node| node.has_tag_name("systemLock"))
    {
        let (Some(first), Some(last)) = (bar_of(lock, "startMeasure"), bar_of(lock, "endMeasure"))
        else {
            continue;
        };
        for end in [first.checked_sub(1), Some(last)].into_iter().flatten() {
            if end + 1 < measures.len() {
                measures[end].system_break = true;
            }
        }
    }
}

/// Reads MuseScore's bracket types, 0 for a bracket, 1 for a brace and 2 for a square
/// one, which acorde takes one number apart.
fn staff_connectors(report: &mut ImportReport, score: Node) {
    let parts = score.children().filter(|node| node.has_tag_name("Part"));
    for (part, node) in report.score.parts.iter_mut().zip(parts) {
        let symbols: Vec<_> = node
            .children()
            .filter(|node| node.has_tag_name("Staff"))
            .flat_map(|staff| staff.children())
            .filter(|node| node.has_tag_name("bracket") && node.attribute("span").is_some())
            .map(|node| match node.attribute("type") {
                Some("0") => Some(PartGroupSymbol::Bracket),
                Some("1") => Some(PartGroupSymbol::Brace),
                Some("2") => Some(PartGroupSymbol::Square),
                _ => None,
            })
            .collect();
        if symbols.len() == part.staff_groups.len() {
            for (group, symbol) in part.staff_groups.iter_mut().zip(symbols) {
                if let Some(symbol) = symbol {
                    group.symbol = symbol;
                }
            }
        }
    }
}

/// MuseScore leaves the name of a lone instrument off the page unless the style asks for it.
fn lone_instrument_name(report: &mut ImportReport, score: Node) {
    let shown = child(score, "Style")
        .and_then(|style| child(style, "hideInstrumentNameIfOneInstrument"))
        .and_then(|value| value.text())
        .is_some_and(|value| value.trim() == "0");
    if let [part] = report.score.parts.as_mut_slice()
        && !shown
    {
        part.name_hidden = true;
        part.short_name_hidden = true;
    }
}

/// acorde reports a chord symbol that was moved by hand as lost, though only its
/// position is. Tells those apart from symbols that lose content.
fn harmony_positions(report: &mut ImportReport, score: Node) {
    let position_only: Vec<bool> = score
        .descendants()
        .filter(|node| {
            node.has_tag_name("Harmony")
                && !node
                    .ancestors()
                    .take_while(|ancestor| *ancestor != score)
                    .any(|ancestor| ancestor.has_tag_name("Score"))
        })
        .filter_map(|harmony| {
            let names: Vec<&str> = harmony
                .descendants()
                .filter(|node| node.is_element() && *node != harmony)
                .map(|node| node.tag_name().name())
                .filter(|name| !HARMONY_KEPT.contains(name))
                .collect();
            let labelled = names_symbol(harmony);
            (!labelled || !names.is_empty())
                .then(|| labelled && names.iter().all(|name| HARMONY_LAYOUT.contains(name)))
        })
        .collect();
    let reported = report
        .diagnostics
        .iter()
        .filter(|item| item.code == HARMONY)
        .count();
    if reported != position_only.len() {
        return;
    }
    let mut position_only = position_only.into_iter();
    for item in &mut report.diagnostics {
        if item.code == HARMONY && position_only.next() == Some(true) {
            item.code = "mscx.harmony-position".into();
            item.severity = acorde_io::DiagnosticSeverity::Info;
            item.loss_reason = Some("the position a chord symbol was moved to is not kept".into());
        }
    }
}

fn names_symbol(harmony: Node) -> bool {
    harmony
        .descendants()
        .any(|node| node.has_tag_name("name") || node.has_tag_name("root"))
}
