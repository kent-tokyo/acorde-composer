fn options_at_120_bpm() -> PlaybackOptions {
    let mut options = PlaybackOptions::default();
    options.bpm_override = Some(120);
    options
}

// `SampleRegion` cannot be built field by field outside Acorde, so tests start
// from a real region of the CC0 SF2 fixture and overwrite what they assert on.
fn base_region() -> SampleRegion {
    let data = std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../acorde/tests/fixtures/UprightPianoKW-small-20190703.sf2"
    ))
    .expect("real CC0 SF2 fixture");
    let materialized = load_materialized(&data, "fixture-provider").expect("real SF2 materializes");
    materialized
        .zones()
        .first()
        .expect("SF2 zone")
        .region
        .clone()
}

use super::*;
use crate::arrange::parse_chord_name;
use acorde_soundfont::{decode_sf2_pcm16, load_materialized};
use base64::Engine as _;

const FIXTURE: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Round trip fixture</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>480</divisions><key><fifths>0</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>480</duration><voice>1</voice><type>quarter</type></note>
    <note><rest/><duration>1440</duration><voice>1</voice><type>half</type><dot/></note>
  </measure></part>
</score-partwise>"#;

const TWO_MEASURE_FIXTURE: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1"><attributes><divisions>480</divisions><key><fifths>0</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>1920</duration><voice>1</voice><type>whole</type></note></measure>
    <measure number="2"><note><pitch><step>G</step><octave>4</octave></pitch><duration>1920</duration><voice>1</voice><type>whole</type></note></measure>
  </part>
</score-partwise>"#;

const MULTI_VOICE_FIXTURE: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Two voice fixture</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>480</divisions><key><fifths>0</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>480</duration><voice>1</voice><type>quarter</type></note>
    <note><pitch><step>E</step><octave>4</octave></pitch><duration>480</duration><voice>1</voice><type>quarter</type></note>
    <forward><duration>960</duration><voice>1</voice></forward>
    <backup><duration>1920</duration></backup>
    <note><pitch><step>G</step><octave>3</octave></pitch><duration>480</duration><voice>2</voice><type>quarter</type></note>
    <note><rest/><duration>1440</duration><voice>2</voice><type>half</type><dot/></note>
  </measure></part>
</score-partwise>"#;

const ADVANCED_NOTATION_FIXTURE: &str =
    include_str!("../../qa/fixtures/notation-advanced.musicxml");

fn soundfont_fixture(ogg: bool) -> Vec<u8> {
    let mut preset = vec![0u8; 38 * 2];
    preset[..6].copy_from_slice(b"Piano\0");
    preset[20..22].copy_from_slice(&0u16.to_le_bytes());
    preset[22..24].copy_from_slice(&0u16.to_le_bytes());
    preset[38..42].copy_from_slice(b"EOP\0");
    let mut phdr = b"phdr".to_vec();
    phdr.extend((preset.len() as u32).to_le_bytes());
    phdr.extend(preset);
    let mut list = b"LIST".to_vec();
    list.extend(((phdr.len() + 4) as u32).to_le_bytes());
    list.extend(b"pdta");
    list.extend(phdr);
    let mut out = b"RIFFxxxxsfbk".to_vec();
    out.extend(list);
    if ogg {
        out.extend(b"data");
        out.extend(4u32.to_le_bytes());
        out.extend(b"OggS");
    }
    out
}

#[test]
fn musicxml_report_round_trip_preserves_score_identity_fields() {
    let parsed = parse_musicxml_with_report(FIXTURE).expect("fixture parses");
    assert!(parsed.diagnostics.is_empty());
    assert_eq!(parsed.score.metadata.title, "Round trip fixture");

    let exported = serialize_musicxml_with_report(&parsed.score).expect("fixture serializes");
    assert!(exported.output.contains("<score-partwise"));
    assert!(exported.output.contains("Round trip fixture"));
    let reparsed = parse_musicxml_with_report(&exported.output).expect("serialized XML reparses");
    assert_eq!(reparsed.score.metadata.title, parsed.score.metadata.title);
    assert_eq!(reparsed.score.parts.len(), parsed.score.parts.len());
    assert_eq!(reparsed.score.parts[0].staves[0].measures.len(), 1);
    let original_voice = &parsed.score.parts[0].staves[0].measures[0].voices[0];
    let round_tripped_voice = &reparsed.score.parts[0].staves[0].measures[0].voices[0];
    assert_eq!(round_tripped_voice.len(), original_voice.len());
    assert_eq!(round_tripped_voice[0].pitches, original_voice[0].pitches);
    assert_eq!(round_tripped_voice[0].duration, original_voice[0].duration);
    assert_eq!(round_tripped_voice[1].is_rest, original_voice[1].is_rest);
    assert_eq!(
        round_tripped_voice[1].dot_count,
        original_voice[1].dot_count
    );
}

#[test]
fn abc_report_round_trip_preserves_basic_melody() {
    let source = "X:1\nT:ABC fixture\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\n^C [EG] z D |\n";
    let parsed = parse_abc_with_report(source).expect("ABC fixture parses");
    assert_eq!(parsed.format, "abc");
    assert_eq!(parsed.score.metadata.title, "ABC fixture");
    let original_voice = &parsed.score.parts[0].staves[0].measures[0].voices[0];
    assert_eq!(original_voice.len(), 4);

    let exported = serialize_abc_with_report(&parsed.score).expect("ABC fixture serializes");
    assert_eq!(exported.format, "abc");
    assert!(exported.output.contains("T:ABC fixture\n"));
    let reparsed = parse_abc_with_report(&exported.output).expect("serialized ABC reparses");
    let round_tripped_voice = &reparsed.score.parts[0].staves[0].measures[0].voices[0];
    assert_eq!(round_tripped_voice.len(), original_voice.len());
    assert_eq!(round_tripped_voice[0].pitches, original_voice[0].pitches);
    assert_eq!(round_tripped_voice[0].duration, original_voice[0].duration);
    assert_eq!(round_tripped_voice[1].pitches.len(), 2);
    assert!(round_tripped_voice[2].is_rest);
}

#[test]
fn midi_report_round_trip_returns_a_score_and_diagnostics() {
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let exported = serialize_midi_with_report(&score).expect("fixture exports to MIDI");
    assert!(!exported.output.is_empty());
    let reparsed = parse_midi_with_report(&exported.output).expect("MIDI reparses");
    assert!(!reparsed.score.parts.is_empty());
    assert_eq!(reparsed.score.parts[0].staves[0].measures.len(), 1);
    assert!(!reparsed.score.parts[0].staves[0].measures[0].voices[0].is_empty());
}

#[test]
fn playback_fixture_preserves_address_timing_and_measure_position() {
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let events = to_playback_events(&score, &options_at_120_bpm());
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].address.as_deref(), Some("0:0:0:0:0"));
    assert_eq!(events[0].time_beats, 0.0);
    assert_eq!(events[0].time_secs, 0.0);
    assert!((events[0].duration_beats - 1.0).abs() < f64::EPSILON);
    assert!((events[0].duration_secs - 0.5).abs() < f64::EPSILON);

    let position = compute_playback_position(&score, &options_at_120_bpm(), 0.75)
        .expect("position exists inside the fixture");
    assert_eq!(position.measure_index, 0);
    assert!(position.beat > 1.0);
}

#[test]
fn playback_fixture_preserves_measure_boundary_timing_and_order() {
    let score = parse_musicxml(TWO_MEASURE_FIXTURE).expect("two measure fixture parses");
    let events = to_playback_events(&score, &options_at_120_bpm());
    assert_eq!(events.len(), 2);
    assert_eq!(events[0].address.as_deref(), Some("0:0:0:0:0"));
    assert_eq!(events[1].address.as_deref(), Some("0:0:1:0:0"));
    assert_eq!(events[0].time_beats, 0.0);
    assert_eq!(events[1].time_beats, 4.0);
    assert_eq!(events[0].time_secs, 0.0);
    assert_eq!(events[1].time_secs, 2.0);
    let position = compute_playback_position(&score, &options_at_120_bpm(), 2.01)
        .expect("position exists just after the second measure boundary");
    assert_eq!(position.measure_index, 1);
    assert!(position.beat > 0.0);
}

#[test]
fn playback_events_cross_json_ipc_boundary() {
    let score = parse_musicxml(TWO_MEASURE_FIXTURE).expect("two measure fixture parses");
    let mut engine = None;
    let value = handle(
        Request::PlaybackEvents {
            score,
            bpm: Some(120),
            loop_region: None,
        },
        &mut engine,
    )
    .expect("PlaybackEvents request succeeds");
    let events = value
        .as_array()
        .expect("PlaybackEvents response is an array");
    assert_eq!(events.len(), 2);
    assert_eq!(events[0]["address"], "0:0:0:0:0");
    assert_eq!(events[1]["address"], "0:0:1:0:0");
    assert_eq!(events[1]["time_beats"], 4.0);
    assert_eq!(events[1]["time_secs"], 2.0);
}

