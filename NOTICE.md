# Acorde Composer notices

## Project

Acorde Composer is licensed under either the MIT License (`LICENSE-MIT`) or the Apache License 2.0 (`LICENSE-APACHE`), at your option. The fonts and recordings below keep their own licenses.

## Acorde engine

Composer uses the adjacent `acorde` engine crates as its only music-processing dependency. Their license and notices are maintained by the `acorde` project: https://github.com/kent-tokyo/acorde

## Fonts

The web app carries DM Sans, Playfair Display, Noto Sans, Noto Sans JP and MuseScore's Edwin under the SIL Open Font License; see `src/fonts/OFL-ui-fonts.txt`, `src/fonts/OFL.txt` and `src/fonts/Edwin-LICENSE.txt`. Music symbols are drawn from the outlines of MuseScore's Leland, which come with `acorde` under the same license.

## Recorded accordion sound

`src/sounds/accordion` holds the accordion recordings of MuseScore's MS Basic SoundFont, unchanged, under the MIT license; see `src/sounds/MS-Basic-LICENSE.md` for the copyright notices.

The playground's `acorde` build (`src/playground/acorde-wasm`) contains recorded accordion reeds from TinySOL (version 6.0, https://zenodo.org/records/3685367), IRCAM Studio On Line recordings by Carmine-Emanuele Cella, Daniele Ghisi, Vincent Lostanlen, Fabien Lévy, Joshua Fineberg and Yan Maresz, under the Creative Commons Attribution 4.0 International license (https://creativecommons.org/licenses/by/4.0/). For `acorde`, 56 notes were chosen, trimmed, denoised, evened in level and tone, resampled to 32 kHz, looped and encoded as Ogg Vorbis.

## Optional providers and assets

Apart from the recordings above, no OMR provider, AI service, MuseSounds asset, SoundFont asset, or VST binary is bundled by this repository. User-supplied or externally installed providers remain subject to their own licenses, redistribution terms, credentials, and platform requirements.
