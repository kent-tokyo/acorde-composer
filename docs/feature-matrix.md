# Acorde Composer feature matrix

この表は、実装済みと未検証を分ける基準です。対象は`main`から公開しているブラウザ版で、版ごとの変更は[CHANGELOG](../CHANGELOG.md)にあります。

| 領域 | 現在の状態 | ローカル証拠 | 未完了の境界 |
| --- | --- | --- | --- |
| Score編集 | MuseScore型shell、menu、入力／再生toolbar、新規作成／Export、小節操作、voice 1〜4、3つの主要sidebar、utility panel、part tab、Mixer、workspaceを実装 | command／menu／UI contract tests、`npm run test:workspace` | breve／longaの入力、全記譜要素の完全coverage、手動UI QA |
| 複数voice／staff | fixtureとdevelopment UI E2Eでvoice保持とvoice交換を検証。Acordeは宣言済みstaffとcross-staffをmaterialize | `qa/fixtures/multivoice-ui.musicxml`、`qa/fixtures/notation/cross-staff.musicxml` | 実機での手動確認 |
| 他形式の読み込み | MuseScore（.mscz/.mscx）、Guitar Pro 3〜8、MEI、Humdrum **kern、Plaine & Easieを開き、MusicXMLとして保存 | `lib/formats.test.cjs`、`npm run test:web` | Guitar Pro 6の一部の打楽器、要素ごとの完全round-trip |
| 他形式の書き出し | 圧縮MusicXML、MuseScore（.mscz）、MEI、PDF、SVG、ページごとのPNG | `lib/zip.test.cjs`、`npm run test:web` | MSCZ／MEIは音の高さと長さ以外の記譜を未照合 |
| 音声の書き出し | 再生と同じ音のWAV（20分まで） | `lib/wav.test.cjs`、`npm run test:web` | MP3などの圧縮形式、SoundFont使用時の聴感 |
| MusicXML／MIDI／ABC | 入出力とloss diagnosticsを実装 | `lib/notation-coverage.test.cjs`、`lib/import-diagnostics.test.cjs` | 汎用corpusと要素ごとの完全round-trip |
| Playback | 楽器ごとの内蔵合成音、アコーディオンの録音音源（MIT）、SoundFontで再生 | `lib/audio-backend.test.cjs`、`lib/soundfont-playback.test.cjs` | 長時間再生と聴感の評価、アコーディオン以外の録音音源 |
| SoundFont | 選んだSF2／SF3を64 MiBまで読み込み、engineへbytesで渡す | `lib/soundfont-asset.test.cjs`、`lib/soundfont-playback.test.cjs` | 64 MiB超のasset（Acorde #507）と配布license |
| AI / OMR | 提案の検証と確認画面のみ。外部プロバイダーの起動は1.0.0で廃止 | `lib/ai-provider-boundary.test.cjs`、`lib/omr-boundary.test.cjs` | プロバイダー本体 |
| 配布 | GitHub Pagesで公開するPWA。初回表示後はオフラインで動作 | `npm run test:offline` | Chromium以外のブラウザの自動テスト |
| 手動QA | 20シナリオはデスクトップ版向けで、すべて`not-run` | `qa/release-qa-matrix.json` | ブラウザ版向けの手動シナリオは未作成 |

## 表の使い方

公開文書では「現在の状態」と「未完了の境界」を併記します。`qa/release-qa-results.json`の`not-run`をpassedへ変更する場合は、対象platform、版、操作手順、日時を含むevidenceを追加してください。