#[test]
fn interchange_reports_cross_json_ipc_boundaries() {
    let mut engine = None;
    let musicxml = handle(
        Request::ParseMusicxmlReport {
            xml: FIXTURE.into(),
        },
        &mut engine,
    )
    .expect("MusicXML report request succeeds");
    assert_eq!(musicxml["format"], "musicxml");
    assert!(
        musicxml["score"]["parts"]
            .as_array()
            .is_some_and(|parts| !parts.is_empty())
    );

    let abc = handle(
        Request::ParseAbcReport {
            text: "X:1\nT:IPC ABC\nM:4/4\nL:1/4\nK:C\nC D E F |\n".into(),
        },
        &mut engine,
    )
    .expect("ABC report request succeeds");
    assert_eq!(abc["format"], "abc");
    assert_eq!(abc["score"]["metadata"]["title"], "IPC ABC");

    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let midi = handle(Request::SerializeMidiReport { score }, &mut engine)
        .expect("MIDI report request succeeds");
    assert_eq!(midi["format"], "midi");
    assert!(
        midi["output"]
            .as_array()
            .is_some_and(|bytes| !bytes.is_empty())
    );
}

fn temp_soundfont_path(name: &str, bytes: &[u8]) -> std::path::PathBuf {
    let dir =
        std::env::temp_dir().join(format!("acorde-composer-sf-{}-{name}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("temp dir");
    let path = dir.join(name);
    std::fs::write(&path, bytes).expect("write SoundFont fixture");
    path
}

fn inspect_path(
    path: &std::path::Path,
    max_bytes: Option<u64>,
) -> Result<serde_json::Value, String> {
    let mut engine = None;
    handle(
        Request::InspectSoundfont {
            data: None,
            path: Some(path.to_string_lossy().into_owned()),
            max_bytes,
            provider_version: "test-provider".into(),
            bank: Some(0),
            program: Some(0),
        },
        &mut engine,
    )
}

#[test]
fn soundfont_file_path_matches_inline_metadata() {
    let bytes = soundfont_fixture(false);
    let path = temp_soundfont_path("piano.sf2", &bytes);
    let value = inspect_path(&path, Some(1024 * 1024)).expect("path inspect succeeds");
    assert_eq!(value["format"], "sf2");
    assert_eq!(value["preset"]["name"], "Piano");
    let mut engine = None;
    let inline = handle(
        Request::InspectSoundfont {
            data: Some(bytes),
            path: None,
            max_bytes: None,
            provider_version: "test-provider".into(),
            bank: Some(0),
            program: Some(0),
        },
        &mut engine,
    )
    .expect("inline inspect succeeds");
    assert_eq!(value["checksum"], inline["checksum"]);
}

#[test]
fn soundfont_file_path_reports_structured_errors() {
    let bytes = soundfont_fixture(false);
    let path = temp_soundfont_path("limit.sf2", &bytes);
    let too_large = inspect_path(&path, Some(8)).expect_err("limit enforced");
    assert_eq!(
        too_large,
        format!("soundfont-file-too-large:{}:8", bytes.len())
    );
    assert_eq!(
        inspect_path(&path, None).expect_err("limit required"),
        "soundfont-file-limit-missing"
    );
    let missing = path.with_file_name("missing.sf2");
    assert_eq!(
        inspect_path(&missing, Some(1024)).expect_err("missing"),
        "soundfont-file-missing"
    );
    let wav = temp_soundfont_path("piano.wav", &bytes);
    assert_eq!(
        inspect_path(&wav, Some(1024 * 1024)).expect_err("extension"),
        "soundfont-file-unsupported-extension"
    );
    let dir = temp_soundfont_path("dir.sf2.keep", b"").with_file_name("folder.sf2");
    std::fs::create_dir_all(&dir).expect("dir");
    assert_eq!(
        inspect_path(&dir, Some(1024)).expect_err("not file"),
        "soundfont-file-not-file"
    );
    let malformed = temp_soundfont_path("bad.sf3", b"not a soundfont");
    assert!(inspect_path(&malformed, Some(1024)).is_err());
}

#[test]
fn soundfont_source_requires_exactly_one_input() {
    let mut engine = None;
    let error = handle(
        Request::InspectSoundfont {
            data: Some(soundfont_fixture(false)),
            path: Some("/tmp/piano.sf2".into()),
            max_bytes: Some(1024),
            provider_version: "test-provider".into(),
            bank: None,
            program: None,
        },
        &mut engine,
    )
    .expect_err("ambiguous source rejected");
    assert!(error.starts_with("soundfont-source-invalid"));
}

#[test]
fn soundfont_file_path_loads_asset_too_large_for_inline_json() {
    // 10 MiB padding chunk: as an inline JSON byte array this request would
    // be ~20+ MiB of zeros and commas, and far larger for real sample data.
    let mut bytes = soundfont_fixture(false);
    let padding = 10 * 1024 * 1024;
    bytes.extend(b"JUNK");
    bytes.extend((padding as u32).to_le_bytes());
    bytes.extend(std::iter::repeat_n(0xA5u8, padding));
    let path = temp_soundfont_path("large.sf2", &bytes);
    let value = inspect_path(&path, Some(64 * 1024 * 1024)).expect("large path inspect succeeds");
    assert_eq!(value["preset"]["name"], "Piano");
    let inline_json = serde_json::to_string(&bytes).expect("json");
    assert!(inline_json.len() > 25 * 1024 * 1024);
}

#[test]
fn soundfont_path_request_is_small_on_the_json_wire() {
    // A 9.5 MiB asset as an inline byte array exceeds 25 MiB of JSON; the
    // path form stays a few hundred bytes regardless of asset size.
    let request = serde_json::json!({ "op": "inspect_soundfont", "path": "/assets/UprightPianoKW.sf2", "max_bytes": 67108864u64, "provider_version": "acorde-soundfont/2.0.0" });
    let wire = serde_json::to_string(&request).expect("json");
    assert!(wire.len() < 256);
    let inline = serde_json::to_string(&vec![255u8; 9_500_000]).expect("json");
    assert!(inline.len() > 25 * 1024 * 1024);
    let parsed: Request = serde_json::from_str(&wire).expect("path request parses");
    assert!(matches!(
        parsed,
        Request::InspectSoundfont {
            data: None,
            path: Some(_),
            ..
        }
    ));
}

#[test]
fn soundfont_metadata_crosses_json_ipc_boundary() {
    let mut engine = None;
    let value = handle(
        Request::InspectSoundfont {
            data: Some(soundfont_fixture(false)),
            path: None,
            max_bytes: None,
            provider_version: "test-provider".into(),
            bank: Some(0),
            program: Some(0),
        },
        &mut engine,
    )
    .expect("SoundFont metadata request succeeds");
    assert_eq!(value["contract_version"], 1);
    assert_eq!(value["format"], "sf2");
    assert_eq!(value["provider_version"], "test-provider");
    assert_eq!(value["preset"]["name"], "Piano");
    assert_eq!(value["preset_count"], 1);
    assert!(
        value["diagnostics"]
            .as_array()
            .is_some_and(|items| items.is_empty())
    );
}

#[test]
fn soundfont_missing_preset_is_a_diagnostic_not_an_ipc_failure() {
    let mut engine = None;
    let value = handle(
        Request::InspectSoundfont {
            data: Some(soundfont_fixture(false)),
            path: None,
            max_bytes: None,
            provider_version: "test-provider".into(),
            bank: Some(0),
            program: Some(99),
        },
        &mut engine,
    )
    .expect("missing preset remains a valid metadata response");
    assert!(value["preset"].is_null());
    assert_eq!(value["diagnostics"][0], "missing-preset:0:99");
}

#[test]
fn soundfont_decoder_action_renderer_boundary_preserves_fixture_event() {
    #[derive(Debug)]
    struct FixtureError;
    impl std::fmt::Display for FixtureError {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("fixture error")
        }
    }
    impl std::error::Error for FixtureError {}
    struct FixtureDecoder;
    impl SampleDecoder for FixtureDecoder {
        type Error = FixtureError;
        fn decode(&self, _region: &SampleRegion) -> Result<DecodedSample, Self::Error> {
            DecodedSample::new(44_100, 1, vec![0, 8_192, -8_192, 0]).map_err(|_| FixtureError)
        }
    }
    struct FixtureRenderer {
        rendered: Vec<(u64, Option<String>, usize)>,
    }
    impl SampleRenderer for FixtureRenderer {
        type Error = FixtureError;
        fn render(
            &mut self,
            sample: &DecodedSample,
            action: &SampleAction,
        ) -> Result<(), Self::Error> {
            if let SampleAction::Start {
                voice_id, event, ..
            } = action
            {
                self.rendered
                    .push((*voice_id, event.address.clone(), sample.pcm_i16.len()));
            }
            Ok(())
        }
    }
    let region = {
        let mut value = base_region();
        value.sample_id = 7;
        value.start_frame = 0;
        value.end_frame = 4;
        value.key_min = 60;
        value.key_max = 60;
        value.velocity_min = 1;
        value.velocity_max = 127;
        value.root_key = 60;
        value.fine_tune_cents = 0;
        value.attenuation_db = 0.0;
        value.sample_rate = 44_100;
        value.compression = acorde_soundfont::SampleCompression::Pcm16;
        value.loop_points = None;
        value.attack_secs = 0.0;
        value.decay_secs = 0.0;
        value.sustain_level = 1.0;
        value.release_secs = 0.1;
        value
    };
    let event = {
        let mut value = PlaybackEvent::default();
        value.address = Some("0:0:0:0:0".into());
        value.source = None;
        value.source_voice_number = None;
        value.time_beats = 0.0;
        value.time_secs = 0.0;
        value.pitch_midi = 60;
        value.pitch_midi_cents = 0;
        value.pitch_bend_curve = Vec::new();
        value.post_note_pause_beats = 0.0;
        value.articulations = Vec::new();
        value.chord_symbol = None;
        value.guitar_technique = None;
        value.velocity = 100;
        value.duration_beats = 1.0;
        value.duration_secs = 0.5;
        value.pedal = false;
        value.part_index = 0;
        value.channel = 0;
        value.program = 0;
        value.instrument_id = None;
        value.is_metronome = false;
        value
    };
    let action = schedule_sample_note_on(3, event, &region, 1.0).expect("fixture region schedules");
    let sample = FixtureDecoder
        .decode(&region)
        .expect("fixture decoder returns bounded PCM");
    let mut renderer = FixtureRenderer {
        rendered: Vec::new(),
    };
    renderer
        .render(&sample, &action)
        .expect("fixture renderer accepts provider action");
    assert_eq!(renderer.rendered, vec![(3, Some("0:0:0:0:0".into()), 4)]);
}

#[test]
fn acorde_v1_1_0_preset_zone_mapping_preserves_playback_address() {
    let region = {
        let mut value = base_region();
        value.sample_id = 11;
        value.start_frame = 0;
        value.end_frame = 4;
        value.key_min = 60;
        value.key_max = 72;
        value.velocity_min = 1;
        value.velocity_max = 127;
        value.root_key = 60;
        value.fine_tune_cents = 0;
        value.attenuation_db = 0.0;
        value.sample_rate = 44_100;
        value.compression = acorde_soundfont::SampleCompression::Pcm16;
        value.loop_points = None;
        value.attack_secs = 0.0;
        value.decay_secs = 0.0;
        value.sustain_level = 1.0;
        value.release_secs = 0.1;
        value
    };
    let zone = SoundFontPresetZone::new(0, 0, region).expect("valid preset zone");
    let event = {
        let mut value = PlaybackEvent::default();
        value.address = Some("0:0:1:1:0".into());
        value.source = None;
        value.source_voice_number = None;
        value.time_beats = 0.0;
        value.time_secs = 0.0;
        value.pitch_midi = 64;
        value.pitch_midi_cents = 0;
        value.pitch_bend_curve = Vec::new();
        value.post_note_pause_beats = 0.0;
        value.articulations = Vec::new();
        value.chord_symbol = None;
        value.guitar_technique = None;
        value.velocity = 96;
        value.duration_beats = 1.0;
        value.duration_secs = 0.5;
        value.pedal = false;
        value.part_index = 0;
        value.channel = 0;
        value.program = 0;
        value.instrument_id = None;
        value.is_metronome = false;
        value
    };
    let action =
        schedule_preset_note_on(7, event, &[zone], 0, 0, 1.0).expect("preset zone schedules");
    match action {
        SampleAction::Start {
            voice_id,
            sample_id,
            event,
            ..
        } => {
            assert_eq!(voice_id, 7);
            assert_eq!(sample_id, 11);
            assert_eq!(event.address.as_deref(), Some("0:0:1:1:0"));
        }
        _ => panic!("expected start action"),
    }
}

#[test]
fn acorde_v1_0_7_decodes_and_renders_sf2_pcm_fixture() {
    let mut sf2 = b"RIFFxxxxsfbk".to_vec();
    sf2.extend(b"LIST".as_slice());
    sf2.extend(20u32.to_le_bytes());
    sf2.extend(b"sdta".as_slice());
    sf2.extend(b"smpl".as_slice());
    sf2.extend(8u32.to_le_bytes());
    for value in [1000i16, -1000, 2000, -2000] {
        sf2.extend(value.to_le_bytes());
    }
    let sample = decode_sf2_pcm16(&sf2, 0, 4, 2, 1).expect("acorde decodes SF2 PCM");
    let region = {
        let mut value = base_region();
        value.sample_id = 9;
        value.start_frame = 0;
        value.end_frame = 4;
        value.key_min = 60;
        value.key_max = 60;
        value.velocity_min = 1;
        value.velocity_max = 127;
        value.root_key = 60;
        value.fine_tune_cents = 0;
        value.attenuation_db = 0.0;
        value.sample_rate = 2;
        value.compression = acorde_soundfont::SampleCompression::Pcm16;
        value.loop_points = None;
        value.attack_secs = 0.0;
        value.decay_secs = 0.0;
        value.sustain_level = 1.0;
        value.release_secs = 0.0;
        value
    };
    let event = {
        let mut value = PlaybackEvent::default();
        value.address = Some("0:0:0:1:0".into());
        value.source = None;
        value.source_voice_number = None;
        value.time_beats = 0.0;
        value.time_secs = 0.0;
        value.pitch_midi = 60;
        value.pitch_midi_cents = 0;
        value.pitch_bend_curve = Vec::new();
        value.post_note_pause_beats = 0.0;
        value.articulations = Vec::new();
        value.chord_symbol = None;
        value.guitar_technique = None;
        value.velocity = 127;
        value.duration_beats = 1.0;
        value.duration_secs = 1.0;
        value.pedal = false;
        value.part_index = 0;
        value.channel = 0;
        value.program = 0;
        value.instrument_id = None;
        value.is_metronome = false;
        value
    };
    let action =
        schedule_sample_note_on(4, event, &region, 1.0).expect("acorde schedules sample action");
    let rendered = render_sample_action(&sample, &action, 2).expect("acorde renders sample action");
    assert_eq!(rendered, vec![1000, -1000]);
}

#[test]
fn soundfont_decode_request_crosses_engine_json_boundary() {
    let mut sf2 = b"RIFFxxxxsfbk".to_vec();
    sf2.extend(b"LIST".as_slice());
    sf2.extend(16u32.to_le_bytes());
    sf2.extend(b"sdta".as_slice());
    sf2.extend(b"smpl".as_slice());
    sf2.extend(4u32.to_le_bytes());
    for value in [123i16, -456] {
        sf2.extend(value.to_le_bytes());
    }
    let mut engine = None;
    let value = handle(
        Request::DecodeSoundfontSample {
            format: "sf2".into(),
            data: sf2,
            start_frame: Some(0),
            end_frame: Some(2),
            sample_rate: 2,
            channels: 1,
        },
        &mut engine,
    )
    .expect("decode request succeeds");
    assert_eq!(value["sample_rate"], 2);
    assert_eq!(value["channels"], 1);
    assert_eq!(value["pcm_i16"], serde_json::json!([123, -456]));
}

#[test]
fn soundfont_sf3_decode_request_crosses_engine_json_boundary() {
    let value = handle(
        Request::DecodeSoundfontSample {
            format: "sf3".into(),
            data: include_bytes!("../../acorde/tests/fixtures/synthetic.sf3").to_vec(),
            start_frame: None,
            end_frame: None,
            sample_rate: 8_000,
            channels: 2,
        },
        &mut None,
    )
    .expect("SF3 decode request succeeds");
    assert_eq!(value["sample_rate"], 8_000);
    assert_eq!(value["channels"], 2);
    assert!(
        value["pcm_i16"]
            .as_array()
            .is_some_and(|samples| !samples.is_empty())
    );
}

fn soundfont_playback_event(key: u8, velocity: u8) -> PlaybackEvent {
    {
        let mut value = PlaybackEvent::default();
        value.address = Some("0:0:0:0:0".into());
        value.source = None;
        value.source_voice_number = Some(1);
        value.time_beats = 0.0;
        value.time_secs = 0.0;
        value.pitch_midi = key;
        value.pitch_midi_cents = 0;
        value.pitch_bend_curve = Vec::new();
        value.post_note_pause_beats = 0.0;
        value.articulations = Vec::new();
        value.chord_symbol = None;
        value.guitar_technique = None;
        value.velocity = velocity;
        value.duration_beats = 1.0;
        value.duration_secs = 0.5;
        value.pedal = false;
        value.part_index = 0;
        value.channel = 0;
        value.program = 0;
        value.instrument_id = None;
        value.is_metronome = false;
        value
    }
}

#[test]
fn materialized_sf2_prepares_real_pcm_for_the_web_audio_boundary() {
    let data = std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../acorde/tests/fixtures/UprightPianoKW-small-20190703.sf2"
    ))
    .expect("real CC0 SF2 fixture");
    let materialized = load_materialized(&data, "fixture-provider").expect("real SF2 materializes");
    let preset = materialized.asset.presets.first().expect("SF2 preset");
    let zone = materialized
        .zones()
        .iter()
        .find(|zone| zone.bank == preset.bank && zone.program == preset.program)
        .expect("SF2 zone");
    let key = zone.region.key_min;
    let velocity = zone.region.velocity_min.max(1);
    let value = handle(
        Request::PrepareSoundfontPlayback {
            data: Some(data),
            path: None,
            max_bytes: None,
            provider_version: "fixture-provider".into(),
            bank: preset.bank,
            program: preset.program,
            channels: 1,
            events: vec![soundfont_playback_event(key, velocity)],
        },
        &mut None,
    )
    .expect("SF2 playback prep");
    assert_eq!(value["snapshot"]["format"], "Sf2");
    assert!(
        value["events"]
            .as_array()
            .is_some_and(|events| !events.is_empty())
    );
    assert!(
        value["events"][0]["soundfont_sample_key"]
            .as_str()
            .is_some()
    );
    assert!(
        value["samples"]
            .as_object()
            .is_some_and(|samples| samples.values().any(|sample| sample["pcm"]
                .as_array()
                .is_some_and(|pcm| pcm
                    .iter()
                    .any(|value| value.as_f64().is_some_and(|sample| sample != 0.0)))))
    );
}

