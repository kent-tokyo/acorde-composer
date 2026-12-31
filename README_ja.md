# Acorde Composer

[![Version](https://img.shields.io/github/package-json/v/kent-tokyo/acorde-composer?label=version)](CHANGELOG.md)
[![CI](https://github.com/kent-tokyo/acorde-composer/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kent-tokyo/acorde-composer/actions/workflows/ci.yml?query=branch%3Amain)
[![codecov](https://codecov.io/gh/kent-tokyo/acorde-composer/graph/badge.svg?branch=main)](https://codecov.io/gh/kent-tokyo/acorde-composer)
[![License: MIT OR Apache-2.0](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue.svg)](#ライセンス)

MusicXML、MIDI、ABCに対応する、ローカル処理中心の、ブラウザで動く楽譜編集アプリです。MuseScore、Guitar Pro、MEI、Humdrum `**kern`、Plaine & Easieのファイルも開けます。音楽処理には[`acorde`](https://github.com/kent-tokyo/acorde)だけを使い、WebAssemblyとしてWeb Worker内で動かします。楽譜データは外部に送信されません。

[English](README.md) · [中文](README_zh.md) · **[Acorde Composerを開く](https://kent-tokyo.github.io/acorde-composer/app/)** · [ブラウザ版Playground](https://kent-tokyo.github.io/acorde-composer/playground/)

## 試す・インストールする

**デスクトップ版（Electron）は終了しました。** v1.0.0からはブラウザ版になります。https://kent-tokyo.github.io/acorde-composer/app/ で開けます（推奨はChrome・Edge。Firefox・Safariではダウンロードで保存）。アプリとしてインストールでき、一度開けばオフラインでも動きます。デスクトップ版はv0.2.5が最後で、今後の修正はありません。[GitHub Releases](https://github.com/kent-tokyo/acorde-composer/releases)からダウンロードできる最後のデスクトップ版はv0.2.4です。

[ブラウザ版Playground](https://kent-tokyo.github.io/acorde-composer/playground/)では編曲を短く試せます。同梱の旋律を選ぶかMusicXML・ABCを読み込み、ベースと和音、または別の旋律声部を加えて、原曲と編曲を聴き比べられます。結果はMusicXMLで書き出せます。

## 主な機能

- MusicXML、MIDI、ABCの編集・交換。圧縮MusicXML、MuseScore、MEI、PDF、SVG、PNG、WAVの書き出し
- 音符・休符・テキスト・基本記譜・小節・voiceの編集、undo／redo、コピー保存、エクスポート、再読込
- MuseScoreに近いHome／Score／Publish、Palettes、Instruments、Properties、part、Navigator、Timeline、Piano、Mixer、workspace、ショートカット
- 内蔵の楽器音、アコーディオンの録音音源、または手持ちのSF2／SF3 SoundFont（64 MiBまで）での再生
- 単旋律のアコーディオン編曲と、テンポを上げながら繰り返す練習（MIDIキーボードの演奏を採点）
- AI／OMR提案を確認してから適用するreview workflow

## 現在の制約

VSTのホスト機能、OMR／AIプロバイダー（提案を確認する画面だけがあります）、MuseSounds相当の音源はありません。64 MiBを超えるSoundFontは読み込めません。一部の記譜は編集できず、形式によっては残りません。読み込めなかった内容はdiagnosticsに表示します。MuseScoreのアコーディオン音源（MIT）を除き、SoundFont、MuseSounds asset、VST binary、プロバイダー認証情報、OMR binaryは同梱しません。

正確な対応範囲は[feature matrix](docs/feature-matrix.md)、外部assetの条件は[NOTICE.md](NOTICE.md)を参照してください。

## 安全なMusicXML移行

1. 元ソフトからコピーとして書き出す。
2. 開いてdiagnosticsを確認してから編集する。
3. 別名で保存し、保存ファイルを再読込する。
4. voice、rest、`backup`／`forward`、歌詞、コード、重要な記譜要素を確認する。

元ファイルは上書きしないでください。詳細は[選定・移行ガイド](docs/choosing-and-migrating.md)にあります。

## 開発と検証

```sh
git clone https://github.com/kent-tokyo/acorde.git acorde && git -C acorde checkout 736fc806c228338df2a4b1fda7a666af6f4f74d5
npm ci
npm start            # エンジンのWASMとブラウザホストをビルドし、http://127.0.0.1:5173/ で配信
npm test
npm run check
npm run test:engine-wasm
npm run test:web
npm run test:workspace
```

ビルドにはRust（`wasm32-unknown-unknown` target）と`wasm-pack`が必要です。CIはプルリクエストごとにエンジン、Node、ブラウザのテストを実行します。

[ドキュメント一覧](docs/README.md)、[QAガイド](qa/README.md)、[CHANGELOG](CHANGELOG.md)から詳細を確認できます。

## ライセンス

`acorde`と同じく、[MIT License](LICENSE-MIT)と[Apache License 2.0](LICENSE-APACHE)のどちらかを選んで利用できます。同梱のフォントと録音音源にはそれぞれのライセンスが適用されます。詳細は[NOTICE.md](NOTICE.md)を参照してください。
