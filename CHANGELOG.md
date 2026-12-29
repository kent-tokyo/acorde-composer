# Changelog

This file records user-visible releases and the current development delta. Detailed commit-by-commit history is available in Git.

## Unreleased

## 2.25.0 — 2026-12-29

- The acorde engine moves to the 3.7.0 release.
- Page view and PDF show the coming key signature at the end of a line when the key changes on the next one, as MuseScore does.
- MusicXML files keep more when saved: accidental marks over notes, key changes inside a bar, and dynamics such as `ppppp` and `rf`.
- MuseScore files keep the positions of fingerings and dynamics that were moved by hand.

## 2.24.1 — 2026-12-29

- Where two voices share a staff, ties curve away from the other voice, as in MuseScore. The upper voice's tie used to hang down into the lower voice.
- MuseScore files keep beams that were changed or removed by hand.

## 2.24.0 — 2026-12-29

- Clefs, notes, rests, time signatures and other symbols are drawn in the shapes of Leland, MuseScore's music font.
- Score text (title, fingerings, chord symbols, tempo and rehearsal marks) is set in Edwin, MuseScore's text font, in page view, continuous view, PDF and PNG. Characters Edwin lacks still use Noto Sans.
- The acorde engine moves to its current main version. Page view of a few long scores takes up to about twice as long to redraw as in 2.23.0; most change little.

## 2.23.0 — 2026-12-29

- Scores look closer to MuseScore. Fingerings stack over the staff and no longer sit on stems, beams or other marks, string numbers are circled, chord symbols are upright with ♭ and ♯ and start at their note, and rehearsal marks and tempo marks are bold and larger.
- MuseScore files: lines break where MuseScore's locked systems do, in continuous and page view, the staves of an accordion or piano are joined by a brace, the name of a lone instrument is left out, 4/4 eighth notes are beamed by the half bar, rests of a second voice stand clear of the first, and the score ends with a final barline.
- A key signature after a repeat sign no longer covers its dots, and an ending bracket stands over the fingerings under it.
- Clicking a bar selects that bar when the lines hold different numbers of bars.

## 2.22.0 — 2026-12-29