#[test]
fn materialized_sf3_prepares_real_pcm_with_explicit_host_channel_layout() {
    let data = std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../acorde/tests/fixtures/FluidR3Mono_GM.sf3"
    ))
    .expect("real SF3 fixture");
    let materialized = load_materialized(&data, "fixture-provider").expect("real SF3 materializes");
    let zone = materialized.zones().first().expect("SF3 zone");
    let value = handle(
        Request::PrepareSoundfontPlayback {
            data: Some(data),
            path: None,
            max_bytes: None,
            provider_version: "fixture-provider".into(),
            bank: zone.bank,
            program: zone.program,
            channels: 1,
            events: vec![soundfont_playback_event(
                zone.region.key_min,
                zone.region.velocity_min.max(1),
            )],
        },
        &mut None,
    )
    .expect("SF3 playback prep");
    assert_eq!(value["snapshot"]["format"], "Sf3");
    assert_eq!(value["channel_layout"], "host-supplied");
    assert!(
        value["events"]
            .as_array()
            .is_some_and(|events| !events.is_empty())
    );
    assert!(
        value["events"][0]["soundfont_sample_key"]
            .as_str()
            .is_some()
    );
    assert!(
        value["samples"]
            .as_object()
            .is_some_and(|samples| samples.values().any(|sample| sample["pcm"]
                .as_array()
                .is_some_and(|pcm| pcm
                    .iter()
                    .any(|value| value.as_f64().is_some_and(|sample| sample != 0.0)))))
    );
}

