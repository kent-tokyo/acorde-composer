//! What a MuseScore file says beyond the notes acorde reads: the title frame, the
//! automatic beams, and which chord symbol losses are only about position.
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
    harmony_positions(&mut report, score);
    report
}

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