- Playback now follows the tempo written in the score. Before, the speed menu started at ♩ = 96 and every score was played at that speed until "Score tempo" was chosen.
- Accordion parts play recorded accordion samples (from MuseScore's MS Basic SoundFont, MIT license) with a little room reverb, in playback and in the WAV export. Register switches, hairpins and bellows changes still apply. If the recordings cannot be loaded, the synthesised sound is used.
- MuseScore files: the title, subtitle, composer and lyricist come from the title frame rather than the file properties, eighth notes that MuseScore beams automatically are beamed, and scores with a title frame open in page view.
- MuseScore files: a chord symbol that was moved by hand is no longer reported as a loss; only its position is not kept.

## 2.21.0 — 2026-12-26

- Export writes a WAV of the score as it plays (built-in sound or the loaded SoundFont, with the mixer settings, without the metronome), for pieces up to 20 minutes.

## 2.20.0 — 2026-12-26

- Export adds compressed MusicXML (`.mxl`), MuseScore (`.mscz`), MEI and PNG (one image per page; several pages in one ZIP). MXL, MuseScore and MEI can be written per part and as an all-parts ZIP.
- Checked on 824 MusicXML scores: after export and reopening, pitches and note values were unchanged in 823 (MuseScore) and 822 (MEI). Other notation was not compared.

## 2.19.0 — 2026-12-26

- Composer opens MuseScore (`.mscz`, `.mscx`), Guitar Pro 3–8 (`.gp3`, `.gp4`, `.gp5`, `.gpx`, `.gp`), MEI, Humdrum `**kern` and Plaine & Easie files, and `.kar` MIDI. The format is recognised by content, so a misnamed file still opens. Saving writes new MusicXML and leaves the original as it was; what could not be imported is listed in the diagnostics.
- Fixed: playback of pieces with more than 128 notes started silent, because the limit on simultaneous voices counted every scheduled note.
- Known limit: Guitar Pro 6 drum notes that carry no MIDI key are skipped (and reported).

## 2.18.1 — 2026-12-26

- MusicXML: bar-end dynamics, lyrics on rests, navigation words and opening clefs are kept, a composer written only as a credit is shown, and a rest filling its bar is drawn as a whole-bar rest (acorde#819). Page layout speed is unchanged.

## 2.18.0 — 2026-12-26

- Playback keeps a crescendo or diminuendo going inside held notes, and an accordion note held across a bellows change dips where the bellows turn (built-in sound).
## 2.17.0 — 2026-12-26

- Copying a chord pastes every note of it, and transposing a selected chord moves all of them.
- With bars selected (Shift+click or Select All), transposing (key signatures included), Delete (the bars become rests) and the articulation list apply to the whole range. Each is one undo step.
- Edit > Repeat Selection writes a copy of the selected bars right after them.
## 2.16.0 — 2026-12-26

- MusicXML saved as UTF-16 (for example by Sibelius), or declaring a single-byte or Japanese encoding, now opens. Before, only UTF-8 files could be read.
- Scores with Chinese or Korean text now show in page view and export to PDF. Their fonts (about 17 MB) are downloaded only when such a score is opened, and are then kept for offline use.
- Continuous view keeps several lyric verses on their own lines: fewer bars sit on a line when the syllables need the room.
- Practice can grade what you play on a MIDI keyboard (right, left or both hands): right and wrong notes, early and late ones, and the bars that need work. A pass under 90% is played again at the same speed, and the history keeps the accuracy.
- Playback of accordion parts follows the register switch marks: the right hand sounds through the reeds the switch opens (octave below, one to three middle reeds, octave above), and the two hands sit to each side. This applies to the built-in sound, not to a loaded SoundFont.

## 2.15.0 — 2026-12-26

- Arranging puts each chord on its beat. Chords written off an even split keep their position, and the chord box takes `@beat` (for example `C G7@4`).
- With standard bass, diminished, diminished seventh, minor seventh and major seventh chords are played as written, by combining buttons, instead of being replaced by a plain chord.
- The bass button count now applies to accompaniment patterns too: chords the instrument has no buttons for are listed.
- Compare patterns side by side ("型を比べる") and listen to the left hand alone.

## 2.14.0 — 2026-12-26

- After the engine restarts, a redraw can no longer be applied as changes on top of a drawing from before the restart.
- "Update now" no longer switches the files under other open tabs: close them first.
- Redo no longer skips steps after an arrangement or accordion edition is undone, and undo no longer jumps over edits after very long editing (more than 200 steps).
- Edits made while a score is being saved stay marked as unsaved, an undo or redo is kept in the autosaved draft, and a save can no longer write one score over the file of another opened meanwhile.
- Long editing in one tab no longer deletes the autosaved drafts of other tabs, and discarding recovery drafts no longer removes those of tabs that are still open.
- Acorde 3.6.0: saving keeps a hairpin that starts between two notes, and a hairpin over a full-measure rest no longer moves. Saving no longer adds tuplet marks to hidden gap rests.
- The saved-notation check no longer warns about a dynamic or hairpin that is written in another bar at the same moment.

## 2.13.0 — 2026-12-25

- Saving a score no longer adds a tempo of 120 that the original file did not have, and a dynamic no longer moves into the previous bar when another part has a longer bar (acorde update).

## 2.12.0 — 2026-12-25

- Engraving in the page view and for PDF is about 15–25% faster, with identical output (cloud Linux, Node: a four-staff Brahms song from about 1.6 s to 1.3 s). The engine download is about 0.16 MB larger compressed, and it now needs WebAssembly SIMD: Safari 16.4 or later.

## 2.11.0 — 2026-12-24

- Entering several notes in the page view of a dense score no longer waits for the pages to be engraved between notes: pages are engraved in a worker of their own. Five notes on a four-staff Brahms song now show about 3–3.5 s after the last key instead of 4.7–5.9 s (cloud Linux, Chromium). A single edit takes about 0.05–0.1 s longer. Opening another file while pages are engraved no longer lets the old pages or name land on it.

## 2.10.0 — 2026-12-24

- Page view and print engraving of dense scores is faster, with identical pages: a four-staff Brahms song went from about 2.2 s to 1.6 s per engraving (cloud Linux, Node).

## 2.9.0 — 2026-12-24

- Editing long scores is faster: only what changed is sent and redrawn. In the continuous view an edit of a 1,000-measure score went from about 0.23 s to 0.12 s (cloud Linux, Chromium), and opening it from about 0.9 s to 0.6 s.
- Typing quickly no longer queues a redraw for every note.
- The check for what saving would lose now runs after the opened score is on screen. Save waits for it.

## 2.8.0 — 2026-12-23

- Playback without a SoundFont now sounds different for each instrument family (piano, accordion and organ, guitar, bass, strings, brass, winds), and sustaining instruments hold their notes.

## 2.7.0 — 2026-12-23

- Arrange: one button makes a complete accordion edition of a one-staff melody (standard bass), with right-hand chords and fingering. Chords come from the score's chord symbols or are proposed from the melody.

## 2.6.0 — 2026-12-23

- Keyboard note entry: typing starts at the first empty bar without a click, picks the octave nearest the previous note and follows the key signature. Changing the value while entering notes applies to the next note, not the last one.
- Ctrl/Cmd with an up or down arrow moves the selection by an octave.
- Shift-select bars, then copy and paste them, with all their voices.

## 2.5.0 — 2026-12-23

- Fix: typing a letter, pasting a note, entering a tuplet and MIDI input no longer push notes off the end of a full bar. They write over what is at the cursor, continue into the next bar, and move the selection along.
- MusicXML round trips keep more of the source (Acorde main after 3.4.0): metronome marks and jumps inside a bar, clef changes, hidden rests, rest positions and authored time signatures.
- Exported PDF text can be searched, and larger scores fit in the browser.

## 2.4.0 — 2026-12-23

- Long scores redraw faster after an edit: checking the drawing before it is shown takes about a third of the time.
- The measured comparison with music21, MuseScore 3 and Verovio, and the scripts that reproduce it, are in the repository (docs/competitor-comparison.md).

## 2.3.0 — 2026-12-23

- Accordion palette: open, close and change bellows marks, and register switches, placed at the selected note's beat. Choosing a mark that is there removes it.
- Left-hand button chart: shows the Stradella buttons and fingers for the chord symbol at the selected note.
- Left-hand fingering: writes the usual finger number on the selected bass or chord note.

## 2.2.0 — 2026-12-23

- Note entry: the height you click is the pitch, in the bar's clef and key. A faint note shows it before you click.
- Writing into a bar keeps its length, as MuseScore does: what the new note covers is replaced, and a note that does not fit is tied into the next bar.
- Drag a note up or down to change its pitch.
- Fixed: the arrow keys and the accidental menu added a chord note or did nothing instead of changing the note.

## 2.1.0 — 2026-12-23

- Page view: the score is edited on the same pages the PDF has. Select notes and bars and add notes there. Large scores open in the continuous view; the view box at the bottom switches.
- The app starts on an empty 16-bar score instead of a sample picture.
- Fixed: the score could run off its paper, and the header showed "Piano solo" and "Moderato" for every score.
- Layout positions that are not kept are summed up in one line, so real losses stay visible.
- Opening a menu right after start no longer closes it on its own.
- A crafted score file can no longer stop the page while Composer checks what saving would lose.
- An engine that stops answering is restarted and gets the open score back (undo history is lost). A score that cannot be drawn no longer replaces the open one inside the engine.
- Compressed `.mxl` files are unpacked up to 32 MB.
- The support bundle also removes keys such as `access_token` or `Set-Cookie`.
- The app and the Playground set a Content Security Policy, and the Playground removes scripts from score drawings like the editor does.
- The app no longer contacts Google Fonts; its two interface fonts are bundled.
- Updated `serde_json` in the Playground's analysis engine (RUSTSEC-2026-0649, -0650, -0659).
- CI and publishing: actions are pinned to commits, only the deploy job can publish, and dependencies are audited weekly.

## 2.0.0 — 2026-12-23

- Export every part at once: "All parts (ZIP)" in the export dialog writes one MusicXML or MIDI file per part.
- Transposing instruments: rewrite a part for a B flat, A, F, E flat or octave instrument from the score settings. Notes, chord symbols and the key signature change, the sound does not, and Undo takes it back.

## 1.12.0 — 2026-12-23

- Practice settings: starting speed, step, repeats per speed, right or left hand only, and a count-in. They are kept in the browser.
- A history of the last 20 practice sessions, with the passes played and the highest speed reached.

## 1.11.0 — 2026-12-23

- Smaller first download: the Playground's engines (about 11 MB) are fetched when the Playground is first opened, so the Playground needs one online visit before it works offline.
- The editor engine is size-optimized: 10.0 MiB to 8.25 MiB. Opening 1,000 and 10,000 measures takes the same time as before (about 1.2 s and 10 s in headless Chromium on cloud Linux).

## 1.10.0 — 2026-12-23

- PDF export is finished with harumi: the file is named after the score and packed with object streams.
- CI reads exported PDFs back with harumi and renders them, to catch a blank page or missing Japanese glyphs.

## 1.9.0 — 2026-12-23

- Arranging reads sevenths, diminished, augmented, sus, add9, sixth and slash chords from the score and the chord box, and several chords in one measure.
- A chord the preset cannot play (standard bass has only major, minor and seventh chords) is no longer changed silently: replacing it is a checkbox, and each replacement is listed.
- Up to three candidates can be kept and compared by ear before applying one.

## 1.8.0 — 2026-12-23

- Acorde 3.4.0: secondary and third-level beams and arpeggios now survive saving (all of them on the six test scores).
- Before overwriting, Composer also compares notes, rests, chord symbols, lyrics, dynamics and hairpins bar by bar, so a changed or moved one is reported even when the counts match.

## 1.7.1 — 2026-12-23

- Removing the accompaniment now takes out only what was added: melody edits made after applying it stay.
- Applying and removing an accompaniment are single steps in Undo/Redo, and no longer clear the earlier history.
- An empty slot in the chord list keeps the previous chord, so later chords stay on their measures.
- The saved-notation check finds lost beams whatever the quoting and attribute order, and warns (and keeps the original file) when the check itself fails.
- Recovering a draft, or starting from a template, no longer leaves Save pointing at another file or an old accompaniment.

## 1.7.0 — 2026-12-22

- New practice button: repeats the selected measures (or the whole score), starting at 60% of the tempo and adding 10% per repeat up to full speed.
- Bellows marks and accordion registers need support in Acorde (kent-tokyo/acorde#737) and are not included.

## 1.6.0 — 2026-12-22

- Editing long scores is much faster: the measure click areas are now measured in one pass instead of forcing a layout per measure. On a 1,000-measure score (cloud Linux, Chromium) an arrow-key pitch edit went from about 0.7–1.1 s to 0.35–0.5 s, and opening from about 0.9 s to 0.6 s. A 100-measure score stays around 40–70 ms.

## 1.5.0 — 2026-12-22

- New "Arrange" button: adds an accordion accompaniment under a one-staff melody (six patterns, one chord per measure, prefilled from chord symbols), with preview, apply and take-back. Uses Acorde's arrangement API.

## 1.4.0 — 2026-12-22

- Opening a MusicXML or MXL file lists the notation that saving it would drop (for example secondary beams, kent-tokyo/acorde#733). Saving then asks first and writes a new file, leaving the original untouched.
- Repeated diagnostics are shown once with a count.

## 1.3.0 — 2026-12-22

- Export PDF now writes a vector PDF directly (A3, A4, A5 or Letter, portrait or landscape) instead of opening the print dialog. Latin and Japanese text use embedded Noto fonts (OFL). Margins are widened where a title or part label needs the room. Print still uses the browser dialog.

## 1.2.0 — 2026-12-22

- Drafts are autosaved to IndexedDB with up to 10 generations per tab, so a crashed or closed tab can be restored, including older versions. A failed autosave is shown in the save status.
- The whole app is cached at install time and works offline after the first visit. A new version is announced and applied only when you choose.
- Saving over a file that another program changed asks first.

## 1.1.0 — 2026-12-22

- Updated Acorde from v2.0.0 to v3.3.1 (engine, browser engine WASM and the Playground WASM). Scores of 10,000 measures now render and export in the engine.
- CI round-trips six public-domain scores through the engine and fails if pitches, note values, slurs, ties, lyrics or primary beams are lost. Secondary beams and some arpeggio marks are still lost in Acorde (kent-tokyo/acorde#733, #734, #735).

## 1.0.0 — 2026-12-12

- Acorde Composer is published at https://kent-tokyo.github.io/acorde-composer/app/ and can be installed as an app (PWA). After the first visit it starts offline, and an installed app can open `.musicxml`, `.mxl`, `.mid` and `.abc` files from the OS.
- **Breaking:** the desktop (Electron) app is discontinued. Acorde Composer now runs in the browser; v0.2.5 is the last desktop release and gets no further fixes.
- The Composer engine runs as WebAssembly in a Web Worker and keeps the same JSON request protocol as the desktop engine.
- Files open and save in place through the File System Access API in Chromium browsers; other browsers open through a file picker and save as a download. Recent files are kept in Chromium only.
- The application menu and score context menu are drawn in the page from the same menu definitions as before. Print to PDF uses the browser print dialog.
- SoundFonts are picked in the page each session and passed to the engine as bytes; the 64 MiB limit is unchanged.
- **Breaking:** external AI/OMR provider executables and the native plugin host are removed, because a web page cannot start local programs. AI and OMR proposal review stays.
- Removed macOS packaging, signing and notarization.
- Known limit: browsers keep some shortcuts for themselves (for example Ctrl+N, Ctrl+W, Ctrl+T); use the File menu for those commands.

## 0.2.5 — 2026-11-28

- Updated all five Acorde engine crates from v1.2.17 to v2.0.0, and synchronized the engine label, SoundFont provider version, and dependency evidence.
- Desktop SoundFont loading now passes a validated `.sf2`/`.sf3` file path to the engine instead of sending every byte through the JSON request. SoundFonts up to 64 MiB (the Acorde 2.0.0 asset limit) now load; before, files above roughly 16 MiB exceeded the engine request limit. Larger files are reported as `too-large` and fall back to the oscillator. Raising the Acorde limit is tracked in kent-tokyo/acorde#507.
- Playground: rebuilt on Acorde v2.0.0 WASM with three-staff accompaniment playback, accordion arrangement showcases and longer demos, one-click arrangement comparisons at the same position, section-plan replay, a visible playback position, a phone-friendly transport, and links that keep language and arrangement settings.

## 0.2.4 — 2026-10-07

- Rebuilt the playback toolbar around the MuseScore Studio order: rewind, play, loop, metronome, playback settings, elapsed time, measure-and-beat position, and score tempo.
- Added a MuseScore-oriented New score flow with template, title, composer, key, time, tempo, and measure-count settings; added Save a copy and one unified Export dialog for PDF, SVG, MusicXML, MIDI, and ABC.
- Expanded score editing with measure insertion, append, split, join, range removal, automatic system breaks, voice exchange, pitch respelling, and removal of trailing empty measures through validated Acorde commands.
- Added English, Japanese, and Chinese labels plus focused unit and Electron E2E coverage for the new playback, file, and score-editing workflows.
- Verified 331 Node tests, 25 Rust tests, `npm run check`, Clippy with warnings denied, desktop workspace E2E, Playground E2E, and zero known production-dependency vulnerabilities. The 20 manual release-QA scenarios remain `not-run`.

## 0.2.3 — 2026-10-05

- Updated all five Acorde crates to v1.2.17 and bound the release candidate to the matching clean local tag.
- Rebuilt the note-input toolbar in MuseScore Studio order with icon-based duration, dot, rest, accidental, tie, slur, articulation, triplet, stem-direction, and voice controls.
- Moved undo and redo to the top bar, made voices 3–4 optional, and kept Navigator hidden by default while preserving View-menu and workspace controls.
- Added stem-direction editing with the MuseScore-compatible `X` shortcut, localized toolbar customization, responsive one-row behavior, and focused renderer/E2E regression coverage.
- Added double-flat and double-sharp controls. They share the existing accidental command boundary; applying accidentals still depends on upstream pitch-replacement support.
- Changed the experimental macOS ZIP/DMG path to ad-hoc-sign and strictly verify the complete app bundle, including the app copied into the mounted DMG. The artifact is still not Developer ID-signed or notarized and may be blocked by Gatekeeper.
- Verified 303 Node tests, 25 Rust tests, `npm run check`, Clippy with warnings denied, desktop workspace E2E, and Playground E2E. The 20 manual release-QA scenarios remain `not-run`.

## 0.2.2 — 2026-09-27

- Updated all five Acorde crates to v1.2.13, including expanded MusicXML barline handling and MSCX/MEI round-trip coverage for multiple voices, parts, cross-staff notation, and spanners.
- Reorganized File, View, Format, and Tools around a MuseScore-oriented command layout; added grouped note-input controls, duration and accidental shortcuts, and visible voice 1–4 state.
- Reduced the primary left rail to Palettes, Instruments, and Properties; added docked or floating Navigator, Timeline, and Piano panels; and kept the Acorde panel closed by default.
- Expanded Home with recent-score actions and Publish with document/export context. Workspace persistence now migrates to schema v4.
- Fixed packaged engine builds to honor an isolated `CARGO_TARGET_DIR`, preventing release validation from reading a different Cargo target tree.
- Verified 286 Node tests, 25 Rust tests, `npm run check`, Clippy with warnings denied, desktop workspace E2E, and Playground E2E. Packaged manual QA remains separate.

## 0.2.1 — 2026-09-27

- Added Home, Score, and Publish modes; full-score and part tabs; page-thumbnail Navigator; Timeline; Piano; and Master Palette.
- Docked Mixer controls beside the score with an optional floating layout, and moved playback seeking into the top playback toolbar.
- Added Default, Minimal, Playback, Review, and user-saved workspaces; customizable note-input toolbar visibility; light, dark, and high-contrast themes; and F6 focus traversal.
- Expanded the MuseScore-oriented View menu and shortcuts with palette search, Master Palette, Timeline, Piano, and workspace presets. Workspace state now migrates to schema v3.

## 0.2.0 — 2026-09-27

- Updated the five Acorde crates to v1.2.12; release evidence is regenerated from the tagged 0.2.0 commit.
- Reworked the desktop workspace around MuseScore-compatible Palettes, Instruments, and selection-aware Properties panels; added familiar note-entry, duration, voice, cross-staff, and F8/F9/F10 shortcuts.
- Added a real Electron workspace E2E covering panel geography, note entry, direct empty-voice activation, and selection properties; fixed startup panel construction and score-symbol click interception found by that test.
- Added a browser Playground deployment gate and expanded its score-editing controls.
- Added explicit macOS unsigned experimental DMG/ZIP build paths and user-facing distribution guidance. These artifacts are not signed or notarized.

## 0.1.15 — 2026-09-23

### Changed

- Updated the five Acorde crates to v1.2.2 and regenerated candidate evidence with the exact `v1.2.2` tag.
- Unified native menu, context menu, renderer dispatch, and shortcuts through one command registry; menu placement now follows the MuseScore-oriented File → Edit → View → Add → Format → Tools → Plugins → Help geography.
- Added persisted workspace visibility, Navigator, Select All, Find / Go to, context commands, adaptive page/continuous layout, and English/Japanese/Chinese menu contracts.
- Raised the bounded engine request limit from 25 MiB to 64 MiB so the 9.5 MiB UprightPianoKW SF2 fixture can traverse the current JSON byte-array protocol. A streaming/file-path protocol for larger assets is tracked upstream.

### Fixed

- Preserved document save state during SVG, ABC, and MIDI export.
- Prevented first-note entry, compact-layout, mixer visibility, shortcut, and accessible-SVG regressions.

### Verification

- 2026-09-23: 261 Node tests and 25 Rust tests passed; `npm run check` and whitespace validation passed.
- The macOS arm64 package loaded the local CC0 UprightPianoKW SF2, resolved preset `0:0`, and started the bundled engine/audio path. It remains unsigned; release QA and Windows QA are separate.

## 0.1.14 — 2026-09-21

- Updated the five Acorde crates to v1.2.0.
- Added channel-aware SoundFont PCM handling, typed-spanner boundaries, and the first MuseScore-oriented menu/workspace baseline.
- Verified 210 Node tests, 24 Rust tests, strict candidate evidence, and artifact/QA evidence consistency. The 20 manual release-QA scenarios were not marked as passed.

## 0.1.13 — 2026-09-20

- Added text-style editing, SoundFont zone propagation, stricter multi-voice round trips, candidate-gate JSON, and performance evidence schemas.

## 0.1.0–0.1.12 — 2026-09-02 to 2026-09-06

- Established the Electron/Rust editor, MusicXML/MIDI/ABC interchange, SVG/PDF entry points, mixer and playback controls, provider safety boundaries, release-QA schemas, benchmark fixtures, notation fixtures, and package contracts.
- Historical version-specific test counts, dependency pins, and post-release maintenance notes remain available through Git tags and commit history.

## Known release boundaries

No release in this series claims native VST hosting, production OMR/AI quality, MuseSounds-class bundled assets, or manual QA on real devices. See [feature matrix](docs/feature-matrix.md) and [QA guide](qa/README.md).
