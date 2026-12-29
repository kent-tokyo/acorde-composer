//! Import of the formats Composer opens but saves as MusicXML.
use acorde_io::{
    ImportReport, decode_xml_text, parse_gp_with_report, parse_kern_with_report,
    parse_mei_with_report, parse_mscx_with_report, parse_mscz_with_report, parse_pae_with_report,
};
use serde::Deserialize;
use std::io::Read;

mod musescore;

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
        ImportFormat::Mscz => parse_mscz_with_report(data).map(|report| match mscx_of(data) {
            Some(xml) => musescore::complete(report, &xml),
            None => report,
        }),
        ImportFormat::Mscx => decode_xml_text(data).and_then(|text| {
            parse_mscx_with_report(&text).map(|report| musescore::complete(report, &text))
        }),
        ImportFormat::Gp => parse_gp_with_report(data),
        ImportFormat::Mei => decode_xml_text(data).and_then(|text| parse_mei_with_report(&text)),
        ImportFormat::Kern => parse_kern_with_report(&text(data)),
        ImportFormat::Pae => parse_pae_with_report(&text(data)),
    };
    report.map_err(|error| error.to_string())
}

/// The score document of an `.mscz` archive that acorde has already read, and
/// so already checked for size and entry paths.
fn mscx_of(data: &[u8]) -> Option<String> {
    const LIMIT: u64 = 64 * 1024 * 1024;
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(data)).ok()?;
    for index in 0..archive.len() {
        let file = archive.by_index(index).ok()?;
        if !file.name().ok()?.ends_with(".mscx") {
            continue;
        }
        let mut xml = String::new();
        file.take(LIMIT).read_to_string(&mut xml).ok()?;
        return Some(xml);
    }
    None
}