#[test]
fn svg_render_and_metadata_preserve_geometry_and_accessible_text() {
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let svg = render_svg(
        &score,
        &SvgRenderOptions {
            width: 900.0,
            ..Default::default()
        },
    )
    .expect("SVG renders");
    assert!(svg.starts_with("<svg"));
    assert!(svg.contains("width=\"900"));
    assert!(svg.contains("viewBox=\""));
    assert!(svg.contains("data-acorde-kind=\"note\""));

    let layout = compute_layout(&score, &LayoutConfig::default());
    let metadata = render_svg_metadata(
        &score,
        &layout,
        &SvgRenderOptions {
            width: 900.0,
            ..Default::default()
        },
    )
    .expect("SVG metadata renders");
    assert_eq!(metadata.note_count, 2);
    assert_eq!(metadata.measure_count, 1);
    assert!(!metadata.accessible_text.is_empty());
}

#[test]
fn notation_commands_cross_json_ipc_boundary() {
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let mut engine = None;
    handle(Request::LoadScore { score }, &mut engine).expect("score loads");
    let command: Command = serde_json::from_value(serde_json::json!({
        "type": "set_dynamic",
        "part_index": 0,
        "staff_index": 0,
        "measure_index": 0,
        "voice": 0,
        "note_index": 0,
        "dynamic": "Mf"
    }))
    .expect("Composer command schema matches acorde");
    let value = handle(
        Request::ApplyCommand {
            patch: false,
            command,
            label: Some("SetDynamic".into()),
        },
        &mut engine,
    )
    .expect("command applies");
    assert_eq!(
        value["parts"][0]["staves"][0]["measures"][0]["voices"][0][0]["dynamic"],
        "Mf"
    );

    let clear_repeat: Command = serde_json::from_value(serde_json::json!({
        "type": "set_barline",
        "measure_index": 0,
        "side": "left",
        "barline": "Normal"
    }))
    .expect("Composer repeat-clear schema matches acorde");
    handle(
        Request::ApplyCommand {
            patch: false,
            command: clear_repeat,
            label: Some("ClearBarline".into()),
        },
        &mut engine,
    )
    .expect("repeat clear command applies");

    let clear_ottava: Command = serde_json::from_value(serde_json::json!({
        "type": "set_ottava",
        "part_index": 0,
        "staff_index": 0,
        "measure_index": 0,
        "voice": 0,
        "note_index": 0,
        "ottava_start": null,
        "ottava_end": false
    }))
    .expect("Composer ottava-clear schema matches acorde");
    handle(
        Request::ApplyCommand {
            patch: false,
            command: clear_ottava,
            label: Some("ClearOttava".into()),
        },
        &mut engine,
    )
    .expect("ottava clear command applies");
}

#[test]
fn multi_voice_fixture_preserves_voice_structure_and_roundtrip() {
    let parsed =
        parse_musicxml_with_report(MULTI_VOICE_FIXTURE).expect("multi voice fixture parses");
    assert!(parsed.diagnostics.is_empty());
    let measure = &parsed.score.parts[0].staves[0].measures[0];
    assert!(measure.voices.len() >= 2);
    assert!(measure.voices[0].len() >= 2);
    assert!(measure.voices.iter().skip(1).any(|voice| !voice.is_empty()));

    let exported =
        serialize_musicxml_with_report(&parsed.score).expect("multi voice fixture serializes");
    assert!(exported.output.contains("<backup>"));
    assert!(exported.output.contains("<voice>1</voice>"));
    assert!(exported.output.contains("<voice>2</voice>"));
    let reparsed =
        parse_musicxml_with_report(&exported.output).expect("serialized multi voice XML reparses");
    let round_tripped = &reparsed.score.parts[0].staves[0].measures[0];
    assert_eq!(round_tripped.voices.len(), measure.voices.len());
    assert!(
        round_tripped
            .voices
            .iter()
            .skip(1)
            .flatten()
            .any(|item| item.is_rest)
    );
}

#[test]
fn multi_voice_fixture_preserves_playback_addresses() {
    let parsed =
        parse_musicxml_with_report(MULTI_VOICE_FIXTURE).expect("multi voice fixture parses");
    let events = to_playback_events(&parsed.score, &PlaybackOptions::default());
    assert!(events.iter().any(|event| {
        event
            .address
            .as_deref()
            .is_some_and(|address| address.split(':').nth(3).is_some_and(|voice| voice != "0"))
    }));
}

#[test]
fn multi_voice_edit_keeps_source_voice_numbers_timing_and_playback_identity() {
    let parsed =
        parse_musicxml_with_report(MULTI_VOICE_FIXTURE).expect("multi voice fixture parses");
    let mut engine = None;
    handle(
        Request::LoadScore {
            score: parsed.score,
        },
        &mut engine,
    )
    .expect("multi voice score loads");
    let add_note: Command = serde_json::from_value(serde_json::json!({
        "type": "add_note", "part_index": 0, "staff_index": 0, "measure_index": 0,
        "voice": 1, "position": 1, "pitch": { "step": "D", "octave": 3, "alter": 0 },
        "duration": "Quarter", "dot_count": 0, "is_rest": false, "tuplet": null
    }))
    .expect("voice two add-note command deserializes");
    handle(
        Request::ApplyCommand {
            patch: false,
            command: add_note,
            label: Some("AddNote".into()),
        },
        &mut engine,
    )
    .expect("voice two note inserts");
    let exported = handle(Request::SerializeCurrent, &mut engine).expect("edited score serializes");
    let xml = exported.as_str().expect("MusicXML string");
    assert!(xml.contains("<voice>1</voice>"));
    assert!(xml.contains("<voice>2</voice>"));
    assert!(xml.contains("<backup>"));
    let reparsed = parse_musicxml_with_report(xml).expect("edited MusicXML reparses");
    let measure = &reparsed.score.parts[0].staves[0].measures[0];
    assert_eq!(measure.source_voice_numbers[0], Some(1));
    assert_eq!(measure.source_voice_numbers[1], Some(2));
    let events = to_playback_events(&reparsed.score, &PlaybackOptions::default());
    assert!(events.iter().any(|event| {
        event.source_voice_number == Some(2)
            && event
                .source
                .as_ref()
                .is_some_and(|source| source.voice == 1)
    }));
}

