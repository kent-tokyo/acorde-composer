//! Print layout and PDF output.

use acorde_core::Score;
use acorde_layout::{PageOrientation, PaperSize, PrintConfig};
use acorde_pdf::export_print_layout_pdf;
use acorde_render_svg::{MeasuredPrintOutput, engrave_print_pages_with_fallback_fonts};
use base64::Engine as _;

pub(crate) fn print_config(
    paper: &str,
    landscape: bool,
    margin_mm: f32,
) -> Result<PrintConfig, String> {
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

/// Lays the score out on print pages. The page view and the PDF share this, so
/// what is edited is what is exported.
pub(crate) fn engrave(
    score: &Score,
    mut config: PrintConfig,
    font: &[u8],
    fallbacks: &[&[u8]],
) -> Result<MeasuredPrintOutput, String> {
    // Acorde rejects a page whose margins cannot hold the title block or the part
    // labels, so narrow margins are widened just enough for them.
    let extra_title_lines = [&score.metadata.title, &score.metadata.movement_title]
        .iter()
        .map(|text| text.lines().count().saturating_sub(1))
        .sum::<usize>() as f32;
    config.margin_top_mm = config.margin_top_mm.max(16.0 + 6.0 * extra_title_lines);
    config.margin_left_mm = config.margin_left_mm.max(8.0);
    if let Some(bars) = longest_authored_system(score) {
        config.measures_per_system = config.measures_per_system.max(bars);
    }
    engrave_print_pages_with_fallback_fonts(score, &config, font, fallbacks)
        .map_err(|error| error.to_string())
}

/// The most bars on a line of a score whose lines are all set by its breaks, as
/// MuseScore's locked systems are. A score with only a few breaks keeps the usual limit.
pub(crate) fn longest_authored_system(score: &Score) -> Option<usize> {
    const MOST: usize = 12;
    let measures = &score.parts.first()?.staves.first()?.measures;
    let ends: Vec<usize> = measures
        .iter()
        .enumerate()
        .filter(|(_, measure)| measure.system_break || measure.page_break)
        .map(|(index, _)| index + 1)
        .chain([measures.len()])
        .collect();
    let longest = ends
        .iter()
        .scan(0, |start, &end| {
            let bars = end - *start;
            *start = end;
            Some(bars)
        })
        .max()?;
    (ends.len() > 1 && longest <= MOST).then_some(longest)
}

pub(crate) fn export_pdf(
    score: &Score,
    config: PrintConfig,
    font: &[u8],
    fallbacks: &[&[u8]],
) -> Result<serde_json::Value, String> {
    let printed = engrave(score, config, font, fallbacks)?;
    // The pages hold their text as outlines; the backend still wants a font, and takes
    // only TrueType, not the CFF outlines of an OpenType text font.
    let truetype = std::iter::once(font)
        .chain(fallbacks.iter().copied())
        .find(|font| !font.starts_with(b"OTTO"))
        .unwrap_or(font);
    let pdf = export_print_layout_pdf(&printed.layout, &printed.pages, truetype)
        .map_err(|error| error.to_string())?;
    let pdf = finish_pdf(&pdf, &score.metadata.title)?;
    Ok(serde_json::json!({
        "pages": printed.pages.len(),
        "pdf_base64": base64::engine::general_purpose::STANDARD.encode(pdf),
    }))
}

/// Names the document after the score, and packs it: the PDF backend writes
/// page content uncompressed (about 2 MB a page).
fn finish_pdf(pdf: &[u8], title: &str) -> Result<Vec<u8>, String> {
    let mut document = harumi::Document::from_bytes(pdf).map_err(|error| error.to_string())?;
    if !title.trim().is_empty() {
        let mut metadata = document.metadata().map_err(|error| error.to_string())?;
        metadata.title = Some(title.trim().to_string());
        document
            .set_metadata(&metadata)
            .map_err(|error| error.to_string())?;
    }
    document
        .save_to_bytes_with_options(harumi::SaveOptions::compact())
        .map_err(|error| error.to_string())
}
