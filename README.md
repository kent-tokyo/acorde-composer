# Acorde Composer

A local-first desktop score editor for MusicXML, MIDI, and ABC. [`acorde`](https://github.com/kent-tokyo/acorde) is the only music-processing library; Electron handles the desktop UI, files, and external-provider boundaries.

[Japanese](README_ja.md) · [Chinese](README_zh.md) · [Desktop downloads](https://github.com/kent-tokyo/acorde-composer/releases) · [Browser Playground](https://kent-tokyo.github.io/acorde-composer/playground/)

## Try or install

The latest desktop release is **v0.2.5**, built with `acorde` v2.0.0. It loads SoundFonts up to 64 MiB directly from disk, and keeps the MuseScore-style playback toolbar, New score and Export dialogs, measure tools, voice exchange, note-input toolbar, Navigator behavior, and shortcuts from v0.2.4. The Apple-silicon macOS DMG is experimental: its complete app bundle is ad-hoc-signed and strictly verified, but it is not Developer ID-signed or notarized. Download it only from [GitHub Releases](https://github.com/kent-tokyo/acorde-composer/releases); if Gatekeeper blocks it, Control-click the app in Finder and choose **Open**.

The [browser Playground](https://kent-tokyo.github.io/acorde-composer/playground/) is a short arrangement demo. Start with a bundled melody or import MusicXML or ABC, add bass and chords or another melodic voice, compare the original and arrangement, and export MusicXML. The desktop app provides the broader score-editing workflow.

## Capabilities

- Edit and exchange MusicXML, MIDI, and ABC; render SVG and use PDF/print entry points.
- Enter notes and rests; edit common notation, text, measures, and voices; undo/redo; save a copy; export; and reopen.
- Use a MuseScore-oriented Home/Score/Publish shell with Palettes, Instruments, Properties, parts, Navigator, Timeline, Piano, Mixer, workspaces, and familiar shortcuts.
- Play oscillator or validated SF2/SF3 PCM through `acorde` playback data.
- Review AI and OMR proposals before validated commands can change the score.

## Current limits

Native VST hosting, production OMR/AI providers, MuseSounds-class bundled assets, trusted Developer ID/Authenticode installers, Windows packaged QA, and clean-machine QA are not complete. Large SoundFonts still need a file/stream transport path. No SoundFont, MuseSounds asset, VST binary, provider credential, or OMR binary is bundled.

See the [feature matrix](docs/feature-matrix.md) for exact boundaries and [NOTICE.md](NOTICE.md) for external-asset obligations.

## Safe MusicXML migration

1. Export a copy from the source application.
2. Open it and review diagnostics before editing.
3. Save under a new name and reopen it.
4. Check voices, rests, `backup`/`forward`, lyrics, chords, and important notation.

Keep the original unchanged. See [Choosing and migrating](docs/choosing-and-migrating.md) for the full checklist.

## Development and verification

```sh
git clone --branch v2.0.0 --depth 1 https://github.com/kent-tokyo/acorde.git acorde
npm ci
npm run build:playground
npm test
npm run check
npm run test:workspace
npm run test:playground
```

`npm run pack` builds the local package and artifact manifest. `npm run check:candidate:strict` checks tests plus Acorde provenance, but it does not replace signed-package or real-machine QA. The 20 manual release scenarios remain separate; `not-run` is never a pass.

Start with the [documentation index](docs/README.md), [QA guide](qa/README.md), and [CHANGELOG](CHANGELOG.md).

A development-time comparison with music21, Verovio, MuseScore 3, and OpenSheetMusicDisplay (MusicXML round-trip retention and speed) is in [docs/competitor-comparison.md](docs/competitor-comparison.md). It is not a release claim.