#[test]
fn advanced_notation_commands_roundtrip_glissando_and_cross_staff() {
    let parsed =
        parse_musicxml_with_report(ADVANCED_NOTATION_FIXTURE).expect("advanced fixture parses");
    assert!(parsed.diagnostics.is_empty());
    assert_eq!(parsed.score.parts[0].staves.len(), 1);
    assert_eq!(
        parsed.score.parts[0].staves[0].measures[0].voices[1][0]
            .cross_staff
            .as_ref()
            .map(|value| value.target_staff),
        Some(1)
    );
    let mut engine = None;
    handle(
        Request::LoadScore {
            score: parsed.score.clone(),
        },
        &mut engine,
    )
    .expect("advanced score loads");
    let glissando: Command = serde_json::from_value(serde_json::json!({
        "type": "set_glissando", "part_index": 0, "staff_index": 0, "measure_index": 0,
        "voice": 0, "note_index": 0, "start": true, "end": false
    }))
    .expect("glissando command deserializes");
    handle(
        Request::ApplyCommand {
            patch: false,
            command: glissando,
            label: Some("SetGlissando".into()),
        },
        &mut engine,
    )
    .expect("glissando applies");
    let exported =
        handle(Request::SerializeCurrent, &mut engine).expect("edited advanced score serializes");
    let xml = exported.as_str().expect("serialized MusicXML string");
    assert!(xml.contains("<glissando"));
    assert!(xml.contains("<staff>2</staff>"));
    let reparsed = parse_musicxml_with_report(xml).expect("advanced XML reparses");
    let notes: Vec<_> = reparsed
        .score
        .parts
        .iter()
        .flat_map(|part| part.staves.iter())
        .flat_map(|staff| staff.measures.iter())
        .flat_map(|measure| measure.voices.iter())
        .flat_map(|voice| voice.iter())
        .collect();
    assert!(notes.iter().any(|note| note.glissando_start));
    assert!(
        notes
            .iter()
            .any(|note| note.cross_staff.as_ref().map(|value| value.target_staff) == Some(1))
    );
}

#[test]
fn typed_spanner_update_remove_and_undo_cross_the_composer_engine_boundary() {
    let parsed = parse_musicxml_with_report(ADVANCED_NOTATION_FIXTURE)
        .expect("typed spanner fixture parses");
    let mut updated = parsed
        .score
        .spanners
        .first()
        .expect("fixture has a typed spanner")
        .clone();
    updated.text = Some("port.".into());
    updated.line_type = Some("wavy".into());
    let mut engine = None;
    handle(
        Request::LoadScore {
            score: parsed.score,
        },
        &mut engine,
    )
    .expect("typed spanner score loads");
    let update: Command =
        serde_json::from_value(serde_json::json!({ "type": "update_spanner", "spanner": updated }))
            .expect("update spanner command deserializes");
    handle(
        Request::ApplyCommand {
            patch: false,
            command: update,
            label: Some("UpdateSpanner".into()),
        },
        &mut engine,
    )
    .expect("spanner update applies");
    let updated_xml =
        handle(Request::SerializeCurrent, &mut engine).expect("updated spanner serializes");
    assert!(
        updated_xml
            .as_str()
            .is_some_and(|xml| xml.contains("port.") && xml.contains("line-type=\"wavy\""))
    );
    handle(Request::Undo, &mut engine).expect("spanner update undoes");
    let restored_xml =
        handle(Request::SerializeCurrent, &mut engine).expect("restored spanner serializes");
    assert!(
        restored_xml
            .as_str()
            .is_some_and(|xml| xml.contains("gliss.") && !xml.contains("port."))
    );
    handle(Request::Redo, &mut engine).expect("spanner update redoes");
    let remove: Command =
        serde_json::from_value(serde_json::json!({ "type": "remove_spanner", "id": updated.id }))
            .expect("remove spanner command deserializes");
    let removed = handle(
        Request::ApplyCommand {
            patch: false,
            command: remove,
            label: Some("RemoveSpanner".into()),
        },
        &mut engine,
    )
    .expect("spanner removal applies");
    assert!(removed["spanners"].as_array().is_some_and(Vec::is_empty));
    let restored = handle(Request::Undo, &mut engine).expect("spanner removal undoes");
    assert!(
        restored["spanners"]
            .as_array()
            .is_some_and(|spanners| spanners.len() == 1 && spanners[0]["text"] == "port.")
    );
    let reloaded = handle(Request::SerializeCurrent, &mut engine)
        .expect("restored updated spanner serializes");
    assert!(
        reloaded
            .as_str()
            .is_some_and(|xml| xml.contains("port.") && xml.contains("<glissando"))
    );
}

#[test]
fn advanced_notation_svg_contains_glissando_and_accessible_geometry() {
    let parsed =
        parse_musicxml(ADVANCED_NOTATION_FIXTURE).expect("advanced fixture parses for SVG");
    let svg = render_svg(
        &parsed,
        &SvgRenderOptions {
            width: 1200.0,
            ..Default::default()
        },
    )
    .expect("advanced SVG renders");
    assert!(svg.contains("acorde-glissando"));
    assert!(svg.contains("data-acorde-kind=\"note\""));
    assert!(svg.contains("viewBox=\""));
    let layout = compute_layout(&parsed, &LayoutConfig::default());
    let metadata = render_svg_metadata(
        &parsed,
        &layout,
        &SvgRenderOptions {
            width: 1200.0,
            ..Default::default()
        },
    )
    .expect("advanced SVG metadata renders");
    assert!(metadata.note_count >= 3);
    assert!(!metadata.accessible_text.is_empty());
}

#[test]
fn adaptive_current_render_survives_measure_growth_and_narrow_widths() {
    let score = parse_musicxml(FIXTURE).expect("adaptive render fixture parses");
    let mut engine = None;
    handle(Request::LoadScore { score }, &mut engine).expect("adaptive render fixture loads");
    for after_index in 0..99 {
        let command: Command = serde_json::from_value(serde_json::json!({
            "type": "add_measure", "after_index": after_index
        }))
        .expect("add-measure command deserializes");
        handle(
            Request::ApplyCommand {
                patch: false,
                command,
                label: Some("AddMeasure".into()),
            },
            &mut engine,
        )
        .expect("measure growth remains valid");
        if after_index == 2 {
            let four_measures = current_engine(&engine).expect("four-measure score stays loaded");
            assert_eq!(four_measures.score.parts[0].staves[0].measures.len(), 4);
            let svg = render_current_adaptive(&four_measures.score, 560.0, 10.0, 4, true)
                .expect("fourth measure does not trigger a width allocation failure");
            assert!(svg.contains("<svg"));
        }
    }
    let state = current_engine(&engine).expect("grown score stays loaded");
    assert_eq!(state.score.parts[0].staves[0].measures.len(), 100);
    for width in [560.0, 699.0, 700.0, 900.0, 1200.0, 1600.0] {
        let svg = render_current_adaptive(&state.score, width, 10.0, 4, true)
            .expect("adaptive density renders a 100-measure score");
        assert!(svg.contains("<svg"));
    }
    for measure_index in (50..100).rev() {
        let command: Command = serde_json::from_value(serde_json::json!({
            "type": "delete_measure", "measure_index": measure_index
        }))
        .expect("delete-measure command deserializes");
        handle(
            Request::ApplyCommand {
                patch: false,
                command,
                label: Some("DeleteMeasure".into()),
            },
            &mut engine,
        )
        .expect("measure deletion remains valid");
    }
    let reduced = current_engine(&engine).expect("reduced score stays loaded");
    assert_eq!(reduced.score.parts[0].staves[0].measures.len(), 50);
    let svg = render_current_adaptive(&reduced.score, 560.0, 10.0, 4, true)
        .expect("reduced score renders at the narrow boundary");
    assert!(svg.contains("<svg"));

    handle(Request::Undo, &mut engine).expect("measure deletion undoes");
    let restored = current_engine(&engine).expect("undo keeps score loaded");
    assert_eq!(restored.score.parts[0].staves[0].measures.len(), 51);
    let svg = render_current_adaptive(&restored.score, 900.0, 10.0, 4, true)
        .expect("undone score renders without corrupting history");
    assert!(svg.contains("<svg"));
}

#[test]
fn replacing_the_score_is_one_undo_step_that_keeps_earlier_edits() {
    let mut session = EngineSession::new();
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let mut call = |request: serde_json::Value| -> serde_json::Value {
        let response: serde_json::Value =
            serde_json::from_str(&session.handle_json(&request.to_string())).unwrap();
        assert_eq!(response["ok"], true, "{response}");
        response["result"].clone()
    };
    let tempo = |bpm: u16| {
        serde_json::json!({"op": "apply_command", "label": "SetTempo",
                "command": {"type": "set_tempo", "bpm": bpm}})
    };
    call(serde_json::json!({"op": "load_score", "score": score}));
    let first = call(tempo(80));
    let mut other = score.clone();
    other.metadata.title = "Replaced".into();
    let replaced = call(serde_json::json!({"op": "replace_score", "score": other}));
    let edited = call(tempo(90));
    let undo = serde_json::json!({"op": "undo"});
    let redo = serde_json::json!({"op": "redo"});
    assert_eq!(call(undo.clone()), replaced);
    assert_eq!(call(undo.clone()), first);
    call(undo.clone());
    assert_eq!(call(redo.clone()), first);
    assert_eq!(call(redo.clone()), replaced);
    assert_eq!(call(redo), edited);
}

