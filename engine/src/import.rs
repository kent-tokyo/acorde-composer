//! Import of the formats Composer opens but saves as MusicXML.
use acorde_io::{
    ImportReport, decode_xml_text, parse_gp_with_report, parse_kern_with_report,
    parse_mei_with_report, parse_mscx_with_report, parse_mscz_with_report, parse_pae_with_report,
};
use serde::Deserialize;

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ImportFormat {
    Mscz,
    Mscx,
    /// Guitar Pro 3 to 8 (`.gp3`, `.gp4`, `.gp5`, `.gpx`, `.gp`).
    Gp,
    Mei,
    Kern,
    Pae,
}

/// UTF-8 or UTF-16 text; older Humdrum files hold Latin-1 bytes in comments.
fn text(data: &[u8]) -> String {
    decode_xml_text(data).unwrap_or_else(|_| data.iter().map(|&byte| byte as char).collect())
}

pub(crate) fn import_score(format: ImportFormat, data: &[u8]) -> Result<ImportReport, String> {
    let report = match format {
        ImportFormat::Mscz => parse_mscz_with_report(data),
        ImportFormat::Mscx => decode_xml_text(data).and_then(|text| parse_mscx_with_report(&text)),
        ImportFormat::Gp => parse_gp_with_report(data),
        ImportFormat::Mei => decode_xml_text(data).and_then(|text| parse_mei_with_report(&text)),
        ImportFormat::Kern => parse_kern_with_report(&text(data)),
        ImportFormat::Pae => parse_pae_with_report(&text(data)),
    };
    report.map_err(|error| error.to_string())
}
