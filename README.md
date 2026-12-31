# Acorde Composer

[![Version](https://img.shields.io/github/package-json/v/kent-tokyo/acorde-composer?label=version)](CHANGELOG.md)
[![CI](https://github.com/kent-tokyo/acorde-composer/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kent-tokyo/acorde-composer/actions/workflows/ci.yml?query=branch%3Amain)
[![codecov](https://codecov.io/gh/kent-tokyo/acorde-composer/graph/badge.svg?branch=main)](https://codecov.io/gh/kent-tokyo/acorde-composer)
[![License: MIT OR Apache-2.0](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue.svg)](#license)

A local-first score editor for MusicXML, MIDI, and ABC that runs in the browser. It also opens MuseScore, Guitar Pro, MEI, Humdrum `**kern` and Plaine & Easie files. [`acorde`](https://github.com/kent-tokyo/acorde) is the only music-processing library; it runs as WebAssembly in a Web Worker, and scores never leave your machine.

[Japanese](README_ja.md) · [Chinese](README_zh.md) · **[Open Acorde Composer](https://kent-tokyo.github.io/acorde-composer/app/)** · [Browser Playground](https://kent-tokyo.github.io/acorde-composer/playground/)

## Try or install

**The desktop (Electron) app is discontinued.** Starting with v1.0.0, Acorde Composer is a browser app: open it at https://kent-tokyo.github.io/acorde-composer/app/ (Chrome or Edge recommended; Firefox and Safari save by download). It can be installed as an app and works offline after the first visit. v0.2.5 was the last desktop version and gets no further fixes; the last downloadable desktop build on [GitHub Releases](https://github.com/kent-tokyo/acorde-composer/releases) is v0.2.4.

The [browser Playground](https://kent-tokyo.github.io/acorde-composer/playground/) is a short arrangement demo. Start with a bundled melody or import MusicXML or ABC, add bass and chords or another melodic voice, compare the original and arrangement, and export MusicXML.

## Capabilities

- Edit and exchange MusicXML, MIDI, and ABC. Export also writes compressed MusicXML, MuseScore, MEI, PDF, SVG, PNG and WAV.
- Enter notes and rests; edit common notation, text, measures, and voices; undo/redo; save a copy; export; and reopen.
- Use a MuseScore-oriented Home/Score/Publish shell with Palettes, Instruments, Properties, parts, Navigator, Timeline, Piano, Mixer, workspaces, and familiar shortcuts.
- Play with built-in instrument sounds, recorded accordion samples, or your own SF2/SF3 SoundFont (up to 64 MiB).
- Arrange a one-staff melody for accordion, and practise a passage at a rising tempo with a MIDI keyboard graded as you play.
- Review AI and OMR proposals before validated commands can change the score.

## Current limits

Composer has no VST hosting, no OMR or AI provider (only the review step for their proposals), and no MuseSounds-class sound library. SoundFonts over 64 MiB are refused. Some notation cannot be edited or does not survive every format; what an import could not read is listed in the diagnostics. Apart from MuseScore's accordion recordings (MIT), no SoundFont, MuseSounds asset, VST binary, provider credential, or OMR binary is bundled.

See the [feature matrix](docs/feature-matrix.md) for exact boundaries and [NOTICE.md](NOTICE.md) for external-asset obligations.

## Safe MusicXML migration

1. Export a copy from the source application.
2. Open it and review diagnostics before editing.
3. Save under a new name and reopen it.
4. Check voices, rests, `backup`/`forward`, lyrics, chords, and important notation.

Keep the original unchanged. See [Choosing and migrating](docs/choosing-and-migrating.md) for the full checklist.

## Development and verification

```sh
git clone https://github.com/kent-tokyo/acorde.git acorde && git -C acorde checkout 736fc806c228338df2a4b1fda7a666af6f4f74d5
npm ci
npm start            # builds the engine WASM and the browser host, then serves http://127.0.0.1:5173/
npm test
npm run check
npm run test:engine-wasm
npm run test:web
npm run test:workspace
```

Building needs Rust with the `wasm32-unknown-unknown` target and `wasm-pack`. CI runs the engine, Node and browser tests on every pull request.

Start with the [documentation index](docs/README.md), [QA guide](qa/README.md), and [CHANGELOG](CHANGELOG.md).

## License

Licensed under either the [MIT License](LICENSE-MIT) or the [Apache License 2.0](LICENSE-APACHE), at your option, like `acorde`. Bundled fonts and recorded sounds keep their own licenses; see [NOTICE.md](NOTICE.md).
