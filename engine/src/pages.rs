//! Print pages as SVG, for the editor's page view.

use acorde_core::Score;
use acorde_layout::PrintConfig;

use crate::pdf::engrave;

pub(crate) fn render_pages(
    score: &Score,
    config: PrintConfig,
    font: &[u8],
    fallbacks: &[&[u8]],
) -> Result<serde_json::Value, String> {
    let printed = engrave(score, config, font, fallbacks)?;
    Ok(serde_json::json!({ "pages": printed.pages }))
}