#[test]
fn session_round_trips_json_requests() {
    let mut session = EngineSession::new();
    let response: serde_json::Value =
        serde_json::from_str(&session.handle_json(r#"{"op":"inspect_engine"}"#)).unwrap();
    assert_eq!(response["ok"], true);
    assert_eq!(response["result"]["ready"], true);
    let response: serde_json::Value =
        serde_json::from_str(&session.handle_json("not json")).unwrap();
    assert_eq!(response["ok"], false);
    assert!(
        response["error"]
            .as_str()
            .unwrap()
            .starts_with("invalid request")
    );
}

#[test]
fn session_attaches_out_of_band_bytes() {
    let mut session = EngineSession::new();
    let midi = serialize_midi(&parse_musicxml(FIXTURE).unwrap()).unwrap();
    let response: serde_json::Value =
        serde_json::from_str(&session.handle_json_with_bytes(r#"{"op":"parse_midi"}"#, midi))
            .unwrap();
    assert_eq!(response["ok"], true, "{response}");
    let response: serde_json::Value =
        serde_json::from_str(&session.handle_json_with_bytes(r#"{"op":"undo"}"#, vec![1, 2, 3]))
            .unwrap();
    assert_eq!(response["ok"], false);
    let response: serde_json::Value = serde_json::from_str(&session.handle_json_with_bytes(
        r#"{"op":"inspect_soundfont","path":"/x.sf2","max_bytes":1,"provider_version":"1"}"#,
        vec![0],
    ))
    .unwrap();
    assert_eq!(response["ok"], false);
    assert!(response["error"].as_str().unwrap().contains("conflicts"));
}

#[test]
fn exports_every_paper_size_as_a_pdf_with_japanese_text() {
    let text = include_bytes!("../../src/fonts/NotoSans-Regular.ttf");
    let fallback = include_bytes!("../../src/fonts/NotoSansJP-Regular.ttf");
    let mut score = parse_musicxml(FIXTURE).expect("fixture parses");
    score.metadata.title = "荒城の月".into();
    for paper in ["a4", "a3", "a5", "letter"] {
        let value = handle(
            Request::ExportPdf {
                score: score.clone(),
                paper: paper.into(),
                landscape: paper == "a5",
                margin_mm: 14.0,
                font_bytes: text.len(),
                fallback_bytes: Vec::new(),
                data: [text.as_slice(), fallback.as_slice()].concat(),
            },
            &mut None,
        )
        .unwrap_or_else(|error| panic!("{paper}: {error}"));
        assert_eq!(value["pages"], 1, "{paper}");
        let pdf = base64::engine::general_purpose::STANDARD
            .decode(value["pdf_base64"].as_str().expect("base64 PDF"))
            .expect("valid base64");
        assert!(pdf.starts_with(b"%PDF"), "{paper}");
        // Read the file back with harumi. Text is drawn as glyph outlines,
        // so the Japanese title is checked on the rendered page.
        let document = harumi::Document::from_bytes(&pdf).expect("PDF reads back");
        assert_eq!(document.page_count(), 1, "{paper}");
        assert_eq!(
            document.metadata().expect("metadata").title.as_deref(),
            Some("荒城の月")
        );
        assert!(pdf.len() < 1_000_000, "{paper}: {} bytes", pdf.len());
    }
}

#[test]
fn pdf_draws_different_japanese_titles_differently() {
    // Missing glyphs would come out as the same boxes for any title of the
    // same length.
    let text = include_bytes!("../../src/fonts/NotoSans-Regular.ttf");
    let fallback = include_bytes!("../../src/fonts/NotoSansJP-Regular.ttf");
    let render = |title: &str| {
        let mut score = parse_musicxml(FIXTURE).expect("fixture parses");
        score.metadata.title = title.into();
        let value = export_pdf(
            &score,
            print_config("a4", false, 14.0).unwrap(),
            text,
            &[fallback],
        )
        .expect("PDF");
        let pdf = base64::engine::general_purpose::STANDARD
            .decode(value["pdf_base64"].as_str().expect("base64 PDF"))
            .expect("valid base64");
        let page = harumi::Document::from_bytes(&pdf)
            .expect("PDF reads back")
            .render_page(1, &harumi::RenderOptions::new().with_scale(1.0))
            .expect("page renders");
        assert!(page.warnings.is_empty(), "{:?}", page.warnings);
        page.data
    };
    let ink = |data: &[u8]| data.chunks(4).filter(|px| px[3] > 0 && px[0] < 128).count();
    let first = render("荒城の月");
    assert!(ink(&first) > 500, "page is blank");
    assert_ne!(first, render("赤蜻蛉夕"));
}

#[test]
fn chord_names_keep_their_quality_and_bass() {
    let kinds: Vec<_> = [
        "C", "Am", "G7", "Am7", "Bdim", "Cmaj7", "C/E", "Dsus4", "F#m7b5",
    ]
    .iter()
    .map(|name| {
        let chord = parse_chord_name(name).expect("chord name reads");
        (chord.root, chord.kind, chord.bass)
    })
    .collect();
    assert_eq!(
        kinds,
        [
            ("C", "major", None),
            ("A", "minor", None),
            ("G", "dominant", None),
            ("A", "minor-seventh", None),
            ("B", "diminished", None),
            ("C", "major-seventh", None),
            ("C", "major", Some("E")),
            ("D", "suspended-fourth", None),
            ("F#", "half-diminished", None),
        ]
    );
    assert!(parse_chord_name("H7").is_none());
    assert!(parse_chord_name("Cfoo").is_none());
}

#[test]
fn standard_bass_simplifies_chords_only_when_asked() {
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let chords = vec!["Csus4 G7".to_string()];
    let refused = arrange(&score, "held-chord", &chords, false, None).expect_err("needs consent");
    assert_eq!(refused, "chords-need-simplifying: measure 1: Csus4");
    let value = arrange(&score, "held-chord", &chords, true, None).expect("arranges");
    assert_eq!(
        value["simplified"],
        serde_json::json!([{ "measure": 1, "from": "Csus4", "to": "C" }])
    );
}

#[test]
fn arranges_an_accompaniment_under_a_melody_without_changing_it() {
    let bar = "<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note>".repeat(4);
    let xml = format!(
        "<score-partwise version=\"4.0\"><part-list><score-part id=\"P1\"><part-name>Melody</part-name></score-part></part-list><part id=\"P1\"><measure number=\"1\"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>{bar}</measure><measure number=\"2\">{bar}</measure></part></score-partwise>"
    );
    let score = parse_musicxml(&xml).expect("melody parses");
    let presets = handle(Request::ArrangementPresets, &mut None).expect("presets");
    for preset in presets["presets"].as_array().expect("preset list") {
        let id = preset["id"].as_str().expect("preset id");
        let value = handle(
            Request::Arrange {
                score: score.clone(),
                preset: id.into(),
                chords: vec!["C".into(), "Am".into()],
                simplify: false,
                bass_buttons: None,
            },
            &mut None,
        )
        .expect("arrange request");
        assert!(id != "bass-pulse" || !value["score"].is_null(), "{value}");
        // Waltz patterns need triple time; the rest must produce notes.
        if value["score"].is_null() {
            assert!(!value["diagnostics"].as_array().unwrap().is_empty(), "{id}");
        } else {
            assert!(
                !value["generated_notes"].as_array().unwrap().is_empty(),
                "{id}"
            );
        }
    }
}

#[test]
fn standard_bass_plays_combined_chords_as_written() {
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    for chord in ["Cdim", "Cdim7", "Cm7", "Cmaj7"] {
        let value = arrange(&score, "held-chord", &[chord.to_string()], false, None)
            .unwrap_or_else(|error| panic!("{chord}: {error}"));
        assert!(!value["score"].is_null(), "{chord}: {value}");
        assert_eq!(value["simplified"], serde_json::json!([]), "{chord}");
    }
}

#[test]
fn chords_start_on_the_beat_they_are_given() {
    let bar = "<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note>".repeat(4);
    let xml = format!(
        "<score-partwise version=\"4.0\"><part-list><score-part id=\"P1\"><part-name>M</part-name></score-part></part-list><part id=\"P1\"><measure number=\"1\"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>{bar}</measure></part></score-partwise>"
    );
    let score = parse_musicxml(&xml).expect("melody parses");
    let starts = |entry: &str| {
        let value = arrange(&score, "held-chord", &[entry.to_string()], false, None)
            .unwrap_or_else(|error| panic!("{entry}: {error}"));
        let result: Score = serde_json::from_value(value["score"].clone()).expect("a score");
        let mut offset = 0.0;
        let mut changes: Vec<(f64, u8)> = Vec::new();
        for note in &result.parts[0].staves[1].measures[0].voices[0] {
            let lowest = note.pitches.iter().map(|p| p.to_midi()).min().unwrap_or(0);
            let class = (lowest % 12) as u8;
            if !note.is_rest && changes.last().is_none_or(|last| last.1 != class) {
                changes.push((offset, class));
            }
            offset += note.beats();
        }
        changes
    };
    assert_eq!(starts("C G@2"), vec![(0.0, 0), (1.0, 7)]);
    assert_eq!(starts("C G@4"), vec![(0.0, 0), (3.0, 7)]);
    assert_eq!(starts("C F@2 G@4"), vec![(0.0, 0), (1.0, 5), (3.0, 7)]);
    assert_eq!(starts("C G"), vec![(0.0, 0), (2.0, 7)]);
    for bad in ["C G@5", "C@3 G@2", "C@2 G", "C G@x"] {
        assert!(
            arrange(&score, "held-chord", &[bad.to_string()], false, None).is_err(),
            "{bad}"
        );
    }
}

#[test]
fn a_small_instrument_refuses_chords_it_has_no_buttons_for() {
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let play = |chord: &str, buttons: Option<u16>| {
        arrange(&score, "held-chord", &[chord.to_string()], false, buttons)
    };
    assert!(play("C", Some(12)).is_ok());
    assert_eq!(
        play("F#", Some(12)).expect_err("no F# column"),
        "chords-outside-instrument(12): measure 1: F#"
    );
    assert!(play("Cm7", Some(8)).is_err(), "no Eb major button");
    assert!(play("Cm7", Some(48)).is_ok());
    assert!(play("F#", Some(120)).is_ok());
    assert!(play("F#", None).is_ok());
}

#[test]
fn rejects_an_unknown_chord_name() {
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let error = handle(
        Request::Arrange {
            score,
            preset: "bass-pulse".into(),
            chords: vec!["H".into()],
            simplify: false,
            bass_buttons: None,
        },
        &mut None,
    )
    .expect_err("unknown chord");
    assert!(error.contains("measure 1"), "{error}");
}

#[test]
fn a_transposing_instrument_rewrites_notes_and_keeps_the_sound() {
    let source = parse_musicxml(FIXTURE).expect("fixture parses");
    let sounding = |score: &Score| {
        score.parts[0].staves[0]
            .measures
            .iter()
            .flat_map(|measure| &measure.voices)
            .flatten()
            .flat_map(|note| &note.pitches)
            .map(|pitch| {
                i32::from(pitch.to_midi()) + i32::from(score.parts[0].staves[0].transpose_semitones)
            })
            .collect::<Vec<_>>()
    };
    let change = |score: Score, semitones: i8| -> Score {
        let value = handle(
            Request::SetInstrument {
                score,
                part_index: 0,
                semitones,
            },
            &mut None,
        )
        .expect("instrument changes");
        serde_json::from_value(value).expect("a score")
    };
    let clarinet = change(source.clone(), -2);
    assert_eq!(sounding(&clarinet), sounding(&source));
    let written = clarinet.parts[0].staves[0].measures[0]
        .key_sig
        .as_ref()
        .expect("written key");
    assert_eq!(
        written.fifths,
        source.settings.key_signature.fifths + 2,
        "B flat instruments read two sharps more"
    );
    assert_eq!(
        clarinet.settings.key_signature.fifths,
        source.settings.key_signature.fifths
    );
    // It survives MusicXML and can be turned back into concert pitch.
    let xml = serialize_musicxml(&clarinet).expect("serializes");
    let reopened = parse_musicxml(&xml).expect("reopens");
    assert_eq!(reopened.parts[0].staves[0].transpose_semitones, -2);
    assert_eq!(sounding(&reopened), sounding(&source));
    let concert = change(clarinet, 0);
    assert_eq!(sounding(&concert), sounding(&source));
    assert_eq!(concert.parts[0].staves[0].transpose_semitones, 0);
}

#[test]
fn page_view_pages_keep_the_addresses_the_editor_needs() {
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let value = render_pages(
        &score,
        print_config("a4", false, 10.0).unwrap(),
        include_bytes!("../../src/fonts/NotoSans-Regular.ttf"),
        &[include_bytes!("../../src/fonts/NotoSansJP-Regular.ttf")],
    )
    .expect("pages");
    let page = value["pages"][0].as_str().expect("an SVG page");
    for attribute in [
        "data-acorde-kind=\"measure\"",
        "data-print-measure-left",
        "data-note-addr",
        "class=\"acorde-staff-line\"",
    ] {
        assert!(page.contains(attribute), "{attribute}");
    }
}

#[test]
fn one_step_accordion_edition_adds_a_left_hand_and_reports_its_chords() {
    let notes: String = ["C", "E", "G", "E"]
        .iter()
        .map(|step| format!("<note><pitch><step>{step}</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note>"))
        .collect();
    let xml = format!(
        r#"<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>M</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>{notes}</measure></part></score-partwise>"#
    );
    let score = parse_musicxml(&xml).unwrap();
    let result = crate::arrange::edition(&score, 120, true, true).unwrap();
    assert_eq!(result["chord_source"], "proposed", "{result}");
    assert_eq!(
        result["score"]["parts"][0]["staves"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
}

fn session_with_fixture() -> impl FnMut(serde_json::Value) -> serde_json::Value {
    let mut session = EngineSession::new();
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let mut call = move |request: serde_json::Value| -> serde_json::Value {
        let response: serde_json::Value =
            serde_json::from_str(&session.handle_json(&request.to_string())).unwrap();
        assert_eq!(response["ok"], true, "{response}");
        response["result"].clone()
    };
    call(serde_json::json!({"op": "load_score", "score": score}));
    call
}

fn set_tempo(bpm: u16) -> serde_json::Value {
    serde_json::json!({"op": "apply_command", "label": "SetTempo",
        "command": {"type": "set_tempo", "bpm": bpm}})
}

#[test]
fn redo_returns_to_a_replacement_only_from_where_it_was_undone() {
    let mut call = session_with_fixture();
    // Two edits that end at the score they started from.
    let first = call(set_tempo(120));
    call(set_tempo(90));
    let back = call(set_tempo(120));
    assert_eq!(back, first);
    let mut other = parse_musicxml(FIXTURE).expect("fixture parses");
    other.metadata.title = "Replaced".into();
    let replaced = call(serde_json::json!({"op": "replace_score", "score": other}));
    let undo = serde_json::json!({"op": "undo"});
    let redo = serde_json::json!({"op": "redo"});
    assert_eq!(call(undo.clone()), back);
    let ninety = call(undo.clone());
    assert_eq!(call(undo.clone()), first);
    // Each redo goes one step, not straight to the replacement.
    assert_eq!(call(redo.clone()), ninety);
    assert_eq!(call(redo.clone()), back);
    assert_eq!(call(redo), replaced);
}

#[test]
fn undo_does_not_skip_edits_dropped_from_a_full_history() {
    let mut session = EngineSession::new();
    let score = parse_musicxml(FIXTURE).expect("fixture parses");
    let mut call = |request: serde_json::Value| -> serde_json::Value {
        serde_json::from_str(&session.handle_json(&request.to_string())).unwrap()
    };
    call(serde_json::json!({"op": "load_score", "score": score}));
    call(serde_json::json!({"op": "replace_score", "score": score}));
    for edit in 0..201 {
        assert_eq!(call(set_tempo(60 + edit % 100))["ok"], true);
    }
    for _ in 0..200 {
        assert_eq!(call(serde_json::json!({"op": "undo"}))["ok"], true);
    }
    assert_eq!(call(serde_json::json!({"op": "undo"}))["ok"], false);
}

#[test]
fn chinese_and_korean_text_needs_their_fonts_after_the_japanese_one() {
    let latin = include_bytes!("../../src/fonts/NotoSans-Regular.ttf").as_slice();
    let japanese = include_bytes!("../../src/fonts/NotoSansJP-Regular.ttf").as_slice();
    let chinese = include_bytes!("../../src/fonts/NotoSansSC-Regular.ttf").as_slice();
    let korean = include_bytes!("../../src/fonts/NotoSansKR-Regular.ttf").as_slice();
    let mut score = Score::new("樱花 벚꽃", 120, 4, 4, 0, 1);
    score.parts[0].name = "汉字".into();
    let config = || print_config("a4", false, 14.0).expect("config");
    assert!(render_pages(&score, config(), latin, &[japanese]).is_err());
    let rendered = render_pages(&score, config(), latin, &[chinese, japanese, korean])
        .expect("renders with the wider fonts");
    assert_eq!(rendered["pages"].as_array().expect("pages").len(), 1);
}

#[test]
fn imports_the_formats_composer_does_not_save_back() {
    let mut session = EngineSession::new();
    let mut import = |format: &str, data: &[u8]| {
        let request = format!(r#"{{"op":"import_score_report","format":"{format}"}}"#);
        let response: serde_json::Value =
            serde_json::from_str(&session.handle_json_with_bytes(&request, data.to_vec()))
                .expect("response");
        assert_eq!(response["ok"], true, "{format}: {}", response["error"]);
        assert_eq!(response["result"]["format"].is_string(), true);
        let loaded: serde_json::Value =
            serde_json::from_str(&session.handle_json(r#"{"op":"load_parsed"}"#)).expect("load");
        assert_eq!(loaded["ok"], true, "{format}");
    };
    let fixture = |name: &str| {
        std::fs::read(format!(
            "{}/../acorde/tests/fixtures/{name}",
            env!("CARGO_MANIFEST_DIR")
        ))
        .expect(name)
    };
    import("mscz", &fixture("jenny-linds-polka.mscz"));
    import("mscx", &fixture("interchange_subset.mscx"));
    import("gp", &fixture("alphatab_guitar_techniques.gp"));
    import("mei", &fixture("interchange_subset.mei"));
    import("kern", &fixture("chorale_excerpt.krn"));
    import("pae", &fixture("incipit_fields.pae"));
}

#[test]
fn exports_musescore_and_mei_that_import_again() {
    let mut session = EngineSession::new();
    let score = acorde_io::parse_musicxml(FIXTURE).expect("fixture");
    for (op, format) in [
        ("serialize_mscz_report", "mscz"),
        ("serialize_mei_report", "mei"),
    ] {
        let request = serde_json::json!({ "op": op, "score": score }).to_string();
        let response: serde_json::Value =
            serde_json::from_str(&session.handle_json(&request)).expect("response");
        assert_eq!(response["ok"], true, "{format}: {}", response["error"]);
        let output = &response["result"]["output"];
        let data = match output.as_str() {
            Some(text) => text.as_bytes().to_vec(),
            None => serde_json::from_value(output.clone()).expect("bytes"),
        };
        let request = format!(r#"{{"op":"import_score_report","format":"{format}"}}"#);
        let imported: serde_json::Value =
            serde_json::from_str(&session.handle_json_with_bytes(&request, data)).expect("import");
        assert_eq!(imported["ok"], true, "{format}: {}", imported["error"]);
    }
}

#[test]
fn a_musescore_file_keeps_its_title_frame_beams_and_moved_chord_symbols() {
    let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<museScore version="4.50"><Score><Division>480</Division>
<metaTag name="workTitle">Untitled score</metaTag><metaTag name="composer">Composer / arranger</metaTag>
<Part><Staff><StaffType group="pitched"/></Staff><trackName>Accordion</trackName>
<Instrument id="accordion"><Channel><program value="21"/></Channel></Instrument></Part>
<Staff id="1"><VBox><height>10</height>
<Text><style>title</style><text><font size="16"/>Winter &amp; <b>Song</b></text></Text>
<Text><style>composer</style><text>A. Writer</text></Text></VBox>
<Measure><voice><TimeSig><sigN>2</sigN><sigD>4</sigD></TimeSig>
<Harmony><root>13</root><name>7</name><offset x="0.1" y="-2.3"/></Harmony>
<Chord><durationType>eighth</durationType><Note><pitch>60</pitch><tpc>14</tpc></Note></Chord>
<Chord><durationType>eighth</durationType><Note><pitch>62</pitch><tpc>16</tpc></Note></Chord>
<Harmony><root>14</root><degree><degree-value>9</degree-value></degree></Harmony>
<Chord><durationType>quarter</durationType><Note><pitch>64</pitch><tpc>18</tpc></Note></Chord>
</voice></Measure></Staff></Score></museScore>"#;
    let report = crate::import::import_score(crate::import::ImportFormat::Mscx, xml.as_bytes())
        .expect("import");
    let score = &report.score;
    assert_eq!(score.metadata.title, "Winter & Song");
    assert_eq!(score.metadata.composer, "A. Writer");
    assert!(score.texts.is_empty(), "{:?}", score.texts);
    let notes = &score.parts[0].staves[0].measures[0].voices[0];
    assert_eq!(notes[0].beam, acorde_core::BeamState::Begin);
    assert_eq!(notes[1].beam, acorde_core::BeamState::End);
    assert!(notes[0].chord_symbol.is_some());
    let codes: Vec<&str> = report
        .diagnostics
        .iter()
        .map(|item| item.code.as_str())
        .filter(|code| code.contains("armony"))
        .collect();
    assert_eq!(
        codes,
        ["mscx.harmony-position", "mscx.unsupported-element.Harmony"]
    );
    let latin = include_bytes!("../../src/fonts/NotoSans-Regular.ttf").as_slice();
    render_pages(
        score,
        print_config("a4", false, 14.0).expect("config"),
        latin,
        &[],
    )
    .expect("the page view engraves");
}

#[test]
fn a_musescore_file_keeps_its_locked_lines_connector_beams_and_rests() {
    let chord = |duration: &str, pitch: u8, tpc: u8| {
        format!(
            "<Chord><durationType>{duration}</durationType><Note><pitch>{pitch}</pitch><tpc>{tpc}</tpc></Note></Chord>"
        )
    };
    let eighths = chord("eighth", 60, 14).repeat(8);
    let two_voices = format!(
        "{}</voice><voice><Rest><durationType>half</durationType></Rest>{}",
        chord("whole", 65, 13),
        chord("half", 59, 19)
    );
    let bars = |upper: bool| -> String {
        (1..=20)
            .map(|bar| {
                let voices = match (upper, bar) {
                    (true, 1) => eighths.as_str(),
                    (true, 2) => two_voices.as_str(),
                    _ => {
                        "<Rest><durationType>measure</durationType><duration>4/4</duration></Rest>"
                    }
                };
                format!("<Measure><eid>bar{bar}</eid><voice>{voices}</voice></Measure>")
            })
            .collect()
    };
    let xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<museScore version="4.50"><Score><Division>480</Division>
<SystemLocks><systemLock><startMeasure>bar1</startMeasure><endMeasure>bar7</endMeasure></systemLock>
<systemLock><startMeasure>bar8</startMeasure><endMeasure>bar14</endMeasure></systemLock></SystemLocks>
<Part><Staff><StaffType group="pitched"/><bracket type="1" span="2" col="0" visible="1"/></Staff>
<Staff><StaffType group="pitched"/><defaultClef>F</defaultClef></Staff><trackName>Accordion</trackName>
<Instrument id="accordion"><longName>Accordion</longName><Channel><program value="21"/></Channel></Instrument></Part>
<Staff id="1">{}</Staff><Staff id="2">{}</Staff></Score></museScore>"#,
        bars(true),
        bars(false)
    );
    let report = crate::import::import_score(crate::import::ImportFormat::Mscx, xml.as_bytes())
        .expect("import");
    let part = &report.score.parts[0];
    let measures = &part.staves[0].measures;
    let breaks: Vec<usize> = (0..measures.len())
        .filter(|&bar| measures[bar].system_break)
        .collect();
    assert_eq!(breaks, [6, 13]);
    assert_eq!(crate::pdf::longest_authored_system(&report.score), Some(7));
    assert_eq!(measures[19].barline_right, acorde_core::Barline::Final);
    assert_eq!(
        part.staff_groups[0].symbol,
        acorde_core::PartGroupSymbol::Brace
    );
    assert!(part.name_hidden);
    use acorde_core::BeamState::{Begin, Continue, End};
    let beams: Vec<_> = measures[0].voices[0]
        .iter()
        .map(|note| note.beam.clone())
        .collect();
    assert_eq!(
        beams,
        [
            Begin, Continue, Continue, End, Begin, Continue, Continue, End
        ]
    );
    // F4 lies a space and a half below the middle line: the lower voice's rest goes under it.
    assert_eq!(measures[1].voices[1][0].offset_y, Some(40.0));

    let svg = crate::render_current_adaptive(&report.score, 1400.0, 10.0, 4, true);
    assert!(svg.expect("svg").contains("data-system-row=\"2\""));
}

#[test]
fn a_score_with_few_breaks_keeps_the_usual_lines() {
    let mut score = acorde_core::Score::new("few", 120, 4, 4, 0, 40);
    assert_eq!(crate::pdf::longest_authored_system(&score), None);
    score.parts[0].staves[0].measures[3].system_break = true;
    assert_eq!(crate::pdf::longest_authored_system(&score), None);
}

#[test]
fn pages_and_pdfs_are_set_in_edwin_with_noto_for_other_scripts() {
    let edwin = include_bytes!("../../src/fonts/Edwin-Roman.otf").as_slice();
    let latin = include_bytes!("../../src/fonts/NotoSans-Regular.ttf").as_slice();
    let japanese = include_bytes!("../../src/fonts/NotoSansJP-Regular.ttf").as_slice();
    let mut score = parse_musicxml(FIXTURE).expect("fixture parses");
    score.metadata.title = "Sleigh Ж 荒城の月".into();
    let config = || print_config("a4", false, 14.0).expect("config");
    let fallbacks = [latin, japanese];
    let pages = render_pages(&score, config(), edwin, &fallbacks).expect("pages");
    let plain = render_pages(&score, config(), latin, &[japanese]).expect("pages");
    assert_ne!(pages, plain, "Edwin sets the Latin text");
    let pdf = crate::pdf::export_pdf(&score, config(), edwin, &fallbacks).expect("pdf");
    assert_eq!(pdf["pages"], 1);
}
