# Acorde Composer

MusicXML、MIDI、ABCに対応する、ローカル処理中心の、ブラウザで動く楽譜編集アプリです。MuseScore、Guitar Pro、MEI、Humdrum `**kern`、Plaine & Easieのファイルも開けます。音楽処理には[`acorde`](https://github.com/kent-tokyo/acorde)だけを使い、WebAssemblyとしてWeb Worker内で動かします。楽譜データは外部に送信されません。

[English](README.md) · [中文](README_zh.md) · **[Acorde Composerを開く](https://kent-tokyo.github.io/acorde-composer/app/)** · [ブラウザ版Playground](https://kent-tokyo.github.io/acorde-composer/playground/)

## 試す・インストールする

**デスクトップ版（Electron）は終了しました。** v1.0.0からはブラウザ版になります。https://kent-tokyo.github.io/acorde-composer/app/ で開けます（推奨はChrome・Edge。Firefox・Safariではダウンロードで保存）。アプリとしてインストールでき、一度開けばオフラインでも動きます。v0.2.5が最後のデスクトップ版で、[GitHub Releases](https://github.com/kent-tokyo/acorde-composer/releases)に残しますが、今後の修正はありません。

[ブラウザ版Playground](https://kent-tokyo.github.io/acorde-composer/playground/)では編曲を短く試せます。同梱の旋律を選ぶかMusicXML・ABCを読み込み、ベースと和音、または別の旋律声部を加えて、原曲と編曲を聴き比べられます。結果はMusicXMLで書き出せます。

## 主な機能

- MusicXML、MIDI、ABCの編集・交換、SVG描画、PDF／印刷入口
- 音符・休符・テキスト・基本記譜・小節・voiceの編集、undo／redo、コピー保存、エクスポート、再読込
- MuseScoreに近いHome／Score／Publish、Palettes、Instruments、Properties、part、Navigator、Timeline、Piano、Mixer、workspace、ショートカット
- `acorde`の再生データを使ったoscillatorまたは検証済みSF2／SF3 PCM再生
- AI／OMR提案を確認してから適用するreview workflow

## 現在の制約

native VST、実運用OMR／AIプロバイダー、MuseSounds相当の同梱音源、信頼済みDeveloper ID／Authenticodeインストーラー、Windows packaged QA、clean-machine QAは未完了です。大規模SoundFontにはfile／stream転送経路が必要です。MuseScoreのアコーディオン音源（MIT）を除き、SoundFont、MuseSounds asset、VST binary、プロバイダー認証情報、OMR binaryは同梱しません。

正確な対応範囲は[feature matrix](docs/feature-matrix.md)、外部assetの条件は[NOTICE.md](NOTICE.md)を参照してください。

## 安全なMusicXML移行

1. 元ソフトからコピーとして書き出す。
2. 開いてdiagnosticsを確認してから編集する。
3. 別名で保存し、保存ファイルを再読込する。
4. voice、rest、`backup`／`forward`、歌詞、コード、重要な記譜要素を確認する。

元ファイルは上書きしないでください。詳細は[選定・移行ガイド](docs/choosing-and-migrating.md)にあります。

## 開発と検証

```sh
git clone https://github.com/kent-tokyo/acorde.git acorde && git -C acorde checkout c9e0ab20349390bd497fb70350d2f92d06e4dc3b
npm ci
npm start            # エンジンのWASMとブラウザホストをビルドし、http://127.0.0.1:5173/ で配信
npm test
npm run check
npm run test:engine-wasm
npm run test:web
npm run test:workspace
```

ビルドにはRust（`wasm32-unknown-unknown` target）と`wasm-pack`が必要です。`npm run check:candidate:strict`はテストとAcorde provenanceを確認します。20件の手動release scenarioは別ゲートであり、`not-run`は合格ではありません。

[ドキュメント一覧](docs/README.md)、[QAガイド](qa/README.md)、[CHANGELOG](CHANGELOG.md)から詳細を確認できます。
